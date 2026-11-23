import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Award, Bell, BellOff, BookOpen, Check, CheckCircle2, Copy, Eye, EyeOff,
  FileText, FolderOpen, Key, Lock, LogOut, Moon, ShieldAlert, ShieldCheck, SlidersHorizontal, Sun, User,
} from 'lucide-react';
import PenggunaShell from './PenggunaShell';
import { ConfirmDialog, type ConfirmState } from './ConfirmDialog';
import { AUTHOR_PALETTE } from './editor/authorColors';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import { apiErrorMsg } from '../apiErrors';
import { useDateFormatters } from '../format';
import { useStrings, msg, type Msg } from '../i18n';
import { getSettings, setSetting, type Locale } from '../settings';
import useAppearance from '../useAppearance';
import { usePageTour } from '../tour/usePageTour';
import './Account.css';

interface AccountUser {
  id: string;
  username: string;
  display_name: string | null;
  email: string;
  role: string;
  email_verified: boolean;
  avatar_color_index: number;
  preferred_governing_lang: string;
  created_at: string | null;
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

type AccountTab = 'general' | 'preferences' | 'security';

export default function Account() {
  const { user, token, login, logout } = useAuth();
  const t = useStrings();
  const navigate = useNavigate();
  const appearance = useAppearance();
  const { formatDate, formatNumber } = useDateFormatters();

  const isPengguna = (user?.role || '').toLowerCase() === 'pengguna';
  const roleLabel = user?.role?.toLowerCase() === 'dewa' ? 'Developer' : (user?.role || t.fallbackRole);

  const [activeTab, setActiveTab] = useState<AccountTab>('general');
  const [summary, setSummary] = useState<AccountUser | null>(null);
  const [stats, setStats] = useState<AccountStats>({
    workspaces_count: 0,
    contracts_analyzed_count: 0,
    collaborations_count: 0,
  });
  const [grants, setGrants] = useState<AccountGrant[]>([]);
  const [mutedItems, setMutedItems] = useState<MutedItem[]>([]);

  // Profile form state
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [colorIndex, setColorIndex] = useState(0);
  const [governingLang, setGoverningLang] = useState<'id' | 'en'>('id');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileErr, setProfileErr] = useState<Msg | null>(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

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

  // Logout all devices confirmation
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [revokingSessions, setRevokingSessions] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/api/auth/account-summary');
        if (cancelled) return;
        const u: AccountUser = res.data.user;
        setSummary(u);
        setDisplayName(u.display_name || '');
        setEmail(u.email || '');
        setColorIndex(u.avatar_color_index ?? 0);
        setGoverningLang(u.preferred_governing_lang === 'en' ? 'en' : 'id');
        if (res.data.stats) setStats(res.data.stats);
        setGrants(res.data.access_grants || []);
        setMutedItems(res.data.muted_items || []);
      } catch {
        // Fallback cleanly to AuthContext user if summary fails
        if (!cancelled && user) {
          setEmail(user.email || '');
        }
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  const effectiveUserId = summary?.id || user?.id || '';
  const effectiveUsername = summary?.username || user?.username || t.acctUserFallback;
  const shownName = (summary?.display_name || effectiveUsername).trim();
  const initials = shownName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '?';

  const activeColor = AUTHOR_PALETTE[colorIndex] ?? AUTHOR_PALETTE[0];

  const isProfileDirty =
    summary !== null &&
    (displayName.trim() !== (summary.display_name || '').trim() ||
      email.trim() !== (summary.email || '').trim());

  const handleCopyId = async () => {
    if (!effectiveUserId) return;
    try {
      await navigator.clipboard.writeText(effectiveUserId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  };

  const patchProfile = async (payload: {
    display_name?: string;
    email?: string;
    avatar_color_index?: number;
    preferred_governing_lang?: 'id' | 'en';
  }) => {
    setProfileErr(null);
    setProfileSaved(false);
    setProfileSaving(true);
    try {
      const res = await api.patch('/api/auth/profile', payload);
      const updated: AccountUser = res.data.user;
      setSummary(updated);
      setDisplayName(updated.display_name || '');
      setEmail(updated.email || '');
      setColorIndex(updated.avatar_color_index ?? 0);
      setGoverningLang(updated.preferred_governing_lang === 'en' ? 'en' : 'id');
      if (token && user) {
        login(token, { ...user, email: updated.email });
      }
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      setProfileErr(apiErrorMsg(err, 'acctProfileErr'));
    } finally {
      setProfileSaving(false);
    }
  };

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    patchProfile({ display_name: displayName, email });
  };

  const handleColorSelect = (idx: number) => {
    setColorIndex(idx);
    patchProfile({ avatar_color_index: idx });
  };

  const handleGoverningLangSelect = (lang: 'id' | 'en') => {
    setGoverningLang(lang);
    patchProfile({ preferred_governing_lang: lang });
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

  const memberSinceText = summary?.created_at ? formatDate(summary.created_at) : t.acctToday;

  const content = (
    <div className="acct-page">
      <div className="acct-back-row">
        {isPengguna ? (
          <Link className="acct-back-btn" to="/home">
            <ArrowLeft size={15} aria-hidden="true" />
            {t.acctBackToWorkspaces}
          </Link>
        ) : (
          <button type="button" className="acct-back-btn" onClick={() => navigate(-1)}>
            <ArrowLeft size={15} aria-hidden="true" />
            {t.acctBackToWorkspaces}
          </button>
        )}
      </div>

      <div className="acct-header">
        <h1>{t.acctTitle}</h1>
        <p>{t.acctIntro}</p>
      </div>

      <div className="acct-grid">
        {/* Left Profile & Activity Card */}
        <aside className="acct-card acct-profile-card" data-tour="acct-profile-card">
          <div
            className="acct-avatar"
            style={{
              background: activeColor.badgeBg,
              color: activeColor.text,
              borderColor: activeColor.border,
            }}
          >
            {initials}
          </div>

          <h2 className="acct-display-name">{shownName}</h2>
          <p className="acct-username-sub">@{effectiveUsername}</p>

          <div className="acct-id-pill" title={effectiveUserId}>
            <span className="acct-id-text">{effectiveUserId || t.acctIdUnknown}</span>
            {effectiveUserId && (
              <button
                type="button"
                className="acct-copy-btn"
                onClick={handleCopyId}
                aria-label={t.acctCopyId}
              >
                {copiedId ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedId ? t.acctCopiedId : t.acctCopyId}</span>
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
            <LogOut size={16} aria-hidden="true" />
            {t.acctSignOut}
          </button>
        </aside>

        {/* Right Tabs + Panels */}
        <div className="acct-main-col">
          <div className="acct-tabs" role="tablist">
            <button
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

          {activeTab === 'general' && (
            <>
              <div className="acct-card" data-tour="acct-profile-form">
                <h3 className="acct-section-title">
                  <ShieldCheck size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                  {t.acctProfile}
                </h3>
                <p className="acct-section-desc">{t.acctIntro}</p>

                {profileErr && (
                  <div className="acct-alert acct-alert--error">
                    {msg(t, profileErr)}
                  </div>
                )}
                {profileSaved && (
                  <div className="acct-alert acct-alert--success">{t.acctProfileSaved}</div>
                )}

                <form onSubmit={handleProfileSubmit}>
                  <div className="acct-form-grid">
                    <div className="acct-field">
                      <label className="acct-field-label" htmlFor="acct-username">
                        <span>{t.acctUsername}</span>
                      </label>
                      <input
                        id="acct-username"
                        className="acct-input"
                        type="text"
                        value={effectiveUsername}
                        readOnly
                        disabled
                      />
                      <span className="acct-field-hint">{t.acctUsernameHint}</span>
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
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={t.acctPhDisplayName}
                        maxLength={120}
                      />
                    </div>

                    <div className="acct-field acct-field--full">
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
                      <input
                        id="acct-email"
                        className="acct-input"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                      />
                    </div>

                    <div className="acct-field">
                      <span className="acct-field-label">{t.acctUniqueId}</span>
                      <input
                        className="acct-input"
                        type="text"
                        value={effectiveUserId || t.acctIdUnknown}
                        readOnly
                        disabled
                      />
                    </div>

                    <div className="acct-field">
                      <span className="acct-field-label">{t.acctMemberSince}</span>
                      <input
                        className="acct-input"
                        type="text"
                        value={memberSinceText}
                        readOnly
                        disabled
                      />
                    </div>
                  </div>

                  <div className="acct-form-actions">
                    <button
                      type="submit"
                      className="acct-btn-primary"
                      disabled={!isProfileDirty || profileSaving}
                    >
                      {profileSaving ? t.acctSaving : t.acctSaveChanges}
                    </button>
                  </div>
                </form>
              </div>

              <div className="acct-card">
                <h3 className="acct-section-title">
                  <BookOpen size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                  {t.acctAuthorityTitle}
                </h3>
                <p className="acct-section-desc">
                  <strong>{roleLabel.toUpperCase()}</strong> —{' '}
                  {isPengguna ? t.acctAuthorityScopePengguna : t.acctAuthorityScopeElevated}
                </p>

                <div className="acct-field-label">{t.acctAuthorityGrants}</div>
                {grants.length === 0 ? (
                  <p className="acct-field-hint" style={{ marginTop: 6 }}>
                    {t.acctAuthorityGrantsEmpty}
                  </p>
                ) : (
                  <div className="acct-chip-list">
                    {grants.map((g) => (
                      <span key={g.id} className="acct-grant-chip">
                        <FileText size={13} aria-hidden="true" />
                        <span>{g.title}</span>
                      </span>
                    ))}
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
                  {t.acctPrefsAppearance}
                </h3>

                <div className="acct-pref-row">
                  <span className="acct-pref-label">{t.secTheme}</span>
                  <div className="acct-segmented">
                    <button
                      type="button"
                      className={`acct-seg-btn${appearance.theme === 'light' ? ' active' : ''}`}
                      onClick={() => setSetting('theme', 'light')}
                    >
                      <Sun size={14} aria-hidden="true" />
                      {t.optLight}
                    </button>
                    <button
                      type="button"
                      className={`acct-seg-btn${appearance.theme === 'dark' ? ' active' : ''}`}
                      onClick={() => setSetting('theme', 'dark')}
                    >
                      <Moon size={14} aria-hidden="true" />
                      {t.optDark}
                    </button>
                  </div>
                </div>

                <div className="acct-pref-row">
                  <span className="acct-pref-label">{t.secLanguage}</span>
                  <div className="acct-segmented">
                    {(['id', 'en'] as Locale[]).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        className={`acct-seg-btn${getSettings().locale === loc ? ' active' : ''}`}
                        onClick={() => setSetting('locale', loc)}
                      >
                        {loc === 'id' ? 'Bahasa Indonesia' : 'English'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="acct-pref-row">
                  <span className="acct-pref-label">{t.acctPrefsGoverningLang}</span>
                  <div className="acct-segmented">
                    <button
                      type="button"
                      className={`acct-seg-btn${governingLang === 'id' ? ' active' : ''}`}
                      onClick={() => handleGoverningLangSelect('id')}
                    >
                      {t.acctPrefsGovId}
                    </button>
                    <button
                      type="button"
                      className={`acct-seg-btn${governingLang === 'en' ? ' active' : ''}`}
                      onClick={() => handleGoverningLangSelect('en')}
                    >
                      {t.acctPrefsGovEn}
                    </button>
                  </div>
                </div>
              </div>

              <div className="acct-card">
                <h3 className="acct-section-title">
                  <BellOff size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                  {t.acctPrefsMutedTitle}
                </h3>

                {mutedItems.length === 0 ? (
                  <div className="acct-empty">{t.acctPrefsMutedEmpty}</div>
                ) : (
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
                )}
              </div>
            </>
          )}

          {activeTab === 'security' && (
            <>
              <div className="acct-card">
                <h3 className="acct-section-title">
                  <Lock size={18} style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
                  {t.acctChangePw}
                </h3>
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

                  <div className="acct-field acct-field--full">
                    <div className="acct-form-actions" style={{ marginTop: 4 }}>
                      <button type="submit" disabled={pwLoading} className="acct-btn-primary">
                        {pwLoading ? t.acctUpdating : t.acctUpdate}
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              <div className="acct-card">
                <h3 className="acct-section-title">
                  <ShieldAlert size={18} style={{ color: '#ef4444' }} aria-hidden="true" />
                  {t.acctSessionsTitle}
                </h3>
                <p className="acct-section-desc">{t.acctSessionsDesc}</p>
                <button
                  type="button"
                  className="acct-btn-danger"
                  disabled={revokingSessions}
                  onClick={handleLogoutAllDevices}
                >
                  <LogOut size={15} aria-hidden="true" />
                  {t.acctLogoutAll}
                </button>
              </div>
            </>
          )}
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
        {content}
      </PenggunaShell>
    );
  }

  return <div className="view-container account-view overflow-y-auto">{content}</div>;
}
