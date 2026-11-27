import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { prefersReducedMotion } from './useNotificationDeck';

export interface UsePanelMorphOptions {
  open: boolean;
  onClose: () => void;
  triggerRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLElement | null>;
  overlayRef?: RefObject<HTMLElement | null>;
  borderRadius?: string;
}

/**
 * FLIP button-morph choreography for floating panels/dialogs (`SettingsDialog`,
 * `NotificationDock`): expands from the live trigger button rect on open and
 * shrinks all the way back into the trigger button on close — even if
 * interrupted mid-flight by rapid clicks. Skips FLIP under reduced motion.
 */
export function usePanelMorph({
  open,
  onClose,
  triggerRef,
  panelRef,
  overlayRef,
  borderRadius = '14px',
}: UsePanelMorphOptions) {
  const [isClosing, setIsClosing] = useState(false);
  const isClosingRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const enterAnimRef = useRef<Animation | null>(null);
  const overlayEnterAnimRef = useRef<Animation | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
      enterAnimRef.current?.cancel();
      overlayEnterAnimRef.current?.cancel();
    };
  }, []);

  // Enter FLIP morph — runs only when `open` transitions to true
  useLayoutEffect(() => {
    if (!open || isClosingRef.current) return;
    if (prefersReducedMotion()) return;

    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!panel || !trigger) return;

    const fromRect = trigger.getBoundingClientRect();
    const toRect = panel.getBoundingClientRect();
    if (fromRect.width <= 0 || toRect.width <= 0 || toRect.height <= 0) return;

    const dx = fromRect.left - toRect.left;
    const dy = fromRect.top - toRect.top;
    const sx = Math.max(0.01, fromRect.width / toRect.width);
    const sy = Math.max(0.01, fromRect.height / toRect.height);

    panel.style.transformOrigin = 'top left';

    const panelAnim = panel.animate(
      [
        {
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
          borderRadius: '999px',
          opacity: 0.4,
        },
        {
          transform: 'translate3d(0, 0, 0) scale(1, 1)',
          borderRadius,
          opacity: 1,
        },
      ],
      {
        duration: 380,
        easing: 'cubic-bezier(0.22, 1.12, 0.36, 1)',
      },
    );
    enterAnimRef.current = panelAnim;

    const overlay = overlayRef?.current;
    const overlayAnim = overlay?.animate(
      [{ opacity: 0 }, { opacity: 1 }],
      { duration: 220, easing: 'ease-out' },
    );
    overlayEnterAnimRef.current = overlayAnim ?? null;

    panelAnim.onfinish = () => {
      if (enterAnimRef.current === panelAnim) enterAnimRef.current = null;
    };
    panelAnim.oncancel = () => {
      if (enterAnimRef.current === panelAnim) enterAnimRef.current = null;
    };

    return () => {
      panelAnim.cancel();
      overlayAnim?.cancel();
      if (enterAnimRef.current === panelAnim) enterAnimRef.current = null;
      if (overlayEnterAnimRef.current === overlayAnim) overlayEnterAnimRef.current = null;
    };
  }, [open, panelRef, triggerRef, overlayRef, borderRadius]);

  const close = useCallback(() => {
    if (!open || isClosingRef.current) return;

    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (prefersReducedMotion() || !panel || !trigger) {
      onCloseRef.current();
      return;
    }

    // Snapshot current mid-flight style before cancelling an active enter animation
    const computed = window.getComputedStyle(panel);
    const startTransform = computed.transform && computed.transform !== 'none'
      ? computed.transform
      : 'translate3d(0, 0, 0) scale(1, 1)';
    const startRadius = computed.borderRadius || borderRadius;
    const startOpacity = Number.parseFloat(computed.opacity || '1') || 1;

    enterAnimRef.current?.cancel();
    enterAnimRef.current = null;
    overlayEnterAnimRef.current?.cancel();
    overlayEnterAnimRef.current = null;

    // Measure the panel's untransformed layout rect so dx/dy/scale always land on the trigger
    const prevTransform = panel.style.transform;
    panel.style.transform = 'none';
    const baseRect = panel.getBoundingClientRect();
    panel.style.transform = prevTransform;

    const toRect = trigger.getBoundingClientRect();
    if (baseRect.width <= 0 || baseRect.height <= 0 || toRect.width <= 0) {
      onCloseRef.current();
      return;
    }

    isClosingRef.current = true;
    setIsClosing(true);

    const dx = toRect.left - baseRect.left;
    const dy = toRect.top - baseRect.top;
    const sx = Math.max(0.01, toRect.width / baseRect.width);
    const sy = Math.max(0.01, toRect.height / baseRect.height);

    panel.style.transformOrigin = 'top left';
    panel.style.pointerEvents = 'none';

    const finish = () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      isClosingRef.current = false;
      setIsClosing(false);
      onCloseRef.current();
    };

    const anim = panel.animate(
      [
        {
          offset: 0,
          transform: startTransform,
          borderRadius: startRadius,
          opacity: startOpacity,
        },
        {
          offset: 0.78,
          opacity: Math.min(startOpacity, 0.92),
        },
        {
          offset: 1,
          transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`,
          borderRadius: '999px',
          opacity: 0,
        },
      ],
      {
        duration: 300,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        fill: 'forwards',
      },
    );

    overlayRef?.current?.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      { duration: 260, easing: 'ease-out', fill: 'forwards' },
    );

    anim.onfinish = finish;
    anim.oncancel = finish;
    closeTimerRef.current = window.setTimeout(finish, 350);
  }, [open, panelRef, triggerRef, overlayRef, borderRadius]);

  return useMemo(() => ({ isClosing, close }), [isClosing, close]);
}
