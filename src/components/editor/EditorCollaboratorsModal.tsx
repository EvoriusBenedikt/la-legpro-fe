import React, { useState } from 'react';
import { UserPlus, X, Trash2, Shield, Circle, Loader2 } from 'lucide-react';
import api from '../../services/api';
import { useStrings } from '../../i18n';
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
  const [identifier, setIdentifier] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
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

  const handleRemove = async (userId: string, username: string) => {
    if (!confirm(`Hapus akses kolaborator "${username}" dari ruang kerja ini?`)) {
      return;
    }
    setRemovingId(userId);
    setErrorMsg(null);
    try {
      await api.delete(`/api/contracts/${reportId}/collaborators/${userId}`);
      const next = collaborators.filter((c) => c.user_id !== userId);
      onUpdated(next);
    } catch (err: any) {
      const detail = err?.response?.data?.detail || 'Gagal menghapus kolaborator';
      setErrorMsg(detail);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4 animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-indigo-600" />
              {t.edShareTitle || 'Kolaborator Dokumen'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kelola kolaborator dan pantau aktivitas pengguna di ruang kerja ini.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Invite form (Owner only) */}
          {isOwner && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Undang Pengguna Baru
              </label>
              <form onSubmit={handleInvite} className="flex gap-2">
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={t.edInvitePlaceholder || 'Masukkan email, username, atau ID pengguna...'}
                  className="flex-1 px-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 transition"
                  disabled={isSubmitting}
                />
                <button
                  type="submit"
                  disabled={isSubmitting || !identifier.trim()}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg shadow-sm transition flex items-center gap-1.5"
                >
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
                  {t.edInviteBtn || 'Undang'}
                </button>
              </form>
            </div>
          )}

          {/* Feedback banners */}
          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center justify-between">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-red-500 hover:text-red-700 ml-2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-lg flex items-center justify-between">
              <span>{successMsg}</span>
              <button
                type="button"
                onClick={() => setSuccessMsg(null)}
                className="text-emerald-500 hover:text-emerald-700 ml-2"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Collaborator List */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                Pengguna di Ruang Kerja ({collaborators.length})
              </span>
              <span className="text-[11px] text-slate-400">
                Warna sorotan otomatis dialokasikan
              </span>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 overflow-hidden">
              {collaborators.map((c) => {
                const theme = getAuthorColor(c.color_index, c.username);
                const presence = activePresence.find((p) => p.user_id === c.user_id);
                const isOnline = Boolean(presence);
                const isTyping = Boolean(presence?.is_typing);
                const initials = (c.username || 'U').slice(0, 2).toUpperCase();

                return (
                  <div
                    key={c.user_id}
                    className="p-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Avatar with author color */}
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 relative"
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
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                              isTyping ? 'bg-amber-500 animate-ping' : 'bg-emerald-500'
                            }`}
                            title={isTyping ? 'Sedang mengetik...' : 'Online'}
                          />
                        )}
                      </div>

                      {/* Info */}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-slate-900 truncate">
                            {c.username}
                          </span>
                          {c.is_owner ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Shield className="w-3 h-3" />
                              {t.edOwnerBadge || 'Pemilik'}
                            </span>
                          ) : (
                            <span
                              className="text-[11px] font-medium px-2 py-0.5 rounded-full"
                              style={{
                                backgroundColor: theme.bg,
                                color: theme.text,
                                border: `1px solid ${theme.border}40`,
                              }}
                            >
                              Editor
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                          <span className="truncate">{c.email || 'Tanpa email'}</span>
                          {isOnline && (
                            <>
                              <span>•</span>
                              <span className="text-emerald-600 font-medium flex items-center gap-1">
                                <Circle className="w-2 h-2 fill-emerald-500 text-emerald-500" />
                                {isTyping
                                  ? `Sedang mengedit ${presence?.active_clause || 'dokumen'}...`
                                  : 'Online'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div>
                      {isOwner && !c.is_owner && (
                        <button
                          type="button"
                          onClick={() => handleRemove(c.user_id, c.username)}
                          disabled={removingId === c.user_id}
                          className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition"
                          title={t.edCollaboratorRemove || 'Hapus akses'}
                          aria-label={`Hapus ${c.username}`}
                        >
                          {removingId === c.user_id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-red-600" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 text-sm font-medium rounded-lg border border-slate-300 shadow-sm transition"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}

