import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export interface PopoverPosition {
  top: number;
  left: number;
  placement: 'bottom' | 'top';
}

export interface PopoverState {
  recIds: string[];
  activeIdx: number;
  isPinned: boolean;
  position: PopoverPosition;
}

const HOVER_OPEN_DELAY_MS = 250;
const HOVER_CLOSE_DELAY_MS = 200;

export function computeClausePopoverPosition(
  groupElements: HTMLElement[],
  popoverWidth = 320,
  popoverEstimatedHeight = 290
): PopoverPosition {
  const firstRect = groupElements[0].getBoundingClientRect();
  const lastRect = groupElements[groupElements.length - 1].getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 12;

  const spaceBelow = vh - lastRect.bottom;
  const placement: 'bottom' | 'top' =
    spaceBelow < popoverEstimatedHeight + margin && firstRect.top > popoverEstimatedHeight + margin
      ? 'top'
      : 'bottom';

  const top =
    placement === 'bottom'
      ? Math.min(lastRect.bottom + 8, vh - popoverEstimatedHeight - margin)
      : Math.max(margin, firstRect.top - popoverEstimatedHeight - 8);

  const left = Math.max(margin, Math.min(firstRect.left, vw - popoverWidth - margin));
  return { top, left, placement };
}

function collectRecIdsFromElement(el: HTMLElement): string[] {
  const ids: string[] = [];
  let cur: HTMLElement | null = el;
  while (cur) {
    if (cur.matches?.('.ed-rec-highlight[data-rec-id]')) {
      const id = cur.getAttribute('data-rec-id');
      if (id && !ids.includes(id)) ids.push(id);
    }
    cur = cur.parentElement;
  }
  return ids;
}

export function useRecommendationPopover(
  paperRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  enabled = true
) {
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const popoverRefState = useRef<PopoverState | null>(null);
  popoverRefState.current = popover;

  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current !== null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const clearActiveHoverAttr = useCallback(() => {
    paperRef.current
      ?.querySelectorAll('[data-active-hover]')
      .forEach((n) => n.removeAttribute('data-active-hover'));
  }, [paperRef]);

  const close = useCallback(() => {
    clearTimers();
    clearActiveHoverAttr();
    setPopover(null);
  }, [clearTimers, clearActiveHoverAttr]);

  const openForIds = useCallback(
    (recIds: string[], isPinned: boolean) => {
      const root = paperRef.current;
      if (!root || recIds.length === 0) return;
      const primaryId = recIds[0];
      const groupEls = Array.from(
        root.querySelectorAll<HTMLElement>(`.ed-rec-highlight[data-rec-id="${primaryId}"]`)
      );
      if (groupEls.length === 0) return;

      clearActiveHoverAttr();
      groupEls.forEach((el) => el.setAttribute('data-active-hover', 'true'));
      const position = computeClausePopoverPosition(groupEls, isPinned ? 320 : 300);
      setPopover({ recIds, activeIdx: 0, isPinned, position });
    },
    [paperRef, clearActiveHoverAttr]
  );

  const pinFromElement = useCallback(
    (el: HTMLElement) => {
      clearTimers();
      const recIds = collectRecIdsFromElement(el);
      if (recIds.length > 0) {
        openForIds(recIds, true);
      }
    },
    [clearTimers, openForIds]
  );

  const pinCurrent = useCallback(() => {
    clearTimers();
    setPopover((prev) => {
      if (!prev) return prev;
      const root = paperRef.current;
      const activeId = prev.recIds[prev.activeIdx] ?? prev.recIds[0];
      if (root && activeId) {
        const groupEls = Array.from(
          root.querySelectorAll<HTMLElement>(`.ed-rec-highlight[data-rec-id="${activeId}"]`)
        );
        if (groupEls.length > 0) {
          return { ...prev, isPinned: true, position: computeClausePopoverPosition(groupEls, 320) };
        }
      }
      return { ...prev, isPinned: true };
    });
  }, [clearTimers, paperRef]);

  const setActiveIdx = useCallback(
    (nextIdx: number) => {
      setPopover((prev) => {
        if (!prev) return prev;
        const clamped = ((nextIdx % prev.recIds.length) + prev.recIds.length) % prev.recIds.length;
        const targetId = prev.recIds[clamped];
        const root = paperRef.current;
        if (root && targetId) {
          clearActiveHoverAttr();
          const groupEls = Array.from(
            root.querySelectorAll<HTMLElement>(`.ed-rec-highlight[data-rec-id="${targetId}"]`)
          );
          groupEls.forEach((el) => el.setAttribute('data-active-hover', 'true'));
          if (groupEls.length > 0) {
            return {
              ...prev,
              activeIdx: clamped,
              position: computeClausePopoverPosition(groupEls),
            };
          }
        }
        return { ...prev, activeIdx: clamped };
      });
    },
    [paperRef, clearActiveHoverAttr]
  );

  const scheduleClose = useCallback(() => {
    if (popoverRefState.current?.isPinned) return;
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      close();
    }, HOVER_CLOSE_DELAY_MS);
  }, [close]);

  const onPopoverMouseEnter = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const onPopoverMouseLeave = useCallback(() => {
    scheduleClose();
  }, [scheduleClose]);

  useEffect(() => {
    const paper = paperRef.current;
    if (!paper || !enabled) return;

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const recEl = target?.closest<HTMLElement>('.ed-rec-highlight[data-rec-id]');
      if (!recEl) return;

      const recIds = collectRecIdsFromElement(recEl);
      if (recIds.length === 0) return;

      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }

      const cur = popoverRefState.current;
      if (cur) {
        if (cur.isPinned) return;
        if (cur.recIds[0] === recIds[0]) return;
      }

      if (openTimerRef.current !== null) window.clearTimeout(openTimerRef.current);
      openTimerRef.current = window.setTimeout(() => {
        openTimerRef.current = null;
        openForIds(recIds, false);
      }, HOVER_OPEN_DELAY_MS);
    };

    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const fromRec = target?.closest<HTMLElement>('.ed-rec-highlight[data-rec-id]');
      if (!fromRec) return;

      const related = e.relatedTarget as HTMLElement | null;
      if (related && popoverRef.current?.contains(related)) return;

      const toRec = related?.closest<HTMLElement>('.ed-rec-highlight[data-rec-id]');
      if (toRec && toRec.getAttribute('data-rec-id') === fromRec.getAttribute('data-rec-id')) {
        return;
      }

      if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      scheduleClose();
    };

    const handleTyping = () => {
      if (popoverRefState.current && !popoverRefState.current.isPinned) {
        close();
      } else if (openTimerRef.current !== null) {
        window.clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
    };

    paper.addEventListener('mouseover', handleMouseOver);
    paper.addEventListener('mouseout', handleMouseOut);
    paper.addEventListener('keydown', handleTyping);
    paper.addEventListener('input', handleTyping);
    return () => {
      paper.removeEventListener('mouseover', handleMouseOver);
      paper.removeEventListener('mouseout', handleMouseOut);
      paper.removeEventListener('keydown', handleTyping);
      paper.removeEventListener('input', handleTyping);
    };
  }, [paperRef, popoverRef, enabled, openForIds, scheduleClose, close]);

  const isOpen = popover !== null;

  useEffect(() => {
    if (!isOpen) return;

    const handleDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (target.closest('.ed-rec-highlight[data-rec-id]')) return;
      close();
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };

    const handleScrollOrResize = () => {
      const cur = popoverRefState.current;
      const root = paperRef.current;
      if (!cur || !root) return;
      const activeId = cur.recIds[cur.activeIdx];
      const groupEls = Array.from(
        root.querySelectorAll<HTMLElement>(`.ed-rec-highlight[data-rec-id="${activeId}"]`)
      );
      if (groupEls.length === 0) {
        close();
        return;
      }
      const nextPos = computeClausePopoverPosition(groupEls, cur.isPinned ? 320 : 300);
      setPopover((prev) => (prev ? { ...prev, position: nextPos } : prev));
    };

    document.addEventListener('mousedown', handleDocMouseDown);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', handleDocMouseDown);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isOpen, paperRef, popoverRef, close]);

  useEffect(() => () => clearTimers(), [clearTimers]);

  return {
    popover,
    close,
    pinFromElement,
    pinCurrent,
    setActiveIdx,
    onPopoverMouseEnter,
    onPopoverMouseLeave,
  };
}
