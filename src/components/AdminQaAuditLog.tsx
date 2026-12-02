import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ChevronsLeft, ChevronsRight,
  Download, Loader2, MessageSquareText, ThumbsDown, ThumbsUp,
} from 'lucide-react';
import api from '../services/api';
import { apiErrorMsg } from '../apiErrors';
import { useStrings } from '../i18n';

export interface SecondaryTopic {
  topic: string;
  relevance_pct: number;
}

export interface QaAuditRow {
  id: number;
  created_at: string;
  user_id: string;
  username: string;
  flow_type: string;
  primary_topic?: string | null;
  secondary_topics?: SecondaryTopic[] | null;
  topic_source?: 'keyword' | 'llm' | 'fallback' | null;
  session_id: string | null;
  chat_message_id: number | null;
  workspace_id: string | null;
  report_id: string | null;
  doc_id: string | null;
  question_text: string;
  answer_text: string;
  sources_json: unknown;
  model_name: string | null;
  tokens_used: number | null;
  latency_ms: number | null;
  feedback: 'up' | 'down' | null;
  feedback_note?: string | null;
  feedback_at: string | null;
}

const PAGE_SIZE = 20;

const truncateText = (text: string, max = 90) => {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
};

const formatDateTime = (iso: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
};

export default function AdminQaAuditLog() {
  const tr = useStrings();
  const [rows, setRows] = useState<QaAuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [flowTypes, setFlowTypes] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [userFilterInput, setUserFilterInput] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [flowType, setFlowType] = useState('');
  const [feedback, setFeedback] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Debounce text inputs
  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setUserFilter(userFilterInput);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [userFilterInput]);

  const buildParams = useCallback((extra?: Record<string, string | number>) => {
    const p: Record<string, string | number> = {};
    if (search.trim()) p.search = search.trim();
    if (userFilter.trim()) p.user = userFilter.trim();
    if (flowType) p.flow_type = flowType;
    if (feedback) p.feedback = feedback;
    if (dateFrom) p.date_from = dateFrom;
    if (dateTo) p.date_to = dateTo;
    return { ...p, ...extra };
  }, [search, userFilter, flowType, feedback, dateFrom, dateTo]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/api/admin/qa-audit-logs', {
        params: buildParams({ page, page_size: PAGE_SIZE }),
      });
      setRows(res.data?.logs || []);
      setTotal(res.data?.total || 0);
      setFlowTypes(res.data?.flow_types || []);
    } catch (err) {
      const m = apiErrorMsg(err, 'errUnexpected');
      setError('text' in m ? m.text : tr[m.key]);
    } finally {
      setLoading(false);
    }
  }, [buildParams, page]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const handleExport = async (fmt: 'csv' | 'json') => {
    setExporting(fmt);
    try {
      const res = await api.get('/api/admin/qa-audit-logs/export', {
        params: buildParams({ format: fmt }),
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: fmt === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qa-audit-logs.${fmt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const m = apiErrorMsg(err, 'errUnexpected');
      setError('text' in m ? m.text : tr[m.key]);
    } finally {
      setExporting(null);
    }
  };

  const toggleExpand = (id: number) => {
    setExpandedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section className="admin-panel" aria-labelledby="admin-qa-audit-title" aria-busy={loading}>
      <div className="admin-panel-head">
        <h2 className="admin-panel-title" id="admin-qa-audit-title">
          <MessageSquareText size={18} color="var(--primary)" aria-hidden="true" />
          AI Q&amp;A &amp; Feedback Audit
        </h2>
        <span className="status-chip status-chip--neutral">Immutable</span>
        <span className="admin-panel-note">{total} entries</span>
        <button
          type="button"
          className="btn btn-secondary admin-export-btn"
          onClick={() => { void handleExport('csv'); }}
          disabled={exporting !== null || total === 0}
        >
          {exporting === 'csv' ? <Loader2 size={14} className="admin-spin" /> : <Download size={14} />}
          CSV
        </button>
        <button
          type="button"
          className="btn btn-secondary admin-export-btn"
          onClick={() => { void handleExport('json'); }}
          disabled={exporting !== null || total === 0}
        >
          {exporting === 'json' ? <Loader2 size={14} className="admin-spin" /> : <Download size={14} />}
          JSON
        </button>
      </div>

      <div className="admin-toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <input
          className="admin-input"
          type="text"
          placeholder="Search question or answer..."
          value={searchInput}
          onChange={e => setSearchInput(e.target.value)}
          aria-label="Search Q&A text"
        />
        <input
          className="admin-input"
          type="text"
          placeholder="Filter by user..."
          value={userFilterInput}
          onChange={e => setUserFilterInput(e.target.value)}
          aria-label="Filter by user"
          style={{ maxWidth: 180 }}
        />
        <select
          className="admin-select"
          value={flowType}
          onChange={e => { setFlowType(e.target.value); setPage(1); }}
          aria-label="Filter by flow type"
        >
          <option value="">All flows</option>
          {flowTypes.map(ft => <option key={ft} value={ft}>{ft}</option>)}
        </select>
        <select
          className="admin-select"
          value={feedback}
          onChange={e => { setFeedback(e.target.value); setPage(1); }}
          aria-label="Filter by feedback"
        >
          <option value="">All feedback</option>
          <option value="up">Thumbs Up</option>
          <option value="down">Thumbs Down</option>
          <option value="none">No Feedback</option>
        </select>
        <input
          className="admin-input admin-date"
          type="date"
          value={dateFrom}
          max={dateTo || undefined}
          onChange={e => { setDateFrom(e.target.value); setPage(1); }}
          aria-label="Date from"
        />
        <input
          className="admin-input admin-date"
          type="date"
          value={dateTo}
          min={dateFrom || undefined}
          onChange={e => { setDateTo(e.target.value); setPage(1); }}
          aria-label="Date to"
        />
      </div>

      {error && (
        <div className="admin-error" role="alert" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>
          Loading Q&amp;A audit history...
        </div>
      ) : rows.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>
          No Q&amp;A audit entries match the current filters.
        </div>
      ) : (
        <>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th style={{ width: 32 }} />
                  <th>Time</th>
                  <th>User</th>
                  <th>Flow</th>
                  <th>Question</th>
                  <th>Answer</th>
                  <th>Feedback</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const isOpen = !!expandedIds[row.id];
                  return (
                    <Fragment key={row.id}>
                      <tr
                        onClick={() => toggleExpand(row.id)}
                        style={{ cursor: 'pointer' }}
                      >
                        <td>
                          {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                          {formatDateTime(row.created_at)}
                        </td>
                        <td>{row.username || row.user_id.slice(0, 8)}</td>
                        <td>
                          <span className="status-chip status-chip--neutral">{row.flow_type}</span>
                        </td>
                        <td style={{ maxWidth: 260 }}>{truncateText(row.question_text, 80)}</td>
                        <td style={{ maxWidth: 280 }}>{truncateText(row.answer_text, 80)}</td>
                        <td>
                          {row.feedback === 'up' && (
                            <span className="status-chip status-chip--success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <ThumbsUp size={12} /> Up
                            </span>
                          )}
                          {row.feedback === 'down' && (
                            <span className="status-chip status-chip--danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <ThumbsDown size={12} /> Down
                            </span>
                          )}
                          {!row.feedback && (
                            <span className="status-chip status-chip--neutral">None</span>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={7} style={{ background: 'var(--surface-subtle, rgba(128,128,128,0.05))', padding: 16 }}>
                            <div style={{ display: 'grid', gap: 12 }}>
                              <div>
                                <strong>Question / Input:</strong>
                                <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', fontFamily: 'inherit', fontSize: 13 }}>
                                  {row.question_text || '—'}
                                </pre>
                              </div>
                              <div>
                                <strong>Answer / Output:</strong>
                                <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', fontFamily: 'inherit', fontSize: 13, maxHeight: 320, overflowY: 'auto' }}>
                                  {row.answer_text || '—'}
                                </pre>
                              </div>
                              {row.sources_json != null && (
                                <div>
                                  <strong>Citations / Sources:</strong>
                                  <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0', fontSize: 12, maxHeight: 160, overflowY: 'auto' }}>
                                    {typeof row.sources_json === 'string'
                                      ? row.sources_json
                                      : JSON.stringify(row.sources_json, null, 2)}
                                  </pre>
                                </div>
                              )}
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: 'var(--text-secondary)' }}>
                                <span><strong>Model:</strong> {row.model_name || '—'}</span>
                                <span><strong>Tokens:</strong> {row.tokens_used ?? '—'}</span>
                                <span><strong>Latency:</strong> {row.latency_ms != null ? `${row.latency_ms} ms` : '—'}</span>
                                <span><strong>Session:</strong> {row.session_id || '—'}</span>
                                <span><strong>Report/Workspace:</strong> {row.report_id || row.workspace_id || '—'}</span>
                                <span><strong>Doc:</strong> {row.doc_id || '—'}</span>
                                <span><strong>Feedback At:</strong> {formatDateTime(row.feedback_at)}</span>
                              </div>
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

          <div className="admin-pagination">
            <button
              type="button"
              className="admin-page-btn"
              onClick={() => setPage(1)}
              disabled={page <= 1 || loading}
              aria-label="First page"
            >
              <ChevronsLeft size={14} />
            </button>
            <button
              type="button"
              className="admin-page-btn"
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              aria-label="Previous page"
            >
              <ChevronLeft size={14} />
            </button>
            <span className="admin-page-info">
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className="admin-page-btn"
              onClick={() => setPage(p => Math.min(pageCount, p + 1))}
              disabled={page >= pageCount || loading}
              aria-label="Next page"
            >
              <ChevronRight size={14} />
            </button>
            <button
              type="button"
              className="admin-page-btn"
              onClick={() => setPage(pageCount)}
              disabled={page >= pageCount || loading}
              aria-label="Last page"
            >
              <ChevronsRight size={14} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
