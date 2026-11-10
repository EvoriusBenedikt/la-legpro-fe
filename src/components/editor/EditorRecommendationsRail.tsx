import { useState, useEffect, useRef } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import type { EditorRecommendation } from './recommendationMatcher';
import EditorRecommendationCard from './EditorRecommendationCard';

export interface EditorRecommendationsRailProps {
  recommendations: EditorRecommendation[];
  activeRecId: string | null;
  generatingRecId: string | null;
  disabled?: boolean;
  onSelect: (id: string) => void;
  onTextChange: (id: string, newText: string) => void;
  onAiRefine: (id: string) => void;
  onApply: (id: string) => void;
  onDismiss: (id: string) => void;
  onApplyAll?: () => void;
}

export type RecFilter = 'all' | 'fatal' | 'beresiko' | 'pending';

export default function EditorRecommendationsRail({
  recommendations,
  activeRecId,
  generatingRecId,
  disabled = false,
  onSelect,
  onTextChange,
  onAiRefine,
  onApply,
  onDismiss,
  onApplyAll,
}: EditorRecommendationsRailProps) {
  const [filter, setFilter] = useState<RecFilter>('pending');
  const listRef = useRef<HTMLDivElement | null>(null);

  const totalCount = recommendations.length;
  const pendingList = recommendations.filter((r) => r.state === 'pending');
  const appliedCount = recommendations.filter((r) => r.state === 'applied').length;
  const fatalPendingCount = pendingList.filter((r) => r.status === 'FATAL').length;
  const beresikoPendingCount = pendingList.filter((r) => r.status === 'BERESIKO').length;

  const filteredList = recommendations.filter((r) => {
    if (filter === 'fatal') return r.status === 'FATAL';
    if (filter === 'beresiko') return r.status === 'BERESIKO';
    if (filter === 'pending') return r.state === 'pending';
    return true; // 'all'
  });

  // Auto-scroll active card into view
  useEffect(() => {
    if (!activeRecId || !listRef.current) return;
    const cardEl = listRef.current.querySelector<HTMLElement>(`[aria-label*="${activeRecId}"]`);
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeRecId]);

  return (
    <div className="ed-rec-rail" aria-label="Rekomendasi AI">
      {/* Rail Subheader / Toolbar */}
      <div className="ed-rec-rail-toolbar">
        <div className="ed-rec-rail-title-row">
          <div className="ed-rec-rail-title">
            <Sparkles size={15} className="text-amber-500 shrink-0" aria-hidden="true" />
            <strong>Rekomendasi Klausul</strong>
            {pendingList.length > 0 && (
              <span className="ed-rec-counter-pill">{pendingList.length}</span>
            )}
          </div>

          {onApplyAll && pendingList.length > 1 && (
            <button
              type="button"
              className="ed-rec-apply-all-btn"
              disabled={disabled}
              onClick={onApplyAll}
              title="Terapkan semua rekomendasi sekaligus"
            >
              <CheckCheck size={13} aria-hidden="true" />
              <span>Terapkan Semua</span>
            </button>
          )}
        </div>

        {/* Severity summary banner */}
        <div className="ed-rec-summary-bar">
          {fatalPendingCount > 0 && (
            <span className="ed-rec-sum-item ed-rec-sum-item--fatal">
              <AlertOctagon size={12} /> {fatalPendingCount} Fatal
            </span>
          )}
          {beresikoPendingCount > 0 && (
            <span className="ed-rec-sum-item ed-rec-sum-item--beresiko">
              <AlertTriangle size={12} /> {beresikoPendingCount} Beresiko
            </span>
          )}
          {appliedCount > 0 && (
            <span className="ed-rec-sum-item ed-rec-sum-item--applied">
              <CheckCircle2 size={12} /> {appliedCount} Diterapkan
            </span>
          )}
        </div>

        {/* Filter Pills */}
        <div className="ed-rec-filters" role="group" aria-label="Filter Rekomendasi">
          <button
            type="button"
            className="ed-filter-pill"
            aria-pressed={filter === 'pending'}
            onClick={() => setFilter('pending')}
          >
            Perlu Ditinjau ({pendingList.length})
          </button>
          <button
            type="button"
            className="ed-filter-pill"
            aria-pressed={filter === 'fatal'}
            onClick={() => setFilter('fatal')}
          >
            Fatal ({recommendations.filter((r) => r.status === 'FATAL').length})
          </button>
          <button
            type="button"
            className="ed-filter-pill"
            aria-pressed={filter === 'beresiko'}
            onClick={() => setFilter('beresiko')}
          >
            Beresiko ({recommendations.filter((r) => r.status === 'BERESIKO').length})
          </button>
          <button
            type="button"
            className="ed-filter-pill"
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            Semua ({totalCount})
          </button>
        </div>
      </div>

      {/* Recommendations Cards List */}
      <div ref={listRef} className="ed-rec-list">
        {filteredList.length > 0 ? (
          filteredList.map((rec) => (
            <EditorRecommendationCard
              key={rec.id}
              recommendation={rec}
              isActive={activeRecId === rec.id}
              isGeneratingAi={generatingRecId === rec.id}
              disabled={disabled}
              onSelect={onSelect}
              onTextChange={onTextChange}
              onAiRefine={onAiRefine}
              onApply={onApply}
              onDismiss={onDismiss}
            />
          ))
        ) : (
          <div className="ed-rec-empty-state">
            <CheckCircle2 size={36} className="text-emerald-500 mx-auto mb-2" />
            <h4 className="ed-rec-empty-title">
              {totalCount === 0
                ? 'Tidak Ada Risiko Ditemukan'
                : 'Semua Rekomendasi Selesai'}
            </h4>
            <p className="ed-rec-empty-desc">
              {totalCount === 0
                ? 'Dokumen ini memiliki kepatuhan 100% dan tidak memerlukan klausul perbaikan.'
                : 'Seluruh klausul yang ditinjau telah diselesaikan atau disesuaikan dengan dokumen Anda.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

