import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FileText, Loader2, RefreshCw, X } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import './ExportSummaryModal.css';

interface ExportSummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportId: string;
  docId: string;
  filename: string;
  defaultLocale?: string;
}

const SECTION_OPTIONS = [
  { id: 1, en: '1. Document Overview & Metadata', idLabel: '1. Ringkasan & Metadata Dokumen' },
  { id: 2, en: '2. Parties, Rights & Signatories', idLabel: '2. Para Pihak, Hak & Penandatangan' },
  { id: 3, en: '3. Executive Summary', idLabel: '3. Ringkasan Eksekutif' },
  { id: 4, en: '4. Clause-by-Clause Matrix', idLabel: '4. Matriks Klausul & Kutipan' },
  { id: 5, en: '5. Risk Summary & Missing Clauses', idLabel: '5. Ringkasan Risiko & Klausul Hilang' },
  { id: 6, en: '6. Deadlines & Milestones', idLabel: '6. Tenggat Waktu & Milestone' },
  { id: 7, en: '7. Next Steps & Sign-off Checklist', idLabel: '7. Langkah Selanjutnya & Daftar Periksa' },
];

export default function ExportSummaryModal({
  isOpen,
  onClose,
  reportId,
  docId,
  filename,
  defaultLocale = 'id',
}: ExportSummaryModalProps) {
  const { user } = useAuth();
  const [language, setLanguage] = useState<'id' | 'en'>(defaultLocale.startsWith('en') ? 'en' : 'id');
  const [includeSections, setIncludeSections] = useState<number[]>([1, 2, 3, 4, 5, 6, 7]);
  const [preparedBy, setPreparedBy] = useState<string>(user?.username || '');
  const [reviewerName, setReviewerName] = useState<string>('');
  const [forceRegenerate, setForceRegenerate] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [stepIdx, setStepIdx] = useState<0 | 1 | 2>(0);
  const [staleAvailable, setStaleAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setGenerating(false);
      setStepIdx(0);
      setStaleAvailable(false);
      if (!preparedBy && user?.username) {
        setPreparedBy(user.username);
      }
    }
  }, [isOpen, user?.username, preparedBy]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, generating, onClose]);

  if (!isOpen) return null;

  const isIndo = language === 'id';

  const toggleSection = (secId: number) => {
    setIncludeSections((prev) =>
      prev.includes(secId) ? prev.filter((x) => x !== secId) : [...prev, secId].sort((a, b) => a - b),
    );
  };

  const handleGenerate = async () => {
    if (generating || includeSections.length === 0) return;
    setGenerating(true);
    setError(null);
    setStepIdx(0);

    try {
      const startRes = await api.post(
        `/api/workspaces/${encodeURIComponent(reportId)}/documents/${encodeURIComponent(docId)}/summary-report`,
        { language, force_regenerate: forceRegenerate },
      );

      const summaryId: string = startRes.data.summary_id;
      let status: string = startRes.data.status;

      if (status !== 'ready') {
        const deadline = Date.now() + 120_000;
        let polls = 0;
        while (status === 'generating' && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 1200));
          polls += 1;
          setStepIdx(polls >= 3 ? 1 : 0);
          const pollRes = await api.get(
            `/api/workspaces/${encodeURIComponent(reportId)}/documents/${encodeURIComponent(docId)}/summary-report/${encodeURIComponent(summaryId)}`,
          );
          status = pollRes.data.status;
          if (pollRes.data.stale_available) {
            setStaleAvailable(true);
          }
          if (status === 'failed') {
            throw new Error(pollRes.data.error_message || 'Summary generation failed.');
          }
        }
        if (status !== 'ready') {
          throw new Error(isIndo ? 'Waktu pembuatan ringkasan habis. Silakan coba lagi.' : 'Summary generation timed out. Please try again.');
        }
      }

      setStepIdx(2);
      const pdfRes = await api.post(
        `/api/workspaces/${encodeURIComponent(reportId)}/documents/${encodeURIComponent(docId)}/summary-report/${encodeURIComponent(summaryId)}/pdf`,
        {
          include_sections: includeSections,
          prepared_by: preparedBy.trim() || null,
          reviewer_name: reviewerName.trim() || null,
        },
        { responseType: 'blob' },
      );

      const blob = new Blob([pdfRes.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const baseName = filename.replace(/\.[^/.]+$/, '');
      a.href = url;
      a.download = `${baseName}_Summary_Report.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setForceRegenerate(false);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } }; message?: string })?.response?.data?.detail ||
        (err as { message?: string })?.message ||
        (isIndo ? 'Gagal membuat ringkasan PDF.' : 'Failed to generate summary PDF.');
      setError(msg);
    } finally {
      setGenerating(false);
    }
  };

  const stepLabels = isIndo
    ? ['Mengompilasi klausul & kutipan…', 'Mengekstrak pihak & tenggat waktu…', 'Merender PDF…']
    : ['Compiling clauses & citations…', 'Extracting parties & deadlines…', 'Rendering PDF…'];

  return createPortal(
    <div className="esm-backdrop" role="dialog" aria-modal="true" aria-labelledby="esm-title" onClick={() => !generating && onClose()}>
      <div className="esm-card" onClick={(e) => e.stopPropagation()}>
        <div className="esm-header">
          <div className="esm-title-wrap">
            <span className="esm-icon"><FileText size={16} aria-hidden="true" /></span>
            <div>
              <h3 id="esm-title">{isIndo ? 'Ekspor Ringkasan Eksekutif PDF' : 'Export Executive Summary PDF'}</h3>
              <p className="esm-subtitle" title={filename}>{filename}</p>
            </div>
          </div>
          <button type="button" className="esm-close" onClick={onClose} disabled={generating} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="esm-body">
          {staleAvailable && (
            <div className="esm-stale-banner">
              <span>{isIndo ? 'Analisis terbaru tersedia — centang buat ulang untuk memperbarui ringkasan.' : 'Updated analysis available — regenerate summary to refresh.'}</span>
            </div>
          )}

          <div className="esm-field">
            <label>{isIndo ? 'Bahasa Laporan' : 'Report Language'}</label>
            <div className="esm-lang-toggle" role="group" aria-label="Report language">
              <button type="button" className={language === 'id' ? 'is-active' : ''} onClick={() => setLanguage('id')} disabled={generating}>
                Bahasa Indonesia
              </button>
              <button type="button" className={language === 'en' ? 'is-active' : ''} onClick={() => setLanguage('en')} disabled={generating}>
                English
              </button>
            </div>
          </div>

          <div className="esm-field">
            <label>{isIndo ? 'Bagian yang Disertakan' : 'Included Sections'}</label>
            <div className="esm-sections">
              {SECTION_OPTIONS.map((sec) => {
                const checked = includeSections.includes(sec.id);
                return (
                  <label key={sec.id} className={`esm-check-row ${checked ? 'is-checked' : ''}`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSection(sec.id)}
                      disabled={generating}
                    />
                    <span>{isIndo ? sec.idLabel : sec.en}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="esm-grid-2">
            <div className="esm-field">
              <label htmlFor="esm-prepared-by">{isIndo ? 'Disusun oleh' : 'Prepared by'}</label>
              <input
                id="esm-prepared-by"
                type="text"
                value={preparedBy}
                onChange={(e) => setPreparedBy(e.target.value)}
                placeholder={isIndo ? 'Nama penyusun' : 'Legal counsel name'}
                disabled={generating}
              />
            </div>
            <div className="esm-field">
              <label htmlFor="esm-reviewer">{isIndo ? 'Peninjau / Kepala Dept.' : 'Approver / Dept. Head'}</label>
              <input
                id="esm-reviewer"
                type="text"
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
                placeholder={isIndo ? 'Opsional' : 'Optional'}
                disabled={generating}
              />
            </div>
          </div>

          <label className="esm-regen-toggle">
            <input
              type="checkbox"
              checked={forceRegenerate}
              onChange={(e) => setForceRegenerate(e.target.checked)}
              disabled={generating}
            />
            <RefreshCw size={12} aria-hidden="true" />
            <span>{isIndo ? 'Buat ulang ringkasan AI (abaikan cache)' : 'Regenerate AI summary (bypass cache)'}</span>
          </label>

          {generating && (
            <div className="esm-progress" aria-live="polite">
              {stepLabels.map((lbl, idx) => {
                const done = idx < stepIdx;
                const active = idx === stepIdx;
                return (
                  <div key={lbl} className={`esm-step ${done ? 'is-done' : active ? 'is-active' : ''}`}>
                    {done ? <Check size={13} /> : active ? <Loader2 size={13} className="esm-spin" /> : <span className="esm-dot" />}
                    <span>{lbl}</span>
                  </div>
                );
              })}
            </div>
          )}

          {error && <div className="esm-error" role="alert">{error}</div>}
        </div>

        <div className="esm-footer">
          <button type="button" className="esm-btn esm-btn--ghost" onClick={onClose} disabled={generating}>
            {isIndo ? 'Batal' : 'Cancel'}
          </button>
          <button
            type="button"
            className="esm-btn esm-btn--primary"
            onClick={() => void handleGenerate()}
            disabled={generating || includeSections.length === 0}
          >
            {generating ? <Loader2 size={14} className="esm-spin" /> : <FileText size={14} />}
            <span>{isIndo ? 'Buat & Unduh PDF' : 'Generate & Download PDF'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
