import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStrings } from '../i18n';
import { useDialogA11y } from '../hooks/useDialogA11y';

/** House danger confirmation (same markup/classes as the per-screen
    ConfirmDialogs) for synchronous actions: replaces native window.confirm.
    Focus-trapped, Escape/backdrop cancel, focus restored to the trigger. */
export default function SimpleConfirmDialog({ title, body, confirmLabel, onConfirm, onClose }: {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const t = useStrings();
  useDialogA11y(true, onClose, dialogRef);

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        ref={dialogRef}
        className="confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="simple-confirm-title"
        tabIndex={-1}
      >
        <h3 className="confirm-modal-title" id="simple-confirm-title">{title}</h3>
        <p className="confirm-modal-body">{body}</p>
        <div className="confirm-modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>{t.cmCancel}</button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => { onClose(); onConfirm(); }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
