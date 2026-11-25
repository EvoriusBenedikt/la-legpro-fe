import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowLeft, Bold, BookOpen, Check, CheckCircle2, ClipboardPaste, ClipboardType, Clock, Columns2, Copy, Download,
  FilePlus2, GitCompareArrows, Italic, Lightbulb, Link2, MessageSquarePlus, MoreHorizontal, Redo2,
  RemoveFormatting, RotateCcw, Save, Scissors, Search, ShieldCheck, Sparkles, Table2, TextSelect, Underline,
  Undo2, Users, X,
} from 'lucide-react';
import BilingualGlossaryPanel from './BilingualGlossaryPanel';
import type { ComplianceResult, ComplianceSummary } from '../ComplianceResultsViewer';
import { fill, useStrings } from '../../i18n';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';
import EditorRibbon, { type ActiveFormatState } from './EditorRibbon';
import EditorFindReplace from './EditorFindReplace';
import { type TrackedChange } from './EditorSuggestionCard';
import { type DocumentComment } from './EditorCommentCard';
import EditorAiAssistant from './EditorAiAssistant';
import EditorContextMenu, { type ContextMenuEntry } from './EditorContextMenu';
import EditorSelectionPill from './EditorSelectionPill';
import EditorFloatingGutter from './EditorFloatingGutter';
import EditorRecommendationsRail from './EditorRecommendationsRail';
import RecommendationHoverPopover from './RecommendationHoverPopover';
import { useRecommendationPopover } from './useRecommendationPopover';
import EditorVersionRail, { type DocumentVersionItem } from './EditorVersionRail';
import EditorCollaboratorsModal, {
  type CollaboratorItem,
  type ActivePresenceUser,
} from './EditorCollaboratorsModal';
import { getAuthorColor } from './authorColors';
import {
  type EditorRecommendation,
  generateInitialRevision,
  highlightClauseInDom,
  replaceRecommendationMark,
  unwrapRecommendationMark,
} from './recommendationMatcher';
import DocxViewer from '../DocxViewer';
import SimpleConfirmDialog from '../SimpleConfirmDialog';
import MissingClausesPanel, { type MissingClauseGap } from '../MissingClausesPanel';
import './DocumentEditor.css';

export type ReviewTab = 'recommendations' | 'changes';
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

    if (alpha.length >= 4 && !alpha.some((c) => VOWELS.has(c))) {
      noVowelWords++;
    }

    if (alpha.length >= 4) {
      const collapsed = alpha.join('').toLowerCase().replace(/(ng|ny|sy|kh)/g, 'x');
      let run = 0;
      let maxRun = 0;
      for (const c of collapsed) {
        if (CONSONANTS.has(c)) {
          run++;
          if (run > maxRun) maxRun = run;
        } else {
          run = 0;
        }
      }
      if (maxRun >= 5) clusterWords++;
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
    noVowelRatio > 0.15 ||
    clusterRatio > 0.12 ||
    vowelRatio < 0.18 ||
    gluedWords >= 8 ||
    symbolRatio > 0.10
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
  summary: initialSummary,
  pasalResults: initialPasalResults,
  pdfPreviewUrl,
  onBackToPreview,
}: DocumentEditorProps) {
  const [summary, setSummary] = useState<ComplianceSummary | null>(initialSummary);
  const [pasalResults, setPasalResults] = useState<ComplianceResult[] | null>(initialPasalResults);
  useEffect(() => { setSummary(initialSummary); }, [initialSummary]);
  useEffect(() => { setPasalResults(initialPasalResults); }, [initialPasalResults]);
  const t = useStrings();
  const { user } = useAuth();
  const authorName = user?.username || 'Reviewer';
  const [confirmReImport, setConfirmReImport] = useState(false);

  const paperRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const initializedReportRef = useRef<string | null>(null);
  const userHasEditedRef = useRef<boolean>(false);

  const getPaperElement = useCallback(() => paperRef.current, []);
  const getScrollContainer = useCallback(() => scrollContainerRef.current, []);

  const [collaborators, setCollaborators] = useState<CollaboratorItem[]>([]);
  const [isOwner, setIsOwner] = useState<boolean>(true);
  const [myColorIndex, setMyColorIndex] = useState<number>(0);
  const [activePresence, setActivePresence] = useState<ActivePresenceUser[]>([]);
  const [versions, setVersions] = useState<DocumentVersionItem[]>([]);
  const [isLoadingVersions, setIsLoadingVersions] = useState<boolean>(false);
  const [collaboratorsModalOpen, setCollaboratorsModalOpen] = useState(false);
  const lastTypingTimeRef = useRef<number>(0);

  const myColorTheme = useMemo(
    () => getAuthorColor(myColorIndex, authorName),
    [myColorIndex, authorName]
  );

  const [recommendations, setRecommendations] = useState<EditorRecommendation[]>(() => {
    if (!pasalResults) return [];
    return pasalResults
      .map((c, idx) => ({ c, idx }))
      .filter(({ c }) => c.status === 'BERESIKO' || c.status === 'FATAL')
      .map(({ c, idx }) => {
        const status = c.status as 'FATAL' | 'BERESIKO';
        const orig = (c.isi_pasal || c.deskripsi || c.teks || '').replace(/\[seg_\d+\]\s*/gi, ' ').trim();
        const rec = (c.rekomendasi || '').trim();
        return {
          id: `rec-${idx}`,
          clauseIndex: idx,
          pasal: c.pasal || `Klausul ${idx + 1}`,
          status,
          originalText: orig,
          explanation: (c.penjelasan || '').trim(),
          regulation: (c.pasal_regulasi_terkait || '').trim(),
          advisoryNote: rec,
          supportingRegulations: Array.isArray(c.supporting_regulations) ? c.supporting_regulations : [],
          suggestedRevision: generateInitialRevision(orig, rec, status),
          aiDrafted: false,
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

  /* Resizable right sidebar (Review Rail) */
  const A4_WIDTH_PX = 794;
  const [canvasFitScale, setCanvasFitScale] = useState<number>(1);
  const RAIL_MIN_WIDTH = 260;
  const RAIL_DEFAULT_WIDTH = 320;
  const RAIL_STORAGE_KEY = 'la_editor_rail_width';

  const getRailMaxWidth = useCallback(() => {
    if (typeof window === 'undefined') return 720;
    return Math.max(360, Math.min(800, window.innerWidth - 360));
  }, []);

  const [railWidth, setRailWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(RAIL_STORAGE_KEY));
      if (Number.isFinite(saved) && saved >= RAIL_MIN_WIDTH) {
        const max = typeof window !== 'undefined'
          ? Math.max(360, Math.min(800, window.innerWidth - 360))
          : 720;
        return Math.min(saved, max);
      }
    } catch {
      /* noop */
    }
    return RAIL_DEFAULT_WIDTH;
  });
  const [isResizingRail, setIsResizingRail] = useState(false);

  const handleRailResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = railWidth;
      let latestWidth = startWidth;

      setIsResizingRail(true);
      document.body.style.cursor = 'col-resize';

      const onPointerMove = (moveEvent: PointerEvent) => {
        const delta = startX - moveEvent.clientX;
        const maxWidth = getRailMaxWidth();
        latestWidth = Math.round(Math.max(RAIL_MIN_WIDTH, Math.min(maxWidth, startWidth + delta)));
        setRailWidth(latestWidth);
      };

      const onPointerUp = () => {
        setIsResizingRail(false);
        document.body.style.cursor = '';
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        try {
          localStorage.setItem(RAIL_STORAGE_KEY, String(latestWidth));
        } catch {
          /* noop */
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    },
    [railWidth, getRailMaxWidth]
  );

  const handleRailResizeReset = useCallback(() => {
    setRailWidth(RAIL_DEFAULT_WIDTH);
    try {
      localStorage.setItem(RAIL_STORAGE_KEY, String(RAIL_DEFAULT_WIDTH));
    } catch {
      /* noop */
    }
  }, []);

  const handleRailResizeKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 40 : 20;
      const maxWidth = getRailMaxWidth();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setRailWidth((prev) => {
          const next = Math.min(maxWidth, prev + step);
          try { localStorage.setItem(RAIL_STORAGE_KEY, String(next)); } catch { /* noop */ }
          return next;
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setRailWidth((prev) => {
          const next = Math.max(RAIL_MIN_WIDTH, prev - step);
          try { localStorage.setItem(RAIL_STORAGE_KEY, String(next)); } catch { /* noop */ }
          return next;
        });
      } else if (e.key === 'Home' || e.key === 'Enter') {
        e.preventDefault();
        handleRailResizeReset();
      }
    },
    [getRailMaxWidth, handleRailResizeReset]
  );

  const isReadOnly = false;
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
  const [pendingComment, setPendingComment] = useState<{ id: string; selectedText: string } | null>(null);
  const [pendingCommentText, setPendingCommentText] = useState('');

  /* Phase 5: Split PDF comparison, AI Assistant, and Compliance Re-check state */
  const [splitPdfOpen, setSplitPdfOpen] = useState(false);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateScale = () => {
      const style = window.getComputedStyle(el);
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const available = el.clientWidth - padX;
      if (available > 0 && available < A4_WIDTH_PX) {
        setCanvasFitScale(Math.max(0.35, available / A4_WIDTH_PX));
      } else {
        setCanvasFitScale(1);
      }
    };
    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [splitPdfOpen]);
  const [splitDocxBuffer, setSplitDocxBuffer] = useState<ArrayBuffer | null>(null);
  const [splitDocxError, setSplitDocxError] = useState<string | null>(null);
  const isDocx = filename.toLowerCase().endsWith('.docx') || filename.toLowerCase().endsWith('.doc');

  useEffect(() => {
    if (!splitPdfOpen || !pdfPreviewUrl || !isDocx) return;
    let cancelled = false;
    setSplitDocxError(null);
    fetch(pdfPreviewUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (!cancelled) setSplitDocxBuffer(buf);
      })
      .catch((err) => {
        console.error('Failed to load split docx buffer:', err);
        if (!cancelled) setSplitDocxError('Failed to load original DOCX preview.');
      });
    return () => {
      cancelled = true;
    };
  }, [splitPdfOpen, pdfPreviewUrl, isDocx]);
  const [aiAssistOpen, setAiAssistOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [aiSelectedSeed, setAiSelectedSeed] = useState('');
  const [recheckResult, setRecheckResult] = useState<RecheckResult | null>(null);
  const [rechecking, setRechecking] = useState(false);
  const [recheckError, setRecheckError] = useState<string | null>(null);
  const [kbStale, setKbStale] = useState(false);
  const [kbStaleReason, setKbStaleReason] = useState<string | null>(null);
  const [missingClauses, setMissingClauses] = useState<MissingClauseGap[]>([]);
  const [contractType, setContractType] = useState<string>('GENERAL');
  const [exportingRecFormat, setExportingRecFormat] = useState<'pdf' | 'docx' | null>(null);

  const handleExportRecommendations = async (format: 'pdf' | 'docx') => {
    if (exportingRecFormat) return;
    setExportingRecFormat(format);
    const isIndo = t.edTabRecommendations === 'Rekomendasi AI';
    try {
      const res = await api.post(
        '/api/compliance-history/export-recommendations',
        {
          report_id: reportId,
          filename: filename || 'Contract_Recommendations',
          contract_type: contractType,
          summary,
          missing_clauses: missingClauses.filter((g) => g.resolution_status !== 'dismissed'),
          recommendations: recommendations.filter((r) => r.state !== 'dismissed'),
          format,
          locale: isIndo ? 'id' : 'en',
        },
        { responseType: 'blob' }
      );
      const mime = format === 'docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf';
      const blob = new Blob([res.data], { type: mime });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const baseName = stripExt(filename || 'Contract_Recommendations');
      link.href = url;
      link.download = `${baseName}_AI_Recommendations.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export AI recommendations:', err);
    } finally {
      setExportingRecFormat(null);
    }
  };

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const saveStatusRef = useRef<SaveStatus>('saved');
  saveStatusRef.current = saveStatus;
  const knownDraftUpdatedAtRef = useRef<string | null>(null);
  const historyIdxRef = useRef<number>(0);
  const pasalResultsRef = useRef(pasalResults);
  pasalResultsRef.current = pasalResults;
  const summaryRef = useRef(summary);
  summaryRef.current = summary;
  const [remoteUpdateAuthor, setRemoteUpdateAuthor] = useState<string | null>(null);
  const [bilingualView, setBilingualView] = useState<'both' | 'id' | 'en'>('both');
  const [isBilingual, setIsBilingual] = useState(false);
  const [isBorderless, setIsBorderless] = useState(false);
  const [showColumnGuides, setShowColumnGuides] = useState(false);
  const [governingLang, setGoverningLang] = useState<string | null>(null);
  const [discrepancies, setDiscrepancies] = useState<Array<{
    segment_id: string;
    severity: string;
    category: string;
    en_excerpt: string;
    id_excerpt: string;
    explanation: string;
  }>>([]);
  const [discrepancyOpen, setDiscrepancyOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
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

  const recommendationsRef = useRef(recommendations);
  recommendationsRef.current = recommendations;

  const applyPendingHighlights = useCallback(() => {
    const paper = paperRef.current;
    if (!paper) return;
    recommendationsRef.current.forEach((rec) => {
      if (rec.state === 'pending') {
        highlightClauseInDom(paper, rec.id, rec.originalText, rec.status);
      }
    });
  }, []);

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
        applyPendingHighlights();
      }
    };

    (async () => {
      api.post(`/api/contracts/${reportId}/mark-read`).catch(() => {});
      let draftLoaded = false;
      try {
        const res = await api.get(`/api/contracts/${reportId}/editor`);
        const contentHtml = res.data?.content_html;
        const plain = contentHtml ? contentHtml.replace(/<[^>]+>/g, '').trim() : '';
        if (res.data?.is_owner !== undefined) setIsOwner(Boolean(res.data.is_owner));
        if (res.data?.my_color_index !== undefined) setMyColorIndex(res.data.my_color_index);
        if (res.data?.updated_at) {
          knownDraftUpdatedAtRef.current = res.data.updated_at;
        }
        if (res.data?.is_bilingual || (contentHtml && contentHtml.includes('bilingual-contract-table'))) {
          setIsBilingual(true);
        }
        if (contentHtml && (contentHtml.includes('data-borderless="true"') || contentHtml.includes('is-borderless'))) {
          setIsBorderless(true);
        }
        if (res.data?.governing_language) setGoverningLang(res.data.governing_language);
        if (Array.isArray(res.data?.translation_discrepancies)) {
          setDiscrepancies(res.data.translation_discrepancies);
        }
        if (res.data?.detected_contract_type) {
          setContractType(String(res.data.detected_contract_type));
        }
        if (Array.isArray(res.data?.missing_clauses)) {
          setMissingClauses(res.data.missing_clauses);
        }
        setKbStale(Boolean(res.data?.kb_stale));
        setKbStaleReason(res.data?.kb_stale_reason ?? null);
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

      if (!draftLoaded && !cancelled && Array.isArray(pasalResultsRef.current) && pasalResultsRef.current.length > 0) {
        // Fallback 2: Construct structured, seamlessly paginated HTML from passed pasalResults & summary props
        const PAGE_BREAK_HTML = '<div class="ed-page-break" contenteditable="false" role="separator" aria-label="Page Break" data-page-break="true"></div>';
        const TARGET_PAGE_CHARS = 2100;
        const MIN_PAGE_CHARS = 1200;

        const curSummary = summaryRef.current;
        const docTitle = curSummary?.jenis_dokumen || (filename ? filename.replace(/\.[^/.]+$/, '') : 'Dokumen Kontrak');
        const parts: string[] = [`<h1 class="ed-paper-title">${escapeHtml(docTitle)}</h1>`];
        if (curSummary?.pokok_perjanjian) {
          parts.push(`<p class="ed-clause-subheading" style="text-align: center;"><strong>${escapeHtml(curSummary.pokok_perjanjian)}</strong></p>`);
        }
        if (curSummary?.pihak_pertama || curSummary?.pihak_kedua) {
          parts.push(`<p class="ed-doc-p" style="text-align: center; margin-bottom: 24px;">Antara <strong>${escapeHtml(curSummary.pihak_pertama || '-')}</strong> dan <strong>${escapeHtml(curSummary.pihak_kedua || '-')}</strong></p>`);
        }

        let currentPageChars = parts.join('').replace(/<[^>]+>/g, '').length;

        pasalResultsRef.current.forEach((c) => {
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
  }, [reportId, localCacheKey, localCommentsKey, filename]);

  /* Ensure contentEditable DOM property matches read-only state */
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
        if (res.data?.updated_at) {
          knownDraftUpdatedAtRef.current = res.data.updated_at;
        }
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

  /* Load collaborators for workspace */
  useEffect(() => {
    let cancelled = false;
    api
      .get(`/api/contracts/${reportId}/collaborators`)
      .then((res) => {
        if (!cancelled && res.data) {
          if (res.data.collaborators) setCollaborators(res.data.collaborators);
          if (res.data.is_owner !== undefined) setIsOwner(Boolean(res.data.is_owner));
          if (res.data.my_color_index !== undefined) setMyColorIndex(res.data.my_color_index);
        }
      })
      .catch((err) => console.warn('[DocumentEditor] Failed to load collaborators:', err));

    return () => {
      cancelled = true;
    };
  }, [reportId]);

  /* Load document versions */
  useEffect(() => {
    let cancelled = false;
    setIsLoadingVersions(true);
    api
      .get(`/api/contracts/${reportId}/editor/versions`)
      .then((res) => {
        if (!cancelled && res.data?.versions) {
          setVersions(res.data.versions);
        }
      })
      .catch((err) => console.warn('[DocumentEditor] Failed to load versions:', err))
      .finally(() => {
        if (!cancelled) setIsLoadingVersions(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reportId]);

  /* Find active clause title near caret */
  const getActiveClauseTitle = useCallback((): string | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !paperRef.current) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== paperRef.current) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (/^H[1-4]$/i.test(el.tagName) || el.classList.contains('ed-clause-heading')) {
          return el.textContent?.trim() || null;
        }
      }
      let prev = node.previousSibling;
      while (prev) {
        if (prev.nodeType === Node.ELEMENT_NODE) {
          const pEl = prev as HTMLElement;
          if (/^H[1-4]$/i.test(pEl.tagName) || pEl.classList.contains('ed-clause-heading')) {
            return pEl.textContent?.trim() || null;
          }
          const inner = pEl.querySelector('h1, h2, h3, h4, .ed-clause-heading');
          if (inner) return inner.textContent?.trim() || null;
        }
        prev = prev.previousSibling;
      }
      node = node.parentNode;
    }
    return null;
  }, []);

  /* 3-second live presence heartbeat & remote draft sync */
  useEffect(() => {
    let timer: any = null;
    const tick = async () => {
      try {
        const isTyping = Date.now() - lastTypingTimeRef.current < 3500;
        const activeClause = getActiveClauseTitle();
        const res = await api.post(`/api/contracts/${reportId}/editor/heartbeat`, {
          is_typing: isTyping,
          active_clause: activeClause,
          known_updated_at: knownDraftUpdatedAtRef.current,
        });
        if (res.data?.active_users) {
          setActivePresence(res.data.active_users);
        }
        if (res.data?.latest_draft && !isTyping && saveStatusRef.current === 'saved' && paperRef.current) {
          const remote = res.data.latest_draft;
          if (
            remote.content_html &&
            remote.updated_at &&
            remote.updated_at !== knownDraftUpdatedAtRef.current
          ) {
            knownDraftUpdatedAtRef.current = remote.updated_at;
            setDraftVersion(remote.version);
            paperRef.current.innerHTML = sanitizeTextEncoding(remote.content_html);
            setHistory((prev) => {
              const next = [...prev.slice(0, historyIdxRef.current + 1), remote.content_html];
              historyIdxRef.current = next.length - 1;
              setHistoryIdx(next.length - 1);
              return next;
            });
            if (remote.editor_name) {
              setRemoteUpdateAuthor(remote.editor_name);
              window.setTimeout(() => setRemoteUpdateAuthor(null), 5000);
            }
            api.post(`/api/contracts/${reportId}/mark-read`).catch(() => {});
          }
        }
      } catch {
        /* Transient offline */
      }
    };

    tick();
    timer = setInterval(tick, 3000);
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [reportId, getActiveClauseTitle]);

  /* Parse tracked changes (<ins class="ed-suggest-ins"> / <del class="ed-suggest-del">) from currentHtml */
  const trackedChanges = useMemo<TrackedChange[]>(() => {
    const tmp = document.createElement('div');
    tmp.innerHTML = currentHtml;
    const nodes = tmp.querySelectorAll<HTMLElement>(
      'ins.ed-suggest-ins[data-change-id], del.ed-suggest-del[data-change-id]',
    );
    const map = new Map<string, TrackedChange>();

    nodes.forEach((el) => {
      const id = el.getAttribute('data-change-id') || '';
      if (!id) return;
      const text = el.textContent || '';
      if (!text) return;
      const author = el.getAttribute('data-author') || authorName;
      const colorIndexAttr = el.getAttribute('data-color-idx');
      const colorIndex =
        colorIndexAttr !== null && colorIndexAttr !== ''
          ? parseInt(colorIndexAttr, 10)
          : undefined;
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
          colorIndex,
          timestamp,
        });
      } else {
        if (colorIndex !== undefined) existing.colorIndex = colorIndex;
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

  /* Save new version snapshot */
  const handleSaveNewVersion = useCallback(
    async (title?: string) => {
      if (!paperRef.current) return;
      const htmlToSave = paperRef.current.innerHTML;
      try {
        const res = await api.post(`/api/contracts/${reportId}/editor/versions`, {
          content_html: htmlToSave,
          title: title || undefined,
          changes: trackedChanges,
          clean_highlights: false,
        });
        if (res.data) {
          setVersions((prev) => [res.data, ...prev]);
          setDraftVersion((v) => v + 1);
          setSaveStatus('saved');
        }
      } catch (err) {
        console.error('Failed to create version:', err);
      }
    },
    [reportId, trackedChanges],
  );

  /* Bake clean document version (owner only) */
  const handleBakeCleanVersion = useCallback(async () => {
    if (!paperRef.current) return;
    const htmlToSave = paperRef.current.innerHTML;
    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/versions`, {
        content_html: htmlToSave,
        title: 'Versi Baku (Sorotan Disatukan)',
        changes: trackedChanges,
        clean_highlights: true,
      });
      if (res.data) {
        setVersions((prev) => [res.data, ...prev]);
        paperRef.current.querySelectorAll('ins.ed-suggest-ins').forEach((el) => unwrapElement(el));
        paperRef.current.querySelectorAll('del.ed-suggest-del').forEach((el) => el.remove());
        const cleanHtml = paperRef.current.innerHTML;
        commitSnapshot(cleanHtml);
        setDraftVersion((v) => v + 1);
        setSaveStatus('saved');
      }
    } catch (err) {
      console.error('Failed to bake clean version:', err);
    }
  }, [reportId, trackedChanges, commitSnapshot]);

  /* Restore snapshot into active draft */
  const handleRestoreVersion = useCallback(
    async (versionId: string) => {
      if (!paperRef.current) return;
      try {
        const res = await api.post(
          `/api/contracts/${reportId}/editor/versions/${versionId}/restore`,
        );
        if (res.data?.content_html) {
          const cleanHtml = sanitizeTextEncoding(res.data.content_html);
          paperRef.current.innerHTML = cleanHtml;
          commitSnapshot(cleanHtml);
          if (res.data.draft_version) setDraftVersion(res.data.draft_version);
          if (res.data.updated_at) knownDraftUpdatedAtRef.current = res.data.updated_at;
          setSaveStatus('saved');
        }
      } catch (err) {
        console.error('Failed to restore version:', err);
      }
    },
    [reportId, commitSnapshot],
  );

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

  const filteredComments = useMemo(
    () => comments.filter((c) => !c.resolved),
    [comments],
  );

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
        ? `<del class="ed-suggest-del" data-change-id="${changeId}" data-author="${escapeHtml(authorName)}" data-time="${nowIso}">${escapeHtml(origClean)}</del><ins class="ed-suggest-ins" data-change-id="${changeId}" data-author="${escapeHtml(authorName)}" data-color-idx="${myColorIndex}" data-time="${nowIso}">${escapeHtml(revClean)}</ins>`
        : `<ins class="ed-suggest-ins" data-change-id="${changeId}" data-author="${escapeHtml(authorName)}" data-color-idx="${myColorIndex}" data-time="${nowIso}">${escapeHtml(revClean)}</ins>`;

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
    [authorName, myColorIndex, syncFromDom],
  );

  const handleRecheckCompliance = useCallback(async () => {
    if (rechecking) return;
    const htmlSnapshot = paperRef.current?.innerHTML || currentHtml;
    setRechecking(true);
    setRecheckError(null);
    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/recheck`, {
        content_html: htmlSnapshot,
      });
      if (res.data && typeof res.data.updated_score === 'number') {
        setRecheckResult(res.data);
        if (res.data.summary) setSummary(res.data.summary);
        if (Array.isArray(res.data.pasalResults)) setPasalResults(res.data.pasalResults);
        setKbStale(false);
        setKbStaleReason(null);
      }
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setRecheckError(detail || 'Failed to re-check compliance against the knowledge base.');
    } finally {
      setRechecking(false);
    }
  }, [currentHtml, reportId, rechecking]);

  const handleExportDocx = useCallback(async () => {
    const htmlSnapshot = paperRef.current?.innerHTML || currentHtml;
    const baseName = stripExt(filename);

    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/export/docx`, {
        content_html: htmlSnapshot,
        bilingual_view: isBilingual ? bilingualView : 'both',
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
        const nextPlain = nextHtml.replace(/<[^>]+>/g, ' ').trim();
        if (isGarbledDraft(nextPlain) && Array.isArray(pasalResults) && pasalResults.length > 0) {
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
        historyIdxRef.current = 0;
        if (res.data.version) setDraftVersion(res.data.version);
        if (res.data.updated_at) {
          knownDraftUpdatedAtRef.current = res.data.updated_at;
        }
        setIsBilingual(Boolean(res.data.is_bilingual || nextHtml.includes('bilingual-contract-table')));
        setIsBorderless(nextHtml.includes('data-borderless="true"') || nextHtml.includes('is-borderless'));
        setSaveStatus('saved');
        if (paperRef.current) {
          paperRef.current.innerHTML = nextHtml;
          applyPendingHighlights();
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
    const raf = window.requestAnimationFrame(() => {
      applyPendingHighlights();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isLoadingDraft, history.length, recommendations, applyPendingHighlights]);

  const handleSelectRecommendation = useCallback((recId: string) => {
    setActiveRecId(recId);
    if (!paperRef.current) return;
    paperRef.current.querySelectorAll('[data-active-rec]').forEach((el) => el.removeAttribute('data-active-rec'));
    let targets = paperRef.current.querySelectorAll<HTMLElement>(`[data-rec-id="${recId}"]`);
    if (targets.length === 0) {
      const rec = recommendations.find((r) => r.id === recId);
      if (rec && rec.state === 'pending') {
        highlightClauseInDom(paperRef.current, rec.id, rec.originalText, rec.status);
        targets = paperRef.current.querySelectorAll<HTMLElement>(`[data-rec-id="${recId}"]`);
      }
    }
    targets.forEach((el) => el.setAttribute('data-active-rec', 'true'));
    targets[0]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [recommendations]);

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
          recommendation: rec.advisoryNote || rec.explanation || rec.regulation,
        });
        if (res.data?.rewritten) {
          setRecommendations((prev) =>
            prev.map((r) => (r.id === recId ? { ...r, suggestedRevision: res.data.rewritten, aiDrafted: true } : r))
          );
        }
      } catch {
        /* Fallback to synthesized clause */
        const fallbackText = generateInitialRevision(rec.originalText, rec.advisoryNote || rec.explanation, rec.status);
        setRecommendations((prev) =>
          prev.map((r) => (r.id === recId ? { ...r, suggestedRevision: fallbackText, aiDrafted: true } : r))
        );
      } finally {
        setGeneratingRecId(null);
      }
    },
    [recommendations, reportId]
  );

  const handleDiscardRecommendationDraft = useCallback((recId: string) => {
    setRecommendations((prev) =>
      prev.map((r) => (r.id === recId ? { ...r, aiDrafted: false } : r))
    );
  }, []);

  const handleApplyRecommendation = useCallback(
    (recId: string) => {
      if (!paperRef.current) return;
      const rec = recommendations.find((r) => r.id === recId);
      if (!rec) return;

      const success = replaceRecommendationMark(
        paperRef.current,
        recId,
        rec.suggestedRevision,
        true,
        authorName,
        myColorIndex
      );

      if (success) {
        setRecommendations((prev) =>
          prev.map((r) => (r.id === recId ? { ...r, state: 'applied' } : r))
        );
        if (activeRecId === recId) setActiveRecId(null);
        syncFromDom();
      }
    },
    [recommendations, myColorIndex, authorName, activeRecId, syncFromDom]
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
          true,
          authorName,
          myColorIndex
        );
      }
    });
    setRecommendations((prev) =>
      prev.map((r) => (r.state === 'pending' ? { ...r, state: 'applied' } : r))
    );
    setActiveRecId(null);
    syncFromDom();
  }, [recommendations, myColorIndex, authorName, syncFromDom]);

  const recPopover = useRecommendationPopover(paperRef, popoverRef, !isLoadingDraft);

  const handleEscalateRecToComment = useCallback(
    (rec: EditorRecommendation) => {
      if (pendingComment && paperRef.current) {
        paperRef.current.querySelectorAll(`[data-comment-id="${pendingComment.id}"]`).forEach((el) => unwrapElement(el));
      }
      const newId = `cmt-${Date.now()}`;
      const paper = paperRef.current;
      if (paper) {
        const firstMark = paper.querySelector<HTMLElement>(`.ed-rec-highlight[data-rec-id="${rec.id}"]`);
        if (firstMark) {
          const anchor = document.createElement('mark');
          anchor.className = 'ed-comment-anchor';
          anchor.setAttribute('data-comment-id', newId);
          while (firstMark.firstChild) anchor.appendChild(firstMark.firstChild);
          firstMark.appendChild(anchor);
        }
      }
      const cite = rec.regulation || rec.pasal;
      setPendingComment({ id: newId, selectedText: rec.originalText });
      setPendingCommentText(`[${cite}] ${rec.explanation}`);
    },
    [pendingComment]
  );

  const handleInsertMissingClause = useCallback(
    (_gap: MissingClauseGap, draftId: string, draftEn?: string | null) => {
      const paper = paperRef.current;
      if (!paper) return;
      const changeId = `chg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const authorAttr = authorName || 'Pengguna';

      const makeInsBlock = (text: string): HTMLElement => {
        const p = document.createElement('p');
        const ins = document.createElement('ins');
        ins.className = 'ed-suggest-ins';
        ins.setAttribute('data-change-id', changeId);
        ins.setAttribute('data-author', authorAttr);
        ins.setAttribute('data-color-index', String(myColorIndex));
        ins.textContent = text;
        p.appendChild(ins);
        return p;
      };

      const bilingualTable = paper.querySelector<HTMLTableElement>('table.bilingual-contract-table');
      if (isBilingual && draftEn && bilingualTable) {
        const tbody = bilingualTable.querySelector('tbody') || bilingualTable;
        const tr = document.createElement('tr');
        const tdLeft = document.createElement('td');
        const tdRight = document.createElement('td');
        tdLeft.appendChild(makeInsBlock(draftId));
        tdRight.appendChild(makeInsBlock(draftEn));
        tr.appendChild(tdLeft);
        tr.appendChild(tdRight);
        tbody.appendChild(tr);
        tr.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        const block = makeInsBlock(draftId);
        // Try to insert before Ketentuan Penutup if present, else append
        const anchorCandidate = Array.from(paper.querySelectorAll('p, h2, h3, h4')).find((el) =>
          /ketentuan\s+penutup|penutup|closing\s+provisions/i.test(el.textContent || '')
        );
        if (anchorCandidate && anchorCandidate.parentNode) {
          anchorCandidate.parentNode.insertBefore(block, anchorCandidate);
        } else {
          paper.appendChild(block);
        }
        block.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      syncFromDom();
    },
    [authorName, isBilingual, myColorIndex, syncFromDom]
  );

  const handleDiscussMissingClause = useCallback(
    async (gap: MissingClauseGap) => {
      const newId = `cmt-gap-${Date.now()}`;
      const title = gap.clause_title;
      const body = `[Missing Clause: ${title}] ${gap.why_dangerous} — ${gap.advisory_guidance}`;
      const selectedText = gap.suggested_insertion_anchor || title;
      const newComment: DocumentComment = {
        id: newId,
        report_id: reportId,
        author_name: authorName || 'Pengguna',
        comment_text: body,
        selected_text: selectedText,
        resolved: false,
        created_at: new Date().toISOString(),
        replies: [],
      };
      const nextList = [...comments, newComment];
      setComments(nextList);
      saveCommentsLocal(nextList);
      try {
        await api.post(`/api/contracts/${reportId}/editor/comments`, {
          comment_id: newId,
          selected_text: selectedText,
          body,
        });
      } catch {
        // Optimistic local save already applied
      }
    },
    [authorName, comments, myColorIndex, reportId, saveCommentsLocal]
  );

  /* Clicking a recommendation, tracked change or comment highlight directly on the paper selects its card in the rail */
  const handlePaperClick = (e: React.MouseEvent<HTMLElement>) => {
    if (!paperRef.current) return;
    const recEl = (e.target as HTMLElement).closest<HTMLElement>('.ed-rec-highlight');
    if (recEl) {
      const recId = recEl.getAttribute('data-rec-id');
      if (recId) {
        recPopover.pinFromElement(recEl);
        setActiveTab('recommendations');
        handleSelectRecommendation(recId);
        return;
      }
    }
    const commentEl = findCommentElement(e.target as Node, paperRef.current);
    if (commentEl) {
      const cid = commentEl.getAttribute('data-comment-id');
      if (cid) {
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
    const clamped = Math.max(50, Math.min(200, Math.round(zoom)));
    setActiveFormat((prev) => ({ ...prev, zoom: clamped }));
  }, []);

  const stepDocumentZoom = useCallback((delta: number) => {
    setActiveFormat((prev) => {
      const next = Math.max(50, Math.min(200, Math.round(prev.zoom + delta)));
      return next === prev.zoom ? prev : { ...prev, zoom: next };
    });
  }, []);

  /* Zoom gesture (Ctrl/Cmd + Wheel or touchpad pinch) over the document canvas
     zooms only the document; anywhere else on the app, browser zoom applies. */
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.deltaY === 0) return;
      const magnitude = Math.abs(e.deltaY) < 20 ? 2 : 10;
      stepDocumentZoom(e.deltaY < 0 ? magnitude : -magnitude);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [stepDocumentZoom]);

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

  /* Keyboard shortcuts & always-on author edit interception */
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

    /* Always-on author edit highlighting: Wrap typing into user-attributed <ins> */
    if (!isFormField && e.key.length === 1 && !mod && !e.altKey && paperRef.current) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && paperRef.current.contains(sel.anchorNode)) {
        lastTypingTimeRef.current = Date.now();
        const range = sel.getRangeAt(0);
        const nowIso = new Date().toISOString();

        if (!range.collapsed) {
          e.preventDefault();
          const changeId = `chg-${Date.now()}`;
          const insEl = document.createElement('ins');
          insEl.className = 'ed-suggest-ins';
          insEl.setAttribute('data-change-id', changeId);
          insEl.setAttribute('data-author', authorName);
          insEl.setAttribute('data-color-idx', String(myColorIndex));
          insEl.setAttribute('data-time', nowIso);
          const insText = document.createTextNode(e.key);
          insEl.appendChild(insText);

          range.deleteContents();
          range.insertNode(insEl);
          range.setStart(insText, 1);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          syncFromDom();
          return;
        }

        const insideIns = findSuggestElement(range.startContainer, paperRef.current, 'INS');
        if (
          insideIns &&
          insideIns.getAttribute('data-author') === authorName &&
          insideIns.getAttribute('data-color-idx') === String(myColorIndex)
        ) {
          // Inside current user's existing ins element: let browser type naturally inside it
          return;
        }

        e.preventDefault();
        const changeId = `chg-${Date.now()}`;
        const insEl = document.createElement('ins');
        insEl.className = 'ed-suggest-ins';
        insEl.setAttribute('data-change-id', changeId);
        insEl.setAttribute('data-author', authorName);
        insEl.setAttribute('data-color-idx', String(myColorIndex));
        insEl.setAttribute('data-time', nowIso);
        const insText = document.createTextNode(e.key);
        insEl.appendChild(insText);

        range.insertNode(insEl);
        range.setStart(insText, 1);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        syncFromDom();
        return;
      }
    }

    if (!isFormField && (e.key === 'Backspace' || e.key === 'Delete')) {
      lastTypingTimeRef.current = Date.now();
      // Browser handles natural deletion without creating ugly <del> clutter.
      // syncFromDom will clean up empty <ins></ins> tags automatically.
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
          {remoteUpdateAuthor && (
            <span className="ed-status-pill ed-status-pill--remote" role="status">
              <span>{fill(t.notifLiveUpdatedBy, { name: remoteUpdateAuthor })}</span>
            </span>
          )}
        </div>

        <div className="ed-topbar-right">
          {isBilingual && (
            <div className="ed-bilingual-controls">
              {governingLang && (
                <span className="ed-status-pill" title={fill(t.edBilingualGov, { lang: governingLang.toUpperCase() })}>
                  {fill(t.edBilingualGov, { lang: governingLang.toUpperCase() })}
                </span>
              )}
              <div className="ed-bilingual-toggle" role="group" aria-label="Bilingual view mode">
                {(['both', 'id', 'en'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className={`ed-bilingual-btn${bilingualView === mode ? ' is-active' : ''}`}
                    onClick={() => setBilingualView(mode)}
                  >
                    {mode === 'both' ? t.edBilingualBoth : mode === 'id' ? t.edBilingualId : t.edBilingualEn}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={`ed-bilingual-btn${glossaryOpen ? ' is-active' : ''}`}
                onClick={() => setGlossaryOpen((v) => !v)}
                title="Bilingual Terminology Glossary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '4px 9px' }}
              >
                <BookOpen size={14} aria-hidden="true" />
                Glossary
              </button>
              {isBorderless && (
                <button
                  type="button"
                  className={`ed-icon-tool${showColumnGuides ? ' is-active' : ''}`}
                  onClick={() => setShowColumnGuides((v) => !v)}
                  data-tooltip={showColumnGuides ? t.edHideGuides : t.edShowGuides}
                  aria-label={showColumnGuides ? t.edHideGuides : t.edShowGuides}
                  aria-pressed={showColumnGuides}
                >
                  <Table2 size={15} aria-hidden="true" />
                </button>
              )}
              {discrepancies.length > 0 && (
                <div className="ed-discrepancy-wrap">
                  <button
                    type="button"
                    className="ed-status-pill ed-status-pill--warn"
                    onClick={() => setDiscrepancyOpen((o) => !o)}
                    data-tooltip={fill(t.edDiscrepanciesBadge, { n: discrepancies.length })}
                    aria-label={fill(t.edDiscrepanciesBadge, { n: discrepancies.length })}
                  >
                    <AlertTriangle size={13} aria-hidden="true" />
                    <span>{discrepancies.length}</span>
                  </button>
                  {discrepancyOpen && (
                    <div className="ed-discrepancy-popover" role="dialog" aria-label="Translation discrepancies">
                      {discrepancies.map((d, idx) => (
                        <div key={`${d.segment_id}-${idx}`} className="ed-discrepancy-item">
                          <strong>{d.segment_id} · {d.category}</strong>
                          <p>{d.explanation}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {recommendations.length > 0 && (
            <button
              type="button"
              className={`ed-icon-tool${activeTab === 'recommendations' ? ' is-active' : ''}`}
              aria-pressed={activeTab === 'recommendations'}
              onClick={() => setActiveTab('recommendations')}
              data-tooltip={`${t.edTabRecommendations || 'Rekomendasi AI'}${pendingRecommendationsCount > 0 ? ` (${pendingRecommendationsCount})` : ''}`}
              aria-label={t.edTabRecommendations || 'Rekomendasi AI'}
            >
              <Lightbulb size={15} className="text-amber-500" aria-hidden="true" />
              {pendingRecommendationsCount > 0 && (
                <span className="ed-tool-badge">{pendingRecommendationsCount}</span>
              )}
            </button>
          )}

          {pdfPreviewUrl && (
            <button
              type="button"
              className={`ed-icon-tool${splitPdfOpen ? ' is-active' : ''}`}
              aria-pressed={splitPdfOpen}
              onClick={() => setSplitPdfOpen((o) => !o)}
              data-tooltip={isDocx ? 'Original DOCX' : t.edSplitPdf}
              aria-label={isDocx ? 'Original DOCX' : t.edSplitPdf}
            >
              <Columns2 size={15} aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            className={`ed-icon-tool${aiAssistOpen ? ' is-active' : ''}`}
            aria-pressed={aiAssistOpen}
            disabled={isReadOnly}
            onClick={handleToggleAiAssistant}
            data-tooltip={t.edAiAssistBtn}
            aria-label={t.edAiAssistBtn}
          >
            <Sparkles size={15} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="ed-icon-tool"
            onClick={() => void handleRecheckCompliance()}
            disabled={rechecking}
            data-tooltip={rechecking ? 'Re-checking...' : t.edRecheckBtn}
            aria-label={t.edRecheckBtn}
          >
            <ShieldCheck size={15} className={rechecking ? 'ed-spin' : undefined} aria-hidden="true" />
          </button>

          <div className="ed-more-wrap">
            <button
              type="button"
              className={`ed-icon-tool${moreMenuOpen ? ' is-active' : ''}`}
              aria-expanded={moreMenuOpen}
              aria-label="More document actions"
              data-tooltip="More actions"
              onClick={() => setMoreMenuOpen((o) => !o)}
            >
              <MoreHorizontal size={15} aria-hidden="true" />
            </button>
            {moreMenuOpen && (
              <div className="ed-more-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="ed-more-item"
                  onClick={() => { setMoreMenuOpen(false); void handleExportDocx(); }}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>{t.edExportDocx}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="ed-more-item"
                  onClick={() => { setMoreMenuOpen(false); setConfirmReImport(true); }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{t.edReImportSource}</span>
                </button>
              </div>
            )}
          </div>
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
            className="ed-icon-tool ed-icon-tool--primary"
            disabled={isReadOnly || saveStatus === 'saving'}
            data-tooltip={t.edSaveNow}
            aria-label={t.edSaveNow}
            onClick={() => {
              if (paperRef.current) void persistDraft(paperRef.current.innerHTML);
            }}
          >
            <Save size={15} aria-hidden="true" />
          </button>

          {/* Live presence indicator & Collaborators button */}
          <div className="ed-collab-toolbar-group">
            {activePresence.some((p) => p.is_typing && p.user_id !== user?.id) && (
              <span className="ed-presence-typing-banner" title={t.edLiveEditingDoc}>
                <span className="ed-presence-live-pulse" />
                <span>
                  {activePresence.find((p) => p.is_typing && p.user_id !== user?.id)?.username || 'Seseorang'}{' '}
                  sedang mengedit…
                </span>
              </span>
            )}

            <button
              type="button"
              className="ed-collaborators-btn"
              onClick={() => setCollaboratorsModalOpen(true)}
              data-tooltip={t.edCollaboratorsBtn || 'Kelola Kolaborator'}
              aria-label={t.edCollaboratorsBtn || 'Kelola Kolaborator'}
            >
              <div className="ed-avatar-stack">
                {collaborators.slice(0, 3).map((collab) => {
                  const cTheme = getAuthorColor(collab.color_index, collab.username);
                  const isOnline = activePresence.some((p) => p.user_id === collab.user_id);
                  return (
                    <span
                      key={collab.user_id}
                      className="ed-avatar-badge"
                      style={{ background: cTheme.bg, color: cTheme.text, borderColor: cTheme.border }}
                      title={`${collab.username} (${collab.role || (collab.is_owner ? 'owner' : 'editor')})${isOnline ? ' • Online' : ''}`}
                    >
                      {collab.username.slice(0, 2).toUpperCase()}
                      {isOnline && <span className="ed-online-dot" />}
                    </span>
                  );
                })}
              </div>
              <Users size={14} aria-hidden="true" />
              {collaborators.length > 0 && (
                <span className="ed-collab-count-pill">{collaborators.length}</span>
              )}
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

      {/* Knowledge-base / workspace reference staleness notice */}
      {kbStale && !recheckResult && (
        <div className="ed-recheck-banner" role="status">
          <div className="ed-recheck-copy">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              {kbStaleReason === 'workspace_reference_updated' || kbStaleReason === 'workspace_reference_removed'
                ? 'Workspace internal reference updated — re-check compliance to refresh results.'
                : 'New regulation added to the knowledge base — re-check compliance to refresh results.'}
            </span>
          </div>
          <button
            type="button"
            className="ed-tool-btn"
            disabled={rechecking}
            onClick={() => void handleRecheckCompliance()}
          >
            {rechecking ? 'Checking...' : 'Re-check Now'}
          </button>
        </div>
      )}

      {recheckError && (
        <div className="ed-recheck-banner" role="alert">
          <div className="ed-recheck-copy">
            <span>{recheckError}</span>
          </div>
          <button
            type="button"
            className="ed-tool-btn"
            aria-label={t.edCommentCancel}
            onClick={() => setRecheckError(null)}
          >
            <X size={14} aria-hidden="true" />
          </button>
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
      <div
        className={
          'ed-workspace' +
          (splitPdfOpen && pdfPreviewUrl ? ' ed-workspace--split' : '') +
          (isResizingRail ? ' ed-workspace--resizing' : '')
        }
        style={{ '--ed-rail-width': `${railWidth}px` } as React.CSSProperties}
      >
        {splitPdfOpen && pdfPreviewUrl && (
          <div className="ed-split-pdf">
            {isDocx ? (
              splitDocxBuffer ? (
                <DocxViewer data={splitDocxBuffer} className="ed-split-frame" filename={filename} />
              ) : (
                <div className="ed-split-loading">
                  {splitDocxError ?? 'Loading original DOCX...'}
                </div>
              )
            ) : (
              <iframe
                className="ed-split-frame"
                src={pdfPreviewUrl}
                title={`${t.wsPdfViewer}: ${filename}`}
              />
            )}
          </div>
        )}

        <div
          ref={scrollContainerRef}
          className="ed-canvas-scroll"
          onClick={handleCanvasClick}
        >
          {(() => {
            const effectiveZoom = Math.round(activeFormat.zoom * canvasFitScale);
            const isScaledPaper = effectiveZoom !== 100;
            return (
          <div
            className="ed-canvas-layout"
            style={effectiveZoom > 100 ? { width: 'max-content', minWidth: '100%' } : undefined}
          >
            <div
              className="ed-paper-container"
              style={isScaledPaper ? { maxWidth: 'none', width: 'auto', flex: '0 0 auto' } : undefined}
            >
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
                data-bilingual-view={isBilingual ? bilingualView : undefined}
                data-show-guides={showColumnGuides ? 'true' : undefined}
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
                  width: `${A4_WIDTH_PX}px`,
                  zoom: isScaledPaper ? `${effectiveZoom}%` : undefined,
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
            );
          })()}
        </div>

        <aside className="ed-rail" aria-label={t.edTitle}>
          <div
            className={'ed-rail-resizer' + (isResizingRail ? ' ed-rail-resizer--active' : '')}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize sidebar"
            aria-valuemin={RAIL_MIN_WIDTH}
            aria-valuenow={railWidth}
            tabIndex={0}
            title="Drag to resize sidebar (double-click to reset)"
            onPointerDown={handleRailResizeStart}
            onDoubleClick={handleRailResizeReset}
            onKeyDown={handleRailResizeKeyDown}
          />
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
              <span>{t.edTabVersions || 'Versi & Perubahan'}</span>
              {trackedChanges.length > 0 && (
                <span className="ed-rail-count">{trackedChanges.length}</span>
              )}
            </button>
          </div>

          <div className="ed-rail-body" role="tabpanel">
            {activeTab === 'recommendations' ? (
              <>
                <div className="ed-rec-export-bar">
                  <span className="ed-rec-export-label">
                    {t.edTabRecommendations === 'Rekomendasi AI' ? 'Ekspor Rekomendasi AI' : 'Export AI Recommendations'}
                  </span>
                  <div className="ed-rec-export-actions">
                    <button
                      type="button"
                      className="ed-rec-export-btn"
                      disabled={exportingRecFormat !== null}
                      onClick={() => void handleExportRecommendations('pdf')}
                      title={t.edTabRecommendations === 'Rekomendasi AI' ? 'Unduh Memo Rekomendasi AI (PDF)' : 'Download AI Recommendations Memo (PDF)'}
                    >
                      <Download size={12} aria-hidden="true" />
                      <span>{exportingRecFormat === 'pdf' ? '...' : 'PDF'}</span>
                    </button>
                    <button
                      type="button"
                      className="ed-rec-export-btn ed-rec-export-btn--docx"
                      disabled={exportingRecFormat !== null}
                      onClick={() => void handleExportRecommendations('docx')}
                      title={t.edTabRecommendations === 'Rekomendasi AI' ? 'Unduh Memo Rekomendasi AI (DOCX)' : 'Download AI Recommendations Memo (DOCX)'}
                    >
                      <Download size={12} aria-hidden="true" />
                      <span>{exportingRecFormat === 'docx' ? '...' : 'DOCX'}</span>
                    </button>
                  </div>
                </div>
                {(missingClauses.length > 0 || contractType !== 'GENERAL') && (
                  <MissingClausesPanel
                    reportId={reportId}
                    contractType={contractType}
                    gaps={missingClauses}
                    isBilingual={isBilingual}
                    canEditDocument={!isReadOnly}
                    onGapsChange={(nextGaps, nextType) => {
                      setMissingClauses(nextGaps);
                      if (nextType) setContractType(nextType);
                    }}
                    onInsertClause={handleInsertMissingClause}
                    onDiscussGap={handleDiscussMissingClause}
                  />
                )}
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
              </>
            ) : (
              <EditorVersionRail
                reportId={reportId}
                trackedChanges={trackedChanges}
                versions={versions}
                collaborators={collaborators}
                activePresence={activePresence}
                activeChangeId={activeChangeId}
                isOwner={isOwner}
                isLoadingVersions={isLoadingVersions}
                onSelectChange={handleSelectChange}
                onAcceptChange={(chg) => handleAcceptChange(chg.id)}
                onRejectChange={(chg) => handleRejectChange(chg.id)}
                onAcceptAll={handleAcceptAllChanges}
                onRejectAll={handleRejectAllChanges}
                onSaveVersion={handleSaveNewVersion}
                onRestoreVersion={handleRestoreVersion}
                onBakeCleanVersion={handleBakeCleanVersion}
                onOpenCollaboratorsModal={() => setCollaboratorsModalOpen(true)}
              />
            )}
          </div>
        </aside>
      </div>

      {/* Footer Status Bar (Word Count, Character Count, Author Indicator & Zoom) */}
      <footer className="ed-statusbar">
        <div className="ed-statusbar-left">
          <span>{fill(t.edWordsCount, { count: wordCount })}</span>
          <span className="ed-statusbar-dot" aria-hidden="true">·</span>
          <span>{fill(t.edCharsCount, { count: charCount })}</span>
        </div>
        <div className="ed-statusbar-right">
          <span
            className="ed-author-status-indicator"
            title={fill(t.edAutoHighlightHint, { color: myColorTheme.name })}
          >
            <span
              className="ed-author-color-dot"
              style={{ background: myColorTheme.bg, borderColor: myColorTheme.border }}
            />
            <span>{authorName}</span>
          </span>
          <span className="ed-statusbar-dot" aria-hidden="true">·</span>
          <div className="ed-statusbar-zoom" aria-label={t.edZoomLabel}>
            <button
              type="button"
              className="ed-statusbar-zoom-btn"
              onClick={() => stepDocumentZoom(-10)}
              disabled={activeFormat.zoom <= 50}
              aria-label="Zoom out document"
              title="Zoom out document"
            >
              −
            </button>
            <button
              type="button"
              className="ed-statusbar-zoom-val"
              onClick={() => handleZoomChange(100)}
              title="Reset document zoom to 100%"
            >
              {activeFormat.zoom}%
            </button>
            <button
              type="button"
              className="ed-statusbar-zoom-btn"
              onClick={() => stepDocumentZoom(10)}
              disabled={activeFormat.zoom >= 200}
              aria-label="Zoom in document"
              title="Zoom in document"
            >
              +
            </button>
          </div>
        </div>
      </footer>

      {recPopover.popover && (
        <RecommendationHoverPopover
          popover={recPopover.popover}
          popoverRef={popoverRef}
          recommendations={recommendations}
          generatingRecId={generatingRecId}
          disabled={isReadOnly}
          onMouseEnter={recPopover.onPopoverMouseEnter}
          onMouseLeave={recPopover.onPopoverMouseLeave}
          onClose={recPopover.close}
          onPin={recPopover.pinCurrent}
          onStepIdx={recPopover.setActiveIdx}
          onDraftAiFix={handleAiRefineRecommendation}
          onTextChange={handleTextChangeRecommendation}
          onApplyFix={handleApplyRecommendation}
          onDiscardDraft={handleDiscardRecommendationDraft}
          onEscalateToComment={handleEscalateRecToComment}
          onJumpToPanel={(recId) => {
            setActiveTab('recommendations');
            handleSelectRecommendation(recId);
          }}
        />
      )}

      {collaboratorsModalOpen && (
        <EditorCollaboratorsModal
          reportId={reportId}
          isOwner={isOwner}
          collaborators={collaborators}
          activePresence={activePresence}
          onUpdated={(next) => setCollaborators(next)}
          onClose={() => setCollaboratorsModalOpen(false)}
        />
      )}

      {isBilingual && (
        <BilingualGlossaryPanel
          isOpen={glossaryOpen}
          onClose={() => setGlossaryOpen(false)}
          reportId={reportId}
          getEditorHtml={() => paperRef.current?.innerHTML || ''}
          onJumpToRow={(segmentIndex, enSnippet, idSnippet) => {
            const root = paperRef.current;
            if (!root) return;
            const norm = (s: string) =>
              s
                .replace(/[…]/g, '')
                .replace(/[‘’]/g, "'")
                .replace(/[“”]/g, '"')
                .replace(/\s+/g, ' ')
                .trim()
                .toLowerCase();
            const enNeedle = norm(enSnippet).slice(0, 50);
            const idNeedle = norm(idSnippet).slice(0, 50);

            const rows = Array.from(
              root.querySelectorAll('table.bilingual-contract-table tr, table tr')
            ) as HTMLElement[];

            let target: HTMLElement | undefined;
            if (enNeedle.length >= 10 || idNeedle.length >= 10) {
              target = rows.find((tr) => {
                const txt = norm(tr.textContent || '');
                return (
                  (enNeedle.length >= 10 && txt.includes(enNeedle)) ||
                  (idNeedle.length >= 10 && txt.includes(idNeedle))
                );
              });
            }
            if (!target) {
              target = rows[segmentIndex];
            }
            if (!target) return;

            if (window.innerWidth < 960) {
              setGlossaryOpen(false);
            }
            target.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const cells = Array.from(target.querySelectorAll('td, th')) as HTMLElement[];
            const targets = cells.length > 0 ? cells : [target];
            const prevStyles = targets.map((el) => ({
              el,
              bg: el.style.backgroundColor,
              outline: el.style.outline,
              transition: el.style.transition,
            }));
            for (const el of targets) {
              el.style.transition = 'background-color 200ms ease';
              el.style.backgroundColor = 'rgba(245, 158, 11, 0.24)';
            }
            target.style.outline = '2px solid #f59e0b';
            window.setTimeout(() => {
              for (const p of prevStyles) {
                p.el.style.backgroundColor = p.bg;
                p.el.style.outline = p.outline;
                p.el.style.transition = p.transition;
              }
              target!.style.outline = '';
            }, 2400);
          }}
        />
      )}
    </div>
  );
}
