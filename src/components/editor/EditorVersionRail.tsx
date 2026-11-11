import { useState, useMemo } from 'react';
import {
  History,
  RotateCcw,
  Save,
  Sparkles,
  Users,
  Check,
  X,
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
  const [confirmingBakeClean, setConfirmingBakeClean] = useState(false);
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

  const handleExecuteBakeClean = async () => {
    if (!onBakeCleanVersion) return;
    setIsBakingClean(true);
    try {
      await onBakeCleanVersion();
      setConfirmingBakeClean(false);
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

  const nextVersionNum = (versions[0]?.version_number ?? 0) + 1;

  return (
    <div className="ed-version-rail">
      {/* 1. Collaborators Legend Strip */}
      <div className="ed-ver-box">
        <div className="ed-ver-box-head">
          <div className="ed-ver-box-title">
            <Users size={14} className="text-indigo-600 shrink-0" aria-hidden="true" />
            <span>Kolaborator & Warna</span>
          </div>
          <button
            type="button"
            onClick={onOpenCollaboratorsModal}
            className="ed-ver-link-btn"
          >
            {isOwner ? '+ Undang / Kelola' : 'Lihat Semua'}
          </button>
        </div>

        {/* Horizontal scrollable pills */}
        <div className="ed-ver-collab-chips">
          {collaborators.map((c) => {
            const theme = getAuthorColor(c.color_index, c.username);
            const isOnline = activePresence.some((p) => p.user_id === c.user_id);
            const isTyping = activePresence.some(
              (p) => p.user_id === c.user_id && p.is_typing
            );
            return (
              <div
                key={c.user_id}
                className="ed-ver-collab-chip"
                style={{
                  backgroundColor: theme.bg,
                  borderColor: `${theme.border}40`,
                  color: theme.text,
                }}
                title={`${c.username} (${c.is_owner ? 'Pemilik' : 'Editor'})${
                  isTyping ? ' - Sedang mengetik...' : isOnline ? ' - Online' : ''
                }`}
              >
                <span
                  className="ed-ver-chip-dot"
                  style={{ backgroundColor: theme.dot }}
                >
                  {isOnline && (
                    <span
                      className={`ed-ver-chip-ping ${
                        isTyping
                          ? 'ed-ver-chip-ping--typing'
                          : 'ed-ver-chip-ping--online'
                      }`}
                    />
                  )}
                </span>
                <span style={{ maxWidth: 85, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {c.username}
                </span>
                {c.is_owner && (
                  <span style={{ fontSize: '0.65rem', fontWeight: 700, opacity: 0.8 }}>★</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Save New Version Box */}
      <div className="ed-ver-box">
        <div className="ed-ver-box-head">
          <div className="ed-ver-box-title">
            <History size={14} style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>{t.edSaveVersionBtn || 'Simpan Snapshot Versi'}</span>
          </div>
          <span className="ed-ver-count-pill">v{nextVersionNum}</span>
        </div>

        <form onSubmit={handleSave} className="ed-ver-save-row">
          <input
            type="text"
            value={versionNote}
            onChange={(e) => setVersionNote(e.target.value)}
            placeholder={
              t.edVersionTitlePlaceholder ||
              'Catatan versi (mis. Revisi Klausul 3)...'
            }
            className="ed-ver-input"
            disabled={isSavingVersion || isBakingClean}
          />
          <button
            type="submit"
            disabled={isSavingVersion || isBakingClean}
            className="ed-ver-save-btn"
          >
            {isSavingVersion ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <Save size={13} />
            )}
            <span>Simpan</span>
          </button>
        </form>

        {/* Clean / Bake version button (Owner only, when changes exist) */}
        {isOwner && trackedChanges.length > 0 && onBakeCleanVersion && (
          confirmingBakeClean ? (
            <div className="ed-ver-bake-confirm">
              <span style={{ fontWeight: 550 }}>Bakukan semua sorotan?</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => void handleExecuteBakeClean()}
                  disabled={isBakingClean}
                  className="ed-collab-confirm-btn"
                  style={{
                    background: '#10b981',
                    color: '#ffffff',
                    border: '1px solid #059669',
                  }}
                >
                  {isBakingClean ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    'Ya, Bakukan'
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingBakeClean(false)}
                  disabled={isBakingClean}
                  className="ed-collab-confirm-btn ed-collab-confirm-btn--cancel"
                >
                  Batal
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingBakeClean(true)}
              disabled={isBakingClean || isSavingVersion}
              className="ed-ver-bake-btn"
            >
              <Sparkles size={13} />
              <span>{t.edCleanHighlightsBtn || 'Bersihkan Sorotan & Buat Versi Baku'}</span>
            </button>
          )
        )}
      </div>

      {/* 3. Section 1: Live Highlighted Edits */}
      <div className="ed-ver-section">
        <div className="ed-ver-section-head">
          <div className="ed-ver-section-title">
            <span>{t.edLiveEditsHeading || 'Sorotan Edit Saat Ini'}</span>
            <span className="ed-ver-count-pill">{trackedChanges.length}</span>
          </div>
          {trackedChanges.length > 0 && (
            <div style={{ display: 'flex', gap: 4 }}>
              <button
                type="button"
                onClick={onAcceptAll}
                className="ed-bulk-btn ed-bulk-btn--accept"
                title={t.edAcceptAll || 'Terima Semua Perubahan'}
              >
                <Check size={12} aria-hidden="true" />
                <span>Terima Semua</span>
              </button>
              <button
                type="button"
                onClick={onRejectAll}
                className="ed-bulk-btn ed-bulk-btn--reject"
                title={t.edRejectAll || 'Tolak Semua Perubahan'}
              >
                <X size={12} aria-hidden="true" />
                <span>Tolak</span>
              </button>
            </div>
          )}
        </div>

        {/* Author filter pills */}
        {changeAuthors.length > 1 && (
          <div className="ed-rec-filters" role="group" aria-label="Filter Penulis">
            <button
              type="button"
              onClick={() => setActiveAuthorFilter('all')}
              className="ed-filter-pill"
              aria-pressed={activeAuthorFilter === 'all'}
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
                  className="ed-filter-pill"
                  aria-pressed={isActive}
                  style={
                    isActive
                      ? {
                          backgroundColor: theme.bg,
                          color: theme.text,
                          borderColor: theme.border,
                        }
                      : undefined
                  }
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      backgroundColor: theme.dot,
                      display: 'inline-block',
                      marginRight: 4,
                    }}
                  />
                  <span>{a.author}</span>
                  <span style={{ opacity: 0.75, marginLeft: 3 }}>({a.count})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* List of changes */}
        {filteredChanges.length === 0 ? (
          <div
            style={{
              padding: '16px',
              border: '1px dashed var(--border-color)',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-card)',
              textAlign: 'center',
            }}
          >
            <p style={{ margin: 0, fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              {t.edEmptyChanges || 'Tidak ada perubahan tersorot saat ini.'}
            </p>
            <p
              style={{
                margin: '4px 0 0',
                fontSize: '0.71rem',
                color: 'var(--text-secondary)',
                opacity: 0.8,
              }}
            >
              {t.edAutoHighlightHint ||
                'Setiap ketikan atau revisi AI otomatis disorot sesuai warna pengguna.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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

      {/* 4. Section 2: Document Version History */}
      <div className="ed-ver-section">
        <div className="ed-ver-section-head">
          <div className="ed-ver-section-title">
            <Clock size={14} style={{ color: 'var(--text-secondary)' }} aria-hidden="true" />
            <span>{t.edVersionHistoryHeading || 'Riwayat Versi Dokumen'}</span>
            <span className="ed-ver-count-pill">{versions.length}</span>
          </div>
        </div>

        {isLoadingVersions ? (
          <div
            style={{
              padding: '18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              fontSize: '0.77rem',
              color: 'var(--text-secondary)',
            }}
          >
            <Loader2 size={15} className="animate-spin text-indigo-600" />
            <span>Memuat riwayat versi...</span>
          </div>
        ) : versions.length === 0 ? (
          <div
            style={{
              padding: '16px',
              border: '1px solid var(--border-color)',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-card)',
              textAlign: 'center',
              fontSize: '0.78rem',
              color: 'var(--text-secondary)',
            }}
          >
            Belum ada snapshot versi tersimpan.
          </div>
        ) : (
          <div className="ed-ver-timeline">
            {versions.map((ver, idx) => {
              const theme = getAuthorColor(ver.color_index, ver.author_name);
              const isLatest = idx === 0;
              const isExpanded = expandedVersionId === ver.id;
              const isConfirming = confirmRestoreId === ver.id;
              const isRestoring = restoringVersionId === ver.id;

              return (
                <div
                  key={ver.id}
                  className={'ed-ver-card' + (isLatest ? ' ed-ver-card--latest' : '')}
                >
                  {/* Header */}
                  <div className="ed-ver-card-head">
                    <div className="ed-ver-badge-row">
                      <span className="ed-ver-badge">v{ver.version_number}</span>
                      {isLatest && (
                        <span className="ed-ver-latest-pill">Terbaru</span>
                      )}
                      <span className="ed-ver-title">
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
                        className="ed-ver-expand-btn"
                        title={isExpanded ? 'Tutup detail revisi' : 'Lihat detail revisi'}
                        aria-expanded={isExpanded}
                      >
                        {isExpanded ? (
                          <ChevronDown size={14} />
                        ) : (
                          <ChevronRight size={14} />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Meta: author & timestamp */}
                  <div className="ed-ver-meta">
                    <div className="ed-ver-author-wrap">
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          backgroundColor: theme.dot,
                          display: 'inline-block',
                        }}
                      />
                      <span>{ver.author_name}</span>
                    </div>
                    <span>•</span>
                    <span>{formatDateTime(ver.created_at)}</span>
                  </div>

                  {/* Changes summary */}
                  {ver.changes && ver.changes.length > 0 && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: '0.71rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Info size={12} style={{ opacity: 0.7 }} />
                      <span>{ver.changes.length} perubahan dicatat</span>
                    </div>
                  )}

                  {/* Expanded changes list */}
                  {isExpanded && ver.changes && ver.changes.length > 0 && (
                    <div className="ed-ver-diff-list">
                      {ver.changes.slice(0, 5).map((ch, chIdx) => (
                        <div key={ch.id || chIdx} className="ed-ver-diff-item">
                          <span className="ed-ver-diff-text">
                            {ch.insertedText
                              ? `+ "${ch.insertedText.slice(0, 42)}..."`
                              : `- "${ch.deletedText?.slice(0, 42)}..."`}
                          </span>
                          <span className="ed-ver-diff-author">{ch.author}</span>
                        </div>
                      ))}
                      {ver.changes.length > 5 && (
                        <p
                          style={{
                            margin: '2px 0 0',
                            fontSize: '0.67rem',
                            fontStyle: 'italic',
                            textAlign: 'center',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          dan {ver.changes.length - 5} perubahan lainnya
                        </p>
                      )}
                    </div>
                  )}

                  {/* Restore action */}
                  <div className="ed-ver-card-foot">
                    {isConfirming ? (
                      <div className="ed-ver-confirm-row">
                        <span style={{ color: 'var(--warning-text)', fontWeight: 600 }}>
                          Pulihkan versi ini?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRestore(ver.id)}
                          disabled={isRestoring}
                          className="ed-collab-confirm-btn"
                          style={{
                            background: '#d97706',
                            color: '#ffffff',
                            border: '1px solid #b45309',
                          }}
                        >
                          {isRestoring ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            'Ya, Pulihkan'
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRestoreId(null)}
                          disabled={isRestoring}
                          className="ed-collab-confirm-btn ed-collab-confirm-btn--cancel"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreId(ver.id)}
                        className="ed-ver-restore-btn"
                        title={t.edRestoreVersionBtn || 'Pulihkan Versi Ini'}
                      >
                        <RotateCcw size={12} />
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
  );
}
