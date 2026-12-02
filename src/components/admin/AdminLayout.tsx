import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { X } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { useStrings, type Msg } from '../../i18n';
import { ConfirmDialog, type ConfirmState } from '../ConfirmDialog';
import '../../styles/admin-shell.css';

export interface StatusDoc {
  id: number;
  judul: string;
  nomor: string;
  jenis: string;
  klasifikasi: string;
}

export interface DashboardData {
  total_documents: number;
  klasifikasi_counts: Record<string, number>;
  jenis_counts: Record<string, number>;
  status_docs: Record<string, StatusDoc[]>;
  recent_audit_logs: unknown[];
}

export interface Exclusion {
  id: number;
  entity_name: string;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface ManagedUser {
  id: string;
  username: string;
  email: string;
  role: string;
  email_verified: boolean;
  created_at: string | null;
  last_login_at: string | null;
  sso_provider?: string | null;
}

export interface AdminOutletContext {
  data: DashboardData | null;
  exclusions: Exclusion[];
  managedUsers: ManagedUser[];
  loading: boolean;
  loadError: boolean;
  exclusionsError: boolean;
  usersError: boolean;
  isExactAdmin: boolean;
  isAdminRole: boolean;
  actorLevel: number;
  refreshAll: () => Promise<void>;
  setExclusions: React.Dispatch<React.SetStateAction<Exclusion[]>>;
  setManagedUsers: React.Dispatch<React.SetStateAction<ManagedUser[]>>;
  pushToast: (kind: 'success' | 'error', message: Msg | string) => void;
  requestConfirm: (state: ConfirmState) => void;
}

const ROLE_LEVELS: Record<string, number> = {
  pengguna: 1,
  manajer: 2,
  direktur: 3,
  admin: 4,
  'sekretaris perusahaan': 5,
  'insinyur ti': 6,
  dewa: 7,
};

const AdminContext = createContext<AdminOutletContext | null>(null);

export function useAdminContext(): AdminOutletContext {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdminContext must be used inside AdminLayout');
  return ctx;
}

export default function AdminLayout() {
  const { user } = useAuth();
  const tr = useStrings();
  const roleLower = (user?.role || '').toLowerCase();
  const isExactAdmin = roleLower === 'admin';
  const isAdminRole = ['admin', 'dewa'].includes(roleLower);
  const actorLevel = ROLE_LEVELS[roleLower] ?? 1;

  const [data, setData] = useState<DashboardData | null>(null);
  const [exclusions, setExclusions] = useState<Exclusion[]>([]);
  const [managedUsers, setManagedUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [exclusionsError, setExclusionsError] = useState(false);
  const [usersError, setUsersError] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const toastIdRef = useRef(0);
  const [toasts, setToasts] = useState<{ id: number; kind: 'success' | 'error'; text: string }[]>([]);

  const dismissToast = useCallback((id: number) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const pushToast = useCallback((kind: 'success' | 'error', message: Msg | string) => {
    const id = ++toastIdRef.current;
    let text: string;
    if (typeof message === 'string') {
      text = message;
    } else if ('text' in message) {
      text = message.text;
    } else {
      text = String(tr[message.key] || message.key).replace(/\{(\w+)\}/g, (_, k) =>
        String((message.params || {})[k] ?? ''),
      );
    }
    setToasts(prev => [...prev, { id, kind, text }]);
    if (kind === 'success') {
      window.setTimeout(() => dismissToast(id), 6000);
    }
  }, [dismissToast, tr]);

  const runFetch = useCallback(async () => {
    const [dashRes, excRes, usersRes] = await Promise.all([
      api.get('/api/admin/dashboard').catch(() => null),
      api.get('/api/admin/kg-exclusions').catch(() => null),
      isAdminRole
        ? api.get('/api/admin/users').catch(() => null)
        : Promise.resolve(undefined),
    ]);

    if (dashRes) {
      setData(dashRes.data);
      setLoadError(false);
    } else {
      setLoadError(true);
    }

    if (excRes) {
      setExclusions(excRes.data.exclusions || []);
      setExclusionsError(false);
    } else {
      setExclusionsError(true);
    }

    if (isAdminRole) {
      if (usersRes) {
        setManagedUsers(usersRes.data.users || []);
        setUsersError(false);
      } else {
        setUsersError(true);
      }
    }
  }, [isAdminRole]);

  useEffect(() => {
    (async () => {
      try {
        await runFetch();
      } finally {
        setLoading(false);
      }
    })();
  }, [runFetch]);

  const value: AdminOutletContext = {
    data,
    exclusions,
    managedUsers,
    loading,
    loadError,
    exclusionsError,
    usersError,
    isExactAdmin,
    isAdminRole,
    actorLevel,
    refreshAll: runFetch,
    setExclusions,
    setManagedUsers,
    pushToast,
    requestConfirm: setConfirmState,
  };

  return (
    <AdminContext.Provider value={value}>
      <div className="adm-canvas">
        <Outlet />
      </div>

      {confirmState && (
        <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />
      )}

      {toasts.length > 0 && (
        <div className="adm-toast-region" role="region" aria-label="Notifications">
          {toasts.map(toast => (
            <div key={toast.id} className={`adm-toast adm-toast--${toast.kind}`}>
              <span>{toast.text}</span>
              <button
                type="button"
                className="adm-icon-btn"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                style={{ width: 24, height: 24 }}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </AdminContext.Provider>
  );
}
