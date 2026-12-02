import { ShieldCheck, User, Menu, Code } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useLocation, useNavigate } from 'react-router-dom';
import { useStrings } from '../i18n';
import { useAdminHeaderAction } from '../context/AdminHeaderContext';

interface TopBarProps {
  /** Mobile (≤767px): opens the off-canvas drawer */
  onMenu?: () => void;
}

const ADMIN_CRUMB_LABELS: Record<string, string> = {
  '/admin': 'Overview',
  '/admin/users': 'Users & Roles',
  '/admin/audit': 'Audit & Compliance',
  '/admin/taxonomy': 'Taxonomy & KG Rules',
  '/taxonomy': 'Taxonomy & KG Rules',
};

export default function TopBar({ onMenu }: TopBarProps) {
  const { user } = useAuth();
  const t = useStrings();
  const navigate = useNavigate();
  const location = useLocation();
  const { headerAction } = useAdminHeaderAction();

  const adminCrumb = ADMIN_CRUMB_LABELS[location.pathname];

  const getRoleIcon = () => {
    const role = user?.role?.toLowerCase() || '';
    if (role === 'dewa') return <Code size={14} className="role-icon" aria-hidden="true" />;
    if (role === 'admin' || role === 'sekretaris perusahaan') return <ShieldCheck size={14} className="role-icon" aria-hidden="true" />;
    return <User size={14} className="role-icon" aria-hidden="true" />;
  };

  return (
    <div className="topbar">
      <div className="topbar-left">
        {onMenu && (
          <button type="button" className="menu-btn" onClick={onMenu} aria-label={t.openNav}>
            <Menu size={20} aria-hidden="true" />
          </button>
        )}
        {adminCrumb && (
          <nav className="adm-topbar-left" aria-label="Breadcrumb">
            <span className="adm-breadcrumb-root">Admin</span>
            <span className="adm-breadcrumb-sep" aria-hidden="true">/</span>
            <span className="adm-breadcrumb-current">{adminCrumb}</span>
          </nav>
        )}
      </div>

      <div className="topbar-right" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {adminCrumb && headerAction}
        <button
          type="button"
          className="topbar-user-pill"
          onClick={() => navigate('/account')}
          title={t.goToAccount}
          aria-label={t.goToAccount}
        >
          <div className="avatar-small" aria-hidden="true">
            {user?.username ? user.username.charAt(0).toUpperCase() : 'U'}
          </div>
          <div className="topbar-role-badge">
            {getRoleIcon()}
            <span>{user?.role?.toLowerCase() === 'dewa' ? 'Developer' : (user?.role || t.fallbackRole)}</span>
          </div>
        </button>
      </div>
    </div>
  );
}
