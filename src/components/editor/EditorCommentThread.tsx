import { useState } from 'react';
import { Check, MoreVertical, RotateCcw, Send, Trash2, User } from 'lucide-react';
import { useStrings } from '../../i18n';
import { useDateFormatters } from '../../format';
import type { DocumentComment } from './EditorCommentCard';

export interface EditorCommentThreadProps {
  comment: DocumentComment;
  isActive: boolean;
  topOffset?: number;
  onSelect: (id: string) => void;
  onReply: (id: string, replyText: string) => void;
  onToggleResolve: (id: string, resolved: boolean) => void;
  onDelete: (id: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || 'U';
}

/* Google Docs style discussion card floating adjacent to document highlight */
export default function EditorCommentThread({
  comment,
  isActive,
  topOffset,
  onSelect,
  onReply,
  onToggleResolve,
  onDelete,
}: EditorCommentThreadProps) {
  const t = useStrings();
  const { formatDateTime } = useDateFormatters();
  const [replyDraft, setReplyDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [isReplying, setIsReplying] = useState(false);

  const submitReply = () => {
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    onReply(comment.id, trimmed);
    setReplyDraft('');
    setIsReplying(false);
  };

  return (
    <div
      className={
        'ed-gdoc-card' +
        (isActive ? ' ed-gdoc-card--active' : '') +
        (comment.resolved ? ' ed-gdoc-card--resolved' : '')
      }
      style={topOffset !== undefined ? { top: `${topOffset}px` } : undefined}
      onClick={() => onSelect(comment.id)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect(comment.id);
        }
      }}
      tabIndex={0}
      role="group"
      aria-label={`${comment.author_name}: ${comment.comment_text}`}
    >
      {/* Thread Header */}
      <div className="ed-gdoc-head">
        <div className="ed-gdoc-author-row">
          <div className="ed-gdoc-avatar" aria-hidden="true">
            {comment.author_name ? getInitials(comment.author_name) : <User size={12} />}
          </div>
          <div className="ed-gdoc-meta">
            <strong className="ed-gdoc-name">{comment.author_name}</strong>
            <span className="ed-gdoc-time">{formatDateTime(comment.created_at)}</span>
          </div>
        </div>

        <div className="ed-gdoc-head-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="ed-gdoc-icon-btn ed-gdoc-resolve-btn"
            title={comment.resolved ? t.edCommentReopen : t.edCommentResolve}
            aria-label={comment.resolved ? t.edCommentReopen : t.edCommentResolve}
            onClick={() => onToggleResolve(comment.id, !comment.resolved)}
          >
            {comment.resolved ? (
              <RotateCcw size={14} aria-hidden="true" />
            ) : (
              <Check size={14} aria-hidden="true" />
            )}
          </button>

          <div className="ed-gdoc-menu-anchor">
            <button
              type="button"
              className="ed-gdoc-icon-btn"
              title="Opsi lainnya"
              aria-label="Opsi lainnya"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <MoreVertical size={14} aria-hidden="true" />
            </button>

            {menuOpen && (
              <div className="ed-gdoc-menu-dropdown">
                <button
                  type="button"
                  className="ed-gdoc-menu-item ed-gdoc-menu-item--danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete(comment.id);
                  }}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  <span>{t.edCommentDelete}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Comment Body */}
      <div className="ed-gdoc-body">{comment.comment_text}</div>

      {/* Nested Replies */}
      {comment.replies && comment.replies.length > 0 && (
        <div className="ed-gdoc-replies">
          {comment.replies.map((rpl) => (
            <div key={rpl.id} className="ed-gdoc-reply-item">
              <div className="ed-gdoc-author-row">
                <div className="ed-gdoc-avatar ed-gdoc-avatar--sub" aria-hidden="true">
                  {rpl.author_name ? getInitials(rpl.author_name) : <User size={10} />}
                </div>
                <div className="ed-gdoc-meta">
                  <strong className="ed-gdoc-name">{rpl.author_name}</strong>
                  <span className="ed-gdoc-time">{formatDateTime(rpl.created_at)}</span>
                </div>
              </div>
              <div className="ed-gdoc-reply-text">{rpl.text}</div>
            </div>
          ))}
        </div>
      )}

      {/* Inline Reply Composer (Google Docs style) */}
      {!comment.resolved && (
        <div className="ed-gdoc-reply-composer" onClick={(e) => e.stopPropagation()}>
          {isReplying || isActive ? (
            <div className="ed-gdoc-reply-box">
              <textarea
                className="ed-gdoc-reply-textarea"
                rows={2}
                placeholder={t.edCommentReplyPlaceholder}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                onFocus={() => setIsReplying(true)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    submitReply();
                  }
                }}
                autoFocus={isReplying}
              />
              <div className="ed-gdoc-reply-actions">
                <button
                  type="button"
                  className="ed-gdoc-btn ed-gdoc-btn--cancel"
                  onClick={() => {
                    setReplyDraft('');
                    setIsReplying(false);
                  }}
                >
                  {t.edCommentCancel}
                </button>
                <button
                  type="button"
                  className="ed-gdoc-btn ed-gdoc-btn--reply"
                  disabled={!replyDraft.trim()}
                  onClick={submitReply}
                >
                  <Send size={12} aria-hidden="true" />
                  <span>{t.edCommentReplyBtn}</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="ed-gdoc-reply-prompt"
              onClick={() => setIsReplying(true)}
            >
              {t.edCommentReplyPlaceholder}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
