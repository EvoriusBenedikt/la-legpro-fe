import { useState, useMemo } from 'react';
import {
  History,
  RotateCcw,
  Save,
  Sparkles,
  Users,
  CheckCheck,
  XCircle,
  Clock,
  ChevronDown,
  ChevronRight,
  Info,
  Loader2,
} from 'lucide-react';
import { useStrings } from '../../i18n';
import { useDateFormatters } from '../../format';
import { getAuthorColor } from './authorColors';
import EditorSuggestionCard, { type TrackedChange } from './EditorSuggestionCard';
import type { CollaboratorItem, ActivePresenceUser } from './EditorCollaboratorsModal';

export interface DocumentVersionItem {
  id: string;
  version_number: number;
  title: string;
  author_name: string;
  color_index: number;
  changes: TrackedChange[];
  created_at: string;
}

export interface EditorVersionRailProps {
  reportId?: string;
  isOwner: boolean;
  collaborators: CollaboratorItem[];
  activePresence: ActivePresenceUser[];
  trackedChanges: TrackedChange[];
  versions: DocumentVersionItem[];
  isLoadingVersions?: boolean;
  activeChangeId?: string | null;
  onSelectChange?: (id: string) => void;
  onAcceptChange: (change: TrackedChange) => void;
  onRejectChange: (change: TrackedChange) => void;
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onSaveVersion: (title?: string) => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
  onBakeCleanVersion?: () => Promise<void>;
  onOpenCollaboratorsModal: () => void;
  onHighlightChangeInDoc?: (changeId: string) => void;
}

export default function EditorVersionRail({
  isOwner,
  collaborators,
  activePresence,
  trackedChanges,
  versions,
  isLoadingVersions = false,
  activeChangeId,
  onSelectChange,
  onAcceptChange,
  onRejectChange,
  onAcceptAll,
  onRejectAll,
  onSaveVersion,
  onRestoreVersion,
  onBakeCleanVersion,
  onOpenCollaboratorsModal,
  onHighlightChangeInDoc,
}: EditorVersionRailProps) {
  const t = useStrings();
  const { formatDateTime } = useDateFormatters();

  const [activeAuthorFilter, setActiveAuthorFilter] = useState<string>('all');
  const [versionNote, setVersionNote] = useState('');
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [isBakingClean, setIsBakingClean] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [expandedVersionId, setExpandedVersionId] = useState<string | null>(null);
  const [selectedChangeId, setSelectedChangeId] = useState<string | null>(null);

  // Distinct authors in current tracked changes
  const changeAuthors = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of trackedChanges) {
      if (c.author) {
        map.set(c.author, c.colorIndex ?? 0);
      }
    }
    return Array.from(map.entries()).map(([author, colorIndex]) => ({
      author,
      colorIndex,
      count: trackedChanges.filter((ch) => ch.author === author).length,
    }));
  }, [trackedChanges]);

  // Filtered tracked changes
  const filteredChanges = useMemo(() => {
    if (activeAuthorFilter === 'all') return trackedChanges;
    return trackedChanges.filter((c) => c.author === activeAuthorFilter);
  }, [trackedChanges, activeAuthorFilter]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingVersion(true);
    try {
      await onSaveVersion(versionNote.trim() || undefined);
      setVersionNote('');
    } finally {
      setIsSavingVersion(false);
    }
  };

  const handleBakeClean = async () => {
    if (!onBakeCleanVersion) return;
    if (
      !confirm(
        t.edCleanHighlightsConfirm ||
          'Apakah Anda ingin membersihkan sorotan warna dan membakukan dokumen sebagai versi baru?',
      )
    ) {
      return;
    }
    setIsBakingClean(true);
    try {
      await onBakeCleanVersion();
    } finally {
      setIsBakingClean(false);
    }
  };

  const handleRestore = async (versionId: string) => {
    setRestoringVersionId(versionId);
    try {
      await onRestoreVersion(versionId);
      setConfirmRestoreId(null);
    } finally {
      setRestoringVersionId(null);
    }
  };

  return (
    <div className="ed-version-rail flex flex-col h-full bg-slate-50/50">
      {/* 1. Collaborators Legend Strip */}
      <div className="p-3 bg-white border-b border-slate-200">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Users className="w-3.5 h-3.5 text-indigo-600" />
            <span>Kolaborator & Warna</span>
          </div>
          <button
            type="button"
            onClick={onOpenCollaboratorsModal}
            className="text-[11px] text-indigo-600 hover:text-indigo-800 font-medium hover:underline flex items-center gap-1"
          >
            {isOwner ? '+ Undang / Kelola' : 'Lihat Semua'}
          </button>
        </div>

        {/* Horizontal scrollable pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {collaborators.map((c) => {
            const theme = getAuthorColor(c.color_index, c.username);
            const isOnline = activePresence.some((p) => p.user_id === c.user_id);
            const isTyping = activePresence.some(
              (p) => p.user_id === c.user_id && p.is_typing,
            );
            return (
              <div
                key={c.user_id}
                className="flex items-center gap-1.5 px-2 py-1 rounded-full text-xs shrink-0 border"
                style={{
                  backgroundColor: theme.bg,
                  borderColor: `${theme.border}40`,
                  color: theme.text,
                }}
                title={`${c.username} (${c.is_owner ? 'Pemilik' : 'Editor'})${
                  isTyping ? ' - Sedang mengetik' : isOnline ? ' - Online' : ''
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full relative shrink-0"
                  style={{ backgroundColor: theme.dot }}
                >
                  {isOnline && (
                    <span
                      className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-white ${
                        isTyping ? 'bg-amber-400 animate-ping' : 'bg-emerald-500'
                      }`}
                    />
                  )}
                </span>
                <span className="font-medium max-w-[85px] truncate">
                  {c.username}
                </span>
                {c.is_owner && (
                  <span className="text-[10px] font-bold opacity-75">★</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Save New Version Box */}
      <div className="p-3 bg-white border-b border-slate-200 shadow-sm">
        <form onSubmit={handleSave} className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-500" />
              {t.edSaveVersionBtn || 'Simpan Versi'}
            </span>
            <span className="text-[11px] text-slate-400">
              v{(versions[0]?.version_number ?? 0) + 1}
            </span>
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={versionNote}
              onChange={(e) => setVersionNote(e.target.value)}
              placeholder={
                t.edVersionTitlePlaceholder ||
                'Catatan versi (mis. Revisi Klausul 3)...'
              }
              className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-300 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:border-indigo-600 transition"
              disabled={isSavingVersion || isBakingClean}
            />
            <button
              type="submit"
              disabled={isSavingVersion || isBakingClean}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium rounded-md shadow-sm transition flex items-center gap-1 shrink-0"
            >
              {isSavingVersion ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Simpan</span>
            </button>
          </div>

          {/* Clean / Bake version button (Owner only, when changes exist) */}
          {isOwner && trackedChanges.length > 0 && onBakeCleanVersion && (
            <button
              type="button"
              onClick={handleBakeClean}
              disabled={isBakingClean || isSavingVersion}
              className="w-full mt-1.5 py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md text-[11px] font-medium transition flex items-center justify-center gap-1.5"
            >
              {isBakingClean ? (
                <Loader2 className="w-3 h-3 animate-spin text-emerald-700" />
              ) : (
                <Sparkles className="w-3 h-3 text-emerald-600" />
              )}
              <span>{t.edCleanHighlightsBtn || 'Bersihkan Sorotan & Buat Versi Baku'}</span>
            </button>
          )}
        </form>
      </div>

      {/* Scrollable sections */}
      <div className="flex-1 overflow-y-auto p-3 space-y-5">
        {/* SECTION 1: Current Highlighted Edits */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <span>{t.edLiveEditsHeading || 'Sorotan Edit Saat Ini'}</span>
                <span className="px-1.5 py-0.2 bg-slate-200 text-slate-700 rounded-full text-[10px] font-bold">
                  {trackedChanges.length}
                </span>
              </h3>
            </div>
            {trackedChanges.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onAcceptAll}
                  className="px-2 py-0.5 text-[11px] font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-200 transition flex items-center gap-1"
                  title={t.edAcceptAll || 'Terima Semua'}
                >
                  <CheckCheck className="w-3 h-3" />
                  <span>Terima Semua</span>
                </button>
                <button
                  type="button"
                  onClick={onRejectAll}
                  className="px-2 py-0.5 text-[11px] font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded border border-red-200 transition flex items-center gap-1"
                  title={t.edRejectAll || 'Tolak Semua'}
                >
                  <XCircle className="w-3 h-3" />
                  <span>Tolak</span>
                </button>
              </div>
            )}
          </div>

          {/* Author filter pills */}
          {changeAuthors.length > 1 && (
            <div className="flex items-center gap-1 mb-2.5 overflow-x-auto pb-1 scrollbar-none">
              <button
                type="button"
                onClick={() => setActiveAuthorFilter('all')}
                className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition shrink-0 ${
                  activeAuthorFilter === 'all'
                    ? 'bg-slate-800 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                Semua ({trackedChanges.length})
              </button>
              {changeAuthors.map((a) => {
                const theme = getAuthorColor(a.colorIndex, a.author);
                const isActive = activeAuthorFilter === a.author;
                return (
                  <button
                    key={a.author}
                    type="button"
                    onClick={() => setActiveAuthorFilter(a.author)}
                    className="px-2 py-0.5 rounded-full text-[11px] font-medium transition shrink-0 flex items-center gap-1 border"
                    style={{
                      backgroundColor: isActive ? theme.border : theme.bg,
                      color: isActive ? '#ffffff' : theme.text,
                      borderColor: theme.border,
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{
                        backgroundColor: isActive ? '#ffffff' : theme.dot,
                      }}
                    />
                    <span>{a.author}</span>
                    <span className="opacity-80">({a.count})</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* List of changes */}
          {filteredChanges.length === 0 ? (
            <div className="p-4 bg-white rounded-lg border border-dashed border-slate-200 text-center">
              <p className="text-xs text-slate-500">
                {t.edEmptyChanges || 'Tidak ada perubahan tersorot saat ini.'}
              </p>
              <p className="text-[11px] text-slate-400 mt-1">
                {t.edAutoHighlightHint ||
                  'Setiap ketikan atau revisi AI otomatis disorot sesuai warna pengguna.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredChanges.map((change) => (
                <EditorSuggestionCard
                  key={change.id}
                  change={change}
                  isActive={(activeChangeId ?? selectedChangeId) === change.id}
                  onSelect={(id) => {
                    setSelectedChangeId(id);
                    if (onSelectChange) onSelectChange(id);
                    if (onHighlightChangeInDoc) onHighlightChangeInDoc(id);
                  }}
                  onAccept={() => onAcceptChange(change)}
                  onReject={() => onRejectChange(change)}
                />
              ))}
            </div>
          )}
        </div>

        {/* SECTION 2: Document Version History */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>{t.edVersionHistoryHeading || 'Riwayat Versi Dokumen'}</span>
              <span className="px-1.5 py-0.2 bg-slate-200 text-slate-700 rounded-full text-[10px] font-bold">
                {versions.length}
              </span>
            </h3>
          </div>

          {isLoadingVersions ? (
            <div className="p-4 flex items-center justify-center text-slate-400 text-xs gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Memuat riwayat versi...</span>
            </div>
          ) : versions.length === 0 ? (
            <div className="p-4 bg-white rounded-lg border border-slate-200 text-center text-xs text-slate-500">
              Belum ada snapshot versi tersimpan.
            </div>
          ) : (
            <div className="space-y-2.5">
              {versions.map((ver, idx) => {
                const theme = getAuthorColor(ver.color_index, ver.author_name);
                const isLatest = idx === 0;
                const isExpanded = expandedVersionId === ver.id;
                const isConfirming = confirmRestoreId === ver.id;
                const isRestoring = restoringVersionId === ver.id;

                return (
                  <div
                    key={ver.id}
                    className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs hover:border-slate-300 transition-colors"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                          v{ver.version_number}
                        </span>
                        {isLatest && (
                          <span className="px-1.5 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 rounded border border-emerald-200">
                            Terbaru
                          </span>
                        )}
                        <span className="text-xs font-semibold text-slate-900 truncate max-w-[150px]">
                          {ver.title || `Versi ${ver.version_number}`}
                        </span>
                      </div>

                      {/* Expand / collapse button */}
                      {ver.changes && ver.changes.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedVersionId(isExpanded ? null : ver.id)
                          }
                          className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
                          title="Lihat detail revisi"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Meta: author & timestamp */}
                    <div className="flex items-center gap-2 mt-2 text-[11px] text-slate-500">
                      <div className="flex items-center gap-1">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: theme.dot }}
                        />
                        <span className="font-medium text-slate-700">
                          {ver.author_name}
                        </span>
                      </div>
                      <span>•</span>
                      <span>{formatDateTime(ver.created_at)}</span>
                    </div>

                    {/* Changes summary */}
                    {ver.changes && ver.changes.length > 0 && (
                      <div className="mt-1.5 text-[11px] text-slate-500 flex items-center gap-1">
                        <Info className="w-3 h-3 text-slate-400" />
                        <span>{ver.changes.length} perubahan dicatat</span>
                      </div>
                    )}

                    {/* Expanded changes list */}
                    {isExpanded && ver.changes && ver.changes.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                        {ver.changes.slice(0, 5).map((ch, chIdx) => (
                          <div
                            key={ch.id || chIdx}
                            className="p-1.5 rounded bg-slate-50 text-[11px] text-slate-700 flex items-center justify-between gap-2"
                          >
                            <span className="truncate">
                              {ch.insertedText
                                ? `+ "${ch.insertedText.slice(0, 40)}..."`
                                : `- "${ch.deletedText?.slice(0, 40)}..."`}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {ch.author}
                            </span>
                          </div>
                        ))}
                        {ver.changes.length > 5 && (
                          <p className="text-[10px] text-slate-400 italic text-center">
                            dan {ver.changes.length - 5} perubahan lainnya
                          </p>
                        )}
                      </div>
                    )}

                    {/* Restore action */}
                    <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-end">
                      {isConfirming ? (
                        <div className="flex items-center gap-1.5 animate-in fade-in">
                          <span className="text-[11px] text-amber-700 font-medium">
                            Pulihkan versi ini?
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRestore(ver.id)}
                            disabled={isRestoring}
                            className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded text-[11px] font-medium shadow-xs transition flex items-center gap-1"
                          >
                            {isRestoring && (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            )}
                            <span>Ya, Pulihkan</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRestoreId(null)}
                            disabled={isRestoring}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded text-[11px] transition"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(ver.id)}
                          className="px-2 py-1 text-slate-600 hover:text-indigo-700 hover:bg-indigo-50 rounded text-[11px] font-medium transition flex items-center gap-1"
                          title={t.edRestoreVersionBtn || 'Pulihkan Versi Ini'}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>{t.edRestoreVersionBtn || 'Pulihkan'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

