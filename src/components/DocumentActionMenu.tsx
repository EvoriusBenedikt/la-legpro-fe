import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  MoreVertical,
  Pencil,
  Download,
  Trash2,
  Tag,
  ChevronRight,
  Check,
  FileDown,
  RefreshCw,
  GitCompare,
  Bell,
  BellOff,
} from 'lucide-react';
import { useStrings } from '../i18n';
import './DocumentActionMenu.css';

export type ReviewStatus = 'draft' | 'in_progress' | 'needs_revision' | 'done';

export const STATUS_CONFIG: Record<ReviewStatus, { label: string; desc: string; color: string; printColor: string; bg: string }> = {
  draft: {
    label: 'Draf',
    desc: 'Draf dokumen baru',
    color: 'var(--text-secondary)',
    printColor: '#475569',
    bg: 'rgba(100, 116, 139, 0.14)',
  },
  in_progress: {
    label: 'Dalam Tinjauan',
    desc: 'Sedang ditinjau tim legal',
    color: 'var(--warning-text)',
    printColor: '#b45309',
    bg: 'rgba(217, 119, 6, 0.14)',
  },
  needs_revision: {
    label: 'Perlu Revisi',
    desc: 'Ditemukan klausul berisiko',
    color: 'var(--danger-text)',
    printColor: '#b91c1c',
    bg: 'rgba(220, 38, 38, 0.14)',
  },
  done: {
    label: 'Selesai',
    desc: 'Disetujui & selesai ditinjau',
    color: 'var(--success-text)',
    printColor: '#15803d',
    bg: 'rgba(5, 150, 105, 0.14)',
  },
};

interface DocumentActionMenuProps {
  doc: {
    id: string;
    filename: string;
    company_name: string | null;
    review_status?: ReviewStatus;
  };
  onRename: () => void;
  onDelete: () => void;
  onStatusChange: (status: ReviewStatus) => void;
  onDownloadOriginal: () => void;
  onExportReport: () => void;
  onExportSummary?: () => void;
  onReanalyze: () => void;
  onCompare: () => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
}

export default function DocumentActionMenu({
  doc,
  onRename,
  onDelete,
  onStatusChange,
  onDownloadOriginal,
  onExportReport,
  onExportSummary,
  onReanalyze,
  onCompare,
  isMuted = false,
  onToggleMute,
}: DocumentActionMenuProps) {
  const t = useStrings();
  const [isOpen, setIsOpen] = useState(false);
  const [activeSubmenu, setActiveSubmenu] = useState<'status' | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; alignRight: boolean }>({
    top: 0,
    left: 0,
    alignRight: false,
  });

  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const currentStatus: ReviewStatus = doc.review_status || 'draft';

  // Toggle & compute menu placement
  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isOpen) {
      setIsOpen(false);
      setActiveSubmenu(null);
      return;
    }

    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const menuWidth = 240;
      const spaceRight = window.innerWidth - rect.right;
      // If there's less than 480px on the right, align menu or submenu left to avoid viewport overflow
      const alignRight = spaceRight < 320;

      // Position below the button; flip above if too close to bottom
      const spaceBottom = window.innerHeight - rect.bottom;
      const menuHeightEstimate = 220;
      const top = spaceBottom < menuHeightEstimate
        ? Math.max(12, rect.top - menuHeightEstimate)
        : rect.bottom + 6;
      const left = alignRight
        ? Math.max(12, rect.right - menuWidth)
        : Math.min(window.innerWidth - menuWidth - 12, rect.left);

      setCoords({ top, left, alignRight });
      setIsOpen(true);
      setActiveSubmenu(null);
    }
  };

  // Close when clicking outside, scrolling, or pressing Escape
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
        setActiveSubmenu(null);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setActiveSubmenu(null);
      }
    };

    const handleScroll = () => {
      setIsOpen(false);
      setActiveSubmenu(null);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen]);

  const menuContent = isOpen && (
    <div
      ref={menuRef}
      className="win11-menu-portal"
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        left: `${coords.left}px`,
        zIndex: 9999,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* ── Windows 11 Top Quick-Actions Strip ── */}
      <div className="win11-quick-bar">
        <button
          type="button"
          className="win11-quick-btn"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
            onRename();
          }}
          title="Ubah Nama"
        >
          <Pencil size={15} />
          <span>Rename</span>
        </button>

        <button
          type="button"
          className="win11-quick-btn"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
            onDownloadOriginal();
          }}
          title="Unduh Berkas Asli"
        >
          <Download size={15} />
          <span>Unduh</span>
        </button>

        <button
          type="button"
          className="win11-quick-btn win11-quick-btn--danger"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
            onDelete();
          }}
          title="Hapus Dokumen"
        >
          <Trash2 size={15} />
          <span>Hapus</span>
        </button>
      </div>

      <div className="win11-divider" />

      {/* ── Menu List Items with Flyout Taxonomy ── */}
      <div className="win11-menu-list">
        {/* Submenu: Status Dokumen */}
        <div
          className={`win11-menu-item win11-menu-item--has-sub ${activeSubmenu === 'status' ? 'is-active' : ''}`}
          role="menuitem"
          tabIndex={0}
          aria-haspopup="menu"
          aria-expanded={activeSubmenu === 'status'}
          onMouseEnter={() => setActiveSubmenu('status')}
          onClick={(e) => {
            e.stopPropagation();
            setActiveSubmenu((prev) => (prev === 'status' ? null : 'status'));
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
              e.preventDefault();
              e.stopPropagation();
              setActiveSubmenu('status');
            } else if (e.key === 'ArrowLeft' || e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setActiveSubmenu(null);
            }
          }}
        >
          <div className="win11-item-left">
            <Tag size={15} className="win11-item-icon" style={{ color: 'var(--accent-color)' }} aria-hidden="true" />
            <span>Status Dokumen</span>
          </div>

          <div className="win11-item-right">
            <span
              className="win11-mini-chip"
              style={{
                color: STATUS_CONFIG[currentStatus].color,
                background: STATUS_CONFIG[currentStatus].bg,
              }}
            >
              {STATUS_CONFIG[currentStatus].label}
            </span>
            <ChevronRight size={14} className="win11-chevron" />
          </div>

          {/* Windows 11 Nested Submenu Flyout */}
          {activeSubmenu === 'status' && (
            <div
              className={`win11-submenu-flyout ${coords.alignRight ? 'win11-submenu--left' : 'win11-submenu--right'}`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="win11-submenu-header">Pilih Status Review</div>
              {(['draft', 'in_progress', 'needs_revision', 'done'] as ReviewStatus[]).map((st) => {
                const conf = STATUS_CONFIG[st];
                const isSelected = st === currentStatus;
                return (
                  <button
                    key={st}
                    type="button"
                    className={`win11-submenu-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onStatusChange(st);
                      setIsOpen(false);
                      setActiveSubmenu(null);
                    }}
                  >
                    <span
                      className="win11-status-dot"
                      style={{ backgroundColor: conf.color }}
                    />
                    <div className="win11-submenu-copy">
                      <span className="win11-submenu-label">{conf.label}</span>
                      <small className="win11-submenu-desc">{conf.desc}</small>
                    </div>
                    {isSelected && <Check size={14} className="win11-check shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="win11-divider" />

        {onToggleMute && (
          <button
            type="button"
            className="win11-menu-item"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
              onToggleMute();
            }}
          >
            <div className="win11-item-left">
              {isMuted ? (
                <Bell size={15} className="win11-item-icon text-sky-400" />
              ) : (
                <BellOff size={15} className="win11-item-icon text-slate-400" />
              )}
              <span>{isMuted ? t.notifUnmuteDoc : t.notifMuteDoc}</span>
            </div>
          </button>
        )}

        {/* Ekspor Laporan Audit */}
        <button
          type="button"
          className="win11-menu-item"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
            onExportReport();
          }}
        >
          <div className="win11-item-left">
            <FileDown size={15} className="win11-item-icon text-emerald-400" />
            <span>Ekspor Laporan Audit (.pdf)</span>
          </div>
        </button>

        {onExportSummary && (
          <button
            type="button"
            className="win11-menu-item"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(false);
              onExportSummary();
            }}
          >
            <div className="win11-item-left">
              <FileDown size={15} className="win11-item-icon text-sky-400" />
              <span>Ekspor Ringkasan Eksekutif (.pdf)</span>
            </div>
          </button>
        )}

        {/* Analisis Ulang Kepatuhan */}
        <button
          type="button"
          className="win11-menu-item"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
            onReanalyze();
          }}
        >
          <div className="win11-item-left">
            <RefreshCw size={15} className="win11-item-icon text-indigo-400" />
            <span>Analisis Ulang Kepatuhan</span>
          </div>
        </button>

        {/* Bandingkan Dokumen */}
        <button
          type="button"
          className="win11-menu-item"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
            onCompare();
          }}
        >
          <div className="win11-item-left">
            <GitCompare size={15} className="win11-item-icon text-amber-400" />
            <span>Bandingkan Dokumen...</span>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <div className="win11-menu-anchor" onClick={(e) => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        className={`nb-row-more-btn ${isOpen ? 'is-active' : ''}`}
        onClick={handleToggle}
        title="Opsi Dokumen"
        aria-label={`Opsi dokumen ${doc.filename}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        <MoreVertical size={16} aria-hidden="true" />
      </button>

      {typeof document !== 'undefined' && createPortal(menuContent, document.body)}
    </div>
  );
}
