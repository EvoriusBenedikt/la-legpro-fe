import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  EyeOff,
  FileWarning,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import api from '../services/api';
import { fill, useStrings } from '../i18n';
import './MissingClausesPanel.css';

export interface MissingClauseGap {
  gap_id: string;
  clause_key?: string;
  clause_title: string;
  clause_title_id?: string;
  category: 'commercial' | 'regulatory' | string;
  severity: 'critical' | 'high' | 'medium' | 'low' | string;
  detection_state: 'missing' | 'vague_incomplete' | string;
  resolution_status: 'open' | 'addressed' | 'dismissed' | string;
  why_dangerous: string;
  advisory_guidance: string;
  recommended_elements: string[];
  suggested_insertion_anchor?: string;
  evidence_excerpt?: string | null;
  dismissed_reason?: string | null;
}

export const CONTRACT_ARCHETYPES = [
  'PKS', 'NDA', 'RESELLER', 'DSA', 'DPA', 'MSA', 'SLA',
  'SOW', 'SPK', 'PO', 'PROCUREMENT', 'MOU', 'ADDENDUM',
  'BAST', 'LICENSE', 'EMPLOYMENT', 'LEASE', 'GENERAL',
] as const;

const ARCHETYPE_DISPLAY: Record<string, { id: string; en: string }> = {
  PKS: { id: 'PKS (Kerja Sama)', en: 'PKS (Cooperation)' },
  PARTNERSHIP: { id: 'PKS (Kerja Sama)', en: 'PKS (Cooperation)' },
  NDA: { id: 'NDA (Kerahasiaan)', en: 'NDA (Confidentiality)' },
  RESELLER: { id: 'Perjanjian Reseller', en: 'Reseller Agreement' },
  DSA: { id: 'DSA (Berbagi Data / Distribusi)', en: 'DSA (Data Sharing / Dist.)' },
  DPA: { id: 'DPA (Pemrosesan Data)', en: 'DPA (Data Processing)' },
  MSA: { id: 'MSA (Kontrak Layanan)', en: 'MSA (Master Service)' },
  SLA: { id: 'SLA (Tingkat Layanan)', en: 'SLA (Service Level)' },
  SOW: { id: 'SOW (Lingkup Pekerjaan)', en: 'SOW (Statement of Work)' },
  SPK: { id: 'SPK (Surat Perintah Kerja)', en: 'SPK (Work Order)' },
  PO: { id: 'PO (Purchase Order)', en: 'PO (Purchase Order)' },
  PROCUREMENT: { id: 'Purchase Agreement / Pengadaan', en: 'Purchase / Procurement' },
  MOU: { id: 'MoU (Nota Kesepahaman)', en: 'MoU / Letter of Intent' },
  ADDENDUM: { id: 'Addendum / Amandemen', en: 'Addendum / Amendment' },
  BAST: { id: 'BAST (Serah Terima)', en: 'BAST (Handover Cert.)' },
  LICENSE: { id: 'Lisensi / SaaS', en: 'License / SaaS' },
  EMPLOYMENT: { id: 'Perjanjian Kerja', en: 'Employment' },
  LEASE: { id: 'Sewa / Properti', en: 'Lease / Property' },
  GENERAL: { id: 'Kontrak Umum', en: 'General Contract' },
};

interface DraftResult {
  draft_id: string;
  draft_en?: string | null;
}

interface MissingClausesPanelProps {
  reportId: string;
  contractType?: string;
  gaps: MissingClauseGap[];
  isBilingual?: boolean;
  canEditDocument?: boolean;
  onGapsChange?: (nextGaps: MissingClauseGap[], nextContractType?: string) => void;
  onInsertClause?: (gap: MissingClauseGap, draftId: string, draftEn?: string | null) => void;
  onDiscussGap?: (gap: MissingClauseGap) => void;
  defaultCollapsed?: boolean;
}

export default function MissingClausesPanel({
  reportId,
  contractType = 'GENERAL',
  gaps,
  isBilingual = false,
  canEditDocument = false,
  onGapsChange,
  onInsertClause,
  onDiscussGap,
  defaultCollapsed = false,
}: MissingClausesPanelProps) {
  const t = useStrings();
  const isIndo = t.gapsBadgeMissing === 'Tidak Ada';

  const [sectionOpen, setSectionOpen] = useState(!defaultCollapsed);
  const [dismissedOpen, setDismissedOpen] = useState(false);
  const [busyGapId, setBusyGapId] = useState<string | null>(null);

  // Per-gap "Draft with AI" inline drawer state
  const [openDrawerGapId, setOpenDrawerGapId] = useState<string | null>(null);
  const [dealTermsByGap, setDealTermsByGap] = useState<Record<string, string>>({});
  const [draftingGapId, setDraftingGapId] = useState<string | null>(null);
  const [draftResultByGap, setDraftResultByGap] = useState<Record<string, DraftResult>>({});
  const [discussedIds, setDiscussedIds] = useState<Record<string, boolean>>({});

  const openGaps = gaps.filter((g) => g.resolution_status !== 'dismissed');
  const dismissedGaps = gaps.filter((g) => g.resolution_status === 'dismissed');
  const activeOpenCount = openGaps.filter((g) => g.resolution_status === 'open').length;

  const normalizedType = (contractType || 'GENERAL').toUpperCase();
  const typeMeta = ARCHETYPE_DISPLAY[normalizedType];
  const typeLabel = typeMeta ? (isIndo ? typeMeta.id : typeMeta.en) : normalizedType;

  const handleStatusUpdate = async (gap: MissingClauseGap, status: 'open' | 'addressed' | 'dismissed') => {
    if (!reportId) return;
    setBusyGapId(gap.gap_id);
    try {
      await api.patch(`/api/contracts/${reportId}/missing-clauses/${gap.gap_id}`, {
        resolution_status: status,
      });
      const updated = gaps.map((g) =>
        g.gap_id === gap.gap_id ? { ...g, resolution_status: status } : g
      );
      onGapsChange?.(updated, contractType);
    } catch {
      // Non-fatal
    } finally {
      setBusyGapId(null);
    }
  };

  const handleGenerateDraft = async (gap: MissingClauseGap) => {
    if (!reportId) return;
    setDraftingGapId(gap.gap_id);
    try {
      const res = await api.post(`/api/contracts/${reportId}/editor/ai-assist`, {
        mode: 'draft_missing_clause',
        clause_title: isIndo && gap.clause_title_id ? gap.clause_title_id : gap.clause_title,
        advisory_guidance: gap.advisory_guidance,
        recommended_elements: gap.recommended_elements,
        user_deal_terms: dealTermsByGap[gap.gap_id] || '',
        is_bilingual: isBilingual,
      });
      const draftId = String(res.data?.draft_id || res.data?.rewritten || '').trim();
      const draftEn = res.data?.draft_en ? String(res.data.draft_en).trim() : null;
      if (draftId) {
        setDraftResultByGap((prev) => ({
          ...prev,
          [gap.gap_id]: { draft_id: draftId, draft_en: draftEn },
        }));
      }
    } catch {
      // Ignore error; user can retry
    } finally {
      setDraftingGapId(null);
    }
  };

  const handleInsertDraft = async (gap: MissingClauseGap) => {
    const draft = draftResultByGap[gap.gap_id];
    if (!draft) return;
    onInsertClause?.(gap, draft.draft_id, draft.draft_en);
    setOpenDrawerGapId(null);
    await handleStatusUpdate(gap, 'addressed');
  };

  const handleDiscuss = async (gap: MissingClauseGap) => {
    if (onDiscussGap) {
      onDiscussGap(gap);
      setDiscussedIds((prev) => ({ ...prev, [gap.gap_id]: true }));
      return;
    }
    if (!reportId) return;
    setBusyGapId(gap.gap_id);
    try {
      const title = isIndo && gap.clause_title_id ? gap.clause_title_id : gap.clause_title;
      await api.post(`/api/contracts/${reportId}/editor/comments`, {
        comment_id: `cmt-gap-${Date.now()}`,
        selected_text: gap.suggested_insertion_anchor || title,
        body: `[${title}] ${gap.why_dangerous} — ${gap.advisory_guidance}`,
      });
      setDiscussedIds((prev) => ({ ...prev, [gap.gap_id]: true }));
    } catch {
      // Non-fatal
    } finally {
      setBusyGapId(null);
    }
  };

  return (
    <section className="mcp-root" aria-label={t.gapsSectionTitle}>
      <div className="mcp-header">
        <button
          type="button"
          className="mcp-toggle-btn"
          onClick={() => setSectionOpen((o) => !o)}
          aria-expanded={sectionOpen}
        >
          {sectionOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <FileWarning size={14} className="mcp-header-icon" aria-hidden="true" />
          <span className="mcp-title">{t.gapsSectionTitle}</span>
          {activeOpenCount > 0 && <span className="mcp-count-badge">{activeOpenCount}</span>}
        </button>

        <div className="mcp-archetype-wrap" title={t.gapsContractTypeLabel}>
          <span className="mcp-archetype-badge" aria-label={t.gapsContractTypeLabel}>
            {typeLabel}
          </span>
        </div>
      </div>

      {sectionOpen && (
        <div className="mcp-body">
          {openGaps.length === 0 ? (
            <div className="mcp-empty">{t.gapsNoneFound}</div>
          ) : (
            <div className="mcp-list">
              {openGaps.map((gap) => {
                const isAddressed = gap.resolution_status === 'addressed';
                const isIncomplete = gap.detection_state === 'vague_incomplete';
                const isDrawerOpen = openDrawerGapId === gap.gap_id;
                const draft = draftResultByGap[gap.gap_id];
                const isDrafting = draftingGapId === gap.gap_id;
                const isBusy = busyGapId === gap.gap_id;
                const title = isIndo && gap.clause_title_id ? gap.clause_title_id : gap.clause_title;

                return (
                  <article
                    key={gap.gap_id}
                    className={`mcp-card ${isAddressed ? 'mcp-card--addressed' : ''}`}
                  >
                    <div className="mcp-card-top">
                      <div className="mcp-badges">
                        <span
                          className={`mcp-badge ${isAddressed
                              ? 'mcp-badge--addressed'
                              : isIncomplete
                                ? 'mcp-badge--incomplete'
                                : 'mcp-badge--missing'
                            }`}
                        >
                          {isAddressed
                            ? t.gapsBadgeAddressed
                            : isIncomplete
                              ? t.gapsBadgeIncomplete
                              : t.gapsBadgeMissing}
                        </span>
                        <span className="mcp-badge mcp-badge--category">
                          {gap.category === 'regulatory' ? t.gapsCategoryRegulatory : t.gapsCategoryCommercial}
                        </span>
                        <span className={`mcp-severity mcp-severity--${gap.severity}`}>
                          {gap.severity.toUpperCase()}
                        </span>
                      </div>
                    </div>

                    <h4 className="mcp-card-title">{title}</h4>
                    <p className="mcp-why">{gap.why_dangerous}</p>

                    {isIncomplete && gap.evidence_excerpt && (
                      <blockquote className="mcp-excerpt">
                        “{gap.evidence_excerpt}”
                      </blockquote>
                    )}

                    <div className="mcp-guidance">
                      <div className="mcp-guidance-label">{t.gapsWhatToInclude}</div>
                      <p className="mcp-guidance-text">{gap.advisory_guidance}</p>
                      {gap.recommended_elements?.length > 0 && (
                        <ul className="mcp-elements">
                          {gap.recommended_elements.map((el, idx) => (
                            <li key={idx}>{el}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {!isAddressed && (
                      <div className="mcp-actions">
                        <button
                          type="button"
                          className="mcp-btn mcp-btn--primary"
                          onClick={() =>
                            setOpenDrawerGapId((cur) => (cur === gap.gap_id ? null : gap.gap_id))
                          }
                        >
                          <Sparkles size={13} aria-hidden="true" />
                          <span>{t.gapsActionDraftAi}</span>
                        </button>

                        <button
                          type="button"
                          className="mcp-btn"
                          disabled={isBusy}
                          onClick={() => handleDiscuss(gap)}
                        >
                          {discussedIds[gap.gap_id] ? (
                            <Check size={13} aria-hidden="true" />
                          ) : (
                            <MessageSquarePlus size={13} aria-hidden="true" />
                          )}
                          <span>{t.gapsActionDiscuss}</span>
                        </button>

                        <button
                          type="button"
                          className="mcp-btn mcp-btn--ghost"
                          disabled={isBusy}
                          onClick={() => handleStatusUpdate(gap, 'dismissed')}
                        >
                          <EyeOff size={13} aria-hidden="true" />
                          <span>{t.gapsActionDismiss}</span>
                        </button>
                      </div>
                    )}

                    {isDrawerOpen && (
                      <div className="mcp-drawer">
                        <label className="mcp-drawer-label" htmlFor={`terms-${gap.gap_id}`}>
                          {t.gapsDraftTermsLabel}
                        </label>
                        <textarea
                          id={`terms-${gap.gap_id}`}
                          className="mcp-drawer-input"
                          rows={2}
                          placeholder={t.gapsDraftTermsPlaceholder}
                          value={dealTermsByGap[gap.gap_id] || ''}
                          onChange={(e) =>
                            setDealTermsByGap((prev) => ({ ...prev, [gap.gap_id]: e.target.value }))
                          }
                        />
                        <div className="mcp-drawer-controls">
                          <button
                            type="button"
                            className="mcp-btn mcp-btn--primary"
                            disabled={isDrafting}
                            onClick={() => handleGenerateDraft(gap)}
                          >
                            <Sparkles size={13} aria-hidden="true" />
                            <span>{isDrafting ? t.gapsDraftGenerating : t.gapsDraftGenerate}</span>
                          </button>
                          <button
                            type="button"
                            className="mcp-btn mcp-btn--ghost"
                            onClick={() => setOpenDrawerGapId(null)}
                          >
                            {t.gapsDraftDiscard}
                          </button>
                        </div>

                        {draft && (
                          <div className="mcp-draft-preview">
                            <div className={draft.draft_en ? 'mcp-draft-bilingual' : ''}>
                              <pre className="mcp-draft-text">{draft.draft_id}</pre>
                              {draft.draft_en && (
                                <pre className="mcp-draft-text">{draft.draft_en}</pre>
                              )}
                            </div>
                            <div className="mcp-drawer-controls">
                              {canEditDocument && onInsertClause && (
                                <button
                                  type="button"
                                  className="mcp-btn mcp-btn--insert"
                                  onClick={() => handleInsertDraft(gap)}
                                >
                                  <Check size={13} aria-hidden="true" />
                                  <span>{t.gapsDraftInsert}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                className="mcp-btn mcp-btn--ghost"
                                onClick={() =>
                                  setDraftResultByGap((prev) => {
                                    const copy = { ...prev };
                                    delete copy[gap.gap_id];
                                    return copy;
                                  })
                                }
                              >
                                {t.gapsDraftDiscard}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {dismissedGaps.length > 0 && (
            <div className="mcp-dismissed-wrap">
              <button
                type="button"
                className="mcp-dismissed-toggle"
                onClick={() => setDismissedOpen((o) => !o)}
              >
                {dismissedOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <span>{fill(t.gapsDismissedGroup, { count: dismissedGaps.length })}</span>
              </button>
              {dismissedOpen && (
                <div className="mcp-dismissed-list">
                  {dismissedGaps.map((gap) => (
                    <div key={gap.gap_id} className="mcp-dismissed-row">
                      <span>{isIndo && gap.clause_title_id ? gap.clause_title_id : gap.clause_title}</span>
                      <button
                        type="button"
                        className="mcp-btn mcp-btn--ghost"
                        disabled={busyGapId === gap.gap_id}
                        onClick={() => handleStatusUpdate(gap, 'open')}
                      >
                        <RotateCcw size={12} aria-hidden="true" />
                        <span>{t.gapsActionRestore}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
