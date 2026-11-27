import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import api, { isHttpError } from '../services/api';
import { saveSsoAccount } from '../services/ssoAccounts';
import { useAuth } from '../hooks/useAuth';
import { useStrings } from '../i18n';
import LoadingOrb from './LoadingOrb';

/**
 * Handles the OIDC redirect back from `/api/auth/sso/callback?code=<one-time-code>`
 * (or `?error=<reason>`), swaps the 30-second single-use code for the local JWT,
 * and signs the user into AuthContext.
 */
export default function SsoCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useAuth();
  const t = useStrings();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const errParam = searchParams.get('error');
    const code = searchParams.get('code');

    if (errParam) {
      setErrorMsg(errParam);
      return;
    }
    if (!code) {
      setErrorMsg(t.ssoMissingCode);
      return;
    }

    let cancelled = false;
    api.post('/api/auth/sso/exchange', { code })
      .then((res) => {
        if (cancelled) return;
        const { access_token, user } = res.data || {};
        if (!access_token || !user) {
          setErrorMsg(t.ssoInvalidResponse);
          return;
        }
        saveSsoAccount({
          email: user.email || user.username,
          display_name: user.display_name || user.username,
          role: user.role,
          provider: 'oidc',
        });
        login(access_token, user);
        navigate('/', { replace: true });
      })
      .catch((err) => {
        if (cancelled) return;
        const detail = isHttpError(err) ? err.response.data?.detail : null;
        setErrorMsg(detail || t.ssoFailedDefault);
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, login, navigate, t.ssoMissingCode, t.ssoInvalidResponse, t.ssoFailedDefault]);

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: 'var(--bg-base, #f8fafc)',
      }}
    >
      <div
        role={errorMsg ? 'alert' : 'status'}
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '28px 24px',
          borderRadius: '16px',
          background: 'var(--bg-card, #ffffff)',
          border: '1px solid var(--border-color, rgba(148,163,184,0.25))',
          boxShadow: '0 12px 32px rgba(15, 23, 42, 0.08)',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '14px',
        }}
      >
        {errorMsg ? (
          <>
            <AlertTriangle size={32} aria-hidden="true" style={{ color: 'var(--danger-text, #dc2626)' }} />
            <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary, #0f172a)' }}>
              {t.ssoFailedTitle}
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary, #475569)', lineHeight: 1.5 }}>
              {errorMsg}
            </p>
            <Link
              to="/login"
              className="btn btn-primary"
              style={{ marginTop: '6px', textDecoration: 'none' }}
            >
              {t.ssoBackToLogin}
            </Link>
          </>
        ) : (
          <>
            <LoadingOrb inline size={32} state="connecting" />
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 650, fontSize: '1rem', color: 'var(--text-primary)' }}>
              <ShieldCheck size={18} aria-hidden="true" style={{ color: 'var(--accent-color, #2563eb)' }} />
              {t.ssoCompleting}
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary, #64748b)' }}>
              {t.ssoPreparing}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
