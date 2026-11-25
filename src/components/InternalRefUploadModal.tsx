import { useRef, useState } from 'react';
import { AlertTriangle, FileText, Plus, Trash2, Upload, UploadCloud, X } from 'lucide-react';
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

/* PDF, DOCX, and PPTX, matching the /api/upload-internal backend contract. */
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXT = /\.(pdf|docx|pptx)$/i;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* B3: the LEFT "Add reference" upload supporting batch PDF uploads. Unlike
   ContractUploadModal (which runs the middle compliance pipeline), this POSTs
   PDFs directly to /api/upload-internal with report_id so they land in this
   workspace's reference base. */
export default function InternalRefUploadModal({ onClose, reportId, onUploaded, initialFiles }: InternalRefUploadModalProps) {
  const { startReferenceUpload } = useContractUpload();
  const t = useStrings();
  const [files, setFiles] = useState<File[]>(() =>
    (initialFiles ?? []).filter((f) => ALLOWED_EXT.test(f.name) && f.size <= MAX_FILE_BYTES)
  );
  const [dragOver, setDragOver] = useState(false);
  const [err, setErr] = useState<Msg | null>(null);
  const [checkingDups, setCheckingDups] = useState(false);
  const [duplicateNames, setDuplicateNames] = useState<string[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(true, onClose, dialogRef);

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
      </div>
    </div>
  );
}
