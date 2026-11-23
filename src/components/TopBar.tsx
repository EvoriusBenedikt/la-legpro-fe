import { ShieldCheck, User, Menu, Code } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useNavigate } from 'react-router-dom';
import { useStrings } from '../i18n';

interface TopBarProps {
  /** Mobile (≤767px): opens the off-canvas drawer */
  onMenu?: () => void;
}

export default function TopBar({ onMenu }: TopBarProps) {
  const { user } = useAuth();
  const t = useStrings();
  const navigate = useNavigate();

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
        {/* Page chip removed 2026-10-12 (user decision): the sidebar's
            active-row highlight already marks the current page, so the
            chip was a duplicate orientation cue. */}
      </div>

      <div className="topbar-right">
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
