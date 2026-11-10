import { useEffect, useRef, useState } from 'react';
import { MessageSquarePlus } from 'lucide-react';
import { useStrings } from '../../i18n';

interface EditorSelectionPillProps {
  getPaperElement: () => HTMLElement | null;
  getScrollContainer: () => HTMLElement | null;
  onAddComment: () => void;
  disabled?: boolean;
}

/**
 * Google Docs style floating "+" pill that appears on the right edge
 * of the document paper at the exact line of the current text selection.
 */
export default function EditorSelectionPill({
  getPaperElement,
  getScrollContainer,
  onAddComment,
  disabled,
}: EditorSelectionPillProps) {
  const t = useStrings();
  const [topPos, setTopPos] = useState<number | null>(null);
  const pillRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const updatePosition = () => {
      const paperEl = getPaperElement();
      if (disabled || !paperEl) {
        setTopPos(null);
        return;
      }

      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        setTopPos(null);
        return;
      }

      if (!paperEl.contains(sel.anchorNode)) {
        setTopPos(null);
        return;
      }

      try {
        const range = sel.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        const paperRect = paperEl.getBoundingClientRect();

        // Calculate vertical center of the selection relative to paper top
        const relativeTop = rect.top - paperRect.top + rect.height / 2 - 16;
        setTopPos(Math.max(8, relativeTop));
      } catch {
        setTopPos(null);
      }
    };

    document.addEventListener('selectionchange', updatePosition);
    return () => {
      document.removeEventListener('selectionchange', updatePosition);
    };
  }, [getPaperElement, getScrollContainer, disabled]);

  if (topPos === null || disabled) return null;

  return (
    <button
      ref={pillRef}
      type="button"
      className="ed-selection-pill"
      style={{ top: `${topPos}px` }}
      title={t.edNewCommentBtn}
      aria-label={t.edNewCommentBtn}
      onMouseDown={(e) => {
        // Prevent clearing selection before click executes
        e.preventDefault();
      }}
      onClick={onAddComment}
    >
      <MessageSquarePlus size={16} aria-hidden="true" />
    </button>
  );
}
