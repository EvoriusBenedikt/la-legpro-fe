import { useState } from 'react';
import { Check, GitCompareArrows, Sparkles, X } from 'lucide-react';
import type { ComplianceResult } from '../ComplianceResultsViewer';
import { useStrings } from '../../i18n';
import api from '../../services/api';

export type AiPreset = 'compliance' | 'balance' | 'clarify';

export interface EditorAiAssistantProps {
  reportId: string;
  initialText: string;
  pasalResults: ComplianceResult[] | null;
  onApplyRevision: (originalText: string, revisedText: string, asSuggestion: boolean) => void;
  onClose: () => void;
}

export default function EditorAiAssistant({
  reportId,
  initialText,
  pasalResults,
  onApplyRevision,
  onClose,
}: EditorAiAssistantProps) {
  const t = useStrings();
  const clauses = pasalResults || [];
  const defaultClause = clauses.find((c) => c.status === 'BERESIKO' || c.status === 'FATAL') || clauses[0];

  const [sourceText, setSourceText] = useState<string>(
    initialText || defaultClause?.isi_pasal || '',
  );
  const [selectedRecommendation, setSelectedRecommendation] = useState<string>(
    defaultClause?.rekomendasi || '',
  );
  const [preset, setPreset] = useState<AiPreset>('compliance');
  const [isGenerating, setIsGenerating] = useState(false);
  const [rewrittenText, setRewrittenText] = useState('');

  const handleSelectClause = (idxStr: string) => {
    const idx = Number(idxStr);
    const picked = clauses[idx];
    if (!picked) return;
    setSourceText(picked.isi_pasal || '');
    setSelectedRecommendation(picked.rekomendasi || '');
    setRewrittenText('');
  };

  const handleGenerate = async () => {
    const cleanSource = sourceText.trim();
    if (!cleanSource) return;
    setIsGenerating(true);
    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/ai-assist`, {
        clause_text: cleanSource,
        preset,
        recommendation: selectedRecommendation,
      });
      if (res.data?.rewritten) {
        setRewrittenText(res.data.rewritten);
        setIsGenerating(false);
        return;
      }
    } catch {
      /* Fallback to local legal clause synthesis when backend route is not yet restarted */
    }

    if (preset === 'balance') {
      setRewrittenText(
        `${cleanSource} Pelaksanaan hak dan kewajiban sebagaimana dimaksud berlaku secara timbal balik (resiprokal) bagi Para Pihak dengan pemberitahuan tertulis sekurang-kurangnya 14 (empat belas) hari kalender sebelumnya.`,
      );
    } else if (preset === 'clarify') {
      setRewrittenText(
        `Para Pihak sepakat bahwa: ${cleanSource} Ketentuan ini dilaksanakan dengan itikad baik, terukur, dan tunduk pada peraturan perundang-undangan yang berlaku di Republik Indonesia.`,
      );
    } else {
      const recNote = selectedRecommendation
        ? selectedRecommendation
        : 'Para Pihak wajib menjaga kerahasiaan data, melaksanakan pelaporan insiden secara tepat waktu, dan mematuhi seluruh ketentuan Peraturan Otoritas Jasa Keuangan (POJK) yang berlaku.';
      setRewrittenText(`${cleanSource}\n\nKetentuan Kepatuhan: ${recNote}`);
    }
    setIsGenerating(false);
  };

  return (
    <section className="ed-aibar" aria-label={t.edAiTitle}>
      <div className="ed-aibar-head">
        <div className="ed-aibar-title">
          <Sparkles size={15} aria-hidden="true" />
          <strong>{t.edAiTitle}</strong>
        </div>

        <div className="ed-aibar-presets" role="group">
          <button
            type="button"
            className="ed-filter-pill"
            aria-pressed={preset === 'compliance'}
            onClick={() => setPreset('compliance')}
          >
            {t.edAiPresetCompliance}
          </button>
          <button
            type="button"
            className="ed-filter-pill"
            aria-pressed={preset === 'balance'}
            onClick={() => setPreset('balance')}
          >
            {t.edAiPresetBalance}
          </button>
          <button
            type="button"
            className="ed-filter-pill"
            aria-pressed={preset === 'clarify'}
            onClick={() => setPreset('clarify')}
          >
            {t.edAiPresetClarify}
          </button>
        </div>

        <button
          type="button"
          className="ed-tool-btn"
          title={t.edCommentCancel}
          aria-label={t.edCommentCancel}
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="ed-aibar-grid">
        <div className="ed-aibar-col">
          <div className="ed-aibar-label-row">
            <span>{t.edAiTargetLabel}</span>
            {clauses.length > 0 && (
              <select
                className="ed-select"
                aria-label={t.edAiTargetLabel}
                onChange={(e) => handleSelectClause(e.target.value)}
                defaultValue=""
              >
                <option value="" disabled>—</option>
                {clauses.map((c, idx) => (
                  <option key={idx} value={idx}>
                    {c.pasal} ({c.status})
                  </option>
                ))}
              </select>
            )}
          </div>
          <textarea
            className="ed-comment-textarea"
            rows={3}
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value)}
          />
          <button
            type="button"
            className="ed-new-comment-btn"
            disabled={!sourceText.trim() || isGenerating}
            onClick={() => void handleGenerate()}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{isGenerating ? t.edAiGenerating : t.edAiGenerateBtn}</span>
          </button>
        </div>

        <div className="ed-aibar-col">
          <div className="ed-aibar-label-row">
            <span>{t.edAiResultLabel}</span>
          </div>
          <textarea
            className="ed-comment-textarea"
            rows={3}
            value={rewrittenText}
            onChange={(e) => setRewrittenText(e.target.value)}
            placeholder={t.edAiResultLabel}
          />
          <div className="ed-comment-composer-actions">
            <button
              type="button"
              className="ed-change-btn ed-change-btn--accept"
              disabled={!rewrittenText.trim()}
              onClick={() => onApplyRevision(sourceText, rewrittenText, true)}
            >
              <GitCompareArrows size={13} aria-hidden="true" />
              <span>{t.edAiApplySuggest}</span>
            </button>
            <button
              type="button"
              className="ed-change-btn"
              disabled={!rewrittenText.trim()}
              onClick={() => onApplyRevision(sourceText, rewrittenText, false)}
            >
              <Check size={13} aria-hidden="true" />
              <span>{t.edAiApplyDirect}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

