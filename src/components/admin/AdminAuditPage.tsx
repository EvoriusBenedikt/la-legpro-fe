import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Eye, Loader2, MessageSquareText, ThumbsDown, ThumbsUp } from 'lucide-react';
import api from '../../services/api';
import { apiErrorMsg } from '../../apiErrors';
import { useAdminHeaderAction } from '../../context/AdminHeaderContext';
import { useAdminContext } from './AdminLayout';
import {
  ActionBadge, AdminEmptyState, AdminPagination, AdminTableSkeleton, CopyIdButton,
  DateRangePopover, FilterToolbar, RelativeTime, parseAuditDetails,
} from './AdminPrimitives';
import AuditDetailDrawer, { type DrawerPayload, type SystemAuditRow } from './AuditDetailDrawer';
import type { QaAuditRow } from '../AdminQaAuditLog';

const TOPIC_TONE: Record<string, string> = {
  Kredit: 'blue',
  'APU-PPT': 'rose',
  SDM: 'emerald',
  Operasional: 'amber',
  'TI & Keamanan Siber': 'indigo',
  'Kontrak & Pengadaan': 'blue',
  'Kepatuhan & Tata Kelola': 'indigo',
  Umum: 'slate',
};

const truncateText = (text: string, max = 64) => {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
};

export default function AdminAuditPage() {
  const { isExactAdmin, pushToast } = useAdminContext();
  const { setHeaderAction } = useAdminHeaderAction();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab: 'system' | 'qa' = isExactAdmin && rawTab === 'qa' ? 'qa' : 'system';

  const setTab = (next: 'system' | 'qa') => {
    setSearchParams(prev => {
      const p = new URLSearchParams(prev);
      p.set('tab', next);
      return p;
    }, { replace: true });
  };

  // Drawer state
  const [drawerItem, setDrawerItem] = useState<DrawerPayload | null>(null);

  // ── System Audit state ──────────────────────────────────────────────────
  const [sysRows, setSysRows] = useState<SystemAuditRow[]>([]);
  const [sysTotal, setSysTotal] = useState(0);
  const [sysActions, setSysActions] = useState<string[]>([]);
  const [sysLoading, setSysLoading] = useState(true);
  const [sysSearchIn, setSysSearchIn] = useState(() => searchParams.get('q') ?? '');
  const [sysSearch, setSysSearch] = useState(() => searchParams.get('q') ?? '');
  const [sysAction, setSysAction] = useState(() => searchParams.get('action') ?? '');
  const [sysFrom, setSysFrom] = useState(() => searchParams.get('from') ?? '');
  const [sysTo, setSysTo] = useState(() => searchParams.get('to') ?? '');
  const [sysPage, setSysPage] = useState(1);
  const [sysPageSize, setSysPageSize] = useState(20);
  const sysAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSysSearch(sysSearchIn);
      setSysPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [sysSearchIn]);

  const fetchSystemLogs = useCallback(async () => {
    sysAbortRef.current?.abort();
    const ctrl = new AbortController();
    sysAbortRef.current = ctrl;
    setSysLoading(true);
    try {
      const params: Record<string, string | number> = { page: sysPage, page_size: sysPageSize };
      if (sysSearch.trim()) params.search = sysSearch.trim();
      if (sysAction) params.action = sysAction;
      if (sysFrom) params.date_from = sysFrom;
      if (sysTo) params.date_to = sysTo;
      const res = await api.get('/api/admin/audit-logs', { params, signal: ctrl.signal });
      setSysRows(res.data?.logs || []);
      setSysTotal(res.data?.total || 0);
      setSysActions(res.data?.action_types || []);
    } catch (err: unknown) {
      if ((err as { name?: string })?.name !== 'CanceledError') {
        pushToast('error', apiErrorMsg(err, 'errUnexpected'));
      }
    } finally {
      setSysLoading(false);
    }
  }, [sysPage, sysPageSize, sysSearch, sysAction, sysFrom, sysTo, pushToast]);

  // ── Q&A Audit state ─────────────────────────────────────────────────────
  const [qaRows, setQaRows] = useState<QaAuditRow[]>([]);
  const [qaTotal, setQaTotal] = useState(0);
  const [qaFlows, setQaFlows] = useState<string[]>([]);
  const [qaTopics, setQaTopics] = useState<string[]>([]);
  const [qaLoading, setQaLoading] = useState(false);
  const [qaSearchIn, setQaSearchIn] = useState('');
  const [qaSearch, setQaSearch] = useState('');
  const [qaUserIn, setQaUserIn] = useState(() => searchParams.get('user') ?? '');
  const [qaUser, setQaUser] = useState(() => searchParams.get('user') ?? '');
  const [qaFlow, setQaFlow] = useState('');
  const [qaTopic, setQaTopic] = useState('');
  const [qaFeedback, setQaFeedback] = useState('');
  const [qaFrom, setQaFrom] = useState('');
  const [qaTo, setQaTo] = useState('');
  const [qaPage, setQaPage] = useState(1);
  const [qaPageSize, setQaPageSize] = useState(20);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQaSearch(qaSearchIn);
      setQaPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [qaSearchIn]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQaUser(qaUserIn);
      setQaPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [qaUserIn]);

  const fetchQaLogs = useCallback(async () => {
    if (!isExactAdmin) return;
    setQaLoading(true);
    try {
      const params: Record<string, string | number> = { page: qaPage, page_size: qaPageSize };
      if (qaSearch.trim()) params.search = qaSearch.trim();
      if (qaUser.trim()) params.user = qaUser.trim();
      if (qaFlow) params.flow_type = qaFlow;
      if (qaTopic) params.topic = qaTopic;
      if (qaFeedback) params.feedback = qaFeedback;
      if (qaFrom) params.date_from = qaFrom;
      if (qaTo) params.date_to = qaTo;
      const res = await api.get('/api/admin/qa-audit-logs', { params });
      setQaRows(res.data?.logs || []);
      setQaTotal(res.data?.total || 0);
      setQaFlows(res.data?.flow_types || []);
      setQaTopics(res.data?.topics || []);
    } catch (err) {
      pushToast('error', apiErrorMsg(err, 'errUnexpected'));
    } finally {
      setQaLoading(false);
    }
  }, [isExactAdmin, qaPage, qaPageSize, qaSearch, qaUser, qaFlow, qaTopic, qaFeedback, qaFrom, qaTo, pushToast]);

  useEffect(() => {
    if (activeTab === 'system') void fetchSystemLogs();
    else void fetchQaLogs();
  }, [activeTab, fetchSystemLogs, fetchQaLogs]);

  // ── Export ──────────────────────────────────────────────────────────────
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);

  const handleExport = useCallback(async (fmt: 'csv' | 'json') => {
    setExporting(fmt);
    try {
      const isQa = activeTab === 'qa';
      const urlPath = isQa ? '/api/admin/qa-audit-logs/export' : '/api/admin/audit-logs/export';
      const params: Record<string, string> = { format: fmt };
      if (isQa) {
        if (qaSearch.trim()) params.search = qaSearch.trim();
        if (qaUser.trim()) params.user = qaUser.trim();
        if (qaFlow) params.flow_type = qaFlow;
        if (qaTopic) params.topic = qaTopic;
        if (qaFeedback) params.feedback = qaFeedback;
        if (qaFrom) params.date_from = qaFrom;
        if (qaTo) params.date_to = qaTo;
      } else {
        if (sysSearch.trim()) params.search = sysSearch.trim();
        if (sysAction) params.action = sysAction;
        if (sysFrom) params.date_from = sysFrom;
        if (sysTo) params.date_to = sysTo;
      }
      const res = await api.get(urlPath, { params, responseType: 'blob' });
      const blob = new Blob([res.data], {
        type: fmt === 'csv' ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = isQa ? `qa-audit-logs.${fmt}` : `audit-logs.${fmt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast('success', `Exported ${fmt.toUpperCase()} audit log`);
    } catch (err) {
      pushToast('error', apiErrorMsg(err, 'errUnexpected'));
    } finally {
      setExporting(null);
    }
  }, [activeTab, qaSearch, qaUser, qaFlow, qaTopic, qaFeedback, qaFrom, qaTo, sysSearch, sysAction, sysFrom, sysTo, pushToast]);

  const handleExportTraceability = useCallback(async () => {
    const reportId = window.prompt('Enter Report / Workspace ID for Traceability Export:');
    if (!reportId || !reportId.trim()) return;
    try {
      const res = await api.get(`/api/admin/traceability/${encodeURIComponent(reportId.trim())}/export`, {
        params: { format: 'json' },
        responseType: 'blob',
      });
      const blobUrl = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `traceability-${reportId.trim()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      pushToast('success', 'Exported traceability bundle');
    } catch (err) {
      pushToast('error', apiErrorMsg(err, 'errUnexpected'));
    }
  }, [pushToast]);

  useEffect(() => {
    setHeaderAction(
      <button
        type="button"
        className="adm-btn adm-btn--primary"
        onClick={() => { void handleExport('csv'); }}
        disabled={exporting !== null}
      >
        {exporting === 'csv' ? <Loader2 size={14} className="admin-spin" /> : <Download size={14} />}
        Export CSV
      </button>,
    );
    return () => setHeaderAction(null);
  }, [exporting, handleExport, setHeaderAction]);

  const sysHasFilters = Boolean(sysSearchIn.trim() || sysAction || sysFrom || sysTo);
  const qaHasFilters = Boolean(qaSearchIn.trim() || qaUserIn.trim() || qaFlow || qaTopic || qaFeedback || qaFrom || qaTo);

  const resetSysFilters = () => {
    setSysSearchIn('');
    setSysSearch('');
    setSysAction('');
    setSysFrom('');
    setSysTo('');
    setSysPage(1);
  };

  const resetQaFilters = () => {
    setQaSearchIn('');
    setQaSearch('');
    setQaUserIn('');
    setQaUser('');
    setQaFlow('');
    setQaTopic('');
    setQaFeedback('');
    setQaFrom('');
    setQaTo('');
    setQaPage(1);
  };

  return (
    <>
      <section className="adm-card" aria-labelledby="adm-audit-title">
        {/* Card-integrated Header + Segmented Control (Phase 2.3) */}
        <div className="adm-card-head">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <h2 className="adm-card-title" id="adm-audit-title">
              {activeTab === 'qa'
                ? <MessageSquareText size={17} color="#2563eb" aria-hidden="true" />
                : <Eye size={17} color="#2563eb" aria-hidden="true" />}
              Audit &amp; Compliance
            </h2>

            {isExactAdmin && (
              <div className="adm-segmented" role="tablist" aria-label="Audit views">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'system'}
                  className={`adm-seg-btn ${activeTab === 'system' ? 'adm-seg-btn--active' : ''}`}
                  onClick={() => setTab('system')}
                >
                  System Audit
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'qa'}
                  className={`adm-seg-btn ${activeTab === 'qa' ? 'adm-seg-btn--active' : ''}`}
                  onClick={() => setTab('qa')}
                >
                  AI Q&amp;A &amp; Feedback
                </button>
              </div>
            )}

            <span className="adm-badge adm-badge--slate">
              {activeTab === 'qa' ? 'IMMUTABLE' : 'APPEND-ONLY'}
            </span>
          </div>

          <div className="adm-card-actions">
            <button
              type="button"
              className="adm-btn"
              onClick={() => { void handleExport('csv'); }}
              disabled={exporting !== null}
            >
              {exporting === 'csv' ? <Loader2 size={14} className="admin-spin" /> : <Download size={14} />}
              CSV
            </button>
            <button
              type="button"
              className="adm-btn"
              onClick={() => { void handleExport('json'); }}
              disabled={exporting !== null}
            >
              {exporting === 'json' ? <Loader2 size={14} className="admin-spin" /> : <Download size={14} />}
              JSON
            </button>
            <button
              type="button"
              className="adm-btn"
              onClick={() => { void handleExportTraceability(); }}
              title="Export full Q&A, draft version, and review traceability for a report ID"
            >
              <Download size={14} />
              Traceability
            </button>
          </div>
        </div>

        {/* Filter Toolbar */}
        {activeTab === 'system' ? (
          <FilterToolbar hasActiveFilters={sysHasFilters} onReset={resetSysFilters}>
            <input
              type="text"
              className="adm-input adm-input--search"
              placeholder="Search user, resource, or details..."
              value={sysSearchIn}
              onChange={e => setSysSearchIn(e.target.value)}
              aria-label="Search system audit logs"
            />
            <select
              className="adm-select"
              value={sysAction}
              onChange={e => { setSysAction(e.target.value); setSysPage(1); }}
              aria-label="Filter by action"
            >
              <option value="">All Actions</option>
              {sysActions.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
            <DateRangePopover
              from={sysFrom}
              to={sysTo}
              onChange={(f, t) => { setSysFrom(f); setSysTo(t); setSysPage(1); }}
            />
          </FilterToolbar>
        ) : (
          <FilterToolbar hasActiveFilters={qaHasFilters} onReset={resetQaFilters}>
            <input
              type="text"
              className="adm-input adm-input--search"
              placeholder="Search question or answer..."
              value={qaSearchIn}
              onChange={e => setQaSearchIn(e.target.value)}
              aria-label="Search Q&A text"
            />
            <input
              type="text"
              className="adm-input"
              style={{ width: 155 }}
              placeholder="Filter by user..."
              value={qaUserIn}
              onChange={e => setQaUserIn(e.target.value)}
              aria-label="Filter by user"
            />
            <select
              className="adm-select"
              value={qaFlow}
              onChange={e => { setQaFlow(e.target.value); setQaPage(1); }}
              aria-label="Filter by flow type"
            >
              <option value="">All Flows</option>
              {qaFlows.map(ft => <option key={ft} value={ft}>{ft}</option>)}
            </select>
            <select
              className="adm-select"
              value={qaTopic}
              onChange={e => { setQaTopic(e.target.value); setQaPage(1); }}
              aria-label="Filter by topic"
            >
              <option value="">All Topics</option>
              {qaTopics.map(tp => <option key={tp} value={tp}>{tp}</option>)}
            </select>
            <select
              className="adm-select"
              value={qaFeedback}
              onChange={e => { setQaFeedback(e.target.value); setQaPage(1); }}
              aria-label="Filter by feedback"
            >
              <option value="">All Feedback</option>
              <option value="up">Thumbs Up</option>
              <option value="down">Thumbs Down</option>
              <option value="none">No Feedback</option>
            </select>
            <DateRangePopover
              from={qaFrom}
              to={qaTo}
              onChange={(f, t) => { setQaFrom(f); setQaTo(t); setQaPage(1); }}
            />
          </FilterToolbar>
        )}

        {/* Table Content */}
        {activeTab === 'system' ? (
          sysLoading ? (
            <AdminTableSkeleton cols={5} rows={6} />
          ) : sysRows.length === 0 ? (
            <AdminEmptyState
              icon={<Eye size={20} />}
              title="No audit events found"
              guidance="No system audit entries match your current filter criteria."
              onClear={sysHasFilters ? resetSysFilters : undefined}
            />
          ) : (
            <>
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>User</th>
                      <th>Action</th>
                      <th>Resource</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sysRows.map(row => {
                      const parsed = parseAuditDetails(row.details || '');
                      return (
                        <tr
                          key={row.id}
                          className="adm-row--clickable"
                          onClick={() => setDrawerItem({ kind: 'system', row })}
                        >
                          <td><RelativeTime iso={row.timestamp} /></td>
                          <td>
                            <div style={{ fontWeight: 500, color: '#0f172a' }}>
                              {row.username || (row.user_id ? row.user_id.slice(0, 8) : 'System')}
                            </div>
                          </td>
                          <td><ActionBadge action={row.action_type} /></td>
                          <td>
                            {row.resource_id ? (
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <code className="adm-tabular" style={{ fontSize: 12, color: '#475569' }}>
                                  {row.resource_id.length > 10 ? `${row.resource_id.slice(0, 8)}…` : row.resource_id}
                                </code>
                                <CopyIdButton value={row.resource_id} label="Copy resource ID" />
                              </span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>—</span>
                            )}
                          </td>
                          <td>
                            {parsed.chips.length > 0 ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                {parsed.chips.map((chip, idx) => (
                                  <span key={idx} className="adm-badge adm-badge--slate" style={{ fontSize: 11.5 }}>
                                    {chip}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span style={{ color: '#64748b', fontSize: 13 }}>
                                {truncateText(parsed.raw, 60) || '—'}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <AdminPagination
                page={sysPage}
                pageSize={sysPageSize}
                total={sysTotal}
                loading={sysLoading}
                onPageChange={setSysPage}
                onPageSizeChange={(sz) => { setSysPageSize(sz); setSysPage(1); }}
              />
            </>
          )
        ) : qaLoading ? (
          <AdminTableSkeleton cols={6} rows={6} />
        ) : qaRows.length === 0 ? (
          <AdminEmptyState
            icon={<MessageSquareText size={20} />}
            title="No Q&A audit records"
            guidance="No AI interactions match your current filters."
            onClear={qaHasFilters ? resetQaFilters : undefined}
          />
        ) : (
          <>
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>User</th>
                    <th>Topic</th>
                    <th>Flow</th>
                    <th>Question</th>
                    <th>Answer</th>
                    <th>Feedback</th>
                  </tr>
                </thead>
                <tbody>
                  {qaRows.map(row => (
                    <tr
                      key={row.id}
                      className="adm-row--clickable"
                      onClick={() => setDrawerItem({ kind: 'qa', row })}
                    >
                      <td><RelativeTime iso={row.created_at} /></td>
                      <td style={{ fontWeight: 500, color: '#0f172a' }}>
                        {row.username || row.user_id.slice(0, 8)}
                      </td>
                      <td>
                        {row.primary_topic ? (
                          <span className={`adm-badge adm-badge--${TOPIC_TONE[row.primary_topic] || 'indigo'}`}>
                            {row.primary_topic}
                          </span>
                        ) : (
                          <span className="adm-badge adm-badge--slate">—</span>
                        )}
                      </td>
                      <td>
                        <span className="adm-badge adm-badge--slate">{row.flow_type}</span>
                      </td>
                      <td style={{ maxWidth: 230 }}>{truncateText(row.question_text, 65)}</td>
                      <td style={{ maxWidth: 250 }}>{truncateText(row.answer_text, 65)}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          <span>
                            {row.feedback === 'up' && (
                              <span className="adm-badge adm-badge--emerald">
                                <ThumbsUp size={11} /> Up
                              </span>
                            )}
                            {row.feedback === 'down' && (
                              <span className="adm-badge adm-badge--rose">
                                <ThumbsDown size={11} /> Down
                              </span>
                            )}
                            {!row.feedback && <span className="adm-badge adm-badge--slate">None</span>}
                          </span>
                          {row.feedback_note && (
                            <span style={{ fontSize: 11.5, color: '#64748b' }} title={row.feedback_note}>
                              {truncateText(row.feedback_note, 36)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <AdminPagination
              page={qaPage}
              pageSize={qaPageSize}
              total={qaTotal}
              loading={qaLoading}
              onPageChange={setQaPage}
              onPageSizeChange={(sz) => { setQaPageSize(sz); setQaPage(1); }}
            />
          </>
        )}
      </section>

      <AuditDetailDrawer item={drawerItem} onClose={() => setDrawerItem(null)} />
    </>
  );
}
