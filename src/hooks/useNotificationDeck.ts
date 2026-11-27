import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { DeckState, MorphGhost, ToastItem, ToastKind } from '../components/notifications/types';

const DEFAULT_DURATION_MS = 4500;
const DEDUP_WINDOW_MS = 1500;
const MULTI_DISMISS_MS = 220;
const OFFSCREEN_DISMISS_MS = 200;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-reduce-motion') === 'true') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function isInViewport(rect: DOMRect): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.bottom > 0 &&
    rect.top < window.innerHeight &&
    rect.right > 0 &&
    rect.left < window.innerWidth
  );
}

export interface PushToastOptions {
  kind?: ToastKind;
  title: string;
  description?: string;
  avatar?: ReactNode;
  durationMs?: number;
  anchorEl?: HTMLElement | null;
}

export function useNotificationDeck(scrollLimit = 4) {
  const [state, setState] = useState<DeckState>({
    items: [],
    isExpanded: false,
    isScrollableActive: false,
    isPaused: false,
    hasUnseenTop: false,
    scrollLimit,
  });
  const [ghosts, setGhosts] = useState<MorphGhost[]>([]);
  const [recentToasts, setRecentToasts] = useState<ToastItem[]>([]);

  const deckListRef = useRef<HTMLDivElement | null>(null);
  const defaultAnchorRef = useRef<HTMLElement | null>(null);
  const stateRef = useRef(state);
  const hoverRef = useRef(false);
  const focusRef = useRef(false);
  const idCounterRef = useRef(0);
  const exitTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const timers = exitTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const syncPaused = useCallback((expanded: boolean) => {
    const nextPaused = expanded || hoverRef.current || focusRef.current;
    setState((prev) => (prev.isPaused === nextPaused ? prev : { ...prev, isPaused: nextPaused }));
  }, []);

  const setHovered = useCallback((hovered: boolean) => {
    hoverRef.current = hovered;
    syncPaused(stateRef.current.isExpanded);
  }, [syncPaused]);

  const setFocused = useCallback((focused: boolean) => {
    focusRef.current = focused;
    syncPaused(stateRef.current.isExpanded);
  }, [syncPaused]);

  const registerAnchor = useCallback((el: HTMLElement | null) => {
    defaultAnchorRef.current = el;
  }, []);

  const setScrollableActive = useCallback((active: boolean) => {
    setState((prev) => (prev.isScrollableActive === active ? prev : { ...prev, isScrollableActive: active }));
  }, []);

  const setHasUnseenTop = useCallback((unseen: boolean) => {
    setState((prev) => (prev.hasUnseenTop === unseen ? prev : { ...prev, hasUnseenTop: unseen }));
  }, []);

  const expand = useCallback(() => {
    setState((prev) => {
      if (prev.isExpanded || prev.items.length === 0) return prev;
      return {
        ...prev,
        isExpanded: true,
        isScrollableActive: prefersReducedMotion(),
        isPaused: true,
      };
    });
  }, []);

  const collapse = useCallback(() => {
    if (deckListRef.current) {
      deckListRef.current.scrollTop = 0;
    }
    setState((prev) => {
      if (!prev.isExpanded) return prev;
      return {
        ...prev,
        isExpanded: false,
        isScrollableActive: false,
        hasUnseenTop: false,
        isPaused: hoverRef.current || focusRef.current,
      };
    });
  }, []);

  const removeGhost = useCallback((ghostId: string) => {
    setGhosts((prev) => prev.filter((g) => g.id !== ghostId));
  }, []);

  const finalizeRemove = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    ids.forEach((id) => {
      const t = exitTimersRef.current.get(id);
      if (t !== undefined) {
        window.clearTimeout(t);
        exitTimersRef.current.delete(id);
      }
    });
    setState((prev) => {
      const remaining = prev.items.filter((item) => !idSet.has(item.id));
      const stillExpanded = remaining.length > 0 ? prev.isExpanded : false;
      return {
        ...prev,
        items: remaining,
        isExpanded: stillExpanded,
        isScrollableActive: stillExpanded ? prev.isScrollableActive : false,
        hasUnseenTop: remaining.length > 0 ? prev.hasUnseenTop : false,
        isPaused: stillExpanded || hoverRef.current || focusRef.current,
      };
    });
  }, []);

  const resolveFrontCardRect = useCallback((): DOMRect | null => {
    const listEl = deckListRef.current;
    if (!listEl) return null;
    const front =
      listEl.querySelector<HTMLElement>('.notif-toast-slot--idx-0 .notif-toast-card') ??
      listEl.querySelector<HTMLElement>('.notif-toast-card');
    if (front) return front.getBoundingClientRect();
    const listRect = listEl.getBoundingClientRect();
    if (listRect.width <= 0) return null;
    return new DOMRect(listRect.left, listRect.top, listRect.width, 64);
  }, []);

  const dismissToast = useCallback((id: string) => {
    const current = stateRef.current;
    const target = current.items.find((item) => item.id === id);
    if (!target || target.status === 'exiting') return;

    const activeItems = current.items.filter((item) => item.status !== 'exiting');
    const isLastItem = activeItems.length <= 1;

    if (isLastItem) {
      const anchorEl = target.anchorEl ?? defaultAnchorRef.current;
      const anchorRect = anchorEl ? anchorEl.getBoundingClientRect() : null;
      const fromRect = resolveFrontCardRect();

      if (!prefersReducedMotion() && fromRect && anchorRect && isInViewport(anchorRect)) {
        const ghostId = `ghost-exit-${++idCounterRef.current}`;
        finalizeRemove([id]);
        setGhosts((prev) => [
          ...prev,
          {
            id: ghostId,
            direction: 'exit',
            kind: target.kind,
            title: target.title,
            description: target.description,
            fromRect,
            toRect: anchorRect,
            onComplete: () => removeGhost(ghostId),
          },
        ]);
        return;
      }

      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) => (item.id === id ? { ...item, status: 'exiting' } : item)),
      }));
      const timer = window.setTimeout(() => finalizeRemove([id]), OFFSCREEN_DISMISS_MS);
      exitTimersRef.current.set(id, timer);
      return;
    }

    // Multi-item dismiss: collapse row in place over 220ms
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, status: 'exiting' } : item)),
    }));
    const timer = window.setTimeout(() => finalizeRemove([id]), MULTI_DISMISS_MS);
    exitTimersRef.current.set(id, timer);
  }, [finalizeRemove, removeGhost, resolveFrontCardRect]);

  const clearAll = useCallback(() => {
    const current = stateRef.current;
    if (current.items.length === 0) return;

    const frontItem = current.items[0];
    const anchorEl = frontItem?.anchorEl ?? defaultAnchorRef.current;
    const anchorRect = anchorEl ? anchorEl.getBoundingClientRect() : null;
    const fromRect = resolveFrontCardRect();
    const allIds = current.items.map((i) => i.id);

    if (!prefersReducedMotion() && fromRect && anchorRect && isInViewport(anchorRect)) {
      const ghostId = `ghost-clear-${++idCounterRef.current}`;
      finalizeRemove(allIds);
      setGhosts((prev) => [
        ...prev,
        {
          id: ghostId,
          direction: 'exit',
          kind: frontItem.kind,
          title: frontItem.title,
          description: frontItem.description,
          fromRect,
          toRect: anchorRect,
          onComplete: () => removeGhost(ghostId),
        },
      ]);
      return;
    }

    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) => ({ ...item, status: 'exiting' })),
    }));
    window.setTimeout(() => finalizeRemove(allIds), OFFSCREEN_DISMISS_MS);
  }, [finalizeRemove, removeGhost, resolveFrontCardRect]);

  const pushToast = useCallback((opts: PushToastOptions) => {
    const now = Date.now();
    const kind = opts.kind ?? 'info';
    const totalMs = opts.durationMs ?? DEFAULT_DURATION_MS;
    const current = stateRef.current;

    // Burst deduplication within 1500ms
    const duplicate = current.items.find(
      (item) =>
        item.status !== 'exiting' &&
        item.kind === kind &&
        item.title === opts.title &&
        (item.description ?? '') === (opts.description ?? '') &&
        now - item.createdAt <= DEDUP_WINDOW_MS,
    );

    if (duplicate) {
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === duplicate.id
            ? {
                ...item,
                count: (item.count ?? 1) + 1,
                createdAt: now,
                totalMs,
                remainingMs: totalMs,
              }
            : item,
        ),
      }));
      return;
    }

    const newItem: ToastItem = {
      id: `toast-${now}-${++idCounterRef.current}`,
      kind,
      title: opts.title,
      description: opts.description,
      avatar: opts.avatar,
      createdAt: now,
      totalMs,
      remainingMs: totalMs,
      status: 'idle',
      anchorEl: opts.anchorEl ?? defaultAnchorRef.current,
    };

    setRecentToasts((prev) => [newItem, ...prev].slice(0, 25));

    const listEl = deckListRef.current;
    const isScrolledDown = current.isExpanded && !!listEl && listEl.scrollTop > 16;

    if (isScrolledDown) {
      setState((prev) => ({
        ...prev,
        items: [newItem, ...prev.items],
        hasUnseenTop: true,
      }));
      return;
    }

    const anchorEl = opts.anchorEl ?? defaultAnchorRef.current;
    const fromRect = anchorEl ? anchorEl.getBoundingClientRect() : null;

    if (!prefersReducedMotion() && fromRect && isInViewport(fromRect) && listEl) {
      const listRect = listEl.getBoundingClientRect();
      const targetWidth = listRect.width > 0 ? listRect.width : Math.min(380, window.innerWidth - 48);
      const slot0 = listEl.querySelector<HTMLElement>('.notif-toast-slot--idx-0');
      const slot0Rect = slot0?.getBoundingClientRect();
      const toRect = slot0Rect && slot0Rect.width > 0
        ? slot0Rect
        : new DOMRect(listRect.left, listRect.top, targetWidth, 64);

      const ghostId = `ghost-enter-${++idCounterRef.current}`;
      setGhosts((prev) => [
        ...prev,
        {
          id: ghostId,
          direction: 'enter',
          kind,
          title: opts.title,
          description: opts.description,
          fromRect,
          toRect,
          anchorLabel: anchorEl?.textContent?.trim() || undefined,
          onComplete: () => {
            removeGhost(ghostId);
            setState((prev) => ({
              ...prev,
              items: [newItem, ...prev.items],
            }));
          },
        },
      ]);
      return;
    }

    setState((prev) => ({
      ...prev,
      items: [newItem, ...prev.items],
    }));
  }, [removeGhost]);

  // Pausable timer engine: decrement remainingMs every 100ms only when unpaused
  useEffect(() => {
    if (state.isPaused || state.items.length === 0) return;
    const hasIdle = state.items.some((item) => item.status === 'idle');
    if (!hasIdle) return;

    const interval = window.setInterval(() => {
      const expiredIds: string[] = [];
      setState((prev) => {
        if (prev.isPaused) return prev;
        let changed = false;
        const nextItems = prev.items.map((item) => {
          if (item.status !== 'idle') return item;
          changed = true;
          const nextRemaining = Math.max(0, item.remainingMs - 100);
          if (nextRemaining <= 0) {
            expiredIds.push(item.id);
          }
          return { ...item, remainingMs: nextRemaining };
        });
        return changed ? { ...prev, items: nextItems } : prev;
      });

      if (expiredIds.length > 0) {
        window.setTimeout(() => {
          expiredIds.forEach((id) => dismissToast(id));
        }, 0);
      }
    }, 100);

    return () => window.clearInterval(interval);
  }, [state.isPaused, state.items, dismissToast]);

  const clearRecentToasts = useCallback(() => {
    setRecentToasts([]);
  }, []);

  return {
    state,
    ghosts,
    recentToasts,
    deckListRef,
    pushToast,
    dismissToast,
    clearAll,
    clearRecentToasts,
    expand,
    collapse,
    setHovered,
    setFocused,
    setScrollableActive,
    setHasUnseenTop,
    registerAnchor,
  };
}
