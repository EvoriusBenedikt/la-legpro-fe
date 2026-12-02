import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle, AlertTriangle, ArrowRight, Bell, BellOff, BookOpenCheck, Check, CheckCircle2, Eye, FileText, GitCompare, Inbox,
  Info, PanelLeftClose, PanelLeftOpen, Pencil, Plus, RefreshCw, Scale, Search, ShieldAlert, Sparkles, Tag, Trash2, Upload, X,
} from 'lucide-react';
import DocumentActionMenu, { type ReviewStatus, STATUS_CONFIG } from './DocumentActionMenu';
import { RenameDialog, DeleteConfirmDialog } from './DocActionModals';
import { WorkspaceIcon } from './WorkspaceIcon';
import PenggunaShell, { PenggunaBackButton } from './PenggunaShell';
import LoadingOrb from './LoadingOrb';
import DocxViewer from './DocxViewer';
import ContractUploadModal from './ContractUploadModal';
import InternalRefUploadModal from './InternalRefUploadModal';
import ExportSummaryModal from './ExportSummaryModal';
import { type ComplianceSummary, type ComplianceResult } from './ComplianceResultsViewer';
import MissingClausesPanel, { type MissingClauseGap } from './MissingClausesPanel';
import { useContractUpload } from '../hooks/useContractUpload';
import { useDocumentNotifications, type DocNotificationState } from '../hooks/useDocumentNotifications';
import { useSlidingIndicator } from '../hooks/useSlidingIndicator';
import { useStrings, fill, formatAgo, msg, LocalizedError, type Msg } from '../i18n';
import { useDateFormatters } from '../format';
import api from '../services/api';
import { recordWorkspaceAccess } from '../services/recentWorkspaces';
import { apiErrorMsg } from '../apiErrors';
import {
  DEMO_CONTRACT_DETAIL,
  DEMO_CONTRACT_ID,
  DEMO_NOTEBOOK_DOC_ITEM,
  isTourDemoId,
} from '../tour/demoData';
import { usePageTour } from '../tour/usePageTour';
import { useTour } from '../tour/tourContext';
import './PenggunaNotebook.css';

/* FEAT phase-2b (2026-10-24): pengguna-only notebook detail page — the
   approved Notebookly reference's three-column view that opens when a
   contract card is clicked (App.tsx routes /contracts/{id} here, outside
   the classic shell, for role pengguna only). Columns map to real data:
   - left  : the actual document repository (/api/repository rows; category
             facets from the live jenis values, counts and search included)
   - middle: the notebook's uploaded-document list (migration 014 grouped
             notebooks, 2026-10-24: GET .../{notebook}/documents — an upload
             started here JOINS this list; single-click selects a row for
             the preview, double-click opens its workspace)
   - right : the selected document's summary preview card fed by the real
             analysis results JSON plus the stored source file (PDF → a
             real iframe, anything else keeps the summary-paper fallback).
             The full analysis is embedded in the document workspace
             (phase-2c). Every other role never reaches this page (classic
             routes unchanged). The URL /contracts/{id} id doubles as the
             notebook identity: it is the notebook's first document. */

interface NotebookDetail {
  id: string;
  filename: string;
  company_name: string | null;
  expiration_date: string | null;
  /** Owning notebook (migration 014, grouped notebooks): the workspace's
      back-link target. Absent on rows persisted before the column. */
  notebook_id?: string | null;
  created_at: string;
  review_status?: ReviewStatus;
  results: {
    summary?: ComplianceSummary | null;
    results?: ComplianceResult[] | null;
    detected_contract_type?: string;
    missing_clauses?: MissingClauseGap[];
  } | null;
}

/* One uploaded document in this notebook's list (GET .../documents). */
interface NotebookDocItem {
  id: string;
  filename: string;
  company_name: string | null;
  created_at: string;
  review_status?: ReviewStatus;
  analysis_status?: 'analyzing' | 'completed';
  notification_state?: DocNotificationState | null;
  is_muted?: boolean;
  fatal_count?: number;
  risk_count?: number;
  sesuai_count?: number;
  total_clauses?: number;
}

interface RepoRow {
  id: string;            // backend already sends str(reg_id); internal rows use the ref
  source_ref: string;    // 'reg:<id>' | 'internal:<uploadId>'
  active: boolean;        // from the backend exclusion set
  judul: string;
  nomor: string | null;
  jenis: string | null;
  status: string | null;
  source_type?: string | null;
  source_url?: string | null;
  portal_label?: string | null;
  legal_status_snapshot?: string | null;
  ref_status?: 'fetching' | 'extracting' | 'active' | 'failed';
  error_message?: string | null;
  fetched_at?: string | null;
  upload_id?: string | null;
}

/* Decorative icon face per extension (port of the prototype's file-icon
   accents; fixed decor colors like the home cover art). */
/* Temporary toggle: hide the repository-category filter while the full
   Indonesian-law repository is used as the default reference base. */
const SHOW_REPO_CATEGORIES = false;

const EXT_ACCENTS: Record<string, string> = { pdf: 'red', docx: 'blue', doc: 'blue', xlsx: 'green', pptx: 'amber', jpg: 'slate', jpeg: 'slate', png: 'slate', txt: 'slate' };

function extOf(filename: string) {
  return (filename.split('.').pop() ?? '').toLowerCase();
}

function titleOf(filename: string) {
  return filename.replace(/\.[^/.]+$/, '');
}

export default function PenggunaNotebook() {
  const t = useStrings();
  const location = useLocation();
  const navigate = useNavigate();
  const { formatDate, formatNumber } = useDateFormatters();
  const { subscribe, notify } = useContractUpload();
  const reportId = location.pathname.match(/^\/contracts\/([^/]+)/)?.[1] ?? '';

  const [renameTarget, setRenameTarget] = useState<NotebookDocItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NotebookDocItem | null>(null);

  const handleRename = async (newName: string) => {
    if (!renameTarget) return;
    try {
      const res = await api.put(`/api/compliance-history/${renameTarget.id}`, { filename: newName });
      const cleanName = res.data.filename || newName;
      setDocs((prev) => prev.map((d) => (d.id === renameTarget.id ? { ...d, filename: cleanName } : d)));
      if (detail && detail.id === renameTarget.id) {
        setDetail((prev) => (prev ? { ...prev, filename: cleanName } : null));
      }
      notify('success', { key: 'nbRenameToast', params: { name: cleanName, filename: cleanName } }, 6000);
    } catch (err) {
      throw new LocalizedError(apiErrorMsg(err, 'nbRenameErr'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/api/compliance-history/${deleteTarget.id}`, { params: { cascade: false } });
      const targetId = deleteTarget.id;
      const targetName = deleteTarget.filename;
      setDocs((prev) => {
        const remaining = prev.filter((d) => d.id !== targetId);
        if (selectedId === targetId) {
          setSelectedId(remaining[0]?.id ?? null);
          if (remaining.length === 0) {
            setDetail(null);
          }
        }
        return remaining;
      });
      notify('success', { key: 'nbDeleteDocToast', params: { name: targetName, filename: targetName } }, 6000);
    } catch (err) {
      throw new LocalizedError(apiErrorMsg(err, 'nbDeleteDocErr'));
    }
  };

  const [compareSource, setCompareSource] = useState<NotebookDocItem | null>(null);
  const [compareTarget, setCompareTarget] = useState<NotebookDocItem | null>(null);
  const [summaryTarget, setSummaryTarget] = useState<NotebookDocItem | null>(null);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [compareData, setCompareData] = useState<{
    sourceDetail: any;
    targetDetail: any;
  } | null>(null);

  const handleStatusChange = async (doc: NotebookDocItem, newStatus: ReviewStatus) => {
    if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
      notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
      return;
    }
    setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, review_status: newStatus } : d)));
    if (detail && detail.id === doc.id) {
      setDetail((prev) => (prev ? { ...prev, review_status: newStatus } : null));
    }
    try {
      await api.put(`/api/compliance-history/${doc.id}`, { review_status: newStatus });
      notify('success', `Status "${doc.filename}" diubah ke "${STATUS_CONFIG[newStatus].label}".`, 3500);
    } catch {
      setDocs((prev) => prev.map((d) => (d.id === doc.id ? { ...d, review_status: doc.review_status } : d)));
      if (detail && detail.id === doc.id) {
        setDetail((prev) => (prev ? { ...prev, review_status: doc.review_status } : null));
      }
      notify('error', 'Gagal memperbarui status dokumen.', 4000);
    }
  };

  const handleDownloadOriginal = async (doc: NotebookDocItem) => {
    if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
      notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
      return;
    }
    try {
      notify('info', `Mengambil berkas asli ${doc.filename}...`, 2000);
      const res = await api.get(`/api/compliance-history/${doc.id}/file`);
      if (!res.data?.data) {
        notify('error', 'Berkas fisik tidak ditemukan di penyimpanan.', 4000);
        return;
      }
      const binary = atob(res.data.data);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const ext = extOf(doc.filename);
      const mime = ext === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const blob = new Blob([bytes], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.data.filename || doc.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify('success', `Berhasil mengunduh "${doc.filename}".`, 3000);
    } catch {
      notify('error', 'Gagal mengunduh berkas asli.', 4000);
    }
  };

  const handleExportReport = async (doc: NotebookDocItem) => {
    const escapeHtml = (val: unknown) =>
      String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const verdictClass = (status: unknown) => {
      const norm = String(status ?? '').trim().toUpperCase();
      if (norm === 'SESUAI' || norm === 'PATUH') return 'pill-pass';
      if (norm === 'FATAL') return 'pill-fail';
      if (norm === 'BERESIKO' || norm === 'BERISIKO') return 'pill-warn';
      return 'pill-neutral';
    };

    try {
      notify('info', `Menyiapkan laporan kepatuhan ${doc.filename}...`, 2000);
      const res = await api.get(`/api/compliance-history/${doc.id}`);
      const data = res.data;
      const summ = data?.results?.summary;
      const findings = data?.results?.results || [];
      const st = (data.review_status || 'draft') as ReviewStatus;
      const stConf = STATUS_CONFIG[st] || STATUS_CONFIG.draft;

      const printWin = window.open('', '_blank', 'width=960,height=800');
      if (!printWin) {
        notify('error', 'Pop-up terblokir peramban. Harap izinkan pop-up.', 4000);
        return;
      }

      printWin.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Laporan Kepatuhan - ${escapeHtml(doc.filename)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; padding: 40px; margin: 0; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #2563eb; padding-bottom: 16px; margin-bottom: 24px; }
    .brand { font-size: 20px; font-weight: 700; color: #1e3a8a; }
    .doc-title { font-size: 22px; font-weight: 700; margin: 0 0 6px 0; }
    .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 24px; font-size: 13px; background: #f8fafc; padding: 16px; border-radius: 8px; border: 1px solid #e2e8f0; }
    .meta-item { display: flex; flex-direction: column; }
    .meta-label { color: #475569; font-size: 11px; font-weight: 600; text-transform: uppercase; margin-bottom: 2px; }
    .status-badge { display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; background: ${stConf.bg}; color: ${stConf.printColor}; }
    .section-title { font-size: 15px; font-weight: 700; color: #0f172a; margin: 24px 0 12px 0; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    .summary-box { background: #f1f5f9; padding: 14px; border-radius: 8px; font-size: 13px; line-height: 1.6; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #e2e8f0; font-weight: 600; }
    .pill-tag { display: inline-block; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 600; }
    .pill-pass { background: #dcfce7; color: #15803d; }
    .pill-fail { background: #fee2e2; color: #b91c1c; }
    .pill-warn { background: #fef3c7; color: #b45309; }
    .pill-neutral { background: #e2e8f0; color: #334155; }
    @media print {
      body { padding: 16px; }
      button { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">LINTASARTA LEGAL ANALYZER</div>
      <div style="font-size: 12px; color: #475569;">Laporan Audit &amp; Analisis Kepatuhan Kontrak</div>
    </div>
    <div style="text-align: right; font-size: 11px; color: #475569;">
      <div>Tanggal Cetak: ${escapeHtml(new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>
      <div>ID Dokumen: ${escapeHtml(doc.id.slice(0, 8))}</div>
    </div>
  </div>

  <h1 class="doc-title">${escapeHtml(doc.filename)}</h1>
  <div class="meta-grid">
    <div class="meta-item"><span class="meta-label">Pihak Terkait</span><strong>${escapeHtml(doc.company_name || summ?.pihak_pertama || '-')} &amp; ${escapeHtml(summ?.pihak_kedua || '-')}</strong></div>
    <div class="meta-item"><span class="meta-label">Status Review</span><span><span class="status-badge">${escapeHtml(stConf.label)}</span> (${escapeHtml(stConf.desc)})</span></div>
    <div class="meta-item"><span class="meta-label">Jenis Dokumen</span><strong>${escapeHtml(summ?.jenis_dokumen || 'Perjanjian Kerja Sama')}</strong></div>
    <div class="meta-item"><span class="meta-label">Tingkat Risiko</span><strong>${escapeHtml(summ?.tingkat_risiko || 'SEDANG')}</strong></div>
  </div>

  <div class="section-title">Ringkasan Eksekutif</div>
  <div class="summary-box">${escapeHtml(summ?.ringkasan_eksekutif || 'Analisis kepatuhan hukum atas dokumen telah selesai dilaksanakan.')}</div>

  <div class="section-title">Temuan Klausul &amp; Evaluasi Kepatuhan</div>
  <table>
    <thead>
      <tr>
        <th style="width: 14%;">Klausul / Pasal</th>
        <th style="width: 36%;">Isu / Analisis</th>
        <th style="width: 36%;">Rekomendasi Revisi</th>
        <th style="width: 14%;">Status</th>
      </tr>
    </thead>
    <tbody>
      ${findings.length > 0 ? findings.map((f: any) => `
        <tr>
          <td><strong>${escapeHtml(f.pasal || 'Klausul')}</strong></td>
          <td>${escapeHtml(f.analisis || f.isu || '-')}</td>
          <td>${escapeHtml(f.rekomendasi || '-')}</td>
          <td><span class="pill-tag ${verdictClass(f.status)}">${escapeHtml(f.status || 'TIDAK DIATUR')}</span></td>
        </tr>
      `).join('') : '<tr><td colspan="4" style="text-align:center; padding: 14px;">Tidak ada temuan klausul khusus.</td></tr>'}
    </tbody>
  </table>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 350);
    };
  </script>
</body>
</html>`);
      printWin.document.close();
    } catch {
      notify('error', 'Gagal memproses ekspor laporan.', 4000);
    }
  };

  const handleReanalyze = (doc: NotebookDocItem) => {
    navigate(`/contracts/${doc.id}/workspace`);
  };

  const handleOpenCompare = (doc: NotebookDocItem) => {
    const candidates = docs.filter((d) => d.id !== doc.id);
    if (candidates.length === 0) {
      notify('info', 'Perlu minimal 2 dokumen dalam notebook ini untuk melakukan perbandingan.', 4000);
      return;
    }
    setCompareSource(doc);
    setCompareTarget(candidates[0]);
    setCompareData(null);
    setCompareModalOpen(true);
  };

  const handleExecuteCompare = async () => {
    if (!compareSource || !compareTarget) return;
    setComparing(true);
    try {
      const [srcRes, tgtRes] = await Promise.all([
        api.get(`/api/compliance-history/${compareSource.id}`),
        api.get(`/api/compliance-history/${compareTarget.id}`),
      ]);
      setCompareData({
        sourceDetail: srcRes.data,
        targetDetail: tgtRes.data,
      });
    } catch {
      notify('error', 'Gagal memuat data dokumen untuk perbandingan.', 4000);
    } finally {
      setComparing(false);
    }
  };

  const [detail, setDetail] = useState<NotebookDetail | null>(null);
  /* Full-page loading ONLY until the first detail arrives; document switches
     keep the page mounted (layout unmount+remount = the jitter/lag the user
     reported when clicking between rows). */
  const [firstLoadDone, setFirstLoadDone] = useState(false);
  const [loadError, setLoadError] = useState<Msg | null>(null);
  const [reqAccessReason, setReqAccessReason] = useState('');
  const [reqAccessRole, setReqAccessRole] = useState<'editor' | 'viewer'>('editor');
  const [reqAccessSending, setReqAccessSending] = useState(false);
  const [reqAccessSent, setReqAccessSent] = useState(false);
  /* Grouped notebooks (migration 014): every uploaded document of THIS
     notebook, oldest first — plus the row selected for the right preview. */
  const [docs, setDocs] = useState<NotebookDocItem[]>([]);
  /* Migration 017 empty workspaces: there is no root document to derive the
     workspace name from, so the documents response carries notebook_name.
     Null on legacy (document-rooted) responses — the old derivation stays. */
  const [nbName, setNbName] = useState<string | null>(null);
  const [nbDesc, setNbDesc] = useState<string | null>(null);
  const [notebookIcon, setNotebookIcon] = useState<string>('folder');
  const { unreadByDoc, mutedNotebooks, mutedDocuments, toggleMute } = useDocumentNotifications();
  const isWorkspaceMuted = reportId ? mutedNotebooks.has(reportId) : false;
  const [renameWsOpen, setRenameWsOpen] = useState(false);
  const [deleteWsOpen, setDeleteWsOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedRefId, setSelectedRefId] = useState<string | null>(null);
  const [refDrawerData, setRefDrawerData] = useState<{
    upload_id: string;
    source_ref: string;
    display_title: string;
    source_type: string;
    source_url_sanitized: string;
    format: string;
    has_raw_file?: boolean;
    fetched_at: string | null;
    is_active: boolean;
    content_markdown: string;
    chunks: Array<{ id: string; index: number; heading: string; token_estimate: number; text: string }>;
  } | null>(null);
  const [refFilePreview, setRefFilePreview] = useState<{
    state: 'idle' | 'loading' | 'ready' | 'fallback';
    fileType?: 'pdf' | 'docx';
    url?: string;
    rawBuffer?: ArrayBuffer;
  }>({ state: 'idle' });
  const [refDrawerTab, setRefDrawerTab] = useState<'content' | 'chunks'>('content');
  const [refDrawerFind, setRefDrawerFind] = useState('');
  const [refEditingTitle, setRefEditingTitle] = useState(false);
  const [refTitleDraft, setRefTitleDraft] = useState('');
  const [repo, setRepo] = useState<RepoRow[]>([]);
  const [repoFailed, setRepoFailed] = useState(false);
  /* True until the first rag-sources fetch settles — gates the "no internal
     references yet" empty note so it doesn't flash during load. */
  const [repoPending, setRepoPending] = useState(true);
  const [repoQuery, setRepoQuery] = useState('');
  const [docQuery, setDocQuery] = useState('');
  const [docFilter, setDocFilter] = useState<'all' | 'needs_revision' | 'draft'>('all');
  const [docSort, setDocSort] = useState<'latest' | 'most_risks' | 'name'>('latest');
  const [previewTab, setPreviewTab] = useState<'preview' | 'analysis'>('preview');
  const [pickedCats, setPickedCats] = useState<string[] | null>(null);
  const [isRefSidebarOpen, setIsRefSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [isSidebarDragging, setIsSidebarDragging] = useState(false);
  const dragCounterRef = useRef(0);
  const [droppedRefFiles, setDroppedRefFiles] = useState<File[]>([]);
  /* RAG reference selection (B2): source_refs of CHECKED reference-base sources,
     seeded from the backend `active` flag (a ref with no exclusion row comes
     back active). Toggling persists to /api/rag-sources/exclusions. */
  const [checkedRefs, setCheckedRefs] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  // B3: the LEFT "Add reference" button opens its own internal-reference upload
  // modal (POSTs to /api/upload-internal with this workspace), distinct from the
  // MIDDLE "Analyze another document" contract flow.
  const [refUploadOpen, setRefUploadOpen] = useState(false);
  const [deletingRef, setDeletingRef] = useState<string | null>(null);
  /* FEAT phase-2b: real source preview. The backend stores the uploaded
     file (uploaded right after the report is saved); PDFs render in an
     iframe from a blob URL — anything else (or missing storage) keeps the
     summary-paper fallback. */
  const [srcPreview, setSrcPreview] = useState<{
    state: 'loading' | 'ready' | 'unavailable';
    url: string | null;
    rawBuffer?: ArrayBuffer | null;
    fileType?: 'pdf' | 'docx' | 'other';
  }>({ state: 'unavailable', url: null });

  /* Notebook documents: the URL id is the notebook's identity (the root
     document). The selected row drives the right-column preview below. */
  useEffect(() => {
    if (!reportId) return;
    if (!isTourDemoId(reportId)) {
      recordWorkspaceAccess(reportId);
    }
    let cancelled = false;
    (async () => {
      // Entering a (different) notebook: drop the previous notebook's detail
      // so the page reloads properly instead of flashing stale content.
      setFirstLoadDone(false);
      setDetail(null);
      setLoadError(null);
      setNbName(null);
      setNbDesc(null);
      setNotebookIcon('folder');
      if (isTourDemoId(reportId)) {
        await Promise.resolve();
        if (!cancelled) {
          setDocs([DEMO_NOTEBOOK_DOC_ITEM]);
          setNbName(DEMO_CONTRACT_DETAIL.notebook_name);
          setNbDesc(null);
          setNotebookIcon('handshake');
          setSelectedId(DEMO_CONTRACT_ID);
          setDetail(DEMO_CONTRACT_DETAIL);
          setFirstLoadDone(true);
        }
        return;
      }
      try {
        const res = await api.get(`/api/compliance-history/${reportId}/documents`);
        if (!cancelled) {
          const list: NotebookDocItem[] = res.data.documents ?? [];
          setDocs(list);
          setNbName(res.data.notebook_name ?? null);
          setNbDesc(res.data.notebook_description ?? null);
          setNotebookIcon(res.data.notebook_icon || 'folder');
          // Phase 4: preview drawer starts closed on workspace load so the
          // center table expands cleanly across the main area.
          setSelectedId((prev) => (prev && list.some((d) => d.id === prev) ? prev : null));
          setFirstLoadDone(true);
        }
      } catch (err) {
        if (!cancelled) {
          // Was silently swallowed (the detail fetch reported failures) —
          // but an empty workspace never reaches the detail fetch, so a 404
          // workspace id would dead-end into the empty panel. Fail honestly.
          setLoadError(apiErrorMsg(err, 'nbLoadErrorBody'));
          setFirstLoadDone(true);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [reportId]);

  /* Detail: fetch the SELECTED document's report; selection changes refetch
     WITHOUT a page-level loading swap — the previous detail stays on screen
     and the right panel dims (nb-insight--switching) until the new one
     lands, so row switching feels in-place. */
  useEffect(() => {
    if (!selectedId) {
      const timer = window.setTimeout(() => setDetail(null), 260);
      return () => window.clearTimeout(timer);
    }
    if (isTourDemoId(selectedId) || isTourDemoId(reportId)) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get(`/api/compliance-history/${selectedId}`);
        if (!cancelled) {
          setDetail(res.data);
          setLoadError(null);
        }
      } catch (err) {
        if (!cancelled) setLoadError(apiErrorMsg(err, 'nbLoadErrorBody'));
      } finally {
        if (!cancelled) setFirstLoadDone(true);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedId, reportId]);

  useEffect(() => {
    if (selectedId) setSelectedRefId(null);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedRefId || !reportId) {
      setRefDrawerData(null);
      setRefFilePreview({ state: 'idle' });
      return;
    }
    let cancelled = false;
    let objectUrl: string | null = null;
    setRefFilePreview({ state: 'idle' });
    api.get(`/api/workspaces/${encodeURIComponent(reportId)}/references/${encodeURIComponent(selectedRefId)}/preview`)
      .then(async (res) => {
        if (cancelled) return;
        const data = res.data;
        setRefDrawerData(data);
        setRefTitleDraft(data.display_title || '');
        setRefEditingTitle(false);
        setRefDrawerTab('content');
        setRefDrawerFind('');

        const fmt = String(data.format || '').toLowerCase();
        if (data.has_raw_file && (fmt === 'pdf' || fmt === 'docx')) {
          setRefFilePreview({ state: 'loading' });
          try {
            const fileRes = await api.get<{ data: string; format: string }>(
              `/api/workspaces/${encodeURIComponent(reportId)}/references/${encodeURIComponent(selectedRefId)}/file`,
            );
            if (cancelled) return;
            const binary = atob(fileRes.data.data);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
            const resolvedFmt = (fileRes.data.format || fmt).toLowerCase();
            if (resolvedFmt === 'docx') {
              setRefFilePreview({ state: 'ready', fileType: 'docx', rawBuffer: bytes.buffer });
            } else {
              const blob = new Blob([bytes], { type: 'application/pdf' });
              objectUrl = URL.createObjectURL(blob);
              setRefFilePreview({ state: 'ready', fileType: 'pdf', url: objectUrl });
            }
          } catch {
            if (!cancelled) setRefFilePreview({ state: 'fallback' });
          }
        } else {
          setRefFilePreview({ state: 'fallback' });
        }
      })
      .catch(() => {
        if (!cancelled) setRefDrawerData(null);
      });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [reportId, selectedRefId]);

  const handleSaveRefTitle = async () => {
    if (!selectedRefId || !reportId || !refTitleDraft.trim()) {
      setRefEditingTitle(false);
      return;
    }
    try {
      const res = await api.patch<{ title: string }>(
        `/api/workspaces/${encodeURIComponent(reportId)}/references/${encodeURIComponent(selectedRefId)}/title`,
        { title: refTitleDraft.trim() },
      );
      setRefDrawerData((prev) => (prev ? { ...prev, display_title: res.data.title } : prev));
      setRepo((prev) => prev.map((r) => (r.source_ref === `internal:${selectedRefId}` ? { ...r, judul: res.data.title } : r)));
    } finally {
      setRefEditingTitle(false);
    }
  };

  useEffect(() => {
    if (!selectedId && !selectedRefId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !uploadOpen && !refUploadOpen && !renameTarget && !deleteTarget && !renameWsOpen && !deleteWsOpen && !compareModalOpen) {
        setSelectedId(null);
        setSelectedRefId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, selectedRefId, uploadOpen, refUploadOpen, renameTarget, deleteTarget, renameWsOpen, deleteWsOpen, compareModalOpen]);

  /* Reference base: the shared document repository (klasifikasi-filtered
     server-side by role; failures leave a small honest note). */
  // B3: the list is workspace-scoped — pass this notebook's reportId so the
  // LEFT list shows this workspace's internal refs (plus global public regs and
  // any legacy-unscoped refs). A ref uploaded via the LEFT button refetches here.
  const refetchRefList = useCallback(async () => {
    try {
      const res = await api.get('/api/rag-sources/list', { params: { report_id: reportId } });
      const rows: RepoRow[] = res.data.documents ?? res.data ?? [];
      setRepo(rows);
      // Backend is the source of truth: seed from `active`.
      setCheckedRefs(new Set(rows.filter((r) => r.active).map((r) => r.source_ref)));
      setRepoFailed(false);
    } catch {
      setRepoFailed(true);
    } finally {
      setRepoPending(false);
    }
  }, [reportId]);

  // Awaited IIFE (react-hooks/set-state-in-effect): every setState in
  // refetchRefList lands after its await, so the effect body triggers no
  // synchronous render — same shape as AdminDashboard's fetch effects.
  useEffect(() => {
    (async () => {
      if (isTourDemoId(reportId)) {
        await Promise.resolve();
        setRepoPending(false);
        return;
      }
      await refetchRefList();
    })();
  }, [refetchRefList, reportId]);

  // Poll Reference Base every 2.5s while any URL import is fetching or extracting
  useEffect(() => {
    if (isTourDemoId(reportId)) return;
    const hasInFlight = repo.some((r) => r.ref_status === 'fetching' || r.ref_status === 'extracting');
    if (!hasInFlight) return;
    const timer = window.setTimeout(() => {
      void refetchRefList();
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [repo, refetchRefList, reportId]);

  /* Refresh when an analysis job finishes while this page is open. Uploads
     started here passed this notebook's id, so the new document ARRIVES in
     this list — select its row so the user sees exactly where it landed.
     (Grouped notebooks; the earlier navigate-to-new-report flow predated
     grouping.) */
  useEffect(
    () =>
      subscribe((job) => {
        if ((job.status !== 'done' && job.status !== 'processing' && job.status !== 'error') || !job.reportId) return;
        const newDocId = job.reportId; // capture: TS narrowing doesn't cross the .then boundary
        api.get(`/api/compliance-history/${reportId}/documents`)
          .then((res) => {
            const list: NotebookDocItem[] = res.data.documents ?? [];
            setDocs(list);
            if (job.status !== 'error' && list.some((d) => d.id === newDocId)) setSelectedId(newDocId);
          })
          .catch(() => { /* keep the current list */ });
      }),
    [subscribe, reportId, refetchRefList]
  );

  const summary = detail?.results?.summary ?? null;
  /* In-flight switch: the shown detail belongs to the PREVIOUS selection —
     dim the right panel instead of remounting the page. */
  const switching = !!detail && !!selectedId && detail.id !== selectedId;
  /* phase-2c: the per-pasal results are rendered by the document workspace
     page (embedded ComplianceResultsViewer) — the notebook only previews. */

  /* Fetch and decode the stored source file (base64 JSON, like the
     repository's /api/pdf flow) for PDF and DOCX. */
  useEffect(() => {
    if (!selectedId && detail) return;
    const ext = extOf(detail?.filename || '');
    const isSupported =
      !!detail &&
      !isTourDemoId(selectedId) &&
      !isTourDemoId(reportId) &&
      (ext === 'pdf' || ext === 'docx' || ext === 'doc');
    let cancelled = false;
    (async () => {
      if (!isSupported) {
        // Non-supported (or a torn-away detail): clear any previous document's
        // preview — stale state would keep rendering the OLD file.
        if (!cancelled) setSrcPreview({ state: 'unavailable', url: null });
        return;
      }
      setSrcPreview({ state: 'loading', url: null, fileType: ext === 'pdf' ? 'pdf' : 'docx' });
      try {
        const res = await api.get(`/api/compliance-history/${selectedId}/file`);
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
  }, [detail, selectedId, reportId]);

  /* Revoke the last blob URL on change/unmount (the cleanup always sees the
     previous value, never the new one). */
  useEffect(() => () => {
    if (srcPreview.url) URL.revokeObjectURL(srcPreview.url);
  }, [srcPreview.url]);

  /* Workspace name: migration 017 empty workspaces get theirs from the
      documents response; legacy groups derive it from the first document
      (the row the notebook was named after), not the transiently selected
      one. */
  const notebookName = nbName
    ?? (docs[0]
      ? (docs[0].company_name ?? titleOf(docs[0].filename))
      : (detail?.company_name ?? titleOf(detail?.filename ?? '')));
  const fromExt = detail ? extOf(detail.filename) : '';
  const categories = useMemo(
    () => Array.from(new Set(repo.map((r) => r.jenis ?? '—').filter(Boolean))),
    [repo]
  );
  const catCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of repo) {
      const key = row.jenis ?? '—';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [repo]);

  /* Reference base, 2026-10-26 user request: only the user's UPLOADED
     internal references are listed; the public law repository stays the
     default included base for matching (backend RAG uses it unless
     explicitly excluded) but is not shown in the sidebar. */
  const internalRepo = useMemo(
    () => repo.filter((row) => row.source_ref.startsWith('internal:')),
    [repo]
  );
  const visibleRepo = useMemo(() => {
    const normalized = repoQuery.trim().toLowerCase();
    return internalRepo
      .filter((row) => !pickedCats || pickedCats.includes(row.jenis ?? '—'))
      .filter((row) => !normalized ||
        `${row.judul} ${row.nomor ?? ''} ${row.jenis ?? ''}`.toLowerCase().includes(normalized));
  }, [internalRepo, pickedCats, repoQuery]);

  const handleDeleteRef = async (row: RepoRow) => {
    const uploadId = row.source_ref.replace(/^internal:/, '');
    if (!uploadId || deletingRef) return;
    setDeletingRef(row.source_ref);
    try {
      await api.delete(`/api/upload-internal/${encodeURIComponent(uploadId)}`);
      setRepo((prev) => prev.filter((item) => item.source_ref !== row.source_ref));
      setCheckedRefs((prev) => {
        if (!prev.has(row.source_ref)) return prev;
        const next = new Set(prev);
        next.delete(row.source_ref);
        return next;
      });
    } catch (e) {
      notify('error', apiErrorMsg(e, 'errSystem'));
    } finally {
      setDeletingRef(null);
    }
  };

  /* Middle-column list filter & sort across every uploaded document of the
     notebook. */
  const workspaceStats = useMemo(() => {
    let revisionCount = 0;
    let draftCount = 0;
    let risksFlagged = 0;
    for (const d of docs) {
      const st = d.review_status || 'draft';
      if (st === 'needs_revision') revisionCount += 1;
      if (st === 'draft') draftCount += 1;
      risksFlagged += (d.fatal_count ?? 0) + (d.risk_count ?? 0);
    }
    const activeRefs = internalRepo.filter((r) => checkedRefs.has(r.source_ref)).length;
    return {
      totalDocs: docs.length,
      revisionCount,
      draftCount,
      risksFlagged,
      activeRefs,
      totalRefs: internalRepo.length,
      totalIndexedSources: repo.length,
    };
  }, [docs, internalRepo, repo.length, checkedRefs]);

  const visibleDocs = useMemo(() => {
    const normalized = docQuery.trim().toLowerCase();
    let list = docs.filter((d) => {
      if (normalized && !`${d.company_name ?? ''} ${d.filename}`.toLowerCase().includes(normalized)) {
        return false;
      }
      if (docFilter === 'needs_revision') return (d.review_status || 'draft') === 'needs_revision';
      if (docFilter === 'draft') return (d.review_status || 'draft') === 'draft';
      return true;
    });
    if (docSort === 'most_risks') {
      list = [...list].sort((a, b) => {
        const ra = (a.fatal_count ?? 0) + (a.risk_count ?? 0);
        const rb = (b.fatal_count ?? 0) + (b.risk_count ?? 0);
        if (rb !== ra) return rb - ra;
        return (b.fatal_count ?? 0) - (a.fatal_count ?? 0);
      });
    } else if (docSort === 'name') {
      list = [...list].sort((a, b) => (a.filename || '').localeCompare(b.filename || ''));
    } else {
      list = [...list].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
    }
    return list;
  }, [docs, docQuery, docFilter, docSort]);

  /* Failure-mode guard: never leave the right preview drawer showing a doc
     that was deleted or filtered out of the visible table. */
  useEffect(() => {
    if (selectedId && firstLoadDone && !visibleDocs.some((d) => d.id === selectedId)) {
      setSelectedId(null);
    }
  }, [selectedId, firstLoadDone, visibleDocs]);

  const { indicator: filterIndicator, registerRef: registerFilterRef } = useSlidingIndicator(
    docFilter,
    [workspaceStats.totalDocs, workspaceStats.revisionCount, workspaceStats.draftCount]
  );
  const isSyncingRefs = repoPending || deletingRef !== null;

  /* Clean workspace (migration 017): holds no documents yet. */
  const workspaceEmpty = !loadError && docs.length === 0;
  usePageTour('pengguna-notebook', firstLoadDone && !loadError && !workspaceEmpty);
  const { activeTourId } = useTour();

  useEffect(() => {
    if (activeTourId === 'pengguna-notebook' && !selectedId && docs.length > 0) {
      setSelectedId(docs[0].id);
    }
  }, [activeTourId, selectedId, docs]);

  /* Select-all header: checked when every visible reference is selected,
     indeterminate when only some are (no JSX prop for it). Operates over the
     search-filtered visibleRepo, consistent with pre-B2 behavior. */
  const allSelected = visibleRepo.length > 0 && visibleRepo.every((r) => checkedRefs.has(r.source_ref));
  const someSelected = visibleRepo.some((r) => checkedRefs.has(r.source_ref));
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = someSelected && !allSelected;
  }, [someSelected, allSelected]);

  /* Per-row toggle: flip local state optimistically, persist the exclusion
     (checked = NOT excluded), revert on failure. */
  const toggleRef = (ref: string) => {
    const wasChecked = checkedRefs.has(ref);
    setCheckedRefs((prev) => {
      const next = new Set(prev);
      if (wasChecked) next.delete(ref); else next.add(ref);
      return next;
    });
    api.post('/api/rag-sources/exclusions', { source_ref: ref, excluded: wasChecked })
      .catch(() => setCheckedRefs((prev) => {
        const next = new Set(prev);
        if (wasChecked) next.add(ref); else next.delete(ref);
        return next;
      }));
  };

  /* Bulk select-all / deselect-all over the current visibleRepo. */
  const toggleAll = () => {
    const refs = visibleRepo.map((r) => r.source_ref);
    const turningOff = allSelected; // currently all checked -> deselect them
    setCheckedRefs((prev) => {
      const next = new Set(prev);
      for (const r of refs) { if (turningOff) next.delete(r); else next.add(r); }
      return next;
    });
    const payload = turningOff ? { set_excluded: refs } : { set_included: refs };
    api.post('/api/rag-sources/exclusions', payload)
      .catch(() => setCheckedRefs((prev) => {
        const next = new Set(prev);
        for (const r of refs) { if (turningOff) next.add(r); else next.delete(r); }
        return next;
      }));
  };

  const handleRenameWorkspace = async (newName: string, newIcon?: string) => {
    try {
      await api.put(`/api/compliance-history/notebooks/${reportId}`, { name: newName, icon: newIcon });
      setNbName(newName);
      if (newIcon) {
        setNotebookIcon(newIcon);
      }
      notify('success', { key: 'homeRenameToast', params: { name: newName } }, 6000);
    } catch (err) {
      throw new LocalizedError(apiErrorMsg(err, 'homeRenameErr'));
    }
  };

  const handleDeleteWorkspace = async () => {
    try {
      await api.delete(`/api/compliance-history/notebooks/${reportId}`);
      notify('success', { key: 'homeDelToast', params: { name: notebookName } }, 6000);
      navigate('/home');
    } catch (err) {
      throw new LocalizedError(apiErrorMsg(err, 'homeDelErr'));
    }
  };

  if (!reportId) return null;

  return (
    <PenggunaShell
      crumbs={[
        // Path trail reflects LOCATION only (user request 2026-10-25): the
        // document node appears when a workspace is double-click-opened —
        // NOT on single-click preview switches, which are transient.
        { label: t.navHome, to: '/home' },
        ...(notebookName
          ? [
            {
              label: notebookName,
              to: `/contracts/${reportId}`,
              icon: notebookIcon,
              actions: (
                <>
                  <button
                    type="button"
                    className="group ph-crumb-btn"
                    onClick={() => {
                      if (isTourDemoId(reportId)) {
                        notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                        return;
                      }
                      if (reportId) void toggleMute('notebook', reportId, !isWorkspaceMuted);
                    }}
                    title={isWorkspaceMuted ? t.notifUnmuteWs : t.notifMuteWs}
                    aria-label={isWorkspaceMuted ? t.notifUnmuteWs : t.notifMuteWs}
                  >
                    {isWorkspaceMuted ? (
                      <BellOff size={12} aria-hidden="true" />
                    ) : (
                      <Bell size={12} className="icon-bell-ring" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="group ph-crumb-btn"
                    onClick={() => {
                      if (isTourDemoId(reportId)) {
                        notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                        return;
                      }
                      setRenameWsOpen(true);
                    }}
                    title={t.nbRenameWs}
                    aria-label={t.nbRenameWs}
                  >
                    <Pencil size={12} className="icon-pencil-flick" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="group ph-crumb-btn ph-crumb-btn--danger"
                    onClick={() => {
                      if (isTourDemoId(reportId)) {
                        notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                        return;
                      }
                      setDeleteWsOpen(true);
                    }}
                    title={t.nbDeleteWs}
                    aria-label={t.nbDeleteWs}
                  >
                    <Trash2 size={12} className="icon-trash-wiggle" aria-hidden="true" />
                  </button>
                </>
              ),
            },
          ]
          : []),
      ]}
    >
      <main className="nb-main">
        {!firstLoadDone ? (
          <div className="nb-loading"><LoadingOrb className="loading-orb--padded" label={t.homeLoading} /></div>
        ) : workspaceEmpty ? (
          /* Clean workspace (migration 017): it was created empty and holds
              no document yet — a create-first panel instead of the three
              columns (which all hang off a selected document). The upload
              modal already passes this workspace's id, so the first
              analysis becomes the workspace's document list seed. */
          <div className="nb-panel">
            <span className="nb-panel-icon-badge">
              <WorkspaceIcon name={notebookIcon} size={38} />
            </span>
            <h3>{notebookName || t.nbEmptyWsTitle}</h3>
            {nbDesc ? <p className="nb-panel-desc">{nbDesc}</p> : null}
            <p className="nb-panel-sub">{t.nbEmptyWsBody}</p>
            <div className="nb-panel-actions">
              <button className="nb-btn nb-btn--primary" type="button" onClick={() => setUploadOpen(true)}>
                <Plus size={15} aria-hidden="true" /> {t.nbEmptyWsCta}
              </button>
            </div>
          </div>
        ) : loadError ? (
          <div className="nb-panel">
            <AlertTriangle size={36} aria-hidden="true" />
            <h3>{t.nbLoadErrorTitle}</h3>
            <p>{msg(t, loadError)}</p>
            {reportId && (
              <div style={{ width: '100%', maxWidth: 420, marginTop: 12, textAlign: 'left' }}>
                {reqAccessSent ? (
                  <p style={{ color: 'var(--success-text)', fontWeight: 600, textAlign: 'center' }}>
                    {t.notifReqAccessSent}
                  </p>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (reqAccessReason.trim().length < 5 || reqAccessSending) return;
                      setReqAccessSending(true);
                      try {
                        await api.post('/api/notifications/access-requests', {
                          target_type: 'workspace',
                          target_id: reportId,
                          reason: reqAccessReason.trim(),
                          requested_role: reqAccessRole,
                        });
                        setReqAccessSent(true);
                        notify('success', t.notifReqAccessSent);
                      } catch (err) {
                        notify('error', apiErrorMsg(err, 'errSystem'));
                      } finally {
                        setReqAccessSending(false);
                      }
                    }}
                    style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
                  >
                    <textarea
                      rows={3}
                      value={reqAccessReason}
                      onChange={(e) => setReqAccessReason(e.target.value)}
                      placeholder={t.notifReqAccessPlaceholder}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--border-color)',
                        background: 'var(--bg-element)',
                        color: 'var(--text-primary)',
                        font: 'inherit',
                        fontSize: '0.85rem',
                      }}
                    />
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <select
                        value={reqAccessRole}
                        onChange={(e) => setReqAccessRole(e.target.value as 'editor' | 'viewer')}
                        aria-label={t.notifGrantRole}
                        style={{
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-element)',
                          color: 'var(--text-primary)',
                          font: 'inherit',
                          fontSize: '0.82rem',
                        }}
                      >
                        <option value="editor">{t.notifRoleEditor}</option>
                        <option value="viewer">{t.notifRoleViewer}</option>
                      </select>
                      <button
                        className="nb-btn nb-btn--primary"
                        type="submit"
                        disabled={reqAccessSending || reqAccessReason.trim().length < 5}
                      >
                        {t.notifReqAccessSubmit}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
            <Link className="nb-btn" to="/home" style={{ marginTop: 10 }}>
              <RefreshCw size={15} aria-hidden="true" /> {t.nbBackHome}
            </Link>
          </div>
        ) : (
          <div
            className={`nb-layout${selectedId ? '' : ' nb-layout--preview-closed'}${isRefSidebarOpen ? '' : ' nb-layout--ref-collapsed'}`}
          >
            {/* ── left: real document repository as the reference base ── */}
            <aside
              className={`nb-sidebar${isRefSidebarOpen ? '' : ' nb-sidebar--collapsed'}${isSidebarDragging ? ' is-dragging' : ''}`}
              data-tour="nb-references"
              onDragEnter={(e) => {
                if (!isRefSidebarOpen) return;
                e.preventDefault();
                e.stopPropagation();
                dragCounterRef.current += 1;
                if (e.dataTransfer?.types?.includes('Files')) {
                  setIsSidebarDragging(true);
                }
              }}
              onDragOver={(e) => {
                if (!isRefSidebarOpen) return;
                e.preventDefault();
                e.stopPropagation();
              }}
              onDragLeave={(e) => {
                if (!isRefSidebarOpen) return;
                e.preventDefault();
                e.stopPropagation();
                dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
                if (dragCounterRef.current === 0) {
                  setIsSidebarDragging(false);
                }
              }}
              onDrop={(e) => {
                if (!isRefSidebarOpen) return;
                e.preventDefault();
                e.stopPropagation();
                dragCounterRef.current = 0;
                setIsSidebarDragging(false);
                if (isTourDemoId(reportId)) {
                  notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                  return;
                }
                const files = Array.from(e.dataTransfer?.files ?? []);
                if (files.length > 0) {
                  setDroppedRefFiles(files);
                  setRefUploadOpen(true);
                }
              }}
            >
              {!isRefSidebarOpen ? (
                <div className="nb-sidebar-rail">
                  <button
                    type="button"
                    className="group nb-sidebar-icon-btn"
                    onClick={() => setIsRefSidebarOpen(true)}
                    title={t.nbRefTitle}
                    aria-label={t.nbRefTitle}
                  >
                    <PanelLeftOpen size={16} className="icon-arrow-right" aria-hidden="true" />
                  </button>
                  <span className="nb-total nb-total--rail" title={t.nbRefTitle}>
                    {formatNumber(internalRepo.length)}
                  </span>
                </div>
              ) : (
                <div className="nb-sidebar-expanded-inner">
                  {isSidebarDragging && (
                    <div className="nb-sidebar-drop-overlay" aria-hidden="true">
                      <Upload size={22} />
                      <strong>Drop PDF / DOCX policy here</strong>
                      <span>Release to add to Reference base</span>
                    </div>
                  )}
                  <div className="nb-sidebar-heading">
                    <div className="nb-sidebar-title-group">
                      <h1 title={t.nbRefTitle}>References</h1>
                      <span className="nb-info-tip" title={t.nbRefSub} aria-label={t.nbRefSub}>
                        <Info size={14} aria-hidden="true" />
                      </span>
                    </div>
                    <div className="nb-sidebar-head-actions">
                      <button
                        className="group nb-btn nb-btn--secondary nb-add-ref-compact"
                        type="button"
                        onClick={() => {
                          if (isTourDemoId(reportId)) {
                            notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                            return;
                          }
                          setDroppedRefFiles([]);
                          setRefUploadOpen(true);
                        }}
                        title={t.nbAddReference}
                      >
                        <Plus size={14} className="icon-plus-spin" aria-hidden="true" />
                        <span>Add</span>
                      </button>
                      <button
                        type="button"
                        className="group nb-sidebar-icon-btn"
                        onClick={() => setIsRefSidebarOpen(false)}
                        title="Collapse sidebar"
                        aria-label="Collapse sidebar"
                      >
                        <PanelLeftClose size={16} className="icon-arrow-left" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <label className="nb-search">
                    <Search size={15} aria-hidden="true" />
                    <input value={repoQuery} onChange={(e) => setRepoQuery(e.target.value)} placeholder={t.nbSearchRepo} aria-label={t.nbSearchRepo} />
                    {repoQuery && (
                      <button type="button" className="nb-clear" onClick={() => setRepoQuery('')} aria-label={t.cmSearchClear}>
                        <X size={13} aria-hidden="true" />
                      </button>
                    )}
                  </label>
                  {repoFailed ? (
                    <p className="nb-repo-fail">{t.nbRepoFail}</p>
                  ) : (
                    <>
                      {SHOW_REPO_CATEGORIES && (
                        <div className="nb-cats">
                          <div className="nb-cats-head"><span>{t.nbCatsHeading}</span><Tag size={14} aria-hidden="true" /></div>
                          {categories.map((cat) => (
                            <label className="nb-cat" key={cat}>
                              <input
                                type="checkbox"
                                checked={!pickedCats || pickedCats.includes(cat)}
                                onChange={() => setPickedCats((prev) =>
                                  prev === null
                                    ? categories.filter((c) => c !== cat)
                                    : prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat])}
                              />
                              <span className="nb-cat-box"><Check size={12} aria-hidden="true" /></span>
                              <span className="nb-cat-name">{cat}</span>
                              <small>{t ? formatNumber(Number((catCounts.get(cat) ?? 0).toString())) : ''}</small>
                            </label>
                          ))}
                        </div>
                      )}
                      {visibleRepo.length > 0 && (
                        <label className="nb-ref-selectall">
                          <input
                            ref={selectAllRef}
                            type="checkbox"
                            className="nb-select"
                            checked={allSelected}
                            onChange={toggleAll}
                            aria-label={t.nbSelectAll}
                          />
                          <span>
                            {visibleRepo.filter((r) => checkedRefs.has(r.source_ref)).length}/{visibleRepo.length} active for cross-check
                          </span>
                        </label>
                      )}
                      <div className="nb-repo-list">
                        {!repoPending && internalRepo.length === 0 && (
                          <div className="nb-repo-empty-box">
                            <button
                              type="button"
                              className="nb-ref-dropzone"
                              onClick={() => {
                                if (isTourDemoId(reportId)) {
                                  notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                  return;
                                }
                                setDroppedRefFiles([]);
                                setRefUploadOpen(true);
                              }}
                            >
                              <Upload size={16} aria-hidden="true" />
                              <div>
                                <strong>Drop PDF/DOCX policy here</strong>
                                <span>or click to upload internal reference</span>
                              </div>
                            </button>
                            <div className="nb-note"><Sparkles size={14} aria-hidden="true" /><span>{t.nbRefNote}</span></div>
                          </div>
                        )}
                        {visibleRepo.map((row) => {
                          const isFetchingRef = row.ref_status === 'fetching' || row.ref_status === 'extracting';
                          const isFailedRef = row.ref_status === 'failed';
                          const isActiveRef = !isFetchingRef && !isFailedRef && checkedRefs.has(row.source_ref);
                          const badgeText = row.source_type === 'url'
                            ? 'Internal · URL'
                            : row.portal_label
                              ? `${row.portal_label} · ${row.legal_status_snapshot ?? row.status ?? ''}`
                              : row.status;
                          const fetchedTip = row.fetched_at ? `Fetched ${new Date(row.fetched_at).toLocaleDateString()}` : undefined;
                          const internalUid = row.source_ref.startsWith('internal:') ? row.source_ref.replace(/^internal:/, '') : null;
                          const canPreviewRef = !!internalUid && !isFetchingRef && !isFailedRef;
                          const isRefSelected = !!internalUid && selectedRefId === internalUid;
                          return (
                            <div
                              className={`nb-repo-item${isRefSelected ? ' is-selected' : ''}`}
                              key={row.source_ref}
                              onClick={() => {
                                if (!canPreviewRef || !internalUid) return;
                                setSelectedId(null);
                                setSelectedRefId(internalUid);
                              }}
                              style={{
                                cursor: canPreviewRef ? 'pointer' : undefined,
                                borderLeft: isRefSelected ? '3px solid var(--accent-color)' : undefined,
                                opacity: isFailedRef ? 0.78 : undefined,
                              }}
                            >
                              <input
                                type="checkbox"
                                className="nb-select nb-repo-check"
                                checked={isActiveRef}
                                disabled={isFetchingRef || isFailedRef}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() => toggleRef(row.source_ref)}
                                aria-label={t.nbSelectDoc}
                              />
                              <span className="nb-repo-item-body">
                                <span className="nb-repo-item-top">
                                  <strong title={row.judul}>{row.judul}</strong>
                                  <span title={fetchedTip}>{badgeText}</span>
                                </span>
                                <small>
                                  {row.jenis} · {row.nomor}
                                  {row.source_url && (
                                    <>
                                      {' · '}
                                      <a
                                        href={row.source_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={fetchedTip || row.source_url}
                                        onClick={(e) => e.stopPropagation()}
                                        style={{ color: 'var(--accent-color)', textDecoration: 'underline' }}
                                      >
                                        Source
                                      </a>
                                    </>
                                  )}
                                </small>
                                {isFetchingRef ? (
                                  <span className="nb-repo-usage" style={{ color: 'var(--accent-color)' }}>
                                    Importing from URL…
                                  </span>
                                ) : isFailedRef ? (
                                  <span className="nb-repo-usage" style={{ color: '#e11d48' }}>
                                    {row.error_message || 'Import failed'}
                                  </span>
                                ) : (
                                  <span className={`nb-repo-usage${isActiveRef ? ' is-active' : ''}`}>
                                    {isActiveRef ? 'Active in AI cross-check' : 'Excluded from cross-check'}
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                className="nb-repo-delete"
                                disabled={deletingRef === row.source_ref}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (isRefSelected) setSelectedRefId(null);
                                  void handleDeleteRef(row);
                                }}
                                aria-label={`${t.cuClearFile} ${row.judul}`}
                                title={t.cuClearFile}
                              >
                                <Trash2 size={13} aria-hidden="true" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                  <div className="nb-foot"><span>{t.nbFootLive}</span><span className="nb-foot-right"><span className={`nb-dot${isSyncingRefs ? ' is-syncing' : ''}`} aria-hidden="true" />{t.nbFootSync}</span></div>
                </div>
              )}
            </aside>

            {/* ── middle: every document uploaded into THIS notebook ── */}
            <section className="nb-docs" data-tour="nb-docs">
              <div className="nb-docs-inner">
                <div className="nb-docs-header-row">
                  <div className="nb-docs-header-left">
                    <div className="nb-docs-title-line">
                      <PenggunaBackButton />
                      <h2>
                        <WorkspaceIcon name={notebookIcon} size={18} className="nb-docs-heading-icon" />
                        {t.nbDocTitle}
                      </h2>
                    </div>
                    <p className="nb-docs-subtitle">
                      {summary
                        ? `${summary.jenis_dokumen} · ${summary.pihak_pertama} · ${summary.pihak_kedua}`
                        : nbDesc || (docs[0]?.company_name ? `${notebookName} · ${docs[0].company_name}` : notebookName)}
                    </p>
                  </div>
                  <button
                    className="group btn-press-cue nb-add-btn"
                    type="button"
                    onClick={() => {
                      if (isTourDemoId(reportId)) {
                        notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                        return;
                      }
                      setUploadOpen(true);
                    }}
                  >
                    <Sparkles size={15} className="nb-add-btn-icon icon-sparkle-twinkle" aria-hidden="true" />
                    <span>{t.nbAnalyzeAnother}</span>
                  </button>
                </div>
                <div className="nb-ws-pulse" aria-label="Workspace Pulse">
                  <div className="nb-pulse-card">
                    <span className="nb-pulse-icon nb-pulse-icon--blue">
                      <FileText size={14} aria-hidden="true" />
                    </span>
                    <div className="nb-pulse-copy">
                      <span className="nb-pulse-val">{formatNumber(workspaceStats.totalDocs)}</span>
                      <span className="nb-pulse-lbl">Documents</span>
                    </div>
                  </div>
                  <div className="nb-pulse-card nb-pulse-card--amber">
                    <span className="nb-pulse-icon nb-pulse-icon--amber">
                      <AlertCircle size={14} aria-hidden="true" />
                    </span>
                    <div className="nb-pulse-copy">
                      <span className="nb-pulse-val">{formatNumber(workspaceStats.revisionCount)}</span>
                      <span className="nb-pulse-lbl">Perlu Revisi</span>
                    </div>
                  </div>
                  <div className="nb-pulse-card nb-pulse-card--rose">
                    <span className="nb-pulse-icon nb-pulse-icon--rose">
                      <ShieldAlert size={14} aria-hidden="true" />
                    </span>
                    <div className="nb-pulse-copy">
                      <span className="nb-pulse-val">{formatNumber(workspaceStats.risksFlagged)}</span>
                      <span className="nb-pulse-lbl">Risks Flagged</span>
                    </div>
                  </div>
                  <div
                    className="nb-pulse-card nb-pulse-card--emerald"
                    title={`${formatNumber(workspaceStats.totalIndexedSources)} total indexed sources`}
                  >
                    <span className="nb-pulse-icon nb-pulse-icon--emerald">
                      <BookOpenCheck size={14} aria-hidden="true" />
                    </span>
                    <div className="nb-pulse-copy">
                      <span className="nb-pulse-val">
                        {formatNumber(workspaceStats.activeRefs)}
                        <small>/{formatNumber(workspaceStats.totalRefs)}</small>
                      </span>
                      <span className="nb-pulse-lbl">Active References</span>
                    </div>
                  </div>
                </div>
                <div className="nb-table-card">
                  <div className="nb-docs-toolbar">
                    <div className="nb-filter-group" role="group" aria-label="Filter documents">
                      {filterIndicator.ready && (
                        <span
                          aria-hidden="true"
                          className="nb-filter-pill-bg"
                          style={{
                            transform: `translateX(${filterIndicator.left}px)`,
                            width: `${filterIndicator.width}px`,
                          }}
                        />
                      )}
                      <button
                        ref={registerFilterRef('all')}
                        type="button"
                        className={`nb-filter-chip${docFilter === 'all' ? ' is-active' : ''}`}
                        onClick={() => setDocFilter('all')}
                      >
                        All <span className="nb-filter-count">{formatNumber(workspaceStats.totalDocs)}</span>
                      </button>
                      <button
                        ref={registerFilterRef('needs_revision')}
                        type="button"
                        className={`nb-filter-chip${docFilter === 'needs_revision' ? ' is-active' : ''}`}
                        onClick={() => setDocFilter('needs_revision')}
                      >
                        Perlu Revisi <span className="nb-filter-count">{formatNumber(workspaceStats.revisionCount)}</span>
                      </button>
                      <button
                        ref={registerFilterRef('draft')}
                        type="button"
                        className={`nb-filter-chip${docFilter === 'draft' ? ' is-active' : ''}`}
                        onClick={() => setDocFilter('draft')}
                      >
                        Draf <span className="nb-filter-count">{formatNumber(workspaceStats.draftCount)}</span>
                      </button>
                    </div>
                    <div className="nb-toolbar-right">
                      <label className="nb-search nb-search--small">
                        <Search size={13} aria-hidden="true" />
                        <input value={docQuery} onChange={(e) => setDocQuery(e.target.value)} placeholder={t.nbSearchDocs} aria-label={t.nbSearchDocs} />
                        {docQuery && (
                          <button type="button" className="nb-clear" onClick={() => setDocQuery('')} aria-label={t.cmSearchClear}>
                            <X size={12} aria-hidden="true" />
                          </button>
                        )}
                      </label>
                      <select
                        className="nb-sort-select"
                        value={docSort}
                        onChange={(e) => setDocSort(e.target.value as 'latest' | 'most_risks' | 'name')}
                        aria-label="Sort documents"
                      >
                        <option value="latest">Latest analyzed</option>
                        <option value="most_risks">Most risks</option>
                        <option value="name">Name</option>
                      </select>
                    </div>
                  </div>
                  {visibleDocs.length > 0 ? (
                    <div className="nb-list" role="table" aria-label={t.nbDocTitle}>
                      <div className="nb-list-head" role="row">
                        <span role="columnheader">{t.nbColDocument}</span>
                        <span role="columnheader">{t.nbColReview}</span>
                        <span role="columnheader">RISKS</span>
                        <span role="columnheader">{t.nbColAnalyzed}</span>
                        <span role="columnheader">{t.nbColType}</span>
                        <span role="columnheader" className="nb-col-actions">{t.nbColActions}</span>
                      </div>
                      {visibleDocs.map((doc) => {
                        const ext = extOf(doc.filename);
                        const selected = doc.id === selectedId;
                        const notif = unreadByDoc[doc.id] ?? doc.notification_state ?? null;
                        const docMuted = isWorkspaceMuted || mutedDocuments.has(doc.id) || !!doc.is_muted;
                        const editorName = notif?.latest_editor_name || notif?.latest_editor?.name || '';
                        const otherCount = notif?.other_editors_count ?? Math.max(0, (notif?.unread_editor_count ?? 1) - 1);
                        const agoSec = notif?.last_edited_at ? (Date.now() - Date.parse(notif.last_edited_at)) / 1000 : 0;
                        let notifLabel = '';
                        if (notif?.has_unread_edits && !docMuted) {
                          if (notif.event_type === 'comment_reply') {
                            notifLabel = fill(t.notifCommentReply, { name: editorName });
                          } else if (notif.event_type === 'comment_resolved') {
                            notifLabel = fill(t.notifCommentResolved, { name: editorName });
                          } else if (notif.event_type === 'comment_added') {
                            notifLabel = fill(t.notifCommentAdded, { name: editorName });
                          } else if (otherCount > 0) {
                            notifLabel = fill(t.notifDocEditedOthers, { name: editorName, n: otherCount });
                          } else {
                            notifLabel = fill(t.notifDocEdited, { name: editorName });
                          }
                        }
                        return (
                          <div
                            key={doc.id}
                            role="row"
                            tabIndex={0}
                            className={selected ? 'nb-row selected' : 'nb-row'}
                            aria-selected={selected}
                            onClick={(e) => {
                              // Phones never fire dblclick on a tap, so the
                              // desktop pattern (click = preview, double-click =
                              // open) dead-ends there. Touch input opens the
                              // workspace on the first tap; mouse/pen keep the
                              // two-step flow (2026-10-26 mobile report).
                              const pe = e.nativeEvent as PointerEvent;
                              const isTouch = pe.pointerType
                                ? pe.pointerType !== 'mouse'
                                : window.matchMedia('(pointer: coarse)').matches;
                              if (isTouch) {
                                navigate(`/contracts/${doc.id}/workspace`);
                                return;
                              }
                              setSelectedId(doc.id);
                            }}
                            onDoubleClick={() => navigate(`/contracts/${doc.id}/workspace`)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                navigate(`/contracts/${doc.id}/workspace`);
                              } else if (e.key === ' ') {
                                e.preventDefault();
                                setSelectedId(doc.id);
                              }
                            }}
                            title={t.nbDocSub}
                          >
                            <span aria-hidden="true" className="nb-row-indicator" />
                            <span className="nb-row-name" role="cell">
                              <span className={`nb-file-icon ${EXT_ACCENTS[ext] ?? 'slate'}`}><FileText size={17} aria-hidden="true" /></span>
                              <span className="nb-row-title">
                                {(() => {
                                  const dotIdx = doc.filename.lastIndexOf('.');
                                  const baseName = dotIdx > 0 ? doc.filename.slice(0, dotIdx) : doc.filename;
                                  const extPart = dotIdx > 0 ? doc.filename.slice(dotIdx) : '';
                                  return (
                                    <strong title={doc.filename}>
                                      {baseName}
                                      {extPart && <span className="nb-filename-ext">{extPart}</span>}
                                    </strong>
                                  );
                                })()}
                                <small>{doc.company_name || titleOf(doc.filename)}</small>
                                {docMuted ? (
                                  <span className="nb-notif-pill nb-notif-pill--muted">
                                    <BellOff size={10} aria-hidden="true" /> {t.notifMutedBadge}
                                  </span>
                                ) : notifLabel ? (
                                  <span className={`nb-notif-pill${notif?.event_type === 'comment_reply' ? ' nb-notif-pill--reply' : ''}`}>
                                    <span className="nb-notif-dot" aria-hidden="true" />
                                    {notifLabel} · {formatAgo(t, agoSec)}
                                  </span>
                                ) : null}
                              </span>
                            </span>
                            <span className="nb-row-chip" role="cell">
                              {doc.analysis_status === 'analyzing' ? (
                                <span
                                  className="nb-status-badge"
                                  style={{
                                    color: '#0284c7',
                                    backgroundColor: 'rgba(56, 189, 248, 0.14)',
                                    borderColor: 'rgba(56, 189, 248, 0.35)',
                                  }}
                                  title="Dokumen sudah terunggah dan sedang dianalisis"
                                >
                                  <span className="nb-status-dot" style={{ backgroundColor: '#0284c7' }} />
                                  <span className="nb-status-label">Analyzing...</span>
                                </span>
                              ) : (() => {
                                const st: ReviewStatus = doc.review_status || 'draft';
                                const conf = STATUS_CONFIG[st] || STATUS_CONFIG.draft;
                                return (
                                  <span
                                    className="nb-status-badge"
                                    style={{
                                      color: conf.color,
                                      backgroundColor: conf.bg,
                                      borderColor: `color-mix(in srgb, ${conf.color} 28%, transparent)`,
                                    }}
                                    title={`Status Review: ${conf.label} - ${conf.desc}`}
                                  >
                                    <span className="nb-status-dot" style={{ backgroundColor: conf.color }} />
                                    <span className="nb-status-label">{conf.label}</span>
                                  </span>
                                );
                              })()}
                            </span>
                            <span className="nb-row-risk" role="cell">
                              {doc.analysis_status === 'analyzing' ? (
                                <span className="nb-risk-pill nb-risk-pill--pending">Pending</span>
                              ) : (() => {
                                const fatal = doc.fatal_count ?? 0;
                                const beresiko = doc.risk_count ?? 0;
                                const totalRisk = fatal + beresiko;
                                if (totalRisk > 0) {
                                  return (
                                    <span className={`nb-risk-pill ${fatal > 0 ? 'nb-risk-pill--rose' : 'nb-risk-pill--amber'}`}>
                                      {formatNumber(totalRisk)} {totalRisk === 1 ? 'Risk' : 'Risks'}
                                    </span>
                                  );
                                }
                                if ((doc.total_clauses ?? 0) > 0 || (doc.sesuai_count ?? 0) > 0) {
                                  return <span className="nb-risk-pill nb-risk-pill--emerald">Compliant</span>;
                                }
                                return <span className="nb-risk-pill nb-risk-pill--neutral">Analyzed</span>;
                              })()}
                            </span>
                            <span className="nb-row-cell" role="cell">{formatDate(doc.created_at)}</span>
                            <span className="nb-type-cell" role="cell">{ext.toUpperCase() || 'FILE'}</span>
                            <span className="nb-actions-cell" role="cell" onClick={(e) => e.stopPropagation()}>
                              <DocumentActionMenu
                                doc={doc}
                                onRename={() => {
                                  if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
                                    notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                    return;
                                  }
                                  setRenameTarget(doc);
                                }}
                                onDelete={() => {
                                  if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
                                    notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                    return;
                                  }
                                  setDeleteTarget(doc);
                                }}
                                onStatusChange={(newStatus) => void handleStatusChange(doc, newStatus)}
                                onDownloadOriginal={() => void handleDownloadOriginal(doc)}
                                onExportReport={() => {
                                  if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
                                    notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                    return;
                                  }
                                  void handleExportReport(doc);
                                }}
                                onExportSummary={() => {
                                  if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
                                    notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                    return;
                                  }
                                  setSummaryTarget(doc);
                                }}
                                onReanalyze={() => {
                                  if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
                                    notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                    return;
                                  }
                                  handleReanalyze(doc);
                                }}
                                onCompare={() => {
                                  if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
                                    notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                    return;
                                  }
                                  handleOpenCompare(doc);
                                }}
                                isMuted={mutedDocuments.has(doc.id) || !!doc.is_muted}
                                onToggleMute={() => {
                                  if (isTourDemoId(doc.id) || isTourDemoId(reportId)) {
                                    notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                                    return;
                                  }
                                  void toggleMute('document', doc.id, !(mutedDocuments.has(doc.id) || !!doc.is_muted));
                                }}
                              />
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="nb-panel nb-panel--flat">
                      <Inbox size={34} aria-hidden="true" />
                      <h3>{t.homeNoMatchTitle}</h3>
                      <p>{t.homeNoMatchBody}</p>
                      <button className="nb-btn nb-btn--ghost" type="button" onClick={() => { setDocQuery(''); setDocFilter('all'); }}>{t.cmClearFilters}</button>
                    </div>
                  )}
                </div>
              </div>
              {/* Analysis moved out of the page: it lives embedded in the
                  document workspace (double-click a row above, phase-2c). */}
            </section>

            {/* ── right: unified drawer (document OR reference mode) ── */}
            <aside
              className={`nb-insight${(selectedId || selectedRefId) ? ' is-open' : ''}${switching ? ' nb-insight--switching' : ''}`}
              data-tour="nb-preview"
              inert={!(selectedId || selectedRefId) ? true : undefined}
            >
              <div className="nb-insight-inner">
                {selectedRefId ? (
                  !refDrawerData ? (
                    <div className="nb-photo-loading"><LoadingOrb label={t.homeLoading} /></div>
                  ) : (
                    <div key={`reference-${refDrawerData.upload_id}`} className="animate-preview-fade nb-insight-content">
                      <div className="nb-insight-heading">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
                          <span className="nb-kicker" style={{ whiteSpace: 'nowrap' }}>REFERENCE DOCUMENT</span>
                          <span style={{ fontSize: '0.68rem', fontWeight: 600, padding: '2px 7px', borderRadius: 999, background: 'var(--bg-element)', border: '1px solid var(--border-color)', whiteSpace: 'nowrap' }}>
                            {refDrawerData.source_type === 'url' ? 'Internal · URL' : 'Internal'}
                          </span>
                        </div>
                        <div className="nb-insight-actions" style={{ flexShrink: 0 }}>
                          <button
                            type="button"
                            className="group nb-row-action-btn"
                            onClick={() => setSelectedRefId(null)}
                            title="Close preview (Esc)"
                            aria-label="Close preview"
                          >
                            <X size={15} className="icon-plus-spin" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="group nb-row-action-btn"
                            onClick={() => setRefEditingTitle(true)}
                            title="Rename reference"
                            aria-label="Rename reference"
                          >
                            <Pencil size={15} className="icon-pencil-flick" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="nb-selected" style={{ alignItems: 'stretch', flexDirection: 'column', gap: 8 }}>
                        {refEditingTitle ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type="text"
                              value={refTitleDraft}
                              onChange={(e) => setRefTitleDraft(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') void handleSaveRefTitle(); }}
                              style={{ flex: 1, padding: '5px 8px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-element)', color: 'var(--text-primary)', fontSize: '0.86rem', fontWeight: 600 }}
                            />
                            <button type="button" className="nb-btn nb-btn--secondary" onClick={() => void handleSaveRefTitle()}>Save</button>
                          </div>
                        ) : (
                          <strong style={{ fontSize: '0.96rem', color: 'var(--text-primary)' }}>{refDrawerData.display_title}</strong>
                        )}
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                          {refDrawerData.source_url_sanitized && (
                            <a href={refDrawerData.source_url_sanitized} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-color)', textDecoration: 'underline' }}>
                              {refDrawerData.source_url_sanitized.replace(/^https:\/\//, '').slice(0, 46)} ↗
                            </a>
                          )}
                          {refDrawerData.fetched_at && (
                            <span>Fetched {new Date(refDrawerData.fetched_at).toLocaleDateString()}</span>
                          )}
                        </div>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checkedRefs.has(refDrawerData.source_ref)}
                            onChange={() => toggleRef(refDrawerData.source_ref)}
                          />
                          <span>Active in AI cross-check</span>
                        </label>
                      </div>

                      {/* Equal-Width 2-Tab Pill */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: 3, borderRadius: 9, background: 'var(--bg-element)', border: '1px solid var(--border-color)', marginBottom: 10 }}>
                        <button
                          type="button"
                          onClick={() => setRefDrawerTab('content')}
                          style={{ padding: '6px 8px', borderRadius: 6, border: 'none', font: 'inherit', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', background: refDrawerTab === 'content' ? 'var(--bg-card)' : 'transparent', color: refDrawerTab === 'content' ? 'var(--accent-color)' : 'var(--text-secondary)' }}
                        >
                          CONTENT
                        </button>
                        <button
                          type="button"
                          onClick={() => setRefDrawerTab('chunks')}
                          style={{ padding: '6px 8px', borderRadius: 6, border: 'none', font: 'inherit', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer', background: refDrawerTab === 'chunks' ? 'var(--bg-card)' : 'transparent', color: refDrawerTab === 'chunks' ? 'var(--accent-color)' : 'var(--text-secondary)' }}
                        >
                          INDEXED CHUNKS ({refDrawerData.chunks.length})
                        </button>
                      </div>

                      {refDrawerTab === 'content' ? (
                        refFilePreview.state === 'loading' ? (
                          <div className="nb-photo-loading"><LoadingOrb label={t.homeLoading} /></div>
                        ) : refFilePreview.state === 'ready' ? (
                          refFilePreview.fileType === 'docx' && refFilePreview.rawBuffer ? (
                            <div className="nb-frame nb-frame--docx">
                              <DocxViewer data={refFilePreview.rawBuffer} filename={refDrawerData.display_title} />
                            </div>
                          ) : refFilePreview.url ? (
                            <iframe
                              className="nb-frame"
                              src={refFilePreview.url}
                              title={`Preview: ${refDrawerData.display_title}`}
                            />
                          ) : null
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <input
                              type="text"
                              value={refDrawerFind}
                              onChange={(e) => setRefDrawerFind(e.target.value)}
                              placeholder="Search inside reference…"
                              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--bg-element)', color: 'var(--text-primary)', fontSize: '0.8rem' }}
                            />
                            <div style={{ maxHeight: '52vh', overflowY: 'auto', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-color)', background: 'var(--bg-element)', fontSize: '0.8rem', lineHeight: 1.55, whiteSpace: 'pre-wrap', color: 'var(--text-primary)' }}>
                              {refDrawerFind.trim()
                                ? refDrawerData.content_markdown
                                  .split('\n')
                                  .filter((ln) => ln.toLowerCase().includes(refDrawerFind.trim().toLowerCase()))
                                  .join('\n') || 'No matching lines.'
                                : refDrawerData.content_markdown}
                            </div>
                          </div>
                        )
                      ) : (
                        <div style={{ maxHeight: '56vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {refDrawerData.chunks.map((c) => (
                            <details key={c.id} style={{ padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--bg-element)' }}>
                              <summary style={{ cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                                Chunk {c.index} · {c.heading} · ~{c.token_estimate} tokens
                              </summary>
                              <p style={{ margin: '8px 0 0', fontSize: '0.76rem', lineHeight: 1.5, whiteSpace: 'pre-wrap', color: 'var(--text-secondary)' }}>
                                {c.text}
                              </p>
                            </details>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                ) : selectedId && !detail ? (
                  <div className="nb-photo-loading"><LoadingOrb label={t.homeLoading} /></div>
                ) : detail ? (
                  <div key={detail.id} className="animate-preview-fade nb-insight-content">
                    <div className="nb-insight-heading">
                      <div>
                        <span className="nb-kicker">
                          {fromExt === 'docx' || fromExt === 'doc'
                            ? 'DOCX PREVIEW'
                            : t.nbPreviewLabel}
                        </span>
                      </div>
                      <div className="nb-insight-actions">
                        <button
                          type="button"
                          className="group nb-row-action-btn"
                          onClick={() => setSelectedId(null)}
                          title="Close preview (Esc)"
                          aria-label="Close preview"
                        >
                          <X size={15} className="icon-plus-spin" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="group nb-row-action-btn"
                          onClick={() => {
                            if (isTourDemoId(detail.id) || isTourDemoId(reportId)) {
                              notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                              return;
                            }
                            setRenameTarget({ id: detail.id, filename: detail.filename, company_name: detail.company_name, created_at: detail.created_at });
                          }}
                          title={t.nbRenameDoc}
                          aria-label={fill(t.nbRenameDocAria, { filename: detail.filename })}
                        >
                          <Pencil size={15} className="icon-pencil-flick" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="group nb-row-action-btn nb-row-action-btn--delete"
                          onClick={() => {
                            if (isTourDemoId(detail.id) || isTourDemoId(reportId)) {
                              notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
                              return;
                            }
                            setDeleteTarget({ id: detail.id, filename: detail.filename, company_name: detail.company_name, created_at: detail.created_at });
                          }}
                          title={t.nbDeleteDoc}
                          aria-label={fill(t.nbDeleteDocAria, { filename: detail.filename })}
                        >
                          <Trash2 size={15} className="icon-trash-wiggle" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="nb-selected">
                      <div className="nb-selected-main">
                        <span className={`nb-file-icon ${EXT_ACCENTS[fromExt] ?? 'slate'}`}><FileText size={18} aria-hidden="true" /></span>
                        <span className="nb-selected-copy">
                          <strong title={detail.filename}>{titleOf(detail.filename).replace(/_/g, '_\u200B')}</strong>
                          <span>{summary?.jenis_dokumen ?? notebookName} · {extOf(detail.filename).toUpperCase() || 'FILE'}</span>
                          <small className="nb-selected-meta">
                            {summary?.pihak_pertama || summary?.pihak_kedua
                              ? `${summary?.pihak_pertama || '—'} · ${summary?.pihak_kedua || '—'}`
                              : `Analyzed ${formatDate(detail.created_at)}`}
                          </small>
                        </span>
                      </div>
                      <Link
                        to={`/contracts/${detail.id}/workspace`}
                        className="group btn-press-cue nb-btn nb-btn--dark nb-open-ws-btn"
                        data-tour="nb-open-workspace"
                      >
                        <span>{t.homeOpenWorkspace}</span>
                        <ArrowRight size={14} className="icon-arrow-right" aria-hidden="true" />
                      </Link>
                    </div>
                    {(() => {
                      const totalFindings = (summary?.fatal ?? 0) + (summary?.beresiko ?? 0);
                      const hasRevisionSignal = detail.review_status === 'needs_revision' || totalFindings > 0;
                      const findingsList = (detail.results?.results ?? []).filter((r) => {
                        const st = String(r.status || '').toUpperCase();
                        return st === 'FATAL' || st === 'BERESIKO' || st === 'BERISIKO';
                      });
                      return (
                        <>
                          <div className="nb-preview-toolbar" role="tablist" aria-label="Document drawer view">
                            <span
                              aria-hidden="true"
                              className={`nb-preview-pill${previewTab === 'analysis' ? ' is-analysis' : ''}`}
                            />
                            <button
                              type="button"
                              role="tab"
                              aria-selected={previewTab === 'preview'}
                              className={`nb-preview-tab${previewTab === 'preview' ? ' is-active' : ''}`}
                              onClick={() => setPreviewTab('preview')}
                            >
                              <Eye size={13} aria-hidden="true" /> {t.nbPreviewLabel}
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={previewTab === 'analysis'}
                              className={`nb-preview-tab${previewTab === 'analysis' ? ' is-active' : ''}`}
                              onClick={() => setPreviewTab('analysis')}
                            >
                              {hasRevisionSignal && <span className="nb-tab-dot" aria-hidden="true" />}
                              <span>{t.nbPreviewNote}</span>
                              <span className={`nb-tab-badge${totalFindings > 0 ? ' is-warn' : ''}`}>
                                {formatNumber(totalFindings)}
                              </span>
                            </button>
                          </div>
                          {previewTab === 'analysis' ? (
                            <div className="nb-analysis-preview">
                              <div className="nb-analysis-score-row">
                                <div>
                                  <span className="nb-kicker">{t.nbScore}</span>
                                  <strong>{formatNumber(Number(summary?.skor_kepatuhan ?? 0))}%</strong>
                                </div>
                                <div className="nb-analysis-counts">
                                  <span className="nb-risk-pill nb-risk-pill--rose">
                                    {formatNumber(summary?.fatal ?? 0)} Fatal
                                  </span>
                                  <span className="nb-risk-pill nb-risk-pill--amber">
                                    {formatNumber(summary?.beresiko ?? 0)} Beresiko
                                  </span>
                                  <span className="nb-risk-pill nb-risk-pill--emerald">
                                    {formatNumber(summary?.sesuai ?? 0)} Sesuai
                                  </span>
                                </div>
                              </div>
                              {summary?.pokok_perjanjian && (
                                <p className="nb-analysis-summary-text">{summary.pokok_perjanjian}</p>
                              )}
                              {findingsList.length > 0 ? (
                                <div className="nb-analysis-findings">
                                  <span className="nb-kicker">Flagged clauses ({formatNumber(findingsList.length)})</span>
                                  <ul>
                                    {findingsList.slice(0, 4).map((item, idx) => {
                                      const isFatal = String(item.status || '').toUpperCase() === 'FATAL';
                                      return (
                                        <li key={`${item.pasal}-${idx}`}>
                                          <span className={`nb-risk-pill ${isFatal ? 'nb-risk-pill--rose' : 'nb-risk-pill--amber'}`}>
                                            {isFatal ? 'FATAL' : 'RISK'}
                                          </span>
                                          <div>
                                            <strong>{item.pasal || item.judul || `Clause ${idx + 1}`}</strong>
                                            {item.judul && item.pasal ? <span>{item.judul}</span> : null}
                                          </div>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              ) : (
                                <p className="nb-analysis-clean">No fatal or risky clauses flagged in this document.</p>
                              )}
                            </div>
                          ) : srcPreview.state === 'ready' ? (
                            srcPreview.fileType === 'docx' && srcPreview.rawBuffer ? (
                              <div className="nb-frame nb-frame--docx">
                                <DocxViewer data={srcPreview.rawBuffer} filename={detail.filename} />
                              </div>
                            ) : srcPreview.url ? (
                              <iframe
                                className="nb-frame"
                                src={srcPreview.url}
                                title={`${t.nbPreviewLabel}: ${detail.filename}`}
                              />
                            ) : null
                          ) : srcPreview.state === 'loading' ? (
                            <div className="nb-photo-loading"><LoadingOrb label={t.homeLoading} /></div>
                          ) : (
                            <div className="nb-paper">
                              <div className="nb-paper-top"><span>LEGAL ANALYZER SOURCE</span><span>{extOf(detail.filename).toUpperCase() || 'FILE'}</span></div>
                              <h3>{titleOf(detail.filename)}</h3>
                              <div className="nb-rule" aria-hidden="true" />
                              <p>{summary?.pokok_perjanjian || '—'}</p>
                              {summary && (
                                <div className="nb-grid">
                                  <div><span>{t.nbParties1}</span><strong title={summary.pihak_pertama}>{summary.pihak_pertama}</strong></div>
                                  <div><span>{t.nbParties2}</span><strong title={summary.pihak_kedua}>{summary.pihak_kedua}</strong></div>
                                  <div><span>{t.nbSector}</span><strong>{summary.sektor_bisnis}</strong></div>
                                  <div><span>{t.nbScore}</span><strong>{formatNumber(Number(summary.skor_kepatuhan ?? 0))}%</strong></div>
                                </div>
                              )}
                              <div className="nb-lines" aria-hidden="true"><span /><span /><span /><span /><span /></div>
                              <div className="nb-page-number">01</div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                    <div className="nb-caption">
                      <CheckCircle2 size={14} aria-hidden="true" />
                      {srcPreview.state === 'ready' ? t.nbCaptionFile : t.nbPreviewCaption}
                    </div>
                    {detail && (Array.isArray(detail.results?.missing_clauses) && detail.results.missing_clauses.length > 0) && (
                      <div style={{ marginTop: 12 }}>
                        <MissingClausesPanel
                          reportId={detail.id}
                          contractType={detail.results?.detected_contract_type || 'GENERAL'}
                          gaps={detail.results.missing_clauses}
                          canEditDocument={false}
                          defaultCollapsed={false}
                          onGapsChange={(nextGaps, nextType) => {
                            setDetail((prev) =>
                              prev
                                ? {
                                  ...prev,
                                  results: {
                                    ...prev.results,
                                    missing_clauses: nextGaps,
                                    ...(nextType ? { detected_contract_type: nextType } : {}),
                                  },
                                }
                                : prev
                            );
                          }}
                        />
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </aside>
          </div>
        )}
      </main>

      {/* Mobile bottom dock (≤680px only, CSS-gated): "analyze another doc"
          stays thumb-reachable; the in-flow add button remains for desktop. */}
      <div className="ph-dock">
        <button className="ph-dock-pill ph-dock-pill--primary" type="button" onClick={() => setUploadOpen(true)}>
          <Plus size={17} aria-hidden="true" /> <span className="ph-dock-pill-label">{t.nbAnalyzeAnother}</span>
        </button>
      </div>

      {uploadOpen && (
        <ContractUploadModal onClose={() => setUploadOpen(false)} notebookId={reportId} />
      )}
      {refUploadOpen && (
        <InternalRefUploadModal
          reportId={reportId}
          initialFiles={droppedRefFiles}
          onClose={() => {
            setRefUploadOpen(false);
            setDroppedRefFiles([]);
          }}
          onUploaded={refetchRefList}
        />
      )}
      {renameTarget && (
        <RenameDialog
          filename={renameTarget.filename}
          onClose={() => setRenameTarget(null)}
          onRename={handleRename}
        />
      )}
      {deleteTarget && (
        <DeleteConfirmDialog
          filename={deleteTarget.filename}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
        />
      )}
      {renameWsOpen && (
        <RenameDialog
          filename={notebookName}
          currentIcon={notebookIcon}
          title={t.homeRenameTitle}
          label={t.homeRenameLabel}
          placeholder={t.homeRenamePlaceholder}
          onClose={() => setRenameWsOpen(false)}
          onRename={handleRenameWorkspace}
        />
      )}
      {deleteWsOpen && (
        <DeleteConfirmDialog
          filename={notebookName}
          title={t.homeDelTitle}
          body={fill(t.homeDelBody, { name: notebookName })}
          confirmLabel={t.homeCardDelete}
          onClose={() => setDeleteWsOpen(false)}
          onConfirm={handleDeleteWorkspace}
        />
      )}
      {compareModalOpen && compareSource && (
        <div
          className="nb-compare-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="nb-compare-title"
          onClick={() => setCompareModalOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setCompareModalOpen(false);
            }
          }}
        >
          <div className="nb-compare-card" onClick={(e) => e.stopPropagation()}>
            <div className="nb-compare-head">
              <div className="nb-compare-head-title">
                <GitCompare size={20} aria-hidden="true" />
                <h3 id="nb-compare-title">Bandingkan Dokumen</h3>
              </div>
              <button
                type="button"
                className="nb-compare-close"
                onClick={() => setCompareModalOpen(false)}
                title="Tutup"
                aria-label="Tutup dialog perbandingan"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="nb-compare-body">
              <div className="nb-compare-selectors">
                <div className="nb-compare-box">
                  <span className="nb-compare-box-label">Dokumen Basis (A)</span>
                  <div className="nb-compare-doc-badge" title={compareSource.filename}>
                    <FileText size={14} aria-hidden="true" style={{ flexShrink: 0, verticalAlign: 'middle', marginRight: 6 }} />
                    {compareSource.filename}
                  </div>
                </div>

                <div className="nb-compare-vs">VS</div>

                <div className="nb-compare-box">
                  <label htmlFor="nb-compare-target" className="nb-compare-box-label">Dokumen Pembanding (B)</label>
                  <select
                    id="nb-compare-target"
                    className="nb-compare-select"
                    value={compareTarget?.id || ''}
                    onChange={(e) => {
                      const found = docs.find((d) => d.id === e.target.value);
                      if (found) {
                        setCompareTarget(found);
                        setCompareData(null);
                      }
                    }}
                  >
                    {docs
                      .filter((d) => d.id !== compareSource.id)
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.filename}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {compareData ? (
                <div className="nb-compare-grid">
                  <div className="nb-compare-column">
                    <div className="nb-compare-col-header">
                      {compareSource.filename}
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Pihak Terkait</small>
                      <strong>
                        {compareData.sourceDetail.company_name ||
                          compareData.sourceDetail.results?.summary?.pihak_pertama ||
                          '-'}
                      </strong>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Status Review</small>
                      <span>
                        {STATUS_CONFIG[(compareData.sourceDetail.review_status as ReviewStatus) || 'draft']?.label}
                      </span>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Tingkat Risiko</small>
                      <strong>
                        {compareData.sourceDetail.results?.summary?.tingkat_risiko || 'SEDANG'}
                      </strong>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Ringkasan Eksekutif</small>
                      <p style={{ margin: 0, fontSize: '0.78rem', lineHeight: 1.5 }}>
                        {compareData.sourceDetail.results?.summary?.ringkasan_eksekutif || 'Tidak ada ringkasan.'}
                      </p>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Total Temuan Klausul</small>
                      <strong>{compareData.sourceDetail.results?.results?.length || 0} klausul dievaluasi</strong>
                    </div>
                  </div>

                  <div className="nb-compare-column">
                    <div className="nb-compare-col-header">
                      {compareTarget?.filename}
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Pihak Terkait</small>
                      <strong>
                        {compareData.targetDetail.company_name ||
                          compareData.targetDetail.results?.summary?.pihak_pertama ||
                          '-'}
                      </strong>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Status Review</small>
                      <span>
                        {STATUS_CONFIG[(compareData.targetDetail.review_status as ReviewStatus) || 'draft']?.label}
                      </span>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Tingkat Risiko</small>
                      <strong>
                        {compareData.targetDetail.results?.summary?.tingkat_risiko || 'SEDANG'}
                      </strong>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Ringkasan Eksekutif</small>
                      <p style={{ margin: 0, fontSize: '0.78rem', lineHeight: 1.5 }}>
                        {compareData.targetDetail.results?.summary?.ringkasan_eksekutif || 'Tidak ada ringkasan.'}
                      </p>
                    </div>
                    <div className="nb-compare-row-item">
                      <small>Total Temuan Klausul</small>
                      <strong>{compareData.targetDetail.results?.results?.length || 0} klausul dievaluasi</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ textAlign: 'center', padding: '30px 10px' }}>
                  <button
                    type="button"
                    className="nb-btn nb-btn--primary"
                    onClick={handleExecuteCompare}
                    disabled={comparing}
                    style={{ margin: '0 auto', display: 'inline-flex', alignItems: 'center', gap: 8 }}
                  >
                    <Scale size={16} />
                    {comparing ? 'Menganalisis Perbandingan...' : 'Mulai Analisis Komparasi'}
                  </button>
                </div>
              )}
            </div>

            <div className="nb-compare-actions">
              <button
                type="button"
                className="nb-btn nb-btn--ghost"
                onClick={() => setCompareModalOpen(false)}
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
      {summaryTarget && reportId && (
        <ExportSummaryModal
          isOpen={!!summaryTarget}
          onClose={() => setSummaryTarget(null)}
          reportId={reportId}
          docId={summaryTarget.id}
          filename={summaryTarget.filename}
        />
      )}
    </PenggunaShell>
  );
}
