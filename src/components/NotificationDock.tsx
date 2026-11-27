import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Bell, CheckCircle2, XCircle, Loader2, X, Trash2, Ban,
  Info, ShieldAlert, UserPlus, Check, ArrowLeft,
} from 'lucide-react';
import { useJobStatus, type JobEntry, type JobType } from '../context/JobStatusContext';
import { useContractUpload } from '../hooks/useContractUpload';
import { useSlidingIndicator } from '../hooks/useSlidingIndicator';
import { usePanelMorph } from '../hooks/usePanelMorph';
import type { InboxNotification } from '../hooks/useInboxNotifications';
import type { ToastKind } from './notifications/types';
import { useStrings, fill, formatAgo, type Dict } from '../i18n';
import { useDateFormatters } from '../format';

type DockTab = 'inbox' | 'jobs' | 'toasts';

/* ── helpers ── */
function typeLabel(t: Dict, type: JobType): string {
  if (type === 'opinion') return t.notifTypeOpinion;
  if (type === 'contract') return t.notifTypeContract;
  return t.notifTypeRepository;
}

function statusIcon(status: JobEntry['status']) {
  if (status === 'completed') return <CheckCircle2 size={14} className="notif-icon notif-icon--ok" aria-hidden />;
  if (status === 'failed') return <XCircle size={14} className="notif-icon notif-icon--err" aria-hidden />;
  return <Loader2 size={14} className="notif-icon notif-icon--spin" aria-hidden />;
}

function kindIcon(kind: ToastKind) {
  if (kind === 'success') return <CheckCircle2 size={15} aria-hidden />;
  if (kind === 'error') return <XCircle size={15} aria-hidden />;
  if (kind === 'warning') return <ShieldAlert size={15} aria-hidden />;
  if (kind === 'invite') return <UserPlus size={15} aria-hidden />;
  return <Info size={15} aria-hidden />;
}

function relativeTime(t: Dict, ts: number | string | undefined): string {
  if (!ts) return '';
  const ms = typeof ts === 'number' ? ts : Date.parse(ts);
  if (Number.isNaN(ms)) return '';
  return formatAgo(t, Math.max(0, (Date.now() - ms) / 1000));
}

/* ── component ── */
export default function NotificationDock() {
  const { jobs, unreadCount, markAllRead, clearJob, clearFinished, cancelJob } = useJobStatus();
  const {
    registerNotificationAnchor,
    recentToasts = [],
    clearRecentToasts,
    inboxNotifications = [],
    inboxUnreadCount = 0,
    markInboxRead,
    deleteInboxItem,
    clearInbox,
    approveAccessRequest,
    denyAccessRequest,
    notify,
  } = useContractUpload();
  const { locale } = useDateFormatters();
  const t = useStrings();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<DockTab>('inbox');
  const [selectedNotif, setSelectedNotif] = useState<InboxNotification | null>(null);
  const [grantRole, setGrantRole] = useState<'editor' | 'viewer'>('editor');
  const [actionBusy, setActionBusy] = useState<string | null>(null);

  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelPos, setPanelPos] = useState<{ top?: number; bottom?: number; left: number }>({ bottom: 0, left: 0 });

  const morph = usePanelMorph({
    open,
    onClose: () => setOpen(false),
    triggerRef: btnRef,
    panelRef,
    borderRadius: '14px',
  });

  useEffect(() => {
    registerNotificationAnchor?.(btnRef.current);
    return () => registerNotificationAnchor?.(null);
  }, [registerNotificationAnchor]);

  const reposition = () => {
    if (!btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const panelWidth = Math.min(400, window.innerWidth - 24);
    let left: number;
    if (r.left > window.innerWidth / 2) {
      left = Math.max(12, Math.min(r.right - panelWidth, window.innerWidth - panelWidth - 12));
    } else {
      left = Math.min(r.right + 8, window.innerWidth - panelWidth - 12);
    }
    setPanelPos(
      r.top < window.innerHeight / 2
        ? { top: r.bottom + 8, left }
        : { bottom: window.innerHeight - r.top + 8, left },
    );
  };

  const handleOpen = () => {
    reposition();
    setOpen(true);
    setSelectedNotif(null);
    requestAnimationFrame(() => {
      markAllRead();
      if (activeTab === 'inbox' && inboxUnreadCount > 0) {
        void markInboxRead?.();
      }
    });
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') morph.close(); };
    const onClick = (e: MouseEvent) => {
      if (
        panelRef.current && !panelRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) morph.close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open, morph]);

  useEffect(() => {
    if (!open) return;
    const onResize = () => reposition();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [open]);

  const activeJobs = jobs.filter(j => j.status === 'uploading' || j.status === 'idle');
  const finishedJobs = jobs.filter(j => j.status === 'completed' || j.status === 'failed');
  const hasFinished = finishedJobs.length > 0;
  const totalBadge = unreadCount + inboxUnreadCount;

  const { indicator: tabIndicator, registerRef: registerTabRef } = useSlidingIndicator<DockTab>(
    activeTab,
    [open, t, inboxUnreadCount, activeJobs.length, recentToasts.length],
  );
  const tabIndex = activeTab === 'inbox' ? 0 : activeTab === 'jobs' ? 1 : 2;

  const handleApprove = async (item: InboxNotification, roleOverride?: 'editor' | 'viewer') => {
    if (!item.request_id || actionBusy) return;
    setActionBusy(item.request_id);
    try {
      await approveAccessRequest?.(item.request_id, item.target_type === 'workspace' ? (roleOverride ?? item.requested_role ?? 'editor') : undefined);
      setSelectedNotif(prev => (prev?.id === item.id ? { ...prev, request_status: 'approved', is_read: true } : prev));
      notify('success', t.notifApprovedBadge);
    } catch {
      notify('error', t.errSystem);
    } finally {
      setActionBusy(null);
    }
  };

  const handleDeny = async (item: InboxNotification) => {
    if (!item.request_id || actionBusy) return;
    setActionBusy(item.request_id);
    try {
      await denyAccessRequest?.(item.request_id);
      setSelectedNotif(prev => (prev?.id === item.id ? { ...prev, request_status: 'denied', is_read: true } : prev));
      notify('info', t.notifDeniedBadge);
    } catch {
      notify('error', t.errSystem);
    } finally {
      setActionBusy(null);
    }
  };

  const handleNotifClick = (item: InboxNotification) => {
    if (!item.is_read) void markInboxRead?.(item.id);
    if (item.event_type === 'access_request') {
      setGrantRole(item.requested_role === 'viewer' ? 'viewer' : 'editor');
      setSelectedNotif(item);
      return;
    }
    if (item.target_type === 'workspace' && item.target_id) {
      morph.close();
      navigate(`/contracts/${item.target_id}`);
    } else if (item.target_type === 'document') {
      morph.close();
      navigate('/repository');
    }
  };

  const panel = open ? (
    <div
      ref={panelRef}
      className="notif-panel"
      style={{ top: panelPos.top, bottom: panelPos.bottom, left: panelPos.left }}
      role="dialog"
      aria-label={t.notifications}
    >
      {/* Header */}
      <div className="notif-panel-head">
        <span className="notif-panel-title">{t.notifications}</span>
        <div className="notif-panel-actions">
          {activeTab === 'jobs' && hasFinished && (
            <button
              type="button"
              className="notif-clear-btn"
              onClick={() => clearFinished()}
              title={t.notifClearFinished}
              aria-label={t.notifClearFinishedAria}
            >
              <Trash2 size={13} />
            </button>
          )}
          {activeTab === 'inbox' && inboxNotifications.length > 0 && !selectedNotif && (
            <button
              type="button"
              className="notif-clear-btn"
              onClick={() => void clearInbox?.()}
              title={t.notifDeckClearAll}
              aria-label={t.notifDeckClearAll}
            >
              <Trash2 size={13} />
            </button>
          )}
          {activeTab === 'toasts' && recentToasts.length > 0 && (
            <button
              type="button"
              className="notif-clear-btn"
              onClick={() => clearRecentToasts?.()}
              title={t.notifDeckClearAll}
              aria-label={t.notifDeckClearAll}
            >
              <Trash2 size={13} />
            </button>
          )}
          <button
            type="button"
            className="notif-close-btn"
            onClick={() => morph.close()}
            aria-label={t.notifClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* 3-Tab Switcher with sliding pill */}
      <div className="notif-tabs" role="tablist">
        <span
          className="notif-tab-slider"
          style={{
            transform: `translateX(${tabIndicator.left}px)`,
            width: tabIndicator.width,
            opacity: tabIndicator.ready ? 1 : 0,
          }}
          aria-hidden="true"
        />
        <button
          ref={registerTabRef('inbox')}
          type="button"
          role="tab"
          aria-selected={activeTab === 'inbox'}
          className={`notif-tab${activeTab === 'inbox' ? ' notif-tab--active' : ''}`}
          onClick={() => {
            setActiveTab('inbox');
            setSelectedNotif(null);
            if (inboxUnreadCount > 0) void markInboxRead?.();
          }}
        >
          <span>{t.notifTabInbox}</span>
          {inboxUnreadCount > 0 && <span className="notif-tab-badge">{inboxUnreadCount}</span>}
        </button>
        <button
          ref={registerTabRef('jobs')}
          type="button"
          role="tab"
          aria-selected={activeTab === 'jobs'}
          className={`notif-tab${activeTab === 'jobs' ? ' notif-tab--active' : ''}`}
          onClick={() => {
            setActiveTab('jobs');
            setSelectedNotif(null);
          }}
        >
          <span>{t.notifTabJobs}</span>
          {activeJobs.length > 0 && <span className="notif-tab-badge">{activeJobs.length}</span>}
        </button>
        <button
          ref={registerTabRef('toasts')}
          type="button"
          role="tab"
          aria-selected={activeTab === 'toasts'}
          className={`notif-tab${activeTab === 'toasts' ? ' notif-tab--active' : ''}`}
          onClick={() => {
            setActiveTab('toasts');
            setSelectedNotif(null);
          }}
        >
          <span>{t.notifTabToasts}</span>
          {recentToasts.length > 0 && <span className="notif-tab-badge notif-tab-badge--muted">{recentToasts.length}</span>}
        </button>
      </div>

      {/* Sliding 3-pane content track */}
      <div className="notif-tab-viewport">
        <div
          className="notif-tab-track"
          style={{ transform: `translateX(-${tabIndex * (100 / 3)}%)` }}
        >
          {/* Tab 1: Inbox (Server Events) */}
          <div className="notif-tab-pane" aria-hidden={activeTab !== 'inbox'}>
            {selectedNotif ? (
              <div className="notif-detail-view">
                <button
                  type="button"
                  className="notif-detail-back"
                  onClick={() => setSelectedNotif(null)}
                >
                  <ArrowLeft size={13} aria-hidden />
                  <span>{t.notifTabInbox}</span>
                </button>
                <div className="notif-detail-head">
                  <span className={`notif-kind-dot notif-kind-dot--${selectedNotif.kind}`}>
                    {kindIcon(selectedNotif.kind)}
                  </span>
                  <div>
                    <div className="notif-detail-title">{selectedNotif.title}</div>
                    <div className="notif-detail-meta">
                      {selectedNotif.actor_name ? `${selectedNotif.actor_name} · ` : ''}
                      {relativeTime(t, selectedNotif.created_at)}
                    </div>
                  </div>
                </div>
                <div className="notif-detail-box">
                  <div className="notif-detail-label">{t.notifRequestReason}</div>
                  <p className="notif-detail-reason">{selectedNotif.request_reason || selectedNotif.description}</p>
                </div>
                {selectedNotif.request_status === 'pending' && selectedNotif.request_id ? (
                  <div className="notif-detail-actions">
                    {selectedNotif.target_type === 'workspace' && (
                      <label className="notif-role-select-wrap">
                        <span>{t.notifGrantRole}</span>
                        <select
                          className="notif-role-select"
                          value={grantRole}
                          onChange={(e) => setGrantRole(e.target.value as 'editor' | 'viewer')}
                        >
                          <option value="editor">{t.notifRoleEditor}</option>
                          <option value="viewer">{t.notifRoleViewer}</option>
                        </select>
                      </label>
                    )}
                    <div className="notif-inline-btns">
                      <button
                        type="button"
                        className="notif-action-btn notif-action-btn--approve"
                        disabled={actionBusy === selectedNotif.request_id}
                        onClick={() => void handleApprove(selectedNotif, grantRole)}
                      >
                        <Check size={13} aria-hidden />
                        <span>{t.notifApprove}</span>
                      </button>
                      <button
                        type="button"
                        className="notif-action-btn notif-action-btn--deny"
                        disabled={actionBusy === selectedNotif.request_id}
                        onClick={() => void handleDeny(selectedNotif)}
                      >
                        <X size={13} aria-hidden />
                        <span>{t.notifDeny}</span>
                      </button>
                    </div>
                  </div>
                ) : selectedNotif.request_status ? (
                  <span className={`notif-status-chip notif-status-chip--${selectedNotif.request_status}`}>
                    {selectedNotif.request_status === 'approved' ? t.notifApprovedBadge : t.notifDeniedBadge}
                  </span>
                ) : null}
              </div>
            ) : inboxNotifications.length === 0 ? (
              <div className="notif-empty">{t.notifInboxEmpty}</div>
            ) : (
              <div className="notif-section notif-inbox-list">
                {inboxNotifications.map(item => (
                  <div
                    key={item.id}
                    className={`notif-inbox-item notif-inbox-item--${item.kind}${item.is_read ? '' : ' notif-inbox-item--unread'}`}
                    onClick={() => handleNotifClick(item)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleNotifClick(item);
                      }
                    }}
                  >
                    <span className={`notif-kind-dot notif-kind-dot--${item.kind}`}>
                      {kindIcon(item.kind)}
                    </span>
                    <div className="notif-inbox-body">
                      <div className="notif-inbox-title">{item.title}</div>
                      {item.description && <div className="notif-inbox-desc">{item.description}</div>}
                      <div className="notif-inbox-meta">{relativeTime(t, item.created_at)}</div>

                      {item.event_type === 'access_request' && item.request_status === 'pending' && item.request_id && (
                        <div className="notif-inline-btns" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="notif-action-btn notif-action-btn--approve"
                            disabled={actionBusy === item.request_id}
                            onClick={() => void handleApprove(item)}
                          >
                            <Check size={12} aria-hidden />
                            <span>{t.notifApprove}</span>
                          </button>
                          <button
                            type="button"
                            className="notif-action-btn notif-action-btn--deny"
                            disabled={actionBusy === item.request_id}
                            onClick={() => void handleDeny(item)}
                          >
                            <X size={12} aria-hidden />
                            <span>{t.notifDeny}</span>
                          </button>
                        </div>
                      )}

                      {item.event_type === 'access_request' && item.request_status && item.request_status !== 'pending' && (
                        <span className={`notif-status-chip notif-status-chip--${item.request_status}`}>
                          {item.request_status === 'approved' ? t.notifApprovedBadge : t.notifDeniedBadge}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="notif-dismiss"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteInboxItem?.(item.id);
                      }}
                      aria-label={t.notifRemove}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tab 2: Jobs (Background Activity) */}
          <div className="notif-tab-pane" aria-hidden={activeTab !== 'jobs'}>
            {jobs.length === 0 && <div className="notif-empty">{t.notifEmpty}</div>}
            {activeJobs.length > 0 && (
              <div className="notif-section">
                <div className="notif-section-label">
                  <span>{t.notifRunning}</span>
                  <span className="notif-count-pill">{activeJobs.length}</span>
                </div>
                {activeJobs.map(job => {
                  const pct = Math.max(4, Math.min(100, job.progress ?? 12));
                  return (
                    <div key={job.id} className="notif-job-card">
                      <div className="notif-job-header">
                        <div className="notif-job-title-wrap">
                          <Loader2 size={14} className="notif-icon--spin" aria-hidden />
                          <span className="notif-job-title" title={job.label}>{job.label}</span>
                        </div>
                        <button
                          type="button"
                          className="notif-cancel-btn"
                          onClick={() => cancelJob(job.id)}
                          title={locale.startsWith('id') ? 'Batalkan proses' : 'Cancel process'}
                          aria-label={locale.startsWith('id') ? `Batalkan ${job.label}` : `Cancel ${job.label}`}
                        >
                          <Ban size={11} aria-hidden />
                          <span>{locale.startsWith('id') ? 'Batal' : 'Cancel'}</span>
                        </button>
                      </div>
                      <div className="notif-progress-track">
                        <div className="notif-progress-bar" style={{ transform: `scaleX(${pct / 100})` }} />
                      </div>
                      <div className="notif-job-footer">
                        <span className="notif-job-stage">{job.stage || (locale.startsWith('id') ? 'Sedang memproses...' : 'Processing...')}</span>
                        <span className="notif-job-pct">{pct}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {hasFinished && (
              <div className="notif-section">
                <div className="notif-section-label">{t.notifFinished}</div>
                {finishedJobs.map(job => (
                  <div
                    key={job.id}
                    className={`notif-row${job.status === 'failed' ? ' notif-row--err' : ' notif-row--ok'}`}
                  >
                    {statusIcon(job.status)}
                    <div className="notif-text">
                      <span className="notif-label">{job.label}</span>
                      <span className="notif-meta">
                        {typeLabel(t, job.type)}
                        {job.finishedAt ? ` · ${relativeTime(t, job.finishedAt)}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="notif-dismiss"
                      onClick={() => clearJob(job.id)}
                      aria-label={t.notifRemove}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tab 3: Recent Toasts */}
          <div className="notif-tab-pane" aria-hidden={activeTab !== 'toasts'}>
            {recentToasts.length === 0 ? (
              <div className="notif-empty">{t.notifToastsEmpty}</div>
            ) : (
              <div className="notif-section notif-inbox-list">
                {recentToasts.map(toast => (
                  <div key={toast.id} className={`notif-inbox-item notif-inbox-item--${toast.kind}`}>
                    <span className={`notif-kind-dot notif-kind-dot--${toast.kind}`}>
                      {kindIcon(toast.kind)}
                    </span>
                    <div className="notif-inbox-body">
                      <div className="notif-inbox-title">{toast.title}</div>
                      {toast.description && <div className="notif-inbox-desc">{toast.description}</div>}
                      <div className="notif-inbox-meta">{relativeTime(t, toast.createdAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`group sb-row notif-trigger notif-trigger-press${open ? ' sb-active' : ''}`}
        onClick={open ? () => morph.close() : handleOpen}
        aria-label={t.notifications}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tip={t.notifications}
        data-tour="nav-notifications"
      >
        <Bell size={20} className="sb-icon icon-bell-ring" aria-hidden />
        <span className="sb-label">{t.notifications}</span>
        {totalBadge > 0 && (
          <span className="sb-badge notif-badge" aria-label={fill(t.notifNewCount, { n: totalBadge })}>
            {totalBadge > 9 ? '9+' : totalBadge}
          </span>
        )}
      </button>

      {createPortal(panel, document.body)}
    </>
  );
}
