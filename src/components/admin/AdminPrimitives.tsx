import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Loader2, Lock, RotateCcw,
} from 'lucide-react';

/* ── CopyIdButton (spin-swap 280ms) ──────────────────────────────────────── */
export function CopyIdButton({ value, label = 'Copy ID' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!value) return;
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => {});
  };

  return (
    <button
      type="button"
      className="adm-icon-btn"
      onClick={handleCopy}
      title={copied ? 'Copied' : label}
      aria-label={copied ? 'Copied' : label}
      style={{ width: 26, height: 26 }}
    >
      {copied ? (
        <Check key="check" size={13} className="adm-spin-swap" style={{ color: '#059669' }} />
      ) : (
        <Copy key="copy" size={13} />
      )}
    </button>
  );
}

/* ── RelativeTime with full DD/MM/YYYY HH:MM tooltip ─────────────────────── */
export function formatExactDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  const diffMo = Math.floor(diffDay / 30);
  return `${diffMo}mo ago`;
}

export function RelativeTime({ iso }: { iso: string | null | undefined }) {
  if (!iso) {
    return <span className="adm-tabular" style={{ color: '#94a3b8' }}>Never</span>;
  }
  const exact = formatExactDateTime(iso);
  const rel = formatRelativeTime(iso);
  return (
    <span className="adm-tabular" title={exact} style={{ whiteSpace: 'nowrap' }}>
      {rel}
    </span>
  );
}

/* ── Unified <RoleControl /> ─────────────────────────────────────────────── */
export interface RoleOption {
  value: string;
  label: string;
}

const ROLE_DISPLAY: Record<string, string> = {
  pengguna: 'User',
  manajer: 'Manager',
  direktur: 'Director',
  admin: 'Admin',
  'sekretaris perusahaan': 'Corporate Secretary',
  'insinyur ti': 'IT Engineer',
  developer: 'Developer',
  dewa: 'Dewa',
};

export function formatRoleLabel(role: string): string {
  const key = (role || '').toLowerCase();
  return ROLE_DISPLAY[key] || role;
}

export function RoleControl({
  role,
  editable,
  options,
  busy = false,
  onChange,
}: {
  role: string;
  editable: boolean;
  options: RoleOption[];
  busy?: boolean;
  onChange: (nextRole: string) => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!editable) {
    return (
      <span
        className="adm-role-pill adm-role-pill--locked"
        title="Managed by higher role level"
      >
        <Lock size={11} aria-hidden="true" />
        <span>{formatRoleLabel(role)}</span>
      </span>
    );
  }

  return (
    <div className="adm-popover-wrap" ref={wrapRef}>
      <button
        type="button"
        className="adm-role-pill"
        disabled={busy}
        onClick={() => setOpen(o => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span>{formatRoleLabel(role)}</span>
        {busy ? (
          <Loader2 size={12} className="admin-spin" aria-hidden="true" />
        ) : (
          <ChevronDown size={12} aria-hidden="true" />
        )}
      </button>
      {open && (
        <div className="adm-popover" role="menu" style={{ minWidth: 180 }}>
          {options.map(opt => {
            const active = opt.value.toLowerCase() === role.toLowerCase();
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className={`adm-role-menu-item ${active ? 'adm-role-menu-item--active' : ''}`}
                onClick={() => {
                  setOpen(false);
                  if (!active) void onChange(opt.value);
                }}
              >
                <span>{opt.label}</span>
                {active && <Check size={13} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ── DateRangePopover (replaces native date inputs) ──────────────────────── */
const toYmd = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function DateRangePopover({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (nextFrom: string, nextTo: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const applyPreset = (daysBack: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - daysBack);
    onChange(toYmd(start), toYmd(end));
    setOpen(false);
  };

  const label = from || to
    ? `${from || '…'} → ${to || '…'}`
    : 'Date range';

  return (
    <div className="adm-popover-wrap" ref={wrapRef}>
      <button
        type="button"
        className="adm-btn"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        style={{
          height: 36,
          borderColor: from || to ? '#93c5fd' : '#e2e8f0',
          background: from || to ? 'rgba(239, 246, 255, 0.7)' : '#ffffff',
          color: from || to ? '#1d4ed8' : '#334155',
        }}
      >
        <Calendar size={14} aria-hidden="true" />
        <span className="adm-tabular">{label}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div className="adm-popover" style={{ minWidth: 270 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" className="adm-btn" style={{ height: 28, fontSize: 12, padding: '0 10px' }} onClick={() => applyPreset(0)}>
              Today
            </button>
            <button type="button" className="adm-btn" style={{ height: 28, fontSize: 12, padding: '0 10px' }} onClick={() => applyPreset(6)}>
              Last 7 days
            </button>
            <button type="button" className="adm-btn" style={{ height: 28, fontSize: 12, padding: '0 10px' }} onClick={() => applyPreset(29)}>
              Last 30 days
            </button>
          </div>
          <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 8, display: 'grid', gap: 6 }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b' }}>Custom range</div>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: '#475569' }}>
              From
              <input
                type="date"
                className="adm-input"
                style={{ height: 30, width: 160 }}
                value={from}
                max={to || undefined}
                onChange={e => onChange(e.target.value, to)}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: '#475569' }}>
              To
              <input
                type="date"
                className="adm-input"
                style={{ height: 30, width: 160 }}
                value={to}
                min={from || undefined}
                onChange={e => onChange(from, e.target.value)}
              />
            </label>
            {(from || to) && (
              <button
                type="button"
                className="adm-btn adm-btn--ghost"
                style={{ height: 28, fontSize: 12 }}
                onClick={() => { onChange('', ''); setOpen(false); }}
              >
                Clear dates
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Unified <FilterToolbar /> ───────────────────────────────────────────── */
export function FilterToolbar({
  children,
  hasActiveFilters,
  onReset,
}: {
  children: React.ReactNode;
  hasActiveFilters: boolean;
  onReset: () => void;
}) {
  return (
    <div className="adm-filter-bar">
      {children}
      {hasActiveFilters && (
        <button
          type="button"
          className="adm-btn adm-btn--ghost adm-filter-reset"
          onClick={onReset}
        >
          <RotateCcw size={13} aria-hidden="true" />
          Reset Filters
        </button>
      )}
    </div>
  );
}

/* ── Semantic <ActionBadge /> & Safe Details Tokenizer ───────────────────── */
const ACTION_META: Record<string, { label: string; tone: 'slate' | 'blue' | 'indigo' | 'emerald' | 'amber' | 'rose' }> = {
  LOGIN: { label: 'Login', tone: 'blue' },
  LOGIN_SUCCESS: { label: 'Login', tone: 'blue' },
  SSO_LOGIN: { label: 'SSO Login', tone: 'blue' },
  SSO_LOGIN_SUCCESS: { label: 'SSO Login', tone: 'blue' },
  SSO_ACCOUNT_LINKED: { label: 'SSO Linked', tone: 'indigo' },
  LOGOUT_ALL_DEVICES: { label: 'Logout All', tone: 'amber' },
  PROFILE_UPDATE: { label: 'Profile Updated', tone: 'amber' },
  PASSWORD_CHANGE: { label: 'Password Changed', tone: 'amber' },
  ROLE_CHANGE: { label: 'Role Changed', tone: 'indigo' },
  GRANT_ACCESS: { label: 'Access Granted', tone: 'emerald' },
  REVOKE_ACCESS: { label: 'Access Revoked', tone: 'rose' },
  REFERENCE_URL_IMPORT: { label: 'URL Import', tone: 'indigo' },
  REFERENCE_URL_COMMIT: { label: 'URL Committed', tone: 'emerald' },
  CONFIRM_DOCUMENT: { label: 'Doc Confirmed', tone: 'emerald' },
  REJECT_DOCUMENT: { label: 'Doc Rejected', tone: 'rose' },
  DELETE_DOCUMENT: { label: 'Doc Deleted', tone: 'rose' },
  SEARCH: { label: 'AI Search', tone: 'slate' },
  UPLOAD: { label: 'Upload', tone: 'indigo' },
  summary_report_exported: { label: 'Summary Exported', tone: 'emerald' },
};

export function ActionBadge({ action }: { action: string }) {
  const meta = ACTION_META[action] || {
    label: action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()),
    tone: /FAIL|REJECT|REVOKE|DELETE|ERROR/i.test(action) ? 'rose' : 'slate',
  };
  return (
    <span className={`adm-badge adm-badge--${meta.tone}`} title={action}>
      {meta.label}
    </span>
  );
}

/**
 * Regex-boundary tokenizer for `details` strings mixing space-delimited
 * key=value pairs where values themselves contain spaces (e.g., `ua=Mozilla/5.0 (Windows NT 10.0...)`).
 */
export function parseAuditDetails(details: string): {
  pairs: Record<string, string>;
  chips: string[];
  raw: string;
} {
  const raw = (details || '').trim();
  if (!raw) return { pairs: {}, chips: [], raw: '' };

  const keyRegex = /(?:^|\s)(ip|ua|provider|upload_id|status|error)=/g;
  const matches: { key: string; valStart: number; keyStart: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = keyRegex.exec(raw)) !== null) {
    matches.push({
      key: m[1],
      valStart: m.index + m[0].length,
      keyStart: m.index,
    });
  }

  if (matches.length === 0) {
    return { pairs: {}, chips: [], raw };
  }

  const pairs: Record<string, string> = {};
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].valStart;
    const end = i + 1 < matches.length ? matches[i + 1].keyStart : raw.length;
    pairs[matches[i].key] = raw.slice(start, end).trim();
  }

  const chips: string[] = [];
  if (pairs.ip) chips.push(`IP: ${pairs.ip}`);
  if (pairs.provider) chips.push(`Provider: ${pairs.provider}`);
  if (pairs.upload_id) chips.push(`Upload: ${pairs.upload_id.slice(0, 8)}…`);
  if (pairs.status && chips.length < 2) chips.push(`Status: ${pairs.status}`);

  return { pairs, chips: chips.slice(0, 2), raw };
}

export function parseUserAgentSummary(ua: string): string {
  if (!ua) return 'Unknown';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  let os = '';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  return os ? `${browser} on ${os}` : browser;
}

/* ── Skeleton, Empty State & Pagination ──────────────────────────────────── */
export function AdminTableSkeleton({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <tbody>
          {Array.from({ length: rows }).map((_, rIdx) => (
            <tr key={rIdx}>
              {Array.from({ length: cols }).map((__, cIdx) => (
                <td key={cIdx}>
                  <div className="adm-skeleton-bar" style={{ width: cIdx === 0 ? '60%' : '85%' }} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdminEmptyState({
  icon,
  title,
  guidance,
  onClear,
}: {
  icon: React.ReactNode;
  title: string;
  guidance: string;
  onClear?: () => void;
}) {
  return (
    <div className="adm-empty">
      <div className="adm-empty-icon">{icon}</div>
      <h3 className="adm-empty-title">{title}</h3>
      <p className="adm-empty-desc">{guidance}</p>
      {onClear && (
        <button type="button" className="adm-btn" style={{ marginTop: 6 }} onClick={onClear}>
          Clear Filters
        </button>
      )}
    </div>
  );
}

export function AdminPagination({
  page,
  pageSize,
  total,
  loading = false,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  loading?: boolean;
  onPageChange: (next: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <div className="adm-pagination">
      <span>
        Showing <strong>{start}–{end}</strong> of <strong>{total}</strong>
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {onPageSizeChange && (
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span>Rows:</span>
            <select
              className="adm-select"
              style={{ height: 30, minWidth: 66, padding: '0 8px' }}
              value={pageSize}
              onChange={e => onPageSizeChange(Number(e.target.value))}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
          </label>
        )}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="adm-icon-btn"
            disabled={page <= 1 || loading}
            onClick={() => onPageChange(page - 1)}
            aria-label="Previous page"
          >
            <ChevronLeft size={16} />
          </button>
          <span style={{ padding: '0 6px' }}>
            {page} / {pageCount}
          </span>
          <button
            type="button"
            className="adm-icon-btn"
            disabled={page >= pageCount || loading}
            onClick={() => onPageChange(page + 1)}
            aria-label="Next page"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
