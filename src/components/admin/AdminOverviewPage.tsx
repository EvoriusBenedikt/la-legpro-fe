import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, ArrowRight, Ban, Database, FileText, RefreshCw, Shield, Users,
} from 'lucide-react';
import api from '../../services/api';
import { useAdminHeaderAction } from '../../context/AdminHeaderContext';
import { useAdminContext } from './AdminLayout';
import AdminAccessGrants from '../AdminAccessGrants';
import AdminQaAnalyticsSection from './AdminQaAnalyticsSection';

const KLASIFIKASI_META: { key: string; label: string; color: string }[] = [
  { key: 'Publik', label: 'Public', color: '#2563eb' },
  { key: 'Public', label: 'Public', color: '#2563eb' },
  { key: 'Rahasia', label: 'Confidential', color: '#d97706' },
  { key: 'Confidential', label: 'Confidential', color: '#d97706' },
  { key: 'Terbatas', label: 'Restricted', color: '#e11d48' },
  { key: 'Restricted', label: 'Restricted', color: '#e11d48' },
];

export default function AdminOverviewPage() {
  const {
    data, exclusions, managedUsers, loading, loadError, isExactAdmin, isAdminRole,
    refreshAll, pushToast, requestConfirm,
  } = useAdminContext();
  const { setHeaderAction } = useAdminHeaderAction();
  const [auditTotal, setAuditTotal] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [grantsExpanded, setGrantsExpanded] = useState(false);

  useEffect(() => {
    api.get('/api/admin/audit-logs', { params: { page: 1, page_size: 1 } })
      .then(res => setAuditTotal(typeof res.data?.total === 'number' ? res.data.total : null))
      .catch(() => setAuditTotal(null));
  }, []);

  useEffect(() => {
    const onRefresh = async () => {
      setRefreshing(true);
      try {
        await refreshAll();
        const r = await api.get('/api/admin/audit-logs', { params: { page: 1, page_size: 1 } }).catch(() => null);
        if (r && typeof r.data?.total === 'number') setAuditTotal(r.data.total);
      } finally {
        setRefreshing(false);
      }
    };
    setHeaderAction(
      <button
        type="button"
        className="adm-btn"
        onClick={() => { void onRefresh(); }}
        disabled={refreshing}
      >
        <RefreshCw size={14} className={refreshing ? 'admin-spin' : ''} aria-hidden="true" />
        Refresh
      </button>,
    );
    return () => setHeaderAction(null);
  }, [refreshAll, refreshing, setHeaderAction]);

  const klasRows = useMemo(() => {
    const counts = data?.klasifikasi_counts || {};
    const grouped: Record<string, { label: string; count: number; color: string }> = {};
    Object.entries(counts).forEach(([k, v]) => {
      const meta = KLASIFIKASI_META.find(m => m.key.toLowerCase() === k.toLowerCase());
      const label = meta?.label || k;
      const color = meta?.color || '#64748b';
      if (!grouped[label]) grouped[label] = { label, count: 0, color };
      grouped[label].count += Number(v || 0);
    });
    const list = Object.values(grouped).sort((a, b) => b.count - a.count);
    const total = list.reduce((acc, r) => acc + r.count, 0) || 1;
    return list.map(r => ({ ...r, pct: (r.count / total) * 100 }));
  }, [data]);

  const topCategories = useMemo(() => {
    const counts = data?.jenis_counts || {};
    const entries = Object.entries(counts)
      .map(([name, count]) => ({ name, count: Number(count || 0) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
    const max = entries[0]?.count || 1;
    return entries.map(e => ({ ...e, pct: (e.count / max) * 100 }));
  }, [data]);

  const totalDocs = data?.total_documents ?? 0;

  return (
    <>
      {loadError && (
        <div
          className="adm-card"
          style={{ padding: '12px 18px', marginBottom: 16, borderColor: '#fecdd3', background: '#fff1f2', color: '#be123c' }}
          role="alert"
        >
          Unable to load dashboard summary. Try refreshing.
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="adm-kpi-grid">
        <div className="adm-kpi-card">
          <div className="adm-kpi-label">
            <span>Total Documents</span>
            <FileText size={16} color="#2563eb" aria-hidden="true" />
          </div>
          <div className="adm-kpi-value">{loading ? '—' : totalDocs.toLocaleString()}</div>
          <div className="adm-kpi-sub">Across {klasRows.length || 0} classifications</div>
        </div>

        <div className="adm-kpi-card">
          <div className="adm-kpi-label">
            <span>Active Users</span>
            <Users size={16} color="#059669" aria-hidden="true" />
          </div>
          <div className="adm-kpi-value">
            {loading || !isAdminRole ? '—' : managedUsers.length.toLocaleString()}
          </div>
          <div className="adm-kpi-sub">
            {isAdminRole ? 'Registered accounts' : 'Admin access only'}
          </div>
        </div>

        <div className="adm-kpi-card">
          <div className="adm-kpi-label">
            <span>Excluded KG Entities</span>
            <Ban size={16} color="#d97706" aria-hidden="true" />
          </div>
          <div className="adm-kpi-value">{loading ? '—' : exclusions.length.toLocaleString()}</div>
          <div className="adm-kpi-sub">Active exclusion rules</div>
        </div>

        <div className="adm-kpi-card">
          <div className="adm-kpi-label">
            <span>Audit Events</span>
            <Activity size={16} color="#4f46e5" aria-hidden="true" />
          </div>
          <div className="adm-kpi-value">
            {auditTotal !== null ? auditTotal.toLocaleString() : '—'}
          </div>
          <div className="adm-kpi-sub">Immutable system trail</div>
        </div>
      </div>

      {/* Overview Analytics Grid */}
      <div className="adm-overview-grid">
        {/* Left: Classification Distribution (Segmented Progress + Breakdown) */}
        <section className="adm-card" aria-labelledby="adm-class-title">
          <div className="adm-card-head">
            <div className="adm-card-title-group">
              <h2 className="adm-card-title" id="adm-class-title">
                <Shield size={17} color="#2563eb" aria-hidden="true" />
                Document Classification
              </h2>
              <p className="adm-card-subtitle">Access level distribution across repository</p>
            </div>
            <span className="adm-badge adm-badge--slate adm-tabular">
              {totalDocs.toLocaleString()} Total
            </span>
          </div>
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div
              style={{
                height: 12,
                borderRadius: 9999,
                background: '#f1f5f9',
                overflow: 'hidden',
                display: 'flex',
                gap: 2,
              }}
              aria-hidden="true"
            >
              {klasRows.map(r => (
                <div
                  key={r.label}
                  style={{
                    width: `${Math.max(r.pct, 1.5)}%`,
                    background: r.color,
                    height: '100%',
                  }}
                  title={`${r.label}: ${r.count}`}
                />
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {klasRows.length === 0 ? (
                <div style={{ fontSize: 13, color: '#64748b' }}>No classification data yet.</div>
              ) : (
                klasRows.map(r => (
                  <div
                    key={r.label}
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13.5 }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#334155', fontWeight: 500 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 9999, background: r.color }} />
                      {r.label}
                    </span>
                    <span className="adm-tabular" style={{ color: '#0f172a', fontWeight: 600 }}>
                      {r.count.toLocaleString()}{' '}
                      <span style={{ color: '#64748b', fontWeight: 400 }}>
                        · {r.pct.toFixed(1)}%
                      </span>
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Right: Top 8 Document Categories */}
        <section className="adm-card" aria-labelledby="adm-cat-title">
          <div className="adm-card-head">
            <div className="adm-card-title-group">
              <h2 className="adm-card-title" id="adm-cat-title">
                <Database size={17} color="#2563eb" aria-hidden="true" />
                Document Categories
              </h2>
              <p className="adm-card-subtitle">Top 8 categories in corpus</p>
            </div>
            <Link
              to="/admin/taxonomy"
              className="adm-btn adm-btn--ghost"
              style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none', height: 32, padding: '0 10px' }}
            >
              Manage in Taxonomy
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <div style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {topCategories.length === 0 ? (
              <div style={{ fontSize: 13, color: '#64748b' }}>No categories found.</div>
            ) : (
              topCategories.map(cat => (
                <div key={cat.name} style={{ display: 'grid', gap: 5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: '#334155', fontWeight: 500 }}>{cat.name}</span>
                    <span className="adm-tabular" style={{ color: '#0f172a', fontWeight: 600 }}>
                      {cat.count.toLocaleString()}
                    </span>
                  </div>
                  <div style={{ height: 7, borderRadius: 9999, background: '#f1f5f9', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${Math.max(cat.pct, 2)}%`,
                        height: '100%',
                        borderRadius: 9999,
                        background: '#2563eb',
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Admin-only Q&A Analytics (Most Asked by Topic, Trend per Period, Satisfaction Ranking) */}
      {isExactAdmin && <AdminQaAnalyticsSection />}

      {/* Temporary Access Grants */}
      <AdminAccessGrants
        expanded={grantsExpanded}
        onChanged={() => { void refreshAll(); }}
        requestConfirm={(req) => requestConfirm(req)}
        pushToast={(kind, message) => pushToast(kind, message)}
      />
      {!grantsExpanded && (
        <div style={{ marginTop: 10 }}>
          <button type="button" className="adm-btn" onClick={() => setGrantsExpanded(true)}>
            Show Temporary Access Grants
          </button>
        </div>
      )}
    </>
  );
}
