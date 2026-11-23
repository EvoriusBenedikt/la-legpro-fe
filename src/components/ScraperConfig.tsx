import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Database, ExternalLink, Pause, Play, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import api, { isHttpError } from '../services/api';
import { apiErrorMsg } from '../apiErrors';
import { useStrings, fill, msg, type Msg, type StringKey } from '../i18n';
import LoadingOrb from './LoadingOrb';
import { usePageTour } from '../tour/usePageTour';

interface ScraperSource {
  source_key: string;
  display_name: string;
  base_url: string;
  domain_group: 'national' | 'financial' | 'ict_cyber' | 'trade_investment' | 'labor_sectoral';
  adapter_type: string;
  enabled: boolean;
  min_year: number;
  max_pages_per_run: number;
  rate_limit_ms: number;
  skip_repealed: boolean;
  on_duplicate: 'skip' | 'replace';
  last_scraped_at: string | null;
  total_indexed: number;
  total_deduplicated: number;
  last_error: string | null;
}

interface DuplicateItem {
  source_key: string;
  canonical_key: string;
  judul: string;
  existing_id: number;
}

interface ScrapeRunSummary {
  dry_run: boolean;
  fetched: number;
  newly_indexed: number;
  deduplicated: number;
  replaced: number;
  skipped_repealed: number;
  kg_edges_added: number;
  duplicates: DuplicateItem[];
  portals_run: Array<{
    source_key: string;
    display_name: string;
    status: string;
    fetched: number;
    newly_indexed: number;
    deduplicated: number;
    replaced: number;
    error: string | null;
  }>;
}

interface CategoryCoverage {
  code: string;
  label_id: string;
  label_en: string;
  total: number;
  active: number;
}

interface BulkQueueStatus {
  running: boolean;
  paused: boolean;
  active_batch_id: string | null;
  counts: {
    discovered: number;
    queued: number;
    embedded: number;
    deduplicated: number;
    skipped_repealed: number;
    failed: number;
  };
}

type LoadState = 'loading' | 'unavailable' | 'error' | 'ready';

const GROUP_ORDER: ScraperSource['domain_group'][] = [
  'national',
  'financial',
  'ict_cyber',
  'trade_investment',
  'labor_sectoral',
];

export const ALL_CATEGORY_CODES = [
  'CIVIL_CONTRACT',
  'CORPORATE_INVESTMENT',
  'FINANCE_BANKING',
  'TECHNOLOGY_DIGITAL',
  'PROPERTY_AGRARIAN',
  'LABOR_MANPOWER',
  'TAX_CUSTOMS',
  'ENERGY_MINING_ENV',
  'IP_MEDIA',
  'TRADE_COMPETITION',
  'HEALTH_PHARMA',
  'TRANSPORT_LOGISTICS',
  'PROCUREMENT_SOE',
  'CRIMINAL_DISPUTE',
] as const;

const retryable = (e: unknown): boolean => !isHttpError(e) || e.response.status >= 500;

export default function ScraperConfig() {
  const t = useStrings();
  const [state, setState] = useState<LoadState>('loading');
  usePageTour('scraping', state === 'ready');
  const [sources, setSources] = useState<ScraperSource[]>([]);
  const [coverage, setCoverage] = useState<CategoryCoverage[]>([]);
  const [bulkStatus, setBulkStatus] = useState<BulkQueueStatus | null>(null);
  const [selectedCats, setSelectedCats] = useState<string[]>([...ALL_CATEGORY_CODES]);
  const [bulkMode, setBulkMode] = useState<'all' | 'national' | 'sectoral'>('all');
  const [bulkMinYear, setBulkMinYear] = useState<number>(2014);
  const [bulkActiveOnly, setBulkActiveOnly] = useState<boolean>(true);
  const [bulkBusy, setBulkBusy] = useState<boolean>(false);
  const [query, setQuery] = useState('');
  const [loadError, setLoadError] = useState<Msg | null>(null);
  const [loadRetry, setLoadRetry] = useState(false);
  const [actionError, setActionError] = useState<Msg | null>(null);
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<ScrapeRunSummary | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    setLoadError(null);
    setLoadRetry(false);
    try {
      const [srcRes, covRes, stRes] = await Promise.all([
        api.get<{ sources: ScraperSource[] }>('/api/scraper/sources'),
        api.get<{ categories: CategoryCoverage[] }>('/api/scraper/coverage').catch(() => ({ data: { categories: [] } })),
        api.get<BulkQueueStatus>('/api/scraper/bulk/status').catch(() => ({ data: null })),
      ]);
      setSources(srcRes.data.sources || []);
      setCoverage(covRes.data.categories || []);
      if (stRes.data) setBulkStatus(stRes.data);
      setState('ready');
    } catch (e) {
      if (isHttpError(e) && (e.response.status === 404 || e.response.status === 501)) {
        setState('unavailable');
      } else {
        setLoadError(apiErrorMsg(e, 'scrLoadError'));
        setLoadRetry(retryable(e));
        setState('error');
      }
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    if (!bulkStatus?.running) return;
    const iv = window.setInterval(() => {
      void Promise.all([
        api.get<BulkQueueStatus>('/api/scraper/bulk/status'),
        api.get<{ categories: CategoryCoverage[] }>('/api/scraper/coverage'),
      ]).then(([stRes, covRes]) => {
        setBulkStatus(stRes.data);
        setCoverage(covRes.data.categories || []);
      }).catch(() => {});
    }, 3500);
    return () => window.clearInterval(iv);
  }, [bulkStatus?.running]);

  const catLabel = (code: string): string => {
    const key = `repoCat_${code}` as StringKey;
    return t[key] || code;
  };

  const toggleCat = (code: string) => {
    setSelectedCats((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  };

  const handleBulkStart = async () => {
    setBulkBusy(true);
    setActionError(null);
    try {
      const res = await api.post<BulkQueueStatus>('/api/scraper/bulk/start', {
        categories: selectedCats.length > 0 ? selectedCats : [...ALL_CATEGORY_CODES],
        source_mode: bulkMode,
        min_year: bulkMinYear,
        active_only: bulkActiveOnly,
        max_pages_per_portal: 10,
      });
      setBulkStatus(res.data);
    } catch (e) {
      setActionError(apiErrorMsg(e, 'scrSaveError'));
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkControl = async (action: 'pause' | 'resume' | 'retry-failed') => {
    setBulkBusy(true);
    setActionError(null);
    try {
      const res = await api.post<BulkQueueStatus>(`/api/scraper/bulk/${action}`);
      setBulkStatus(res.data);
    } catch (e) {
      setActionError(apiErrorMsg(e, 'scrSaveError'));
    } finally {
      setBulkBusy(false);
    }
  };

  const groupLabel = (group: ScraperSource['domain_group']): string => {
    switch (group) {
      case 'national': return t.scrGroupNational;
      case 'financial': return t.scrGroupFinancial;
      case 'ict_cyber': return t.scrGroupIctCyber;
      case 'trade_investment': return t.scrGroupTradeInvestment;
      case 'labor_sectoral': return t.scrGroupLaborSectoral;
    }
  };

  const patchSource = async (
    sourceKey: string,
    patch: Partial<Pick<ScraperSource, 'enabled' | 'min_year' | 'skip_repealed' | 'on_duplicate'>>,
  ) => {
    setActionError(null);
    setSources((prev) => prev.map((s) => (s.source_key === sourceKey ? { ...s, ...patch } : s)));
    try {
      const res = await api.patch<{ sources: ScraperSource[] }>(
        `/api/scraper/sources/${encodeURIComponent(sourceKey)}`,
        patch,
      );
      setSources(res.data.sources);
    } catch (e) {
      setActionError(apiErrorMsg(e, 'scrSaveError'));
      void load();
    }
  };

  const bulkToggleGroup = async (group: ScraperSource['domain_group'], enabled: boolean) => {
    setActionError(null);
    setSources((prev) => prev.map((s) => (s.domain_group === group ? { ...s, enabled } : s)));
    try {
      const res = await api.post<{ sources: ScraperSource[] }>('/api/scraper/sources/bulk-toggle', {
        domain_group: group,
        enabled,
      });
      setSources(res.data.sources);
    } catch (e) {
      setActionError(apiErrorMsg(e, 'scrSaveError'));
      void load();
    }
  };

  const runScrape = async (opts: {
    sourceKeys?: string[];
    domainGroup?: string;
    dryRun?: boolean;
    onDuplicate?: 'skip' | 'replace';
  }) => {
    const key = opts.sourceKeys?.length === 1 ? opts.sourceKeys[0] : (opts.dryRun ? '__dry__' : '__all__');
    setRunningKey(key);
    setActionError(null);
    try {
      const res = await api.post<ScrapeRunSummary>(
        '/api/scraper/run',
        {
          source_keys: opts.sourceKeys ?? null,
          domain_group: opts.domainGroup ?? null,
          dry_run: Boolean(opts.dryRun),
          on_duplicate: opts.onDuplicate ?? null,
        },
        { timeout: 300_000 },
      );
      setLastSummary(res.data);
      if (!opts.dryRun) {
        await load();
      }
    } catch (e) {
      setActionError(apiErrorMsg(e, 'scrSaveError'));
    } finally {
      setRunningKey(null);
    }
  };

  const filteredByGroup = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<ScraperSource['domain_group'], ScraperSource[]>();
    GROUP_ORDER.forEach((g) => map.set(g, []));
    sources.forEach((s) => {
      if (q && !s.display_name.toLowerCase().includes(q) && !s.base_url.toLowerCase().includes(q) && !s.source_key.toLowerCase().includes(q)) {
        return;
      }
      map.get(s.domain_group)?.push(s);
    });
    return map;
  }, [sources, query]);

  if (state === 'loading') {
    return <div className="admin-view scraper-view"><LoadingOrb label={t.appLoading} /></div>;
  }

  if (state === 'unavailable') {
    return <div className="admin-view scraper-view"><p className="scraper-feedback" role="status">{t.scrUnavailable}</p></div>;
  }

  if (state === 'error') {
    return (
      <div className="admin-view scraper-view">
        <h1 className="tax-title">{t.scrTitle}</h1>
        <div className="scraper-feedback scraper-feedback--error" role="alert">
          <span>{msg(t, loadError ?? { key: 'scrLoadError' })}</span>
          {loadRetry && <button type="button" className="btn btn-secondary" onClick={() => { void load(); }}>{t.taxRetry}</button>}
        </div>
      </div>
    );
  }

  const anyActive = sources.some((s) => s.enabled);

  return (
    <div className="admin-view scraper-view">
      <div className="tax-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div><h1 className="tax-title">{t.scrTitle}</h1></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto', flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', border: '1px solid var(--border-color)', borderRadius: 8, background: 'var(--bg-card)' }}>
            <Search size={14} style={{ color: 'var(--text-secondary)' }} />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.scrSearchPh}
              style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: '0.82rem', width: 170 }}
            />
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            data-tour="scr-dry-run"
            disabled={runningKey !== null || !anyActive}
            onClick={() => { void runScrape({ dryRun: true }); }}
          >
            <ShieldCheck size={14} /> {runningKey === '__dry__' ? t.scrRunning : t.scrDryRun}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={runningKey !== null || !anyActive}
            onClick={() => { void runScrape({ dryRun: false }); }}
          >
            <Play size={14} /> {runningKey === '__all__' ? t.scrRunning : t.scrRun}
          </button>
        </div>
      </div>

      {/* Universal 14-Category Bulk Seeder Card */}
      <section data-tour="scr-categories" style={{ marginBottom: 18, padding: 14, borderRadius: 12, border: '1px solid var(--border-color)', background: 'var(--bg-card)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.92rem' }}>
              <Database size={16} style={{ color: 'var(--accent-color)' }} />
              <span>{t.scrBulkTitle}</span>
            </div>
            <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>{t.scrBulkSub}</p>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={() => setSelectedCats([...ALL_CATEGORY_CODES])}
            >
              {t.scrBulkSelectAll}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '3px 8px', fontSize: '0.72rem' }}
              onClick={() => setSelectedCats([])}
            >
              {t.scrBulkClearAll}
            </button>
          </div>
        </div>

        {/* 14-Category Coverage Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))', gap: 6, marginBottom: 12 }}>
          {ALL_CATEGORY_CODES.map((code) => {
            const cov = coverage.find((c) => c.code === code);
            const activeCount = cov?.active ?? 0;
            const checked = selectedCats.includes(code);
            return (
              <label
                key={code}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '6px 9px',
                  borderRadius: 8,
                  border: checked ? '1px solid rgba(59, 130, 246, 0.45)' : '1px solid var(--border-color)',
                  background: checked ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-main)',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleCat(code)}
                  />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{catLabel(code)}</span>
                </span>
                <span className="status-chip status-chip--neutral" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                  {activeCount}
                </span>
              </label>
            );
          })}
        </div>

        {/* Bulk Controls Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: '0.76rem' }}>
            <select
              value={bulkMode}
              onChange={(e) => setBulkMode(e.target.value as 'all' | 'national' | 'sectoral')}
              style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-main)', fontSize: '0.76rem' }}
            >
              <option value="all">{t.scrBulkSourceAll}</option>
              <option value="national">{t.scrBulkSourceNational}</option>
              <option value="sectoral">{t.scrBulkSourceSectoral}</option>
            </select>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span>{t.scrMinYear}</span>
              <input
                type="number"
                min={1945}
                max={2030}
                value={bulkMinYear}
                onChange={(e) => setBulkMinYear(Number(e.target.value) || 2014)}
                style={{ width: 64, padding: '3px 6px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-main)', fontSize: '0.76rem' }}
              />
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={bulkActiveOnly}
                onChange={(e) => setBulkActiveOnly(e.target.checked)}
              />
              <span>{t.scrBulkActiveOnly}</span>
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {bulkStatus?.running ? (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={bulkBusy}
                onClick={() => { void handleBulkControl('pause'); }}
              >
                <Pause size={13} /> {t.scrBulkPause}
              </button>
            ) : bulkStatus?.paused && (bulkStatus.counts.queued > 0) ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={bulkBusy}
                onClick={() => { void handleBulkControl('resume'); }}
              >
                <Play size={13} /> {t.scrBulkResume}
              </button>
            ) : null}

            {(bulkStatus?.counts.failed ?? 0) > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={bulkBusy}
                onClick={() => { void handleBulkControl('retry-failed'); }}
              >
                <RefreshCw size={13} /> {t.scrBulkRetryFailed} ({bulkStatus?.counts.failed})
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary"
              disabled={bulkBusy || bulkStatus?.running || selectedCats.length === 0}
              onClick={() => { void handleBulkStart(); }}
            >
              <Play size={13} /> {bulkStatus?.running ? t.scrRunning : t.scrBulkStart}
            </button>
          </div>
        </div>

        {bulkStatus && bulkStatus.counts.discovered > 0 && (
          <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            <span>Discovered: <strong>{bulkStatus.counts.discovered}</strong></span>
            <span>• Queued: <strong>{bulkStatus.counts.queued}</strong></span>
            <span>• Embedded: <strong>{bulkStatus.counts.embedded}</strong></span>
            <span>• Deduplicated: <strong>{bulkStatus.counts.deduplicated}</strong></span>
            {bulkStatus.counts.skipped_repealed > 0 && <span>• Dicabut: <strong>{bulkStatus.counts.skipped_repealed}</strong></span>}
            {bulkStatus.counts.failed > 0 && <span style={{ color: 'var(--danger-text)' }}>• Failed: <strong>{bulkStatus.counts.failed}</strong></span>}
          </div>
        )}
      </section>

      {actionError && (
        <div className="scraper-feedback scraper-feedback--error" role="alert">
          <span>{msg(t, actionError)}</span>
        </div>
      )}

      {lastSummary && (
        <div className="scraper-feedback" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 10, border: '1px solid var(--border-color)', background: 'var(--bg-card)', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: '0.82rem' }}>
            <strong>{lastSummary.dry_run ? t.scrDryRun : t.scrRunDone}</strong>
            <span>• {fill(t.scrStatsIndexed, { count: lastSummary.newly_indexed })}</span>
            <span>• {fill(t.scrStatsDeduped, { count: lastSummary.deduplicated })}</span>
            {lastSummary.replaced > 0 && <span>• {lastSummary.replaced} replaced</span>}
            {lastSummary.skipped_repealed > 0 && <span>• {lastSummary.skipped_repealed} dicabut</span>}
          </div>

          {lastSummary.duplicates.length > 0 && (
            <div style={{ padding: 10, borderRadius: 8, border: '1px solid rgba(245, 158, 11, 0.4)', background: 'rgba(245, 158, 11, 0.08)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.8rem', marginBottom: 6 }}>
                <AlertTriangle size={14} style={{ color: '#d97706' }} />
                <span>{fill(t.scrDupNoticeTitle, { count: lastSummary.duplicates.length })}</span>
              </div>
              <ul style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: '0.76rem', maxHeight: 110, overflowY: 'auto' }}>
                {lastSummary.duplicates.slice(0, 12).map((d, idx) => (
                  <li key={`${d.canonical_key}-${idx}`}>
                    <strong>[{d.source_key}]</strong> {d.judul} ({d.canonical_key})
                  </li>
                ))}
              </ul>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={runningKey !== null}
                  onClick={() => setLastSummary(null)}
                >
                  {t.scrDupSkip}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={runningKey !== null}
                  onClick={() => {
                    const keys = Array.from(new Set(lastSummary.duplicates.map((d) => d.source_key)));
                    void runScrape({ sourceKeys: keys, dryRun: false, onDuplicate: 'replace' });
                  }}
                >
                  {t.scrDupReplace}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {GROUP_ORDER.map((group, groupIdx) => {
        const items = filteredByGroup.get(group) ?? [];
        if (items.length === 0) return null;
        const activeCount = items.filter((s) => s.enabled).length;
        const allEnabled = activeCount === items.length;

        return (
          <section
            key={group}
            data-tour={groupIdx === 0 ? 'scr-sources' : undefined}
            style={{ marginBottom: 18, border: '1px solid var(--border-color)', borderRadius: 12, background: 'var(--bg-card)', overflow: 'hidden' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: 'var(--bg-element)', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: '0.88rem' }}>{groupLabel(group)}</strong>
                <span className="status-chip status-chip--neutral">{activeCount} / {items.length}</span>
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                onClick={() => { void bulkToggleGroup(group, !allEnabled); }}
              >
                {t.scrToggleAll}
              </button>
            </div>

            <div className="scraper-list" style={{ padding: '6px 14px' }}>
              {items.map((src) => (
                <div className="scraper-row" key={src.source_key} style={{ flexWrap: 'wrap', gap: 10, padding: '10px 0' }}>
                  <div style={{ minWidth: 200, flex: '1 1 220px' }}>
                    <div className="scraper-name" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>{src.display_name}</span>
                      <a href={src.base_url} target="_blank" rel="noreferrer" style={{ color: 'var(--text-secondary)', display: 'inline-flex' }} title={src.base_url}>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
                      <span>{src.adapter_type}</span>
                      <span>• {fill(t.scrStatsIndexed, { count: src.total_indexed })}</span>
                      <span>• {fill(t.scrStatsDeduped, { count: src.total_deduplicated })}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      <span>{t.scrMinYear}</span>
                      <input
                        type="number"
                        min={1945}
                        max={2030}
                        value={src.min_year}
                        onChange={(e) => {
                          const yr = Number(e.target.value);
                          if (yr >= 1945 && yr <= 2030) void patchSource(src.source_key, { min_year: yr });
                        }}
                        style={{ width: 64, padding: '2px 6px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-main)', fontSize: '0.76rem' }}
                      />
                    </label>

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.74rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={src.skip_repealed}
                        onChange={(e) => { void patchSource(src.source_key, { skip_repealed: e.target.checked }); }}
                      />
                      <span>{t.scrSkipRepealed}</span>
                    </label>

                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                      <span>{t.scrOnDuplicate}</span>
                      <select
                        value={src.on_duplicate}
                        onChange={(e) => { void patchSource(src.source_key, { on_duplicate: e.target.value as 'skip' | 'replace' }); }}
                        style={{ padding: '2px 6px', borderRadius: 6, border: '1px solid var(--border-color)', background: 'var(--bg-main)', fontSize: '0.74rem' }}
                      >
                        <option value="skip">{t.scrDupSkip}</option>
                        <option value="replace">{t.scrDupReplace}</option>
                      </select>
                    </label>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                      disabled={runningKey !== null}
                      onClick={() => { void runScrape({ sourceKeys: [src.source_key], dryRun: false }); }}
                    >
                      {runningKey === src.source_key ? t.scrRunning : <Play size={12} />}
                    </button>

                    <button
                      type="button"
                      className="scraper-toggle"
                      role="switch"
                      aria-checked={src.enabled}
                      aria-label={src.display_name}
                      onClick={() => { void patchSource(src.source_key, { enabled: !src.enabled }); }}
                    >
                      <span className={`status-chip ${src.enabled ? 'status-chip--success' : 'status-chip--neutral'}`}>
                        {src.enabled ? t.scrActive : t.scrInactive}
                      </span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
