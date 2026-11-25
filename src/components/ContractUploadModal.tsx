import { useEffect, useState, useRef } from 'react';
import { Check, FileText, Loader2, Plus, Sparkles, Trash2, Upload, UploadCloud, X } from 'lucide-react';
import api from '../services/api';
import { useContractUpload } from '../hooks/useContractUpload';
import type { PihakKita } from '../hooks/useContractUpload';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useStrings, fill, msg, type Msg } from '../i18n';

interface RecommendedPlaybookCategory {
  category: string;
  count: number;
  recommended: boolean;
  always_applied: boolean;
  reason: string;
}

interface ContractUploadModalProps {
  /** Close the modal (close button, overlay click, Escape) */
  onClose: () => void;
  /** Grouped notebooks: when the modal is opened from inside a notebook,
      the new document joins THAT notebook's document list instead of
      rooting a separate one. Undefined = a fresh top-level contract. */
  notebookId?: string;
}

/* Mirrors the BE limit (PRODUCT.md: PDF/DOCX/XLSX/PPTX/images ≤ 50 MB).
   Checked on pick AND drop — the accept attribute only filters the picker,
   so a dragged 400 MB zip used to fail minutes later as a transient toast
   (critique P1, error prevention). */
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const ALLOWED_EXT = /\.(pdf|docx|xlsx|pptx|jpe?g|png|txt)$/i;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* Upload flow supporting batch and single document uploads. Submitting hands
   the batch of files to the ContractUploadContext worker queue, which runs
   analyze → save-to-history sequentially in the background — surviving route
   changes and updating the workspace list as each finishes. */
export default function ContractUploadModal({ onClose, notebookId }: ContractUploadModalProps) {
  const { startBatchUpload } = useContractUpload();
  const t = useStrings();
  const [files, setFiles] = useState<File[]>([]);
  const [useOCR, setUseOCR] = useState(false);
  /* Whose side the plus/minus scoring is for (2026-11-11). Defaults to the
     first party; the user can flip it per upload, which is also how they
     change sides later (re-upload). */
  const [pihakKita, setPihakKita] = useState<PihakKita>('pertama');
  const [peranKita, setPeranKita] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [fileError, setFileError] = useState<Msg | null>(null);
  const [recommendedCats, setRecommendedCats] = useState<RecommendedPlaybookCategory[]>([]);
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [playbookLoading, setPlaybookLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogA11y(true, onClose, dialogRef);

  const firstFile = files[0] || null;
  useEffect(() => {
    if (!firstFile) {
      setRecommendedCats([]);
      setSelectedCats([]);
      setPlaybookLoading(false);
      return;
    }
    const controller = new AbortController();
    setPlaybookLoading(true);
    const fd = new FormData();
    fd.append('file', firstFile);
    if (notebookId) fd.append('workspace_id', notebookId);

    api.post('/api/custom-rules/recommend-categories', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      signal: controller.signal,
    })
      .then((res) => {
        const list: RecommendedPlaybookCategory[] = Array.isArray(res.data?.categories)
          ? res.data.categories
          : [];
        setRecommendedCats(list);
        setSelectedCats(
          list.filter((c) => c.always_applied || c.recommended).map((c) => c.category)
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRecommendedCats([]);
          setSelectedCats([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setPlaybookLoading(false);
      });

    return () => controller.abort();
  }, [firstFile, notebookId]);

  const togglePlaybookCat = (cat: RecommendedPlaybookCategory) => {
    if (cat.always_applied) return;
    setSelectedCats((prev) =>
      prev.includes(cat.category)
        ? prev.filter((c) => c !== cat.category)
        : [...prev, cat.category]
    );
  };

  const acceptFiles = (candidates: FileList | File[]) => {
    const list = Array.from(candidates);
    if (!list.length) return;

    let rejectedFormat = false;
    let rejectedSize: number | null = null;
    const accepted: File[] = [];

    list.forEach((candidate) => {
      if (!ALLOWED_EXT.test(candidate.name)) {
        rejectedFormat = true;
        return;
      }
      if (candidate.size > MAX_FILE_BYTES) {
        rejectedSize = Math.max(1, Math.round(candidate.size / (1024 * 1024)));
        return;
      }
      accepted.push(candidate);
    });

    if (rejectedFormat) {
      setFileError({ key: 'cuErrFormat' });
    } else if (rejectedSize !== null) {
      setFileError({ key: 'cuErrSize', params: { mb: rejectedSize } });
    } else {
      setFileError(null);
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
    if (files.length <= 1) setFileError(null);
  };

  const clearFiles = () => {
    setFiles([]);
    setFileError(null);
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

  const handleSubmit = () => {
    if (!files.length) return;
    startBatchUpload(files, useOCR, notebookId, {
      pihak: pihakKita,
      peran: peranKita || null,
      playbookCategories: recommendedCats.length > 0 ? selectedCats : null,
    });
    onClose();
  };

  const submitLabel =
    files.length > 1
      ? fill(t.cuBatchSubmit, { n: files.length })
      : t.cuTitle;

  return (
    <div
      className="upload-modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contract-upload-modal-title"
        ref={dialogRef}
        tabIndex={-1}
      >
        <div className="upload-modal-header">
          <h3 id="contract-upload-modal-title">{t.cuTitle}</h3>
          <button className="upload-modal-close" onClick={onClose} aria-label={t.cuClose}>
            <X size={18} />
          </button>
        </div>
        <p className="upload-modal-subtitle">
          {t.cuSubtitle}
        </p>

        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept=".pdf,.docx,.xlsx,.pptx,image/jpeg,image/png,text/plain"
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
            <span className="upload-box-title">{t.cuBoxTitle}</span>
            <span className="upload-box-hint">{t.cuBoxHint}</span>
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

        {fileError && <p className="upload-file-error" role="alert">{msg(t, fileError)}</p>}

        {/* Whose side we score pluses/minuses for. A position, not a name:
            the literal parties are only known after the backend metadata pass. */}
        <fieldset className="upload-party">
          <legend className="upload-party-legend">{t.cuPartyLegend}</legend>
          <div className="upload-party-options">
            <label className="upload-party-option">
              <input
                type="radio"
                name="pihak-kita"
                checked={pihakKita === 'pertama'}
                onChange={() => setPihakKita('pertama')}
              />
              <span>{t.cuPartyFirst}</span>
            </label>
            <label className="upload-party-option">
              <input
                type="radio"
                name="pihak-kita"
                checked={pihakKita === 'kedua'}
                onChange={() => setPihakKita('kedua')}
              />
              <span>{t.cuPartySecond}</span>
            </label>
            <label className="upload-party-role">
              <span>{t.cuPeranLabel}</span>
              <select
                value={peranKita}
                onChange={(e) => setPeranKita(e.target.value)}
              >
                <option value="">{t.cuPeranNone}</option>
                <option value="Penyedia">{t.peranPenyedia}</option>
                <option value="Pelanggan">{t.peranPelanggan}</option>
                <option value="Pemberi Kerja">{t.peranPemberiKerja}</option>
                <option value="Penerima Kerja">{t.peranPenerimaKerja}</option>
              </select>
            </label>
          </div>
          <p className="upload-party-note">{t.cuPartyNote}</p>
        </fieldset>

        {(playbookLoading || recommendedCats.length > 0) && (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '10px',
              border: '1px solid var(--border-color, rgba(148,163,184,0.28))',
              background: 'var(--bg-element, rgba(37,99,235,0.03))',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 650 }}>
                <Sparkles size={14} style={{ color: '#7c3aed' }} />
                Playbook Rules to Apply
              </span>
              {playbookLoading && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.74rem', color: 'var(--text-secondary, #64748b)' }}>
                  <Loader2 size={12} className="animate-spin" />
                  Recommending relevant categories...
                </span>
              )}
            </div>

            {!playbookLoading && recommendedCats.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {recommendedCats.map((cat) => {
                  const isSelected = cat.always_applied || selectedCats.includes(cat.category);
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      onClick={() => togglePlaybookCat(cat)}
                      title={cat.reason}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 10px',
                        borderRadius: '999px',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        cursor: cat.always_applied ? 'default' : 'pointer',
                        border: isSelected
                          ? '1px solid rgba(124, 58, 237, 0.45)'
                          : '1px solid var(--border-color, rgba(148,163,184,0.35))',
                        background: isSelected
                          ? 'rgba(124, 58, 237, 0.12)'
                          : 'transparent',
                        color: isSelected
                          ? '#7c3aed'
                          : 'var(--text-secondary, #64748b)',
                      }}
                    >
                      {isSelected && <Check size={12} />}
                      <span>{cat.category}</span>
                      <span style={{ opacity: 0.72 }}>({cat.count})</span>
                      {cat.always_applied ? (
                        <span style={{ fontSize: '0.66rem', opacity: 0.8 }}>· Always</span>
                      ) : cat.recommended ? (
                        <Sparkles size={10} aria-label="AI recommended" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <label className="ocr-row">
          <input
            type="checkbox"
            checked={useOCR}
            onChange={(e) => setUseOCR(e.target.checked)}
          />
          <span>{t.cuOcr}</span>
        </label>

        <div className="upload-modal-note">
          <p>{t.cuNote}</p>
        </div>

        <div className="upload-modal-actions">
          <button className="btn-modal-secondary" onClick={onClose}>{t.cuCancel}</button>
          <button
            className="upload-btn"
            onClick={handleSubmit}
            disabled={files.length === 0}
          >
            <Upload size={18} />
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
