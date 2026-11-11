import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { UserPlus, X, Trash2, Shield, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useStrings } from '../../i18n';
import { useDialogA11y } from '../../hooks/useDialogA11y';
import { getAuthorColor } from './authorColors';

export interface CollaboratorItem {
  user_id: string;
  username: string;
  email: string;
  color_index: number;
  is_owner: boolean;
  role?: string;
}

export interface ActivePresenceUser {
  user_id: string;
  username: string;
  color_index: number;
  is_typing: boolean;
  active_clause?: string | null;
}

export interface EditorCollaboratorsModalProps {
  reportId: string;
  isOwner: boolean;
  collaborators: CollaboratorItem[];
  activePresence?: ActivePresenceUser[];
  onUpdated: (next: CollaboratorItem[]) => void;
  onClose: () => void;
}

export default function EditorCollaboratorsModal({
  reportId,
  isOwner,
  collaborators,
  activePresence = [],
  onUpdated,
  onClose,
}: EditorCollaboratorsModalProps) {
  const t = useStrings();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(true, onClose, dialogRef);

  const [identifier, setIdentifier] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmingRemoveId, setConfirmingRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = identifier.trim();
    if (!trimmed) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await api.post(`/api/contracts/${reportId}/collaborators`, {
        identifier: trimmed,
      });
      if (res.data?.collaborators) {
        onUpdated(res.data.collaborators);
        setIdentifier('');
        setSuccessMsg(`Berhasil menambahkan kolaborator "${trimmed}"`);
      }
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail || 'Gagal mengundang kolaborator. Periksa kembali email/username.';
      setErrorMsg(detail);
    } finally {
      setIsSubmitting(false);
    }
  };

  const executeRemove = async (userId: string) => {
    setRemovingId(userId);
    setErrorMsg(null);
    try {
      await api.delete(`/api/contracts/${reportId}/collaborators/${userId}`);
      const next = collaborators.filter((c) => c.user_id !== userId);
      onUpdated(next);
      setConfirmingRemoveId(null);
    } catch (err: any) {
      const detail = err?.response?.data?.detail || 'Gagal menghapus kolaborator';
      setErrorMsg(detail);
    } finally {
      setRemovingId(null);
    }
  };

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="ed-collab-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ed-collab-modal-title"
        tabIndex={-1}
      >
        {/* Header */}
        <div className="ed-collab-modal-head">
          <div>
            <h2 id="ed-collab-modal-title" className="ed-collab-modal-title">
              <UserPlus size={18} className="text-indigo-600 shrink-0" aria-hidden="true" />
              <span>{t.edShareTitle || 'Kolaborator Dokumen'}</span>
            </h2>
            <p className="ed-collab-modal-subtitle">
              Kelola akses kolaborator dan pantau aktivitas pengguna di ruang kerja ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ed-comment-icon-btn"
            aria-label="Tutup"
            title="Tutup (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="ed-collab-modal-body">
          {/* Invite form (Owner only) */}
          {isOwner && (
            <div>
              <label htmlFor="ed-collab-invite-input" className="ed-collab-label">
                Undang Pengguna Baru
              </label>
              <form onSubmit={handleInvite} className="ed-collab-invite-form">
                <input
                  id="ed-collab-invite-input"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={t.edInvitePlaceholder || 'Masukkan email, username, atau ID pengguna...'}
                  className="ed-collab-input"
                  disabled={isSubmitting}
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={isSubmitting || !identifier.trim()}
                  className="ed-collab-submit-btn"
                >
                  {isSubmitting ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <UserPlus size={14} />
                  )}
                  <span>{t.edInviteBtn || 'Undang'}</span>
                </button>
              </form>
            </div>
          )}

          {/* Feedback banners */}
          {errorMsg && (
            <div className="ed-collab-alert ed-collab-alert--error" role="alert">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="ed-comment-icon-btn ed-comment-icon-btn--danger"
                aria-label="Tutup pesan error"
              >
                <X size={13} />
              </button>
            </div>
          )}
          {successMsg && (
            <div className="ed-collab-alert ed-collab-alert--success" role="status">
              <span>{successMsg}</span>
              <button
                type="button"
                onClick={() => setSuccessMsg(null)}
                className="ed-comment-icon-btn"
                aria-label="Tutup pesan sukses"
              >
                <X size={13} />
              </button>
            </div>
          )}

          {/* Collaborator List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="ed-collab-label" style={{ margin: 0 }}>
                Pengguna di Ruang Kerja ({collaborators.length})
              </span>
              <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                Warna sorotan dialokasikan otomatis
              </span>
            </div>

            <div className="ed-collab-list">
              {collaborators.map((c) => {
                const theme = getAuthorColor(c.color_index, c.username);
                const presence = activePresence.find((p) => p.user_id === c.user_id);
                const isOnline = Boolean(presence);
                const isTyping = Boolean(presence?.is_typing);
                const initials = (c.username || 'U').slice(0, 2).toUpperCase();
                const isConfirming = confirmingRemoveId === c.user_id;

                return (
                  <div key={c.user_id} className="ed-collab-row">
                    <div className="ed-collab-row-left">
                      {/* Avatar with author color */}
                      <div
                        className="ed-collab-avatar"
                        style={{
                          backgroundColor: theme.badgeBg,
                          color: theme.text,
                          border: `1.5px solid ${theme.border}`,
                        }}
                      >
                        {initials}
                        {/* Live indicator dot */}
                        {isOnline && (
                          <span
                            className={`ed-collab-presence-dot ${
                              isTyping
                                ? 'ed-collab-presence-dot--typing'
                                : 'ed-collab-presence-dot--online'
                            }`}
                            title={isTyping ? 'Sedang mengetik...' : 'Online'}
                          />
                        )}
                      </div>

                      {/* Info */}
                      <div className="ed-collab-user-info">
                        <div className="ed-collab-name-row">
                          <span className="ed-collab-name">{c.username}</span>
                          {c.is_owner ? (
                            <span className="ed-collab-role-pill ed-collab-role-pill--owner">
                              <Shield size={10} />
                              <span>{t.edOwnerBadge || 'Pemilik'}</span>
                            </span>
                          ) : (
                            <span
                              className="ed-collab-role-pill ed-collab-role-pill--editor"
                              style={{
                                backgroundColor: theme.bg,
                                color: theme.text,
                                borderColor: `${theme.border}40`,
                              }}
                            >
                              Editor
                            </span>
                          )}
                        </div>
                        <div className="ed-collab-meta">
                          <span className="ed-collab-meta-email">
                            {c.email || 'Tanpa email'}
                          </span>
                          {isOnline && (
                            <>
                              <span>•</span>
                              <span className="ed-collab-meta-status">
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    backgroundColor: '#10b981',
                                    display: 'inline-block',
                                  }}
                                />
                                <span>
                                  {isTyping
                                    ? `Sedang mengedit ${presence?.active_clause || 'dokumen'}...`
                                    : 'Online'}
                                </span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions / Inline Remove Confirmation */}
                    <div className="ed-collab-actions">
                      {isOwner && !c.is_owner && (
                        isConfirming ? (
                          <div className="ed-collab-confirm-inline">
                            <span style={{ color: 'var(--danger-text)' }}>Hapus?</span>
                            <button
                              type="button"
                              onClick={() => void executeRemove(c.user_id)}
                              disabled={removingId === c.user_id}
                              className="ed-collab-confirm-btn ed-collab-confirm-btn--danger"
                            >
                              {removingId === c.user_id ? (
                                <Loader2 size={12} className="animate-spin" />
                              ) : (
                                'Ya'
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingRemoveId(null)}
                              disabled={removingId === c.user_id}
                              className="ed-collab-confirm-btn ed-collab-confirm-btn--cancel"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmingRemoveId(c.user_id)}
                            className="ed-collab-remove-btn"
                            title={t.edCollaboratorRemove || 'Hapus akses kolaborator'}
                            aria-label={`Hapus ${c.username}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="ed-collab-modal-foot">
          <button
            type="button"
            onClick={onClose}
            className="ed-btn ed-btn--secondary"
            style={{
              padding: '6px 14px',
              fontSize: '0.8rem',
              fontWeight: 600,
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-card)',
              color: 'var(--text-primary)',
              cursor: 'pointer',
            }}
          >
            Tutup
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
