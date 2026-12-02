import React, { useEffect, useRef, useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { LogIn, UserPlus, AlertTriangle, KeyRound, ShieldCheck, Plus, X, Loader2 } from 'lucide-react';
import FloatingTextInput from './FloatingTextInput';
import api, { isHttpError, isNetworkError } from '../services/api';
import {
  loadSavedSsoAccounts,
  saveSsoAccount,
  removeSavedSsoAccount,
  type SavedSsoAccount,
} from '../services/ssoAccounts';
import { API_BASE } from '../config';
import { Link } from 'react-router-dom';
import { useStrings, useLocale, type StringKey } from '../i18n';
import LoadingOrb from './LoadingOrb';
import { setSetting, getSettings } from '../settings';
import { FlagId, FlagUs } from './LangFlags';

/* Flag language toggle (owner 2026-10-11): the FlagId/FlagUs SVGs now
   live in components/LangFlags.tsx, shared with the Settings language
   row (2026-10-12). */

type AuthField =
  | 'username'
  | 'email'
  | 'password'
  | 'confirmPassword'
  // Account-page change-password codes, so SERVER_FIELD_ERRORS below can
  // stay exhaustive against the backend's detail codes (auth.py).
  | 'old_password'
  | 'new_password';

// Known backend auth error details (la-legpro-be/api/auth.py) mapped to the
// form fields they refer to, used to highlight the offending inputs in red.
// Unrecognized messages (backend rewording) degrade to shake-only with no
// field highlight; requests that never reached the server get their own
// authErrNetwork banner. Keep in sync with the BE detail strings.
const SERVER_FIELD_ERRORS: Record<string, AuthField[]> = {
  'INVALID_CREDENTIALS': ['username', 'password'],
  'USERNAME_TAKEN': ['username'],
  'EMAIL_TAKEN': ['email'],
  'EMAIL_WHITESPACE': ['email'],
  'PASSWORD_TOO_SHORT': ['password'],
  'PASSWORD_NEEDS_UPPERCASE': ['password'],
  'PASSWORD_NEEDS_NUMBER': ['password'],
  'PASSWORD_NEEDS_SYMBOL': ['password'],
  'CURRENT_PASSWORD_INCORRECT': ['old_password'],
  'PASSWORD_SAME_AS_OLD': ['new_password'],
};

// The BE contract sends human-readable English sentences as `detail`
// (auth.py), never machine codes. Normalizing every detail — plain string or
// 422 validation array — through this map is the single coupling point; the
// UI then renders only localized copy (SERVER_MESSAGE_KEYS below), never raw
// server text. Unrecognized strings leave the code undefined and degrade to
// the generic authErrFailed banner. Keep in sync with the BE detail strings.
const MESSAGE_CODE_MAP: Record<string, string> = {
  'Incorrect username or password': 'INVALID_CREDENTIALS',
  'Username already registered': 'USERNAME_TAKEN',
  'Email already registered': 'EMAIL_TAKEN',
  'Email must not contain whitespace': 'EMAIL_WHITESPACE',
  'Password must be at least 10 characters': 'PASSWORD_TOO_SHORT',
  'Password must contain at least one uppercase letter': 'PASSWORD_NEEDS_UPPERCASE',
  'Password must contain at least one number': 'PASSWORD_NEEDS_NUMBER',
  'Password must contain at least one symbol': 'PASSWORD_NEEDS_SYMBOL',
  'Current password is incorrect': 'CURRENT_PASSWORD_INCORRECT',
  'New password must be different from the current password': 'PASSWORD_SAME_AS_OLD',
  // Login gate for migration 007 (admin user management): inactive accounts
  // get a 403 with this exact sentence from auth.py login.
  'Account deactivated. Contact your administrator.': 'ACCOUNT_DEACTIVATED',
};

// Normalized code → localized banner message. Codes without an entry here
// (VALIDATION_ERROR from the 422 array path, the Account-page-only codes
// above, any future BE rewording) fall back to authErrFailed, so neither a
// bare code nor raw server text can ever surface.
const SERVER_MESSAGE_KEYS: Record<string, StringKey> = {
  INVALID_CREDENTIALS: 'authErrInvalidCredentials',
  USERNAME_TAKEN: 'authErrUsernameTaken',
  EMAIL_TAKEN: 'authErrEmailTaken',
  EMAIL_WHITESPACE: 'authErrEmailSpace',
  PASSWORD_TOO_SHORT: 'authErrPasswordTooShort',
  PASSWORD_NEEDS_UPPERCASE: 'authErrNeedUppercase',
  PASSWORD_NEEDS_NUMBER: 'authErrNeedNumber',
  PASSWORD_NEEDS_SYMBOL: 'authErrNeedSymbol',
  // Banner-only (no SERVER_FIELD_ERRORS entry): the credentials are not the
  // problem, so no input gets the red highlight.
  ACCOUNT_DEACTIVATED: 'authErrDeactivated',
};

export default function Auth() {
  const t = useStrings();
  const locale = useLocale();
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<StringKey | ''>('');
  const [loading, setLoading] = useState(false);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  // Caps Lock hint (critique P3): tracks the modifier while a case-sensitive
  // field has focus — username (critique P2 2026-10-06) or either password;
  // the handlers live below with the other field helpers.
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<AuthField, boolean>>>({});
  // Three-state so the card's entry fadeIn can never re-run: after the first
  // shake the card parks on 'settled' (auth-shake-settled = animation:none)
  // instead of dropping back to the base rule and restarting fadeIn.
  const [shake, setShake] = useState<'off' | 'on' | 'settled'>('off');
  const settleTimer = useRef<number | null>(null);
  // Critique P2 harden (2026-10-13): every raiseError bumps the nonce so
  // the recovery effect below re-runs even when the same message repeats
  // (setError alone bails out on identical strings); the ref anchors the
  // banner for scroll-into-view on banner-only failures.
  const [errorNonce, setErrorNonce] = useState(0);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const { login } = useAuth();

  // Dynamic SSO configuration loaded from GET /api/auth/config
  const [ssoConfig, setSsoConfig] = useState<{
    sso_enabled: boolean;
    local_login_enabled: boolean;
    sso_provider_name: string;
    sso_dev_mock: boolean;
    allowed_domains: string[];
  }>({
    sso_enabled: false,
    local_login_enabled: true,
    sso_provider_name: 'Microsoft SSO',
    sso_dev_mock: false,
    allowed_domains: ['lintasarta.co.id', 'gmail.com'],
  });
  const [mockOpen, setMockOpen] = useState(false);
  const [mockEmail, setMockEmail] = useState('');
  const [mockName, setMockName] = useState('');
  const [mockGroup, setMockGroup] = useState('');
  const [mockError, setMockError] = useState<string | null>(null);
  const [mockLoading, setMockLoading] = useState(false);
  const [savedAccounts, setSavedAccounts] = useState<SavedSsoAccount[]>(() => loadSavedSsoAccounts());
  const [signingInEmail, setSigningInEmail] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.get('/api/auth/config')
      .then((res) => {
        if (!cancelled && res.data) {
          setSsoConfig((prev) => ({ ...prev, ...res.data }));
          if (res.data.local_login_enabled === false) {
            setIsLogin(true);
          }
        }
      })
      .catch(() => { /* keep defaults */ });
    return () => { cancelled = true; };
  }, []);

  const handleSsoClick = () => {
    if (ssoConfig.sso_dev_mock) {
      setMockError(null);
      setMockOpen((v) => !v);
      return;
    }
    const base = (API_BASE || '').replace(/\/+$/, '');
    window.location.href = `${base}/api/auth/sso/login`;
  };

  const handleDevMockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mockEmail.trim() || mockLoading) return;
    setMockLoading(true);
    setMockError(null);
    try {
      const groups = mockGroup.trim() ? [mockGroup.trim()] : [];
      const res = await api.post('/api/auth/sso/dev-mock', {
        email: mockEmail.trim(),
        display_name: mockName.trim() || undefined,
        groups,
      });
      if (res.data?.access_token && res.data?.user) {
        const u = res.data.user;
        setSavedAccounts(
          saveSsoAccount({
            email: u.email || mockEmail.trim(),
            display_name: u.display_name || u.username || mockEmail.trim(),
            role: u.role,
            provider: 'dev_mock',
          })
        );
        login(res.data.access_token, u);
      }
    } catch (err) {
      const detail = isHttpError(err) ? err.response.data?.detail : null;
      setMockError(detail || 'Dev Mock SSO sign-in failed.');
    } finally {
      setMockLoading(false);
    }
  };

  const handleSavedAccountClick = async (acct: SavedSsoAccount) => {
    if (!ssoConfig.sso_dev_mock) {
      const base = (API_BASE || '').replace(/\/+$/, '');
      window.location.href = `${base}/api/auth/sso/login?login_hint=${encodeURIComponent(acct.email)}`;
      return;
    }
    if (signingInEmail) return;
    setSigningInEmail(acct.email);
    setMockError(null);
    try {
      const res = await api.post('/api/auth/sso/dev-mock', {
        email: acct.email,
        display_name: acct.display_name,
      });
      if (res.data?.access_token && res.data?.user) {
        const u = res.data.user;
        setSavedAccounts(
          saveSsoAccount({
            email: u.email || acct.email,
            display_name: u.display_name || u.username || acct.display_name,
            role: u.role,
            provider: 'dev_mock',
          })
        );
        login(res.data.access_token, u);
      }
    } catch (err) {
      const detail = isHttpError(err) ? err.response.data?.detail : null;
      setMockError(detail || 'SSO sign-in failed.');
    } finally {
      setSigningInEmail(null);
    }
  };

  const handleAddNewAccountClick = () => {
    if (!ssoConfig.sso_dev_mock) {
      const base = (API_BASE || '').replace(/\/+$/, '');
      window.location.href = `${base}/api/auth/sso/login?prompt=select_account`;
      return;
    }
    setMockError(null);
    setMockEmail('');
    setMockName('');
    setMockGroup('');
    setMockOpen((v) => !v);
  };

  const handleRemoveSavedAccount = (e: React.MouseEvent, emailToRemove: string) => {
    e.stopPropagation();
    setSavedAccounts(removeSavedSsoAccount(emailToRemove));
  };

  // Live password requirements (the register checklist and the submit gate
  // share these definitions). A symbol is any non-alphanumeric, non-whitespace
  // character — spaces deliberately don't count (user decision 2026-10-05).
  const ruleLength = password.length >= 10;
  const ruleUpper = /[A-Z]/.test(password);
  const ruleNumber = /\d/.test(password);
  const ruleSymbol = /[^A-Za-z0-9\s]/.test(password);

  const markFields = (fields: AuthField[]) => {
    const next: Partial<Record<AuthField, boolean>> = {};
    for (const f of fields) next[f] = true;
    setFieldErrors(next);
  };

  const clearField = (f: AuthField) =>
    setFieldErrors((prev) => (prev[f] ? { ...prev, [f]: false } : prev));

  // getModifierState on key events is the only reliable Caps Lock signal;
  // blur clears the hint so it never goes stale after leaving the field.
  const handleCapsLockKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };
  const clearCapsLock = () => setCapsLockOn(false);

  // Single error path (called from submit handlers): banner message + red
  // highlight on the offending fields + card shake. The timeout settles the
  // shake even when the animation is disabled (reduced motion never fires
  // animationend), so the next error retriggers.
  const raiseError = (message: StringKey, fields?: AuthField[]) => {
    setError(message);
    setErrorNonce((n) => n + 1);
    setSubmitAttempt((n) => n + 1);
    if (fields) markFields(fields);
    setShake('on');
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(
      () => setShake((s) => (s === 'on' ? 'settled' : s)),
      500
    );
  };

  // Clear a pending settle timer if the component unmounts mid-shake.
  useEffect(() => () => {
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
  }, []);

  // Error recovery (critique P2, harden 2026-10-13): a failed submit must
  // move the user — on the ~1000px mobile register form the banner can
  // render entirely off-screen while nothing near the thumb changes.
  // Field failures focus the first errored input (its fix is the next
  // action) and scroll it to center; banner-only failures (network,
  // deactivated, generic) scroll the banner to center instead.
  // preventScroll on the focus keeps the single scrollIntoView in charge
  // of the viewport. Smooth scroll honors the app reduce-motion setting
  // (LegalOpinion precedent). The nonce in the deps retriggers identical
  // consecutive errors, which setError alone would bail out on.
  useEffect(() => {
    if (!error) return;
    const behavior: ScrollBehavior = getSettings().reduceMotion ? 'auto' : 'smooth';
    const firstErrored = document.querySelector<HTMLElement>(
      '.auth-single .fti-field.is-invalid input, .auth-single .float-field.field-error input'
    );
    if (firstErrored) {
      firstErrored.scrollIntoView({ behavior, block: 'center' });
      firstErrored.focus({ preventScroll: true });
    } else {
      errorBannerRef.current?.scrollIntoView({ behavior, block: 'center' });
    }
  }, [error, errorNonce]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // The submit button is aria-disabled (not disabled) while loading so
    // keyboard focus never falls to <body>; this guard replaces the
    // double-submit protection the disabled attribute used to provide.
    if (loading) return;
    setError('');
    setFieldErrors({});

    // Required-field gates: the form is noValidate because native bubbles
    // are English-only and unstyleable; empty fields raise localized errors
    // through the same banner + highlight + shake path as every other
    // failure.
    if (!username.trim()) {
      raiseError('authErrUsernameRequired', ['username']);
      return;
    }
    if (!isLogin && !email.trim()) {
      raiseError('authErrEmailRequired', ['email']);
      return;
    }
    if (!password) {
      raiseError('authErrPasswordRequired', ['password']);
      return;
    }
    if (!isLogin && !confirmPassword) {
      raiseError('authErrConfirmRequired', ['confirmPassword']);
      return;
    }

    if (!isLogin) {
      // Whitespace makes an email invalid — rejected, never auto-stripped, so
      // the user retypes it. The format check replaces the native validation
      // the input no longer runs (see the comment on the email field JSX).
      if (/\s/.test(email)) {
        raiseError('authErrEmailSpace', ['email']);
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        raiseError('authErrEmailFormat', ['email']);
        return;
      }
    }

    if (!isLogin && password !== confirmPassword) {
      raiseError('authErrMismatch', ['password', 'confirmPassword']);
      return;
    }

    if (!isLogin) {
      if (!ruleLength) {
        raiseError('authErrPasswordTooShort', ['password']);
        return;
      }
      if (!ruleUpper) {
        raiseError('authErrNeedUppercase', ['password']);
        return;
      }
      if (!ruleNumber) {
        raiseError('authErrNeedNumber', ['password']);
        return;
      }
      if (!ruleSymbol) {
        raiseError('authErrNeedSymbol', ['password']);
        return;
      }
    }

    setLoading(true);

    const endpoint = isLogin ? '/api/auth/login' : '/api/auth/register';
    // Critique P1 (harden 2026-10-13): trim edge whitespace from the
    // username — a pasted " user " sent verbatim was a false
    // INVALID_CREDENTIALS with both fields blamed red. Trimmed here, not
    // in onChange (that would eat the space bar mid-typing for names with
    // internal spaces) and not rejected like email whitespace (rejecting
    // invisible characters is unreadable). Email needs no trim: any
    // whitespace in it is already rejected above, never auto-stripped.
    const payload = isLogin
      ? { username: username.trim(), password }
      : { username: username.trim(), email, password };
    
    try {
      const response = await api.post(endpoint, payload);

      login(response.data.access_token, response.data.user);
    } catch (err) {
      // Critique P2 (2026-10-06): a request that never reached the server
      // (backend down, timeout, DNS) is an infrastructure failure, not a
      // credential problem — the old fallback told users to re-check a
      // password that was never wrong and sent them to IT mid-outage.
      // Banner only: no field highlight, the fields are not the problem.
      if (isNetworkError(err)) {
        raiseError('authErrNetwork');
        return;
      }
      const responseDetail = isHttpError(err) ? err.response.data?.detail : undefined;
      let errCode: string | undefined;
      let fieldErrs: AuthField[] | undefined;
      if (responseDetail) {
        if (Array.isArray(responseDetail) && responseDetail.length > 0) {
          // FastAPI validation errors arrive as [{ loc, msg, type }];
          // normalize the first message through the shared code map.
          const first = responseDetail[0] as { msg?: string } | string;
          const msg = typeof first === 'string' ? first : (first.msg ?? '');
          errCode = MESSAGE_CODE_MAP[msg] || 'VALIDATION_ERROR';
        } else if (typeof responseDetail === 'string') {
          // Auth endpoints send English sentences as detail (auth.py) —
          // normalize them through the same map so highlighting and
          // localized copy work for every failure, not just 422 arrays.
          errCode = MESSAGE_CODE_MAP[responseDetail];
        }
        if (errCode) {
          fieldErrs = SERVER_FIELD_ERRORS[errCode];
        }
      }
      // The banner renders localized copy only: known code → its message,
      // anything else (unknown sentence, VALIDATION_ERROR) → the generic
      // authErrFailed guidance. Network failures never reach this point —
      // the isNetworkError branch above gives them their own copy.
      const messageKey = errCode ? SERVER_MESSAGE_KEYS[errCode] : undefined;
      raiseError(messageKey ?? 'authErrFailed', fieldErrs);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-single">
      <div
        className={`auth-card${shake === 'on' ? ' auth-shake' : shake === 'settled' ? ' auth-shake-settled' : ''}`}
        onAnimationEnd={(e) => { if (e.animationName === 'authShake') setShake('settled'); }}
      >
        {/* Flag language toggle (owner 2026-10-11): segmented pill with
            inline-SVG flags replaces the old EN/ID text button on this
            page only (legacy keeps its frozen text button). Emoji flags
            are deliberately avoided — Windows browsers render regional
            indicators as letter pairs. Endonym aria-labels never
            translate; the group label reuses t.secLanguage. Clicking the
            already-active side is a harmless same-value write. */}
        <div className="auths-lang" role="group" aria-label={t.secLanguage}>
          <button
            type="button"
            className={`auths-lang-btn${locale === 'id' ? ' is-active' : ''}`}
            aria-pressed={locale === 'id'}
            aria-label={t.langIndonesian}
            onClick={() => setSetting('locale', 'id')}
          >
            <FlagId />
          </button>
          <button
            type="button"
            className={`auths-lang-btn${locale === 'en' ? ' is-active' : ''}`}
            aria-pressed={locale === 'en'}
            aria-label={t.langEnglish}
            onClick={() => setSetting('locale', 'en')}
          >
            <FlagUs />
          </button>
        </div>

        {/* Compact brand lockup — the only brand surface on the new
            single-column page (the two-panel brand side survives at
            /login/legacy only). "Legal Analyzer" is THE product name
            (owner decision 2026-10-06), static English in both locales
            like the credit line below. Dark logo glyph on a light plate —
            never invert (bug_reports 2026-10-05). */}
        <div className="auths-lockup">
          <span className="auths-logo">
            <img src="/LegalAnalyzerLogo.png" alt="" />
          </span>
          <span className="auths-wordmark la-wordmark">
            <span className="la-wordmark-top">LEGAL</span>
            <span className="la-wordmark-bottom">ANALYZER</span>
          </span>
        </div>

        {/* Heading-area mode link (Wise grammar): the login/register flip
            moved up from the old bottom .auth-toggle row. Same handler as
            before — flip the mode, clear banner + field highlights. */}
        {ssoConfig.local_login_enabled && (
          <div className="auths-mode-row">
            <button
              type="button"
              className="auths-mode-link"
              onClick={() => { setIsLogin(!isLogin); setError(''); setFieldErrors({}); }}
            >
              {isLogin ? t.authRegisterHere : t.authLoginHere}
            </button>
          </div>
        )}

        <div className="auths-head">
          {/* The page heading is the h1 (2026-10-09 review follow-up): the
              new /login's outline must start at h1, not h2. Computed style
              is unchanged — the only global heading rule (components.css)
              treats h1-h6 alike. */}
          <h1>{isLogin ? t.authWelcome : t.authRegisterTitle}</h1>
          {/* On-premises trust line (critique clarify, restored
              2026-10-13): the 2026-10-06 owner copy survived the
              redesign only on the frozen legacy page — the on-prem moat
              belongs exactly here, at credential entry. ShieldCheck
              inherits the secondary color; a green tint would be
              decorative Verdict-Triad use (AuthLegacy convention). */}
          <p className="auths-trust">
            <ShieldCheck size={14} aria-hidden="true" />
            {t.authTrustNote}
          </p>
          {/* Role disclosure (critique clarify): register hardcodes the
              pengguna role (BE auth.py) — surfaced before signup so the
              granted level is not a surprise after. */}
          {!isLogin && <p className="auths-role-note">{t.authRegisterRoleNote}</p>}
        </div>

        {error && (
          <div id="auth-error-msg" className="auth-error" role="alert" ref={errorBannerRef}>
            {t[error]}
          </div>
        )}

        {ssoConfig.local_login_enabled && (
          <form onSubmit={handleSubmit} className="auth-form" noValidate>
          <div className="input-group">
            <FloatingTextInput
              id="auth-username"
              type="text"
              label={t.authUsername}
              required
              autoComplete="username"
              autoFocus
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              externalError={Boolean(fieldErrors.username)}
              submitAttempt={submitAttempt}
              validate={(val) => {
                if (!val.trim()) return { valid: false, message: t.authErrUsernameRequired };
                if (!isLogin && val.trim().length < 3) return { valid: false };
                return { valid: true };
              }}
              aria-describedby={fieldErrors.username ? 'auth-error-msg' : undefined}
              onChange={(e) => { setUsername(e.target.value); clearField('username'); }}
              onKeyDown={handleCapsLockKey}
              onKeyUp={handleCapsLockKey}
              onBlur={clearCapsLock}
            />
            {capsLockOn && (
              <p className="auth-caps-hint" role="status">
                <AlertTriangle size={12} aria-hidden="true" />
                {t.authCapsLockOn}
              </p>
            )}
          </div>

          {!isLogin && (
            <div className="input-group">
              <FloatingTextInput
                id="auth-email"
                type="text"
                inputMode="email"
                label={t.authEmail}
                required
                autoComplete="email"
                value={email}
                externalError={Boolean(fieldErrors.email)}
                submitAttempt={submitAttempt}
                validate={(val) => {
                  if (!val.trim()) return { valid: false, message: t.authErrEmailRequired };
                  if (/\s/.test(val)) return { valid: false, message: t.authErrEmailSpace };
                  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return { valid: false, message: t.authErrEmailFormat };
                  return { valid: true };
                }}
                aria-describedby={fieldErrors.email ? 'auth-error-msg' : undefined}
                onChange={(e) => { setEmail(e.target.value.toLowerCase()); clearField('email'); }}
              />
            </div>
          )}

          <div className="input-group">
            <FloatingTextInput
              id="auth-password"
              type="password"
              label={t.authPassword}
              required
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              value={password}
              externalError={Boolean(fieldErrors.password)}
              submitAttempt={submitAttempt}
              showPasswordLabel={t.authShowPassword}
              hidePasswordLabel={t.authHidePassword}
              showStrengthBar={!isLogin}
              passwordRules={
                !isLogin
                  ? [
                      { label: t.authRuleLength, met: ruleLength },
                      { label: t.authRuleUpper, met: ruleUpper },
                      { label: t.authRuleNumber, met: ruleNumber },
                      { label: t.authRuleSymbol, met: ruleSymbol },
                    ]
                  : undefined
              }
              validate={(val) => {
                if (!val) return { valid: false, message: t.authErrPasswordRequired };
                if (!isLogin && !(val.length >= 10 && /[A-Z]/.test(val) && /\d/.test(val) && /[^A-Za-z0-9\s]/.test(val))) {
                  return { valid: false };
                }
                return { valid: true };
              }}
              aria-describedby={fieldErrors.password ? 'auth-error-msg' : undefined}
              onChange={(e) => { setPassword(e.target.value); clearField('password'); }}
              onKeyDown={handleCapsLockKey}
              onKeyUp={handleCapsLockKey}
              onBlur={clearCapsLock}
            />
            {capsLockOn && (
              <p className="auth-caps-hint" role="status">
                <AlertTriangle size={12} aria-hidden="true" />
                {t.authCapsLockOn}
              </p>
            )}
          </div>

          {!isLogin && (
            <div className="input-group">
              <FloatingTextInput
                id="auth-confirm"
                type="password"
                label={t.authConfirm}
                required
                autoComplete="new-password"
                value={confirmPassword}
                externalError={Boolean(fieldErrors.confirmPassword)}
                submitAttempt={submitAttempt}
                showPasswordLabel={t.authShowPassword}
                hidePasswordLabel={t.authHidePassword}
                validate={(val) => {
                  if (!val) return { valid: false, message: t.authErrConfirmRequired };
                  if (val !== password) return { valid: false, message: t.authErrMismatch };
                  return { valid: true };
                }}
                aria-describedby={fieldErrors.confirmPassword ? 'auth-error-msg' : undefined}
                onChange={(e) => { setConfirmPassword(e.target.value); clearField('confirmPassword'); }}
                onKeyDown={handleCapsLockKey}
                onKeyUp={handleCapsLockKey}
                onBlur={clearCapsLock}
              />
            </div>
          )}

          {/* aria-disabled instead of disabled (critique P2): a truly
              disabled button drops focus to <body> mid-submit; the
              handler guard keeps double-submit protection. The orb
              replaces the icon while loading — size 20, theme pinned
              dark because light-theme particles vanish on the blue face
              (KG-wash precedent). The hidden status region announces the
              transition; button-text swaps alone are not reliably read.
              Single-class auth-button (critique P2 2026-10-06): the extra
              btn-primary leaked its :hover lift+glow while this button is
              aria-disabled (its guard checks :disabled only); .auth-button
              carries the full primary treatment, resting glow included.
              Do not re-add it. */}
          <button
            type="submit"
            aria-disabled={loading}
            className="auth-button"
          >
            {loading ? (
              <LoadingOrb inline size={20} state="connecting" theme="dark" />
            ) : (
              isLogin ? <LogIn size={18} /> : <UserPlus size={18} />
            )}
            {loading ? t.authProcessing : (isLogin ? t.authSignIn : t.authSignUp)}
          </button>
          <span className="visually-hidden" role="status">
            {loading ? t.authProcessing : ''}
          </span>
        </form>
        )}

        {/* Passkey rollout stub (2026-10-09 plan decision 2), QUIETED
            (critique polish 2026-10-13): the disabled button was an
            unselectable option — control chrome promising an action that
            cannot happen, dimmed to 2.87:1 text. The roadmap signal
            survives as a plain status line under the divider (key icon +
            coming-soon copy, non-interactive, full secondary contrast).
            Isolated block for DevOps to replace when the real passkey
            flow lands; t.authPasskey is parked unused until then. */}
        {isLogin && (
          <div className="auths-passkey">
            {ssoConfig.local_login_enabled && (
              <div className="auths-divider" role="separator">
                <span>{t.authOrLoginWith}</span>
              </div>
            )}
            {ssoConfig.sso_enabled ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
                {savedAccounts.length > 0 ? (
                  <div
                    style={{
                      border: '1px solid var(--border-color, rgba(148,163,184,0.35))',
                      borderRadius: '12px',
                      background: 'var(--bg-card, #ffffff)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '8px 12px',
                        fontSize: '0.73rem',
                        fontWeight: 650,
                        color: 'var(--text-secondary, #64748b)',
                        borderBottom: '1px solid var(--border-color, rgba(148,163,184,0.22))',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <ShieldCheck size={14} style={{ color: '#2563eb' }} />
                      <span>
                        {ssoConfig.sso_provider_name}
                        {ssoConfig.sso_dev_mock ? ' (Dev Mock)' : ''}
                      </span>
                    </div>

                    {savedAccounts.map((acct, idx) => {
                      const initial = (acct.display_name || acct.email || '?').charAt(0).toUpperCase();
                      const isBusy = signingInEmail === acct.email;
                      return (
                        <div
                          key={acct.email}
                          role="button"
                          tabIndex={0}
                          onClick={() => void handleSavedAccountClick(acct)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void handleSavedAccountClick(acct);
                            }
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '10px 12px',
                            cursor: isBusy ? 'wait' : 'pointer',
                            borderBottom: '1px solid var(--border-color, rgba(148,163,184,0.18))',
                            textAlign: 'left',
                            transition: 'background-color 120ms ease',
                          }}
                        >
                          <div
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '999px',
                              background: 'rgba(37, 99, 235, 0.12)',
                              color: '#2563eb',
                              fontWeight: 700,
                              fontSize: '0.84rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            {isBusy ? <Loader2 size={15} className="animate-spin" /> : initial}
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                              <span
                                style={{
                                  fontWeight: 650,
                                  fontSize: '0.84rem',
                                  color: 'var(--text-primary, #0f172a)',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {acct.display_name}
                              </span>
                              {idx === 0 && (
                                <span
                                  style={{
                                    fontSize: '0.66rem',
                                    fontWeight: 600,
                                    padding: '1px 6px',
                                    borderRadius: '999px',
                                    background: 'rgba(37, 99, 235, 0.1)',
                                    color: '#2563eb',
                                    flexShrink: 0,
                                  }}
                                >
                                  Last used
                                </span>
                              )}
                            </div>
                            <div
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--text-secondary, #64748b)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {acct.email}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleRemoveSavedAccount(e, acct.email)}
                            title="Forget account from this device"
                            aria-label={`Remove ${acct.email}`}
                            style={{
                              background: 'transparent',
                              border: 'none',
                              padding: '4px',
                              cursor: 'pointer',
                              color: 'var(--text-secondary, #94a3b8)',
                              display: 'inline-flex',
                              alignItems: 'center',
                            }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={handleAddNewAccountClick}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '6px',
                        padding: '9px 12px',
                        border: 'none',
                        background: 'transparent',
                        color: '#2563eb',
                        fontWeight: 600,
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                      }}
                    >
                      <Plus size={14} />
                      <span>Add new account</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleSsoClick}
                    style={{
                      width: '100%',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '8px',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-color, rgba(148,163,184,0.35))',
                      background: 'var(--bg-card, #ffffff)',
                      color: 'var(--text-primary, #0f172a)',
                      fontWeight: 650,
                      fontSize: '0.88rem',
                      cursor: 'pointer',
                    }}
                  >
                    <ShieldCheck size={17} style={{ color: '#2563eb' }} />
                    <span>
                      Sign in with {ssoConfig.sso_provider_name}
                      {ssoConfig.sso_dev_mock ? ' (Dev Mock)' : ''}
                    </span>
                  </button>
                )}

                {mockError && !mockOpen && (
                  <div style={{ fontSize: '0.76rem', color: '#dc2626', fontWeight: 500, textAlign: 'left' }}>
                    {mockError}
                  </div>
                )}

                {ssoConfig.sso_dev_mock && mockOpen && (
                  <form
                    onSubmit={(e) => void handleDevMockSubmit(e)}
                    style={{
                      padding: '12px',
                      borderRadius: '10px',
                      border: '1px dashed rgba(37, 99, 235, 0.45)',
                      background: 'rgba(37, 99, 235, 0.04)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', fontWeight: 650, color: '#2563eb' }}>
                      Dev Mock SSO ({ssoConfig.allowed_domains.map((d) => `@${d}`).join(', ')})
                    </div>
                    <input
                      type="email"
                      required
                      placeholder="user@lintasarta.co.id"
                      value={mockEmail}
                      onChange={(e) => setMockEmail(e.target.value)}
                      style={{
                        padding: '7px 10px',
                        borderRadius: '7px',
                        border: '1px solid var(--border-color, #cbd5e1)',
                        background: 'var(--bg-card, #fff)',
                        color: 'inherit',
                        fontSize: '0.82rem',
                      }}
                    />
                    <input
                      type="text"
                      placeholder="Display name (optional)"
                      value={mockName}
                      onChange={(e) => setMockName(e.target.value)}
                      style={{
                        padding: '7px 10px',
                        borderRadius: '7px',
                        border: '1px solid var(--border-color, #cbd5e1)',
                        background: 'var(--bg-card, #fff)',
                        color: 'inherit',
                        fontSize: '0.82rem',
                      }}
                    />
                    <input
                      type="text"
                      placeholder="IdP group claim (optional, e.g. Legal-Admins)"
                      value={mockGroup}
                      onChange={(e) => setMockGroup(e.target.value)}
                      style={{
                        padding: '7px 10px',
                        borderRadius: '7px',
                        border: '1px solid var(--border-color, #cbd5e1)',
                        background: 'var(--bg-card, #fff)',
                        color: 'inherit',
                        fontSize: '0.82rem',
                      }}
                    />
                    {mockError && (
                      <div style={{ fontSize: '0.76rem', color: '#dc2626', fontWeight: 500 }}>
                        {mockError}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={mockLoading || !mockEmail.trim()}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '7px',
                        border: 'none',
                        background: '#2563eb',
                        color: '#fff',
                        fontWeight: 600,
                        fontSize: '0.82rem',
                        cursor: mockLoading ? 'wait' : 'pointer',
                      }}
                    >
                      {mockLoading ? 'Signing in...' : 'Continue with Mock SSO'}
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <p className="auths-passkey-hint">
                <KeyRound size={12} aria-hidden="true" />
                {t.authPasskeySoon}
              </p>
            )}
          </div>
        )}

        {/* Minimal footer (Wise): demoted secondary actions. The forgot and
            contact lines stay static text, NOT links (2026-10-06 user
            decision — no SMTP or administrator contact configured; the
            parked plans/2026-10-05-forgot-password.md owns the future link
            target). Parent-company credit kept per the owner decision of
            2026-10-06, static English in both locales (2026-09-30
            convention). */}
        <div className="auths-foot">
          {isLogin && <p className="auth-contact-note">{t.authForgotNote}</p>}
          <p className="auth-contact-note">{t.authContactNote}</p>
          <span className="auths-credit">{t.authCredit}</span>
          <div className="auth-toggle auth-toggle--tight">
            {/* Critique clarify (2026-10-13): authBackLanding, not
                authBack — logged-out "/" renders the marketing
                LandingPage, not an "ikhtisar". authBack stays verbatim
                for the frozen legacy page (fingerprint contract). */}
            <Link to="/" className="auth-back-link">
              {t.authBackLanding}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
