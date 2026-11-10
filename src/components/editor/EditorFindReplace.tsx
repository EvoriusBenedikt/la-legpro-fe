import { useState } from 'react';
import { Replace, ReplaceAll, Search, X } from 'lucide-react';
import { fill, useStrings } from '../../i18n';

export interface EditorFindReplaceProps {
  matchCount: number;
  findQuery: string;
  onFindQueryChange: (q: string) => void;
  onReplaceOne: (findText: string, replaceText: string) => void;
  onReplaceAll: (findText: string, replaceText: string) => void;
  onClose: () => void;
  readOnly?: boolean;
}

export default function EditorFindReplace({
  matchCount,
  findQuery,
  onFindQueryChange,
  onReplaceOne,
  onReplaceAll,
  onClose,
  readOnly = false,
}: EditorFindReplaceProps) {
  const t = useStrings();
  const [replaceQuery, setReplaceQuery] = useState('');

  return (
    <div className="ed-findbar" role="search" aria-label={t.edFindReplace}>
      <div className="ed-find-field">
        <Search size={14} aria-hidden="true" />
        <input
          type="search"
          className="ed-find-input"
          placeholder={t.edFindPlaceholder}
          value={findQuery}
          onChange={(e) => onFindQueryChange(e.target.value)}
          autoFocus
        />
        {findQuery.trim() && (
          <span className="ed-find-count">
            {fill(t.edFindMatches, { n: matchCount })}
          </span>
        )}
      </div>

      {!readOnly && (
        <div className="ed-find-replace-group">
          <input
            type="text"
            className="ed-find-input ed-find-input--replace"
            placeholder={t.edReplacePlaceholder}
            value={replaceQuery}
            onChange={(e) => setReplaceQuery(e.target.value)}
          />
          <button
            type="button"
            className="ed-find-action"
            disabled={!findQuery.trim() || matchCount === 0}
            onClick={() => onReplaceOne(findQuery, replaceQuery)}
          >
            <Replace size={13} aria-hidden="true" />
            <span>{t.edReplaceBtn}</span>
          </button>
          <button
            type="button"
            className="ed-find-action"
            disabled={!findQuery.trim() || matchCount === 0}
            onClick={() => onReplaceAll(findQuery, replaceQuery)}
          >
            <ReplaceAll size={13} aria-hidden="true" />
            <span>{t.edReplaceAllBtn}</span>
          </button>
        </div>
      )}

      <button
        type="button"
        className="ed-tool-btn"
        title={t.edCloseFind}
        aria-label={t.edCloseFind}
        onClick={onClose}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}

