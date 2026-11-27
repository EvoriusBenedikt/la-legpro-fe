import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { ChevronUp, Trash2 } from 'lucide-react';
import { useStrings } from '../../i18n';
import { prefersReducedMotion } from '../../hooks/useNotificationDeck';
import { ToastCard } from './ToastCard';
import type { DeckState } from './types';
import './NotificationDeck.css';

export interface NotificationDeckProps {
  state: DeckState;
  deckListRef: RefObject<HTMLDivElement | null>;
  onExpand: () => void;
  onCollapse: () => void;
  onDismiss: (id: string) => void;
  onClearAll: () => void;
  onHoverChange: (hovered: boolean) => void;
  onFocusChange: (focused: boolean) => void;
  onScrollableActiveChange: (active: boolean) => void;
  onClearUnseenTop: () => void;
}

export function NotificationDeck({
  state,
  deckListRef,
  onExpand,
  onCollapse,
  onDismiss,
  onClearAll,
  onHoverChange,
  onFocusChange,
  onScrollableActiveChange,
  onClearUnseenTop,
}: NotificationDeckProps) {
  const t = useStrings();
  const shellRef = useRef<HTMLDivElement>(null);
  const [maskState, setMaskState] = useState<'none' | 'top' | 'bottom' | 'both'>('none');

  const updateMasks = useCallback(() => {
    const el = deckListRef.current;
    if (!el || !state.isExpanded || !state.isScrollableActive) {
      setMaskState('none');
      return;
    }
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll <= 2) {
      setMaskState('none');
      return;
    }
    const topFade = el.scrollTop > 6;
    const bottomFade = el.scrollTop < maxScroll - 6;
    if (topFade && bottomFade) setMaskState('both');
    else if (topFade) setMaskState('top');
    else if (bottomFade) setMaskState('bottom');
    else setMaskState('none');
  }, [deckListRef, state.isExpanded, state.isScrollableActive]);

  // Enable overflow-y: auto only AFTER the 320ms expand fan-out settles
  useEffect(() => {
    if (!state.isExpanded) {
      onScrollableActiveChange(false);
      return;
    }
    if (prefersReducedMotion()) {
      onScrollableActiveChange(true);
      return;
    }
    const timer = window.setTimeout(() => {
      onScrollableActiveChange(true);
    }, 330);
    return () => window.clearTimeout(timer);
  }, [state.isExpanded, onScrollableActiveChange]);

  useEffect(() => {
    if (!state.isExpanded || !state.isScrollableActive) return;
    const raf = window.requestAnimationFrame(updateMasks);
    return () => window.cancelAnimationFrame(raf);
  }, [updateMasks, state.items.length, state.isExpanded, state.isScrollableActive]);

  // Outside click & Escape collapse when expanded
  useEffect(() => {
    if (!state.isExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCollapse();
    };
    const onMouseDown = (e: MouseEvent) => {
      if (shellRef.current && !shellRef.current.contains(e.target as Node)) {
        onCollapse();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [state.isExpanded, onCollapse]);

  const handleListScroll = () => {
    const el = deckListRef.current;
    if (!el) return;
    if (el.scrollTop <= 16 && state.hasUnseenTop) {
      onClearUnseenTop();
    }
    updateMasks();
  };

  const scrollToTop = () => {
    deckListRef.current?.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    onClearUnseenTop();
  };

  const effectiveMask = state.isExpanded && state.isScrollableActive ? maskState : 'none';

  const listClasses = [
    'notif-deck-list',
    state.isExpanded ? 'notif-deck-list--expanded' : 'notif-deck-list--collapsed',
    state.isExpanded && state.isScrollableActive ? 'notif-deck-list--scrollable' : '',
    effectiveMask !== 'none' ? `notif-deck-list--mask-${effectiveMask}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className="notif-deck-region"
      role="region"
      aria-label={t.notifications}
      style={{ ['--scroll-limit' as string]: state.scrollLimit }}
    >
      {state.items.length > 0 && (
        <div
          ref={shellRef}
          className="notif-deck-shell"
          onMouseEnter={() => onHoverChange(true)}
          onMouseLeave={() => onHoverChange(false)}
          onFocusCapture={() => onFocusChange(true)}
          onBlurCapture={(e) => {
            if (!shellRef.current?.contains(e.relatedTarget as Node | null)) {
              onFocusChange(false);
            }
          }}
        >
          {state.isExpanded && (
            <div className="notif-deck-header">
              <span className="notif-deck-header-title">
                {t.notifications} ({state.items.length})
              </span>
              <div className="notif-deck-header-actions">
                <button
                  type="button"
                  className="notif-deck-header-btn"
                  onClick={onCollapse}
                >
                  <ChevronUp size={13} aria-hidden="true" />
                  <span>{t.notifDeckCollapse}</span>
                </button>
                <button
                  type="button"
                  className="notif-deck-header-btn notif-deck-header-btn--danger"
                  onClick={onClearAll}
                >
                  <Trash2 size={12} aria-hidden="true" />
                  <span>{t.notifDeckClearAll}</span>
                </button>
              </div>
            </div>
          )}

          {state.isExpanded && state.hasUnseenTop && (
            <div className="notif-unseen-pill-wrap">
              <button
                type="button"
                className="notif-unseen-pill"
                onClick={scrollToTop}
              >
                {t.notifDeckNewTop}
              </button>
            </div>
          )}

          <div
            ref={deckListRef}
            className={listClasses}
            onScroll={handleListScroll}
          >
            {state.items.map((item, idx) => (
              <ToastCard
                key={item.id}
                item={item}
                index={idx}
                totalCount={state.items.length}
                isExpanded={state.isExpanded}
                onExpand={onExpand}
                onCollapse={onCollapse}
                onDismiss={onDismiss}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
