import { useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
  Scale,
  Sparkles,
  X,
} from 'lucide-react';
import type { EditorRecommendation } from './recommendationMatcher';

export interface EditorRecommendationCardProps {
  recommendation: EditorRecommendation;
  isActive: boolean;
  isGeneratingAi: boolean;
  disabled?: boolean;
  onSelect: (id: string) => void;
  onTextChange: (id: string, newText: string) => void;
  onAiRefine: (id: string) => void;
  onApply: (id: string) => void;
  onDismiss: (id: string) => void;
}

export default function EditorRecommendationCard({
  recommendation,
  isActive,
  isGeneratingAi,
  disabled = false,
  onSelect,
  onTextChange,
  onAiRefine,
  onApply,
  onDismiss,
}: EditorRecommendationCardProps) {
  const [showOriginal, setShowOriginal] = useState(true);

  const isFatal = recommendation.status === 'FATAL';
  const isApplied = recommendation.state === 'applied';
  const isDismissed = recommendation.state === 'dismissed';

  return (
    <div
      className={
        'ed-rec-card' +
        (isActive ? ' ed-rec-card--active' : '') +
        (isFatal ? ' ed-rec-card--fatal' : ' ed-rec-card--beresiko') +
        (isApplied ? ' ed-rec-card--applied' : '') +
        (isDismissed ? ' ed-rec-card--dismissed' : '')
      }
      onClick={() => onSelect(recommendation.id)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect(recommendation.id);
        }
      }}
      tabIndex={0}
      role="group"
      aria-label={`${recommendation.status}: ${recommendation.pasal}`}
    >
      {/* Header: Severity Badge, Title & Regulation */}
      <div className="ed-rec-head">
        <div className="ed-rec-title-wrap">
          <span className="ed-rec-icon" aria-hidden="true">
            {isFatal ? <AlertOctagon size={15} /> : <AlertTriangle size={15} />}
          </span>
          <strong className="ed-rec-title" title={recommendation.pasal}>
            {recommendation.pasal}
          </strong>
        </div>
        <span className={'ed-rec-badge ed-rec-badge--' + recommendation.status.toLowerCase()}>
          {recommendation.status}
        </span>
      </div>

      {recommendation.regulation && (
        <div className="ed-rec-reg">
          <Scale size={12} aria-hidden="true" />
          <span>{recommendation.regulation}</span>
        </div>
      )}

      {/* Explanation of Legal Risk */}
      {recommendation.explanation && (
        <p className="ed-rec-explanation">{recommendation.explanation}</p>
      )}

      {/* Current Highlighted Text in Document */}
      <div className="ed-rec-section">
        <button
          type="button"
          className="ed-rec-section-toggle"
          onClick={(e) => {
            e.stopPropagation();
            setShowOriginal((o) => !o);
          }}
        >
          <span className="ed-rec-label">Teks Saat Ini (Tersorot)</span>
          {showOriginal ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        {showOriginal && (
          <div
            className="ed-rec-orig-box"
            role="button"
            tabIndex={0}
            title="Klik untuk melihat teks di dokumen"
            onClick={(e) => {
              e.stopPropagation();
              onSelect(recommendation.id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onSelect(recommendation.id);
              }
            }}
          >
            <p className="ed-rec-orig-text">“{recommendation.originalText}”</p>
            <span className="ed-rec-orig-pin">
              <ExternalLink size={11} aria-hidden="true" /> Sorot di Dokumen
            </span>
          </div>
        )}
      </div>

      {/* Recommended Revision Textarea */}
      {!isApplied && !isDismissed && (
        <div className="ed-rec-section">
          <div className="ed-rec-label-row">
            <span className="ed-rec-label">Usulan Klausul Revisi</span>
            <button
              type="button"
              className="ed-rec-ai-btn"
              disabled={disabled || isGeneratingAi}
              title="Tulis ulang klausul dengan bantuan AI"
              onClick={(e) => {
                e.stopPropagation();
                onAiRefine(recommendation.id);
              }}
            >
              {isGeneratingAi ? (
                <>
                  <Loader2 size={11} className="animate-spin" />
                  <span>Memproses AI...</span>
                </>
              ) : (
                <>
                  <Sparkles size={11} />
                  <span>Sempurnakan AI</span>
                </>
              )}
            </button>
          </div>

          <textarea
            className="ed-rec-textarea"
            rows={4}
            value={recommendation.suggestedRevision}
            disabled={disabled}
            placeholder="Tuliskan draf klausul perbaikan..."
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => onTextChange(recommendation.id, e.target.value)}
          />
        </div>
      )}

      {/* Card Actions: Apply or Dismiss */}
      {isApplied ? (
        <div className="ed-rec-resolved-state ed-rec-resolved-state--applied">
          <CheckCircle2 size={14} className="text-emerald-500" />
          <span>Perubahan telah diterapkan ke dokumen</span>
        </div>
      ) : isDismissed ? (
        <div className="ed-rec-resolved-state ed-rec-resolved-state--dismissed">
          <X size={14} className="text-slate-400" />
          <span>Rekomendasi diabaikan / dibatalkan</span>
        </div>
      ) : (
        <div className="ed-rec-actions">
          <button
            type="button"
            className="ed-rec-btn ed-rec-btn--apply"
            disabled={disabled || !recommendation.suggestedRevision.trim()}
            onClick={(e) => {
              e.stopPropagation();
              onApply(recommendation.id);
            }}
          >
            <Check size={13} aria-hidden="true" />
            <span>Terapkan Perubahan</span>
          </button>
          <button
            type="button"
            className="ed-rec-btn ed-rec-btn--dismiss"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onDismiss(recommendation.id);
            }}
          >
            <X size={13} aria-hidden="true" />
            <span>Abaikan / Batal</span>
          </button>
        </div>
      )}
    </div>
  );
}

