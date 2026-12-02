import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, KeyRound, LogOut, Users } from 'lucide-react';
import api from '../../services/api';
import { apiErrorMsg } from '../../apiErrors';
import { useAuth } from '../../hooks/useAuth';
import { useAdminHeaderAction } from '../../context/AdminHeaderContext';
import { useAdminContext, type ManagedUser } from './AdminLayout';
import {
  AdminEmptyState, AdminPagination, AdminTableSkeleton, FilterToolbar, RelativeTime,
  RoleControl, formatRoleLabel, type RoleOption,
} from './AdminPrimitives';

const ROLE_LEVELS: Record<string, number> = {
  pengguna: 1,
  manajer: 2,
  direktur: 3,
  admin: 4,
  'sekretaris perusahaan': 5,
  'insinyur ti': 6,
  dewa: 7,
};

const ALL_ROLE_OPTIONS: RoleOption[] = [
  { value: 'pengguna', label: 'User' },
  { value: 'manajer', label: 'Manager' },
  { value: 'direktur', label: 'Director' },
  { value: 'admin', label: 'Admin' },
  { value: 'sekretaris perusahaan', label: 'Corporate Secretary' },
  { value: 'insinyur ti', label: 'IT Engineer' },
];

const initialsOf = (name: string) => {
  const clean = (name || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
};

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const {
    managedUsers, loading, usersError, actorLevel, setManagedUsers, pushToast, requestConfirm,
  } = useAdminContext();
  const { setHeaderAction } = useAdminHeaderAction();

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [busyRoleUserId, setBusyRoleUserId] = useState<string | null>(null);
  const [tempPwdInfo, setTempPwdInfo] = useState<{ username: string; pwd: string } | null>(null);

  const editableOptions = useMemo(
    () => ALL_ROLE_OPTIONS.filter(o => (ROLE_LEVELS[o.value] ?? 1) < actorLevel),
    [actorLevel],
  );

  // Single memoized client pipeline: filter BEFORE paginating (Sharp Edge #2)
  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return managedUsers.filter(u => {
      if (roleFilter && u.role.toLowerCase() !== roleFilter.toLowerCase()) return false;
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q)
      );
    });
  }, [managedUsers, search, roleFilter]);

  const pagedUsers = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredUsers.slice(start, start + pageSize);
  }, [filteredUsers, page, pageSize]);

  const exportCsv = useCallback(() => {
    const cols = ['id', 'username', 'email', 'role', 'created_at', 'last_login_at'];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [
      cols.join(','),
      ...filteredUsers.map(u => cols.map(c => esc(u[c as keyof ManagedUser])).join(',')),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'users.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    pushToast('success', 'Users CSV exported');
  }, [filteredUsers, pushToast]);

  useEffect(() => {
    setHeaderAction(
      <button
        type="button"
        className="adm-btn adm-btn--primary"
        onClick={exportCsv}
        disabled={filteredUsers.length === 0}
      >
        <Download size={14} aria-hidden="true" />
        Export CSV
      </button>,
    );
    return () => setHeaderAction(null);
  }, [exportCsv, filteredUsers.length, setHeaderAction]);

  // No optimistic mutation: show spinner, commit only on 200 (Sharp Edge #3)
  const handleRoleChange = async (target: ManagedUser, nextRole: string) => {
    setBusyRoleUserId(target.id);
    try {
      await api.patch(`/api/admin/users/${target.id}/role`, { role: nextRole });
      setManagedUsers(prev => prev.map(u => (u.id === target.id ? { ...u, role: nextRole } : u)));
      pushToast('success', `Updated ${target.username} to ${formatRoleLabel(nextRole)}`);
    } catch (err) {
      pushToast('error', apiErrorMsg(err, 'errUnexpected'));
    } finally {
      setBusyRoleUserId(null);
    }
  };

  const handleForceLogout = (target: ManagedUser) => {
    requestConfirm({
      title: { text: 'Force Logout User' },
      body: { text: `Revoke all active sessions for ${target.username}?` },
      confirmLabel: { text: 'Force Logout' },
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          await api.post(`/api/admin/users/${target.id}/force-logout`);
          pushToast('success', `Revoked active sessions for ${target.username}`);
        } catch (err) {
          pushToast('error', apiErrorMsg(err, 'errUnexpected'));
        }
      },
    });
  };

  const handleResetPassword = (target: ManagedUser) => {
    requestConfirm({
      title: { text: 'Reset User Password' },
      body: { text: `Generate a one-time temporary password for ${target.username}?` },
      confirmLabel: { text: 'Reset Password' },
      confirmTone: 'danger',
      onConfirm: async () => {
        try {
          const res = await api.post(`/api/admin/users/${target.id}/reset-password`);
          if (res.data?.temporary_password) {
            setTempPwdInfo({ username: target.username, pwd: res.data.temporary_password });
          }
          pushToast('success', `Password reset for ${target.username}`);
        } catch (err) {
          pushToast('error', apiErrorMsg(err, 'errUnexpected'));
        }
      },
    });
  };

  const hasActiveFilters = Boolean(search.trim() || roleFilter);

  return (
    <section className="adm-card" aria-labelledby="adm-users-title">
      <div className="adm-card-head">
        <div className="adm-card-title-group">
          <h2 className="adm-card-title" id="adm-users-title">
            <Users size={17} color="#2563eb" aria-hidden="true" />
            Users &amp; Roles
          </h2>
          <p className="adm-card-subtitle">Manage account permissions and active sessions</p>
        </div>
        <span className="adm-badge adm-badge--slate adm-tabular">
          {filteredUsers.length} users
        </span>
      </div>

      {tempPwdInfo && (
        <div
          style={{
            margin: '14px 22px 0',
            padding: '12px 14px',
            borderRadius: 12,
            background: '#fffbeb',
            border: '1px solid #fde68a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 13,
            color: '#92400e',
          }}
        >
          <span>
            Temporary password for <strong>{tempPwdInfo.username}</strong>:{' '}
            <code style={{ background: '#ffffff', padding: '2px 6px', borderRadius: 6 }}>{tempPwdInfo.pwd}</code>
          </span>
          <button type="button" className="adm-btn" style={{ height: 28 }} onClick={() => setTempPwdInfo(null)}>
            Dismiss
          </button>
        </div>
      )}

      <FilterToolbar
        hasActiveFilters={hasActiveFilters}
        onReset={() => { setSearch(''); setRoleFilter(''); setPage(1); }}
      >
        <input
          type="text"
          className="adm-input adm-input--search"
          placeholder="Search username or email..."
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(1); }}
          aria-label="Search users"
        />
        <select
          className="adm-select"
          value={roleFilter}
          onChange={e => { setRoleFilter(e.target.value); setPage(1); }}
          aria-label="Filter by role"
        >
          <option value="">All Roles</option>
          {ALL_ROLE_OPTIONS.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </FilterToolbar>

      {usersError ? (
        <AdminEmptyState
          icon={<Users size={20} />}
          title="Unable to load users"
          guidance="Check your admin permissions or try refreshing the page."
        />
      ) : loading ? (
        <AdminTableSkeleton cols={5} rows={6} />
      ) : filteredUsers.length === 0 ? (
        <AdminEmptyState
          icon={<Users size={20} />}
          title="No matching users"
          guidance="No accounts match your current search or role filter."
          onClear={hasActiveFilters ? () => { setSearch(''); setRoleFilter(''); setPage(1); } : undefined}
        />
      ) : (
        <>
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Registered</th>
                  <th>Last login</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {pagedUsers.map(u => {
                  const isSelf = currentUser?.id === u.id;
                  const targetLevel = ROLE_LEVELS[(u.role || '').toLowerCase()] ?? 1;
                  const canEditRole = !isSelf && targetLevel < actorLevel;
                  return (
                    <tr key={u.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 9999,
                              background: 'rgba(239, 246, 255, 0.9)',
                              color: '#1d4ed8',
                              fontWeight: 600,
                              fontSize: 12,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                            aria-hidden="true"
                          >
                            {initialsOf(u.username)}
                          </div>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#0f172a' }}>
                              <span>{u.username}</span>
                              {isSelf && (
                                <span className="adm-badge adm-badge--blue" style={{ fontSize: 11, padding: '1px 7px' }}>
                                  You
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 12.5, color: '#64748b' }}>
                              {u.email || '—'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <RoleControl
                          role={u.role}
                          editable={canEditRole}
                          options={editableOptions}
                          busy={busyRoleUserId === u.id}
                          onChange={(nextRole) => handleRoleChange(u, nextRole)}
                        />
                      </td>
                      <td><RelativeTime iso={u.created_at} /></td>
                      <td><RelativeTime iso={u.last_login_at} /></td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          <button
                            type="button"
                            className="adm-icon-btn"
                            title="Reset password"
                            aria-label={`Reset password for ${u.username}`}
                            disabled={isSelf}
                            onClick={() => handleResetPassword(u)}
                          >
                            <KeyRound size={15} />
                          </button>
                          <button
                            type="button"
                            className="adm-icon-btn adm-icon-btn--danger"
                            title="Force logout all devices"
                            aria-label={`Force logout ${u.username}`}
                            disabled={isSelf}
                            onClick={() => handleForceLogout(u)}
                          >
                            <LogOut size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <AdminPagination
            page={page}
            pageSize={pageSize}
            total={filteredUsers.length}
            onPageChange={setPage}
            onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
          />
        </>
      )}
    </section>
  );
}
