import { useEffect, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight,
  Loader2, MessageSquarePlus, Scale, Sparkles, X,
} from 'lucide-react';
import type { EditorRecommendation } from './recommendationMatcher';
import type { PopoverState } from './useRecommendationPopover';
import { useStrings } from '../../i18n';
import './RecommendationHoverPopover.css';

export function formatRegulationPreview(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/^(Pasal|Article)\s+\d+[\w().-]*\s*\n+/gim, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function formatRegulationHeading(jenis?: string, nomor?: string): string {
  const cleanJenis = (jenis || '').trim();
  const cleanNomor = (nomor || '').trim();
  if (!cleanNomor) return cleanJenis;
  if (!cleanJenis) return cleanNomor;
  const separator = /^\d/.test(cleanNomor) ? ' No. ' : ' — ';
  return `${cleanJenis}${separator}${cleanNomor}`;
}

interface RecommendationHoverPopoverProps {
  popover: PopoverState;
  popoverRef: RefObject<HTMLDivElement | null>;
  recommendations: EditorRecommendation[];
  generatingRecId: string | null;
  disabled?: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onClose: () => void;
  onPin: () => void;
  onStepIdx: (nextIdx: number) => void;
  onDraftAiFix: (recId: string) => Promise<void> | void;
  onTextChange: (recId: string, newText: string) => void;
  onApplyFix: (recId: string) => void;
  onDiscardDraft: (recId: string) => void;
  onEscalateToComment: (rec: EditorRecommendation) => void;
  onJumpToPanel: (recId: string) => void;
}

export default function RecommendationHoverPopover({
  popover,
  popoverRef,
  recommendations,
  generatingRecId,
  disabled = false,
  onMouseEnter,
  onMouseLeave,
  onClose,
  onPin,
  onStepIdx,
  onDraftAiFix,
  onTextChange,
  onApplyFix,
  onDiscardDraft,
  onEscalateToComment,
  onJumpToPanel,
}: RecommendationHoverPopoverProps) {
  const t = useStrings();
  const [statuteIdx, setStatuteIdx] = useState(0);
  const [isStatuteExpanded, setIsStatuteExpanded] = useState(false);

  const activeRecId = popover.recIds[popover.activeIdx] ?? popover.recIds[0];
  const rec = recommendations.find((r) => r.id === activeRecId);

  useEffect(() => {
    setStatuteIdx(0);
    setIsStatuteExpanded(false);
  }, [activeRecId]);

  if (!rec) return null;

  const statutes = rec.supportingRegulations ?? [];
  const activeStatute = statutes[statuteIdx] ?? statutes[0];
  const isGenerating = generatingRecId === rec.id;
  const severityCls = rec.status === 'FATAL' ? 'rec-citation-badge--fatal' : 'rec-citation-badge--beresiko';
  const citationLabel = rec.regulation || t.edPopoverGeneral;

  return createPortal(
    <div
      ref={popoverRef}
      className={`rec-hover-popover${popover.isPinned ? '' : ' is-compact'}`}
      role="dialog"
      aria-label={citationLabel}
      style={{ top: popover.position.top, left: popover.position.left }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onClick={!popover.isPinned ? onPin : undefined}
    >
      <div className="rec-popover-header">
        <div className="rec-popover-header-left">
          <span className={`rec-citation-badge ${severityCls}`}>
            <Scale size={11} aria-hidden="true" />
            <span>{citationLabel}</span>
          </span>
        </div>

        <div className="rec-popover-header-right">
          {popover.recIds.length > 1 && (
            popover.isPinned ? (
              <>
                <button
                  type="button"
                  className="rec-stepper-btn"
                  onClick={() => onStepIdx(popover.activeIdx - 1)}
                  aria-label="Previous finding"
                >
                  <ChevronLeft size={13} />
                </button>
                <span className="rec-stepper-count">
                  {popover.activeIdx + 1}/{popover.recIds.length}
                </span>
                <button
                  type="button"
                  className="rec-stepper-btn"
                  onClick={() => onStepIdx(popover.activeIdx + 1)}
                  aria-label="Next finding"
                >
                  <ChevronRight size={13} />
                </button>
              </>
            ) : (
              <span className="rec-stepper-count">
                {popover.activeIdx + 1}/{popover.recIds.length}
              </span>
            )
          )}
          {popover.isPinned && (
            <button
              type="button"
              className="rec-close-btn"
              onClick={onClose}
              aria-label={t.edPopoverClose}
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {rec.explanation && (
        <p className="rec-popover-explanation">{rec.explanation}</p>
      )}

      {!popover.isPinned ? (
        <div className="rec-compact-hint">
          <span>{t.edPopoverClickToInspect}</span>
          <ArrowUpRight size={12} aria-hidden="true" />
        </div>
      ) : (
        <>
          {statutes.length > 0 && activeStatute && (
            <div className="rec-section-divider">
              <button
                type="button"
                className="rec-statute-toggle"
                aria-expanded={isStatuteExpanded}
                onClick={() => setIsStatuteExpanded((v) => !v)}
              >
                {isStatuteExpanded ? (
                  <ChevronDown size={13} aria-hidden="true" />
                ) : (
                  <ChevronRight size={13} aria-hidden="true" />
                )}
                <span className="rec-statute-heading">
                  {formatRegulationHeading(activeStatute.jenis, activeStatute.nomor)}
                </span>
                {activeStatute.sektor && (
                  <span className="rec-sektor-pill">{activeStatute.sektor}</span>
                )}
              </button>

              {isStatuteExpanded && (
                <div className="rec-statute-body">
                  {statutes.length > 1 && (
                    <div className="rec-statute-tabs">
                      {statutes.map((_, i) => (
                        <button
                          key={i}
                          type="button"
                          className={`rec-statute-tab${i === statuteIdx ? ' is-active' : ''}`}
                          onClick={() => setStatuteIdx(i)}
                        >
                          {i + 1}
                        </button>
                      ))}
                    </div>
                  )}
                  <p className="rec-statute-prose">
                    {formatRegulationPreview(activeStatute.teks)}
                  </p>
                </div>
              )}
            </div>
          )}

          {rec.advisoryNote && (
            <div className="rec-section-divider">
              <div className="rec-advisory-section">
                <span className="rec-section-label">{t.edPopoverAdvisoryNote}</span>
                <p className="rec-advisory-text">{rec.advisoryNote}</p>
              </div>
            </div>
          )}

          {rec.aiDrafted && (
            <div className="rec-section-divider">
              <div className="rec-revision-label">
                <Sparkles size={12} aria-hidden="true" />
                <span>{t.edPopoverSuggestedRevision}</span>
              </div>
              <textarea
                className="rec-revision-textarea"
                value={rec.suggestedRevision}
                onChange={(e) => onTextChange(rec.id, e.target.value)}
                disabled={disabled}
              />
              <div className="rec-revision-actions">
                <button
                  type="button"
                  className="rec-btn-secondary"
                  onClick={() => onDiscardDraft(rec.id)}
                >
                  {t.edPopoverDiscard}
                </button>
                <button
                  type="button"
                  className="rec-primary-ai-btn rec-primary-ai-btn--inline"
                  disabled={disabled}
                  onClick={() => {
                    onApplyFix(rec.id);
                    onClose();
                  }}
                >
                  <Check size={12} aria-hidden="true" />
                  <span>{t.edPopoverReplaceClause}</span>
                </button>
              </div>
            </div>
          )}

          <div className="rec-popover-actions">
            <button
              type="button"
              className="rec-primary-ai-btn"
              disabled={disabled || isGenerating}
              onClick={() => {
                onPin();
                void onDraftAiFix(rec.id);
              }}
            >
              {isGenerating ? (
                <Loader2 size={12} className="spin" aria-hidden="true" />
              ) : (
                <Sparkles size={12} aria-hidden="true" />
              )}
              <span>{isGenerating ? t.edPopoverDraftingFix : t.edPopoverDraftFixAi}</span>
            </button>

            <button
              type="button"
              className="rec-icon-action-btn"
              disabled={disabled}
              title={t.edPopoverDiscuss}
              aria-label={t.edPopoverDiscuss}
              onClick={() => {
                onEscalateToComment(rec);
                onClose();
              }}
            >
              <MessageSquarePlus size={14} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="rec-icon-action-btn"
              title={t.edPopoverViewInPanel}
              aria-label={t.edPopoverViewInPanel}
              onClick={() => {
                onJumpToPanel(rec.id);
                onClose();
              }}
            >
              <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
