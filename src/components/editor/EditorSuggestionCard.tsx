import { Check, RotateCcw } from 'lucide-react';
import { useStrings } from '../../i18n';
import { useDateFormatters } from '../../format';
import { getAuthorColor } from './authorColors';

export interface TrackedChange {
  id: string;
  type: 'insert' | 'delete' | 'replace';
  insertedText: string;
  deletedText: string;
  author: string;
  colorIndex?: number;
  timestamp: string;
}

export interface EditorSuggestionCardProps {
  change: TrackedChange;
  isActive: boolean;
  disabled?: boolean;
  onSelect: (id: string) => void;
  onAccept: (id: string) => void;
  onReject: (id: string) => void;
}

export default function EditorSuggestionCard({
  change,
  isActive,
  disabled = false,
  onSelect,
  onAccept,
  onReject,
}: EditorSuggestionCardProps) {
  const t = useStrings();
  const { formatDateTime } = useDateFormatters();
  const theme = getAuthorColor(change.colorIndex, change.author);
  const initials = (change.author || 'U').slice(0, 2).toUpperCase();

  const typeLabel =
    change.type === 'replace'
      ? t.edChangeReplace
      : change.type === 'insert'
        ? t.edChangeInsert
        : t.edChangeDelete;

  return (
    <div
      className={'ed-change-card' + (isActive ? ' ed-change-card--active' : '')}
      style={{
        borderLeftWidth: '3px',
        borderLeftColor: theme.border,
      }}
      onClick={() => onSelect(change.id)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onSelect(change.id);
        }
      }}
      tabIndex={0}
      role="group"
      aria-label={`${typeLabel}: ${change.author}`}
    >
      <div className="ed-change-head">
        <div className="ed-change-author">
          <span
            className="ed-change-avatar"
            style={{
              backgroundColor: theme.badgeBg,
              color: theme.text,
            }}
            aria-hidden="true"
          >
            {initials}
          </span>
          <strong className="ed-change-name">{change.author}</strong>
        </div>
        <span
          className="ed-change-badge"
          style={{
            backgroundColor: theme.bg,
            color: theme.text,
            borderColor: `${theme.border}40`,
          }}
        >
          {typeLabel}
        </span>
      </div>

      <span className="ed-change-time">
        {formatDateTime(change.timestamp)}
      </span>

      <div className="ed-change-diff">
        {change.deletedText && (
          <del className="ed-diff-del">{change.deletedText}</del>
        )}
        {change.insertedText && (
          <ins
            className="ed-diff-ins"
            style={{
              backgroundColor: theme.bg,
              borderBottomColor: theme.border,
              color: theme.text,
            }}
          >
            {change.insertedText}
          </ins>
        )}
      </div>

      <div className="ed-change-actions">
        <button
          type="button"
          className="ed-change-btn ed-change-btn--accept"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            onAccept(change.id);
          }}
        >
          <Check size={13} aria-hidden="true" />
          <span>{t.edAcceptChange}</span>
        </button>
        <button
          type="button"
          className="ed-change-btn ed-change-btn--reject"
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            onReject(change.id);
          }}
        >
          <RotateCcw size={13} aria-hidden="true" />
          <span>{t.edRejectChange}</span>
        </button>
      </div>
    </div>
  );
}

