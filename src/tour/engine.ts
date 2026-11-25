import { driver, type AllowedButtons, type DriveStep, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import type { TourKind, TourPlacement } from './types';

export interface EngineStep {
  target?: string;
  title: string;
  body: string;
  kind: TourKind;
  placement?: TourPlacement;
  actionHint?: string;
}

export interface EngineLabels {
  next: string;
  prev: string;
  done: string;
  skipAll: string;
  closeAria: string;
  actionHint: string;
}

export interface EngineHandlers {
  onDone: () => void;
  onSkipCurrent: () => void;
  onSkipAll: () => void;
  onActionClick?: () => void;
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

/** Runs a guided tour via driver.js. Returns a cleanup/destroy function. */
export function runTour(
  steps: EngineStep[],
  labels: EngineLabels,
  handlers: EngineHandlers,
): () => void {
  const resolved: { meta: EngineStep; element?: Element }[] = [];
  for (const step of steps) {
    if (!step.target) {
      resolved.push({ meta: step });
      continue;
    }
    const el = resolveTarget(step.target);
    if (el) {
      resolved.push({ meta: step, element: el });
    }
  }

  if (resolved.length === 0) {
    handlers.onDone();
    return () => {};
  }

  let settled = false;
  let cleanupAction: (() => void) | null = null;
  let driverInstance: Driver | null = null;

  const reduceMotion =
    document.documentElement.getAttribute('data-reduce-motion') === 'true' ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const driveSteps: DriveStep[] = resolved.map((entry, idx) => {
    const showButtons: AllowedButtons[] =
      entry.meta.kind === 'action'
        ? idx > 0
          ? ['previous', 'close']
          : ['close']
        : idx > 0
          ? ['previous', 'next', 'close']
          : ['next', 'close'];

    return {
      ...(entry.element ? { element: entry.element } : {}),
      popover: {
        title: entry.meta.title,
        description: entry.meta.body,
        side: entry.meta.placement,
        showButtons,
        disableButtons: idx === 0 ? ['previous'] : [],
      },
    };
  });

  driverInstance = driver({
    steps: driveSteps,
    animate: !reduceMotion,
    allowClose: true,
    overlayClickBehavior: 'none',
    disableActiveInteraction: false,
    focus: 'none',
    popoverClass: 'legpro-tour-popover',
    showProgress: true,
    progressText: '{{current}} / {{total}}',
    nextBtnText: labels.next,
    prevBtnText: labels.prev,
    doneBtnText: labels.done,
    closeBtnLabel: labels.closeAria,
    onPopoverRender: (popover, opts) => {
      popover.wrapper.setAttribute('aria-live', 'polite');
      popover.title.setAttribute('tabindex', '-1');

      const idx = opts.index ?? 0;
      const meta = resolved[idx]?.meta;
      if (meta?.kind === 'action') {
        const hint = document.createElement('p');
        hint.className = 'tour-action-hint';
        hint.textContent = labels.actionHint;
        popover.description.insertAdjacentElement('afterend', hint);
      }

      if (!popover.footer.querySelector('.tour-skip-all-btn')) {
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.className = 'tour-skip-all-btn';
        skipBtn.textContent = labels.skipAll;
        skipBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (settled) return;
          settled = true;
          cleanupAction?.();
          cleanupAction = null;
          driverInstance?.destroy();
          handlers.onSkipAll();
        });
        popover.footer.insertBefore(skipBtn, popover.footerButtons);
      }
    },
    onHighlighted: (el, _step, opts) => {
      cleanupAction?.();
      cleanupAction = null;

      opts.state.popover?.title.focus({ preventScroll: true });

      const idx = opts.index ?? 0;
      const meta = resolved[idx]?.meta;
      if (meta?.kind !== 'action' || !el) return;

      const onTargetClick = () => {
        cleanupAction?.();
        cleanupAction = null;
        handlers.onActionClick?.();
        if (settled) return;
        if (idx >= resolved.length - 1) {
          settled = true;
          driverInstance?.destroy();
          handlers.onDone();
        } else {
          driverInstance?.moveNext();
        }
      };

      el.addEventListener('click', onTargetClick, { once: true });
      cleanupAction = () => el.removeEventListener('click', onTargetClick);
    },
    onDestroyed: (_el, _step, opts) => {
      cleanupAction?.();
      cleanupAction = null;
      if (settled) return;
      settled = true;
      if (opts.reason === 'done') {
        handlers.onDone();
      } else if (opts.reason === 'escape' || opts.reason === 'close') {
        handlers.onSkipCurrent();
      }
    },
  });

  driverInstance.drive(0);

  return () => {
    settled = true;
    cleanupAction?.();
    cleanupAction = null;
    driverInstance?.destroy();
  };
}
