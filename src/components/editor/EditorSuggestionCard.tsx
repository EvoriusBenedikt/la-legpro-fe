import { Check, RotateCcw, User } from 'lucide-react';
import { useStrings } from '../../i18n';
import { useDateFormatters } from '../../format';

export interface TrackedChange {
  id: string;
  type: 'insert' | 'delete' | 'replace';
  insertedText: string;
  deletedText: string;
  author: string;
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

  const typeLabel =
    change.type === 'replace'
      ? t.edChangeReplace
      : change.type === 'insert'
        ? t.edChangeInsert
        : t.edChangeDelete;

  return (
    <div
      className={'ed-change-card' + (isActive ? ' ed-change-card--active' : '')}
      onClick={() => onSelect(change.id)}
      role="group"
      aria-label={`${typeLabel}: ${change.author}`}
    >
      <div className="ed-change-head">
        <div className="ed-change-author">
          <span className="ed-change-avatar" aria-hidden="true">
            <User size={12} />
          </span>
          <strong className="ed-change-name">{change.author}</strong>
        </div>
        <span className={'ed-change-badge ed-change-badge--' + change.type}>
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
          <ins className="ed-diff-ins">{change.insertedText}</ins>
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

