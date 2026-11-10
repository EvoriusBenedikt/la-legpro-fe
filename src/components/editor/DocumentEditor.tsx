import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Bold, Check, CheckCircle2, ClipboardPaste, ClipboardType, Clock, Columns2, Copy, Download, Eye,
  FileEdit, FilePlus2, GitCompareArrows, Italic, Link2, MessageSquarePlus, MessageSquareText, Redo2,
  RemoveFormatting, RotateCcw, Save, Scissors, Search, ShieldCheck, Sparkles, Table2, TextSelect, Underline,
  Undo2, X,
} from 'lucide-react';
import type { ComplianceResult, ComplianceSummary } from '../ComplianceResultsViewer';
import { fill, useStrings } from '../../i18n';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';
import EditorRibbon, { type ActiveFormatState } from './EditorRibbon';
import EditorFindReplace from './EditorFindReplace';
import EditorSuggestionCard, { type TrackedChange } from './EditorSuggestionCard';
import EditorCommentCard, { type DocumentComment } from './EditorCommentCard';
import EditorAiAssistant from './EditorAiAssistant';
import EditorContextMenu, { type ContextMenuEntry } from './EditorContextMenu';
import EditorSelectionPill from './EditorSelectionPill';
import EditorFloatingGutter from './EditorFloatingGutter';
import EditorRecommendationsRail from './EditorRecommendationsRail';
import {
  type EditorRecommendation,
  generateInitialRevision,
  highlightClauseInDom,
  replaceRecommendationMark,
  unwrapRecommendationMark,
} from './recommendationMatcher';
import DocxViewer from '../DocxViewer';
import SimpleConfirmDialog from '../SimpleConfirmDialog';
import './DocumentEditor.css';

export type EditorMode = 'edit' | 'suggest' | 'view';
export type ReviewTab = 'recommendations' | 'changes' | 'comments';
export type CommentFilter = 'open' | 'resolved' | 'all';
type SaveStatus = 'saved' | 'saving' | 'unsaved';

export interface RecheckResult {
  previous_score: number;
  updated_score: number;
  resolved_risks: number;
  total_risks: number;
}

export interface DocumentEditorProps {
  reportId: string;
  filename: string;
  summary: ComplianceSummary | null;
  pasalResults: ComplianceResult[] | null;
  pdfPreviewUrl?: string | null;
  onBackToPreview: () => void;
}

function stripExt(filename: string) {
  return filename.replace(/\.[^/.]+$/, '');
}

function escapeHtml(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Sanitizes mojibake and encoding corruption (e.g. UTF-8 misinterpreted as Windows-1252/Latin-1)
 * such as â€œ -> “, â€  -> ”, â€” -> —, etc.
 */
function sanitizeTextEncoding(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/<span\b[^>]*class=["'][^"']*ed-page-break-badge[^"']*["'][^>]*>.*?<\/span>/gi, '')
    .replace(/\u00e2\u20ac\u0153/g, '“')
    .replace(/\u00e2\u20ac[\u009d\ufffd\u00a0 ]?/g, '”')
    .replace(/\u00e2\u20ac\u02dc/g, '‘')
    .replace(/\u00e2\u20ac\u2122/g, '’')
    .replace(/\u00e2\u20ac\u201d/g, '—')
    .replace(/\u00e2\u20ac\u2013/g, '–')
    .replace(/\u00e2\u20ac\u00a6/g, '…')
    .replace(/\u00e2\u20ac\u00a2/g, '•')
    .replace(/\u00c2\u00a0/g, ' ')
    .replace(/\u00c2\u00b7/g, '·')
    .replace(/\u00c2\u00b1/g, '±');
}

function findSuggestElement(node: Node | null, root: HTMLElement, tagName?: 'INS' | 'DEL'): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as HTMLElement;
      if (el.hasAttribute('data-change-id') && (!tagName || el.tagName === tagName)) {
        return el;
      }
    }
    cur = cur.parentNode;
  }
  return null;
}

function findCommentElement(node: Node | null, root: HTMLElement): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur.nodeType === Node.ELEMENT_NODE) {
      const el = cur as HTMLElement;
      if (el.hasAttribute('data-comment-id')) {
        return el;
      }
    }
    cur = cur.parentNode;
  }
  return null;
}

function unwrapElement(el: Element) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
  parent.normalize();
}

function isGarbledDraft(htmlOrText: string): boolean {
  if (!htmlOrText) return false;
  const text = htmlOrText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (text.length < 30) return false;

  const words = text.split(/\s+/);
  if (!words.length) return false;

  const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'A', 'E', 'I', 'O', 'U']);
  const CONSONANTS = new Set('bcdfghjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ'.split(''));

  let clusterWords = 0;
  let noVowelWords = 0;
  let gluedWords = 0;
  let symbolHeavyWords = 0;

  for (const w of words) {
    if (w.length >= 35) gluedWords++;

    const alpha = w.split('').filter((c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'));
    if (!alpha.length) continue;

    if (alpha.length >= 3 && !alpha.some((c) => VOWELS.has(c))) {
      noVowelWords++;
    }

    if (alpha.length >= 3) {
      let run = 0;
      let maxRun = 0;
      for (const c of alpha) {
        if (CONSONANTS.has(c)) {
          run++;
          if (run > maxRun) maxRun = run;
        } else {
          run = 0;
        }
      }
      if (maxRun >= 3) clusterWords++;
    }

    if (/[\*\{\}\[\]\|\\~^;\$]/.test(w)) {
      symbolHeavyWords++;
    }
  }

  const totalWords = Math.max(words.length, 1);
  const clusterRatio = clusterWords / totalWords;
  const noVowelRatio = noVowelWords / totalWords;
  const symbolRatio = symbolHeavyWords / totalWords;

  const alphaChars = text.split('').filter((c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'));
  const vowelRatio = alphaChars.length
    ? alphaChars.filter((c) => VOWELS.has(c)).length / alphaChars.length
    : 0;

  return (
    noVowelRatio > 0.05 ||
    clusterRatio > 0.08 ||
    vowelRatio < 0.20 ||
    gluedWords >= 2 ||
    symbolRatio > 0.04
  );
}

function isSyntheticDraft(content: string): boolean {
  if (!content) return false;
  return (
    isGarbledDraft(content) ||
    content.includes('ed-parties-block') ||
    content.includes('Perjanjian ini dibuat dan disepakati oleh dan antara') ||
    content.includes('Perjanjian ini mengatur kerjasama penyediaan layanan integrasi sistem') ||
    content.includes('First party') ||
    content.includes('Second party') ||
    content.includes('>PKS</h1>')
  );
}

const MAX_HISTORY = 60;

export default function DocumentEditor({
  reportId,
  filename,
  summary,
  pasalResults,
  pdfPreviewUrl,
  onBackToPreview,
}: DocumentEditorProps) {
  const t = useStrings();
  const { user } = useAuth();
  const authorName = user?.username || 'Reviewer';
  const [confirmReImport, setConfirmReImport] = useState(false);

  const paperRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const initializedReportRef = useRef<string | null>(null);
  const userHasEditedRef = useRef<boolean>(false);

  const getPaperElement = useCallback(() => paperRef.current, []);
  const getScrollContainer = useCallback(() => scrollContainerRef.current, []);

  const [mode, setMode] = useState<EditorMode>('edit');
  const [recommendations, setRecommendations] = useState<EditorRecommendation[]>(() => {
    if (!pasalResults) return [];
    return pasalResults
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => c.status === 'BERESIKO' || c.status === 'FATAL')
      .map(({ c, idx }) => {
        const status = c.status as 'FATAL' | 'BERESIKO';
        const orig = (c.isi_pasal || '').trim();
        const rec = (c.rekomendasi || '').trim();
        return {
          id: `rec-${idx}`,
          clauseIndex: idx,
          pasal: c.pasal || `Klausul ${idx + 1}`,
          status,
          originalText: orig,
          explanation: (c.penjelasan || '').trim(),
          regulation: (c.pasal_regulasi_terkait || '').trim(),
          suggestedRevision: generateInitialRevision(orig, rec, status),
          state: 'pending' as const,
        };
      });
  });
  const [activeRecId, setActiveRecId] = useState<string | null>(null);
  const [generatingRecId, setGeneratingRecId] = useState<string | null>(null);

  const pendingRecommendationsCount = useMemo(
    () => recommendations.filter((r) => r.state === 'pending').length,
    [recommendations]
  );

  const [activeTab, setActiveTab] = useState<ReviewTab>(() => {
    const hasRisks = pasalResults?.some((c) => c.status === 'BERESIKO' || c.status === 'FATAL');
    return hasRisks ? 'recommendations' : 'changes';
  });
  const [activeChangeId, setActiveChangeId] = useState<string | null>(null);

  const isReadOnly = mode === 'view';
  const localCacheKey = `la_editor_draft:${reportId}`;
  const localCommentsKey = `la_editor_comments:${reportId}`;

  const startingHtml = useMemo(() => {
    const cached = localStorage.getItem(localCacheKey);
    // Evict old dummy or synthetic fallback templates so real DOCX/PDF extraction loads
    if (cached && !isSyntheticDraft(cached)) {
      return cached;
    }
    if (cached) {
      try {
        localStorage.removeItem(localCacheKey);
      } catch {
        /* noop */
      }
    }
    return '';
  }, [localCacheKey]);

  const [isLoadingDraft, setIsLoadingDraft] = useState<boolean>(!startingHtml);

  /* Phase 4: Inline Comments state */
  const [comments, setComments] = useState<DocumentComment[]>(() => {
    const raw = localStorage.getItem(localCommentsKey);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [commentFilter, setCommentFilter] = useState<CommentFilter>('open');
  const [pendingComment, setPendingComment] = useState<{ id: string; selectedText: string } | null>(null);
  const [pendingCommentText, setPendingCommentText] = useState('');

  /* Phase 5: Split PDF comparison, AI Assistant, and Compliance Re-check state */
  const [splitPdfOpen, setSplitPdfOpen] = useState(false);
  const [splitDocxBuffer, setSplitDocxBuffer] = useState<ArrayBuffer | null>(null);
  const isDocx = filename.toLowerCase().endsWith('.docx') || filename.toLowerCase().endsWith('.doc');

  useEffect(() => {
    if (!splitPdfOpen || !pdfPreviewUrl || !isDocx) return;
    let cancelled = false;
    fetch(pdfPreviewUrl)
      .then((res) => res.arrayBuffer())
      .then((buf) => {
        if (!cancelled) setSplitDocxBuffer(buf);
      })
      .catch((err) => {
        console.error('Failed to load split docx buffer:', err);
      });
    return () => {
      cancelled = true;
    };
  }, [splitPdfOpen, pdfPreviewUrl, isDocx]);
  const [aiAssistOpen, setAiAssistOpen] = useState(false);
  const [aiSelectedSeed, setAiSelectedSeed] = useState('');
  const [recheckResult, setRecheckResult] = useState<RecheckResult | null>(null);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [draftVersion, setDraftVersion] = useState<number>(1);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');

  const [history, setHistory] = useState<string[]>(() => (startingHtml ? [startingHtml] : []));
  const [historyIdx, setHistoryIdx] = useState<number>(0);
  const currentHtml = history[historyIdx] ?? startingHtml ?? '';

  const [activeFormat, setActiveFormat] = useState<ActiveFormatState>({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    subscript: false,
    superscript: false,
    blockTag: 'p',
    align: 'left',
    fontFamily: 'Inter, sans-serif',
    fontSizePt: 12,
    lineSpacing: '1.7',
    zoom: 100,
  });

  /* Seed initial DOM content once per reportId without dangerouslySetInnerHTML
     (React 19 re-applies inline dangerouslySetInnerHTML objects on every render,
     which would overwrite live contentEditable edits and reset the cursor). */
  useLayoutEffect(() => {
    if (!paperRef.current) return;
    if (initializedReportRef.current !== reportId) {
      initializedReportRef.current = reportId;
      userHasEditedRef.current = false;
      if (startingHtml) {
        paperRef.current.innerHTML = sanitizeTextEncoding(startingHtml);
        setIsLoadingDraft(false);
      } else {
        paperRef.current.innerHTML = '';
        setIsLoadingDraft(true);
      }
    }
  }, [reportId, startingHtml]);

  /* Load persisted draft & comments from backend */
  useEffect(() => {
    let cancelled = false;
    const applyLoadedHtml = (html: string, version: number) => {
      if (cancelled || userHasEditedRef.current) return;
      const cleanHtml = sanitizeTextEncoding(html);
      setHistory([cleanHtml]);
      setHistoryIdx(0);
      setDraftVersion(version);
      setSaveStatus('saved');
      setIsLoadingDraft(false);
      if (paperRef.current) {
        paperRef.current.innerHTML = cleanHtml;
      }
    };

    (async () => {
      let draftLoaded = false;
      try {
        const res = await api.get(`/api/contracts/${reportId}/editor`);
        const contentHtml = res.data?.content_html;
        const plain = contentHtml ? contentHtml.replace(/<[^>]+>/g, '').trim() : '';
        if (!cancelled && contentHtml && plain.length >= 20 && !isGarbledDraft(plain)) {
          localStorage.setItem(localCacheKey, contentHtml);
          applyLoadedHtml(contentHtml, res.data.version || 1);
          draftLoaded = true;
        }
      } catch (err) {
        console.warn('[DocumentEditor] Failed to fetch editor draft from API:', err);
      }

      if (!draftLoaded && !cancelled) {
        // Fallback 1: Local cache
        const cached = localStorage.getItem(localCacheKey);
        const cachedPlain = cached ? cached.replace(/<[^>]+>/g, '').trim() : '';
        if (cached && cachedPlain.length >= 20 && !isGarbledDraft(cachedPlain)) {
          applyLoadedHtml(cached, 1);
          draftLoaded = true;
        }
      }

      if (!draftLoaded && !cancelled && Array.isArray(pasalResults) && pasalResults.length > 0) {
        // Fallback 2: Construct structured, seamlessly paginated HTML from passed pasalResults & summary props
        const PAGE_BREAK_HTML = '<div class="ed-page-break" contenteditable="false" role="separator" aria-label="Page Break" data-page-break="true"></div>';
        const TARGET_PAGE_CHARS = 2100;
        const MIN_PAGE_CHARS = 1200;

        const docTitle = summary?.jenis_dokumen || (filename ? filename.replace(/\.[^/.]+$/, '') : 'Dokumen Kontrak');
        const parts: string[] = [`<h1 class="ed-paper-title">${escapeHtml(docTitle)}</h1>`];
        if (summary?.pokok_perjanjian) {
          parts.push(`<p class="ed-clause-subheading" style="text-align: center;"><strong>${escapeHtml(summary.pokok_perjanjian)}</strong></p>`);
        }
        if (summary?.pihak_pertama || summary?.pihak_kedua) {
          parts.push(`<p class="ed-doc-p" style="text-align: center; margin-bottom: 24px;">Antara <strong>${escapeHtml(summary.pihak_pertama || '-')}</strong> dan <strong>${escapeHtml(summary.pihak_kedua || '-')}</strong></p>`);
        }

        let currentPageChars = parts.join('').replace(/<[^>]+>/g, '').length;

        pasalResults.forEach((c) => {
          const pasalTitle = (c.pasal || c.judul || '').trim();
          const isiText = (c.isi_pasal || c.deskripsi || c.teks || '').trim();
          const clauseChars = pasalTitle.length + isiText.length;

          // Seamless page boundary: only break cleanly BEFORE a clause heading to prevent orphaned headings
          if (currentPageChars + clauseChars > TARGET_PAGE_CHARS && currentPageChars >= MIN_PAGE_CHARS) {
            parts.push(PAGE_BREAK_HTML);
            currentPageChars = 0;
          }

          const clauseParts: string[] = [];
          if (pasalTitle) {
            clauseParts.push(`<h2 class="ed-clause-heading">${escapeHtml(pasalTitle)}</h2>`);
          }
          if (isiText) {
            isiText.split('\n').forEach((line: string) => {
              const trimmed = line.trim();
              if (trimmed) {
                if (currentPageChars > TARGET_PAGE_CHARS && clauseParts.length > 1) {
                  parts.push(...clauseParts);
                  parts.push(PAGE_BREAK_HTML);
                  clauseParts.length = 0;
                  currentPageChars = 0;
                }
                clauseParts.push(`<p class="ed-doc-p">${escapeHtml(trimmed)}</p>`);
                currentPageChars += trimmed.length;
              }
            });
          }

          if (clauseParts.length > 0) {
            parts.push(...clauseParts);
            currentPageChars += pasalTitle.length;
          }
        });

        const fallbackHtml = parts.join('\n');
        applyLoadedHtml(fallbackHtml, 1);
        draftLoaded = true;
        try {
          localStorage.setItem(localCacheKey, fallbackHtml);
          void api.put(`/api/contracts/${reportId}/editor`, { content_html: fallbackHtml });
        } catch {
          /* noop */
        }
      }

      if (!draftLoaded && !cancelled) {
        setIsLoadingDraft(false);
      }

      try {
        const cRes = await api.get(`/api/contracts/${reportId}/editor/comments`);
        if (!cancelled && Array.isArray(cRes.data?.comments)) {
          const sanitizedComments = cRes.data.comments.map((c: DocumentComment) => ({
            ...c,
            selected_text: sanitizeTextEncoding(c.selected_text),
            comment_text: sanitizeTextEncoding(c.comment_text),
          }));
          setComments(sanitizedComments);
          localStorage.setItem(localCommentsKey, JSON.stringify(sanitizedComments));
        }
      } catch {
        /* Keep local comments cache */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [reportId, localCacheKey, localCommentsKey, pasalResults, summary, filename]);

  /* Ensure contentEditable DOM property matches mode */
  useEffect(() => {
    if (paperRef.current) {
      paperRef.current.contentEditable = isReadOnly ? 'false' : 'true';
    }
  }, [isReadOnly]);

  const saveCommentsLocal = useCallback(
    (next: DocumentComment[]) => {
      setComments(next);
      localStorage.setItem(localCommentsKey, JSON.stringify(next));
    },
    [localCommentsKey],
  );

  /* Persist draft to backend + localStorage */
  const persistDraft = useCallback(
    async (htmlToSave: string) => {
      if (isLoadingDraft) return;
      setSaveStatus('saving');
      localStorage.setItem(localCacheKey, htmlToSave);
      try {
        const res = await api.put(`/api/contracts/${reportId}/editor`, {
          content_html: htmlToSave,
        });
        if (res.data?.version) setDraftVersion(res.data.version);
        setSaveStatus('saved');
      } catch {
        /* Saved locally in localStorage even when API is unreachable */
        setSaveStatus('saved');
      }
    },
    [reportId, localCacheKey, isLoadingDraft],
  );

  /* Push a new HTML snapshot onto the Undo/Redo stack and schedule auto-save */
  const commitSnapshot = useCallback(
    (nextHtml: string) => {
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIdx + 1);
        if (sliced[sliced.length - 1] === nextHtml) return prev;
        const appended = [...sliced, nextHtml];
        const nextList = appended.length > MAX_HISTORY ? appended.slice(appended.length - MAX_HISTORY) : appended;
        setHistoryIdx(nextList.length - 1);
        return nextList;
      });
      setSaveStatus('unsaved');

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => {
        void persistDraft(nextHtml);
      }, 1500);
    },
    [historyIdx, persistDraft],
  );

  useEffect(() => () => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
  }, []);

  const syncFromDom = useCallback(() => {
    if (!paperRef.current) return;
    userHasEditedRef.current = true;
    setSaveStatus('unsaved');

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      if (!paperRef.current) return;
      /* Clean up any empty <ins> or <del> spans left behind after backspacing */
      const empties = paperRef.current.querySelectorAll('ins.ed-suggest-ins:empty, del.ed-suggest-del:empty');
      empties.forEach((el) => el.remove());
      commitSnapshot(paperRef.current.innerHTML);
    }, 600);
  }, [commitSnapshot]);

  const handleUndo = useCallback(() => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    const targetHtml = history[nextIdx];
    setHistoryIdx(nextIdx);
    if (paperRef.current && targetHtml !== undefined) {
      paperRef.current.innerHTML = targetHtml;
      void persistDraft(targetHtml);
    }
  }, [history, historyIdx, persistDraft]);

  const handleRedo = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    const targetHtml = history[nextIdx];
    setHistoryIdx(nextIdx);
    if (paperRef.current && targetHtml !== undefined) {
      paperRef.current.innerHTML = targetHtml;
      void persistDraft(targetHtml);
    }
  }, [history, historyIdx, persistDraft]);

  /* Parse tracked changes (<ins class="ed-suggest-ins"> / <del class="ed-suggest-del">) from currentHtml */
  const trackedChanges = useMemo<TrackedChange[]>(() => {
    const tmp = document.createElement('div');
    tmp.innerHTML = currentHtml;
    const nodes = tmp.querySelectorAll<HTMLElement>('ins.ed-suggest-ins[data-change-id], del.ed-suggest-del[data-change-id]');
    const map = new Map<string, TrackedChange>();

    nodes.forEach((el) => {
      const id = el.getAttribute('data-change-id') || '';
      if (!id) return;
      const text = el.textContent || '';
      if (!text) return;
      const author = el.getAttribute('data-author') || authorName;
      const timestamp = el.getAttribute('data-time') || new Date().toISOString();
      const isIns = el.tagName === 'INS';

      const existing = map.get(id);
      if (!existing) {
        map.set(id, {
          id,
          type: isIns ? 'insert' : 'delete',
          insertedText: isIns ? text : '',
          deletedText: isIns ? '' : text,
          author,
          timestamp,
        });
      } else {
        if (isIns) {
          existing.insertedText += text;
        } else {
          existing.deletedText += text;
        }
        if (existing.insertedText && existing.deletedText) {
          existing.type = 'replace';
        }
      }
    });

    return Array.from(map.values());
  }, [currentHtml, authorName]);

  /* Accept a single tracked change: unwrap <ins>, remove <del> */
  const handleAcceptChange = useCallback(
    (changeId: string) => {
      if (!paperRef.current) return;
      const elements = paperRef.current.querySelectorAll<HTMLElement>(`[data-change-id="${changeId}"]`);
      elements.forEach((el) => {
        if (el.tagName === 'INS') {
          unwrapElement(el);
        } else if (el.tagName === 'DEL') {
          el.remove();
        }
      });
      if (activeChangeId === changeId) setActiveChangeId(null);
      syncFromDom();
    },
    [activeChangeId, syncFromDom],
  );

  /* Revert / Reject a single tracked change: remove <ins>, unwrap <del> */
  const handleRejectChange = useCallback(
    (changeId: string) => {
      if (!paperRef.current) return;
      const elements = paperRef.current.querySelectorAll<HTMLElement>(`[data-change-id="${changeId}"]`);
      elements.forEach((el) => {
        if (el.tagName === 'INS') {
          el.remove();
        } else if (el.tagName === 'DEL') {
          unwrapElement(el);
        }
      });
      if (activeChangeId === changeId) setActiveChangeId(null);
      syncFromDom();
    },
    [activeChangeId, syncFromDom],
  );

  const handleAcceptAllChanges = useCallback(() => {
    if (!paperRef.current) return;
    paperRef.current.querySelectorAll('ins.ed-suggest-ins').forEach((el) => unwrapElement(el));
    paperRef.current.querySelectorAll('del.ed-suggest-del').forEach((el) => el.remove());
    setActiveChangeId(null);
    syncFromDom();
  }, [syncFromDom]);

  const handleRejectAllChanges = useCallback(() => {
    if (!paperRef.current) return;
    paperRef.current.querySelectorAll('ins.ed-suggest-ins').forEach((el) => el.remove());
    paperRef.current.querySelectorAll('del.ed-suggest-del').forEach((el) => unwrapElement(el));
    setActiveChangeId(null);
    syncFromDom();
  }, [syncFromDom]);

  /* Focus & scroll to a tracked change on the paper canvas */
  const handleSelectChange = useCallback((changeId: string) => {
    setActiveChangeId(changeId);
    if (!paperRef.current) return;
    paperRef.current.querySelectorAll('[data-active-change]').forEach((el) => el.removeAttribute('data-active-change'));
    const targets = paperRef.current.querySelectorAll<HTMLElement>(`[data-change-id="${changeId}"]`);
    targets.forEach((el) => el.setAttribute('data-active-change', 'true'));
    targets[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  /* â”€â”€ Phase 4: Inline Comments Actions â”€â”€ */
  const handleSelectComment = useCallback((commentId: string) => {
    setActiveCommentId(commentId);
    if (!paperRef.current) return;
    paperRef.current.querySelectorAll('[data-active-comment]').forEach((el) => el.removeAttribute('data-active-comment'));
    const targets = paperRef.current.querySelectorAll<HTMLElement>(`[data-comment-id="${commentId}"]`);
    targets.forEach((el) => el.setAttribute('data-active-comment', 'true'));
    targets[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const handleStartAddComment = useCallback(() => {
    if (pendingComment && paperRef.current) {
      paperRef.current.querySelectorAll(`[data-comment-id="${pendingComment.id}"]`).forEach((el) => unwrapElement(el));
    }

    const newId = `cmt-${Date.now()}`;
    let selectedStr = '';

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && paperRef.current && paperRef.current.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      selectedStr = sanitizeTextEncoding(range.toString().trim());
      if (selectedStr) {
        const markEl = document.createElement('mark');
        markEl.className = 'ed-comment-anchor';
        markEl.setAttribute('data-comment-id', newId);
        try {
          range.surroundContents(markEl);
        } catch {
          const frag = range.extractContents();
          markEl.appendChild(frag);
          range.insertNode(markEl);
        }
        sel.removeAllRanges();
      }
    }

    setPendingComment({ id: newId, selectedText: selectedStr });
    setPendingCommentText('');
    setActiveTab('comments');
  }, [pendingComment]);

  const handleCancelPendingComment = useCallback(() => {
    if (pendingComment && paperRef.current) {
      paperRef.current.querySelectorAll(`[data-comment-id="${pendingComment.id}"]`).forEach((el) => unwrapElement(el));
    }
    setPendingComment(null);
    setPendingCommentText('');
  }, [pendingComment]);

  const handleSubmitPendingComment = useCallback(async () => {
    const body = pendingCommentText.trim();
    if (!pendingComment || !body) return;

    const nowIso = new Date().toISOString();
    const newComment: DocumentComment = {
      id: pendingComment.id,
      report_id: reportId,
      author_name: authorName,
      selected_text: pendingComment.selectedText || t.edCommentDocLevel,
      comment_text: body,
      replies: [],
      resolved: false,
      created_at: nowIso,
      updated_at: nowIso,
    };

    const nextList = [...comments, newComment];
    saveCommentsLocal(nextList);
    setPendingComment(null);
    setPendingCommentText('');
    setActiveCommentId(newComment.id);
    syncFromDom();

    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/comments`, {
        id: newComment.id,
        selected_text: newComment.selected_text,
        comment_text: newComment.comment_text,
      });
      if (res.data?.comment) {
        saveCommentsLocal(nextList.map((c) => (c.id === newComment.id ? res.data.comment : c)));
      }
    } catch {
      /* Persisted in localStorage */
    }
  }, [pendingComment, pendingCommentText, reportId, authorName, t.edCommentDocLevel, comments, saveCommentsLocal, syncFromDom]);

  const handleReplyComment = useCallback(
    async (commentId: string, replyText: string) => {
      const nowIso = new Date().toISOString();
      const newReply = {
        id: `rpl-${Date.now()}`,
        author_name: authorName,
        text: replyText,
        created_at: nowIso,
      };
      const nextList = comments.map((c) =>
        c.id === commentId ? { ...c, replies: [...(c.replies || []), newReply] } : c,
      );
      saveCommentsLocal(nextList);

      try {
        const res = await api.post(`/api/contracts/${reportId}/editor/comments/${commentId}/reply`, {
          reply_text: replyText,
        });
        if (res.data?.comment) {
          saveCommentsLocal(nextList.map((c) => (c.id === commentId ? res.data.comment : c)));
        }
      } catch {
        /* Persisted in localStorage */
      }
    },
    [authorName, comments, reportId, saveCommentsLocal],
  );

  const handleToggleResolveComment = useCallback(
    async (commentId: string, resolved: boolean) => {
      const nextList = comments.map((c) => (c.id === commentId ? { ...c, resolved } : c));
      saveCommentsLocal(nextList);

      if (paperRef.current) {
        paperRef.current.querySelectorAll<HTMLElement>(`[data-comment-id="${commentId}"]`).forEach((el) => {
          if (resolved) el.setAttribute('data-resolved', 'true');
          else el.removeAttribute('data-resolved');
        });
        syncFromDom();
      }

      try {
        await api.patch(`/api/contracts/${reportId}/editor/comments/${commentId}/resolve`, { resolved });
      } catch {
        /* Persisted in localStorage */
      }
    },
    [comments, reportId, saveCommentsLocal, syncFromDom],
  );

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      const nextList = comments.filter((c) => c.id !== commentId);
      saveCommentsLocal(nextList);
      if (activeCommentId === commentId) setActiveCommentId(null);

      if (paperRef.current) {
        paperRef.current.querySelectorAll(`[data-comment-id="${commentId}"]`).forEach((el) => unwrapElement(el));
        syncFromDom();
      }

      try {
        await api.delete(`/api/contracts/${reportId}/editor/comments/${commentId}`);
      } catch {
        /* Persisted in localStorage */
      }
    },
    [comments, activeCommentId, reportId, saveCommentsLocal, syncFromDom],
  );

  const filteredComments = useMemo(() => {
    if (commentFilter === 'open') return comments.filter((c) => !c.resolved);
    if (commentFilter === 'resolved') return comments.filter((c) => c.resolved);
    return comments;
  }, [comments, commentFilter]);

  const openCommentsCount = useMemo(() => comments.filter((c) => !c.resolved).length, [comments]);

  /* â”€â”€ Phase 5: AI Clause Assistant, Compliance Re-Check & DOCX Export â”€â”€ */
  const handleToggleAiAssistant = useCallback(() => {
    if (!aiAssistOpen && paperRef.current) {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && paperRef.current.contains(sel.anchorNode)) {
        setAiSelectedSeed(sel.toString().trim());
      } else {
        setAiSelectedSeed('');
      }
    }
    setAiAssistOpen((o) => !o);
  }, [aiAssistOpen]);

  const handleApplyAiRevision = useCallback(
    (originalText: string, revisedText: string, asSuggestion: boolean) => {
      if (!paperRef.current) return;
      const origClean = originalText.trim();
      const revClean = revisedText.trim();
      if (!revClean) return;

      const nowIso = new Date().toISOString();
      const changeId = `chg-${Date.now()}`;

      const replacementHtml = asSuggestion
        ? `<del class="ed-suggest-del" data-change-id="${changeId}" data-author="${escapeHtml(authorName)}" data-time="${nowIso}">${escapeHtml(origClean)}</del><ins class="ed-suggest-ins" data-change-id="${changeId}" data-author="${escapeHtml(authorName)}" data-time="${nowIso}">${escapeHtml(revClean)}</ins>`
        : escapeHtml(revClean);

      const curHtml = paperRef.current.innerHTML;
      const escapedOrig = escapeHtml(origClean);
      if (origClean && curHtml.includes(escapedOrig)) {
        paperRef.current.innerHTML = curHtml.replace(escapedOrig, replacementHtml);
      } else {
        paperRef.current.innerHTML += `<section class="ed-clause-block"><p class="ed-clause-body">${replacementHtml}</p></section>`;
      }

      if (asSuggestion) {
        setActiveTab('changes');
        setActiveChangeId(changeId);
      }
      setAiAssistOpen(false);
      syncFromDom();
    },
    [authorName, syncFromDom],
  );

  const handleRecheckCompliance = useCallback(async () => {
    const htmlSnapshot = paperRef.current?.innerHTML || currentHtml;
    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/recheck`, {
        content_html: htmlSnapshot,
      });
      if (res.data && typeof res.data.updated_score === 'number') {
        setRecheckResult(res.data);
        return;
      }
    } catch {
      /* Fallback to local compliance delta calculation */
    }

    const baseScore = summary?.skor_kepatuhan ?? 70;
    const clauses = pasalResults || [];
    const risky = clauses.filter((c) => c.status === 'BERESIKO' || c.status === 'FATAL');
    const tmp = document.createElement('div');
    tmp.innerHTML = htmlSnapshot;
    tmp.querySelectorAll('del.ed-suggest-del').forEach((d) => d.remove());
    const plain = tmp.textContent || '';

    let resolvedRisks = 0;
    for (const r of risky) {
      const orig = (r.isi_pasal || '').trim();
      if (orig && !plain.includes(orig)) {
        resolvedRisks += 1;
      }
    }
    const totalClauses = Math.max(clauses.length, 1);
    const bonus = Math.round((resolvedRisks / totalClauses) * 100);
    setRecheckResult({
      previous_score: baseScore,
      updated_score: Math.min(100, baseScore + bonus),
      resolved_risks: resolvedRisks,
      total_risks: risky.length,
    });
  }, [currentHtml, reportId, summary, pasalResults]);

  const handleExportDocx = useCallback(async () => {
    const htmlSnapshot = paperRef.current?.innerHTML || currentHtml;
    const baseName = stripExt(filename);

    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/export/docx`, {
        content_html: htmlSnapshot,
      });
      if (res.data?.data) {
        const binary = atob(res.data.data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const blob = new Blob([bytes], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.data.filename || `${baseName}_edited.docx`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }
    } catch {
      /* Client-side Word-compatible document fallback */
    }

    const tmp = document.createElement('div');
    tmp.innerHTML = htmlSnapshot;
    tmp.querySelectorAll('del.ed-suggest-del').forEach((el) => el.remove());
    const wordHtml = `<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><title>${escapeHtml(baseName)}</title><style>body{font-family:'Times New Roman',serif;font-size:12pt;line-height:1.6;}h1{font-size:18pt;}h2{font-size:14pt;margin-top:16pt;}table{border-collapse:collapse;width:100%;}th,td{border:1px solid #333;padding:6pt;}</style></head><body>${tmp.innerHTML}</body></html>`;
    const blob = new Blob([wordHtml], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}_edited.doc`;
    a.click();
    URL.revokeObjectURL(url);
  }, [currentHtml, filename, reportId]);

  const handleReImportOriginal = useCallback(async () => {
    setIsLoadingDraft(true);
    setSaveStatus('saving');
    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/re-extract`);
      if (res.data?.content_html) {
        userHasEditedRef.current = false;
        let nextHtml = sanitizeTextEncoding(res.data.content_html);
        if (isGarbledDraft(nextHtml) && Array.isArray(pasalResults) && pasalResults.length > 0) {
          const docTitle = summary?.jenis_dokumen || (filename ? filename.replace(/\.[^/.]+$/, '') : 'Dokumen Kontrak');
          const parts: string[] = [`<h1 class="ed-paper-title">${escapeHtml(docTitle)}</h1>`];
          if (summary?.pokok_perjanjian) {
            parts.push(`<p class="ed-clause-subheading" style="text-align: center;"><strong>${escapeHtml(summary.pokok_perjanjian)}</strong></p>`);
          }
          if (summary?.pihak_pertama || summary?.pihak_kedua) {
            parts.push(`<p class="ed-doc-p" style="text-align: center; margin-bottom: 24px;">Antara <strong>${escapeHtml(summary.pihak_pertama || '-')}</strong> dan <strong>${escapeHtml(summary.pihak_kedua || '-')}</strong></p>`);
          }
          pasalResults.forEach((c) => {
            const pasalTitle = (c.pasal || c.judul || '').trim();
            const isiText = (c.isi_pasal || c.deskripsi || c.teks || '').trim();
            if (pasalTitle) parts.push(`<h2 class="ed-clause-heading">${escapeHtml(pasalTitle)}</h2>`);
            if (isiText) {
              isiText.split('\n').forEach((line: string) => {
                const trimmed = line.trim();
                if (trimmed) parts.push(`<p class="ed-doc-p">${escapeHtml(trimmed)}</p>`);
              });
            }
          });
          nextHtml = parts.join('\n');
          void api.put(`/api/contracts/${reportId}/editor`, { content_html: nextHtml }).catch(() => {});
        }
        localStorage.setItem(localCacheKey, nextHtml);
        setHistory([nextHtml]);
        setHistoryIdx(0);
        if (res.data.version) setDraftVersion(res.data.version);
        setSaveStatus('saved');
        if (paperRef.current) {
          paperRef.current.innerHTML = nextHtml;
        }
      }
    } catch (err) {
      console.error('Failed to re-extract document:', err);
    } finally {
      setIsLoadingDraft(false);
    }
  }, [reportId, localCacheKey]);

  /* Auto-scan paper canvas and apply recommendation highlights */
  useEffect(() => {
    if (!paperRef.current || isLoadingDraft) return;
    const paper = paperRef.current;
    recommendations.forEach((rec) => {
      if (rec.state === 'pending') {
        highlightClauseInDom(paper, rec.id, rec.originalText, rec.status);
      }
    });
  }, [isLoadingDraft, recommendations]);

  const handleSelectRecommendation = useCallback((recId: string) => {
    setActiveRecId(recId);
    if (!paperRef.current) return;
    paperRef.current.querySelectorAll('[data-active-rec]').forEach((el) => el.removeAttribute('data-active-rec'));
    const targets = paperRef.current.querySelectorAll<HTMLElement>(`[data-rec-id="${recId}"]`);
    targets.forEach((el) => el.setAttribute('data-active-rec', 'true'));
    targets[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const handleTextChangeRecommendation = useCallback((recId: string, newText: string) => {
    setRecommendations((prev) =>
      prev.map((r) => (r.id === recId ? { ...r, suggestedRevision: newText } : r))
    );
  }, []);

  const handleAiRefineRecommendation = useCallback(
    async (recId: string) => {
      const rec = recommendations.find((r) => r.id === recId);
      if (!rec) return;
      setGeneratingRecId(recId);
      try {
        const res = await api.post(`/api/contracts/${reportId}/editor/ai-assist`, {
          clause_text: rec.originalText,
          preset: 'compliance',
          recommendation: rec.explanation || rec.regulation,
        });
        if (res.data?.rewritten) {
          handleTextChangeRecommendation(recId, res.data.rewritten);
        }
      } catch {
        /* Fallback to synthesized clause */
        const fallbackText = generateInitialRevision(rec.originalText, rec.explanation, rec.status);
        handleTextChangeRecommendation(recId, fallbackText);
      } finally {
        setGeneratingRecId(null);
      }
    },
    [recommendations, reportId, handleTextChangeRecommendation]
  );

  const handleApplyRecommendation = useCallback(
    (recId: string) => {
      if (!paperRef.current) return;
      const rec = recommendations.find((r) => r.id === recId);
      if (!rec) return;

      const success = replaceRecommendationMark(
        paperRef.current,
        recId,
        rec.suggestedRevision,
        mode === 'suggest',
        authorName
      );

      if (success) {
        setRecommendations((prev) =>
          prev.map((r) => (r.id === recId ? { ...r, state: 'applied' } : r))
        );
        if (activeRecId === recId) setActiveRecId(null);
        syncFromDom();
      }
    },
    [recommendations, mode, authorName, activeRecId, syncFromDom]
  );

  const handleDismissRecommendation = useCallback(
    (recId: string) => {
      if (!paperRef.current) return;
      unwrapRecommendationMark(paperRef.current, recId);
      setRecommendations((prev) =>
        prev.map((r) => (r.id === recId ? { ...r, state: 'dismissed' } : r))
      );
      if (activeRecId === recId) setActiveRecId(null);
      syncFromDom();
    },
    [activeRecId, syncFromDom]
  );

  const handleApplyAllRecommendations = useCallback(() => {
    if (!paperRef.current) return;
    const pending = recommendations.filter((r) => r.state === 'pending');
    pending.forEach((rec) => {
      if (paperRef.current) {
        replaceRecommendationMark(
          paperRef.current,
          rec.id,
          rec.suggestedRevision,
          mode === 'suggest',
          authorName
        );
      }
    });
    setRecommendations((prev) =>
      prev.map((r) => (r.state === 'pending' ? { ...r, state: 'applied' } : r))
    );
    setActiveRecId(null);
    syncFromDom();
  }, [recommendations, mode, authorName, syncFromDom]);

  /* Clicking a recommendation, tracked change or comment highlight directly on the paper selects its card in the rail */
  const handlePaperClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!paperRef.current) return;
    const recEl = (e.target as HTMLElement).closest<HTMLElement>('.ed-rec-highlight');
    if (recEl) {
      const recId = recEl.getAttribute('data-rec-id');
      if (recId) {
        setActiveTab('recommendations');
        handleSelectRecommendation(recId);
        return;
      }
    }
    const commentEl = findCommentElement(e.target as Node, paperRef.current);
    if (commentEl) {
      const cid = commentEl.getAttribute('data-comment-id');
      if (cid) {
        setActiveTab('comments');
        handleSelectComment(cid);
        return;
      }
    }
    const suggestEl = findSuggestElement(e.target as Node, paperRef.current);
    if (suggestEl) {
      const id = suggestEl.getAttribute('data-change-id');
      if (id) {
        setActiveTab('changes');
        handleSelectChange(id);
        return;
      }
    }
    /* If user clicks on empty paper padding or background, ensure caret is placed */
    if (e.target === paperRef.current && !isReadOnly) {
      paperRef.current.focus();
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && paperRef.current && !isReadOnly) {
      paperRef.current.focus();
    }
  };

  /* Update toolbar active formatting state when cursor moves inside paper */
  useEffect(() => {
    const onSelectionChange = () => {
      const sel = document.getSelection();
      if (!sel || !paperRef.current || !sel.anchorNode || !paperRef.current.contains(sel.anchorNode)) {
        return;
      }
      try {
        const bold = document.queryCommandState('bold');
        const italic = document.queryCommandState('italic');
        const underline = document.queryCommandState('underline');
        const strike = document.queryCommandState('strikeThrough');
        const subscript = document.queryCommandState('subscript');
        const superscript = document.queryCommandState('superscript');
        const alignCenter = document.queryCommandState('justifyCenter');
        const alignRight = document.queryCommandState('justifyRight');
        const alignJustify = document.queryCommandState('justifyFull');
        const align = alignCenter ? 'center' : alignRight ? 'right' : alignJustify ? 'justify' : 'left';

        let blockTag = 'p';
        let node: Node | null = sel.anchorNode;
        while (node && node !== paperRef.current) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const tag = (node as HTMLElement).tagName.toLowerCase();
            if (['h1', 'h2', 'h3', 'blockquote', 'p'].includes(tag)) {
              blockTag = tag;
              break;
            }
          }
          node = node.parentNode;
        }

        setActiveFormat((prev) => {
          if (
            prev.bold === bold &&
            prev.italic === italic &&
            prev.underline === underline &&
            prev.strike === strike &&
            prev.subscript === subscript &&
            prev.superscript === superscript &&
            prev.blockTag === blockTag &&
            prev.align === align
          ) {
            return prev;
          }
          return {
            ...prev,
            bold,
            italic,
            underline,
            strike,
            subscript,
            superscript,
            blockTag,
            align,
          };
        });
      } catch {
        /* Ignore selection state errors in unsupported browsers */
      }
    };

    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  const handleExecCommand = useCallback(
    (cmd: string, value?: string) => {
      if (isReadOnly || !paperRef.current) return;
      paperRef.current.focus();
      document.execCommand(cmd, false, value);
      syncFromDom();
    },
    [isReadOnly, syncFromDom],
  );

  const handleBlockTagChange = useCallback(
    (tag: string) => {
      if (isReadOnly || !paperRef.current) return;
      paperRef.current.focus();
      document.execCommand('formatBlock', false, `<${tag}>`);
      setActiveFormat((prev) => ({ ...prev, blockTag: tag }));
      syncFromDom();
    },
    [isReadOnly, syncFromDom],
  );

  const handleFontFamilyChange = useCallback(
    (fontFamily: string) => {
      if (isReadOnly || !paperRef.current) return;
      paperRef.current.style.fontFamily = fontFamily;
      setActiveFormat((prev) => ({ ...prev, fontFamily }));
    },
    [isReadOnly],
  );

  const handleFontSizeChange = useCallback(
    (fontSizePt: number) => {
      if (isReadOnly || !paperRef.current) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && paperRef.current.contains(sel.anchorNode)) {
        const span = document.createElement('span');
        span.style.fontSize = `${fontSizePt}pt`;
        try {
          const range = sel.getRangeAt(0);
          range.surroundContents(span);
        } catch {
          document.execCommand('fontSize', false, '3');
        }
        syncFromDom();
      } else {
        paperRef.current.style.fontSize = `${fontSizePt}pt`;
      }
      setActiveFormat((prev) => ({ ...prev, fontSizePt }));
    },
    [isReadOnly, syncFromDom],
  );

  const handleLineSpacingChange = useCallback((lineSpacing: string) => {
    if (!paperRef.current) return;
    paperRef.current.style.lineHeight = lineSpacing;
    setActiveFormat((prev) => ({ ...prev, lineSpacing }));
  }, []);

  const handleZoomChange = useCallback((zoom: number) => {
    setActiveFormat((prev) => ({ ...prev, zoom }));
  }, []);

  const handleInsertTable = useCallback(() => {
    if (isReadOnly || !paperRef.current) return;
    paperRef.current.focus();
    const tableHtml = `
      <table class="ed-doc-table">
        <thead>
          <tr>
            <th>${escapeHtml(t.edTableHeader1)}</th>
            <th>${escapeHtml(t.edTableHeader2)}</th>
            <th>${escapeHtml(t.edTableHeader3)}</th>
          </tr>
        </thead>
        <tbody>
          <tr><td>1.</td><td>—</td><td>—</td></tr>
          <tr><td>2.</td><td>—</td><td>—</td></tr>
        </tbody>
      </table>
      <p><br/></p>
    `;
    document.execCommand('insertHTML', false, tableHtml);
    syncFromDom();
  }, [isReadOnly, syncFromDom, t]);

  const handleInsertClause = useCallback(() => {
    if (isReadOnly || !paperRef.current) return;
    paperRef.current.focus();
    const clauseHtml = `
      <section class="ed-clause-block">
        <h2 class="ed-clause-heading">${escapeHtml(t.edNewClauseTitle)}</h2>
        <p class="ed-clause-body">${escapeHtml(t.edNewClauseBody)}</p>
      </section>
    `;
    document.execCommand('insertHTML', false, clauseHtml);
    syncFromDom();
  }, [isReadOnly, syncFromDom, t]);

  const handleInsertChecklist = useCallback(() => {
    if (isReadOnly || !paperRef.current) return;
    paperRef.current.focus();
    const checkHtml = `<div class="ed-checklist-row"><input type="checkbox" /> <span>Item kewajiban kontrak</span></div>`;
    document.execCommand('insertHTML', false, checkHtml);
    syncFromDom();
  }, [isReadOnly, syncFromDom]);

  const handleInsertLink = useCallback(() => {
    if (isReadOnly || !paperRef.current) return;
    const url = window.prompt(t.edLinkPrompt, 'https://');
    if (!url || url === 'https://') return;
    paperRef.current.focus();
    document.execCommand('createLink', false, url);
    syncFromDom();
  }, [isReadOnly, syncFromDom, t]);

  const handleInsertPageBreak = useCallback(() => {
    if (isReadOnly || !paperRef.current) return;
    paperRef.current.focus();
    const pageBreakHtml = '<div class="ed-page-break" contenteditable="false" role="separator" aria-label="Page Break" data-page-break="true"></div><p><br></p>';
    document.execCommand('insertHTML', false, pageBreakHtml);
    syncFromDom();
  }, [isReadOnly, syncFromDom]);

  /* Keyboard shortcuts + Suggesting mode (Track Changes) interception */
  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const isFormField = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const mod = e.ctrlKey || e.metaKey;
    if (!isFormField && mod && e.key === 'Enter') {
      e.preventDefault();
      handleInsertPageBreak();
      return;
    }
    if (mod && e.altKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      handleStartAddComment();
      return;
    }
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (paperRef.current) void persistDraft(paperRef.current.innerHTML);
      return;
    }
    if (mod && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      setFindOpen((o) => !o);
      return;
    }
    if (!isFormField && mod && !e.shiftKey && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }
    if (!isFormField && ((mod && e.key.toLowerCase() === 'y') || (mod && e.shiftKey && e.key.toLowerCase() === 'z'))) {
      e.preventDefault();
      handleRedo();
      return;
    }

    /* Track Changes interception when in Suggesting mode */
    if (mode !== 'suggest' || !paperRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !paperRef.current.contains(sel.anchorNode)) return;
    const range = sel.getRangeAt(0);
    const nowIso = new Date().toISOString();

    if (e.key === 'Backspace' || e.key === 'Delete') {
      if (!range.collapsed) {
        const selectedStr = range.toString();
        if (!selectedStr) return;
        e.preventDefault();
        const changeId = `chg-${Date.now()}`;
        const delEl = document.createElement('del');
        delEl.className = 'ed-suggest-del';
        delEl.setAttribute('data-change-id', changeId);
        delEl.setAttribute('data-author', authorName);
        delEl.setAttribute('data-time', nowIso);
        delEl.textContent = selectedStr;
        range.deleteContents();
        range.insertNode(delEl);
        range.setStartAfter(delEl);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        syncFromDom();
        return;
      }

      const insideIns = findSuggestElement(range.startContainer, paperRef.current, 'INS');
      if (insideIns) return;

      const insideDel = findSuggestElement(range.startContainer, paperRef.current, 'DEL');
      if (insideDel) {
        e.preventDefault();
        if (e.key === 'Backspace') range.setStartBefore(insideDel);
        else range.setStartAfter(insideDel);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }

      if (range.startContainer.nodeType === Node.TEXT_NODE) {
        const textNode = range.startContainer as Text;
        const offset = range.startOffset;
        if (e.key === 'Backspace' && offset > 0) {
          e.preventDefault();
          const charToDel = textNode.data.slice(offset - 1, offset);
          const charRange = document.createRange();
          charRange.setStart(textNode, offset - 1);
          charRange.setEnd(textNode, offset);
          charRange.deleteContents();

          const nextNode = textNode.splitText(offset - 1);
          const prevSib = nextNode.previousSibling as HTMLElement | null;
          if (prevSib && prevSib.nodeType === Node.ELEMENT_NODE && prevSib.tagName === 'DEL' && prevSib.classList.contains('ed-suggest-del')) {
            prevSib.textContent = charToDel + (prevSib.textContent || '');
            range.setStartBefore(prevSib);
          } else {
            const delEl = document.createElement('del');
            delEl.className = 'ed-suggest-del';
            delEl.setAttribute('data-change-id', `chg-${Date.now()}`);
            delEl.setAttribute('data-author', authorName);
            delEl.setAttribute('data-time', nowIso);
            delEl.textContent = charToDel;
            nextNode.parentNode?.insertBefore(delEl, nextNode);
            range.setStartBefore(delEl);
          }
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          syncFromDom();
          return;
        }
        if (e.key === 'Delete' && offset < textNode.length) {
          e.preventDefault();
          const charToDel = textNode.data.slice(offset, offset + 1);
          const charRange = document.createRange();
          charRange.setStart(textNode, offset);
          charRange.setEnd(textNode, offset + 1);
          charRange.deleteContents();

          const delEl = document.createElement('del');
          delEl.className = 'ed-suggest-del';
          delEl.setAttribute('data-change-id', `chg-${Date.now()}`);
          delEl.setAttribute('data-author', authorName);
          delEl.setAttribute('data-time', nowIso);
          delEl.textContent = charToDel;
          charRange.insertNode(delEl);
          range.setStartAfter(delEl);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          syncFromDom();
          return;
        }
      }
    }

    if (e.key.length === 1 && !mod && !e.altKey) {
      if (!range.collapsed) {
        const selectedStr = range.toString();
        e.preventDefault();
        const changeId = `chg-${Date.now()}`;

        const delEl = document.createElement('del');
        delEl.className = 'ed-suggest-del';
        delEl.setAttribute('data-change-id', changeId);
        delEl.setAttribute('data-author', authorName);
        delEl.setAttribute('data-time', nowIso);
        delEl.textContent = selectedStr;

        const insEl = document.createElement('ins');
        insEl.className = 'ed-suggest-ins';
        insEl.setAttribute('data-change-id', changeId);
        insEl.setAttribute('data-author', authorName);
        insEl.setAttribute('data-time', nowIso);
        const insText = document.createTextNode(e.key);
        insEl.appendChild(insText);

        range.deleteContents();
        range.insertNode(insEl);
        range.insertNode(delEl);

        range.setStart(insText, 1);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        syncFromDom();
        return;
      }

      const insideIns = findSuggestElement(range.startContainer, paperRef.current, 'INS');
      if (insideIns) return;

      e.preventDefault();
      const changeId = `chg-${Date.now()}`;
      const insEl = document.createElement('ins');
      insEl.className = 'ed-suggest-ins';
      insEl.setAttribute('data-change-id', changeId);
      insEl.setAttribute('data-author', authorName);
      insEl.setAttribute('data-time', nowIso);
      const insText = document.createTextNode(e.key);
      insEl.appendChild(insText);

      range.insertNode(insEl);
      range.setStart(insText, 1);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      syncFromDom();
    }
  };

  /* Compute plain text statistics & search match count */
  const { wordCount, charCount, matchCount } = useMemo(() => {
    const tmp = document.createElement('div');
    tmp.innerHTML = currentHtml;
    const plain = (tmp.textContent || '').trim();
    const words = plain ? plain.split(/\s+/).length : 0;
    const chars = plain.length;

    let matches = 0;
    if (findQuery.trim()) {
      const re = new RegExp(escapeRegExp(findQuery.trim()), 'gi');
      matches = (plain.match(re) || []).length;
    }
    return { wordCount: words, charCount: chars, matchCount: matches };
  }, [currentHtml, findQuery]);

  const handleReplaceOne = (findText: string, replaceText: string) => {
    if (isReadOnly || !paperRef.current || !findText.trim()) return;
    const re = new RegExp(escapeRegExp(findText), 'i');
    const nextHtml = paperRef.current.innerHTML.replace(re, escapeHtml(replaceText));
    paperRef.current.innerHTML = nextHtml;
    commitSnapshot(nextHtml);
  };

  const handleReplaceAll = (findText: string, replaceText: string) => {
    if (isReadOnly || !paperRef.current || !findText.trim()) return;
    const re = new RegExp(escapeRegExp(findText), 'gi');
    const nextHtml = paperRef.current.innerHTML.replace(re, escapeHtml(replaceText));
    paperRef.current.innerHTML = nextHtml;
    commitSnapshot(nextHtml);
  };

  /* â”€â”€ Right-click context menu (in-app replacement for the browser menu) â”€â”€ */
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    hasSelection: boolean;
    changeId: string | null;
  } | null>(null);
  const closeCtxMenu = useCallback(() => setCtxMenu(null), []);

  const handlePaperContextMenu = (e: React.MouseEvent<HTMLElement>) => {
    if (!paperRef.current) return;
    e.preventDefault();
    const sel = window.getSelection();
    const hasSelection = !!sel && !sel.isCollapsed && paperRef.current.contains(sel.anchorNode);
    const suggestEl = findSuggestElement(e.target as Node, paperRef.current);
    setCtxMenu({
      x: e.clientX,
      y: e.clientY,
      hasSelection,
      changeId: suggestEl?.getAttribute('data-change-id') || null,
    });
  };

  const handleClipboardCopy = (cut: boolean) => {
    if (!paperRef.current) return;
    paperRef.current.focus();
    document.execCommand(cut ? 'cut' : 'copy');
    if (cut) syncFromDom();
  };

  const handleClipboardPaste = async (plain: boolean) => {
    if (isReadOnly || !paperRef.current) return;
    const paper = paperRef.current;
    try {
      if (!plain && navigator.clipboard?.read) {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          if (item.types.includes('text/html')) {
            const htmlText = await (await item.getType('text/html')).text();
            paper.focus();
            document.execCommand('insertHTML', false, htmlText);
            syncFromDom();
            return;
          }
        }
      }
      const text = await navigator.clipboard.readText();
      paper.focus();
      document.execCommand('insertText', false, text);
      syncFromDom();
    } catch {
      window.alert(t.edCtxPasteBlocked);
    }
  };

  const handleSelectAllText = () => {
    if (!paperRef.current) return;
    paperRef.current.focus();
    document.execCommand('selectAll');
  };

  const handleAskAiOnSelection = () => {
    if (!paperRef.current) return;
    const sel = window.getSelection();
    setAiSelectedSeed(
      sel && !sel.isCollapsed && paperRef.current.contains(sel.anchorNode) ? sel.toString().trim() : '',
    );
    setAiAssistOpen(true);
  };

  const buildCtxEntries = (): ContextMenuEntry[] => {
    if (!ctxMenu) return [];
    return (() => {
        const sel = ctxMenu.hasSelection;
        const ro = isReadOnly;
        const list: ContextMenuEntry[] = [];
        if (ctxMenu.changeId) {
          const cid = ctxMenu.changeId;
          list.push(
            { type: 'item', key: 'accept', label: t.edCtxAcceptChange, icon: <Check size={15} />, disabled: ro, onSelect: () => handleAcceptChange(cid) },
            { type: 'item', key: 'reject', label: t.edCtxRejectChange, icon: <X size={15} />, disabled: ro, danger: true, onSelect: () => handleRejectChange(cid) },
            { type: 'separator', key: 's0' },
          );
        }
        list.push(
          { type: 'item', key: 'undo', label: t.edCtxUndo, icon: <Undo2 size={15} />, shortcut: 'Ctrl+Z', disabled: ro || historyIdx <= 0, onSelect: handleUndo },
          { type: 'item', key: 'redo', label: t.edCtxRedo, icon: <Redo2 size={15} />, shortcut: 'Ctrl+Y', disabled: ro || historyIdx >= history.length - 1, onSelect: handleRedo },
          { type: 'separator', key: 's1' },
          { type: 'item', key: 'cut', label: t.edCtxCut, icon: <Scissors size={15} />, shortcut: 'Ctrl+X', disabled: ro || !sel, onSelect: () => handleClipboardCopy(true) },
          { type: 'item', key: 'copy', label: t.edCtxCopy, icon: <Copy size={15} />, shortcut: 'Ctrl+C', disabled: !sel, onSelect: () => handleClipboardCopy(false) },
          { type: 'item', key: 'paste', label: t.edCtxPaste, icon: <ClipboardPaste size={15} />, shortcut: 'Ctrl+V', disabled: ro, onSelect: () => void handleClipboardPaste(false) },
          { type: 'item', key: 'paste-plain', label: t.edCtxPastePlain, icon: <ClipboardType size={15} />, shortcut: 'Ctrl+Shift+V', disabled: ro, onSelect: () => void handleClipboardPaste(true) },
          { type: 'item', key: 'select-all', label: t.edCtxSelectAll, icon: <TextSelect size={15} />, shortcut: 'Ctrl+A', onSelect: handleSelectAllText },
          { type: 'separator', key: 's2' },
          { type: 'item', key: 'bold', label: t.edCtxBold, icon: <Bold size={15} />, shortcut: 'Ctrl+B', disabled: ro || !sel, onSelect: () => handleExecCommand('bold') },
          { type: 'item', key: 'italic', label: t.edCtxItalic, icon: <Italic size={15} />, shortcut: 'Ctrl+I', disabled: ro || !sel, onSelect: () => handleExecCommand('italic') },
          { type: 'item', key: 'underline', label: t.edCtxUnderline, icon: <Underline size={15} />, shortcut: 'Ctrl+U', disabled: ro || !sel, onSelect: () => handleExecCommand('underline') },
          { type: 'item', key: 'clear', label: t.edCtxClearFormat, icon: <RemoveFormatting size={15} />, disabled: ro || !sel, onSelect: () => handleExecCommand('removeFormat') },
          { type: 'separator', key: 's3' },
          { type: 'item', key: 'comment', label: t.edCtxComment, icon: <MessageSquarePlus size={15} />, shortcut: 'Ctrl+Alt+M', onSelect: handleStartAddComment },
          { type: 'item', key: 'ai', label: t.edCtxAskAi, icon: <Sparkles size={15} />, disabled: ro, onSelect: handleAskAiOnSelection },
          { type: 'item', key: 'find', label: t.edCtxFind, icon: <Search size={15} />, shortcut: 'Ctrl+F', onSelect: () => setFindOpen(true) },
          { type: 'separator', key: 's4' },
          { type: 'item', key: 'link', label: t.edCtxInsertLink, icon: <Link2 size={15} />, disabled: ro || !sel, onSelect: handleInsertLink },
          { type: 'item', key: 'table', label: t.edCtxInsertTable, icon: <Table2 size={15} />, disabled: ro, onSelect: handleInsertTable },
          { type: 'item', key: 'clause', label: t.edCtxInsertClause, icon: <FilePlus2 size={15} />, disabled: ro, onSelect: handleInsertClause },
          { type: 'item', key: 'page-break', label: t.edInsertPageBreak, icon: <Scissors size={15} />, shortcut: 'Ctrl+Enter', disabled: ro, onSelect: handleInsertPageBreak },
        );
        return list;
      })();
  };

  return (
    <div className="ed-shell" onKeyDown={handleKeyDown}>
      {ctxMenu && (
        <EditorContextMenu x={ctxMenu.x} y={ctxMenu.y} getEntries={buildCtxEntries} onClose={closeCtxMenu} />
      )}
      {/* Tier 1: Document & Collaboration Topbar */}
      <header className="ed-topbar">
        <div className="ed-topbar-left">
          <button
            type="button"
            className="ed-back-btn"
            onClick={onBackToPreview}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{t.edBackPreview}</span>
          </button>
          <h2 className="ed-doc-title" title={filename}>{filename}</h2>
          <span className={'ed-status-pill ed-status-pill--' + saveStatus}>
            {saveStatus === 'saved' ? (
              <CheckCircle2 size={13} aria-hidden="true" />
            ) : (
              <Clock size={13} aria-hidden="true" />
            )}
            <span>
              {saveStatus === 'saving'
                ? t.edStatusSaving
                : saveStatus === 'unsaved'
                  ? t.edStatusUnsaved
                  : `${t.edStatusSaved || 'Tersimpan'} · v${draftVersion}`}
            </span>
          </span>
        </div>

        <div className="ed-topbar-right">
          {recommendations.length > 0 && (
            <button
              type="button"
              className="ed-save-btn"
              aria-pressed={activeTab === 'recommendations'}
              onClick={() => setActiveTab('recommendations')}
              title="Lihat Rekomendasi Klausul AI"
            >
              <Sparkles size={14} className="text-amber-500" aria-hidden="true" />
              <span>
                {t.edTabRecommendations || 'Rekomendasi AI'}
                {pendingRecommendationsCount > 0 ? ` (${pendingRecommendationsCount})` : ''}
              </span>
            </button>
          )}

          {pdfPreviewUrl && (
            <button
              type="button"
              className="ed-save-btn"
              aria-pressed={splitPdfOpen}
              onClick={() => setSplitPdfOpen((o) => !o)}
            >
              <Columns2 size={14} aria-hidden="true" />
              <span>{isDocx ? 'Original DOCX' : t.edSplitPdf}</span>
            </button>
          )}

          <button
            type="button"
            className="ed-save-btn"
            aria-pressed={aiAssistOpen}
            disabled={isReadOnly}
            onClick={handleToggleAiAssistant}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>{t.edAiAssistBtn}</span>
          </button>

          <button
            type="button"
            className="ed-save-btn"
            onClick={() => void handleRecheckCompliance()}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>{t.edRecheckBtn}</span>
          </button>

          <button
            type="button"
            className="ed-save-btn"
            onClick={() => void handleExportDocx()}
          >
            <Download size={14} aria-hidden="true" />
            <span>{t.edExportDocx}</span>
          </button>

          <button
            type="button"
            className="ed-save-btn"
            title={t.edReImportSource}
            onClick={() => setConfirmReImport(true)}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{t.edReImportSource}</span>
          </button>
          {confirmReImport && (
            <SimpleConfirmDialog
              title={t.edReImportSource}
              body={t.edConfirmReExtract || t.edReImportConfirm}
              confirmLabel={t.edReImportSource}
              onConfirm={() => void handleReImportOriginal()}
              onClose={() => setConfirmReImport(false)}
            />
          )}

          <button
            type="button"
            className="ed-save-btn"
            disabled={isReadOnly || saveStatus === 'saving'}
            onClick={() => {
              if (paperRef.current) void persistDraft(paperRef.current.innerHTML);
            }}
          >
            <Save size={14} aria-hidden="true" />
            <span>{t.edSaveNow}</span>
          </button>

          <div className="ed-mode-group" role="group" aria-label={t.edTitle}>
            <button
              type="button"
              className="ed-mode-btn"
              aria-pressed={mode === 'edit'}
              onClick={() => setMode('edit')}
            >
              <FileEdit size={14} aria-hidden="true" />
              <span>{t.edModeEdit}</span>
            </button>
            <button
              type="button"
              className="ed-mode-btn"
              aria-pressed={mode === 'suggest'}
              onClick={() => {
                setMode('suggest');
                setActiveTab('changes');
              }}
            >
              <GitCompareArrows size={14} aria-hidden="true" />
              <span>{t.edModeSuggest}</span>
            </button>
            <button
              type="button"
              className="ed-mode-btn"
              aria-pressed={mode === 'view'}
              onClick={() => setMode('view')}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{t.edModeView}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Tier 2: Word / Google Docs Formatting Ribbon */}
      <EditorRibbon
        disabled={isReadOnly}
        canUndo={historyIdx > 0}
        canRedo={historyIdx < history.length - 1}
        findOpen={findOpen}
        activeFormat={activeFormat}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onExecCommand={handleExecCommand}
        onBlockTagChange={handleBlockTagChange}
        onFontFamilyChange={handleFontFamilyChange}
        onFontSizeChange={handleFontSizeChange}
        onLineSpacingChange={handleLineSpacingChange}
        onZoomChange={handleZoomChange}
        onInsertTable={handleInsertTable}
        onInsertClause={handleInsertClause}
        onInsertPageBreak={handleInsertPageBreak}
        onInsertChecklist={handleInsertChecklist}
        onInsertLink={handleInsertLink}
        onAddComment={handleStartAddComment}
        onToggleFind={() => setFindOpen((o) => !o)}
        onPrint={() => window.print()}
      />

      {/* Suggesting mode active indicator bar */}
      {mode === 'suggest' && (
        <div className="ed-suggest-banner" role="status">
          <GitCompareArrows size={14} aria-hidden="true" />
          <span>{t.edSuggestBanner}</span>
        </div>
      )}

      {/* Compliance Re-Check Score Delta Banner */}
      {recheckResult && (
        <div className="ed-recheck-banner" role="status">
          <div className="ed-recheck-copy">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              {fill(t.edRecheckSummary, {
                prev: recheckResult.previous_score,
                next: recheckResult.updated_score,
                resolved: recheckResult.resolved_risks,
                total: recheckResult.total_risks,
              })}
            </span>
          </div>
          <button
            type="button"
            className="ed-tool-btn"
            aria-label={t.edCommentCancel}
            onClick={() => setRecheckResult(null)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Collapsible AI Clause Assistant Drawer */}
      {aiAssistOpen && (
        <EditorAiAssistant
          reportId={reportId}
          initialText={aiSelectedSeed}
          pasalResults={pasalResults}
          onApplyRevision={handleApplyAiRevision}
          onClose={() => setAiAssistOpen(false)}
        />
      )}

      {/* Collapsible Find & Replace Bar */}
      {findOpen && (
        <EditorFindReplace
          matchCount={matchCount}
          findQuery={findQuery}
          onFindQueryChange={setFindQuery}
          onReplaceOne={handleReplaceOne}
          onReplaceAll={handleReplaceAll}
          onClose={() => {
            setFindOpen(false);
            setFindQuery('');
          }}
          readOnly={isReadOnly}
        />
      )}

      {/* Main Split Workspace (Optional Original PDF + A4 Paper Canvas + Review Rail) */}
      <div className={'ed-workspace' + (splitPdfOpen && pdfPreviewUrl ? ' ed-workspace--split' : '')}>
        {splitPdfOpen && pdfPreviewUrl && (
          <div className="ed-split-pdf">
            {isDocx && splitDocxBuffer ? (
              <DocxViewer data={splitDocxBuffer} className="ed-split-frame" filename={filename} />
            ) : (
              <iframe
                className="ed-split-frame"
                src={pdfPreviewUrl}
                title={`${isDocx ? 'Original DOCX' : t.wsPdfViewer}: ${filename}`}
              />
            )}
          </div>
        )}

        <div
          ref={scrollContainerRef}
          className="ed-canvas-scroll"
          onClick={handleCanvasClick}
        >
          <div className="ed-canvas-layout">
            <div className="ed-paper-container">
              {isLoadingDraft && !history.length && (
                <div
                  className="ed-paper-loading"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '80px 24px',
                    color: '#64748b',
                    gap: '12px',
                  }}
                >
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      border: '3px solid #e2e8f0',
                      borderTopColor: '#3b82f6',
                      animation: 'spin 1s linear infinite',
                    }}
                  />
                  <p style={{ fontSize: '0.9rem', fontWeight: 500 }}>
                    {t.edLoadingDraft || 'Memuat dokumen teks lengkap…'}
                  </p>
                </div>
              )}
              <div
                ref={paperRef}
                className="ed-paper"
                role="textbox"
                aria-multiline="true"
                contentEditable={!isReadOnly}
                suppressContentEditableWarning
                tabIndex={0}
                spellCheck={false}
                aria-label={t.edTitle}
                onInput={syncFromDom}
                onClick={handlePaperClick}
                onContextMenu={handlePaperContextMenu}
                style={{
                  display: isLoadingDraft && !history.length ? 'none' : 'block',
                  zoom: activeFormat.zoom !== 100 ? `${activeFormat.zoom}%` : undefined,
                  fontFamily: activeFormat.fontFamily,
                  lineHeight: activeFormat.lineSpacing,
                }}
              />

              {/* Google Docs Floating Selection Action ("+" in right margin) */}
              <EditorSelectionPill
                getPaperElement={getPaperElement}
                getScrollContainer={getScrollContainer}
                onAddComment={handleStartAddComment}
                disabled={isReadOnly}
              />
            </div>

            {/* Google Docs Floating Gutter for Margin Comments */}
            <EditorFloatingGutter
              comments={filteredComments}
              activeCommentId={activeCommentId}
              pendingComment={pendingComment}
              pendingCommentText={pendingCommentText}
              getPaperElement={getPaperElement}
              onSelectComment={handleSelectComment}
              onReplyComment={(id, text) => void handleReplyComment(id, text)}
              onToggleResolveComment={(id, res) => void handleToggleResolveComment(id, res)}
              onDeleteComment={(id) => void handleDeleteComment(id)}
              onPendingTextChange={setPendingCommentText}
              onCancelPending={handleCancelPendingComment}
              onSubmitPending={() => void handleSubmitPendingComment()}
            />
          </div>
        </div>

        <aside className="ed-rail" aria-label={t.edTitle}>
          <div className="ed-rail-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              className="ed-rail-tab"
              aria-selected={activeTab === 'recommendations'}
              onClick={() => setActiveTab('recommendations')}
            >
              <Sparkles size={14} className="text-amber-500" aria-hidden="true" />
              <span>{t.edTabRecommendations || 'Rekomendasi AI'}</span>
              {pendingRecommendationsCount > 0 && (
                <span className="ed-rec-counter-pill">{pendingRecommendationsCount}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              className="ed-rail-tab"
              aria-selected={activeTab === 'changes'}
              onClick={() => setActiveTab('changes')}
            >
              <GitCompareArrows size={14} aria-hidden="true" />
              <span>{t.edTabChanges}</span>
              {trackedChanges.length > 0 && (
                <span className="ed-rail-count">{trackedChanges.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              className="ed-rail-tab"
              aria-selected={activeTab === 'comments'}
              onClick={() => setActiveTab('comments')}
            >
              <MessageSquareText size={14} aria-hidden="true" />
              <span>{t.edTabComments}</span>
              {openCommentsCount > 0 && (
                <span className="ed-rail-count">{openCommentsCount}</span>
              )}
            </button>
          </div>

          <div className="ed-rail-body" role="tabpanel">
            {activeTab === 'recommendations' ? (
              <EditorRecommendationsRail
                recommendations={recommendations}
                activeRecId={activeRecId}
                generatingRecId={generatingRecId}
                disabled={isReadOnly}
                onSelect={handleSelectRecommendation}
                onTextChange={handleTextChangeRecommendation}
                onAiRefine={handleAiRefineRecommendation}
                onApply={handleApplyRecommendation}
                onDismiss={handleDismissRecommendation}
                onApplyAll={handleApplyAllRecommendations}
              />
            ) : activeTab === 'changes' ? (
              trackedChanges.length > 0 ? (
                <div className="ed-changes-pane">
                  <div className="ed-changes-bulk">
                    <span className="ed-changes-summary">
                      {fill(t.edPendingCount, { n: trackedChanges.length })}
                    </span>
                    <div className="ed-changes-bulk-btns">
                      <button
                        type="button"
                        className="ed-bulk-btn ed-bulk-btn--accept"
                        disabled={isReadOnly}
                        onClick={handleAcceptAllChanges}
                      >
                        <Check size={12} aria-hidden="true" />
                        <span>{t.edAcceptAll}</span>
                      </button>
                      <button
                        type="button"
                        className="ed-bulk-btn ed-bulk-btn--reject"
                        disabled={isReadOnly}
                        onClick={handleRejectAllChanges}
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        <span>{t.edRejectAll}</span>
                      </button>
                    </div>
                  </div>

                  <div className="ed-changes-list">
                    {trackedChanges.map((chg) => (
                      <EditorSuggestionCard
                        key={chg.id}
                        change={chg}
                        isActive={activeChangeId === chg.id}
                        disabled={isReadOnly}
                        onSelect={handleSelectChange}
                        onAccept={handleAcceptChange}
                        onReject={handleRejectChange}
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <p className="ed-rail-empty">{t.edEmptyChanges}</p>
              )
            ) : (
              <div className="ed-comments-pane">
                <div className="ed-comments-toolbar">
                  <div className="ed-comments-filters" role="group">
                    <button
                      type="button"
                      className="ed-filter-pill"
                      aria-pressed={commentFilter === 'open'}
                      onClick={() => setCommentFilter('open')}
                    >
                      {t.edCommentFilterOpen}
                    </button>
                    <button
                      type="button"
                      className="ed-filter-pill"
                      aria-pressed={commentFilter === 'resolved'}
                      onClick={() => setCommentFilter('resolved')}
                    >
                      {t.edCommentFilterResolved}
                    </button>
                    <button
                      type="button"
                      className="ed-filter-pill"
                      aria-pressed={commentFilter === 'all'}
                      onClick={() => setCommentFilter('all')}
                    >
                      {t.edCommentFilterAll}
                    </button>
                  </div>

                  <button
                    type="button"
                    className="ed-new-comment-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleStartAddComment}
                  >
                    <MessageSquarePlus size={13} aria-hidden="true" />
                    <span>{t.edNewCommentBtn}</span>
                  </button>
                </div>

                {pendingComment && (
                  <div className="ed-comment-composer">
                    <div className="ed-comment-quote">
                      “{pendingComment.selectedText || t.edCommentDocLevel}”
                    </div>
                    <textarea
                      className="ed-comment-textarea"
                      rows={3}
                      placeholder={t.edCommentPlaceholder}
                      value={pendingCommentText}
                      onChange={(e) => setPendingCommentText(e.target.value)}
                      autoFocus
                    />
                    <div className="ed-comment-composer-actions">
                      <button
                        type="button"
                        className="ed-change-btn"
                        onClick={handleCancelPendingComment}
                      >
                        {t.edCommentCancel}
                      </button>
                      <button
                        type="button"
                        className="ed-change-btn ed-change-btn--accept"
                        disabled={!pendingCommentText.trim()}
                        onClick={() => void handleSubmitPendingComment()}
                      >
                        {t.edCommentPost}
                      </button>
                    </div>
                  </div>
                )}

                {filteredComments.length > 0 ? (
                  <div className="ed-comments-list">
                    {filteredComments.map((cmt) => (
                      <EditorCommentCard
                        key={cmt.id}
                        comment={cmt}
                        isActive={activeCommentId === cmt.id}
                        onSelect={handleSelectComment}
                        onReply={(id, text) => void handleReplyComment(id, text)}
                        onToggleResolve={(id, res) => void handleToggleResolveComment(id, res)}
                        onDelete={(id) => void handleDeleteComment(id)}
                      />
                    ))}
                  </div>
                ) : (
                  !pendingComment && <p className="ed-rail-empty">{t.edEmptyComments}</p>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Footer Status Bar (Word Count, Character Count, Mode & Zoom) */}
      <footer className="ed-statusbar">
        <div className="ed-statusbar-left">
          <span>{fill(t.edWordsCount, { n: wordCount })}</span>
          <span className="ed-statusbar-dot" aria-hidden="true">Â·</span>
          <span>{fill(t.edCharsCount, { n: charCount })}</span>
        </div>
        <div className="ed-statusbar-right">
          <span>{mode === 'edit' ? t.edModeEdit : mode === 'suggest' ? t.edModeSuggest : t.edModeView}</span>
          <span className="ed-statusbar-dot" aria-hidden="true">Â·</span>
          <span>{activeFormat.zoom}%</span>
        </div>
      </footer>
    </div>
  );
}
