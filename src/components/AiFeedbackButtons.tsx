import { useState } from 'react';
import { Check, Lock, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import api from '../services/api';
import { apiErrorMsg } from '../apiErrors';
import { useStrings } from '../i18n';

interface AiFeedbackButtonsProps {
  auditId?: number | null;
  initialFeedback?: 'up' | 'down' | null;
  initialNote?: string | null;
  onSubmitted?: (feedback: 'up' | 'down', note?: string | null) => void;
  compact?: boolean;
}

export default function AiFeedbackButtons({
  auditId,
  initialFeedback = null,
  initialNote = null,
  onSubmitted,
  compact = false,
}: AiFeedbackButtonsProps) {
  const tr = useStrings();
  const [submitted, setSubmitted] = useState<'up' | 'down' | null>(initialFeedback);
  const [submittedNote, setSubmittedNote] = useState<string | null>(initialNote);
  const [pending, setPending] = useState<'up' | 'down' | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!auditId) return null;

  const effectiveFeedback = submitted ?? initialFeedback;
  const effectiveNote = submittedNote ?? initialNote;

  const handleConfirm = async () => {
    if (!pending || saving) return;
    setSaving(true);
    setError(null);
    const cleanNote = noteInput.trim() || null;
    try {
      await api.post(`/api/ai-audit/${auditId}/feedback`, {
        feedback: pending,
        note: cleanNote,
      });
      setSubmitted(pending);
      setSubmittedNote(cleanNote);
      setPending(null);
      setNoteInput('');
      onSubmitted?.(pending, cleanNote);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 409) {
        setPending(null);
      } else {
        const m = apiErrorMsg(err, 'errUnexpected');
        setError('text' in m ? m.text : tr[m.key]);
      }
    } finally {
      setSaving(false);
    }
  };

  const btnStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 4,
    padding: compact ? '2px 7px' : '4px 9px',
    borderRadius: 6,
    border: '1px solid var(--border-color, rgba(128,128,128,0.25))',
    background: 'transparent',
    color: 'var(--text-secondary, #64748b)',
    fontSize: compact ? 11 : 12,
    cursor: 'pointer',
    lineHeight: 1.3,
  };

  if (effectiveFeedback) {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: compact ? 11 : 12,
            color: effectiveFeedback === 'up' ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)',
            padding: compact ? '2px 6px' : '3px 8px',
            borderRadius: 6,
            background: effectiveFeedback === 'up' ? 'rgba(22,163,74,0.08)' : 'rgba(220,38,38,0.08)',
          }}
          title={effectiveNote ? `Feedback locked: ${effectiveNote}` : 'Feedback locked for audit'}
        >
          {effectiveFeedback === 'up' ? <ThumbsUp size={12} /> : <ThumbsDown size={12} />}
          <span>{effectiveFeedback === 'up' ? 'Helpful' : 'Not helpful'}</span>
          <Lock size={10} style={{ opacity: 0.7 }} aria-hidden="true" />
        </span>
        {effectiveNote && (
          <span
            style={{
              fontSize: compact ? 11 : 12,
              color: 'var(--text-secondary, #64748b)',
              fontStyle: 'italic',
            }}
          >
            “{effectiveNote}”
          </span>
        )}
      </div>
    );
  }

  if (pending) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 380 }}>
        <input
          type="text"
          value={noteInput}
          onChange={e => setNoteInput(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void handleConfirm();
            } else if (e.key === 'Escape') {
              setPending(null);
              setNoteInput('');
              setError(null);
            }
          }}
          placeholder="Optional note / description..."
          maxLength={500}
          disabled={saving}
          aria-label="Optional feedback description"
          style={{
            padding: '5px 9px',
            borderRadius: 6,
            border: '1px solid var(--border-color, rgba(128,128,128,0.3))',
            background: 'var(--surface-bg, #ffffff)',
            color: 'var(--text-primary, #0f172a)',
            fontSize: compact ? 11.5 : 12.5,
            outline: 'none',
          }}
        />
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)' }}>
            Lock {pending === 'up' ? 'thumbs up' : 'thumbs down'}?
          </span>
          <button
            type="button"
            onClick={() => { void handleConfirm(); }}
            disabled={saving}
            style={{
              ...btnStyle,
              borderColor: pending === 'up' ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)',
              color: pending === 'up' ? 'var(--success, #16a34a)' : 'var(--danger, #dc2626)',
              fontWeight: 600,
            }}
          >
            <Check size={12} />
            {saving ? 'Saving...' : 'Confirm'}
          </button>
          <button
            type="button"
            onClick={() => { setPending(null); setNoteInput(''); setError(null); }}
            disabled={saving}
            style={btnStyle}
            aria-label="Cancel feedback"
          >
            <X size={12} />
            Cancel
          </button>
          {error && <span style={{ fontSize: 11, color: 'var(--danger, #dc2626)' }}>{error}</span>}
        </div>
      </div>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <button
        type="button"
        onClick={() => { setPending('up'); setError(null); }}
        style={btnStyle}
        title="Helpful (thumbs up)"
        aria-label="Thumbs up"
      >
        <ThumbsUp size={12} />
      </button>
      <button
        type="button"
        onClick={() => { setPending('down'); setError(null); }}
        style={btnStyle}
        title="Not helpful (thumbs down)"
        aria-label="Thumbs down"
      >
        <ThumbsDown size={12} />
      </button>
    </span>
  );
}
