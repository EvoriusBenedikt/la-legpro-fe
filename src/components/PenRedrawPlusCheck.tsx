import { useEffect, useState } from 'react';
import './PenRedrawPlusCheck.css';

export interface PenRedrawPlusCheckProps {
  active: boolean;
  size?: number;
  className?: string;
}

/**
 * Stateful Plus <-> Checkmark icon with bidirectional `pen-redraw` morph:
 * - Idle -> Active: erases `+` strokes sequentially (150ms) and redraws `✓`
 *   with a glowing pen tip (260ms, ~410ms total).
 * - Active -> Idle: erases `✓` (150ms) and redraws `+` strokes sequentially
 *   with a glowing pen tip (260ms, ~410ms total).
 * Falls back to a 120ms opacity crossfade under reduced motion.
 */
export function PenRedrawPlusCheck({
  active,
  size = 17,
  className = '',
}: PenRedrawPlusCheckProps) {
  const [hasInteracted, setHasInteracted] = useState(false);

  useEffect(() => {
    if (!active) return;
    const raf = window.requestAnimationFrame(() => setHasInteracted(true));
    return () => window.cancelAnimationFrame(raf);
  }, [active]);

  return (
    <span
      className={`pen-redraw-stage ${className}`.trim()}
      data-active={active ? 'true' : 'false'}
      data-interacted={hasInteracted ? 'true' : 'false'}
      style={{
        width: size,
        height: size,
        ['--pen-size' as string]: size,
      }}
      aria-hidden="true"
    >
      <svg
        className="pen-redraw-svg pen-redraw-svg--plus"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path
          pathLength={1}
          d="M5 12h14"
          className="pen-redraw-stroke pen-redraw-stroke--out-1"
        />
        <path
          pathLength={1}
          d="M12 5v14"
          className="pen-redraw-stroke pen-redraw-stroke--out-2"
        />
      </svg>

      <svg
        className="pen-redraw-svg pen-redraw-svg--check"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path
          pathLength={1}
          d="M4 12.5l5.25 5.25L20 7"
          className="pen-redraw-stroke pen-redraw-stroke--in-1"
        />
      </svg>

      <span className="pen-redraw-tip-layer" aria-hidden="true">
        <span className="pen-redraw-tip pen-redraw-tip--check" />
        <span className="pen-redraw-tip pen-redraw-tip--plus-1" />
        <span className="pen-redraw-tip pen-redraw-tip--plus-2" />
      </span>
    </span>
  );
}
