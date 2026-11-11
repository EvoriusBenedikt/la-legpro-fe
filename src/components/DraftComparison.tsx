import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight, ArrowUpRight, Check, ChevronDown, Equal, Info, Minus, Plus, X,
} from 'lucide-react';
import api, { isAbortError } from '../services/api';
import { useStrings, fill, type Dict } from '../i18n';
import { useDialogA11y } from '../hooks/useDialogA11y';

/* Draft comparison (2026-11-11).

   A "draft" is an uploaded file: rounds of the same contract are sibling
   documents in one workspace, oldest first. The backend
   (GET /api/compliance-history/{id}/draft-comparison) lines the clauses up
   with services.draft_compare and returns only compact fields.

   Direction of change is commercial only (posisi_perusahaan). Compliance
   status moves are reported separately as text, so the two axes never blend
   into one arrow. */

interface DraftMeta {
  report_id: string;
  filename: string;
  created_at: string;
  skor_kepatuhan?: number | null;
  skor_posisi?: number | null;
  pihak_kita?: string | null;
  peran_kita?: string | null;
  menguntungkan?: number;
  merugikan?: number;
  netral?: number;
}

interface Bullet { poin: string; dasar?: string }

interface Cell {
  report_id: string;
  present: boolean;
  status?: string;
  posisi_perusahaan?: string;
  ringkas?: string;
  kelebihan?: Bullet[];
  kekurangan?: Bullet[];
  isi_pasal?: string;
}

type Change = 'improved' | 'worsened' | 'added' | 'removed' | 'unchanged';

interface ClauseRow {
  key: string;
  pasal: string;
  cells: Cell[];
  change: Change;
  status_change?: string;
}

interface Payload {
  drafts: DraftMeta[];
  clauses: ClauseRow[];
  summary: Record<Change, number>;
}

function posisiClass(posisi?: string) {
  switch (posisi) {
    case 'MENGUNTUNGKAN': return 'position-chip--positive';
    case 'MERUGIKAN': return 'position-chip--negative';
    default: return 'position-chip--neutral';
  }
}

function posisiLabel(t: Dict, posisi?: string) {
  switch (posisi) {
    case 'MENGUNTUNGKAN': return t.crNetPositive;
    case 'MERUGIKAN': return t.crNetNegative;
    default: return t.crNetNeutral;
  }
}

function changeMeta(t: Dict) {
  return {
    improved: { label: t.dcImproved, cls: 'draftcmp-change--improved' },
    worsened: { label: t.dcWorsened, cls: 'draftcmp-change--worsened' },
    added: { label: t.dcAdded, cls: 'draftcmp-change--added' },
    removed: { label: t.dcRemoved, cls: 'draftcmp-change--removed' },
    unchanged: { label: t.dcUnchanged, cls: 'draftcmp-change--unchanged' },
  } as const;
}

function ChangeIcon({ change }: { change: Change }) {
  switch (change) {
    case 'improved': return <ArrowUpRight size={13} aria-hidden="true" />;
    case 'worsened': return <ArrowDownRight size={13} aria-hidden="true" />;
    case 'added': return <Plus size={13} aria-hidden="true" />;
    case 'removed': return <Minus size={13} aria-hidden="true" />;
    default: return <Equal size={13} aria-hidden="true" />;
  }
}

interface DraftComparisonProps {
  reportId: string;
  onClose: () => void;
}

export default function DraftComparison({ reportId, onClose }: DraftComparisonProps) {
  const t = useStrings();
  const panelRef = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [onlyChanged, setOnlyChanged] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useDialogA11y(true, onClose, panelRef);

  useEffect(() => {
    const controller = new AbortController();
    api.get(`/api/compliance-history/${reportId}/draft-comparison`, { signal: controller.signal })
      .then((res) => setData(res.data))
      .catch((err) => { if (!isAbortError(err)) setError(true); });
    return () => controller.abort();
    /* No state reset here: the panel remounts per report (parent passes a
       key), and Retry clears the error before bumping reloadKey. */
  }, [reportId, reloadKey]);

  const toggleRow = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const changes = changeMeta(t);
  const rows = data
    ? (onlyChanged ? data.clauses.filter((r) => r.change !== 'unchanged') : data.clauses)
    : [];
  const pending = data ? data.summary.improved + data.summary.worsened + data.summary.added + data.summary.removed : 0;

  return (
    <div
      className="draftcmp-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={panelRef}
        className="draftcmp-panel"
        role="dialog"
        aria-modal="true"
        aria-label={t.dcAria}
        tabIndex={-1}
      >
        <header className="draftcmp-header">
          <div>
            <h3>{t.dcTitle}</h3>
            <p>{t.dcSub}</p>
          </div>
          <button type="button" className="draftcmp-close" onClick={onClose} aria-label={t.dcClose}>
            <X size={17} aria-hidden="true" />
          </button>
        </header>

        {data && data.drafts.length > 0 && (
          <div className="draftcmp-legend">
            {data.drafts.map((d, idx) => (
              <div className="draftcmp-legend-item" key={d.report_id}>
                <span className="draftcmp-legend-kicker">{fill(t.dcDraft, { n: idx + 1 })}</span>
                <strong title={d.filename}>{d.filename}</strong>
                <span className="draftcmp-legend-date">{d.created_at}</span>
                <span className="draftcmp-legend-scores">
                  <span title={t.crScore}>{t.crScore} {d.skor_kepatuhan ?? '–'}</span>
                  <span title={t.dcScorePos}>{t.dcScorePos} {d.skor_posisi ?? '–'}</span>
                </span>
              </div>
            ))}
            <label className="draftcmp-filter">
              <input
                type="checkbox"
                checked={onlyChanged}
                onChange={(e) => setOnlyChanged(e.target.checked)}
              />
              <span>{t.dcOnlyChanged}</span>
            </label>
          </div>
        )}

        {!data && !error && (
          <div className="draftcmp-state">{t.dcLoading}</div>
        )}

        {error && (
          <div className="draftcmp-state draftcmp-state--error">
            <Info size={16} aria-hidden="true" />
            <span>{t.dcLoadError}</span>
            <button
              type="button"
              className="compliance-action-btn"
              onClick={() => { setError(false); setReloadKey((k) => k + 1); }}
            >
              {t.dcRetry}
            </button>
          </div>
        )}

        {data && data.drafts.length < 2 && (
          <div className="draftcmp-state">
            <Info size={16} aria-hidden="true" />
            <span>{t.dcNoRows}</span>
          </div>
        )}

        {data && data.drafts.length >= 2 && (
          <>
            <div className="draftcmp-summary">
              {(['improved', 'worsened', 'added', 'removed'] as Change[]).map((name) => (
                <span key={name} className={`draftcmp-count ${changes[name].cls}`}>
                  <ChangeIcon change={name} /> {changes[name].label} {data.summary[name]}
                </span>
              ))}
              {pending === 0 && <span className="draftcmp-count draftcmp-change--unchanged">{t.dcNoRows}</span>}
            </div>

            <div className="draftcmp-tablewrap">
              <table className="draftcmp-table">
                <thead>
                  <tr>
                    <th scope="col">{t.dcColClause}</th>
                    {data.drafts.map((d, idx) => (
                      <th scope="col" key={d.report_id} title={d.filename}>
                        {fill(t.dcDraft, { n: idx + 1 })}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={data.drafts.length + 1} className="draftcmp-empty">{t.dcNoRows}</td>
                    </tr>
                  )}
                  {rows.map((row) => {
                    const isOpen = expanded.has(row.key);
                    return (
                      <Fragment key={row.key}>
                        <tr
                          className={`draftcmp-row ${isOpen ? 'is-open' : ''}`}
                          onClick={() => toggleRow(row.key)}
                        >
                          <th scope="row">
                            <button type="button" className="draftcmp-rowbtn" aria-expanded={isOpen}>
                              <ChevronDown size={13} className={`draftcmp-chevron ${isOpen ? 'is-open' : ''}`} aria-hidden="true" />
                              <span className="draftcmp-pasal">{row.pasal}</span>
                              <span className={`draftcmp-change ${changes[row.change].cls}`}>
                                <ChangeIcon change={row.change} /> {changes[row.change].label}
                              </span>
                            </button>
                            {row.status_change && (
                              <span className="draftcmp-statuschange">{fill(t.dcStatusChange, { change: row.status_change })}</span>
                            )}
                          </th>
                          {row.cells.map((cell) => (
                            <td key={cell.report_id}>
                              {cell.present ? (
                                <div className="draftcmp-cell">
                                  <span className={`position-chip ${posisiClass(cell.posisi_perusahaan)}`}>
                                    {cell.posisi_perusahaan === 'MENGUNTUNGKAN' ? '+' : cell.posisi_perusahaan === 'MERUGIKAN' ? '−' : '='}
                                    {' '}{posisiLabel(t, cell.posisi_perusahaan)}
                                  </span>
                                  <span className="draftcmp-cell-counts">
                                    <span>+{cell.kelebihan?.length ?? 0}</span>
                                    <span>−{cell.kekurangan?.length ?? 0}</span>
                                  </span>
                                  <span className="draftcmp-cell-text">{cell.isi_pasal}</span>
                                </div>
                              ) : (
                                <span className="draftcmp-missing">{t.dcMissing}</span>
                              )}
                            </td>
                          ))}
                        </tr>
                        {isOpen && (
                          <tr className="draftcmp-detail">
                            <td colSpan={data.drafts.length + 1}>
                              <div className="draftcmp-detail-grid">
                                {row.cells.map((cell, i) => (
                                  <div className="draftcmp-detail-col" key={cell.report_id}>
                                    <span className="draftcmp-detail-kicker">{fill(t.dcDraft, { n: i + 1 })}</span>
                                    {cell.present ? (
                                      <>
                                        {cell.ringkas && <p className="draftcmp-detail-note">{cell.ringkas}</p>}
                                        <div className="draftcmp-detail-lists">
                                          <ul className="draftcmp-detail-plus">
                                            {(cell.kelebihan ?? []).map((b, bi) => (
                                              <li key={bi}><Check size={11} aria-hidden="true" /> {b.poin}</li>
                                            ))}
                                            {(cell.kelebihan ?? []).length === 0 && <li className="draftcmp-detail-none">{t.crPlusEmpty}</li>}
                                          </ul>
                                          <ul className="draftcmp-detail-minus">
                                            {(cell.kekurangan ?? []).map((b, bi) => (
                                              <li key={bi}><X size={11} aria-hidden="true" /> {b.poin}</li>
                                            ))}
                                            {(cell.kekurangan ?? []).length === 0 && <li className="draftcmp-detail-none">{t.crMinusEmpty}</li>}
                                          </ul>
                                        </div>
                                      </>
                                    ) : (
                                      <p className="draftcmp-missing">{t.dcMissing}</p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
