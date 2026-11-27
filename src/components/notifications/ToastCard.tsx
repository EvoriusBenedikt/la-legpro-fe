import { AlertTriangle, CheckCircle2, Info, ShieldAlert, UserPlus, X } from 'lucide-react';
import { useStrings, fill } from '../../i18n';
import type { ToastItem } from './types';

export interface ToastCardProps {
  item: ToastItem;
  index: number;
  totalCount: number;
  isExpanded: boolean;
  onExpand: () => void;
  onCollapse: () => void;
  onDismiss: (id: string) => void;
}

export function ToastCard({
  item,
  index,
  totalCount,
  isExpanded,
  onExpand,
  onCollapse,
  onDismiss,
}: ToastCardProps) {
  const t = useStrings();
  const isFrontCollapsed = !isExpanded && index === 0;
  const canExpand = !isExpanded && totalCount >= 2 && index === 0;
  const hiddenExtra = totalCount - 1;

  const slotClass = isExpanded
    ? 'notif-toast-slot'
    : `notif-toast-slot notif-toast-slot--idx-${index < 3 ? index : 'hidden'}`;

  const progressRatio = item.totalMs > 0 ? Math.max(0, Math.min(1, item.remainingMs / item.totalMs)) : 0;

  const defaultAvatar =
    item.kind === 'success' ? (
      <CheckCircle2 size={16} aria-hidden="true" />
    ) : item.kind === 'error' ? (
      <AlertTriangle size={16} aria-hidden="true" />
    ) : item.kind === 'warning' ? (
      <ShieldAlert size={16} aria-hidden="true" />
    ) : item.kind === 'invite' ? (
      <UserPlus size={16} aria-hidden="true" />
    ) : (
      <Info size={16} aria-hidden="true" />
    );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (isExpanded) {
        onCollapse();
      } else if (totalCount === 1) {
        onDismiss(item.id);
      }
    } else if (canExpand && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onExpand();
    }
  };

  return (
    <div
      className={`${slotClass}${item.status === 'exiting' ? ' notif-toast-slot--exiting' : ''}`}
      aria-hidden={!isExpanded && index >= 3 ? true : undefined}
    >
      <div
        className={`notif-toast-card notif-toast-card--${item.kind}${canExpand ? ' notif-toast-card--clickable' : ''}`}
        role={item.kind === 'error' ? 'alert' : 'status'}
        aria-live={item.kind === 'error' ? 'assertive' : 'polite'}
        aria-expanded={isFrontCollapsed && totalCount >= 2 ? false : undefined}
        tabIndex={isExpanded || index === 0 ? 0 : -1}
        onClick={() => {
          if (canExpand) onExpand();
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="notif-toast-avatar" aria-hidden="true">
          {item.avatar ?? defaultAvatar}
        </span>

        <div className="notif-toast-body">
          <div className="notif-toast-title-row">
            <span className="notif-toast-title">{item.title}</span>
            {item.count && item.count > 1 && (
              <span className="notif-toast-count-badge">×{item.count}</span>
            )}
          </div>
          {item.description && <span className="notif-toast-desc">{item.description}</span>}
          {canExpand && hiddenExtra > 0 && (
            <span className="notif-toast-more-pill">
              {fill(t.notifDeckMore, { n: hiddenExtra })}
            </span>
          )}
        </div>

        <button
          type="button"
          className="notif-toast-dismiss"
          onClick={(e) => {
            e.stopPropagation();
            onDismiss(item.id);
          }}
          aria-label={t.notifDeckDismiss}
        >
          <X size={14} aria-hidden="true" />
        </button>

        {item.status === 'idle' && (
          <div className="notif-toast-progress" aria-hidden="true">
            <div
              className="notif-toast-progress-fill"
              style={{ transform: `scaleX(${progressRatio})` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
