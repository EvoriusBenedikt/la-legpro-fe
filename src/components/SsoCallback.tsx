import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ShieldCheck } from 'lucide-react';
import api, { isHttpError } from '../services/api';
import { saveSsoAccount } from '../services/ssoAccounts';
import { useAuth } from '../hooks/useAuth';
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const errParam = searchParams.get('error');
    const code = searchParams.get('code');

    if (errParam) {
      setErrorMsg(errParam);
      return;
    }
    if (!code) {
      setErrorMsg('Missing SSO exchange code. Please sign in again.');
      return;
    }

    let cancelled = false;
    api.post('/api/auth/sso/exchange', { code })
      .then((res) => {
        if (cancelled) return;
        const { access_token, user } = res.data || {};
        if (!access_token || !user) {
          setErrorMsg('Invalid SSO response from server.');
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
        setErrorMsg(detail || 'SSO sign-in failed or expired. Please try again.');
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, login, navigate]);

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: 'var(--bg-body, #f8fafc)',
      }}
    >
      <div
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
            <AlertTriangle size={32} style={{ color: '#dc2626' }} />
            <h2 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary, #0f172a)' }}>
              SSO Sign-In Failed
            </h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary, #475569)', lineHeight: 1.5 }}>
              {errorMsg}
            </p>
            <Link
              to="/login"
              style={{
                marginTop: '6px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '9px 16px',
                borderRadius: '8px',
                background: 'var(--accent-color, #2563eb)',
                color: '#ffffff',
                fontWeight: 600,
                fontSize: '0.85rem',
                textDecoration: 'none',
              }}
            >
              Back to Sign In
            </Link>
          </>
        ) : (
          <>
            <LoadingOrb inline size={32} state="connecting" />
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 650, fontSize: '1rem' }}>
              <ShieldCheck size={18} style={{ color: 'var(--accent-color, #2563eb)' }} />
              Completing Single Sign-On...
            </div>
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary, #64748b)' }}>
              Verifying your organization identity and preparing your workspace.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
