import type { ButtonHTMLAttributes, RefObject } from 'react';

export interface NotificationTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  anchorRef: RefObject<HTMLButtonElement | null>;
}

/**
 * Live CTA button exposing `anchorRef` for MorphGhostLayer.
 * Never hides while toasts are open and plays a tactile scale(0.96 -> 1) press.
 */
export function NotificationTrigger({
  anchorRef,
  className = '',
  children,
  ...rest
}: NotificationTriggerProps) {
  return (
    <button
      ref={anchorRef}
      type="button"
      className={`notif-trigger-press ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  );
}
