import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Scale,
  ShieldCheck,
  Copy,
  Check,
  Building2,
} from 'lucide-react';
import { type SupportingRegulation } from './ComplianceResultsViewer';
import './VerbatimLawDrawer.css';

export interface VerbatimLawDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  regulation: SupportingRegulation | null;
  citation?: string | null;
}

export default function VerbatimLawDrawer({
  isOpen,
  onClose,
  regulation,
  citation,
}: VerbatimLawDrawerProps) {
  const [copied, setCopied] = useState(false);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen || !regulation) return null;

  const handleCopyText = () => {
    const quote = `[Rujukan Regulasi Resmi]\n${regulation.jenis} ${regulation.nomor}${citation ? ` - ${citation}` : ''}\n\n${regulation.teks}`;
    navigator.clipboard.writeText(quote);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getAuthorityBadge = (jenis: string, nomor: string) => {
    const text = `${jenis} ${nomor}`.toUpperCase();
    if (text.includes('POJK') || text.includes('OJK')) return 'Otoritas Jasa Keuangan (OJK)';
    if (text.includes('PBI') || text.includes('PADG') || text.includes('BI')) return 'Bank Indonesia (BI)';
    if (text.includes('KOMINFO') || text.includes('PERMENKOMINFO')) return 'Kementerian Kominfo';
    if (text.includes('UU') || text.includes('UNDANG-UNDANG')) return 'Republik Indonesia (Lembaran Negara)';
    if (text.includes('PP') || text.includes('PERPRES')) return 'Pemerintah Republik Indonesia';
    return regulation.sektor ? `Sektor: ${regulation.sektor}` : 'Regulasi Nasional RI';
  };

  const authority = getAuthorityBadge(regulation.jenis, regulation.nomor);

  const getStatusDisplay = (status?: string | null) => {
    const norm = (status || 'berlaku').toLowerCase().trim();
    if (norm === 'dicabut') {
      return {
        label: 'Dicabut',
        pillStyle: { color: '#dc2626', background: 'rgba(239, 68, 68, 0.12)', borderColor: 'rgba(239, 68, 68, 0.3)' },
        dotStyle: { background: '#dc2626', boxShadow: '0 0 6px rgba(239, 68, 68, 0.45)' },
      };
    }
    if (norm === 'dicabut_sebagian') {
      return {
        label: 'Dicabut Sebagian',
        pillStyle: { color: '#ea580c', background: 'rgba(249, 115, 22, 0.12)', borderColor: 'rgba(249, 115, 22, 0.3)' },
        dotStyle: { background: '#ea580c', boxShadow: '0 0 6px rgba(249, 115, 22, 0.45)' },
      };
    }
    if (norm === 'diubah') {
      return {
        label: 'Diubah',
        pillStyle: { color: '#d97706', background: 'rgba(245, 158, 11, 0.12)', borderColor: 'rgba(245, 158, 11, 0.3)' },
        dotStyle: { background: '#d97706', boxShadow: '0 0 6px rgba(245, 158, 11, 0.45)' },
      };
    }
    if (norm === 'belum_berlaku') {
      return {
        label: 'Belum Berlaku',
        pillStyle: { color: '#2563eb', background: 'rgba(59, 130, 246, 0.12)', borderColor: 'rgba(59, 130, 246, 0.3)' },
        dotStyle: { background: '#2563eb', boxShadow: '0 0 6px rgba(59, 130, 246, 0.45)' },
      };
    }
    return { label: 'Berlaku', pillStyle: undefined, dotStyle: undefined };
  };

  const statusInfo = getStatusDisplay(regulation.legal_status);

  const drawerContent = (
    <div className="verbatim-drawer-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="verbatim-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* ── Header ── */}
        <div className="verbatim-drawer-header">
          <div className="verbatim-header-left">
            <div className="verbatim-seal-icon">
              <Scale size={18} />
            </div>
            <div>
              <div className="verbatim-authority-tag">
                <Building2 size={12} />
                <span>{authority}</span>
              </div>
              <h3 className="verbatim-law-title">
                {regulation.jenis} {regulation.nomor}
              </h3>
            </div>
          </div>

          <div className="verbatim-header-right">
            <span className="verbatim-status-pill" style={statusInfo.pillStyle}>
              <span className="verbatim-status-dot" style={statusInfo.dotStyle} />
              {statusInfo.label}
            </span>
            <button
              type="button"
              className="verbatim-close-btn"
              onClick={onClose}
              title="Tutup Naskah Regulasi (Esc)"
              aria-label="Tutup naskah regulasi"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* ── Subtitle / Citation Info Bar ── */}
        {citation && (
          <div className="verbatim-citation-bar">
            <span className="verbatim-citation-label">Rujukan Spesifik Temuan:</span>
            <strong className="verbatim-citation-target">{citation}</strong>
          </div>
        )}

        {/* ── Authentic Statutory Excerpt Body ── */}
        <div className="verbatim-drawer-body">
          <div className="verbatim-paper">
            <div className="verbatim-paper-watermark">SALINAN RESMI</div>
            <div className="verbatim-article-body">
              {regulation.teks}
            </div>
          </div>
        </div>

        {/* ── Footer Actions ── */}
        <div className="verbatim-drawer-footer">
          <div className="verbatim-footer-left">
            <span className="verbatim-verified-badge">
              <ShieldCheck size={14} className="text-emerald-500" />
              <span>Naskah Terverifikasi RAG Repository</span>
            </span>
          </div>

          <div className="verbatim-footer-right">
            <button
              type="button"
              className={`verbatim-copy-btn ${copied ? 'is-copied' : ''}`}
              onClick={handleCopyText}
            >
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Kutipan Disalin!' : 'Salin Kutipan Regulasi'}</span>
            </button>
            <button
              type="button"
              className="verbatim-close-action"
              onClick={onClose}
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(drawerContent, document.body)
    : null;
}

