import { useEffect, useState } from 'react';
import type { DocumentComment } from './EditorCommentCard';
import EditorCommentThread from './EditorCommentThread';
import { useStrings } from '../../i18n';

interface EditorFloatingGutterProps {
  comments: DocumentComment[];
  activeCommentId: string | null;
  pendingComment: { id: string; selectedText: string } | null;
  pendingCommentText: string;
  getPaperElement: () => HTMLElement | null;
  onSelectComment: (id: string) => void;
  onReplyComment: (id: string, text: string) => void;
  onToggleResolveComment: (id: string, resolved: boolean) => void;
  onDeleteComment: (id: string) => void;
  onPendingTextChange: (text: string) => void;
  onCancelPending: () => void;
  onSubmitPending: () => void;
}

interface PositionedItem {
  id: string;
  top: number;
}

/**
 * Google Docs style floating comment margin/gutter container.
 * Renders discussion thread cards aligned vertically to the anchor marks on the paper,
 * with collision avoidance to prevent cards from overlapping.
 */
export default function EditorFloatingGutter({
  comments,
  activeCommentId,
  pendingComment,
  pendingCommentText,
  getPaperElement,
  onSelectComment,
  onReplyComment,
  onToggleResolveComment,
  onDeleteComment,
  onPendingTextChange,
  onCancelPending,
  onSubmitPending,
}: EditorFloatingGutterProps) {
  const t = useStrings();
  const [positions, setPositions] = useState<Record<string, number>>({});

  useEffect(() => {
    if (comments.length === 0 && !pendingComment) return;
    const paper = getPaperElement();
    if (!paper) return;

    const measureAndLayout = () => {
      const paperEl = getPaperElement();
      if (!paperEl) return;
      const paperRect = paperEl.getBoundingClientRect();
      const rawPositions: PositionedItem[] = [];

      // Include pending comment anchor if present
      if (pendingComment) {
        const pendingEl = paperEl.querySelector<HTMLElement>(`[data-comment-id="${pendingComment.id}"]`);
        if (pendingEl) {
          const elRect = pendingEl.getBoundingClientRect();
          rawPositions.push({
            id: pendingComment.id,
            top: elRect.top - paperRect.top,
          });
        }
      }

      // Collect anchor positions for saved comments
      comments.forEach((c) => {
        const anchor = paperEl.querySelector<HTMLElement>(`[data-comment-id="${c.id}"]`);
        if (anchor) {
          const elRect = anchor.getBoundingClientRect();
          rawPositions.push({
            id: c.id,
            top: elRect.top - paperRect.top,
          });
        } else {
          // Document-level fallback: place at bottom or default top
          rawPositions.push({
            id: c.id,
            top: 40,
          });
        }
      });

      // Sort by natural top anchor position
      rawPositions.sort((a, b) => a.top - b.top);

      // Collision avoidance pass: ensure min gap between cards
      const MIN_GAP = 14;
      const ESTIMATED_CARD_HEIGHT = 120;
      const resolved: Record<string, number> = {};
      let currentY = 0;

      rawPositions.forEach((item) => {
        const targetY = Math.max(0, item.top);
        if (targetY < currentY) {
          resolved[item.id] = currentY;
          currentY += ESTIMATED_CARD_HEIGHT + MIN_GAP;
        } else {
          resolved[item.id] = targetY;
          currentY = targetY + ESTIMATED_CARD_HEIGHT + MIN_GAP;
        }
      });

      setPositions(resolved);
    };

    measureAndLayout();

    const resizeObserver = new ResizeObserver(measureAndLayout);
    resizeObserver.observe(paper);

    const onScrollOrResize = () => measureAndLayout();
    window.addEventListener('resize', onScrollOrResize);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [getPaperElement, comments, pendingComment]);

  if (comments.length === 0 && !pendingComment) {
    return null;
  }

  return (
    <div className="ed-floating-gutter" aria-label={t.edTabComments}>
      {/* Pending new comment composer */}
      {pendingComment && (
        <div
          className="ed-gdoc-card ed-gdoc-card--composer ed-gdoc-card--active"
          style={{ top: `${positions[pendingComment.id] ?? 20}px` }}
        >
          <div className="ed-gdoc-quote-pill">
            “{pendingComment.selectedText || t.edCommentDocLevel}”
          </div>
          <textarea
            className="ed-gdoc-reply-textarea"
            rows={3}
            placeholder={t.edCommentPlaceholder}
            value={pendingCommentText}
            onChange={(e) => onPendingTextChange(e.target.value)}
            autoFocus
          />
          <div className="ed-gdoc-reply-actions">
            <button
              type="button"
              className="ed-gdoc-btn ed-gdoc-btn--cancel"
              onClick={onCancelPending}
            >
              {t.edCommentCancel}
            </button>
            <button
              type="button"
              className="ed-gdoc-btn ed-gdoc-btn--reply"
              disabled={!pendingCommentText.trim()}
              onClick={onSubmitPending}
            >
              {t.edCommentPost}
            </button>
          </div>
        </div>
      )}

      {/* Thread cards */}
      {comments.map((comment) => (
        <EditorCommentThread
          key={comment.id}
          comment={comment}
          isActive={activeCommentId === comment.id}
          topOffset={positions[comment.id]}
          onSelect={onSelectComment}
          onReply={onReplyComment}
          onToggleResolve={onToggleResolveComment}
          onDelete={onDeleteComment}
        />
      ))}
    </div>
  );
}
