import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowUpRight, Bot, ChartPie, CheckCircle2, ChevronRight, FileEdit, FileText,
  GitCompare, Pencil, Trash2,
} from 'lucide-react';
import { RenameDialog, DeleteConfirmDialog } from './DocActionModals';
import { useContractUpload } from '../hooks/useContractUpload';
import { useJobStatus } from '../context/JobStatusContext';
import { PipelineGaugesGrid } from './PipelineGauges';
import PenggunaShell, { PenggunaBackButton } from './PenggunaShell';
import LoadingOrb from './LoadingOrb';
import DocxViewer from './DocxViewer';
import ComplianceResultsViewer, { type ComplianceSummary, type ComplianceResult } from './ComplianceResultsViewer';
import { useStrings, fill, msg, LocalizedError, type Msg } from '../i18n';
import { useDateFormatters } from '../format';
import api from '../services/api';
import { apiErrorMsg } from '../apiErrors';
import { DEMO_CONTRACT_DETAIL, isTourDemoId } from '../tour/demoData';
import { usePageTour } from '../tour/usePageTour';
import './PenggunaWorkspace.css';
/* Reuses the notebook page's shared classes (.nb-panel/.nb-btn/.nb-paper/
   .nb-kicker/…) — that chunk is pengguna-only, so importing it here keeps
   the styles loaded when the workspace is deep-linked directly. */
import './PenggunaNotebook.css';

/* FEAT phase-3 (2026-10-25, user: pressing Chatbot should open IN the
   current page, not navigate): the tool toggles an in-place chat view — the
   same LegalOpinion the /opinion page mounts — REPLACING the workspace
   content while the URL stays on /contracts/{docId}/workspace. /opinion
   itself remains its own page. Lazy so the heavy chat chunk is only
   fetched when the tool is actually pressed. */
const loadLegalOpinion = () => import('./LegalOpinion');
const loadDocumentEditor = () => import('./editor/DocumentEditor');
const LegalOpinion = lazy(loadLegalOpinion);
const DocumentEditor = lazy(loadDocumentEditor);
/* Draft comparison (2026-11-11): only loaded when the user presses the
   "compare drafts" action in the analysis header. */
const DraftComparison = lazy(() => import('./DraftComparison'));

type WorkspaceTool = 'preview' | 'chat' | 'editor';

/* FEAT phase-2c (2026-10-24): pengguna-only document workspace — the
   prototype's second screen opened by DOUBLE-clicking the uploaded
   document on the notebook page (App.tsx routes /contracts/{id}/workspace
   here, outside the classic shell). Columns: left = document card +
   document tools (Analysis scrolls to the embedded compliance analysis
   below the preview; Chatbot jumps to the Legal Opinion module; Editor
   opens the in-place live document editor);
   right/main = kicker + filename hero, "Siap ditinjau" chip, the real PDF
   viewer panel (stored file → iframe; summary-paper fallback for missing
   storage / legacy rows / non-PDF) and the full analysis embedded in the
   page. Data: GET /api/compliance-history/{id} (+ /file for the PDF). */

interface NotebookDetail {
  id: string;
  filename: string;
  company_name: string | null;
  expiration_date: string | null;
  /** Owning notebook (migration 014, grouped notebooks): the back-link
      target. Absent on rows persisted before the column existed. */
  notebook_id?: string | null;
  /** Owning notebook's display name (phase-3 topbar trail): the root
      document's company, falling back to its file name. */
  notebook_name?: string | null;
  created_at: string;
  results: {
    summary?: ComplianceSummary | null;
    results?: ComplianceResult[] | null;
    is_bilingual?: boolean;
    layout_mode?: string;
  } | null;
}

function extOf(filename: string) {
  return (filename.split('.').pop() ?? '').toLowerCase();
}

function titleOf(filename: string) {
  return filename.replace(/\.[^/.]+$/, '');
}

export default function PenggunaWorkspace() {
  const t = useStrings();
  const location = useLocation();
  const navigate = useNavigate();
  const { formatDate, locale } = useDateFormatters();
  const { subscribe } = useContractUpload();
  const { jobs } = useJobStatus();
  const reportId = location.pathname.match(/^\/contracts\/([^/]+)/)?.[1] ?? '';
  const activeAnalysisJob = jobs.find(
    (j) => j.reportId === reportId && (j.status === 'uploading' || j.status === 'idle')
  );

  const [detail, setDetail] = useState<NotebookDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<Msg | null>(null);
  const [srcPreview, setSrcPreview] = useState<{
    state: 'loading' | 'ready' | 'unavailable';
    url: string | null;
    rawBuffer?: ArrayBuffer | null;
    fileType?: 'pdf' | 'docx' | 'other';
  }>({ state: 'unavailable', url: null });
  /* In-place tool views: Chatbot and Editor swap the workspace main column
     on the SAME path without navigation. */
  const [activeTool, setActiveTool] = useState<WorkspaceTool>('preview');
  const [railHovered, setRailHovered] = useState(false);

  // Preload lazy Editor & Chatbot chunks in the background so switching tools feels instant.
  useEffect(() => {
    if (!detail || isTourDemoId(reportId)) return;
    const timer = window.setTimeout(() => {
      void loadDocumentEditor();
      void loadLegalOpinion();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [detail, reportId]);
  const { notify } = useContractUpload();
  usePageTour('pengguna-workspace', !isLoading && !loadError && !!detail);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  /* Draft comparison entry point: a draft is an uploaded file, so the action
     only makes sense once the workspace holds at least two documents. */
  const [compareOpen, setCompareOpen] = useState(false);
  const [draftCount, setDraftCount] = useState(1);
  const [pinTarget, setPinTarget] = useState<{ text?: string; title?: string; timestamp?: number } | null>(null);
  const docViewerRef = useRef<HTMLDivElement>(null);

  const handlePinClause = (item: ComplianceResult) => {
    const scrollAndPin = () => {
      docViewerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setPinTarget({
        title: item.pasal,
        text: item.isi_pasal,
        timestamp: Date.now(),
      });
    };

    if (activeTool === 'preview') {
      scrollAndPin();
      return;
    }
    setActiveTool('preview');
    requestAnimationFrame(() => requestAnimationFrame(scrollAndPin));
  };

  const handleRename = async (newName: string) => {
    try {
      const res = await api.put(`/api/compliance-history/${reportId}`, { filename: newName });
      const cleanName = res.data.filename || newName;
      setDetail((prev) => (prev ? { ...prev, filename: cleanName } : null));
      notify('success', { key: 'nbRenameToast', params: { name: cleanName, filename: cleanName } }, 6000);
    } catch (err) {
      throw new LocalizedError(apiErrorMsg(err, 'nbRenameErr'));
    }
  };

  const handleDelete = async () => {
    if (!detail) return;
    try {
      await api.delete(`/api/compliance-history/${reportId}`, { params: { cascade: false } });
      notify('success', { key: 'nbDeleteDocToast', params: { name: detail.filename, filename: detail.filename } }, 6000);
      navigate(`/contracts/${detail.notebook_id || reportId}`);
    } catch (err) {
      throw new LocalizedError(apiErrorMsg(err, 'nbDeleteDocErr'));
    }
  };
  useEffect(() => {
    if (activeTool !== 'preview') window.scrollTo(0, 0);
  }, [activeTool]);
  /* Analisis (BUG 2026-10-25): while an in-place tool is open the analysis
     section is NOT in the DOM, so the plain scrollIntoView dead-ended. When
     chat or editor is open, return to preview first and scroll once the
     document column has re-rendered (two frames — one for the state commit,
     one for layout). */
  const scrollToAnalysis = () => {
    const scroll = () => {
      document.querySelector('.nws-analysis')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    if (activeTool === 'preview') {
      scroll();
      return;
    }
    setActiveTool('preview');
    requestAnimationFrame(() => requestAnimationFrame(scroll));
  };

  useEffect(() => {
    if (!reportId) return;
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setLoadError(null);
      if (isTourDemoId(reportId)) {
        await Promise.resolve();
        if (!cancelled) {
          setDetail(DEMO_CONTRACT_DETAIL);
          setIsLoading(false);
        }
        return;
      }
      try {
        const res = await api.get(`/api/compliance-history/${reportId}`);
        if (!cancelled) setDetail(res.data);
      } catch (err) {
        if (!cancelled) setLoadError(apiErrorMsg(err, 'nbLoadErrorBody'));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [reportId]);

  /* Auto-reveal compliance results as soon as the background pipeline finishes */
  useEffect(() => {
    return subscribe((job) => {
      if (job.reportId !== reportId || job.status !== 'done') return;
      api.get(`/api/compliance-history/${reportId}`)
        .then((res) => setDetail(res.data))
        .catch(() => {});
    });
  }, [subscribe, reportId]);

  /* How many drafts (uploaded files) live in this workspace? Only used to
     decide whether the "compare drafts" action is offered. A failure here is
     cosmetic — fall back to 1, i.e. hide the action. */
  useEffect(() => {
    if (!reportId || isTourDemoId(reportId)) return;
    let cancelled = false;
    api.get(`/api/compliance-history/${reportId}/documents`)
      .then((res) => {
        if (cancelled) return;
        const docs = Array.isArray(res.data?.documents) ? res.data.documents : [];
        setDraftCount(docs.length);
      })
      .catch(() => { if (!cancelled) setDraftCount(1); });
    return () => { cancelled = true; };
  }, [reportId]);

  /* Auto-reveal compliance results as soon as the background pipeline finishes */
  useEffect(() => {
    return subscribe((job) => {
      if (job.reportId !== reportId || job.status !== 'done') return;
      api.get(`/api/compliance-history/${reportId}`)
        .then((res) => setDetail(res.data))
        .catch(() => {});
    });
  }, [subscribe, reportId]);

  /* Stored source file → blob URL / buffer (base64 JSON) for PDF and DOCX */
  useEffect(() => {
    const ext = extOf(detail?.filename || '');
    if (!detail || isTourDemoId(reportId) || (ext !== 'pdf' && ext !== 'docx' && ext !== 'doc')) {
      setSrcPreview({ state: 'unavailable', url: null });
      return;
    }
    let cancelled = false;
    (async () => {
      setSrcPreview({ state: 'loading', url: null, fileType: ext === 'pdf' ? 'pdf' : 'docx' });
      try {
        const res = await api.get(`/api/compliance-history/${reportId}/file`);
        if (cancelled) return;
        const binary = atob(res.data.data);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

        if (ext === 'docx' || ext === 'doc') {
          const blob = new Blob([bytes], {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          });
          const url = URL.createObjectURL(blob);
          setSrcPreview({
            state: 'ready',
            url,
            rawBuffer: bytes.buffer,
            fileType: 'docx',
          });
        } else {
          const blob = new Blob([bytes], { type: 'application/pdf' });
          const url = URL.createObjectURL(blob);
          setSrcPreview({
            state: 'ready',
            url,
            rawBuffer: bytes.buffer,
            fileType: 'pdf',
          });
        }
      } catch {
        if (!cancelled) setSrcPreview({ state: 'unavailable', url: null });
      }
    })();
    return () => { cancelled = true; };
  }, [detail, reportId]);

  useEffect(() => () => {
    if (srcPreview.url) URL.revokeObjectURL(srcPreview.url);
  }, [srcPreview.url]);

  if (!reportId) return null;

  const summary = detail?.results?.summary ?? null;
  const pasalResults = detail?.results?.results ?? null;
  const chatBriefing = useMemo(() => {
    if (!detail) return undefined;
    const flagged = (pasalResults ?? []).filter((r) => r.status === 'FATAL' || r.status === 'BERESIKO');
    const topFinding = flagged.find((r) => r.status === 'FATAL') ?? flagged[0];
    return {
      score: typeof summary?.skor_kepatuhan === 'number' ? summary.skor_kepatuhan : undefined,
      flaggedCount: flagged.length,
      isBilingual: Boolean(
        detail.results?.is_bilingual || detail.results?.layout_mode === 'bilingual_parallel'
      ),
      topCitation: topFinding?.pasal_regulasi_terkait || topFinding?.pasal,
      topExplanation: topFinding?.penjelasan,
    };
  }, [detail, summary, pasalResults]);
  const fromExt = detail ? extOf(detail.filename) : '';
  const isToolFullView = activeTool === 'chat' || activeTool === 'editor';

  return (
    <PenggunaShell
      crumbs={[
        { label: t.navHome, to: '/home' },
        ...(detail?.notebook_name && detail.notebook_id
          ? [{ label: detail.notebook_name, to: `/contracts/${detail.notebook_id}` }]
          : []),
        ...(detail ? [{ label: detail.filename }] : []),
      ]}
      /* The in-place chat and editor are app-like full-height views: drop the
         footer so they own the viewport remainder (same rule as /opinion). */
      footer={!isToolFullView}
    >
      <main className="nws-main">
        {isLoading ? (
          <div className="nb-loading"><LoadingOrb className="loading-orb--padded" label={t.homeLoading} /></div>
        ) : loadError || !detail ? (
          <div className="nb-panel">
            <FileText size={36} aria-hidden="true" />
            <h3>{t.nbLoadErrorTitle}</h3>
            <p>{loadError ? msg(t, loadError) : t.nbLoadErrorBody}</p>
            <Link className="nb-btn nb-btn--primary" to="/home">
              {t.nbBackHome}
            </Link>
          </div>
        ) : (
          <div className={`nws-grid${isToolFullView ? ' nws-grid--rail-collapsed' : ''}`}>
            {/* ── left: document card + tools (auto-collapses in Editor/Chat,
                expands on left-edge hover). ── */}
            <div
              className={`nws-rail-wrap${isToolFullView ? ' is-collapsible' : ''}${railHovered ? ' is-open' : ''}`}
              onMouseEnter={() => { if (isToolFullView) setRailHovered(true); }}
              onMouseLeave={() => { if (isToolFullView) setRailHovered(false); }}
            >
              {isToolFullView && (
                <button
                  type="button"
                  className="nws-rail-trigger"
                  aria-label="Toggle workspace tools"
                  onClick={() => setRailHovered((v) => !v)}
                >
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
              <aside className="nws-side">
              {/* Back to the OWNING notebook (grouped notebooks: the
                  document lives in that notebook's list; the detail
                  response now carries notebook_id). */}
              <button className="nws-back" type="button" onClick={() => navigate(`/contracts/${detail.notebook_id || reportId}`)}>
                <ArrowLeft size={15} aria-hidden="true" /> {t.wsBack}
              </button>
              <div className="nws-doc-card">
                <span className="nws-doc-icon" aria-hidden="true"><FileText size={26} /></span>
                <strong title={detail.filename}>{detail.filename}</strong>
                <span className="nws-doc-meta">
                  {summary?.jenis_dokumen ?? t.nbDocTitle} · {fromExt.toUpperCase() || 'FILE'}
                </span>
                <span className="nws-chip"><CheckCircle2 size={13} aria-hidden="true" /> {t.wsCreated}</span>
              </div>
              <span className="nb-kicker nws-tools-kicker">{t.wsToolsKicker}</span>
              <nav className="nws-tools" aria-label={t.wsToolsKicker}>
                {/* Rail order (2026-11-11): Analysis → Chatbot → Document
                    Editor — the review flow runs analysis first, then asks
                    questions about it, then edits. */}
                <button className="nws-tool" type="button" onClick={scrollToAnalysis}>
                  <span className="nws-tool-icon" aria-hidden="true"><ChartPie size={17} /></span>
                  <span className="nws-tool-copy">
                    <strong>{t.wsToolAnalysis}</strong>
                    <small>{t.wsToolAnalysisSub}</small>
                  </span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
                <button
                  className="nws-tool"
                  type="button"
                  data-tour="ws-tool-chat"
                  onMouseEnter={() => { if (!isTourDemoId(reportId)) void loadLegalOpinion(); }}
                  onClick={() => {
                    if (isTourDemoId(reportId)) {
                      notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                      return;
                    }
                    setRailHovered(false);
                    setActiveTool((m) => (m === 'chat' ? 'preview' : 'chat'));
                  }}
                  /* Toggled ON = the chat view is open INSIDE this page;
                     pressing it again returns to the document. */
                  aria-pressed={activeTool === 'chat'}
                >
                  <span className="nws-tool-icon" aria-hidden="true"><Bot size={17} /></span>
                  <span className="nws-tool-copy">
                    <strong>{t.wsToolChat}</strong>
                    <small>{t.wsToolChatSub}</small>
                  </span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
                <button
                  className="nws-tool"
                  type="button"
                  data-tour="ws-tool-editor"
                  onMouseEnter={() => { if (!isTourDemoId(reportId)) void loadDocumentEditor(); }}
                  onClick={() => {
                    if (isTourDemoId(reportId)) {
                      notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                      return;
                    }
                    setRailHovered(false);
                    setActiveTool((m) => (m === 'editor' ? 'preview' : 'editor'));
                  }}
                  aria-pressed={activeTool === 'editor'}
                >
                  <span className="nws-tool-icon" aria-hidden="true"><FileEdit size={17} /></span>
                  <span className="nws-tool-copy">
                    <strong>{t.wsToolEditor}</strong>
                    <small>{t.wsToolEditorSub}</small>
                  </span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              </nav>
              <div className="nws-ctx">
                <CheckCircle2 size={15} aria-hidden="true" />
                <span>{t.nbRefNote}</span>
              </div>
            </aside>
            </div>

            {/* ── main: either the document (hero + PDF viewer + embedded
                analysis), the in-place chat view, or the live document editor ── */}
            <section className={'nws-body' + (isToolFullView ? ' nws-body--chat' : '')}>
              {activeTool === 'chat' ? (
                /* In-place chat view (same path, no navigation): the full
                   Legal Opinion module; the tools rail on the left stays. */
                <div className="nws-chatview">
                  <Suspense fallback={<div className="nws-chatload"><LoadingOrb label={t.homeLoading} /></div>}>
                    {/* Scope split (2026-10-27): the in-place chat stores its
                        history under `doc:{reportId}`, so every document's
                        workspace owns an isolated conversation list — the
                        shared /opinion history never leaks in here. */}
                    <LegalOpinion
                      key={reportId}
                      scope={`doc:${reportId}`}
                      reportId={reportId}
                      documentTitle={detail.filename}
                      briefing={chatBriefing}
                      onOpenEditor={() => setActiveTool('editor')}
                    />
                  </Suspense>
                </div>
              ) : activeTool === 'editor' ? (
                <div className="nws-chatview">
                  <Suspense fallback={<div className="nws-chatload"><LoadingOrb label={t.homeLoading} /></div>}>
                    <DocumentEditor
                      reportId={reportId}
                      filename={detail.filename}
                      summary={summary}
                      pasalResults={pasalResults}
                      pdfPreviewUrl={srcPreview.url}
                      onBackToPreview={() => setActiveTool('preview')}
                    />
                  </Suspense>
                </div>
              ) : (
                <>
              <span className="nb-kicker-row">
                <PenggunaBackButton />
                <span className="nb-kicker">{t.wsKicker}</span>
              </span>
              <h1>{detail.filename}</h1>
              <div className="nws-subrow">
                <p>{summary?.pokok_perjanjian || summary?.jenis_dokumen || t.nbDocTitle}</p>
                <span className="nws-ready"><CheckCircle2 size={14} aria-hidden="true" /> {t.wsReady}</span>
              </div>

              <div className="nws-pdfwrap" ref={docViewerRef} data-tour="ws-preview">
                <div className="nws-pdfhead">
                  <div>
                    <strong>{t.wsPdfPreview}</strong>
                    <span>{formatDate(detail.created_at)}</span>
                  </div>
                  <div className="nws-pdfhead-actions">
                    <button
                      type="button"
                      className="nb-btn nb-btn--primary"
                      onClick={() => {
                        if (isTourDemoId(reportId)) {
                          notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                          return;
                        }
                        setActiveTool('editor');
                      }}
                    >
                      <FileEdit size={15} aria-hidden="true" /> {t.wsToolEditor}
                    </button>
                    <button
                      type="button"
                      className="nb-btn nb-btn--ghost"
                      onClick={() => {
                        if (isTourDemoId(reportId)) {
                          notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                          return;
                        }
                        setRenameOpen(true);
                      }}
                      title={t.nbRenameDoc}
                      aria-label={fill(t.nbRenameDocAria, { filename: detail.filename })}
                    >
                      <Pencil size={15} aria-hidden="true" /> {t.nbRenameDoc}
                    </button>
                    <button
                      type="button"
                      className="nb-btn nb-btn--danger"
                      onClick={() => {
                        if (isTourDemoId(reportId)) {
                          notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                          return;
                        }
                        setDeleteOpen(true);
                      }}
                      title={t.nbDeleteDoc}
                      aria-label={fill(t.nbDeleteDocAria, { filename: detail.filename })}
                    >
                      <Trash2 size={15} aria-hidden="true" /> {t.nbDeleteDoc}
                    </button>
                    {srcPreview.state === 'ready' && srcPreview.url && (
                      <a className="nws-open" href={srcPreview.url} target="_blank" rel="noreferrer" title={t.wsOpenTab} aria-label={t.wsOpenTab}>
                        <ArrowUpRight size={17} aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
                {srcPreview.state === 'ready' ? (
                  <>
                    <div className="nws-pdfbar">
                      <span className="nws-pdfbar-left">
                        <FileText size={14} aria-hidden="true" />{' '}
                        {srcPreview.fileType === 'docx' ? 'DOCX Viewer' : t.wsPdfViewer}
                      </span>
                      <span>{srcPreview.fileType === 'docx' ? 'Pratinjau Dokumen' : t.wsPageRange}</span>
                    </div>
                    {srcPreview.fileType === 'docx' && srcPreview.rawBuffer ? (
                      <div className="nws-frame nws-frame--docx">
                        <DocxViewer data={srcPreview.rawBuffer} filename={detail.filename} targetHighlight={pinTarget} />
                      </div>
                    ) : srcPreview.url ? (
                      <iframe className="nws-frame" src={srcPreview.url} title={`${t.wsPdfViewer}: ${detail.filename}`} />
                    ) : null}
                  </>
                ) : srcPreview.state === 'loading' ? (
                  <div className="nb-photo-loading"><LoadingOrb label={t.homeLoading} /></div>
                ) : (
                  <div className="nws-paper nb-paper">
                    <div className="nb-paper-top"><span>LEGAL ANALYZER LEGAL REVIEW</span><span>{fromExt.toUpperCase() || 'FILE'}</span></div>
                    <h3>{titleOf(detail.filename)}</h3>
                    <div className="nb-rule" aria-hidden="true" />
                    <p>{summary?.pokok_perjanjian || summary?.jenis_dokumen || '—'}</p>
                    {summary && (
                      <div className="nb-grid">
                        <div><span>{t.nbParties1}</span><strong title={summary.pihak_pertama}>{summary.pihak_pertama}</strong></div>
                        <div><span>{t.nbParties2}</span><strong title={summary.pihak_kedua}>{summary.pihak_kedua}</strong></div>
                        <div><span>{t.nbSector}</span><strong>{summary.sektor_bisnis}</strong></div>
                        <div><span>{t.nbScore}</span><strong>{summary.skor_kepatuhan ?? 0}%</strong></div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* The full compliance analysis lives in the page (user
                  request: "put analisis inside the page on each document"). */}
              <section className="nws-analysis" aria-label={t.wsToolAnalysis} data-tour="ws-analysis">
                <span className="nb-kicker">{t.wsToolAnalysis}</span>
                {pasalResults && pasalResults.length > 0 ? (
                  <div className="nws-analysis-viewer">
                    <ComplianceResultsViewer
                      reportId={reportId}
                      filename={detail.filename}
                      summary={summary}
                      results={pasalResults}
                      headerActions={draftCount >= 2 ? (
                        <button
                          type="button"
                          className="compliance-action-btn"
                          onClick={() => setCompareOpen(true)}
                        >
                          <GitCompare size={13} aria-hidden="true" />
                          <span>{t.wsCompareDrafts}</span>
                        </button>
                      ) : null}
                      onPinClause={handlePinClause}
                    />
                  </div>
                ) : activeAnalysisJob ? (
                  <div className="fui-worker-card" style={{ maxWidth: 460, padding: '16px 18px', marginTop: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <LoadingOrb inline size={20} state="solving" />
                      <strong style={{ fontSize: '0.88rem' }}>
                        {locale.startsWith('id') ? 'Analisis sedang berjalan...' : 'Analysis in progress...'}
                      </strong>
                    </div>
                    <PipelineGaugesGrid stages={activeAnalysisJob.stages} locale={locale} />
                    <div className="fui-worker-stage-caption" style={{ marginTop: 8 }}>
                      {activeAnalysisJob.stage || (locale.startsWith('id') ? 'Sedang memproses dokumen...' : 'Processing document...')}
                    </div>
                  </div>
                ) : (
                  <p className="nws-analysis-empty">{t.wsNoAnalysis}</p>
                )}
              </section>
                </>
              )}
            </section>
          </div>
        )}

        {/* Mobile bottom dock (≤680px only, CSS-gated): the three document
            tools stay thumb-reachable without scrolling to the side rail.
            Hidden while the chat or editor view is open. */}
        {!isToolFullView && (
          <div className="ph-dock">
            <button className="ph-dock-pill ph-dock-pill--primary" type="button" onClick={scrollToAnalysis}>
              <ChartPie size={17} aria-hidden="true" /> <span className="ph-dock-pill-label">{t.wsToolAnalysis}</span>
            </button>
            <button className="ph-dock-pill" type="button" onClick={() => setActiveTool('chat')}>
              <Bot size={17} aria-hidden="true" /> <span className="ph-dock-pill-label">{t.wsToolChat}</span>
            </button>
            <button className="ph-dock-pill" type="button" onClick={() => setActiveTool('editor')}>
              <FileEdit size={17} aria-hidden="true" /> <span className="ph-dock-pill-label">{t.wsToolEditor}</span>
            </button>
          </div>
        )}
      </main>
      {renameOpen && detail && (
        <RenameDialog
          filename={detail.filename}
          onClose={() => setRenameOpen(false)}
          onRename={handleRename}
        />
      )}
      {deleteOpen && detail && (
        <DeleteConfirmDialog
          filename={detail.filename}
          onClose={() => setDeleteOpen(false)}
          onConfirm={handleDelete}
        />
      )}
      {compareOpen && reportId && (
        <Suspense fallback={null}>
          {/* key: a different report is a different comparison, so the panel
              remounts instead of showing the previous workspace's rows. */}
          <DraftComparison key={reportId} reportId={reportId} onClose={() => setCompareOpen(false)} />
        </Suspense>
      )}
    </PenggunaShell>
  );
}
