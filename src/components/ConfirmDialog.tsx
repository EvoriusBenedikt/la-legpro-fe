import { useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useStrings, msg, LocalizedError, type Msg } from '../i18n';
import { useDialogA11y } from '../hooks/useDialogA11y';

export interface ConfirmState {
  title: Msg;
  body: Msg;
  confirmLabel: Msg;
  /** 'danger' (default) for destructive acts; 'primary' for reversible ones. */
  confirmTone?: 'danger' | 'primary';
  onConfirm: () => Promise<void>;
}

/**
 * Standard system-consistent danger/action confirmation dialog:
 * - Focus-trapped with Esc/backdrop click cancellation
 * - Pending state blocks Esc/backdrop mid-mutation
 * - Inline localized error presentation with retry
 * - Restores focus to trigger upon dismissal
 */
export function ConfirmDialog({ state, onClose, titleId = 'confirm-dialog-title' }: {
  state: ConfirmState;
  onClose: () => void;
  titleId?: string;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const t = useStrings();

  useDialogA11y(true, pending ? () => undefined : onClose, dialogRef);

  const runConfirm = async () => {
    setPending(true);
    setError(null);
    try {
      await state.onConfirm();
      onClose();
    } catch (e) {
      setError(e instanceof LocalizedError ? e.msg : { key: 'errUnexpected' });
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={e => { if (e.target === e.currentTarget && !pending) onClose(); }}
    >
      <div
        ref={dialogRef}
        className="confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={pending}
        tabIndex={-1}
      >
        <h3 className="confirm-modal-title" id={titleId}>{msg(t, state.title)}</h3>
        <p className="confirm-modal-body">{msg(t, state.body)}</p>
        {error && <p className="confirm-modal-error" role="alert">{msg(t, error)}</p>}
        <div className="confirm-modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
            {t.cmCancel}
          </button>
          <button
            type="button"
            className={`btn ${state.confirmTone === 'primary' ? 'btn-primary' : 'btn-danger'}`}
            onClick={() => { void runConfirm(); }}
            disabled={pending}
          >
            {pending && <Loader2 size={14} className="admin-spin" aria-hidden="true" />}
            {pending ? t.cmWorking : msg(t, state.confirmLabel)}
          </button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmDialog;
