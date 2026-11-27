import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowDown, ArrowUp, ArrowUpRight, Bell, BellOff, Calendar, FileText, Files, FolderOpen, Grid2X2,
  Inbox, List, MoreVertical, Pencil, RefreshCw, Sparkles, Trash2,
} from 'lucide-react';
import PenggunaShell from './PenggunaShell';
import LoadingOrb from './LoadingOrb';
import { PenRedrawPlusCheck } from './PenRedrawPlusCheck';
import { WorkspaceIcon } from './WorkspaceIcon';
import { RenameDialog, CreateWorkspaceModal } from './DocActionModals';
import { ConfirmDialog } from './ConfirmDialog';
import { useAuth } from '../hooks/useAuth';
import { useContractUpload } from '../hooks/useContractUpload';
import { useDocumentNotifications } from '../hooks/useDocumentNotifications';
import { useStrings, fill, msg, LocalizedError, PENGGUNA_HERO_POOLS, type Msg } from '../i18n';
import { useDateFormatters } from '../format';
import api from '../services/api';
import { getRecentWorkspaceIds, recordWorkspaceAccess } from '../services/recentWorkspaces';
import { apiErrorMsg } from '../apiErrors';
import { DEMO_NOTEBOOK_ROW, isTourDemoId } from '../tour/demoData';
import { useOptionalTour } from '../tour/tourContext';
import { usePageTour } from '../tour/usePageTour';
import './PenggunaHome.css';

/* FEAT phase-1 (2026-10-23, phase-2 2026-10-24): pengguna-only home page
   matching the approved Notebookly reference — a large serif-accent hero,
   gradient-cover featured cards and the grid/list library below, mounted
   inside the shared standalone PenggunaShell (App.tsx routes it outside
   the classic sidebar shell, only for role pengguna). Data is real: the
   same /api/compliance-history Contract Monitor consumes (id, filename,
   company_name, expiration_date, created_at — no clause counts, so cards
   show the expiry status instead of a source count). Decorative cover art
   (gradient + arcs + glyph) is derived deterministically from the row id.
   All tokens are production (tokens.css), so both themes hold with no
   per-theme overrides. */

const HERO_SESSION_KEY = 'la_hero_pair_v1';

function pickSessionHeroIndex(token: string | null): number {
  const poolLen = PENGGUNA_HERO_POOLS.id.length;
  const sessionId = token ? token.slice(-16) : 'anon';
  try {
    const raw = sessionStorage.getItem(HERO_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { sessionId?: string; idx?: number };
      if (
        parsed.sessionId === sessionId &&
        typeof parsed.idx === 'number' &&
        parsed.idx >= 0 &&
        parsed.idx < poolLen
      ) {
        return parsed.idx;
      }
    }
    const idx = Math.floor(Math.random() * poolLen);
    sessionStorage.setItem(HERO_SESSION_KEY, JSON.stringify({ sessionId, idx }));
    return idx;
  } catch {
    return Math.floor(Math.random() * poolLen);
  }
}

interface ComplianceHistoryRow {
  id: string;
  filename: string;
  company_name: string | null;
  expiration_date: string | null;
  created_at: string;
}

/* Notebook-level row (GET /compliance-history/notebooks): the root document
   plus how many documents the notebook holds (migration 014 grouping). */
interface NotebookRow extends ComplianceHistoryRow {
  document_count: number;
  /* Latest document's created_at in the notebook — "date modified" (the
     last time a document was added). Falls back to created_at for old rows. */
  modified_at: string | null;
  last_accessed_at?: string | null;
  description?: string;
  icon?: string;
  recent_documents?: string[];
  fatal_count?: number;
  risk_count?: number;
  sesuai_count?: number;
  total_clauses?: number;
}

function formatRelativeTime(iso: string | null | undefined, locale: string, fallback: string): string {
  if (!iso) return fallback;
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T');
  const ts = Date.parse(normalized);
  if (Number.isNaN(ts)) return fallback;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const isId = locale.startsWith('id');
  if (diffSec < 60) return isId ? 'Baru saja' : 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return isId ? `${mins}m lalu` : `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return isId ? `${hrs}j lalu` : `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return isId ? `${days}h lalu` : `${days}d ago`;
  return fallback;
}

function getWorkspaceStatusBadge(doc: NotebookRow, isId: boolean): { cls: string; label: string } {
  const fatal = doc.fatal_count ?? 0;
  const risk = doc.risk_count ?? 0;
  const clauses = doc.total_clauses ?? 0;
  const totalRisks = fatal + risk;
  if (fatal > 0) {
    return {
      cls: 'ph-risk-pill ph-risk-pill--fatal',
      label: isId ? `${totalRisks} Risiko` : `${totalRisks} ${totalRisks === 1 ? 'Risk' : 'Risks'}`,
    };
  }
  if (risk > 0) {
    return {
      cls: 'ph-risk-pill ph-risk-pill--warn',
      label: isId ? `${risk} Risiko` : `${risk} ${risk === 1 ? 'Risk' : 'Risks'}`,
    };
  }
  if (clauses > 0) {
    return {
      cls: 'ph-risk-pill ph-risk-pill--ok',
      label: isId ? 'Patuh' : 'Compliant',
    };
  }
  if ((doc.document_count || 0) > 0) {
    return {
      cls: 'ph-risk-pill ph-risk-pill--analyzed',
      label: isId ? 'Dianalisis AI' : 'AI Analyzed',
    };
  }
  return {
    cls: 'ph-risk-pill ph-risk-pill--empty',
    label: isId ? 'Kosong' : 'Empty',
  };
}

/* Cover art palette with matching ambient card tints (restrained institutional spectrum, no purple). */
const COVERS = [
  { cls: 'cover-chancery', tint: 'ph-tint-indigo', accent: '#2563eb' },
  { cls: 'cover-coral', tint: 'ph-tint-coral', accent: '#b45309' },
  { cls: 'cover-forest', tint: 'ph-tint-forest', accent: '#1e5f55' },
  { cls: 'cover-sand', tint: 'ph-tint-sand', accent: '#a8874a' },
  { cls: 'cover-slate', tint: 'ph-tint-slate', accent: '#334155' },
  { cls: 'cover-teal', tint: 'ph-tint-teal', accent: '#16555e' },
] as const;

function coverFor(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return COVERS[Math.abs(hash) % COVERS.length];
}

/* Menu semantics promise arrow navigation (copied from LegalOpinion's
   shared handler): wraps at both ends, Home/End jump. The card menu and
   the delete dialog focus their first item on open so the arrows are
   discoverable. */
function handleMenuKeys(e: ReactKeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
  const items = Array.from(
    e.currentTarget.querySelectorAll<HTMLElement>(
      'button[role="menuitem"], button[role="menuitemradio"]'
    )
  );
  if (items.length === 0) return;
  const idx = items.indexOf(document.activeElement as HTMLElement);
  const next =
    e.key === 'Home'
      ? 0
      : e.key === 'End'
        ? items.length - 1
        : e.key === 'ArrowDown'
          ? (idx + 1) % items.length
          : (idx - 1 + items.length) % items.length;
  e.preventDefault();
  items[next].focus();
}

export default function PenggunaHome() {
  const t = useStrings();
  const { formatDate, formatNumber, locale } = useDateFormatters();
  const isIdLocale = locale.startsWith('id');
  const { subscribe, notify } = useContractUpload();
  const [documents, setDocuments] = useState<NotebookRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<Msg | null>(null);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const { unreadByNotebook, mutedNotebooks, toggleMute } = useDocumentNotifications();
  const tour = useOptionalTour();
  usePageTour('pengguna-home', !isLoading);
  const showTourDemo =
    tour?.activeTourId === 'pengguna-home' && !isLoading && !loadError && documents.length === 0;
  const effectiveDocuments = useMemo<NotebookRow[]>(
    () => (showTourDemo ? [DEMO_NOTEBOOK_ROW] : documents),
    [showTourDemo, documents],
  );
  /* List view is sortable by date modified; newest first by default. */
  const [modifiedSort, setModifiedSort] = useState<'desc' | 'asc'>('desc');
  /* FEAT (2026-10-27 & 2026-11-06): opening a form modal to enter
     workspace name and optional description/notes. On submit, POST
     /compliance-history/notebooks creates the workspace, refreshes the
     list, and shows the pen-redraw success state on the CTA button. */
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [workspaceCreated, setWorkspaceCreated] = useState(false);
  const createResetTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (createResetTimerRef.current !== null) {
        window.clearTimeout(createResetTimerRef.current);
      }
    };
  }, []);
  /* Clear programmatic focus restored by useDialogA11y when the create modal
     closes after submission so :focus-visible does not paint a lingering blue
     outline around the green "Workspace created" / "New workspace" button. */
  useEffect(() => {
    if (!workspaceCreated || createModalOpen) return;
    const raf = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        active.closest('.ph-hero-cta, .ph-dock-pill, [data-tour="ph-empty-new-workspace"]')
      ) {
        active.blur();
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [workspaceCreated, createModalOpen]);
  const handleCreateWorkspace = async (name: string, description: string, icon?: string) => {
    try {
      await api.post('/api/compliance-history/notebooks', { name, description, icon });
      api.get('/api/compliance-history/notebooks')
        .then((res) => setDocuments(res.data.notebooks || []))
        .catch(() => { /* keep showing the previous list */ });
      setWorkspaceCreated(true);
      if (createResetTimerRef.current !== null) {
        window.clearTimeout(createResetTimerRef.current);
      }
      createResetTimerRef.current = window.setTimeout(() => {
        setWorkspaceCreated(false);
      }, 2400);
    } catch (err) {
      notify('error', apiErrorMsg(err, 'homeCreateErr'), 12000);
      throw err;
    }
  };
  /* NotebookLM-style card kebab (2026-10-27): one open menu at a time,
     fixed-positioned via portal (so neighbor cards and any overflow frame
     can never clip it) and anchored to the trigger button's rect. The
     delete action routes through the confirm dialog — the same cascade
     DELETE the Contracts page uses for the notebook's root document. */
  const [menuFor, setMenuFor] = useState<
    { doc: NotebookRow; top: number; left: number; anchorTop: number } | null
  >(null);
  const [deleteTarget, setDeleteTarget] = useState<NotebookRow | null>(null);
  const [renameTarget, setRenameTarget] = useState<NotebookRow | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  /* Dismiss the card menu on Escape, any click outside its trigger and
     the portaled menu, and on any scroll/resize (the fixed menu would
     otherwise detach from its anchor button). */
  useEffect(() => {
    if (!menuFor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuFor(null);
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.ph-card-menu-btn') && !target.closest('.ph-card-menu')) {
        setMenuFor(null);
      }
    };
    const onMove = () => setMenuFor(null);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [menuFor]);

  /* Flip the portaled menu above its button when the downward position
     would leave the viewport; runs before paint so no jump is visible. */
  useLayoutEffect(() => {
    if (!menuFor || !menuRef.current) return;
    const h = menuRef.current.offsetHeight;
    if (menuFor.top + h > window.innerHeight - 8) {
      menuRef.current.style.top = `${Math.max(8, menuFor.anchorTop - 4 - h)}px`;
    }
  }, [menuFor]);

  const { token } = useAuth();
  const heroPair = useMemo(() => PENGGUNA_HERO_POOLS[locale][pickSessionHeroIndex(token)], [locale, token]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await api.get('/api/compliance-history/notebooks');
        if (!cancelled) setDocuments(res.data.notebooks || []);
      } catch (err) {
        if (!cancelled) setLoadError(apiErrorMsg(err, 'homeLoadFailTitle'));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  /* Quiet refresh when an analysis job finishes: upload from this page,
     contract appears on the cards. Failures stay silent here — the upload
     toasts + bell already tell the user what went wrong. */
  useEffect(
    () =>
      subscribe((job) => {
        if (job.status !== 'done') return;
        api.get('/api/compliance-history/notebooks')
          .then((res) => setDocuments(res.data.notebooks || []))
          .catch(() => { /* keep showing the previous list */ });
      }),
    [subscribe]
  );

  const filteredDocs = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return effectiveDocuments;
    return effectiveDocuments.filter((doc) =>
      (doc.company_name ?? '').toLowerCase().includes(normalized) ||
      doc.filename.toLowerCase().includes(normalized));
  }, [effectiveDocuments, query]);

  /* Both views sort by date modified (string compare is safe — modified_at
     is a zero-padded YYYY-MM-DD HH24:MI:SS). The toggle arrow lives next to
     the "Diubah" column header in the list view and applies to the grid
     too, so switching views never reorders under the user (2026-10-26). */
  const sortedDocs = useMemo(() => {
    const modOf = (d: NotebookRow) => d.modified_at ?? d.created_at;
    return [...filteredDocs].sort((a, b) =>
      modifiedSort === 'desc'
        ? modOf(b).localeCompare(modOf(a))
        : modOf(a).localeCompare(modOf(b)));
  }, [filteredDocs, modifiedSort]);

  const [recentTick, setRecentTick] = useState(0);
  useEffect(() => {
    const onUpdate = () => setRecentTick((t) => t + 1);
    window.addEventListener('recent-workspaces-updated', onUpdate);
    return () => window.removeEventListener('recent-workspaces-updated', onUpdate);
  }, []);

  /* Top 4 recently opened/modified workspaces for the Recent section.
     Uses browser access history and backend last_accessed_at so that
     clicking any workspace immediately promotes it to Recent workspaces. */
  const recentDocs = useMemo(() => {
    const localRecentIds = getRecentWorkspaceIds();
    const localRank = new Map<string, number>();
    localRecentIds.forEach((id, idx) => localRank.set(id, idx));

    const accessOf = (d: NotebookRow) => d.last_accessed_at ?? d.modified_at ?? d.created_at;

    return [...filteredDocs]
      .sort((a, b) => {
        const rankA = localRank.has(a.id) ? localRank.get(a.id)! : 999999;
        const rankB = localRank.has(b.id) ? localRank.get(b.id)! : 999999;
        if (rankA !== rankB) {
          return rankA - rankB;
        }
        return accessOf(b).localeCompare(accessOf(a));
      })
      .slice(0, 4);
  }, [filteredDocs, recentTick]);

  const openCardMenu = (doc: NotebookRow, buttonEl: HTMLElement) => {
    if (isTourDemoId(doc.id)) {
      notify('info', { key: 'tourDemoReadOnlyToast' }, 4000);
      return;
    }
    if (menuFor?.doc.id === doc.id) {
      setMenuFor(null);
      return;
    }
    const r = buttonEl.getBoundingClientRect();
    const MENU_W = 190;
    setMenuFor({
      doc,
      top: r.bottom + 4,
      left: Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8)),
      anchorTop: r.top,
    });
  };

  const totalWorkspaces = effectiveDocuments.length;
  const totalContracts = useMemo(() => {
    return effectiveDocuments.reduce((sum, d) => sum + (d.document_count || 0), 0);
  }, [effectiveDocuments]);
  const totalHighRisks = useMemo(() => {
    return effectiveDocuments.reduce((sum, d) => sum + (d.fatal_count || 0) + (d.risk_count || 0), 0);
  }, [effectiveDocuments]);
  const totalClausesReviewed = useMemo(() => {
    return effectiveDocuments.reduce((sum, d) => sum + (d.total_clauses || 0), 0);
  }, [effectiveDocuments]);

  // 60fps cursor-reactive spotlight + Legal Pulse border catchlight via CSS variables (zero React re-renders)
  const heroRef = useRef<HTMLElement>(null);
  const bentoRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const clientX = e.clientX;
    const clientY = e.clientY;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const hero = heroRef.current;
      if (!hero) return;
      const hr = hero.getBoundingClientRect();
      hero.style.setProperty('--mouse-x', `${clientX - hr.left}px`);
      hero.style.setProperty('--mouse-y', `${clientY - hr.top}px`);
      hero.style.setProperty('--spotlight-opacity', '1');

      const bento = bentoRef.current;
      if (bento) {
        const br = bento.getBoundingClientRect();
        bento.style.setProperty('--bento-x', `${clientX - br.left}px`);
        bento.style.setProperty('--bento-y', `${clientY - br.top}px`);
      }
    });
  };

  const handleHeroMouseLeave = () => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    heroRef.current?.style.setProperty('--spotlight-opacity', '0');
  };

  const loadingPanel = isLoading ? (
    <LoadingOrb className="loading-orb--padded" label={t.homeLoading} />
  ) : loadError ? (
    <div className="ph-panel">
      <AlertTriangle size={36} aria-hidden="true" />
      <h3>{t.homeLoadFailTitle}</h3>
      <p>{msg(t, loadError)}</p>
      <button className="ph-button ph-button--primary" type="button" onClick={() => window.location.reload()}>
        <RefreshCw size={15} aria-hidden="true" /> {t.homeRetry}
      </button>
    </div>
  ) : effectiveDocuments.length === 0 ? (
    <div className="ph-panel">
      <Inbox size={36} aria-hidden="true" />
      <h3>{t.homeEmptyTitle}</h3>
      <p>{t.homeEmptyBody}</p>
      <button
        className={`ph-button ${workspaceCreated ? 'ph-button--success' : 'ph-button--primary'}`}
        type="button"
        data-tour="ph-empty-new-workspace"
        onClick={() => { if (!workspaceCreated) setCreateModalOpen(true); }}
      >
        <PenRedrawPlusCheck active={workspaceCreated} size={16} />
        <span>{workspaceCreated ? t.homeCtaWorkspaceCreated : t.homeCtaNewWorkspace}</span>
      </button>
    </div>
  ) : null;

  return (
    <PenggunaShell
      search={{
        value: query,
        /* Typing away the card a card menu points at would strand the
           fixed menu — close it on every keystroke. */
        onChange: (v) => { setQuery(v); setMenuFor(null); },
        label: t.homeSearchPh,
        clearAria: t.cmSearchClear,
      }}
    >
      <main className="ph-main">
        {/* Hero — 2-column tinted architectural banner + cursor-reactive spotlight + Legal Pulse Bento */}
        <section
          ref={heroRef}
          className="ph-hero"
          onMouseMove={handleHeroMouseMove}
          onMouseLeave={handleHeroMouseLeave}
        >
          <div className="ph-hero-copy">
            <span className="ph-eyebrow"><Sparkles size={14} aria-hidden="true" /> {t.homeEyebrow}</span>
            <h1>
              <span className="ph-hero-line1">{heroPair.title1}</span>
              <br />
              <em className="ph-hero-em">{heroPair.titleEm}</em>
            </h1>
            <p className="ph-body ph-hero-sub">{heroPair.body}</p>
            <div className="ph-hero-actions">
              <button
                className={`group btn-press-cue ph-button ph-hero-cta ${workspaceCreated ? 'ph-button--success' : 'ph-button--primary'}`}
                type="button"
                data-tour="ph-new-workspace"
                onClick={() => { if (!workspaceCreated) setCreateModalOpen(true); }}
              >
                <PenRedrawPlusCheck
                  active={workspaceCreated}
                  size={17}
                  className={workspaceCreated ? undefined : 'icon-plus-spin'}
                />
                <span className="ph-dock-pill-label">
                  {workspaceCreated ? t.homeCtaWorkspaceCreated : t.homeCtaNewWorkspace}
                </span>
              </button>
            </div>
          </div>
          <div className="ph-hero-right">
            <div ref={bentoRef} className="ph-pulse-bento" role="region" aria-label="Legal Pulse summary">
              <div className="ph-pulse-head">
                <span className="ph-pulse-title">{isIdLocale ? 'Ringkasan Hukum' : 'Legal Pulse'}</span>
                <div className="ph-stat-chip ph-stat-chip--badge">
                  <span className="ph-stat-dot" aria-hidden="true" />
                  <span className="ph-stat-label">{t.homeStatsAiReady}</span>
                </div>
              </div>
              <div className="ph-pulse-grid">
                <div className="ph-pulse-tile">
                  <span className="ph-stat-value">{formatNumber(totalWorkspaces)}</span>
                  <span className="ph-stat-label">{t.homeStatsWorkspaces}</span>
                </div>
                <div className="ph-pulse-tile">
                  <span className="ph-stat-value">{formatNumber(totalContracts)}</span>
                  <span className="ph-stat-label">{t.homeStatsDocuments}</span>
                </div>
                <div className={`ph-pulse-tile ${totalHighRisks > 0 ? 'ph-pulse-tile--risk' : 'ph-pulse-tile--safe'}`}>
                  <span className="ph-stat-value">{formatNumber(totalHighRisks)}</span>
                  <span className="ph-stat-label">{isIdLocale ? 'Risiko Terdeteksi' : 'Risks Flagged'}</span>
                </div>
                <div className="ph-pulse-tile">
                  <span className="ph-stat-value">{formatNumber(totalClausesReviewed)}</span>
                  <span className="ph-stat-label">{isIdLocale ? 'Pasal Diperiksa' : 'Clauses Reviewed'}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Recent workspaces & Your workspaces */}
        {loadingPanel}
        {!loadingPanel && effectiveDocuments.length > 0 && (
          filteredDocs.length === 0 ? (
            <div className="ph-panel ph-panel--flat">
              <Inbox size={34} aria-hidden="true" />
              <h3>{t.homeNoMatchTitle}</h3>
              <p>{t.homeNoMatchBody}</p>
              <button className="ph-button ph-button--ghost" type="button" onClick={() => setQuery('')}>{t.cmClearFilters}</button>
            </div>
          ) : (
            <>
              {/* Recent workspaces — showcase top 4 recently opened workspaces with bigger cards */}
              <section className="ph-section" aria-label={t.homeRecentTitle}>
                <div className="ph-section-heading">
                  <div>
                    <span className="ph-kicker">{t.homeRecentKicker}</span>
                    <h2>{t.homeRecentTitle}</h2>
                  </div>
                </div>
                <div className="ph-recent-grid">
                  {recentDocs.map((doc, idx) => {
                    const cover = coverFor(doc.id);
                    const name = doc.company_name ?? doc.filename;
                    const menuOpen = menuFor?.doc.id === doc.id;
                    const hasFiles = doc.document_count > 0;
                    const recentDocsList: string[] = Array.isArray(doc.recent_documents)
                      ? doc.recent_documents
                      : typeof doc.recent_documents === 'string'
                        ? (() => { try { return JSON.parse(doc.recent_documents); } catch { return []; } })()
                        : [];
                    const primaryFilename = recentDocsList[0] || (doc.filename ? doc.filename : null) || (hasFiles ? name : null);
                    const ext = primaryFilename ? (primaryFilename.split('.').pop() ?? '').toLowerCase() : '';
                    const secondaryTitle = recentDocsList.length > 1
                      ? recentDocsList.slice(1).map((f, i) => `${i + 2}. ${f}`).join('\n')
                      : undefined;

                    const statusBadge = getWorkspaceStatusBadge(doc, isIdLocale);
                    const relUpdated = formatRelativeTime(
                      doc.modified_at ?? doc.created_at,
                      locale,
                      formatDate(doc.modified_at ?? doc.created_at),
                    );
                    const clausesReviewed = doc.total_clauses ?? 0;

                    return (
                      <div
                        key={doc.id}
                        className={`ph-lib-card ph-recent-card ${cover.tint}`}
                        data-tour={idx === 0 ? 'ph-first-workspace' : undefined}
                      >
                        <div className="ph-card-top">
                          <span className={`ph-glyph-chip ph-glyph-chip--large ${cover.cls}`} aria-hidden="true">
                            <WorkspaceIcon name={doc.icon} size={24} className="ph-glyph-icon" />
                          </span>
                          <div className="ph-card-top-right">
                            <span className={statusBadge.cls}>{statusBadge.label}</span>
                            <button
                              type="button"
                              className="ph-card-menu-btn"
                              onClick={(e) => openCardMenu(doc, e.currentTarget)}
                              aria-label={t.homeCardMenuAria}
                              aria-haspopup="true"
                              aria-expanded={menuOpen}
                            >
                              <MoreVertical size={16} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Center Feature: Stacked Document Preview */}
                        <div className="ph-card-preview-area" aria-hidden="true">
                          {hasFiles && primaryFilename ? (
                            <div className="ph-doc-stack">
                              <div className="ph-stack-back" />
                              <div className="ph-stack-mid" />
                              <div className="ph-stack-front">
                                <div className="ph-stack-sheet-header">
                                  <FileText size={14} className={`ph-stack-file-icon ph-stack-file-icon--${ext}`} />
                                  <span className="ph-stack-filename" title={primaryFilename}>
                                    {primaryFilename}
                                  </span>
                                </div>
                                {doc.document_count > 1 && (
                                  <span className="ph-stack-count-badge" title={secondaryTitle}>
                                    {fill(t.homeMoreFiles, { count: formatNumber(doc.document_count - 1), n: formatNumber(doc.document_count - 1) })}
                                  </span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="ph-stack-empty">
                              <FileText size={15} className="ph-stack-empty-icon" />
                              <span>{t.homePreviewEmpty}</span>
                            </div>
                          )}
                        </div>

                        <div className="ph-lib-copy ph-recent-copy">
                          <h3 title={name}>{name}</h3>
                          <div className="ph-card-footer-meta">
                            <span>
                              {isIdLocale ? `Diubah ${relUpdated}` : `Updated ${relUpdated}`}
                              {' · '}
                              {clausesReviewed > 0
                                ? (isIdLocale ? `${formatNumber(clausesReviewed)} pasal diperiksa` : `${formatNumber(clausesReviewed)} clauses reviewed`)
                                : fill(t.nbDocCount, { n: formatNumber(doc.document_count) })}
                            </span>
                            <span className="ph-card-open-badge" aria-hidden="true">
                              {t.homeOpenWorkspace} <ArrowUpRight size={13} />
                            </span>
                          </div>
                        </div>
                        <Link
                          className="ph-card-link"
                          to={`/contracts/${doc.id}`}
                          aria-label={`${t.homeCardOpen}: ${name}`}
                          onClick={() => { if (!isTourDemoId(doc.id)) recordWorkspaceAccess(doc.id); }}
                        />
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Your workspaces — compact library with smaller cards to fit more in the section, plus grid/list views */}
              <section className="ph-section" aria-label={t.homeYourWorkspacesTitle} data-tour="ph-library">
                <div className="ph-section-heading">
                  <div>
                    <span className="ph-kicker">{t.homeYourWorkspacesKicker}</span>
                    <h2>{t.homeYourWorkspacesTitle}</h2>
                  </div>
                  <div
                    className="ph-view-controls"
                    data-view={view}
                    role="group"
                    aria-label={t.homeViewAria}
                  >
                    <button
                      type="button"
                      className={view === 'grid' ? 'ph-view-btn active' : 'ph-view-btn'}
                      onClick={() => { setView('grid'); setMenuFor(null); }}
                      title={t.homeViewGrid}
                      aria-label={t.homeViewGrid}
                      aria-pressed={view === 'grid'}
                    ><Grid2X2 size={15} aria-hidden="true" /></button>
                    <button
                      type="button"
                      className={view === 'list' ? 'ph-view-btn active' : 'ph-view-btn'}
                      onClick={() => { setView('list'); setMenuFor(null); }}
                      title={t.homeViewList}
                      aria-label={t.homeViewList}
                      aria-pressed={view === 'list'}
                    ><List size={16} aria-hidden="true" /></button>
                  </div>
                </div>
                {view === 'grid' ? (
                  <div className="ph-compact-grid">
                    {sortedDocs.map((doc) => {
                      const cover = coverFor(doc.id);
                      const name = doc.company_name ?? doc.filename;
                      const menuOpen = menuFor?.doc.id === doc.id;
                      const wsUnread = unreadByNotebook[doc.id];
                      const isMuted = mutedNotebooks.has(doc.id);
                      const statusBadge = getWorkspaceStatusBadge(doc, isIdLocale);
                      const relUpdated = formatRelativeTime(
                        doc.modified_at ?? doc.created_at,
                        locale,
                        formatDate(doc.modified_at ?? doc.created_at),
                      );
                      const clausesReviewed = doc.total_clauses ?? 0;
                      return (
                        <div key={doc.id} className={`ph-lib-card ph-compact-card ${cover.tint}`}>
                          <div className="ph-card-top">
                            <span className={`ph-glyph-chip ph-glyph-chip--compact ${cover.cls}`} aria-hidden="true">
                              <WorkspaceIcon name={doc.icon} size={18} className="ph-glyph-icon" />
                            </span>
                            <div className="ph-card-top-right">
                              <span className={statusBadge.cls}>{statusBadge.label}</span>
                              {isMuted ? (
                                <span className="ph-ws-badge ph-ws-badge--muted" title={t.notifMutedBadge}>
                                  <BellOff size={10} aria-hidden="true" />
                                </span>
                              ) : wsUnread && wsUnread.unread_doc_count > 0 ? (
                                <span className="ph-ws-badge" title={fill(t.notifWsUnreadCount, { n: wsUnread.unread_doc_count })}>
                                  {fill(t.notifWsUnreadCount, { n: formatNumber(wsUnread.unread_doc_count) })}
                                </span>
                              ) : null}
                              <button
                                type="button"
                                className="ph-card-menu-btn ph-card-menu-btn--compact"
                                onClick={(e) => openCardMenu(doc, e.currentTarget)}
                                aria-label={t.homeCardMenuAria}
                                aria-haspopup="true"
                                aria-expanded={menuOpen}
                              >
                                <MoreVertical size={14} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                          <div className="ph-lib-copy ph-compact-copy">
                            <h3 title={name}>{name}</h3>
                            <div className="ph-card-footer-meta">
                              <span>
                                {relUpdated}
                                {' · '}
                                {clausesReviewed > 0
                                  ? (isIdLocale ? `${formatNumber(clausesReviewed)} pasal` : `${formatNumber(clausesReviewed)} clauses`)
                                  : fill(t.nbDocCount, { n: formatNumber(doc.document_count) })}
                              </span>
                            </div>
                          </div>
                          <Link
                            className="ph-card-link"
                            to={`/contracts/${doc.id}`}
                            aria-label={`${t.homeCardOpen}: ${name}`}
                            onClick={() => recordWorkspaceAccess(doc.id)}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="ph-lib-table" role="table" aria-label={t.homeYourWorkspacesTitle}>
                    <div className="ph-lib-thead" role="row">
                      <span className="ph-lib-th ph-lib-th--name" role="columnheader">{t.homeColName}</span>
                      <span className="ph-lib-th ph-lib-th--mod" role="columnheader">
                        {t.homeColModified}
                        <button
                          type="button"
                          className="ph-sort-btn"
                          onClick={() => setModifiedSort((s) => (s === 'desc' ? 'asc' : 'desc'))}
                          aria-label={modifiedSort === 'desc' ? t.homeSortOldest : t.homeSortNewest}
                          title={modifiedSort === 'desc' ? t.homeSortOldest : t.homeSortNewest}
                        >
                          {modifiedSort === 'desc'
                            ? <ArrowDown size={14} aria-hidden="true" />
                            : <ArrowUp size={14} aria-hidden="true" />}
                        </button>
                      </span>
                      <span className="ph-lib-th ph-lib-th--docs" role="columnheader">{t.homeColDocs}</span>
                      <span className="ph-lib-th ph-lib-th--actions" role="columnheader">{t.homeColActions}</span>
                    </div>
                    {sortedDocs.map((doc) => {
                      const cover = coverFor(doc.id);
                      const wsUnread = unreadByNotebook[doc.id];
                      const isMuted = mutedNotebooks.has(doc.id);
                      return (
                        <div key={doc.id} className="ph-lib-row" role="row">
                          <Link className="ph-lib-td ph-lib-td--name" to={`/contracts/${doc.id}`} role="cell" onClick={() => recordWorkspaceAccess(doc.id)}>
                            <span className={`ph-glyph-chip ${cover.cls}`} aria-hidden="true">
                              <WorkspaceIcon name={doc.icon} size={18} className="ph-glyph-icon" />
                            </span>
                            <span className="ph-lib-name" title={doc.company_name ?? doc.filename}>
                              {doc.company_name ?? doc.filename}
                            </span>
                            {isMuted ? (
                              <span className="ph-ws-badge ph-ws-badge--muted" title={t.notifMutedBadge}>
                                <BellOff size={10} aria-hidden="true" />
                              </span>
                            ) : wsUnread && wsUnread.unread_doc_count > 0 ? (
                              <span className="ph-ws-badge">
                                {fill(t.notifWsUnreadCount, { n: formatNumber(wsUnread.unread_doc_count) })}
                              </span>
                            ) : null}
                          </Link>
                          <Link className="ph-lib-td ph-lib-td--mod" to={`/contracts/${doc.id}`} role="cell" onClick={() => recordWorkspaceAccess(doc.id)}>
                            <Calendar size={13} aria-hidden="true" /> {formatDate(doc.modified_at ?? doc.created_at)}
                          </Link>
                          <Link className="ph-lib-td ph-lib-td--docs" to={`/contracts/${doc.id}`} role="cell" onClick={() => recordWorkspaceAccess(doc.id)}>
                            <Files size={13} aria-hidden="true" /> {fill(t.nbDocCount, { n: formatNumber(doc.document_count) })}
                          </Link>
                          <div className="ph-lib-td ph-lib-td--actions" role="cell">
                            <button
                              type="button"
                              className="ph-row-action-btn"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); void toggleMute('notebook', doc.id, !isMuted); }}
                              title={isMuted ? t.notifUnmuteWs : t.notifMuteWs}
                              aria-label={isMuted ? t.notifUnmuteWs : t.notifMuteWs}
                            >
                              {isMuted ? <BellOff size={13} aria-hidden="true" /> : <Bell size={13} aria-hidden="true" />}
                            </button>
                            <button
                              type="button"
                              className="ph-row-action-btn"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setRenameTarget(doc); }}
                              title={t.homeCardRename}
                              aria-label={t.homeCardRename}
                            >
                              <Pencil size={13} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="ph-row-action-btn ph-row-action-btn--delete"
                              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setDeleteTarget(doc); }}
                              title={t.homeCardDelete}
                              aria-label={t.homeCardDelete}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )
        )}
      </main>

      {/* Portaled card menu — MUST portal to document.body: the card's hover
          `transform` would otherwise become the containing block for a fixed
          child and misplace it; body keeps the viewport coords honest.
          Flips above the button near the viewport bottom via the layout
          effect. */}
      {menuFor && createPortal(
        <div
          className="ph-card-menu"
          role="menu"
          ref={menuRef}
          onKeyDown={handleMenuKeys}
          style={{ top: menuFor.top, left: menuFor.left }}
        >
          <button
            role="menuitem"
            type="button"
            autoFocus
            onClick={() => {
              recordWorkspaceAccess(menuFor.doc.id);
              navigate(`/contracts/${menuFor.doc.id}`);
              setMenuFor(null);
            }}
          >
            <FolderOpen size={14} aria-hidden="true" /> {t.homeCardOpen}
          </button>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              const currentlyMuted = mutedNotebooks.has(menuFor.doc.id);
              void toggleMute('notebook', menuFor.doc.id, !currentlyMuted);
              setMenuFor(null);
            }}
          >
            {mutedNotebooks.has(menuFor.doc.id) ? (
              <><Bell size={14} aria-hidden="true" /> {t.notifUnmuteWs}</>
            ) : (
              <><BellOff size={14} aria-hidden="true" /> {t.notifMuteWs}</>
            )}
          </button>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setRenameTarget(menuFor.doc);
              setMenuFor(null);
            }}
          >
            <Pencil size={14} aria-hidden="true" /> {t.homeCardRename}
          </button>
          <button
            role="menuitem"
            type="button"
            className="danger"
            onClick={() => {
              setDeleteTarget(menuFor.doc);
              setMenuFor(null);
            }}
          >
            <Trash2 size={14} aria-hidden="true" /> {t.homeCardDelete}
          </button>
        </div>,
        document.body
      )}

      {/* Rename dialog — updates workspace name via PUT /api/compliance-history/notebooks/{id} */}
      {renameTarget && (
        <RenameDialog
          filename={renameTarget.company_name ?? renameTarget.filename}
          currentIcon={renameTarget.icon}
          title={t.homeRenameTitle}
          label={t.homeRenameLabel}
          placeholder={t.homeRenamePlaceholder}
          onClose={() => setRenameTarget(null)}
          onRename={async (newName, newIcon) => {
            try {
              await api.put(`/api/compliance-history/notebooks/${renameTarget.id}`, { name: newName, icon: newIcon });
            } catch (err) {
              throw new LocalizedError(apiErrorMsg(err, 'homeRenameErr'));
            }
            setDocuments((prev) =>
              prev.map((d) => (d.id === renameTarget.id ? { ...d, company_name: newName, icon: newIcon } : d))
            );
            notify('success', { key: 'homeRenameToast', params: { name: newName } }, 6000);
          }}
        />
      )}

      {/* Delete confirmation — the backend cascade removes every document
          and bundled file under the notebook's root, which the dialog copy
          states; failure inline with retry (ContractMonitor dialog grammar). */}
      {deleteTarget && (
        <ConfirmDialog
          state={{
            title: { key: 'homeDelTitle' },
            body: { key: 'homeDelBody', params: { name: deleteTarget.company_name ?? deleteTarget.filename } },
            confirmLabel: { key: 'cmDelete' },
            onConfirm: async () => {
              try {
                await api.delete(`/api/compliance-history/${deleteTarget.id}`);
              } catch (err) {
                throw new LocalizedError(apiErrorMsg(err, 'homeDelErr'));
              }
              setDocuments(prev => prev.filter(d => d.id !== deleteTarget.id));
              notify('success', { key: 'homeDelToast', params: { name: deleteTarget.company_name ?? deleteTarget.filename } }, 6000);
            },
          }}
          onClose={() => setDeleteTarget(null)}
        />
      )}

      {/* Mobile bottom dock (≤680px only, CSS-gated): the hero CTA hides on
          phones, so adding a clean workspace stays thumb-reachable. */}
      <div className="ph-dock">
        <button
          className={`ph-dock-pill ${workspaceCreated ? 'ph-dock-pill--success' : 'ph-dock-pill--primary'}`}
          type="button"
          data-tour="ph-new-workspace-mobile"
          onClick={() => { if (!workspaceCreated) setCreateModalOpen(true); }}
        >
          <PenRedrawPlusCheck active={workspaceCreated} size={17} />
          <span className="ph-dock-pill-label">
            {workspaceCreated ? t.homeCtaWorkspaceCreated : t.homeCtaNewWorkspace}
          </span>
        </button>
      </div>

      {createModalOpen && (
        <CreateWorkspaceModal
          onClose={() => setCreateModalOpen(false)}
          onCreate={handleCreateWorkspace}
        />
      )}
    </PenggunaShell>
  );
}
