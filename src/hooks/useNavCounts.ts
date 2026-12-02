/* Live sidebar badge counts (2026-10-11 sidebar redesign + Admin telemetry pills).
   Only numbers the backend can vouch for; any fetch failure yields null and
   the badge hides — the sidebar never shows a fabricated numeral. */
import { useEffect, useState } from 'react';
import api from '../services/api';
import { useAuth } from './useAuth';
import { getRoleLevel } from '../navConfig';

export interface NavCounts {
  pending: number | null;
  users: number | null;
  audit: number | null;
}

export function useNavCounts(): NavCounts {
  const { user } = useAuth();
  const roleLower = (user?.role || '').toLowerCase();
  const level = user?.role ? getRoleLevel(user.role) : 1;
  const needPending = level >= 5;
  const needUsers = roleLower === 'admin' || roleLower === 'dewa';
  const needAudit = roleLower === 'admin' || roleLower === 'sekretaris perusahaan' || roleLower === 'dewa';

  const [pending, setPending] = useState<number | null>(null);
  const [users, setUsers] = useState<number | null>(null);
  const [audit, setAudit] = useState<number | null>(null);

  useEffect(() => {
    if (!needPending && !needUsers && !needAudit) return;
    let alive = true;

    const load = () => {
      if (needPending) {
        api.get('/api/repository/pending')
          .then((res) => {
            if (!alive) return;
            const d = res.data;
            const list = Array.isArray(d) ? d : Array.isArray(d?.documents) ? d.documents : null;
            setPending(list ? list.length : null);
          })
          .catch(() => { if (alive) setPending(null); });
      }
      if (needUsers) {
        api.get('/api/admin/users')
          .then((res) => {
            if (!alive) return;
            const list = res.data?.users;
            setUsers(Array.isArray(list) ? list.length : null);
          })
          .catch(() => { if (alive) setUsers(null); });
      }
      if (needAudit) {
        api.get('/api/admin/audit-logs', { params: { page: 1, page_size: 1 } })
          .then((res) => {
            if (!alive) return;
            const total = res.data?.total;
            setAudit(typeof total === 'number' ? total : null);
          })
          .catch(() => { if (alive) setAudit(null); });
      }
    };

    load();
    const id = window.setInterval(load, 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [needPending, needUsers, needAudit]);

  return {
    pending: needPending ? pending : null,
    users: needUsers ? users : null,
    audit: needAudit ? audit : null,
  };
}
