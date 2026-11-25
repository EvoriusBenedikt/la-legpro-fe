import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { EngineHandlers, EngineLabels, EngineStep } from './engine';

interface TutorialOverlayProps {
  steps: EngineStep[];
  labels: EngineLabels;
  handlers: EngineHandlers;
}

interface PaddedRect {
  top: number;
  left: number;
  width: number;
  height: number;
  radius: number;
  centerX: number;
}

const SPOTLIGHT_PAD = 6;
const TOOLTIP_GAP = 14;
const CARD_WIDTH = 340;
const EXIT_DURATION_MS = 180;

function getHeaderBottom(): number {
  const topbar = document.querySelector<HTMLElement>('.ph-topbar');
  if (!topbar) return 0;
  const r = topbar.getBoundingClientRect();
  return r.height > 0 ? Math.max(0, r.bottom) : 0;
}

function findScrollContainer(el: Element): HTMLElement | null {
  let node: HTMLElement | null = el.parentElement;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const oy = style.overflowY;
    if ((oy === 'auto' || oy === 'scroll') && node.scrollHeight > node.clientHeight + 2) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function isFixedOrSticky(el: Element, stopAt: Element | null = null): boolean {
  let node: Element | null = el;
  while (node && node !== document.documentElement && node !== stopAt) {
    const pos = window.getComputedStyle(node).position;
    if (pos === 'fixed' || pos === 'sticky') return true;
    node = node.parentElement;
  }
  return false;
}

function isFixedToViewport(el: Element): boolean {
  let node: Element | null = el;
  while (node && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    if (style.position === 'fixed') return true;
    // Sticky header (.ph-topbar) stays pinned to viewport top; sticky sidebars inside grid wrappers may scroll out
    if (style.position === 'sticky' && node.classList.contains('ph-topbar')) return true;
    node = node.parentElement;
  }
  return false;
}

function needsSafeZoneScroll(el: Element): boolean {
  if (isFixedToViewport(el)) return false;
  const rect = el.getBoundingClientRect();
  const container = findScrollContainer(el);
  const headerBottom = getHeaderBottom();
  const winSafeTop = headerBottom + 24;
  const winSafeBottom = window.innerHeight - 24;
  const winAvail = Math.max(120, window.innerHeight - headerBottom);

  // Check if element is outside the window safe zone
  const outsideWindow =
    rect.height > winAvail
      ? rect.top < winSafeTop || rect.top > winSafeTop + 100
      : rect.top < winSafeTop || rect.bottom > winSafeBottom;
  if (outsideWindow) return true;

  // Also check if element is clipped inside its scrollable container
  if (container && !isFixedOrSticky(el, container)) {
    const cRect = container.getBoundingClientRect();
    if (rect.top < cRect.top + 8 || rect.bottom > cRect.bottom - 8) {
      return true;
    }
  }
  return false;
}

function waitScrollSettle(target: HTMLElement | Window): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(cleanup, 450);
    function cleanup() {
      window.clearTimeout(timer);
      target.removeEventListener('scrollend', cleanup);
      resolve();
    }
    target.addEventListener('scrollend', cleanup, { once: true });
  });
}

async function scrollTargetIntoSafeZone(el: Element): Promise<void> {
  const container = findScrollContainer(el);
  const headerBottom = getHeaderBottom();

  const reduceMotion =
    document.documentElement.getAttribute('data-reduce-motion') === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior: ScrollBehavior = reduceMotion ? 'auto' : 'smooth';

  // 1. Scroll inner scrollable container first if the target is clipped inside it
  if (container && !isFixedOrSticky(el, container)) {
    const rect = el.getBoundingClientRect();
    const cRect = container.getBoundingClientRect();
    if (rect.top < cRect.top + 8 || rect.bottom > cRect.bottom - 8) {
      const cAvail = Math.max(80, cRect.height - 32);
      const delta =
        rect.height > cAvail
          ? rect.top - (cRect.top + 16)
          : rect.top - (cRect.top + 16) - (cAvail - rect.height) / 2;
      container.scrollTo({
        top: Math.max(0, container.scrollTop + delta),
        behavior,
      });
      if (!reduceMotion) {
        await waitScrollSettle(container);
      }
    }
  }

  // 2. Always ensure the target is inside the window viewport safe zone too
  const rectAfter = el.getBoundingClientRect();
  const winSafeTop = headerBottom + 24;
  const winSafeBottom = window.innerHeight - 24;
  const winAvail = Math.max(120, window.innerHeight - headerBottom);
  const needsWindowScroll =
    rectAfter.height > winAvail
      ? rectAfter.top < winSafeTop || rectAfter.top > winSafeTop + 100
      : rectAfter.top < winSafeTop || rectAfter.bottom > winSafeBottom;

  if (needsWindowScroll) {
    const idealTop =
      rectAfter.height > winAvail
        ? window.scrollY + rectAfter.top - winSafeTop
        : window.scrollY + rectAfter.top - headerBottom - (winAvail - rectAfter.height) / 2;
    const clampedTop = Math.max(0, idealTop);
    if (Math.abs(window.scrollY - clampedTop) > 2) {
      window.scrollTo({ top: clampedTop, behavior });
      if (!reduceMotion) {
        await waitScrollSettle(window);
      }
    }
  }
}

function isElementVisible(el: Element): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return el.getClientRects().length > 0;
}

function resolveTarget(target?: string): Element | undefined {
  if (!target) return undefined;
  const el = document.querySelector(`[data-tour="${CSS.escape(target)}"]`);
  if (!el || !isElementVisible(el)) return undefined;
  return el;
}

export default function TutorialOverlay({ steps, labels, handlers }: TutorialOverlayProps) {
  const maskId = useId();
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const repoTimerRef = useRef<number | null>(null);

  const resolved = useMemo(() => {
    const out: { meta: EngineStep; element?: Element }[] = [];
    for (const step of steps) {
      if (!step.target) {
        out.push({ meta: step });
        continue;
      }
      const el = resolveTarget(step.target);
      if (el) out.push({ meta: step, element: el });
    }
    return out;
  }, [steps]);

  const [stepIndex, setStepIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [phase, setPhase] = useState<'entering' | 'open' | 'exiting'>('entering');
  const [isRepositioning, setIsRepositioning] = useState(false);
  const [isScrollingStep, setIsScrollingStep] = useState(false);
  const [paddedRect, setPaddedRect] = useState<PaddedRect | null>(null);
  const [cardHeight, setCardHeight] = useState(210);
  const [viewport, setViewport] = useState(() => ({
    w: typeof document !== 'undefined' ? document.documentElement.clientWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  useEffect(() => {
    if (resolved.length === 0) {
      handlers.onDone();
    }
  }, [resolved.length, handlers]);

  // Double-RAF mount entrance so browser paints entering frame before transitioning
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        setPhase('open');
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
      if (repoTimerRef.current) window.clearTimeout(repoTimerRef.current);
    };
  }, []);

  const current = resolved[stepIndex];

  const measureTarget = useCallback(() => {
    setViewport({
      w: document.documentElement.clientWidth || window.innerWidth,
      h: window.innerHeight,
    });
    if (cardRef.current) {
      setCardHeight(cardRef.current.offsetHeight || 210);
    }
    const el = current?.element;
    if (!el) {
      setPaddedRect(null);
      return;
    }
    const raw = el.getBoundingClientRect();
    const computedRadius = parseFloat(window.getComputedStyle(el).borderRadius);
    const radius = Number.isFinite(computedRadius) && computedRadius > 0 ? computedRadius + 2 : 10;
    setPaddedRect({
      top: raw.top - SPOTLIGHT_PAD,
      left: raw.left - SPOTLIGHT_PAD,
      width: raw.width + SPOTLIGHT_PAD * 2,
      height: raw.height + SPOTLIGHT_PAD * 2,
      radius,
      centerX: raw.left + raw.width / 2,
    });
  }, [current]);

  // Sequence step transition: hide tooltip -> scroll into safe zone -> measure settled rect -> show
  useLayoutEffect(() => {
    let cancelled = false;
    const el = current?.element;
    if (el && needsSafeZoneScroll(el)) {
      setIsScrollingStep(true);
      void scrollTargetIntoSafeZone(el).then(() => {
        if (cancelled) return;
        setIsScrollingStep(false);
        measureTarget();
        titleRef.current?.focus({ preventScroll: true });
      });
    } else {
      setIsScrollingStep(false);
      measureTarget();
      titleRef.current?.focus({ preventScroll: true });
    }
    return () => {
      cancelled = true;
    };
  }, [current, stepIndex, measureTarget]);

  // Pause transitions during scroll/resize so spotlight stays glued to target
  useEffect(() => {
    const onViewportMove = () => {
      setIsRepositioning(true);
      measureTarget();
      if (repoTimerRef.current) window.clearTimeout(repoTimerRef.current);
      repoTimerRef.current = window.setTimeout(() => setIsRepositioning(false), 100);
    };
    window.addEventListener('scroll', onViewportMove, true);
    window.addEventListener('resize', onViewportMove);
    return () => {
      window.removeEventListener('scroll', onViewportMove, true);
      window.removeEventListener('resize', onViewportMove);
    };
  }, [measureTarget]);

  const finishWithExit = useCallback(
    (cb: () => void) => {
      if (phase === 'exiting') return;
      setPhase('exiting');
      exitTimerRef.current = window.setTimeout(() => {
        cb();
      }, EXIT_DURATION_MS);
    },
    [phase],
  );

  const goNext = useCallback(() => {
    if (phase === 'exiting') return;
    if (stepIndex >= resolved.length - 1) {
      finishWithExit(handlers.onDone);
      return;
    }
    setDirection(1);
    setStepIndex((i) => i + 1);
  }, [phase, stepIndex, resolved.length, finishWithExit, handlers.onDone]);

  const goBack = useCallback(() => {
    if (phase === 'exiting' || stepIndex === 0) return;
    setDirection(-1);
    setStepIndex((i) => i - 1);
  }, [phase, stepIndex]);

  // Escape key closes/skips current tour
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        finishWithExit(handlers.onSkipCurrent);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finishWithExit, handlers.onSkipCurrent]);

  // Action step listener on target element
  useEffect(() => {
    const el = current?.element;
    if (!current || current.meta.kind !== 'action' || !el) return;
    const onTargetClick = () => {
      handlers.onActionClick?.();
      if (stepIndex >= resolved.length - 1) {
        finishWithExit(handlers.onDone);
      } else {
        setDirection(1);
        setStepIndex((i) => i + 1);
      }
    };
    el.addEventListener('click', onTargetClick, { once: true });
    return () => el.removeEventListener('click', onTargetClick);
  }, [current, stepIndex, resolved.length, handlers, finishWithExit]);

  if (!current || resolved.length === 0) return null;

  const EDGE_MARGIN = 16;
  const effectiveCardW = Math.min(CARD_WIDTH, viewport.w - EDGE_MARGIN * 2);
  let cardX = Math.max(EDGE_MARGIN, (viewport.w - effectiveCardW) / 2);
  let cardY = Math.max(EDGE_MARGIN, (viewport.h - cardHeight) / 2);
  let caretSide: 'top' | 'bottom' | 'none' = 'none';
  let caretOffset = effectiveCardW / 2;

  if (paddedRect) {
    cardX = Math.min(
      Math.max(paddedRect.centerX - effectiveCardW / 2, EDGE_MARGIN),
      viewport.w - effectiveCardW - EDGE_MARGIN,
    );
    const targetVisibleVertically = paddedRect.top + paddedRect.height > 0 && paddedRect.top < viewport.h;
    const spaceBelow = viewport.h - (paddedRect.top + paddedRect.height + TOOLTIP_GAP);
    const preferTop = current.meta.placement === 'top';
    if (targetVisibleVertically && !preferTop && spaceBelow >= cardHeight + 12 && paddedRect.top + paddedRect.height + TOOLTIP_GAP >= EDGE_MARGIN) {
      cardY = paddedRect.top + paddedRect.height + TOOLTIP_GAP;
      caretSide = 'top';
    } else if (targetVisibleVertically && paddedRect.top - TOOLTIP_GAP - cardHeight >= EDGE_MARGIN && paddedRect.top <= viewport.h) {
      cardY = paddedRect.top - TOOLTIP_GAP - cardHeight;
      caretSide = 'bottom';
    } else {
      // Target fills most of the viewport vertically (or is off-screen): dock cleanly near bottom with no floating caret
      cardY = Math.max(EDGE_MARGIN, viewport.h - cardHeight - 24);
      caretSide = 'none';
    }
    cardY = Math.min(Math.max(cardY, EDGE_MARGIN), Math.max(EDGE_MARGIN, viewport.h - cardHeight - EDGE_MARGIN));
    caretOffset = Math.min(Math.max(paddedRect.centerX - cardX, 20), effectiveCardW - 20);
  }

  const isLast = stepIndex >= resolved.length - 1;
  const progressPct = ((stepIndex + 1) / resolved.length) * 100;

  return createPortal(
    <div
      className={`tour-portal${phase === 'open' ? ' is-open' : ''}${isRepositioning ? ' is-repositioning' : ''}`}
      role="presentation"
    >
      {/* Dimmed scrim using SVG mask cutout (avoids backdrop-blur + box-shadow trap) */}
      <svg className="tour-scrim" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {paddedRect && (
              <rect
                className="tour-scrim-cutout"
                x={paddedRect.left}
                y={paddedRect.top}
                width={paddedRect.width}
                height={paddedRect.height}
                rx={paddedRect.radius}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(15, 23, 42, 0.56)"
          mask={`url(#${maskId})`}
        />
      </svg>

      {/* Click blockers strictly OUTSIDE paddedRect so the highlighted target is 100% clickable */}
      {paddedRect ? (
        <>
          <div
            aria-hidden="true"
            className="tour-blocker"
            style={{ top: 0, left: 0, right: 0, height: Math.max(0, paddedRect.top) }}
          />
          <div
            aria-hidden="true"
            className="tour-blocker"
            style={{
              top: Math.max(0, paddedRect.top),
              left: 0,
              width: Math.max(0, paddedRect.left),
              height: paddedRect.height,
            }}
          />
          <div
            aria-hidden="true"
            className="tour-blocker"
            style={{
              top: Math.max(0, paddedRect.top),
              left: paddedRect.left + paddedRect.width,
              right: 0,
              height: paddedRect.height,
            }}
          />
          <div
            aria-hidden="true"
            className="tour-blocker"
            style={{
              top: paddedRect.top + paddedRect.height,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          />
        </>
      ) : (
        <div aria-hidden="true" className="tour-blocker" style={{ inset: 0 }} />
      )}

      {/* Dedicated Spotlight Ring + Breathing Pulse */}
      {paddedRect && (
        <div
          aria-hidden="true"
          className="tour-spotlight-ring animate-spotlight-pulse"
          style={{
            top: paddedRect.top,
            left: paddedRect.left,
            width: paddedRect.width,
            height: paddedRect.height,
            borderRadius: paddedRect.radius,
          }}
        />
      )}

      {/* Single Mounted Follow-Through Tooltip Card */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-live="polite"
        aria-labelledby={`tour-title-${maskId}`}
        className={`tour-popover${phase === 'open' && !isScrollingStep ? ' is-open' : ''}`}
        style={{
          width: effectiveCardW,
          transform: `translate3d(${cardX}px, ${cardY}px, 0) scale(${phase === 'open' && !isScrollingStep ? 1 : 0.96})`,
        }}
      >
        {caretSide !== 'none' && (
          <span
            aria-hidden="true"
            className={`tour-caret tour-caret--${caretSide}`}
            style={{ left: caretOffset }}
          />
        )}

        {/* Flush 3px progress hairline inside its own overflow-hidden wrapper */}
        <div className="tour-progress-track" aria-hidden="true">
          <div className="tour-progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <button
          type="button"
          className="tour-close-btn"
          aria-label={labels.closeAria}
          onClick={() => finishWithExit(handlers.onSkipCurrent)}
        >
          <X size={15} aria-hidden="true" />
        </button>

        <div
          key={stepIndex}
          className={direction >= 0 ? 'animate-tour-next' : 'animate-tour-back'}
        >
          <h3 id={`tour-title-${maskId}`} ref={titleRef} tabIndex={-1} className="tour-title">
            {current.meta.title}
          </h3>
          <p className="tour-body">{current.meta.body}</p>
          {current.meta.kind === 'action' && (
            <p className="tour-action-hint">{current.meta.actionHint || labels.actionHint}</p>
          )}
        </div>

        <div className="tour-footer">
          <div className="tour-footer-meta">
            <span className="tour-counter">
              {stepIndex + 1} / {resolved.length}
            </span>
            {resolved.length <= 10 && (
              <span className="tour-dots" aria-hidden="true">
                {resolved.map((_, idx) => (
                  <span key={idx} className={`tour-dot${idx === stepIndex ? ' is-active' : ''}`} />
                ))}
              </span>
            )}
            <button
              type="button"
              className="tour-skip-all-btn"
              onClick={() => finishWithExit(handlers.onSkipAll)}
            >
              {labels.skipAll}
            </button>
          </div>

          <div className="tour-nav-btns">
            {stepIndex > 0 && (
              <button type="button" className="tour-btn tour-btn--prev" onClick={goBack}>
                {labels.prev}
              </button>
            )}
            {current.meta.kind !== 'action' && (
              <button type="button" className="tour-btn tour-btn--next" onClick={goNext}>
                {isLast ? labels.done : labels.next}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
