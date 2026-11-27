import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity, ArrowLeft, Award, Bell, BellOff, Camera, Check, CheckCircle2, Copy, Eye, EyeOff,
  FileText, FolderOpen, Key, Laptop, Lock, LogOut, Monitor, Moon, RotateCcw, Shield,
  ShieldAlert, ShieldCheck, SlidersHorizontal, Sun, User, UserCheck,
} from 'lucide-react';
import PenggunaShell from './PenggunaShell';
import { ConfirmDialog, type ConfirmState } from './ConfirmDialog';
import { AUTHOR_PALETTE } from './editor/authorColors';
import { useAuth } from '../hooks/useAuth';
import { useSlidingIndicator } from '../hooks/useSlidingIndicator';
import api from '../services/api';
import { apiErrorMsg } from '../apiErrors';
import { useDateFormatters } from '../format';
import { useStrings, msg, type Msg } from '../i18n';
import { getSettings, setSetting, type Locale, type ThemePref } from '../settings';
import { applyThemeWithTransition } from '../utils/themeTransition';
import useAppearance from '../useAppearance';
import { usePageTour } from '../tour/usePageTour';
import './Account.css';

interface UserPreferences {
  ai_review_lang?: 'id' | 'en' | 'auto';
  preview_drawer_default?: 'closed' | 'open_first';
  doc_sort_default?: 'latest' | 'most_risks' | 'name';
  notif_analysis_done?: boolean;
  notif_high_risk?: boolean;
  notif_shared?: boolean;
  notif_ref_updated?: boolean;
  notif_channel?: 'in_app' | 'email';
}

interface AccountUser {
  id: string;
  username: string;
  display_name: string | null;
  email: string;
  role: string;
  email_verified: boolean;
  avatar_color_index: number;
  preferred_governing_lang: string;
  reviewer_initials?: string;
  job_title?: string;
  department?: string;
  avatar_data_url?: string;
  sso_provider?: string;
  last_login_at?: string | null;
  created_at: string | null;
  preferences?: UserPreferences;
}

interface AccountStats {
  workspaces_count: number;
  contracts_analyzed_count: number;
  collaborations_count: number;
}

interface AccountGrant {
  id: string;
  doc_id: string;
  title: string;
  nomor?: string | null;
  jenis?: string | null;
  expires_at?: string | null;
}

interface MutedItem {
  target_type: 'notebook' | 'document';
  target_id: string;
  title: string;
  muted_at: string | null;
}

interface ActivityItem {
  id: string;
  action_type: string;
  resource_id: string;
  details: string;
  created_at: string | null;
}

interface CurrentSessionInfo {
  ip: string;
  user_agent: string;
  sso_provider: string;
  last_login_at: string | null;
}

type AccountTab = 'general' | 'preferences' | 'security';

const VALID_TABS: AccountTab[] = ['general', 'preferences', 'security'];
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

function deriveInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 3)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 3) || '?';
}

function parseUserAgentLabel(ua: string): string {
  if (!ua) return 'Current Browser';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/Chrome\//i.test(ua)) browser = 'Google Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Mozilla Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';
  let os = '';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad/i.test(ua)) os = 'iOS';
  return os ? `${browser} on ${os}` : browser;
}

function formatActivityLabel(action: string, t: ReturnType<typeof useStrings>): string {
  switch (action) {
    case 'LOGIN':
    case 'SSO_LOGIN':
      return t.acctActLogin;
    case 'PROFILE_UPDATE':
      return t.acctActProfileUpdate;
    case 'PASSWORD_CHANGE':
      return t.acctActPasswordChange;
    case 'LOGOUT_ALL_DEVICES':
      return t.acctActLogoutAll;
    default:
      return action.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  }
}

export default function Account() {
  const { user, token, login, logout } = useAuth();
  const t = useStrings();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const appearance = useAppearance();
  const { formatDate, formatNumber } = useDateFormatters();

  const isPengguna = (user?.role || '').toLowerCase() === 'pengguna';
  const roleLabel = user?.role?.toLowerCase() === 'dewa' ? 'Developer' : (user?.role || t.fallbackRole);

  const paramTab = searchParams.get('tab') as AccountTab | null;
  const activeTab: AccountTab = paramTab && VALID_TABS.includes(paramTab) ? paramTab : 'general';
  const setActiveTab = (next: AccountTab) => {
    setSearchParams({ tab: next }, { replace: true });
  };

  const { indicator: tabIndicator, registerRef: registerTabRef } = useSlidingIndicator<AccountTab>(activeTab, [t]);

  const [summary, setSummary] = useState<AccountUser | null>(null);
  const [stats, setStats] = useState<AccountStats>({
    workspaces_count: 0,
    contracts_analyzed_count: 0,
    collaborations_count: 0,
  });
  const [grants, setGrants] = useState<AccountGrant[]>([]);
  const [mutedItems, setMutedItems] = useState<MutedItem[]>([]);

  // General Info explicit-save form state
  const [displayName, setDisplayName] = useState('');
  const [reviewerInitials, setReviewerInitials] = useState('');
  const [initialsOverridden, setInitialsOverridden] = useState(false);
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [colorIndex, setColorIndex] = useState(0);
  const [avatarDataUrl, setAvatarDataUrl] = useState('');

  // Optimistic instant-save preferences
  const [aiReviewLang, setAiReviewLang] = useState<'id' | 'en' | 'auto'>('id');
  const [previewDrawerDefault, setPreviewDrawerDefault] = useState<'closed' | 'open_first'>('closed');
  const [docSortDefault, setDocSortDefault] = useState<'latest' | 'most_risks' | 'name'>('latest');
  const [notifAnalysisDone, setNotifAnalysisDone] = useState(true);
  const [notifHighRisk, setNotifHighRisk] = useState(true);
  const [notifShared, setNotifShared] = useState(true);
  const [notifRefUpdated, setNotifRefUpdated] = useState(true);
  const [notifChannel, setNotifChannel] = useState<'in_app' | 'email'>('in_app');
  const [savingPrefKey, setSavingPrefKey] = useState<string | null>(null);

  // Feedback / toasts
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileErr, setProfileErr] = useState<Msg | null>(null);
  const [instantToast, setInstantToast] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Security tab lazy queries
  const [securityLoaded, setSecurityLoaded] = useState(false);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [localLoginEnabled, setLocalLoginEnabled] = useState(true);
  const [ssoProviderName, setSsoProviderName] = useState('Microsoft SSO');
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [hasMoreActivity, setHasMoreActivity] = useState(false);
  const [currentSession, setCurrentSession] = useState<CurrentSessionInfo | null>(null);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurPw, setShowCurPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfPw, setShowConfPw] = useState(false);
  const [pwError, setPwError] = useState<Msg | null>(null);
  const [pwSuccess, setPwSuccess] = useState(false);
  const [pwLoading, setPwLoading] = useState(false);
  usePageTour('account', true);

  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [revokingSessions, setRevokingSessions] = useState(false);

  const showToast = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setInstantToast({ text, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setInstantToast(null), 2600);
  }, []);

  const syncAuthUser = useCallback(
    (updated: AccountUser) => {
      if (token && user) {
        login(token, {
          ...user,
          email: updated.email,
          display_name: updated.display_name,
          avatar_data_url: updated.avatar_data_url || '',
          reviewer_initials: updated.reviewer_initials || '',
        });
      }
    },
    [token, user, login],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/api/auth/account-summary');
        if (cancelled) return;
        const u: AccountUser = res.data.user;
        setSummary(u);
        setDisplayName(u.display_name || '');
        const storedInit = (u.reviewer_initials || '').trim();
        const derived = deriveInitials(u.display_name || u.username);
        setReviewerInitials(storedInit || derived);
        setInitialsOverridden(Boolean(storedInit && storedInit !== derived));
        setJobTitle(u.job_title || '');
        setDepartment(u.department || '');
        setColorIndex(u.avatar_color_index ?? 0);
        setAvatarDataUrl(u.avatar_data_url || '');

        const p = u.preferences ?? {};
        const gov = p.ai_review_lang ?? (u.preferred_governing_lang === 'en' ? 'en' : u.preferred_governing_lang === 'auto' ? 'auto' : 'id');
        setAiReviewLang(gov);
        setPreviewDrawerDefault(p.preview_drawer_default === 'open_first' ? 'open_first' : 'closed');
        setDocSortDefault(p.doc_sort_default === 'most_risks' || p.doc_sort_default === 'name' ? p.doc_sort_default : 'latest');
        setNotifAnalysisDone(p.notif_analysis_done ?? true);
        setNotifHighRisk(p.notif_high_risk ?? true);
        setNotifShared(p.notif_shared ?? true);
        setNotifRefUpdated(p.notif_ref_updated ?? true);
        setNotifChannel(p.notif_channel === 'email' ? 'email' : 'in_app');

        if (res.data.stats) setStats(res.data.stats);
        setGrants(res.data.access_grants || []);
        setMutedItems(res.data.muted_items || []);
      } catch {
        if (!cancelled && user) {
          setDisplayName(user.display_name || '');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  // Lazy load Security tab data only when Security tab is opened
  useEffect(() => {
    if (activeTab !== 'security' || securityLoaded) return;
    let cancelled = false;
    setSecurityLoading(true);
    (async () => {
      try {
        const [actRes, cfgRes] = await Promise.all([
          api.get('/api/auth/account-activity', { params: { limit: 5, offset: 0 } }),
          api.get('/api/auth/config').catch(() => ({ data: {} })),
        ]);
        if (cancelled) return;
        setActivities(actRes.data.activities || []);
        setHasMoreActivity(Boolean(actRes.data.has_more));
        setCurrentSession(actRes.data.current_session || null);
        if (typeof cfgRes.data?.local_login_enabled === 'boolean') {
          setLocalLoginEnabled(cfgRes.data.local_login_enabled);
        }
        if (cfgRes.data?.sso_provider_name) {
          setSsoProviderName(cfgRes.data.sso_provider_name);
        }
        setSecurityLoaded(true);
      } catch {
        if (!cancelled) setSecurityLoaded(true);
      } finally {
        if (!cancelled) setSecurityLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [activeTab, securityLoaded]);

  const effectiveUserId = summary?.id || user?.id || '';
  const effectiveUsername = summary?.username || user?.username || t.acctUserFallback;
  const shownName = (summary?.display_name || effectiveUsername).trim();
  const displayInitials = (summary?.reviewer_initials || deriveInitials(shownName)).slice(0, 3);
  const activeColor = AUTHOR_PALETTE[colorIndex] ?? AUTHOR_PALETTE[0];

  const isProfileDirty = useMemo(() => {
    if (!summary) return false;
    const baseInitials = (summary.reviewer_initials || deriveInitials(summary.display_name || summary.username)).trim();
    return (
      displayName.trim() !== (summary.display_name || '').trim() ||
      reviewerInitials.trim().toUpperCase() !== baseInitials ||
      jobTitle.trim() !== (summary.job_title || '').trim() ||
      department.trim() !== (summary.department || '').trim()
    );
  }, [summary, displayName, reviewerInitials, jobTitle, department]);

  const handleDisplayNameChange = (val: string) => {
    setDisplayName(val);
    if (!initialsOverridden) {
      setReviewerInitials(deriveInitials(val || effectiveUsername));
    }
  };

  const handleDiscardChanges = () => {
    if (!summary) return;
    setDisplayName(summary.display_name || '');
    const storedInit = (summary.reviewer_initials || '').trim();
    const derived = deriveInitials(summary.display_name || summary.username);
    setReviewerInitials(storedInit || derived);
    setInitialsOverridden(Boolean(storedInit && storedInit !== derived));
    setJobTitle(summary.job_title || '');
    setDepartment(summary.department || '');
    setProfileErr(null);
  };

  const handleCopyId = async () => {
    if (!effectiveUserId) return;
    try {
      await navigator.clipboard.writeText(effectiveUserId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      /* clipboard blocked */
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileErr(null);
    setProfileSaving(true);
    try {
      const res = await api.patch('/api/auth/profile', {
        display_name: displayName,
        reviewer_initials: reviewerInitials,
        job_title: jobTitle,
        department,
      });
      const updated: AccountUser = res.data.user;
      setSummary(updated);
      syncAuthUser(updated);
      showToast('Profile saved');
    } catch (err) {
      setProfileErr(apiErrorMsg(err, 'acctProfileErr'));
    } finally {
      setProfileSaving(false);
    }
  };

  const handleAvatarFile = (file: File) => {
    if (!ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setProfileErr({ key: 'acctProfileErr' });
      showToast('Please upload a PNG, JPG, or WebP image.', 'error');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      showToast('Image must be under 2 MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const prev = avatarDataUrl;
      setAvatarDataUrl(dataUrl);
      try {
        const res = await api.patch('/api/auth/profile', { avatar_data_url: dataUrl });
        const updated: AccountUser = res.data.user;
        setSummary(updated);
        syncAuthUser(updated);
        showToast('Profile photo updated');
      } catch {
        setAvatarDataUrl(prev);
        showToast('Could not upload profile photo', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAvatarReset = async () => {
    const prev = avatarDataUrl;
    setAvatarDataUrl('');
    try {
      const res = await api.patch('/api/auth/profile', { avatar_data_url: '' });
      const updated: AccountUser = res.data.user;
      setSummary(updated);
      syncAuthUser(updated);
      showToast('Profile photo reset');
    } catch {
      setAvatarDataUrl(prev);
    }
  };

  const handleColorSelect = async (idx: number) => {
    const prev = colorIndex;
    setColorIndex(idx);
    try {
      const res = await api.patch('/api/auth/profile', { avatar_color_index: idx });
      setSummary(res.data.user);
      showToast('Highlight color updated');
    } catch {
      setColorIndex(prev);
      showToast('Failed to update highlight color', 'error');
    }
  };

  const patchPreferenceInstant = async (key: string, patch: Partial<UserPreferences>, rollback: () => void, label = 'Saved') => {
    setSavingPrefKey(key);
    try {
      const payload: Record<string, unknown> = { preferences: patch };
      if (patch.ai_review_lang) {
        payload.preferred_governing_lang = patch.ai_review_lang;
      }
      const res = await api.patch('/api/auth/profile', payload);
      setSummary(res.data.user);
      showToast(label);
    } catch {
      rollback();
      showToast('Failed to save preference', 'error');
    } finally {
      setSavingPrefKey(null);
    }
  };

  const handleUnmute = async (item: MutedItem) => {
    setMutedItems((prev) =>
      prev.filter((m) => !(m.target_type === item.target_type && m.target_id === item.target_id)),
    );
    try {
      await api.put('/api/notifications/mute', {
        target_type: item.target_type,
        target_id: item.target_id,
        muted: false,
      });
      showToast('Notifications unmuted');
    } catch {
      setMutedItems((prev) => [item, ...prev]);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(false);

    if (newPassword !== confirmPassword) {
      setPwError({ key: 'acctErrMismatch' });
      return;
    }
    if (newPassword.length < 10) {
      setPwError({ key: 'acctErrLength' });
      return;
    }
    if (!/[A-Z]/.test(newPassword)) {
      setPwError({ key: 'acctErrUpper' });
      return;
    }
    if (!/\d/.test(newPassword)) {
      setPwError({ key: 'acctErrNumber' });
      return;
    }
    if (!/[^A-Za-z0-9\s]/.test(newPassword)) {
      setPwError({ key: 'acctErrSymbol' });
      return;
    }

    setPwLoading(true);
    try {
      const res = await api.post('/api/auth/change-password', {
        old_password: currentPassword,
        new_password: newPassword,
      });
      if (res.data?.access_token && res.data?.user) {
        login(res.data.access_token, res.data.user);
      }
      setPwSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated');
    } catch (err) {
      setPwError(apiErrorMsg(err, 'acctErrChange'));
    } finally {
      setPwLoading(false);
    }
  };

  const handleLogoutAllDevices = () => {
    setConfirmState({
      title: { key: 'acctLogoutAllConfirmTitle' },
      body: { key: 'acctLogoutAllConfirmBody' },
      confirmLabel: { key: 'acctLogoutAll' },
      confirmTone: 'danger',
      onConfirm: async () => {
        setRevokingSessions(true);
        try {
          await api.post('/api/auth/logout-all-devices');
          logout();
          navigate('/login', { replace: true });
        } finally {
          setRevokingSessions(false);
        }
      },
    });
  };

  const handleLoadMoreActivity = async () => {
    try {
      const res = await api.get('/api/auth/account-activity', {
        params: { limit: 10, offset: activities.length },
      });
      setActivities((prev) => [...prev, ...(res.data.activities || [])]);
      setHasMoreActivity(Boolean(res.data.has_more));
    } catch {
      /* ignore */
    }
  };

  const pwChecks = {
    length: newPassword.length >= 10,
    upper: /[A-Z]/.test(newPassword),
    number: /\d/.test(newPassword),
    symbol: /[^A-Za-z0-9\s]/.test(newPassword),
  };
  const pwScore = Object.values(pwChecks).filter(Boolean).length;

  const isSsoManaged = Boolean(summary?.sso_provider) || !localLoginEnabled;
  const memberSinceText = summary?.created_at ? formatDate(summary.created_at) : t.acctToday;

  const capabilities = [
    { label: 'Analyze contracts & clauses', allowed: true },
    { label: 'Manage workspace reference base', allowed: true },
    { label: 'Export compliance review reports', allowed: true },
    { label: 'Manage organization members & roles', allowed: !isPengguna },
  ];

  const content = (
    <div className="acct-page">
      {!isPengguna && (
        <div className="acct-back-row">
          <button type="button" className="group acct-back-btn" onClick={() => navigate(-1)}>
            <ArrowLeft size={15} className="icon-arrow-left" aria-hidden="true" />
            {t.acctBackToWorkspaces}
          </button>
        </div>
      )}

      <div className="acct-header">
        <div>
          <h1>{t.acctTitle}</h1>
          <p>{t.acctIntro}</p>
        </div>
        {instantToast && (
          <div
            className={`acct-toast${instantToast.tone === 'error' ? ' acct-toast--error' : ''}`}
            role="status"
            aria-live="polite"
          >
            {instantToast.tone === 'error' ? (
              <ShieldAlert size={14} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={14} aria-hidden="true" />
            )}
            <span>{instantToast.text}</span>
          </div>
        )}
      </div>

      <div className="acct-grid">
        {/* Left Profile & Identity Card */}
        <aside className="acct-card acct-profile-card" data-tour="acct-profile-card">
          <div className="group acct-avatar-wrap">
            <div
              className="acct-avatar"
              style={{
                background: activeColor.badgeBg,
                color: activeColor.text,
                borderColor: activeColor.border,
              }}
            >
              {avatarDataUrl ? (
                <img src={avatarDataUrl} alt={shownName} className="acct-avatar-img" />
              ) : (
                displayInitials
              )}
            </div>
            <button
              type="button"
              className="acct-avatar-cam"
              onClick={() => avatarInputRef.current?.click()}
              title="Upload profile photo (PNG, JPG, WebP < 2 MB)"
              aria-label="Upload profile photo"
            >
              <Camera size={14} aria-hidden="true" />
            </button>
            {avatarDataUrl && (
              <button
                type="button"
                className="acct-avatar-reset"
                onClick={handleAvatarReset}
                title="Reset to initials"
                aria-label="Reset profile photo"
              >
                <RotateCcw size={12} aria-hidden="true" />
              </button>
            )}
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleAvatarFile(file);
                e.target.value = '';
              }}
            />
          </div>

          <h2 className="acct-display-name">{shownName}</h2>
          <p className="acct-username-sub">@{effectiveUsername}</p>

          <div className="acct-id-pill" title={effectiveUserId}>
            <span className="acct-id-text">{effectiveUserId || t.acctIdUnknown}</span>
            {effectiveUserId && (
              <button
                type="button"
                className={`group acct-copy-btn${copiedId ? ' is-copied' : ''}`}
                onClick={handleCopyId}
                aria-label={t.acctCopyId}
              >
                {copiedId ? (
                  <Check size={12} className="animate-preview-fade" />
                ) : (
                  <Copy size={12} className="icon-arrow-up" />
                )}
                <span>{copiedId ? 'Copied' : t.acctCopyId}</span>
              </button>
            )}
          </div>

          <span className="acct-role-badge">
            <Award size={12} aria-hidden="true" />
            {roleLabel}
          </span>

          <div className="acct-color-picker">
            <span className="acct-color-label">{t.acctCollabColor}</span>
            <div className="acct-swatches" role="radiogroup" aria-label={t.acctCollabColor}>
              {AUTHOR_PALETTE.map((swatch) => (
                <button
                  key={swatch.index}
                  type="button"
                  role="radio"
                  aria-checked={colorIndex === swatch.index}
                  aria-label={swatch.name}
                  title={swatch.name}
                  className={`acct-swatch${colorIndex === swatch.index ? ' active' : ''}`}
                  style={{ background: swatch.dot }}
                  onClick={() => handleColorSelect(swatch.index)}
                />
              ))}
            </div>
            <div
              className="acct-highlight-preview"
              style={{
                background: activeColor.badgeBg,
                borderColor: activeColor.border,
                color: activeColor.text,
              }}
            >
              <span className="acct-highlight-chip" style={{ background: activeColor.dot }}>
                {displayInitials.slice(0, 1)}
              </span>
              <span>Pasal 4.2 · Pembayaran</span>
            </div>
          </div>

          <div className="acct-stats-strip">
            <div className="acct-stat-box">
              <span className="acct-stat-num">{formatNumber(stats.workspaces_count)}</span>
              <span className="acct-stat-lbl">{t.acctStatsWorkspaces}</span>
            </div>
            <div className="acct-stat-box">
              <span className="acct-stat-num">{formatNumber(stats.contracts_analyzed_count)}</span>
              <span className="acct-stat-lbl">{t.acctStatsAnalyzed}</span>
            </div>
            <div className="acct-stat-box">
              <span className="acct-stat-num">{formatNumber(stats.collaborations_count)}</span>
              <span className="acct-stat-lbl">{t.acctStatsShared}</span>
            </div>
          </div>

          <button type="button" onClick={logout} className="acct-signout-btn">
            <LogOut size={15} aria-hidden="true" />
            {t.acctSignOut}
          </button>
        </aside>

        {/* Right Tabs + Panels */}
        <div className="acct-main-col">
          <div className="acct-tabs" role="tablist">
            {tabIndicator.ready && (
              <span
                aria-hidden="true"
                className="acct-tab-indicator"
                style={{
                  transform: `translateX(${tabIndicator.left}px)`,
                  width: `${tabIndicator.width}px`,
                }}
              />
            )}
            <button
              ref={registerTabRef('general')}
              type="button"
              role="tab"
              aria-selected={activeTab === 'general'}
              className={`acct-tab${activeTab === 'general' ? ' active' : ''}`}
              onClick={() => setActiveTab('general')}
            >
              <User size={15} aria-hidden="true" />
              {t.acctTabGeneral}
            </button>
            <button
              ref={registerTabRef('preferences')}
              type="button"
              role="tab"
              aria-selected={activeTab === 'preferences'}
              className={`acct-tab${activeTab === 'preferences' ? ' active' : ''}`}
              data-tour="acct-tab-preferences"
              onClick={() => setActiveTab('preferences')}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              {t.acctTabPreferences}
            </button>
            <button
              ref={registerTabRef('security')}
              type="button"
              role="tab"
              aria-selected={activeTab === 'security'}
              className={`acct-tab${activeTab === 'security' ? ' active' : ''}`}
              data-tour="acct-tab-security"
              onClick={() => setActiveTab('security')}
            >
              <Key size={15} aria-hidden="true" />
              {t.acctTabSecurity}
            </button>
          </div>

          <div key={activeTab} className="animate-preview-fade acct-tab-panel">
            {activeTab === 'general' && (
              <>
                <div className="acct-card" data-tour="acct-profile-form">
                  <h3 className="acct-section-title">
                    <UserCheck size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                    {t.acctProfile}
                  </h3>
                  <p className="acct-section-desc">
                    Update how your name and role appear to teammates during contract reviews.
                  </p>

                  {profileErr && (
                    <div className="acct-alert acct-alert--error">
                      {msg(t, profileErr)}
                    </div>
                  )}

                  <form onSubmit={handleProfileSubmit}>
                    <div className="acct-form-grid">
                      <div className="acct-field">
                        <label className="acct-field-label" htmlFor="acct-username">
                          <span>{t.acctUsername}</span>
                        </label>
                        <div className="acct-input-wrap">
                          <input
                            id="acct-username"
                            className="acct-input acct-input--locked"
                            type="text"
                            value={effectiveUsername}
                            readOnly
                            disabled
                          />
                          <Lock size={14} className="acct-lock-icon" aria-hidden="true" />
                        </div>
                        <span className="acct-field-hint">{t.acctUsernameHint}</span>
                      </div>

                      <div className="acct-field">
                        <label className="acct-field-label" htmlFor="acct-email">
                          <span>{t.acctEmail}</span>
                          {summary && (
                            <span
                              className={`acct-badge ${summary.email_verified ? 'acct-badge--verified' : 'acct-badge--unverified'}`}
                            >
                              {summary.email_verified ? (
                                <CheckCircle2 size={12} aria-hidden="true" />
                              ) : (
                                <ShieldAlert size={12} aria-hidden="true" />
                              )}
                              {summary.email_verified ? t.acctVerified : t.acctUnverified}
                            </span>
                          )}
                        </label>
                        <div className="acct-input-wrap">
                          <input
                            id="acct-email"
                            className="acct-input acct-input--locked"
                            type="email"
                            value={summary?.email || user?.email || ''}
                            readOnly
                            disabled
                          />
                          <Lock size={14} className="acct-lock-icon" aria-hidden="true" />
                        </div>
                      </div>

                      <div className="acct-field">
                        <label className="acct-field-label" htmlFor="acct-display-name">
                          <span>{t.acctDisplayName}</span>
                        </label>
                        <input
                          id="acct-display-name"
                          className="acct-input"
                          type="text"
                          value={displayName}
                          onChange={(e) => handleDisplayNameChange(e.target.value)}
                          placeholder={t.acctPhDisplayName}
                          maxLength={120}
                        />
                      </div>

                      <div className="acct-field">
                        <label className="acct-field-label" htmlFor="acct-initials">
                          <span>Reviewer Initials</span>
                        </label>
                        <input
                          id="acct-initials"
                          className="acct-input"
                          type="text"
                          value={reviewerInitials}
                          onChange={(e) => {
                            const cleaned = e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 3);
                            setReviewerInitials(cleaned);
                            setInitialsOverridden(cleaned.length > 0);
                          }}
                          placeholder="e.g., BNS"
                          maxLength={3}
                        />
                        <span className="acct-field-hint">Used on inline clause annotations (2–3 chars).</span>
                      </div>

                      <div className="acct-field">
                        <label className="acct-field-label" htmlFor="acct-job-title">
                          <span>Job Title</span>
                        </label>
                        <input
                          id="acct-job-title"
                          className="acct-input"
                          type="text"
                          value={jobTitle}
                          onChange={(e) => setJobTitle(e.target.value)}
                          placeholder="e.g., Legal Counsel"
                          maxLength={100}
                        />
                      </div>

                      <div className="acct-field">
                        <label className="acct-field-label" htmlFor="acct-department">
                          <span>Department / Division</span>
                        </label>
                        <input
                          id="acct-department"
                          className="acct-input"
                          type="text"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          placeholder="e.g., Corporate Legal"
                          maxLength={100}
                        />
                      </div>

                      <div className="acct-field">
                        <span className="acct-field-label">{t.acctMemberSince}</span>
                        <input
                          className="acct-input acct-input--locked"
                          type="text"
                          value={memberSinceText}
                          readOnly
                          disabled
                        />
                      </div>
                    </div>

                    {isProfileDirty && (
                      <div className="acct-dirty-bar">
                        <span className="acct-dirty-label">
                          <span className="acct-dirty-dot" aria-hidden="true" />
                          Unsaved changes
                        </span>
                        <div className="acct-dirty-actions">
                          <button
                            type="button"
                            className="acct-btn-ghost"
                            onClick={handleDiscardChanges}
                            disabled={profileSaving}
                          >
                            Discard
                          </button>
                          <button
                            type="submit"
                            className="acct-btn-primary"
                            disabled={profileSaving}
                          >
                            {profileSaving ? t.acctSaving : t.acctSaveChanges}
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                </div>

                <div className="acct-card">
                  <div className="acct-card-head-row">
                    <div>
                      <h3 className="acct-section-title">
                        <Award size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                        Role &amp; Workspace Permissions
                      </h3>
                      <p className="acct-section-desc" style={{ marginBottom: 0 }}>
                        {isPengguna ? t.acctAuthorityScopePengguna : t.acctAuthorityScopeElevated}
                      </p>
                    </div>
                    <span className="acct-role-badge">{roleLabel.toUpperCase()}</span>
                  </div>

                  <div className="acct-cap-grid">
                    {capabilities.map((cap) => (
                      <div key={cap.label} className={`acct-cap-item${cap.allowed ? ' is-allowed' : ''}`}>
                        {cap.allowed ? (
                          <CheckCircle2 size={15} className="acct-cap-icon-ok" aria-hidden="true" />
                        ) : (
                          <Lock size={14} className="acct-cap-icon-lock" aria-hidden="true" />
                        )}
                        <span>{cap.label}</span>
                      </div>
                    ))}
                  </div>

                  <p className="acct-field-hint" style={{ marginTop: 12 }}>
                    Need elevated permissions? Contact your organization administrator or Legal Ops team.
                  </p>

                  {grants.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <div className="acct-field-label" style={{ marginBottom: 8 }}>{t.acctAuthorityGrants}</div>
                      <div className="acct-chip-list">
                        {grants.map((g) => (
                          <span key={g.id} className="acct-grant-chip">
                            <FileText size={13} aria-hidden="true" />
                            <span>{g.title}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 'preferences' && (
              <>
                <div className="acct-card">
                  <h3 className="acct-section-title">
                    <SlidersHorizontal size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                    Legal Workflow Defaults
                  </h3>
                  <p className="acct-section-desc">
                    Changes apply immediately across your workspaces.
                  </p>

                  <div className="acct-pref-row">
                    <div>
                      <span className="acct-pref-label">Default AI Review Language</span>
                      <span className="acct-pref-sub">Language used for clause compliance summaries</span>
                    </div>
                    <div className="acct-segmented">
                      {(
                        [
                          { id: 'id', label: 'Bahasa Indonesia' },
                          { id: 'en', label: 'English' },
                          { id: 'auto', label: 'Auto-detect' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`acct-seg-btn${aiReviewLang === opt.id ? ' active' : ''}`}
                          onClick={() => {
                            const prev = aiReviewLang;
                            setAiReviewLang(opt.id);
                            void patchPreferenceInstant(
                              'ai_review_lang',
                              { ai_review_lang: opt.id },
                              () => setAiReviewLang(prev),
                            );
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="acct-pref-row">
                    <div>
                      <span className="acct-pref-label">Default Workspace Preview Drawer</span>
                      <span className="acct-pref-sub">Initial state when opening a workspace</span>
                    </div>
                    <div className="acct-segmented">
                      <button
                        type="button"
                        className={`acct-seg-btn${previewDrawerDefault === 'closed' ? ' active' : ''}`}
                        onClick={() => {
                          const prev = previewDrawerDefault;
                          setPreviewDrawerDefault('closed');
                          void patchPreferenceInstant(
                            'preview_drawer_default',
                            { preview_drawer_default: 'closed' },
                            () => setPreviewDrawerDefault(prev),
                          );
                        }}
                      >
                        Closed on load
                      </button>
                      <button
                        type="button"
                        className={`acct-seg-btn${previewDrawerDefault === 'open_first' ? ' active' : ''}`}
                        onClick={() => {
                          const prev = previewDrawerDefault;
                          setPreviewDrawerDefault('open_first');
                          void patchPreferenceInstant(
                            'preview_drawer_default',
                            { preview_drawer_default: 'open_first' },
                            () => setPreviewDrawerDefault(prev),
                          );
                        }}
                      >
                        Open first doc
                      </button>
                    </div>
                  </div>

                  <div className="acct-pref-row">
                    <div>
                      <span className="acct-pref-label">Default Document Sort Order</span>
                      <span className="acct-pref-sub">Initial sorting in the Uploaded documents table</span>
                    </div>
                    <select
                      className="acct-select"
                      value={docSortDefault}
                      onChange={(e) => {
                        const next = e.target.value as 'latest' | 'most_risks' | 'name';
                        const prev = docSortDefault;
                        setDocSortDefault(next);
                        void patchPreferenceInstant(
                          'doc_sort_default',
                          { doc_sort_default: next },
                          () => setDocSortDefault(prev),
                        );
                      }}
                      aria-label="Default document sort order"
                    >
                      <option value="latest">Latest analyzed</option>
                      <option value="most_risks">Most risks flagged</option>
                      <option value="name">Alphabetical (A–Z)</option>
                    </select>
                  </div>

                  <div className="acct-pref-row">
                    <div>
                      <span className="acct-pref-label">{t.secTheme}</span>
                      <span className="acct-pref-sub">Synced with the topbar theme toggle</span>
                    </div>
                    <div className="acct-segmented">
                      {(
                        [
                          { id: 'light', label: t.optLight, icon: Sun },
                          { id: 'dark', label: t.optDark, icon: Moon },
                          { id: 'system', label: 'System', icon: Monitor },
                        ] as { id: ThemePref; label: string; icon: typeof Sun }[]
                      ).map((opt) => {
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            className={`acct-seg-btn${appearance.theme === opt.id ? ' active' : ''}`}
                            onClick={(e) => {
                              applyThemeWithTransition(opt.id, e.currentTarget);
                              showToast(`Theme: ${opt.label}`);
                            }}
                          >
                            <Icon size={14} aria-hidden="true" />
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="acct-pref-row">
                    <div>
                      <span className="acct-pref-label">{t.secLanguage}</span>
                      <span className="acct-pref-sub">Navigation and interface copy</span>
                    </div>
                    <div className="acct-segmented">
                      {(['id', 'en'] as Locale[]).map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          className={`acct-seg-btn${getSettings().locale === loc ? ' active' : ''}`}
                          onClick={() => {
                            setSetting('locale', loc);
                            showToast('Language updated');
                          }}
                        >
                          {loc === 'id' ? 'Bahasa Indonesia' : 'English'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="acct-card">
                  <div className="acct-card-head-row" style={{ marginBottom: 6 }}>
                    <div>
                      <h3 className="acct-section-title">
                        <Bell size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                        Notification Preferences
                      </h3>
                      <p className="acct-section-desc" style={{ marginBottom: 0 }}>
                        Choose which workspace events trigger alerts.
                      </p>
                    </div>
                    <div className="acct-segmented">
                      <button
                        type="button"
                        className={`acct-seg-btn${notifChannel === 'in_app' ? ' active' : ''}`}
                        onClick={() => {
                          const prev = notifChannel;
                          setNotifChannel('in_app');
                          void patchPreferenceInstant('notif_channel', { notif_channel: 'in_app' }, () => setNotifChannel(prev));
                        }}
                      >
                        In-app
                      </button>
                      <button
                        type="button"
                        className={`acct-seg-btn${notifChannel === 'email' ? ' active' : ''}`}
                        onClick={() => {
                          const prev = notifChannel;
                          setNotifChannel('email');
                          void patchPreferenceInstant('notif_channel', { notif_channel: 'email' }, () => setNotifChannel(prev));
                        }}
                      >
                        In-app + Email
                      </button>
                    </div>
                  </div>

                  {(
                    [
                      {
                        key: 'notif_analysis_done',
                        title: 'Analysis completed',
                        desc: 'Notify when background OCR and clause sweep finishes',
                        val: notifAnalysisDone,
                        set: setNotifAnalysisDone,
                      },
                      {
                        key: 'notif_high_risk',
                        title: 'High-risk clause flagged',
                        desc: 'Notify when a contract triggers Perlu Revisi or critical risks',
                        val: notifHighRisk,
                        set: setNotifHighRisk,
                      },
                      {
                        key: 'notif_shared',
                        title: 'Document or workspace shared with me',
                        desc: 'Notify when teammates invite you to collaborate',
                        val: notifShared,
                        set: setNotifShared,
                      },
                      {
                        key: 'notif_ref_updated',
                        title: 'Reference base updated',
                        desc: 'Notify when internal policies in an active workspace change',
                        val: notifRefUpdated,
                        set: setNotifRefUpdated,
                      },
                    ] as const
                  ).map((item) => (
                    <div key={item.key} className="acct-pref-row">
                      <div>
                        <span className="acct-pref-label">{item.title}</span>
                        <span className="acct-pref-sub">{item.desc}</span>
                      </div>
                      <div className="acct-switch-wrap">
                        {savingPrefKey === item.key && <span className="acct-saving-pill">Saving...</span>}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={item.val}
                          aria-label={item.title}
                          className={`acct-switch${item.val ? ' is-on' : ''}`}
                          onClick={() => {
                            const next = !item.val;
                            const prev = item.val;
                            item.set(next);
                            void patchPreferenceInstant(
                              item.key,
                              { [item.key]: next },
                              () => item.set(prev),
                            );
                          }}
                        >
                          <span className="acct-switch-thumb" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {mutedItems.length > 0 && (
                  <div className="acct-card">
                    <h3 className="acct-section-title">
                      <BellOff size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                      {t.acctPrefsMutedTitle}
                    </h3>
                    <div className="acct-muted-list">
                      {mutedItems.map((item) => (
                        <div key={`${item.target_type}-${item.target_id}`} className="acct-muted-row">
                          <div className="acct-muted-info">
                            {item.target_type === 'notebook' ? (
                              <FolderOpen size={16} aria-hidden="true" />
                            ) : (
                              <FileText size={16} aria-hidden="true" />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div className="acct-muted-title">{item.title}</div>
                              <div className="acct-muted-type">
                                {item.target_type === 'notebook' ? t.acctPrefsNotebook : t.acctPrefsDocument}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="acct-unmute-btn"
                            onClick={() => handleUnmute(item)}
                          >
                            <Bell size={13} aria-hidden="true" />
                            {t.acctPrefsUnmute}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {activeTab === 'security' && (
              <>
                <div className="acct-card">
                  <h3 className="acct-section-title">
                    <ShieldCheck size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                    Authentication &amp; Password
                  </h3>

                  {isSsoManaged ? (
                    <div className="acct-sso-banner">
                      <div className="acct-sso-icon">
                        <Shield size={20} aria-hidden="true" />
                      </div>
                      <div className="acct-sso-body">
                        <strong>Managed by Organization SSO ({summary?.sso_provider || ssoProviderName})</strong>
                        <span>
                          Your password, MFA, and sign-in policies are controlled by your organization identity provider.
                          {summary?.last_login_at ? ` Last authenticated ${formatDate(summary.last_login_at)}.` : ''}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className="acct-section-desc">{t.acctPwRule}</p>
                      {pwError && <div className="acct-alert acct-alert--error">{msg(t, pwError)}</div>}
                      {pwSuccess && <div className="acct-alert acct-alert--success">{t.acctPwUpdated}</div>}

                      <form onSubmit={handleChangePassword} className="acct-form-grid">
                        <div className="acct-field acct-field--full">
                          <label className="acct-field-label" htmlFor="acct-cur-pw">
                            <span>{t.acctCurrentPw}</span>
                          </label>
                          <div className="acct-input-wrap">
                            <input
                              id="acct-cur-pw"
                              className="acct-input acct-input--pw"
                              type={showCurPw ? 'text' : 'password'}
                              value={currentPassword}
                              onChange={(e) => setCurrentPassword(e.target.value)}
                              required
                              placeholder={t.acctPhCurrent}
                            />
                            <button
                              type="button"
                              className="acct-eye-btn"
                              onClick={() => setShowCurPw((v) => !v)}
                              aria-label={t.acctCurrentPw}
                            >
                              {showCurPw ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                        </div>

                        <div className="acct-field">
                          <label className="acct-field-label" htmlFor="acct-new-pw">
                            <span>{t.acctNewPw}</span>
                          </label>
                          <div className="acct-input-wrap">
                            <input
                              id="acct-new-pw"
                              className="acct-input acct-input--pw"
                              type={showNewPw ? 'text' : 'password'}
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              required
                              minLength={10}
                              placeholder={t.acctPhNew}
                            />
                            <button
                              type="button"
                              className="acct-eye-btn"
                              onClick={() => setShowNewPw((v) => !v)}
                              aria-label={t.acctNewPw}
                            >
                              {showNewPw ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                        </div>

                        <div className="acct-field">
                          <label className="acct-field-label" htmlFor="acct-conf-pw">
                            <span>{t.acctConfirmPw}</span>
                          </label>
                          <div className="acct-input-wrap">
                            <input
                              id="acct-conf-pw"
                              className="acct-input acct-input--pw"
                              type={showConfPw ? 'text' : 'password'}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              required
                              minLength={10}
                              placeholder={t.acctPhConfirm}
                            />
                            <button
                              type="button"
                              className="acct-eye-btn"
                              onClick={() => setShowConfPw((v) => !v)}
                              aria-label={t.acctConfirmPw}
                            >
                              {showConfPw ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                        </div>

                        {newPassword.length > 0 && (
                          <div className="acct-field acct-field--full">
                            <div className="acct-pw-strength">
                              <div className="acct-pw-bars">
                                {[1, 2, 3, 4].map((lvl) => (
                                  <span
                                    key={lvl}
                                    className={`acct-pw-bar${pwScore >= lvl ? ` is-lvl-${pwScore}` : ''}`}
                                  />
                                ))}
                              </div>
                              <div className="acct-pw-checklist">
                                <span className={pwChecks.length ? 'is-met' : ''}>10+ chars</span>
                                <span className={pwChecks.upper ? 'is-met' : ''}>Uppercase</span>
                                <span className={pwChecks.number ? 'is-met' : ''}>Number</span>
                                <span className={pwChecks.symbol ? 'is-met' : ''}>Symbol</span>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="acct-field acct-field--full">
                          <div className="acct-form-actions" style={{ marginTop: 4 }}>
                            <button type="submit" disabled={pwLoading} className="acct-btn-primary">
                              {pwLoading ? t.acctUpdating : t.acctUpdate}
                            </button>
                          </div>
                        </div>
                      </form>
                    </>
                  )}
                </div>

                <div className="acct-card">
                  <div className="acct-card-head-row">
                    <div>
                      <h3 className="acct-section-title">
                        <Laptop size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                        Active Sessions
                      </h3>
                      <p className="acct-section-desc" style={{ marginBottom: 0 }}>
                        {t.acctSessionsDesc}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="acct-btn-danger"
                      disabled={revokingSessions}
                      onClick={handleLogoutAllDevices}
                    >
                      <LogOut size={14} aria-hidden="true" />
                      Sign out other sessions
                    </button>
                  </div>

                  <div className="acct-session-list">
                    <div className="acct-session-row">
                      <div className="acct-session-icon">
                        <Monitor size={18} aria-hidden="true" />
                      </div>
                      <div className="acct-session-info">
                        <div className="acct-session-title">
                          <strong>{parseUserAgentLabel(currentSession?.user_agent || navigator.userAgent)}</strong>
                          <span className="acct-badge acct-badge--verified">Current session</span>
                        </div>
                        <span className="acct-session-meta">
                          IP {currentSession?.ip || 'Local'} · Active now
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="acct-card">
                  <h3 className="acct-section-title">
                    <Activity size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                    Recent Account Activity
                  </h3>

                  {securityLoading && activities.length === 0 ? (
                    <div className="acct-empty">Loading recent activity...</div>
                  ) : activities.length === 0 ? (
                    <div className="acct-empty">No recent security events recorded yet.</div>
                  ) : (
                    <>
                      <div className="acct-activity-list">
                        {activities.map((act) => (
                          <div key={act.id} className="acct-activity-row">
                            <div className="acct-activity-main">
                              <strong>{formatActivityLabel(act.action_type, t)}</strong>
                              <span>{act.details || act.resource_id || 'Workspace event'}</span>
                            </div>
                            <span className="acct-activity-time">
                              {act.created_at ? formatDate(act.created_at) : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                      {hasMoreActivity && (
                        <button
                          type="button"
                          className="acct-btn-ghost"
                          style={{ marginTop: 12 }}
                          onClick={handleLoadMoreActivity}
                        >
                          Load more
                        </button>
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {confirmState && (
        <ConfirmDialog
          state={confirmState}
          onClose={() => setConfirmState(null)}
        />
      )}
    </div>
  );

  if (isPengguna) {
    return (
      <PenggunaShell
        crumbs={[
          { label: t.navHome, to: '/home' },
          { label: t.acctTitle },
        ]}
      >
        <main>{content}</main>
      </PenggunaShell>
    );
  }

  return <div className="view-container account-view overflow-y-auto">{content}</div>;
}
