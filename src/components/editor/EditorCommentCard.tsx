import { useState } from 'react';
import { CheckCircle2, RotateCcw, Send, Trash2, User } from 'lucide-react';
import { useStrings } from '../../i18n';
import { useDateFormatters } from '../../format';

export interface CommentReply {
  id: string;
  author_name: string;
  text: string;
  created_at: string;
}

export interface DocumentComment {
  id: string;
  report_id: string;
  author_name: string;
  selected_text: string;
  comment_text: string;
  replies: CommentReply[];
  resolved: boolean;
  created_at: string;
  updated_at?: string;
}

export interface EditorCommentCardProps {
  comment: DocumentComment;
  isActive: boolean;
  onSelect: (id: string) => void;
  onReply: (id: string, replyText: string) => void;
  onToggleResolve: (id: string, resolved: boolean) => void;
  onDelete: (id: string) => void;
}

export default function EditorCommentCard({
  comment,
  isActive,
  onSelect,
  onReply,
  onToggleResolve,
  onDelete,
}: EditorCommentCardProps) {
  const t = useStrings();
  const { formatDateTime } = useDateFormatters();
  const [replyDraft, setReplyDraft] = useState('');

  const submitReply = () => {
    const trimmed = replyDraft.trim();
    if (!trimmed) return;
    onReply(comment.id, trimmed);
    setReplyDraft('');
  };

  return (
    <div
      className={
        'ed-comment-card' +
        (isActive ? ' ed-comment-card--active' : '') +
        (comment.resolved ? ' ed-comment-card--resolved' : '')
      }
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
      <div className="ed-comment-head">
        <div className="ed-change-author">
          <span className="ed-change-avatar" aria-hidden="true">
            <User size={12} />
          </span>
          <strong className="ed-change-name">{comment.author_name}</strong>
        </div>

        <div className="ed-comment-head-actions">
          <button
            type="button"
            className="ed-comment-icon-btn"
            title={comment.resolved ? t.edCommentReopen : t.edCommentResolve}
            aria-label={comment.resolved ? t.edCommentReopen : t.edCommentResolve}
            onClick={(e) => {
              e.stopPropagation();
              onToggleResolve(comment.id, !comment.resolved);
            }}
          >
            {comment.resolved ? (
              <RotateCcw size={13} aria-hidden="true" />
            ) : (
              <CheckCircle2 size={13} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="ed-comment-icon-btn ed-comment-icon-btn--danger"
            title={t.edCommentDelete}
            aria-label={t.edCommentDelete}
            onClick={(e) => {
              e.stopPropagation();
              onDelete(comment.id);
            }}
          >
            <Trash2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <span className="ed-change-time">
        {formatDateTime(comment.created_at)}
      </span>

      {comment.selected_text && (
        <div className="ed-comment-quote">
          “{comment.selected_text}”
        </div>
      )}

      <p className="ed-comment-body">{comment.comment_text}</p>

      {comment.replies && comment.replies.length > 0 && (
        <div className="ed-comment-replies">
          {comment.replies.map((rpl) => (
            <div key={rpl.id} className="ed-comment-reply-item">
              <div className="ed-comment-reply-meta">
                <strong>{rpl.author_name}</strong>
                <span>{formatDateTime(rpl.created_at)}</span>
              </div>
              <p>{rpl.text}</p>
            </div>
          ))}
        </div>
      )}

      {!comment.resolved && (
        <div className="ed-comment-reply-box" onClick={(e) => e.stopPropagation()}>
          <input
            type="text"
            className="ed-comment-reply-input"
            placeholder={t.edCommentReplyPlaceholder}
            value={replyDraft}
            onChange={(e) => setReplyDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submitReply();
              }
            }}
          />
          <button
            type="button"
            className="ed-comment-reply-send"
            disabled={!replyDraft.trim()}
            title={t.edCommentReplyBtn}
            aria-label={t.edCommentReplyBtn}
            onClick={submitReply}
          >
            <Send size={12} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

