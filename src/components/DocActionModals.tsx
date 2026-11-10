import { useEffect, useRef, useState } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useStrings, fill, msg, LocalizedError, type Msg } from '../i18n';
import { WorkspaceIcon, predictWorkspaceIcon } from './WorkspaceIcon';
import { WorkspaceIconPicker } from './WorkspaceIconPicker';
import './WorkspaceIconPicker.css';

export interface RenameDialogProps {
  filename: string;
  title?: string;
  label?: string;
  placeholder?: string;
  currentIcon?: string;
  onClose: () => void;
  onRename: (newName: string, newIcon?: string) => Promise<void>;
}

export function RenameDialog({
  filename,
  title,
  label,
  placeholder,
  currentIcon,
  onClose,
  onRename,
}: RenameDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(() => filename);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const t = useStrings();

  const isWorkspace = currentIcon !== undefined;
  const [icon, setIcon] = useState(() => currentIcon || 'folder');
  const [isManual, setIsManual] = useState(() => Boolean(currentIcon && currentIcon !== 'folder'));
  const [showPicker, setShowPicker] = useState(false);

  useDialogA11y(true, pending ? () => undefined : onClose, dialogRef);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
      const dotIdx = filename.lastIndexOf('.');
      if (dotIdx > 0) {
        inputRef.current.setSelectionRange(0, dotIdx);
      } else {
        inputRef.current.select();
      }
    }
  }, [filename]);

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setName(val);
    if (isWorkspace && !isManual) {
      setIcon(predictWorkspaceIcon(val));
    }
  };

  const handleResetAuto = () => {
    setIsManual(false);
    setIcon(predictWorkspaceIcon(name));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError({ key: 'nbRenameErr' });
      return;
    }
    const nameChanged = trimmed !== filename;
    const iconChanged = isWorkspace && icon !== (currentIcon || 'folder');
    if (!nameChanged && !iconChanged) {
      onClose();
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (isWorkspace) {
        await onRename(trimmed, icon);
      } else {
        await onRename(trimmed);
      }
      onClose();
    } catch (err) {
      setError(err instanceof LocalizedError ? err.msg : { key: 'nbRenameErr' });
    } finally {
      setPending(false);
    }
  };

  const hasChanges = isWorkspace
    ? (name.trim() !== filename || icon !== (currentIcon || 'folder'))
    : (name.trim() !== filename);

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !pending) onClose(); }}
    >
      <div
        ref={dialogRef}
        className={`confirm-modal ${showPicker ? 'ws-modal-expanded' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="doc-rename-title"
        aria-busy={pending}
        tabIndex={-1}
      >
        <form onSubmit={handleSubmit}>
          <h3 className="confirm-modal-title" id="doc-rename-title">{title ?? t.nbRenameDocTitle}</h3>

          {isWorkspace && (
            <>
              <div className="ws-modal-icon-row">
                <div className="ws-modal-icon-badge-group">
                  <button
                    type="button"
                    className={`ws-modal-icon-chip ${showPicker ? 'active' : ''}`}
                    onClick={() => setShowPicker((prev) => !prev)}
                    aria-expanded={showPicker}
                    title={isManual ? t.wsIconCustomTooltip : t.wsIconAutoTooltip}
                    aria-label={t.wsIconPickIcon}
                    disabled={pending}
                  >
                    <WorkspaceIcon name={icon} size={20} className="ws-modal-icon-glyph" />
                    <span className="ws-modal-icon-chip-status">
                      {isManual ? t.wsIconManualBadge : t.wsIconAutoBadge}
                    </span>
                    <ChevronDown size={14} className={`ws-modal-icon-caret ${showPicker ? 'open' : ''}`} />
                  </button>

                  {isManual && (
                    <button
                      type="button"
                      className="ws-modal-icon-reset-btn"
                      onClick={handleResetAuto}
                      title={t.wsIconResetAuto}
                      aria-label={t.wsIconResetAuto}
                      disabled={pending}
                    >
                      <RotateCcw size={12} />
                      <span>{t.wsIconResetAuto}</span>
                    </button>
                  )}
                </div>
              </div>

              {showPicker && (
                <div className="ws-modal-picker-container">
                  <WorkspaceIconPicker
                    value={icon}
                    onChange={(newIcon) => {
                      setIcon(newIcon);
                      setIsManual(true);
                    }}
                    disabled={pending}
                  />
                </div>
              )}
            </>
          )}

          <label className="confirm-modal-label" htmlFor="doc-rename-input">{label ?? t.nbRenameDocLabel}</label>
          <input
            id="doc-rename-input"
            ref={inputRef}
            className="confirm-modal-input"
            type="text"
            value={name}
            onChange={handleNameChange}
            placeholder={placeholder ?? t.nbRenameDocPlaceholder}
            disabled={pending}
            required
          />
          {error && <p className="confirm-modal-error" role="alert">{msg(t, error)}</p>}
          <div className="confirm-modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
              {t.cmCancel}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={pending || !name.trim() || !hasChanges}
            >
              {pending ? t.cmWorking : t.nbRenameSave}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export interface DeleteConfirmDialogProps {
  filename: string;
  title?: string;
  body?: string;
  confirmLabel?: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function DeleteConfirmDialog({
  filename,
  title,
  body,
  confirmLabel,
  onClose,
  onConfirm,
}: DeleteConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const t = useStrings();

  useDialogA11y(true, pending ? () => undefined : onClose, dialogRef);

  const runConfirm = async () => {
    setPending(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof LocalizedError ? err.msg : { key: 'nbDeleteDocErr' });
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !pending) onClose(); }}
    >
      <div
        ref={dialogRef}
        className="confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="doc-delete-title"
        aria-busy={pending}
        tabIndex={-1}
      >
        <h3 className="confirm-modal-title" id="doc-delete-title">{title ?? t.nbDeleteDocTitle}</h3>
        <p className="confirm-modal-body">
          {body ?? fill(t.nbDeleteDocBody, { filename })}
        </p>
        {error && <p className="confirm-modal-error" role="alert">{msg(t, error)}</p>}
        <div className="confirm-modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
            {t.cmCancel}
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => { void runConfirm(); }}
            disabled={pending}
          >
            {pending ? t.cmWorking : (confirmLabel ?? t.nbDeleteDoc)}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface CreateWorkspaceModalProps {
  onClose: () => void;
  onCreate: (name: string, description: string, icon?: string) => Promise<void>;
}

export function CreateWorkspaceModal({
  onClose,
  onCreate,
}: CreateWorkspaceModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('folder');
  const [isManual, setIsManual] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Msg | null>(null);
  const t = useStrings();

  useDialogA11y(true, pending ? () => undefined : onClose, dialogRef);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setName(val);
    if (!isManual) {
      setIcon(predictWorkspaceIcon(val));
    }
  };

  const handleResetAuto = () => {
    setIsManual(false);
    setIcon(predictWorkspaceIcon(name));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError({ key: 'wsModalNameRequired' });
      return;
    }
    setPending(true);
    setError(null);
    try {
      await onCreate(trimmed, description.trim(), icon);
      onClose();
    } catch (err) {
      setError(err instanceof LocalizedError ? err.msg : { key: 'homeCreateErr' });
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !pending) onClose(); }}
    >
      <div
        ref={dialogRef}
        className={`confirm-modal ${showPicker ? 'ws-modal-expanded' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ws-create-title"
        aria-busy={pending}
        tabIndex={-1}
      >
        <form onSubmit={handleSubmit}>
          <h3 className="confirm-modal-title" id="ws-create-title">{t.wsModalCreateTitle}</h3>

          <div className="ws-modal-icon-row">
            <label className="confirm-modal-label" htmlFor="ws-create-name" style={{ margin: 0 }}>
              {t.wsModalNameLabel}
            </label>
            <div className="ws-modal-icon-badge-group">
              <button
                type="button"
                className={`ws-modal-icon-chip ${showPicker ? 'active' : ''}`}
                onClick={() => setShowPicker((prev) => !prev)}
                aria-expanded={showPicker}
                title={isManual ? t.wsIconCustomTooltip : t.wsIconAutoTooltip}
                aria-label={t.wsIconPickIcon}
                disabled={pending}
              >
                <WorkspaceIcon name={icon} size={20} className="ws-modal-icon-glyph" />
                <span className="ws-modal-icon-chip-status">
                  {isManual ? t.wsIconManualBadge : t.wsIconAutoBadge}
                </span>
                <ChevronDown size={14} className={`ws-modal-icon-caret ${showPicker ? 'open' : ''}`} />
              </button>

              {isManual && (
                <button
                  type="button"
                  className="ws-modal-icon-reset-btn"
                  onClick={handleResetAuto}
                  title={t.wsIconResetAuto}
                  aria-label={t.wsIconResetAuto}
                  disabled={pending}
                >
                  <RotateCcw size={12} />
                  <span>{t.wsIconResetAuto}</span>
                </button>
              )}
            </div>
          </div>

          {showPicker && (
            <div className="ws-modal-picker-container">
              <WorkspaceIconPicker
                value={icon}
                onChange={(newIcon) => {
                  setIcon(newIcon);
                  setIsManual(true);
                }}
                disabled={pending}
              />
            </div>
          )}

          <input
            id="ws-create-name"
            ref={inputRef}
            className="confirm-modal-input"
            type="text"
            value={name}
            onChange={handleNameChange}
            placeholder={t.wsModalNamePlaceholder}
            disabled={pending}
            required
            autoComplete="off"
          />

          <label className="confirm-modal-label" htmlFor="ws-create-desc" style={{ marginTop: '14px' }}>
            {t.wsModalDescLabel}
          </label>
          <textarea
            id="ws-create-desc"
            className="confirm-modal-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.wsModalDescPlaceholder}
            disabled={pending}
            rows={3}
          />

          {error && <p className="confirm-modal-error" role="alert">{msg(t, error)}</p>}

          <div className="confirm-modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={pending}>
              {t.cmCancel}
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={pending || !name.trim()}
            >
              {pending ? t.wsModalCreating : t.wsModalSubmit}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

