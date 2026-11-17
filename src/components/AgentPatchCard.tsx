import { useState } from 'react';
import {
  ArrowUpRight, CheckCircle2, ChevronDown, ChevronRight,
  Loader2, ShieldCheck, Sparkles, TrendingUp, XCircle,
} from 'lucide-react';
import api from '../services/api';
import { fill, useLocale, useStrings } from '../i18n';
import './AgentPatchCard.css';

export interface AgentToolStep {
  step: number;
  tool: string;
  status: string;
  label_en: string;
  label_id: string;
}

export interface AgentPatchItem {
  patch_id: string;
  citation: string;
  target_clause: string;
  replacement_clause: string;
  rationale: string;
}

export interface AgentActionProposal {
  action_id: string;
  report_id: string;
  status: 'pending' | 'applied' | 'rejected' | 'failed';
  before_score?: number;
  after_score?: number;
  resolved_count?: number;
  remaining_count?: number;
  backup_version_id?: string;
  patches: AgentPatchItem[];
}

interface AgentPatchCardProps {
  toolSteps?: AgentToolStep[];
  proposal?: AgentActionProposal | null;
  onProposalUpdated: (next: AgentActionProposal) => void;
  onOpenEditor?: () => void;
}

export default function AgentPatchCard({
  toolSteps,
  proposal,
  onProposalUpdated,
  onOpenEditor,
}: AgentPatchCardProps) {
  const t = useStrings();
  const locale = useLocale();
  const [stepsOpen, setStepsOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => proposal?.patches.map((p) => p.patch_id) ?? [],
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const togglePatch = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const allSelected =
    Boolean(proposal?.patches.length) && selectedIds.length === proposal!.patches.length;

  const handleToggleAll = () => {
    if (!proposal) return;
    setSelectedIds(allSelected ? [] : proposal.patches.map((p) => p.patch_id));
  };

  const handleExecute = async () => {
    if (!proposal || selectedIds.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await api.post(`/api/chat/actions/${proposal.action_id}/execute`, {
        approved_patch_ids: selectedIds,
      });
      const data = res.data;
      if (data?.updated_html) {
        try {
          localStorage.setItem(`la_editor_draft:${proposal.report_id}`, data.updated_html);
        } catch {
          /* ignore storage quota */
        }
      }
      onProposalUpdated({
        ...proposal,
        status: 'applied',
        before_score: data.before_score,
        after_score: data.after_score,
        resolved_count: data.resolved_count,
        remaining_count: data.remaining_count,
        backup_version_id: data.backup_version_id,
      });
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || 'Failed to apply patches.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!proposal) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await api.post(`/api/chat/actions/${proposal.action_id}/reject`);
      onProposalUpdated({ ...proposal, status: 'rejected' });
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.detail || 'Failed to reject proposal.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {toolSteps && toolSteps.length > 0 && (
        <div className="agent-steps-wrap">
          <button
            type="button"
            className="agent-steps-toggle"
            onClick={() => setStepsOpen((v) => !v)}
          >
            <CheckCircle2 size={13} style={{ color: '#10b981' }} aria-hidden="true" />
            <span>{fill(t.opAgentStepsSummary, { n: toolSteps.length })}</span>
            {stepsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          {stepsOpen && (
            <div className="agent-steps-list">
              {toolSteps.map((s) => (
                <div key={s.step} className="agent-step-row">
                  <CheckCircle2 size={12} style={{ color: '#10b981', flexShrink: 0 }} />
                  <span>{locale === 'en' ? s.label_en : s.label_id}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {proposal && proposal.status === 'rejected' && (
        <div className="agent-rejected-pill">
          <XCircle size={14} aria-hidden="true" />
          <span>{t.opAgentRejected}</span>
        </div>
      )}

      {proposal && proposal.status === 'applied' && (
        <div className="agent-patch-card is-applied">
          <div className="agent-verify-summary">
            <span className="agent-patch-title">
              <ShieldCheck size={16} style={{ color: '#059669' }} aria-hidden="true" />
              {t.opAgentVerifyTitle}
            </span>
            {typeof proposal.before_score === 'number' && typeof proposal.after_score === 'number' && (
              <span className="agent-score-delta">
                <TrendingUp size={13} aria-hidden="true" />
                {Math.round(proposal.before_score)}% → {Math.round(proposal.after_score)}%
                {proposal.after_score > proposal.before_score
                  ? ` (+${Math.round(proposal.after_score - proposal.before_score)}%)`
                  : ''}
              </span>
            )}
          </div>
          <div className="agent-verify-meta">
            {fill(t.opAgentVerifyResolved, { n: proposal.resolved_count ?? 0 })} · {t.opAgentVerifyBackup}
          </div>
          {onOpenEditor && (
            <div className="agent-patch-footer" style={{ justifyContent: 'flex-start' }}>
              <button type="button" className="agent-btn-primary" onClick={onOpenEditor}>
                <ArrowUpRight size={14} aria-hidden="true" />
                {t.opAgentOpenEditor}
              </button>
            </div>
          )}
        </div>
      )}

      {proposal && proposal.status === 'pending' && (
        <div className="agent-patch-card">
          <div className="agent-patch-header">
            <span className="agent-patch-title">
              <Sparkles size={15} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
              {fill(t.opAgentPatchTitle, { n: proposal.patches.length })}
            </span>
            <label className="agent-select-all">
              <input type="checkbox" checked={allSelected} onChange={handleToggleAll} />
              <span>{t.opAgentSelectAll}</span>
            </label>
          </div>

          <div className="agent-patch-list">
            {proposal.patches.map((p) => (
              <div key={p.patch_id} className="agent-patch-item">
                <div className="agent-patch-item-top">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(p.patch_id)}
                    onChange={() => togglePatch(p.patch_id)}
                  />
                  <span className="agent-citation-pill">{p.citation}</span>
                </div>
                <div className="agent-diff-grid">
                  <div className="agent-diff-box agent-diff-box--old">
                    <span className="agent-diff-label">{t.opAgentCurrentClause}</span>
                    {p.target_clause}
                  </div>
                  <div className="agent-diff-box agent-diff-box--new">
                    <span className="agent-diff-label">{t.opAgentProposedClause}</span>
                    {p.replacement_clause}
                  </div>
                </div>
                {p.rationale && <p className="agent-patch-rationale">{p.rationale}</p>}
              </div>
            ))}
          </div>

          {errorMsg && <div className="agent-patch-error">{errorMsg}</div>}

          <div className="agent-patch-footer">
            <button
              type="button"
              className="agent-btn-secondary"
              disabled={busy}
              onClick={() => void handleReject()}
            >
              {t.opAgentReject}
            </button>
            <button
              type="button"
              className="agent-btn-primary"
              disabled={busy || selectedIds.length === 0}
              onClick={() => void handleExecute()}
            >
              {busy ? <Loader2 size={14} className="spin" aria-hidden="true" /> : <Sparkles size={14} aria-hidden="true" />}
              <span>{busy ? t.opAgentExecuting : t.opAgentApproveVerify}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
