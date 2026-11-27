import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Globe,
  Link2,
  Plus,
  Search,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';
import { useContractUpload } from '../hooks/useContractUpload';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useStrings, fill, msg, type Msg } from '../i18n';
import api from '../services/api';

interface InternalRefUploadModalProps {
  /** Close the modal (close button, overlay click, Escape) */
  onClose: () => void;
  /** Current workspace (notebook) the reference is scoped to. */
  reportId: string;
  /** Parent refetches the LEFT reference list on success. */
  onUploaded: () => void;
  /** Optional files dropped directly onto the sidebar dropzone. */
  initialFiles?: File[];
}

type ModalTab = 'file' | 'search' | 'url';

interface RegSearchResult {
  regulation_id: number;
  canonical_key: string | null;
  jenis: string;
  nomor: string;
  tahun: number | null;
  title: string;
  legal_status: string;
  portal_key: string;
  source_url: string;
  readiness: 'ready' | 'will_sync';
}

/* PDF, DOCX, and PPTX, matching the /api/upload-internal backend contract. */
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXT = /\.(pdf|docx|pptx)$/i;

const KNOWN_PORTALS: Array<[string, string]> = [
  ['peraturan.bpk.go.id', 'JDIH BPK'],
  ['peraturan.go.id', 'Peraturan.go.id'],
  ['jdih.ojk.go.id', 'JDIH OJK'],
  ['bi.go.id', 'Bank Indonesia'],
  ['jdih.dpr.go.id', 'DPR RI'],
  ['jdih.setkab.go.id', 'Setkab'],
  ['jdih.mahkamahagung.go.id', 'Mahkamah Agung'],
  ['jdih.kemenkeu.go.id', 'Kemenkeu'],
  ['jdih.komdigi.go.id', 'Komdigi / Kominfo'],
  ['jdih.bssn.go.id', 'BSSN'],
  ['jdih.kemendag.go.id', 'Kemendag'],
  ['jdih.kemnaker.go.id', 'Kemnaker'],
  ['jdih.lkpp.go.id', 'LKPP'],
  ['jdih.menlhk.go.id', 'KLHK'],
];

function recognizePortalLabel(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const match = KNOWN_PORTALS.find(([domain]) => host === domain || host.endsWith(`.${domain}`));
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function InternalRefUploadModal({ onClose, reportId, onUploaded, initialFiles }: InternalRefUploadModalProps) {
  const { startReferenceUpload } = useContractUpload();
  const t = useStrings();
  const [activeTab, setActiveTab] = useState<ModalTab>('file');

  // Tab 1: File upload state
  const [files, setFiles] = useState<File[]>(() =>
    (initialFiles ?? []).filter((f) => ALLOWED_EXT.test(f.name) && f.size <= MAX_FILE_BYTES)
  );
  const [dragOver, setDragOver] = useState(false);
  const [err, setErr] = useState<Msg | null>(null);
  const [rawErr, setRawErr] = useState<string | null>(null);
  const [checkingDups, setCheckingDups] = useState(false);
  const [duplicateNames, setDuplicateNames] = useState<string[]>([]);

  // Tab 2: Regulation search state
  const [regQuery, setRegQuery] = useState('');
  const [searchingReg, setSearchingReg] = useState(false);
  const [regResults, setRegResults] = useState<RegSearchResult[]>([]);
  const [attachingId, setAttachingId] = useState<number | null>(null);

  // Tab 3: URL import 3-state preview flow ('input' | 'progress' | 'preview')
  const [urlInput, setUrlInput] = useState('');
  const [urlStep, setUrlStep] = useState<'input' | 'progress' | 'preview'>('input');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<{
    preview_id: string;
    status: string;
    detected_title: string;
    format: string;
    source_url_sanitized: string;
    stats: {
      word_count?: number;
      char_count?: number;
      page_count?: number | null;
      estimated_chunks?: number;
      language?: string;
      ocr_used?: boolean;
      warnings?: string[];
      headings?: string[];
    };
    extracted_markdown: string;
    error_message?: string | null;
  } | null>(null);
  const [editableTitle, setEditableTitle] = useState('');
  const [activateImmediately, setActivateImmediately] = useState(true);
  const [previewTab, setPreviewTab] = useState<'text' | 'outline'>('text');
  const [previewFind, setPreviewFind] = useState('');
  const [committingPreview, setCommittingPreview] = useState(false);
  const [urlQuota, setUrlQuota] = useState<{ used: number; limit: number } | null>(null);
  const recognizedPortal = useMemo(() => recognizePortalLabel(urlInput), [urlInput]);

  useEffect(() => {
    if (activeTab !== 'url') return;
    let cancelled = false;
    api.get<{ used: number; limit: number }>(`/api/workspaces/${encodeURIComponent(reportId)}/references/url-quota`)
      .then((res) => { if (!cancelled) setUrlQuota(res.data); })
      .catch(() => { /* optional quota badge */ });
    return () => { cancelled = true; };
  }, [activeTab, reportId]);

  useEffect(() => {
    if (activeTab !== 'url' || urlStep !== 'progress' || !previewId) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await api.get(`/api/workspaces/${encodeURIComponent(reportId)}/references/previews/${encodeURIComponent(previewId)}`);
        if (cancelled) return;
        const data = res.data;
        setPreviewData(data);
        if (data.status === 'ready') {
          setEditableTitle(data.detected_title || 'Imported Reference');
          setUrlStep('preview');
          return;
        }
        if (data.status === 'failed') {
          setRawErr(data.error_message || 'Failed to fetch or extract URL.');
          setUrlStep('input');
          setPreviewId(null);
          return;
        }
      } catch {
        if (!cancelled) {
          setRawErr('Lost connection while checking preview status.');
          setUrlStep('input');
          return;
        }
      }
      if (!cancelled) {
        timer = window.setTimeout(poll, 1000);
      }
    };
    let timer = window.setTimeout(poll, 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeTab, previewId, reportId, urlStep]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(true, onClose, dialogRef);

  useEffect(() => {
    if (activeTab !== 'search') return;
    const trimmed = regQuery.trim();
    if (trimmed.length < 2) {
      setRegResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchingReg(true);
      setRawErr(null);
      try {
        const res = await api.get<{ results: RegSearchResult[] }>('/api/regulations/search', {
          params: { q: trimmed, limit: 10 },
        });
        setRegResults(res.data?.results ?? []);
      } catch {
        setRawErr('Failed to search regulation catalog.');
      } finally {
        setSearchingReg(false);
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [activeTab, regQuery]);

  const acceptFiles = (candidates: FileList | File[]) => {
    const list = Array.from(candidates);
    if (!list.length) return;

    let rejectedPdf = false;
    let rejectedSize: number | null = null;
    const accepted: File[] = [];

    list.forEach((candidate) => {
      if (!ALLOWED_EXT.test(candidate.name)) {
        rejectedPdf = true;
        return;
      }
      if (candidate.size > MAX_FILE_BYTES) {
        rejectedSize = Math.max(1, Math.round(candidate.size / (1024 * 1024)));
        return;
      }
      accepted.push(candidate);
    });

    if (rejectedPdf) {
      setErr({ key: 'nbRefUploadPdfOnly' });
    } else if (rejectedSize !== null) {
      setErr({ key: 'cuErrSize', params: { mb: rejectedSize } });
    } else {
      setErr(null);
    }

    if (accepted.length > 0) {
      setFiles((prev) => {
        const next = [...prev];
        accepted.forEach((item) => {
          if (!next.some((existing) => existing.name === item.name && existing.size === item.size)) {
            next.push(item);
          }
        });
        return next;
      });
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index));
    if (files.length <= 1) setErr(null);
  };

  const clearFiles = () => {
    setFiles([]);
    setErr(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      acceptFiles(e.target.files);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      acceptFiles(e.dataTransfer.files);
    }
  };

  const handleSubmit = async () => {
    if (!files.length || checkingDups) return;
    setCheckingDups(true);
    setErr(null);
    try {
      const res = await api.post<{ duplicates: Array<{ upload_id: string; filename: string }> }>(
        '/api/upload-internal/check-duplicates',
        { filenames: files.map((f) => f.name), report_id: reportId },
      );
      const dupNames = (res.data?.duplicates ?? []).map((d) => d.filename);
      if (dupNames.length > 0) {
        setDuplicateNames(dupNames);
        setCheckingDups(false);
        return;
      }
    } catch {
      // If duplicate check fails, proceed normally
    }
    setCheckingDups(false);
    startReferenceUpload(files, reportId, onUploaded, false);
    onClose();
  };

  const handleResolveDuplicates = (mode: 'replace' | 'skip') => {
    const dupSet = new Set(duplicateNames.map((n) => n.toLowerCase()));
    const targetFiles = mode === 'skip'
      ? files.filter((f) => !dupSet.has(f.name.toLowerCase()))
      : files;
    setDuplicateNames([]);
    if (targetFiles.length > 0) {
      startReferenceUpload(targetFiles, reportId, onUploaded, mode === 'replace');
    }
    onClose();
  };

  const handleAttachCatalog = async (regId: number) => {
    setAttachingId(regId);
    setRawErr(null);
    try {
      await api.post(`/api/workspaces/${encodeURIComponent(reportId)}/references/import`, {
        mode: 'catalog',
        regulation_id: regId,
      });
      onUploaded();
      onClose();
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setRawErr(detail || 'Failed to attach regulation.');
    } finally {
      setAttachingId(null);
    }
  };

  const handleFetchPreview = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!trimmed.toLowerCase().startsWith('https://')) {
      setRawErr('Only https:// URLs are permitted.');
      return;
    }
    setRawErr(null);
    setPreviewData(null);
    try {
      const res = await api.post<{ preview_id: string }>(`/api/workspaces/${encodeURIComponent(reportId)}/references/preview-url`, {
        url: trimmed,
      });
      setPreviewId(res.data.preview_id);
      setUrlStep('progress');
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setRawErr(detail || 'Failed to start URL preview.');
    }
  };

  const handleDiscardPreview = async (goToUpload = false) => {
    const pid = previewId;
    setPreviewId(null);
    setPreviewData(null);
    setUrlStep('input');
    if (goToUpload) setActiveTab('file');
    if (pid) {
      try {
        await api.delete(`/api/workspaces/${encodeURIComponent(reportId)}/references/previews/${encodeURIComponent(pid)}`);
      } catch {
        // best-effort cleanup
      }
    }
  };

  const handleCommitPreview = async () => {
    if (!previewId || committingPreview) return;
    setCommittingPreview(true);
    setRawErr(null);
    try {
      await api.post(`/api/workspaces/${encodeURIComponent(reportId)}/references/commit-preview`, {
        preview_id: previewId,
        display_title: editableTitle.trim() || previewData?.detected_title || 'Imported Reference',
        activate_immediately: activateImmediately,
      });
      onUploaded();
      onClose();
    } catch (e: unknown) {
      const detail = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setRawErr(detail || 'Failed to commit preview.');
    } finally {
      setCommittingPreview(false);
    }
  };

  const submitLabel = files.length > 1
    ? `${t.nbRefUploadCta} (${files.length})`
    : t.nbRefUploadCta;

  return (
    <div
      className="upload-modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="internal-ref-upload-modal-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="upload-modal-header">
          <h3 id="internal-ref-upload-modal-title">{t.nbRefUploadTitle}</h3>
          <button className="upload-modal-close" onClick={onClose} aria-label={t.cuClose}>
            <X size={18} />
          </button>
        </div>
        <p className="upload-modal-subtitle">{t.nbRefUploadSubtitle}</p>

        {/* 3-Tab Switcher */}
        <div
          role="tablist"
          aria-label="Reference import method"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 6,
            padding: 4,
            borderRadius: 10,
            background: 'var(--bg-element)',
            border: '1px solid var(--border-color)',
            marginBottom: 14,
          }}
        >
          {(
            [
              ['file', 'Upload File', Upload],
              ['search', 'Search Regulation', Search],
              ['url', 'Import URL', Link2],
            ] as const
          ).map(([tabKey, label, Icon]) => {
            const isActive = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => { setActiveTab(tabKey); setRawErr(null); setErr(null); }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '7px 10px',
                  borderRadius: 7,
                  border: 'none',
                  font: 'inherit',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  background: isActive ? 'var(--bg-card)' : 'transparent',
                  color: isActive ? 'var(--accent-color)' : 'var(--text-secondary)',
                  boxShadow: isActive ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
                }}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'file' && (
          <>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".pdf,.docx,.pptx"
              multiple
              style={{ display: 'none' }}
            />

            {files.length === 0 ? (
              <button
                type="button"
                className={`upload-box upload-box--modal${dragOver ? ' upload-box--dragover' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <UploadCloud size={40} className="upload-icon-main" />
                <span className="upload-box-title">{t.nbRefUploadBoxTitle}</span>
                <span className="upload-box-hint">{t.nbRefUploadPdfOnly}</span>
              </button>
            ) : (
              <div
                className={`upload-batch-container${dragOver ? ' upload-box--dragover' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
              >
                <div className="upload-batch-header">
                  <span>{fill(t.cuBatchSelected, { n: files.length })}</span>
                  <button type="button" className="upload-batch-clear-btn" onClick={clearFiles}>
                    {t.cuBatchClearAll}
                  </button>
                </div>

                <div className="upload-batch-list" role="list">
                  {files.map((f, idx) => (
                    <div key={`${f.name}-${f.size}-${idx}`} className="upload-batch-item" role="listitem">
                      <div className="upload-batch-item-info">
                        <FileText size={16} aria-hidden="true" style={{ color: 'var(--accent-color)', flexShrink: 0 }} />
                        <span className="upload-batch-item-name" title={f.name}>{f.name}</span>
                        <span className="upload-batch-item-size">({formatFileSize(f.size)})</span>
                      </div>
                      <button
                        type="button"
                        className="upload-batch-item-remove"
                        onClick={() => removeFile(idx)}
                        title={t.cuClearFile}
                        aria-label={`${t.cuClearFile} ${f.name}`}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="upload-batch-add-more"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus size={14} aria-hidden="true" /> {t.cuBatchAddMore}
                </button>
              </div>
            )}

            {err && <p className="upload-file-error" role="alert">{msg(t, err)}</p>}

            {duplicateNames.length > 0 ? (
              <div className="upload-dup-prompt" role="alert" style={{ marginTop: 12, padding: 12, borderRadius: 10, border: '1px solid rgba(245, 158, 11, 0.4)', background: 'rgba(245, 158, 11, 0.08)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: '0.85rem', marginBottom: 4 }}>
                  <AlertTriangle size={16} style={{ color: '#d97706', flexShrink: 0 }} />
                  <span>{fill(t.nbRefDupTitle, { count: duplicateNames.length })}</span>
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0 0 8px' }}>{t.nbRefDupDesc}</p>
                <ul style={{ margin: '0 0 10px', paddingLeft: 18, fontSize: '0.76rem' }}>
                  {duplicateNames.map((name) => <li key={name}>{name}</li>)}
                </ul>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn-modal-secondary" onClick={() => handleResolveDuplicates('skip')}>
                    {t.nbRefDupSkip}
                  </button>
                  <button type="button" className="upload-btn" onClick={() => handleResolveDuplicates('replace')}>
                    {t.nbRefDupReplace}
                  </button>
                </div>
              </div>
            ) : (
              <div className="upload-modal-actions">
                <button className="btn-modal-secondary" onClick={onClose}>{t.cuCancel}</button>
                <button className="upload-btn" onClick={() => void handleSubmit()} disabled={files.length === 0 || checkingDups}>
                  <Upload size={18} />
                  {checkingDups ? t.appLoading : submitLabel}
                </button>
              </div>
            )}
          </>
        )}

        {activeTab === 'search' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border-color)', background: 'var(--bg-element)' }}>
              <Search size={15} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
              <input
                type="text"
                value={regQuery}
                onChange={(e) => setRegQuery(e.target.value)}
                placeholder='Search by number or topic (e.g. "UU PDP 27/2022")'
                aria-label="Search regulation catalog"
                style={{ width: '100%', border: 'none', background: 'transparent', color: 'var(--text-primary)', outline: 'none', font: 'inherit', fontSize: '0.88rem' }}
              />
            </label>

            {rawErr && <p className="upload-file-error" role="alert">{rawErr}</p>}

            <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {searchingReg && (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '8px 0' }}>Searching catalog...</p>
              )}
              {!searchingReg && regQuery.trim().length >= 2 && regResults.length === 0 && (
                <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '8px 0' }}>
                  No matching regulation found locally. Try pasting its official URL in the Import URL tab.
                </p>
              )}
              {regResults.map((item) => (
                <div
                  key={item.regulation_id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-card)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {item.jenis} No. {item.nomor}{item.tahun ? `/${item.tahun}` : ''} — {item.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                      <span>{item.portal_key.toUpperCase()}</span>
                      <span>·</span>
                      <span style={{ textTransform: 'capitalize', color: item.legal_status === 'dicabut' ? '#dc2626' : '#059669', fontWeight: 600 }}>
                        {item.legal_status}
                      </span>
                      <span>·</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {item.readiness === 'ready' ? <CheckCircle2 size={12} style={{ color: '#059669' }} /> : <Clock size={12} style={{ color: '#d97706' }} />}
                        {item.readiness === 'ready' ? 'Ready' : 'Will sync'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="upload-btn"
                    style={{ padding: '6px 12px', fontSize: '0.78rem', flexShrink: 0 }}
                    disabled={attachingId === item.regulation_id}
                    onClick={() => void handleAttachCatalog(item.regulation_id)}
                  >
                    {attachingId === item.regulation_id ? 'Attaching...' : 'Attach'}
                  </button>
                </div>
              ))}
            </div>

            <div className="upload-modal-actions">
              <button className="btn-modal-secondary" onClick={onClose}>{t.cuCancel}</button>
            </div>
          </div>
        )}

        {activeTab === 'url' && urlStep === 'input' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border-color)', background: 'var(--bg-element)' }}>
              <Globe size={15} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => { setUrlInput(e.target.value); setRawErr(null); }}
                placeholder="https://peraturan.bpk.go.id/Details/..."
                aria-label="Regulation or policy URL"
                style={{ width: '100%', border: 'none', background: 'transparent', color: 'var(--text-primary)', outline: 'none', font: 'inherit', fontSize: '0.88rem' }}
              />
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              <span>Supports public PDF, DOCX, or web policy pages up to 25 MB. Private to this workspace.</span>
              {urlQuota && (
                <span style={{ flexShrink: 0, fontWeight: 600 }}>
                  {urlQuota.used}/{urlQuota.limit} URL references used
                </span>
              )}
            </div>

            {recognizedPortal && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                <CheckCircle2 size={14} style={{ color: '#059669' }} aria-hidden="true" />
                <span>Recognized source: {recognizedPortal} (staged privately for review)</span>
              </div>
            )}

            {rawErr && <p className="upload-file-error" role="alert">{rawErr}</p>}

            <div className="upload-modal-actions">
              <button className="btn-modal-secondary" onClick={onClose}>{t.cuCancel}</button>
              <button
                type="button"
                className="upload-btn"
                disabled={!urlInput.trim()}
                onClick={() => void handleFetchPreview()}
              >
                <Link2 size={16} />
                Fetch &amp; Preview
              </button>
            </div>
          </div>
        )}

        {activeTab === 'url' && urlStep === 'progress' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 4px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              <Clock size={16} style={{ color: 'var(--accent-color)' }} />
              <span>Fetching safely… → Extracting readable text…</span>
            </div>
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Staging a read-only snapshot from {urlInput.trim()}. Nothing has been indexed yet.
            </p>
            <div className="upload-modal-actions">
              <button type="button" className="btn-modal-secondary" onClick={() => void handleDiscardPreview(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {activeTab === 'url' && urlStep === 'preview' && previewData && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Reference Title</span>
              <input
                type="text"
                value={editableTitle}
                onChange={(e) => setEditableTitle(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border-color)', background: 'var(--bg-element)', color: 'var(--text-primary)', font: 'inherit', fontSize: '0.86rem', fontWeight: 600 }}
              />
            </label>

            {/* Extraction Health Strip */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              <span style={{ padding: '2px 8px', borderRadius: 999, background: 'var(--bg-element)', border: '1px solid var(--border-color)', fontWeight: 600 }}>
                {previewData.format === 'html' ? 'HTML → Markdown' : previewData.format.toUpperCase()}
                {previewData.stats?.page_count ? ` · ${previewData.stats.page_count} pages` : ''}
              </span>
              <span>{(previewData.stats?.word_count ?? 0).toLocaleString()} words · ~{previewData.stats?.estimated_chunks ?? 1} chunks</span>
              {previewData.stats?.language && <span>· {previewData.stats.language}</span>}
              <span style={{ marginLeft: 'auto', opacity: 0.85 }}>Read-only verified snapshot</span>
            </div>

            {Array.isArray(previewData.stats?.warnings) && previewData.stats.warnings.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(245, 158, 11, 0.4)', background: 'rgba(245, 158, 11, 0.08)', fontSize: '0.76rem', color: '#b45309' }}>
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>{previewData.stats.warnings[0]}</span>
              </div>
            )}

            {/* Extracted Text / Outline toggle + Find bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'inline-flex', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => setPreviewTab('text')}
                  style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border-color)', background: previewTab === 'text' ? 'var(--bg-card)' : 'transparent', color: previewTab === 'text' ? 'var(--accent-color)' : 'var(--text-secondary)', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Extracted Text
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('outline')}
                  style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--border-color)', background: previewTab === 'outline' ? 'var(--bg-card)' : 'transparent', color: previewTab === 'outline' ? 'var(--accent-color)' : 'var(--text-secondary)', fontSize: '0.76rem', fontWeight: 600, cursor: 'pointer' }}
                >
                  Outline ({previewData.stats?.headings?.length ?? 0})
                </button>
              </div>
              {previewTab === 'text' && (
                <input
                  type="text"
                  value={previewFind}
                  onChange={(e) => setPreviewFind(e.target.value)}
                  placeholder="Find in preview…"
                  style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-element)', color: 'var(--text-primary)', fontSize: '0.75rem', width: 150 }}
                />
              )}
            </div>

            <div style={{ maxHeight: '34vh', overflowY: 'auto', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-color)', background: 'var(--bg-element)', fontSize: '0.8rem', lineHeight: 1.55, whiteSpace: 'pre-wrap', color: 'var(--text-primary)' }}>
              {previewTab === 'text' ? (
                previewFind.trim()
                  ? previewData.extracted_markdown
                      .split('\n')
                      .filter((line) => line.toLowerCase().includes(previewFind.trim().toLowerCase()))
                      .join('\n') || 'No matching lines in preview.'
                  : previewData.extracted_markdown
              ) : (
                (previewData.stats?.headings?.length ?? 0) > 0 ? (
                  <ul style={{ margin: 0, paddingLeft: 18 }}>
                    {previewData.stats.headings!.map((h, i) => (
                      <li key={`${h}-${i}`} style={{ marginBottom: 4 }}>{h}</li>
                    ))}
                  </ul>
                ) : (
                  <span style={{ color: 'var(--text-secondary)' }}>No structured headings detected.</span>
                )
              )}
            </div>

            <p style={{ margin: 0, fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
              Extraction looks messy or incomplete?{' '}
              <button
                type="button"
                onClick={() => void handleDiscardPreview(true)}
                style={{ border: 'none', background: 'transparent', color: 'var(--accent-color)', textDecoration: 'underline', cursor: 'pointer', padding: 0, font: 'inherit' }}
              >
                Discard and upload a PDF/DOCX instead.
              </button>
            </p>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={activateImmediately}
                onChange={(e) => setActivateImmediately(e.target.checked)}
              />
              <span>Activate in AI cross-check immediately</span>
            </label>

            {rawErr && <p className="upload-file-error" role="alert">{rawErr}</p>}

            <div className="upload-modal-actions" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'inline-flex', gap: 6 }}>
                <button type="button" className="btn-modal-secondary" onClick={() => void handleDiscardPreview(false)}>
                  ← Change URL
                </button>
                <button type="button" className="btn-modal-secondary" onClick={() => { void handleDiscardPreview(false); onClose(); }}>
                  Discard
                </button>
              </div>
              <button
                type="button"
                className="upload-btn"
                disabled={committingPreview}
                onClick={() => void handleCommitPreview()}
              >
                <CheckCircle2 size={16} />
                {committingPreview ? 'Indexing…' : 'Approve & Add to Reference Base'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
