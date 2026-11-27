import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, UserPlus } from 'lucide-react';
import type { MorphGhost, ToastKind } from './types';

function GhostIcon({ kind }: { kind: ToastKind }) {
  if (kind === 'success') return <CheckCircle2 size={16} aria-hidden="true" />;
  if (kind === 'error') return <AlertTriangle size={16} aria-hidden="true" />;
  if (kind === 'warning') return <ShieldAlert size={16} aria-hidden="true" />;
  if (kind === 'invite') return <UserPlus size={16} aria-hidden="true" />;
  return <Info size={16} aria-hidden="true" />;
}

function GhostFlight({ ghost }: { ghost: MorphGhost }) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const completedRef = useRef(false);

  useLayoutEffect(() => {
    const el = nodeRef.current;
    if (!el) return;

    const finishOnce = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      ghost.onComplete();
    };

    const { fromRect, toRect, direction } = ghost;
    const isEnter = direction === 'enter';
    const duration = isEnter ? 430 : 340;
    const easing = isEnter
      ? 'cubic-bezier(0.22, 1.15, 0.36, 1)'
      : 'cubic-bezier(0.4, 0, 0.2, 1)';

    const mainAnim = el.animate(
      [
        {
          transform: `translate3d(${fromRect.left}px, ${fromRect.top}px, 0)`,
          width: `${fromRect.width}px`,
          height: `${fromRect.height}px`,
          borderRadius: isEnter ? '9999px' : '12px',
          opacity: 1,
        },
        {
          transform: `translate3d(${toRect.left}px, ${toRect.top}px, 0)`,
          width: `${toRect.width}px`,
          height: `${toRect.height}px`,
          borderRadius: isEnter ? '12px' : '9999px',
          opacity: isEnter ? 1 : 0.72,
        },
      ],
      { duration, easing, fill: 'forwards' },
    );

    if (labelRef.current) {
      labelRef.current.animate(
        isEnter ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 0 }, { opacity: 1 }],
        {
          duration: isEnter ? 100 : 120,
          delay: isEnter ? 0 : 200,
          easing: 'ease-out',
          fill: 'forwards',
        },
      );
    }

    if (previewRef.current) {
      previewRef.current.animate(
        isEnter
          ? [
              { opacity: 0, transform: 'translateY(4px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ]
          : [
              { opacity: 1, transform: 'translateY(0)' },
              { opacity: 0, transform: 'translateY(2px)' },
            ],
        {
          duration: isEnter ? 140 : 110,
          delay: isEnter ? 140 : 0,
          easing: 'ease-out',
          fill: 'forwards',
        },
      );
    }

    mainAnim.onfinish = finishOnce;
    mainAnim.oncancel = finishOnce;

    // Safety cleanup in case WAAPI callback is skipped on tab switch
    const safety = window.setTimeout(finishOnce, duration + 90);
    return () => {
      window.clearTimeout(safety);
      mainAnim.cancel();
    };
  }, [ghost]);

  return (
    <div
      ref={nodeRef}
      className={`notif-ghost-node notif-ghost-node--${ghost.kind}`}
      aria-hidden="true"
    >
      {ghost.anchorLabel && (
        <span
          ref={labelRef}
          className="notif-ghost-btn-label"
          style={{ opacity: ghost.direction === 'enter' ? 1 : 0 }}
        >
          {ghost.anchorLabel}
        </span>
      )}
      <div
        ref={previewRef}
        className="notif-ghost-preview"
        style={{ opacity: ghost.direction === 'enter' ? 0 : 1 }}
      >
        <span className="notif-ghost-avatar">
          <GhostIcon kind={ghost.kind} />
        </span>
        <div className="notif-ghost-copy">
          <span className="notif-ghost-title">{ghost.title}</span>
          {ghost.description && <span className="notif-ghost-desc">{ghost.description}</span>}
        </div>
      </div>
    </div>
  );
}

export interface MorphGhostLayerProps {
  ghosts: MorphGhost[];
}

/**
 * Dedicated fixed overlay outside the scrollable deck container so FLIP
 * button-morph ghosts never clip against overflow-y: auto.
 */
export function MorphGhostLayer({ ghosts }: MorphGhostLayerProps) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="notif-ghost-layer" aria-hidden="true">
      {ghosts.map((ghost) => (
        <GhostFlight key={ghost.id} ghost={ghost} />
      ))}
    </div>,
    document.body,
  );
}
