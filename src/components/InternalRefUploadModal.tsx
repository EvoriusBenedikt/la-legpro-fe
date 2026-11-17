import { useRef, useState } from 'react';
import { FileText, Plus, Trash2, Upload, UploadCloud, X } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useStrings, fill, msg, type Msg } from '../i18n';
import api from '../services/api';
import { apiErrorMsg } from '../apiErrors';

interface InternalRefUploadModalProps {
  /** Close the modal (close button, overlay click, Escape) */
  onClose: () => void;
  /** Current workspace (notebook) the reference is scoped to. */
  reportId: string;
  /** Parent refetches the LEFT reference list on success. */
  onUploaded: () => void;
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
export default function InternalRefUploadModal({ onClose, reportId, onUploaded }: InternalRefUploadModalProps) {
  const t = useStrings();
  const [files, setFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [err, setErr] = useState<Msg | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(true, busy ? () => undefined : onClose, dialogRef);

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
    if (!files.length || busy) return;
    setBusy(true);
    setErr(null);

    let successCount = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        setProgressText(`${i + 1}/${files.length}: ${f.name}`);
        const form = new FormData();
        form.append('file', f);
        form.append('report_id', reportId);
        await api.post('/api/upload-internal', form);
        successCount++;
      }
      onUploaded();
      onClose();
    } catch (e) {
      if (successCount > 0) {
        onUploaded();
      }
      setErr(apiErrorMsg(e, 'nbRefUploadError'));
    } finally {
      setBusy(false);
      setProgressText(null);
    }
  };

  const submitLabel = busy
    ? (progressText || t.nbRefUploadBusy)
    : files.length > 1
      ? `${t.nbRefUploadCta} (${files.length})`
      : t.nbRefUploadCta;

  return (
    <div
      className="upload-modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}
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
          <button className="upload-modal-close" onClick={onClose} aria-label={t.cuClose} disabled={busy}>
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
          disabled={busy}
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
            disabled={busy}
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
              <button type="button" className="upload-batch-clear-btn" onClick={clearFiles} disabled={busy}>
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
                    disabled={busy}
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
              disabled={busy}
            >
              <Plus size={14} aria-hidden="true" /> {t.cuBatchAddMore}
            </button>
          </div>
        )}

        {err && <p className="upload-file-error" role="alert">{msg(t, err)}</p>}

        <div className="upload-modal-actions">
          <button className="btn-modal-secondary" onClick={onClose} disabled={busy}>{t.cuCancel}</button>
          <button className="upload-btn" onClick={handleSubmit} disabled={files.length === 0 || busy}>
            <Upload size={18} />
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
