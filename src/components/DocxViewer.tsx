import React, { useCallback, useEffect, useRef, useState } from 'react';
import { renderAsync } from 'docx-preview';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import LoadingOrb from './LoadingOrb';
import './DocxViewer.css';

interface DocxViewerProps {
  data: ArrayBuffer | Blob | Uint8Array;
  filename?: string;
  className?: string;
  style?: React.CSSProperties;
  targetHighlight?: { text?: string; title?: string; timestamp?: number } | null;
  onError?: (err: unknown) => void;
  onLoaded?: () => void;
}

// ── Text Normalization & Mapping Helpers ──
interface NormalizedMap {
  normalized: string;
  indexMap: number[];
}

const QUOTE_AND_DASH_MAP: Record<string, string> = {
  '\u201c': '"',
  '\u201d': '"',
  '\u2018': "'",
  '\u2019': "'",
  '\u2013': '-',
  '\u2014': '-',
  '\u00a0': ' ',
  '\u200b': '',
};

function buildNormalizedMap(origStr: string): NormalizedMap {
  const normChars: string[] = [];
  const indexMap: number[] = [];
  let inSpace = false;

  for (let origIdx = 0; origIdx < origStr.length; origIdx++) {
    const rawCh = origStr[origIdx];
    const mapped = QUOTE_AND_DASH_MAP[rawCh] ?? rawCh;
    const isWhitespace = /\s/.test(mapped);

    if (isWhitespace) {
      if (!inSpace && normChars.length > 0) {
        normChars.push(' ');
        indexMap.push(origIdx);
        inSpace = true;
      }
    } else {
      inSpace = false;
      normChars.push(mapped.toLowerCase());
      indexMap.push(origIdx);
    }
  }

  if (normChars.length > 0 && normChars[normChars.length - 1] === ' ') {
    normChars.pop();
    indexMap.pop();
  }

  return {
    normalized: normChars.join(''),
    indexMap,
  };
}

function normalizeSearchString(query: string): string {
  let mapped = '';
  for (let i = 0; i < query.length; i++) {
    const ch = query[i];
    mapped += QUOTE_AND_DASH_MAP[ch] ?? ch;
  }
  return mapped.replace(/[\s\u00a0]+/g, ' ').trim().toLowerCase();
}

/**
 * Remove existing mark and block highlights, restoring text node tree.
 */
function clearDocxHighlights(root: HTMLElement | null) {
  if (!root) return;

  const marks = root.querySelectorAll<HTMLElement>('mark.docx-text-highlight');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    mark.remove();
    parent.normalize();
  });

  const blocks = root.querySelectorAll<HTMLElement>('.docx-block-highlight');
  blocks.forEach((el) => el.classList.remove('docx-block-highlight'));

  const targets = root.querySelectorAll<HTMLElement>('.docx-highlight-target');
  targets.forEach((el) => el.classList.remove('docx-highlight-target'));
}

/**
 * Wraps [origStart, origEnd] within block's text nodes inside <mark class="docx-text-highlight">.
 */
function wrapRangeInMark(
  block: HTMLElement,
  origStart: number,
  origEnd: number
): HTMLElement | null {
  if (origStart >= origEnd) return null;

  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const textEntries: Array<{ node: Text; start: number; end: number }> = [];
  let currentOffset = 0;
  let curr: Node | null;

  while ((curr = walker.nextNode())) {
    const textNode = curr as Text;
    const len = textNode.nodeValue ? textNode.nodeValue.length : 0;
    if (len > 0) {
      textEntries.push({
        node: textNode,
        start: currentOffset,
        end: currentOffset + len,
      });
      currentOffset += len;
    }
  }

  let firstMark: HTMLElement | null = null;

  for (const entry of textEntries) {
    if (entry.start < origEnd && entry.end > origStart) {
      const node = entry.node;
      const parent = node.parentNode;
      if (!parent) continue;

      const nodeLen = node.nodeValue?.length || 0;
      const localStart = Math.max(0, origStart - entry.start);
      const localEnd = Math.min(nodeLen, origEnd - entry.start);

      if (localStart >= localEnd) continue;

      const fullText = node.nodeValue || '';
      const beforeText = fullText.slice(0, localStart);
      const matchText = fullText.slice(localStart, localEnd);
      const afterText = fullText.slice(localEnd);

      const mark = document.createElement('mark');
      mark.className = 'docx-text-highlight';
      mark.textContent = matchText;

      if (!firstMark) firstMark = mark;

      if (afterText) {
        const afterNode = document.createTextNode(afterText);
        parent.insertBefore(afterNode, node.nextSibling);
      }

      parent.insertBefore(mark, node.nextSibling);

      if (beforeText) {
        node.nodeValue = beforeText;
      } else {
        parent.removeChild(node);
      }
    }
  }

  return firstMark;
}

/**
 * Highlights a phrase inside a leaf block element.
 * Tries exact normalized match first, then robust sub-phrase fallback.
 */
function highlightSearchPhrase(
  block: HTMLElement,
  phrase: string
): HTMLElement | null {
  const normQuery = normalizeSearchString(phrase);
  if (!normQuery || normQuery.length < 3) return null;

  const { normalized, indexMap } = buildNormalizedMap(block.textContent || '');
  if (!normalized) return null;

  let matchIdx = normalized.indexOf(normQuery);
  let matchLen = normQuery.length;

  // Fallback: If full phrase doesn't match and phrase is long, try matching the first 42 characters
  if (matchIdx === -1 && normQuery.length >= 45) {
    const prefix = normQuery.slice(0, 42);
    matchIdx = normalized.indexOf(prefix);
    if (matchIdx !== -1) {
      matchLen = prefix.length;
    }
  }

  if (matchIdx === -1) return null;

  const origStart = indexMap[matchIdx];
  const origEnd = indexMap[matchIdx + matchLen - 1] + 1;

  if (origStart === undefined || origEnd === undefined || origStart >= origEnd) {
    return null;
  }

  const mark = wrapRangeInMark(block, origStart, origEnd);
  if (mark) {
    block.classList.add('docx-block-highlight');
  }
  return mark;
}

/**
 * Extracts candidate search targets from targetHighlight object.
 * Returns { textTargets, fallbackTargets }.
 */
function getSearchCandidates(target: { text?: string; title?: string }): {
  textTargets: string[];
  fallbackTargets: string[];
} {
  const textTargets: string[] = [];
  const fallbackTargets: string[] = [];

  const rawText = (target.text || '').trim();
  if (rawText) {
    // 1. Split by newlines into individual paragraph/clause lines
    const lines = rawText
      .split(/\r?\n+/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 4);

    for (const line of lines) {
      textTargets.push(line);

      // If line starts with numbering (e.g. "(1) ", "1. "), also try without the number prefix
      const strippedNumber = line.replace(/^\s*(?:\([0-9a-zA-Z]+\)|[0-9a-zA-Z]+[.)])\s*/, '').trim();
      if (strippedNumber && strippedNumber !== line && strippedNumber.length >= 10) {
        textTargets.push(strippedNumber);
      }

      // If line contains multiple sentences, split them
      const sentences = line
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 12);
      if (sentences.length > 1) {
        for (const s of sentences) {
          textTargets.push(s);
        }
      }
    }
  }

  const rawTitle = (target.title || '').trim();
  if (rawTitle) {
    fallbackTargets.push(rawTitle);
    const pasalOnly = rawTitle.match(/^(Pasal\s+\d+)/i)?.[1];
    if (pasalOnly && pasalOnly.toLowerCase() !== rawTitle.toLowerCase()) {
      fallbackTargets.push(pasalOnly);
    }
  }

  return { textTargets, fallbackTargets };
}

export default function DocxViewer({
  data,
  filename,
  className = '',
  style,
  targetHighlight,
  onError,
  onLoaded,
}: DocxViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const baseWidthRef = useRef<number>(794);
  const scaleRef = useRef<number>(1);
  const lastWidthRef = useRef<number>(0);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [scale, setScale] = useState<number>(1);
  const [zoomMode, setZoomMode] = useState<'fit' | 'custom'>('fit');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);

  // Keep scaleRef synced with state for ResizeObserver threshold guards
  scaleRef.current = scale;

  // Apply scale to wrapper via CSS zoom (or fallback transform)
  const applyScale = useCallback((targetScale: number) => {
    const content = contentRef.current;
    if (!content) return;

    const wrapper = content.querySelector<HTMLElement>(
      '.docx-rendered-wrapper, .docx-wrapper'
    );
    if (!wrapper) return;

    if (typeof CSS !== 'undefined' && CSS.supports && CSS.supports('zoom', '1')) {
      wrapper.style.zoom = String(targetScale);
      wrapper.style.transform = '';
      wrapper.style.transformOrigin = '';
    } else {
      wrapper.style.transform = `scale(${targetScale})`;
      wrapper.style.transformOrigin = 'top center';
      const baseW = baseWidthRef.current || 794;
      wrapper.style.width = `${baseW}px`;
      const naturalHeight = wrapper.offsetHeight;
      if (naturalHeight > 0) {
        content.style.height = `${Math.ceil(naturalHeight * targetScale) + 40}px`;
      }
    }
  }, []);

  // Compute scale required to fit container width
  const computeFitScale = useCallback(() => {
    const el = containerRef.current || viewportRef.current;
    if (!el) return 1;
    const containerWidth = el.clientWidth;
    if (!containerWidth) return 1;

    // Reserve room for padding and potential scrollbar gutter
    const padding = containerWidth < 420 ? 24 : 36;
    const availableWidth = Math.max(120, containerWidth - padding);
    const baseWidth = baseWidthRef.current || 794;

    const rawFit = availableWidth / baseWidth;
    // Cap at 1.15 in huge containers so normal document pages don't become excessively huge
    const clamped = Math.max(0.2, Math.min(1.15, rawFit));
    return Number(clamped.toFixed(2));
  }, []);

  // Render docx data
  useEffect(() => {
    if (!contentRef.current || !data) return;
    let cancelled = false;

    setIsLoading(true);
    setError(null);
    contentRef.current.innerHTML = '';

    renderAsync(data, contentRef.current, undefined, {
      className: 'docx-rendered',
      inWrapper: true,
      breakPages: true,
      ignoreWidth: false,
      ignoreHeight: false,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
      useBase64URL: true,
    })
      .then(() => {
        if (cancelled) return;
        setIsLoading(false);
        onLoaded?.();

        const content = contentRef.current;
        if (!content) return;

        const sections = content.querySelectorAll<HTMLElement>('section');
        const count = Math.max(1, sections.length);
        setTotalPages(count);
        setCurrentPage(1);

        if (sections[0]) {
          const measured = sections[0].offsetWidth;
          if (measured > 0) {
            baseWidthRef.current = measured;
          }
        }

        const fit = computeFitScale();
        setScale(fit);
        setZoomMode('fit');
        applyScale(fit);
        if (containerRef.current) {
          lastWidthRef.current = containerRef.current.clientWidth;
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to render DOCX preview:', err);
        setError('Gagal merender pratinjau dokumen DOCX.');
        setIsLoading(false);
        onError?.(err);
      });

    return () => {
      cancelled = true;
    };
  }, [data, onError, onLoaded, computeFitScale, applyScale]);

  // Handle scale changes
  useEffect(() => {
    if (isLoading) return;
    applyScale(scale);
  }, [scale, isLoading, applyScale]);

  // ResizeObserver on outer container to keep fit-scale updated without scrollbar jitter loops
  useEffect(() => {
    const container = containerRef.current || viewportRef.current;
    if (!container) return;

    let timer: number | null = null;
    const ro = new ResizeObserver((entries) => {
      if (zoomMode !== 'fit' || isLoading) return;
      const entry = entries[0];
      const newWidth = entry ? Math.round(entry.contentRect.width) : container.clientWidth;
      if (Math.abs(newWidth - lastWidthRef.current) < 4) {
        return; // Ignore subpixel variations
      }
      lastWidthRef.current = newWidth;

      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const fit = computeFitScale();
        // Guard against micro-oscillations: only update if scale diff is >= 2%
        if (Math.abs(fit - scaleRef.current) >= 0.02) {
          setScale(fit);
          applyScale(fit);
        }
      }, 100);
    });

    ro.observe(container);
    return () => {
      ro.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [zoomMode, isLoading, computeFitScale, applyScale]);

  // Track active page while scrolling
  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content || isLoading || totalPages <= 1) return;

    const sections = content.querySelectorAll<HTMLElement>('section');
    if (sections.length <= 1) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let best: IntersectionObserverEntry | null = null;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            if (!best || entry.intersectionRatio > best.intersectionRatio) {
              best = entry;
            }
          }
        }
        if (best) {
          const idx = Array.from(sections).indexOf(best.target as HTMLElement);
          if (idx !== -1) {
            setCurrentPage(idx + 1);
          }
        }
      },
      {
        root: viewport,
        threshold: [0.15, 0.45, 0.75],
      }
    );

    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [isLoading, totalPages]);

  // Toolbar actions
  const handleZoomIn = () => {
    setZoomMode('custom');
    setScale((prev) => Math.min(2.5, Number((prev + 0.15).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoomMode('custom');
    setScale((prev) => Math.max(0.2, Number((prev - 0.15).toFixed(2))));
  };

  const handleFitWidth = () => {
    setZoomMode('fit');
    const fit = computeFitScale();
    setScale(fit);
    applyScale(fit);
  };

  const handleToggleScale = () => {
    if (zoomMode === 'fit') {
      setZoomMode('custom');
      setScale(1.0);
    } else {
      handleFitWidth();
    }
  };

  const scrollToPage = (pageNum: number) => {
    const content = contentRef.current;
    if (!content) return;
    const sections = content.querySelectorAll<HTMLElement>('section');
    const target = sections[pageNum - 1];
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setCurrentPage(pageNum);
    }
  };

  const handlePrevPage = () => {
    if (currentPage > 1) scrollToPage(currentPage - 1);
  };

  const handleNextPage = () => {
    if (currentPage < totalPages) scrollToPage(currentPage + 1);
  };

  // Scroll and pulse highlight target direct sentence/clause when targetHighlight changes
  useEffect(() => {
    if (!targetHighlight || !contentRef.current || isLoading) return;

    const content = contentRef.current;
    clearDocxHighlights(content);

    const { textTargets, fallbackTargets } = getSearchCandidates(targetHighlight);
    if (textTargets.length === 0 && fallbackTargets.length === 0) return;

    // Identify all leaf block elements (paragraphs, headers, table cells without inner paragraphs)
    const allBlocks = Array.from(
      content.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6, li, td, th')
    );
    const leafBlocks = allBlocks.filter(
      (el) => !el.querySelector('p, h1, h2, h3, h4, h5, h6, li')
    );

    let firstMark: HTMLElement | null = null;
    let matchCount = 0;

    // 1. Try matching textTargets (the specific sentences / clause paragraphs)
    if (textTargets.length > 0) {
      for (const phrase of textTargets) {
        for (const block of leafBlocks) {
          // If this block already has a mark from this search, don't duplicate
          if (block.querySelector('mark.docx-text-highlight')) continue;

          const mark = highlightSearchPhrase(block, phrase);
          if (mark) {
            matchCount++;
            if (!firstMark) firstMark = mark;
          }
        }
      }
    }

    // 2. If no matches found from textTargets, fall back to fallbackTargets (e.g. title)
    if (matchCount === 0 && fallbackTargets.length > 0) {
      for (const phrase of fallbackTargets) {
        for (const block of leafBlocks) {
          if (block.querySelector('mark.docx-text-highlight')) continue;

          const mark = highlightSearchPhrase(block, phrase);
          if (mark) {
            matchCount++;
            if (!firstMark) firstMark = mark;
          }
        }
      }
    }

    // 3. Smoothly scroll to the first matched direct text and update page
    if (firstMark) {
      const markToScroll = firstMark;
      const viewport = viewportRef.current;

      requestAnimationFrame(() => {
        if (viewport && markToScroll) {
          const vRect = viewport.getBoundingClientRect();
          const mRect = markToScroll.getBoundingClientRect();
          const currentScroll = viewport.scrollTop;
          const delta = mRect.top - vRect.top - vRect.height / 2 + mRect.height / 2;

          viewport.scrollTo({
            top: currentScroll + delta,
            behavior: 'smooth',
          });
        }

        // Update active page
        const section = markToScroll.closest('section');
        if (section) {
          const sections = Array.from(content.querySelectorAll<HTMLElement>('section'));
          const pageIdx = sections.indexOf(section);
          if (pageIdx !== -1) {
            setCurrentPage(pageIdx + 1);
          }
        }
      });
    }
  }, [targetHighlight, isLoading]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoomMode('custom');
      const step = e.deltaY < 0 ? 0.08 : -0.08;
      setScale((prev) => Math.max(0.2, Math.min(2.5, Number((prev + step).toFixed(2)))));
    }
  };

  const handleDownload = () => {
    if (!data) return;
    try {
      const blob =
        data instanceof Blob
          ? data
          : new Blob([data as unknown as BlobPart], {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || 'document.docx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error('Failed to download DOCX:', err);
    }
  };

  return (
    <div ref={containerRef} className={`docx-viewer-container ${className}`} style={style}>
      {/* Top toolbar */}
      <div className="docx-viewer-toolbar" role="toolbar" aria-label="DOCX Viewer Toolbar">
        <div className="docx-viewer-toolbar-group">
          <span className="docx-viewer-badge">DOCX</span>
          {totalPages > 1 && (
            <div className="docx-viewer-page-nav">
              <button
                type="button"
                className="docx-viewer-toolbar-btn"
                onClick={handlePrevPage}
                disabled={currentPage <= 1 || isLoading}
                title="Halaman sebelumnya"
                aria-label="Previous page"
              >
                <ChevronLeft size={13} />
              </button>
              <span className="docx-viewer-page-info">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                className="docx-viewer-toolbar-btn"
                onClick={handleNextPage}
                disabled={currentPage >= totalPages || isLoading}
                title="Halaman berikutnya"
                aria-label="Next page"
              >
                <ChevronRight size={13} />
              </button>
            </div>
          )}
        </div>

        <div className="docx-viewer-toolbar-group">
          <button
            type="button"
            className="docx-viewer-toolbar-btn"
            onClick={handleZoomOut}
            disabled={isLoading || scale <= 0.22}
            title="Perkecil (Zoom Out)"
            aria-label="Zoom out"
          >
            <Minus size={13} />
          </button>

          <button
            type="button"
            className={`docx-viewer-toolbar-btn docx-viewer-scale-btn ${zoomMode === 'fit' ? 'active' : ''}`}
            onClick={handleToggleScale}
            disabled={isLoading}
            title={zoomMode === 'fit' ? 'Ukuran saat ini (Fit ke lebar). Klik untuk 100%' : 'Ukuran kustom. Klik untuk Pas ke Lebar (Fit)'}
            aria-label="Toggle fit width or 100%"
          >
            <span className="docx-viewer-scale-label">{Math.round(scale * 100)}%</span>
          </button>

          <button
            type="button"
            className="docx-viewer-toolbar-btn"
            onClick={handleZoomIn}
            disabled={isLoading || scale >= 2.45}
            title="Perbesar (Zoom In)"
            aria-label="Zoom in"
          >
            <Plus size={13} />
          </button>

          <button
            type="button"
            className={`group docx-viewer-toolbar-btn ${zoomMode === 'fit' ? 'active' : ''}`}
            onClick={handleFitWidth}
            disabled={isLoading}
            title="Pas ke lebar layar (Fit Width)"
            aria-label="Fit to width"
          >
            <Maximize2 size={13} className="icon-scale-up" />
          </button>

          {data && (
            <button
              type="button"
              className="group docx-viewer-toolbar-btn"
              onClick={handleDownload}
              title="Unduh file dokumen (.docx)"
              aria-label="Download original docx"
            >
              <Download size={13} className="icon-arrow-down" />
            </button>
          )}
        </div>
      </div>

      {/* Main scrolling viewport */}
      <div
        ref={viewportRef}
        className={`docx-viewer-viewport ${zoomMode === 'fit' ? 'docx-viewer-viewport--fit' : ''}`}
        onWheel={handleWheel}
        tabIndex={0}
      >
        {isLoading && (
          <div className="docx-viewer-loading">
            <LoadingOrb label="Memuat dokumen DOCX..." />
          </div>
        )}
        {error && !isLoading && (
          <div className="docx-viewer-error">
            <p>{error}</p>
          </div>
        )}
        <div
          ref={contentRef}
          className={`docx-viewer-content ${isLoading ? 'docx-viewer-content--hidden' : ''}`}
        />
      </div>
    </div>
  );
}
