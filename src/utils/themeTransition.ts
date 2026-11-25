import { flushSync } from 'react-dom';
import { setSetting, type ThemePref } from '../settings';

let activeTransition: { skipTransition?: () => void } | null = null;
let transitionSeq = 0;

function isReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.getAttribute('data-reduce-motion') === 'true') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Apply a theme change using the View Transitions API "portal-open" radial
 * wave radiating from the clicked control, with rapid-tap cancellation,
 * reduced-motion bypass, and a smooth CSS fallback on unsupported browsers.
 */
export function applyThemeWithTransition(
  nextTheme: ThemePref,
  originEl?: HTMLElement | null,
): void {
  const seq = ++transitionSeq;

  if (activeTransition?.skipTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
      /* ignore already-finished transition */
    }
    activeTransition = null;
  }

  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => {
      ready: Promise<void>;
      finished: Promise<void>;
      skipTransition?: () => void;
    };
  };

  if (isReducedMotion() || typeof doc.startViewTransition !== 'function') {
    document.documentElement.classList.add('theme-fading');
    setSetting('theme', nextTheme);
    window.setTimeout(() => {
      if (seq === transitionSeq) {
        document.documentElement.classList.remove('theme-fading');
      }
    }, 200);
    return;
  }

  const rect = originEl?.getBoundingClientRect();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : 32;
  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  const vt = doc.startViewTransition(() => {
    flushSync(() => {
      setSetting('theme', nextTheme);
    });
  });
  activeTransition = vt;

  vt.ready
    .then(() => {
      if (seq !== transitionSeq) return;
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${maxRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 540,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)',
        },
      );
    })
    .catch(() => {
      /* view transition aborted or unsupported */
    });

  vt.finished
    .finally(() => {
      if (activeTransition === vt) {
        activeTransition = null;
      }
    });
}
