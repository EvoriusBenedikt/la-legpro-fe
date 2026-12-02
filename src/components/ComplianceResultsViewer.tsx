import {
  AlertCircle,
  CheckCircle,
  AlertTriangle,
  XCircle,
  ChevronDown,
  Info,
  ShieldCheck,
  ArrowUpDown,
  ChevronsUpDown,
  FileText,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  MapPin,
  Scale,
  Sparkles,
  MinusCircle,
  PlusCircle,
  Download
} from 'lucide-react';
import { useState, useMemo, useEffect } from 'react';
import api from '../services/api';
import { useDateFormatters } from '../format';
import { getExpiryInfo } from '../expiry';
import { useStrings, fill, statusLabel } from '../i18n';
import VerbatimLawDrawer from './VerbatimLawDrawer';
import ExportSummaryModal from './ExportSummaryModal';

function formatClauseDisplay(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/\[seg_\d+\]\s*/gi, '').trim();
}

function splitPipeRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function isMarkdownSeparatorLine(line: string): boolean {
  return /^[\s|:-]+$/.test(line) && line.includes('-');
}

function isPipeTableLine(line: string): boolean {
  if (!line.includes('|')) return false;
  return splitPipeRow(line).length >= 2;
}

function renderFormattedClause(raw?: string): React.ReactNode {
  const cleaned = formatClauseDisplay(raw);
  if (!cleaned) return null;

  const lines = cleaned.replace(/\r\n?/g, '\n').split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }

    // 1. Consecutive pipe-delimited rows -> HTML table
    if (isPipeTableLine(line)) {
      const tableLines: string[] = [];
      let j = i;
      while (j < lines.length && lines[j].trim() && isPipeTableLine(lines[j].trim())) {
        tableLines.push(lines[j].trim());
        j++;
      }
      const dataLines = tableLines.filter((l) => !isMarkdownSeparatorLine(l));
      if (dataLines.length >= 2) {
        const parsedRows = dataLines.map(splitPipeRow);
        const maxCols = Math.max(...parsedRows.map((r) => r.length));
        const headerRow = [...parsedRows[0]];
        const bodyRows = parsedRows.slice(1).map((r) => [...r]);

        // Handle Word tables with an empty top-left corner cell (e.g. "Tier 1 | Tier 2 | Tier 3" above 4-column rows)
        if (headerRow.length === maxCols - 1 && bodyRows.some((r) => r.length === maxCols)) {
          headerRow.unshift('');
        }
        while (headerRow.length < maxCols) headerRow.push('');
        for (const r of bodyRows) {
          while (r.length < maxCols) r.push('');
        }

        nodes.push(
          <div key={`tbl-${i}`} className="clause-fmt-table-wrap">
            <table className="clause-fmt-table">
              <thead>
                <tr>
                  {headerRow.map((cell, ci) => (
                    <th key={ci}>{cell}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, ri) => (
                  <tr key={ri}>
                    {row.map((cell, ci) => (
                      <td key={ci} className={ci === 0 && headerRow[0] === '' ? 'clause-fmt-row-label' : undefined}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        i = j;
        continue;
      }
    }

    // 2. Short uppercase heading (e.g., LAMPIRAN 2: HARGA LAYANAN, PASAL 5)
    const isHeading =
      line.length <= 90 &&
      !line.endsWith('.') &&
      line === line.toUpperCase() &&
      /[A-Z]{3,}/.test(line);
    if (isHeading) {
      nodes.push(
        <div key={`h-${i}`} className="clause-fmt-heading">
          {line}
        </div>
      );
      i++;
      continue;
    }

    // 3. Numbered / lettered / bulleted list items
    const listMatch = line.match(/^((?:\d+(?:\.\d+)*\.|\(\d+\)|[a-zA-Z]\.|\([a-zA-Z]\)|[-•*]))\s+(.+)$/);
    if (listMatch) {
      nodes.push(
        <div key={`li-${i}`} className="clause-fmt-list-item">
          <span className="clause-fmt-marker">{listMatch[1]}</span>
          <span>{listMatch[2]}</span>
        </div>
      );
      i++;
      continue;
    }

    // 4. Regular paragraph
    nodes.push(
      <p key={`p-${i}`} className="clause-fmt-p">
        {line}
      </p>
    );
    i++;
  }

  return <div className="clause-fmt-root">{nodes}</div>;
}

function formatStatutoryText(raw?: string): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/\r\n?/g, '\n')
    .replace(/^\[[^\]]+\]\s*/g, '')
    .replace(/\[seg_\d+\]\s*/gi, '')
    .trim();

  // Join soft mid-sentence line wraps while preserving real paragraph & list-item breaks.
  return cleaned
    .split(/\n{2,}/)
    .map((para) =>
      para
        .replace(/\n(?!(?:\s*(?:\(\d+\)|\([a-z]\)|\d+(?:\.\d+)*\.?|[a-z]\.|•|-\s|(?:Pasal|Article|Ayat|Bab)\b)))/gi, ' ')
        .replace(/[ \t]{2,}/g, ' ')
        .trim()
    )
    .filter(Boolean)
    .join('\n\n');
}

// Shared interfaces
export interface AmendmentLink {
  relation_type: string;
  canonical_key: string;
  regulation_id?: number | null;
  jenis?: string | null;
  nomor?: string | null;
  tahun?: number | null;
  tentang?: string | null;
  detail_url?: string | null;
  note?: string | null;
}

export interface SupportingRegulation {
  regulation_id?: number | null;
  jenis: string;
  nomor: string;
  sektor: string;
  teks: string;
  legal_status?: string;
  status_note?: string | null;
  last_verified_at?: string | null;
  detail_url?: string | null;
  amended_by?: AmendmentLink[];
  confidence_pct?: number;
  similarity_pct?: number;
  rerank_score?: number | null;
}

function getConfidencePillStyle(pct: number): React.CSSProperties {
  if (pct >= 80) {
    return {
      background: 'rgba(16, 185, 129, 0.14)',
      color: '#059669',
      border: '1px solid rgba(16, 185, 129, 0.3)',
    };
  }
  if (pct >= 65) {
    return {
      background: 'rgba(37, 99, 235, 0.12)',
      color: '#2563eb',
      border: '1px solid rgba(37, 99, 235, 0.28)',
    };
  }
  return {
    background: 'rgba(245, 158, 11, 0.14)',
    color: '#b45309',
    border: '1px solid rgba(245, 158, 11, 0.32)',
  };
}

export interface ClauseBullet {
  poin: string;
  alasan?: string;
  dasar?: 'hukum' | 'komersial' | string;
}

export interface ComplianceResult {
  pasal: string;
  isi_pasal: string;
  status: string;
  penjelasan: string;
  pasal_regulasi_terkait?: string;
  rekomendasi: string;
  ai_analysis?: string;
  supporting_regulations: SupportingRegulation[];
  violation_sources?: string[];
  violated_rules?: string[];
  violated_rule_categories?: string[];
  tindakan_disarankan?: 'PERTAHANKAN' | 'TINJAU_REVISI' | 'PERTIMBANGKAN_HAPUS' | null;
  saran_tindakan?: string;
  judul?: string;
  deskripsi?: string;
  teks?: string;
  /* Commercial position (2026-11-11). Optional: reports analyzed before this
     feature carry none of these, and must keep rendering. */
  kelebihan?: ClauseBullet[];
  kekurangan?: ClauseBullet[];
  posisi_perusahaan?: 'MENGUNTUNGKAN' | 'NETRAL' | 'MERUGIKAN' | string;
  catatan_posisi?: string;
}

export interface ComplianceSummary {
  jenis_dokumen: string;
  sektor_bisnis: string;
  pihak_pertama: string;
  pihak_kedua: string;
  pokok_perjanjian: string;
  tanggal_berakhir?: string | null;
  skor_kepatuhan: number | null;
  unverified?: boolean;
  sesuai: number;
  beresiko: number;
  fatal: number;
  tidak_diatur?: number;
  total_klausul?: number;
  pihak_kita?: string;
  peran_kita?: string | null;
  klausul_menguntungkan?: number;
  klausul_merugikan?: number;
  klausul_netral?: number;
  skor_posisi?: number;
}

export interface BilingualGlossaryEntry {
  id: string;
  en: string;
  id_term: string;
  source?: 'auto' | 'manual';
  segment_id?: string;
}

export interface PlaybookRuleFinding {
  rule_title: string;
  category: string;
  severity?: string;
  status: 'VIOLATED' | 'COMPLIANT';
  explanation: string;
  recommendation?: string;
  preferred_fallback?: string;
}

export interface PlaybookClauseResult {
  pasal: string;
  isi_pasal: string;
  status: 'FATAL' | 'SESUAI' | string;
  matched_categories: string[];
  violated_count: number;
  compliant_count: number;
  rule_findings: PlaybookRuleFinding[];
}

export interface TerminologyMismatch {
  segment_id: string;
  segment_index: number;
  clause_label: string;
  direction: 'en_to_id' | 'id_to_en';
  source_term: string;
  expected_term: string;
  matched_text?: string;
  reason?: string;
  en_snippet: string;
  id_snippet: string;
}

interface ComplianceResultsViewerProps {
  reportId?: string;
  filename?: string;
  summary: ComplianceSummary | null;
  results: ComplianceResult[] | null;
  headerActions?: React.ReactNode;
  onOpenVerbatimLaw?: (reg: SupportingRegulation, citation?: string) => void;
  onPinClause?: (item: ComplianceResult) => void;
}

const RISK_RANK: Record<string, number> = {
  FATAL: 0,
  BERESIKO: 1,
  SESUAI: 2,
  'TIDAK DIATUR': 3,
};

// Lower is worse, so "most unfavourable first" is a plain ascending sort.
const POSITION_RANK: Record<string, number> = {
  MERUGIKAN: 0,
  NETRAL: 1,
  MENGUNTUNGKAN: 2,
};

/* `undefined` means the report was analyzed before the commercial-position
   feature existed. An explicit NETRAL is a judgement and must render as such. */
const hasPosition = (item: ComplianceResult) => item.posisi_perusahaan !== undefined;

const positionLabel = (t: ReturnType<typeof useStrings>, posisi?: string) => {
  switch (posisi) {
    case 'MENGUNTUNGKAN': return t.crNetPositive;
    case 'MERUGIKAN': return t.crNetNegative;
    default: return t.crNetNeutral;
  }
};

const positionClass = (posisi?: string) => {
  switch (posisi) {
    case 'MENGUNTUNGKAN': return 'position-chip--positive';
    case 'MERUGIKAN': return 'position-chip--negative';
    default: return 'position-chip--neutral';
  }
};

export default function ComplianceResultsViewer({
  reportId,
  filename,
  summary,
  results,
  headerActions,
  onOpenVerbatimLaw,
  onPinClause,
}: ComplianceResultsViewerProps) {
  // Hook must run before early return
  const { formatDate, dateFormat, locale } = useDateFormatters();
  const [termGlossary, setTermGlossary] = useState<BilingualGlossaryEntry[]>([]);
  const [termMismatches, setTermMismatches] = useState<TerminologyMismatch[]>([]);
  const [termExpanded, setTermExpanded] = useState(true);
  const [playbookResults, setPlaybookResults] = useState<PlaybookClauseResult[]>([]);
  const [expandedPlaybookKeys, setExpandedPlaybookKeys] = useState<Set<string>>(() => new Set());
  const [cpRisk, setCpRisk] = useState<{
    overall_status: 'clear' | 'flagged' | 'partial_error' | 'pending';
    muted_rescreen: boolean;
    entities: Array<{
      entity_id: string;
      raw_name: string;
      canonical_name: string;
      last_screened_at: string | null;
      sources: Array<{
        source: string;
        status: string;
        match_confidence: string;
        severity: string;
        record_summary: { count?: number; hits?: Array<Record<string, string>>; error?: string };
        source_url: string;
      }>;
    }>;
  } | null>(null);
  const [cpRechecking, setCpRechecking] = useState(false);

  useEffect(() => {
    if (!reportId) {
      setCpRisk(null);
      return;
    }
    let cancelled = false;
    api.get(`/api/workspaces/${encodeURIComponent(reportId)}/counterparty-risk`)
      .then((res) => {
        if (!cancelled) setCpRisk(res.data);
      })
      .catch(() => {
        if (!cancelled) setCpRisk(null);
      });
    return () => { cancelled = true; };
  }, [reportId]);

  const handleCpRecheck = async () => {
    if (!reportId || cpRechecking) return;
    setCpRechecking(true);
    try {
      const res = await api.post(`/api/workspaces/${encodeURIComponent(reportId)}/counterparty-risk/recheck`);
      setCpRisk(res.data);
    } finally {
      setCpRechecking(false);
    }
  };

  const handleCpToggleMute = async () => {
    if (!reportId || !cpRisk) return;
    const nextMuted = !cpRisk.muted_rescreen;
    try {
      await api.patch(`/api/workspaces/${encodeURIComponent(reportId)}/counterparty-risk/mute`, { muted: nextMuted });
      setCpRisk({ ...cpRisk, muted_rescreen: nextMuted });
    } catch {
      // ignore transient mute failure
    }
  };

  useEffect(() => {
    if (!reportId) {
      setTermGlossary([]);
      setTermMismatches([]);
      setPlaybookResults([]);
      return;
    }
    let cancelled = false;
    api.get(`/api/contracts/${reportId}/editor/glossary`)
      .then((res) => {
        if (cancelled) return;
        setTermGlossary(Array.isArray(res.data?.glossary) ? res.data.glossary : []);
        setTermMismatches(Array.isArray(res.data?.mismatches) ? res.data.mismatches : []);
      })
      .catch(() => {
        if (!cancelled) {
          setTermGlossary([]);
          setTermMismatches([]);
        }
      });
    api.get(`/api/custom-rules/report/${reportId}`)
      .then((res) => {
        if (cancelled) return;
        setPlaybookResults(Array.isArray(res.data?.playbook_results) ? res.data.playbook_results : []);
      })
      .catch(() => {
        if (!cancelled) setPlaybookResults([]);
      });
    return () => { cancelled = true; };
  }, [reportId]);
  const t = useStrings();
  const isIndo = locale.startsWith('id');

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [verbatimTarget, setVerbatimTarget] = useState<{ reg: SupportingRegulation; citation?: string } | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);

  const handleExportPdf = async () => {
    if (exportingPdf || !results) return;
    setExportingPdf(true);
    setExportError(null);
    try {
      const res = await api.post(
        '/api/compliance-history/export-pdf',
        {
          report_id: reportId ?? null,
          filename: filename || 'Contract_Analysis',
          summary,
          results,
          playbook_results: playbookResults,
          locale,
        },
        { responseType: 'blob' },
      );
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const baseName = (filename || 'Contract_Analysis').replace(/\.[^/.]+$/, '');
      link.href = url;
      link.download = `${baseName}_Audit_Report.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to export analysis PDF:', err);
      setExportError(isIndo ? 'Gagal mengekspor PDF analisis. Pastikan server backend berjalan.' : 'Failed to export analysis PDF. Please ensure the backend server is running.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleCopyRedline = (key: string, text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const handleOpenLaw = (reg: SupportingRegulation, citation?: string) => {
    if (onOpenVerbatimLaw) {
      onOpenVerbatimLaw(reg, citation);
    } else {
      setVerbatimTarget({ reg, citation });
    }
  };

  // Filter and Sort states
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'FATAL' | 'BERESIKO' | 'SESUAI' | 'TIDAK DIATUR'>('ALL');
  const [sortBy, setSortBy] = useState<'RISK' | 'NATURAL' | 'POSITION_WORST' | 'POSITION_BEST'>('RISK');

  // Compute dynamic tallies from results array for self-healing accuracy
  const tallies = useMemo(() => {
    const empty = {
      fatal: 0, beresiko: 0, sesuai: 0, tidakDiatur: 0, total: 0, regulatedCount: 0,
      isUnregulated: false, menguntungkan: 0, merugikan: 0, netral: 0, anyPosition: false,
    };
    if (!results) return empty;
    const fatal = results.filter(r => r.status === 'FATAL').length;
    const beresiko = results.filter(r => r.status === 'BERESIKO').length;
    const sesuai = results.filter(r => r.status === 'SESUAI').length;
    const tidakDiatur = results.filter(r => r.status === 'TIDAK DIATUR' || !['FATAL', 'BERESIKO', 'SESUAI'].includes(r.status)).length;
    const total = results.length;
    const regulatedCount = fatal + beresiko + sesuai;
    const isUnregulated = regulatedCount === 0 && total > 0;
    const assessed = results.filter(hasPosition);
    const menguntungkan = assessed.filter(r => r.posisi_perusahaan === 'MENGUNTUNGKAN').length;
    const merugikan = assessed.filter(r => r.posisi_perusahaan === 'MERUGIKAN').length;
    return {
      fatal, beresiko, sesuai, tidakDiatur, total, regulatedCount, isUnregulated,
      menguntungkan, merugikan, netral: assessed.length - menguntungkan - merugikan,
      anyPosition: assessed.length > 0,
    };
  }, [results]);

  // All clause accordions start collapsed by default.
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(() => new Set());

  if (!results) return null;

  const expiryTag = summary ? getExpiryInfo(summary.tanggal_berakhir ?? null, dateFormat, locale) : null;

  // Toggle single accordion
  const toggleAccordion = (key: string) => {
    setExpandedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // Expand / collapse all visible
  const toggleAllAccordions = (shouldExpand: boolean) => {
    if (!shouldExpand) {
      setExpandedKeys(new Set());
    } else {
      const allKeys = new Set(results.map((item, idx) => `${item.pasal}-${idx}`));
      setExpandedKeys(allKeys);
    }
  };

  /* Verdict icons inherit currentColor from their chip/pill, so the colour is
     always a token (-text, AA) and the verdict is also carried by shape. */
  const getStatusIcon = (status: string, size = 16) => {
    switch (status) {
      case 'SESUAI': return <CheckCircle size={size} aria-hidden="true" />;
      case 'BERESIKO': return <AlertTriangle size={size} aria-hidden="true" />;
      case 'FATAL': return <XCircle size={size} aria-hidden="true" />;
      default: return <Info size={size} aria-hidden="true" />;
    }
  };

  const getStatusChipClass = (status: string) => {
    switch (status) {
      case 'SESUAI': return 'status-chip--unchanged';
      case 'BERESIKO': return 'status-chip--changed';
      case 'FATAL': return 'status-chip--fatal';
      default: return 'status-chip--new';
    }
  };

  const getCardToneClass = (status: string) => {
    switch (status) {
      case 'FATAL': return 'clause-audit-card--fatal';
      case 'BERESIKO': return 'clause-audit-card--beresiko';
      case 'SESUAI': return 'clause-audit-card--sesuai';
      default: return 'clause-audit-card--tidak-diatur';
    }
  };

  // Sort and filter results
  const indexedResults = results.map((item, originalIndex) => ({ item, originalIndex, key: `${item.pasal}-${originalIndex}` }));

  const sortedResults = [...indexedResults].sort((a, b) => {
    if (sortBy === 'RISK') {
      const rankA = RISK_RANK[a.item.status] ?? 4;
      const rankB = RISK_RANK[b.item.status] ?? 4;
      if (rankA !== rankB) return rankA - rankB;
    } else if (sortBy === 'POSITION_WORST' || sortBy === 'POSITION_BEST') {
      // Unassessed clauses always sink to the bottom: they carry no verdict.
      if (hasPosition(a.item) !== hasPosition(b.item)) return hasPosition(a.item) ? -1 : 1;
      const rankA = POSITION_RANK[a.item.posisi_perusahaan as string] ?? 1;
      const rankB = POSITION_RANK[b.item.posisi_perusahaan as string] ?? 1;
      if (rankA !== rankB) {
        return sortBy === 'POSITION_WORST' ? rankB - rankA : rankA - rankB;
      }
      const riskA = RISK_RANK[a.item.status] ?? 4;
      const riskB = RISK_RANK[b.item.status] ?? 4;
      if (riskA !== riskB) return riskA - riskB;
    }
    return a.originalIndex - b.originalIndex;
  });

  const filteredResults = sortedResults.filter(({ item }) => {
    if (filterStatus === 'ALL') return true;
    if (filterStatus === 'TIDAK DIATUR') {
      return item.status === 'TIDAK DIATUR' || !['FATAL', 'BERESIKO', 'SESUAI'].includes(item.status);
    }
    return item.status === filterStatus;
  });

  const allVisibleExpanded = filteredResults.length > 0 && filteredResults.every(r => expandedKeys.has(r.key));

  // Score & Ring calculation
  const isUnverified = Boolean(summary?.unverified) || summary?.skor_kepatuhan === null || tallies.isUnregulated;
  const scoreNumber = isUnverified
    ? 0
    : (summary?.skor_kepatuhan ?? Math.round((tallies.sesuai / Math.max(tallies.regulatedCount, 1)) * 100));

  // Commercial position score: -100 (all bad for us) .. +100 (all good).
  const positionScore = summary?.skor_posisi
    ?? Math.round(((tallies.menguntungkan - tallies.merugikan) / Math.max(tallies.total, 1)) * 100);

  const totalClauses = Math.max(tallies.total, 1);
  const fatalPct = (tallies.fatal / totalClauses) * 100;
  const beresikoPct = (tallies.beresiko / totalClauses) * 100;
  const sesuaiPct = (tallies.sesuai / totalClauses) * 100;
  const tidakDiaturPct = (tallies.tidakDiatur / totalClauses) * 100;

  return (
    <div className="results-section">
      <div className="results-header">
        <h3>{fill(t.crTitle, { filename: filename || t.crDocFallback })}</h3>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          {reportId && (
            <button
              type="button"
              className="compliance-action-btn"
              onClick={() => setSummaryModalOpen(true)}
            >
              <FileText size={13} aria-hidden="true" />
              <span>{isIndo ? 'Ringkasan PDF' : 'Export Summary PDF'}</span>
            </button>
          )}
          <button
            type="button"
            className="compliance-action-btn"
            onClick={() => void handleExportPdf()}
            disabled={exportingPdf}
          >
            <Download size={13} aria-hidden="true" />
            <span>{exportingPdf ? (isIndo ? 'Mengekspor...' : 'Exporting...') : (isIndo ? 'Ekspor PDF' : 'Export PDF')}</span>
          </button>
          {headerActions}
        </div>
      </div>
      {reportId && (
        <ExportSummaryModal
          isOpen={summaryModalOpen}
          onClose={() => setSummaryModalOpen(false)}
          reportId={reportId}
          docId={reportId}
          filename={filename || 'Contract'}
          defaultLocale={locale}
        />
      )}
      {exportError && (
        <div role="alert" style={{ color: 'var(--danger-text, #b91c1c)', fontSize: '0.82rem', marginBottom: '10px' }}>
          {exportError}
        </div>
      )}

      {/* ── Executive Summary Hero Card ── */}
      {summary && (
        <div className="compliance-summary-card">
          <AuditScoreMeter
            targetScore={scoreNumber}
            isUnregulated={isUnverified}
            label={isUnverified ? (locale.startsWith('id') ? 'Belum Terverifikasi' : 'Unverified') : t.crScore}
          />

          <div className="compliance-summary-info">
            <div className="compliance-summary-meta">
              <span className="summary-tag">{summary.jenis_dokumen}</span>
              <span className="summary-tag">{summary.sektor_bisnis}</span>
              <span className="summary-tag" style={expiryTag ? {
                background: expiryTag.badgeBg,
                color: expiryTag.badgeColor,
                border: `1px solid ${expiryTag.badgeBorder}`,
              } : undefined}>
                {summary.tanggal_berakhir
                  ? fill(t.crExpires, { date: formatDate(summary.tanggal_berakhir, 'short') })
                  : fill(t.crExpires, { date: t.expNone })}
              </span>
            </div>

            <p className="compliance-summary-parties" style={{ fontSize: '1.05rem', marginTop: '6px' }}>
              <strong>{summary.pihak_pertama}</strong> <span style={{ color: 'var(--text-secondary)', margin: '0 6px' }}>&harr;</span> <strong>{summary.pihak_kedua}</strong>
            </p>

            {reportId && cpRisk && cpRisk.entities.length > 0 && (
              <div
                style={{
                  marginTop: 10,
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: cpRisk.overall_status === 'flagged'
                    ? '1px solid rgba(220, 38, 38, 0.35)'
                    : cpRisk.overall_status === 'partial_error'
                      ? '1px solid rgba(217, 119, 6, 0.35)'
                      : '1px solid var(--border-color)',
                  background: cpRisk.overall_status === 'flagged'
                    ? 'rgba(220, 38, 38, 0.06)'
                    : cpRisk.overall_status === 'partial_error'
                      ? 'rgba(217, 119, 6, 0.06)'
                      : 'var(--bg-element)',
                  fontSize: '0.8rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                    {cpRisk.overall_status === 'flagged' ? (
                      <AlertTriangle size={14} style={{ color: '#dc2626' }} />
                    ) : cpRisk.overall_status === 'partial_error' ? (
                      <AlertCircle size={14} style={{ color: '#d97706' }} />
                    ) : (
                      <ShieldCheck size={14} style={{ color: '#059669' }} />
                    )}
                    <span>
                      {cpRisk.overall_status === 'flagged'
                        ? 'Counterparty Risk Flagged'
                        : cpRisk.overall_status === 'partial_error'
                          ? 'Counterparty Check Partial (Portal Timeout)'
                          : 'Counterparty Screening Clear'}
                    </span>
                  </div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <button
                      type="button"
                      onClick={() => void handleCpRecheck()}
                      disabled={cpRechecking}
                      style={{ border: 'none', background: 'transparent', color: 'var(--accent-color)', fontWeight: 600, fontSize: '0.76rem', cursor: 'pointer', padding: 0 }}
                    >
                      {cpRechecking ? 'Checking...' : 'Re-check now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCpToggleMute()}
                      style={{ border: 'none', background: 'transparent', color: 'var(--text-secondary)', fontSize: '0.76rem', cursor: 'pointer', padding: 0 }}
                    >
                      {cpRisk.muted_rescreen ? 'Unmute weekly alerts' : 'Mute weekly alerts'}
                    </button>
                  </div>
                </div>
                {cpRisk.overall_status === 'flagged' && (
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {cpRisk.entities.flatMap((ent) =>
                      ent.sources
                        .filter((s) => s.status === 'flagged')
                        .map((s) => (
                          <div key={`${ent.entity_id}-${s.source}`} style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-primary)' }}>
                            <span>
                              <strong>{ent.raw_name}</strong> — {s.source === 'inaproc_blacklist' ? 'INAPROC Daftar Hitam' : 'Direktori Putusan MA'} ({s.record_summary?.count ?? 1} match)
                            </span>
                            {s.source_url && (
                              <a href={s.source_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent-color)', textDecoration: 'underline' }}>
                                View source
                              </a>
                            )}
                          </div>
                        ))
                    )}
                  </div>
                )}
              </div>
            )}

            {summary.pokok_perjanjian && (
              <p className="compliance-summary-subject" style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '2px', fontStyle: 'italic', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ display: 'inline-block', width: '4px', height: '4px', borderRadius: '50%', background: 'var(--text-secondary)' }}></span>
                {summary.pokok_perjanjian}
              </p>
            )}

            {/* Proportional Segmented Risk Bar */}
            <div className="risk-distribution-bar" title="Distribusi Status Kepatuhan">
              {fatalPct > 0 && <div className="risk-bar-segment risk-bar-fatal" style={{ width: `${fatalPct}%` }} />}
              {beresikoPct > 0 && <div className="risk-bar-segment risk-bar-beresiko" style={{ width: `${beresikoPct}%` }} />}
              {sesuaiPct > 0 && <div className="risk-bar-segment risk-bar-sesuai" style={{ width: `${sesuaiPct}%` }} />}
              {tidakDiaturPct > 0 && <div className="risk-bar-segment risk-bar-tidak-diatur" style={{ width: `${tidakDiaturPct}%` }} />}
            </div>

            {/* Interactive 4-Pill Tally Bar */}
            <div className="compliance-tally">
              <button
                type="button"
                className={`tally-pill-btn tally-fatal ${filterStatus === 'FATAL' ? 'active' : ''}`}
                onClick={() => setFilterStatus(prev => prev === 'FATAL' ? 'ALL' : 'FATAL')}
                title="Filter klausul FATAL"
              >
                {getStatusIcon('FATAL', 14)} {tallies.fatal} {t.stFatal}
              </button>
              <button
                type="button"
                className={`tally-pill-btn tally-beresiko ${filterStatus === 'BERESIKO' ? 'active' : ''}`}
                onClick={() => setFilterStatus(prev => prev === 'BERESIKO' ? 'ALL' : 'BERESIKO')}
                title="Filter klausul BERESIKO"
              >
                {getStatusIcon('BERESIKO', 14)} {tallies.beresiko} {t.stBeresiko}
              </button>
              <button
                type="button"
                className={`tally-pill-btn tally-sesuai ${filterStatus === 'SESUAI' ? 'active' : ''}`}
                onClick={() => setFilterStatus(prev => prev === 'SESUAI' ? 'ALL' : 'SESUAI')}
                title="Filter klausul SESUAI"
              >
                {getStatusIcon('SESUAI', 14)} {tallies.sesuai} {t.stSesuai}
              </button>
              <button
                type="button"
                className={`tally-pill-btn tally-tidak-diatur ${filterStatus === 'TIDAK DIATUR' ? 'active' : ''}`}
                onClick={() => setFilterStatus(prev => prev === 'TIDAK DIATUR' ? 'ALL' : 'TIDAK DIATUR')}
                title="Filter klausul TIDAK DIATUR"
              >
                {getStatusIcon('TIDAK DIATUR', 14)} {tallies.tidakDiatur} {t.stTidakDiatur}
              </button>
            </div>

            {/* Commercial position — a SECOND axis. A clause can be fully
                lawful and still one-sided, so this never feeds skor_kepatuhan. */}
            {tallies.anyPosition && (
              <div className="compliance-position-summary">
                <span className="compliance-position-title">
                  {t.crPositionTitle}
                  {summary.pihak_kita && (
                    <em className="compliance-position-for">
                      {fill(t.crForCompany, { pihak: summary.peran_kita || summary.pihak_kita })}
                    </em>
                  )}
                </span>
                <span className="position-chip position-chip--positive">
                  + {tallies.menguntungkan} {t.crNetPositive}
                </span>
                <span className="position-chip position-chip--negative">
                  − {tallies.merugikan} {t.crNetNegative}
                </span>
                <span className="position-chip position-chip--neutral">
                  = {tallies.netral} {t.crNetNeutral}
                </span>
                <span className="compliance-position-score" title={t.crPositionTitle}>
                  {positionScore > 0 ? '+' : ''}{positionScore}
                </span>
                <span className="compliance-position-note">{t.crPositionNote}</span>
              </div>
            )}

            {/* Unregulated Contract Context Notice */}
            {tallies.isUnregulated && (
              <div className="unregulated-notice">
                <ShieldCheck size={16} className="text-sky-400 shrink-0 mt-0.5" />
                <span>
                  {locale.startsWith('id')
                    ? 'Perjanjian Komersial Umum: Tidak terdeteksi klausul yang bertentangan dengan regulasi sektor keuangan (OJK/BI). Berlaku asas kebebasan berkontrak KUH Perdata.'
                    : 'General Commercial Agreement: No sector-specific financial regulations (OJK/BI) breached. Governed by standard civil contract principles.'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Filter & Sort Toolbar ── */}
      <div className="compliance-audit-toolbar">
        <div className="compliance-filter-group" role="tablist" aria-label="Filter status risiko">
          <button
            type="button"
            className={`compliance-filter-btn ${filterStatus === 'ALL' ? 'active' : ''}`}
            onClick={() => setFilterStatus('ALL')}
          >
            {locale.startsWith('id') ? 'Semua' : 'All'}
            <span className="compliance-filter-count">{tallies.total}</span>
          </button>
          <button
            type="button"
            className={`compliance-filter-btn ${filterStatus === 'FATAL' ? 'active' : ''}`}
            onClick={() => setFilterStatus('FATAL')}
          >
            <span style={{ color: 'var(--danger-text)' }}>{getStatusIcon('FATAL', 14)}</span> {t.stFatal}
            <span className="compliance-filter-count">{tallies.fatal}</span>
          </button>
          <button
            type="button"
            className={`compliance-filter-btn ${filterStatus === 'BERESIKO' ? 'active' : ''}`}
            onClick={() => setFilterStatus('BERESIKO')}
          >
            <span style={{ color: 'var(--warning-text)' }}>{getStatusIcon('BERESIKO', 14)}</span> {t.stBeresiko}
            <span className="compliance-filter-count">{tallies.beresiko}</span>
          </button>
          <button
            type="button"
            className={`compliance-filter-btn ${filterStatus === 'SESUAI' ? 'active' : ''}`}
            onClick={() => setFilterStatus('SESUAI')}
          >
            <span style={{ color: 'var(--success-text)' }}>{getStatusIcon('SESUAI', 14)}</span> {t.stSesuai}
            <span className="compliance-filter-count">{tallies.sesuai}</span>
          </button>
          <button
            type="button"
            className={`compliance-filter-btn ${filterStatus === 'TIDAK DIATUR' ? 'active' : ''}`}
            onClick={() => setFilterStatus('TIDAK DIATUR')}
          >
            <span style={{ color: 'var(--accent-color)' }}>{getStatusIcon('TIDAK DIATUR', 14)}</span> {t.stTidakDiatur}
            <span className="compliance-filter-count">{tallies.tidakDiatur}</span>
          </button>
        </div>

        <div className="compliance-toolbar-actions">
          <label className="compliance-action-btn compliance-sort">
            <ArrowUpDown size={13} />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label={isIndo ? 'Urutkan klausul' : 'Sort clauses'}
            >
              <option value="RISK">{isIndo ? 'Prioritas Risiko' : 'Risk Priority'}</option>
              {tallies.anyPosition && (
                <>
                  <option value="POSITION_WORST">{t.crSortWorst}</option>
                  <option value="POSITION_BEST">{t.crSortBest}</option>
                </>
              )}
              <option value="NATURAL">{isIndo ? 'Urutan Pasal' : 'Article Order'}</option>
            </select>
          </label>

          <button
            type="button"
            className="compliance-action-btn"
            onClick={() => toggleAllAccordions(!allVisibleExpanded)}
            title="Buka atau tutup seluruh klausul"
          >
            <ChevronsUpDown size={13} />
            <span>{allVisibleExpanded ? (locale.startsWith('id') ? 'Tutup Semua' : 'Collapse All') : (locale.startsWith('id') ? 'Buka Semua' : 'Expand All')}</span>
          </button>
        </div>
      </div>

      {/* Reports analyzed before this feature have no position data at all;
          say so once instead of repeating it under every clause. */}
      {!tallies.anyPosition && tallies.total > 0 && (
        <div className="clause-position-pending">{t.crNotAssessed}</div>
      )}

      {/* ── Part 1: Side-by-Side Regulatory Compliance Accordions ── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '14px 0 8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Scale size={16} style={{ color: 'var(--accent-color, #2563eb)' }} />
          <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
            {isIndo ? 'Bagian 1 — Kepatuhan Regulasi (Internal & Eksternal)' : 'Part 1 — Regulatory Compliance (Internal & External Regulations)'}
          </span>
        </div>
      </div>
      <div className="clause-audit-list">
        {filteredResults.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '32px 16px', background: 'var(--bg-card)', borderRadius: '12px', border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
            <p style={{ margin: 0 }}>Tidak ada klausul dengan status ini.</p>
          </div>
        ) : (
          filteredResults.map(({ item, key }) => {
            const isExpanded = expandedKeys.has(key);
            const primaryReg = item.supporting_regulations?.[0];
            return (
              <div key={key} className={`clause-audit-card ${getCardToneClass(item.status)}`}>
                <div className="clause-audit-header">
                  <button
                    type="button"
                    className="clause-audit-toggle"
                    onClick={() => toggleAccordion(key)}
                    aria-expanded={isExpanded}
                    aria-label={`${item.pasal}: ${item.isi_pasal.slice(0, 50)}...`}
                  >
                    <ChevronDown size={18} className={`clause-chevron ${isExpanded ? 'clause-chevron--open' : ''}`} aria-hidden="true" />
                    <span className="clause-pasal-title">{item.pasal}</span>
                    <span className={`clause-pasal-preview ${isExpanded ? 'clause-pasal-preview--hidden' : ''}`}>
                      {item.isi_pasal}
                    </span>
                  </button>

                  <div className="clause-audit-header-right">
                    {item.tindakan_disarankan &&
                      (item.status === 'TIDAK DIATUR' ||
                        (item.status === 'SESUAI' && item.posisi_perusahaan === 'MERUGIKAN')) && (() => {
                          const cfg =
                            item.tindakan_disarankan === 'PERTIMBANGKAN_HAPUS'
                              ? {
                                label: isIndo ? 'Pertimbangkan Dihapus' : 'Consider Removing',
                                bg: 'rgba(225, 29, 72, 0.1)',
                                color: '#be123c',
                                border: 'rgba(225, 29, 72, 0.28)',
                              }
                              : item.tindakan_disarankan === 'TINJAU_REVISI'
                                ? {
                                  label: isIndo ? 'Perlu Ditinjau / Revisi' : 'Review / Revise',
                                  bg: 'rgba(245, 158, 11, 0.14)',
                                  color: '#b45309',
                                  border: 'rgba(245, 158, 11, 0.34)',
                                }
                                : {
                                  label: isIndo ? 'Dapat Dipertahankan' : 'Safe to Keep',
                                  bg: 'rgba(100, 116, 139, 0.1)',
                                  color: 'var(--text-secondary)',
                                  border: 'var(--border-color)',
                                };
                          return (
                            <span
                              className="citation-badge"
                              style={{
                                background: cfg.bg,
                                color: cfg.color,
                                borderColor: cfg.border,
                              }}
                              title={item.saran_tindakan || cfg.label}
                            >
                              {cfg.label}
                            </span>
                          );
                        })()}
                    {Array.isArray(item.violation_sources) && item.violation_sources.includes('internal_policy') && (
                      <span
                        className="citation-badge"
                        style={{
                          background: 'rgba(124, 58, 237, 0.12)',
                          color: '#7c3aed',
                          borderColor: 'rgba(124, 58, 237, 0.3)',
                          maxWidth: '220px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          display: 'inline-block',
                        }}
                        title={
                          item.violated_rules?.length
                            ? `Internal Policy: ${item.violated_rules.join(', ')}`
                            : 'Internal Policy / Playbook'
                        }
                      >
                        {isIndo ? 'Kebijakan Internal' : 'Internal Policy'}
                        {item.violated_rule_categories?.length
                          ? ` · ${item.violated_rule_categories.join(', ')}`
                          : item.violated_rules?.length
                            ? ` · ${item.violated_rules[0]}`
                            : ''}
                      </span>
                    )}
                    {Array.isArray(item.violation_sources) && item.violation_sources.includes('external_regulation') && (
                      <span
                        className="citation-badge"
                        style={{
                          background: 'rgba(37, 99, 235, 0.1)',
                          color: '#2563eb',
                          borderColor: 'rgba(37, 99, 235, 0.28)',
                        }}
                      >
                        {isIndo ? 'Regulasi Eksternal' : 'External Regulation'}
                      </span>
                    )}
                    {onPinClause && (
                      <button
                        type="button"
                        className="clause-pin-btn"
                        onClick={() => onPinClause(item)}
                        title={isIndo ? 'Sorot posisi klausul di dokumen' : 'Highlight clause in document'}
                      >
                        <MapPin size={12} aria-hidden="true" />
                        <span>{isIndo ? 'Sorot di Dokumen' : 'Pin in Doc'}</span>
                      </button>
                    )}
                    {item.pasal_regulasi_terkait && (
                      primaryReg ? (
                        <button
                          type="button"
                          className="citation-badge citation-badge-btn"
                          onClick={() => handleOpenLaw(primaryReg, item.pasal_regulasi_terkait)}
                          title={isIndo ? 'Klik untuk membuka naskah asli regulasi' : 'Click to open official text'}
                        >
                          <BookOpen size={12} aria-hidden="true" />
                          <span>{item.pasal_regulasi_terkait}</span>
                        </button>
                      ) : (
                        <span className="citation-badge">
                          <BookOpen size={12} aria-hidden="true" />
                          <span>{item.pasal_regulasi_terkait}</span>
                        </span>
                      )
                    )}
                    <span className={['status-chip', getStatusChipClass(item.status)].join(' ')}>
                      {getStatusIcon(item.status, 13)} {statusLabel(t, item.status)}
                    </span>
                    {hasPosition(item) && (
                      <span
                        className={`position-chip ${positionClass(item.posisi_perusahaan)}`}
                        aria-label={fill(t.crNetAria, { posisi: positionLabel(t, item.posisi_perusahaan) })}
                      >
                        {item.posisi_perusahaan === 'MENGUNTUNGKAN' ? '+' : item.posisi_perusahaan === 'MERUGIKAN' ? '−' : '='}
                        {' '}{positionLabel(t, item.posisi_perusahaan)}
                      </span>
                    )}
                  </div>
                </div>

                <div className={`clause-audit-drawer ${isExpanded ? 'is-open' : ''}`}>
                  <div className="clause-audit-drawer-inner">
                    <div className="clause-audit-body">
                      {/* 1. Side-by-Side Reality vs. Regulation Grid */}
                      <div className="clause-juxtaposition-grid">
                        {/* Column A: Contract Clause */}
                        <div className="clause-comparison-col">
                          <div className="clause-comparison-header">
                            <span className="flex items-center gap-1.5">
                              <FileText size={14} className="text-slate-400" />
                              {isIndo ? 'Kutipan Kontrak Anda' : 'Your Contract Clause'}
                            </span>
                            <span className="clause-comparison-badge" title={item.pasal}>
                              {item.pasal}
                            </span>
                          </div>
                          <div className="clause-comparison-body">
                            {renderFormattedClause(item.isi_pasal) || (
                              <em className="text-slate-400">
                                {isIndo ? 'Teks klausul tidak terekstraksi spesifik.' : 'No clause text extracted.'}
                              </em>
                            )}
                          </div>
                        </div>

                        {/* Column B: Primary Statutory Requirement */}
                        <div className="clause-comparison-col">
                          <div className="clause-comparison-header">
                            <span className="flex items-center gap-1.5">
                              <Scale size={14} className="text-sky-400" />
                              {isIndo ? 'Ketentuan Regulasi Resmi' : 'Statutory Requirement'}
                            </span>
                            {primaryReg ? (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                {typeof primaryReg.confidence_pct === 'number' && (
                                  <span
                                    style={{
                                      ...getConfidencePillStyle(primaryReg.confidence_pct),
                                      fontSize: '0.7rem',
                                      fontWeight: 700,
                                      padding: '2px 7px',
                                      borderRadius: '999px',
                                      whiteSpace: 'nowrap',
                                    }}
                                    title={
                                      `AI Match Confidence: ${primaryReg.confidence_pct}%` +
                                      (typeof primaryReg.similarity_pct === 'number' ? ` · Vector Similarity: ${primaryReg.similarity_pct}%` : '') +
                                      (typeof primaryReg.rerank_score === 'number' ? ` · Reranker Score: ${primaryReg.rerank_score}` : '')
                                    }
                                  >
                                    {primaryReg.confidence_pct}% {isIndo ? 'keyakinan' : 'confidence'}
                                  </span>
                                )}
                                <span className="clause-comparison-badge" title={`${primaryReg.jenis} ${primaryReg.nomor}`}>
                                  {primaryReg.jenis} {primaryReg.nomor}
                                </span>
                              </div>
                            ) : (
                              <span className="clause-comparison-badge">KUHPerdata</span>
                            )}
                          </div>
                          <div className="clause-comparison-body">
                            {primaryReg?.teks ? (
                              formatStatutoryText(primaryReg.teks)
                            ) : (
                              <p style={{ margin: 0, fontStyle: 'italic', color: 'var(--text-secondary)' }}>
                                {isIndo
                                  ? 'Dievaluasi berdasarkan asas umum kebebasan berkontrak (KUHPerdata Pasal 1338) dan kepatutan komersial.'
                                  : 'Evaluated under general freedom of contract principles (Civil Code Art. 1338) and industry standards.'}
                              </p>
                            )}
                          </div>
                          {primaryReg && (
                            <div className="clause-comparison-footer">
                              <button
                                type="button"
                                className="clause-open-law-btn"
                                onClick={() => handleOpenLaw(primaryReg, item.pasal_regulasi_terkait)}
                              >
                                <BookOpen size={13} />
                                <span>{isIndo ? 'Buka Naskah Asli Regulasi' : 'Open Official Law'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 2. Pluses and minuses for OUR side (commercial axis) */}
                      {hasPosition(item) ? (
                        <div className="clause-procon">
                          <div className="clause-procon-col clause-procon-col--plus">
                            <div className="clause-procon-head">
                              <PlusCircle size={14} aria-hidden="true" />
                              <span>{t.crPlusTitle}</span>
                              <span className="clause-procon-count">{item.kelebihan?.length ?? 0}</span>
                            </div>
                            {item.kelebihan && item.kelebihan.length > 0 ? (
                              <ul className="clause-procon-list">
                                {item.kelebihan.map((b, bIdx) => (
                                  <li key={bIdx}>
                                    <span className="clause-procon-point">{b.poin}</span>
                                    {b.alasan && <span className="clause-procon-reason">{b.alasan}</span>}
                                    <span className={`clause-basis clause-basis--${b.dasar === 'hukum' ? 'legal' : 'commercial'}`}>
                                      {b.dasar === 'hukum' ? t.crBasisLegal : t.crBasisCommercial}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="clause-procon-empty">{t.crPlusEmpty}</p>
                            )}
                          </div>

                          <div className="clause-procon-col clause-procon-col--minus">
                            <div className="clause-procon-head">
                              <MinusCircle size={14} aria-hidden="true" />
                              <span>{t.crMinusTitle}</span>
                              <span className="clause-procon-count">{item.kekurangan?.length ?? 0}</span>
                            </div>
                            {item.kekurangan && item.kekurangan.length > 0 ? (
                              <ul className="clause-procon-list">
                                {item.kekurangan.map((b, bIdx) => (
                                  <li key={bIdx}>
                                    <span className="clause-procon-point">{b.poin}</span>
                                    {b.alasan && <span className="clause-procon-reason">{b.alasan}</span>}
                                    <span className={`clause-basis clause-basis--${b.dasar === 'hukum' ? 'legal' : 'commercial'}`}>
                                      {b.dasar === 'hukum' ? t.crBasisLegal : t.crBasisCommercial}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="clause-procon-empty">{t.crMinusEmpty}</p>
                            )}
                          </div>

                          {item.catatan_posisi && (
                            <p className="clause-procon-note">{item.catatan_posisi}</p>
                          )}
                        </div>
                      ) : (
                        <div className="clause-position-pending clause-position-pending--inline">
                          {t.crNotAssessed}
                        </div>
                      )}

                      {/* 3. Structured Gap Analysis */}
                      <div className={`clause-gap-banner clause-gap-banner--${item.status?.toLowerCase().replace(/\s+/g, '-')}`}>
                        <div className="clause-gap-title">
                          {item.status === 'SESUAI' ? (
                            <CheckCircle2 size={15} style={{ color: 'var(--success-text, #10b981)' }} />
                          ) : (
                            <AlertTriangle size={15} style={{ color: item.status === 'FATAL' ? 'var(--danger-text, #ef4444)' : 'var(--warning-text, #f59e0b)' }} />
                          )}
                          <span>{isIndo ? 'Titik Kesenjangan (Gap Analysis)' : 'Compliance Gap Analysis'}</span>
                        </div>
                        <p className="clause-gap-text">{item.penjelasan}</p>

                        {(item.status === 'BERESIKO' || item.status === 'FATAL') && item.ai_analysis && (
                          <div className="clause-ai-impact-box" style={{ marginTop: '8px' }}>
                            <strong className="flex items-center gap-1.5" style={{ fontSize: '0.78rem', color: 'var(--text-primary)', marginBottom: '3px' }}>
                              <AlertCircle size={13} className="text-amber-400" /> {t.crAiImpact}
                            </strong>
                            <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                              {item.ai_analysis}
                            </p>
                          </div>
                        )}

                        {(item.saran_tindakan || item.catatan_posisi) &&
                          (item.status === 'TIDAK DIATUR' ||
                            (item.status === 'SESUAI' && item.posisi_perusahaan === 'MERUGIKAN')) && (
                            <div className="clause-ai-impact-box" style={{ marginTop: '8px' }}>
                              <strong className="flex items-center gap-1.5" style={{ fontSize: '0.78rem', color: 'var(--text-primary)', marginBottom: '3px' }}>
                                <AlertCircle size={13} className="text-amber-400" />
                                {isIndo ? 'Saran Pertimbangan Tim Legal (AI Advisory)' : 'Legal Team Advisory'}
                              </strong>
                              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                                {item.saran_tindakan || item.catatan_posisi}
                              </p>
                            </div>
                          )}
                      </div>

                      {/* 3. Actionable Redline Recommendation Box */}
                      {item.rekomendasi && item.rekomendasi !== '-' && (
                        <div className="clause-redline-card">
                          <div className="clause-redline-header">
                            <div className="clause-redline-title">
                              <Sparkles size={14} />
                              <span>{isIndo ? 'Rekomendasi Redline Klausul' : 'Actionable Redline Recommendation'}</span>
                            </div>
                            <button
                              type="button"
                              className={`clause-copy-redline-btn ${copiedKey === key ? 'is-copied' : ''}`}
                              onClick={() => handleCopyRedline(key, item.rekomendasi)}
                              title={isIndo ? 'Salin teks rekomendasi ke clipboard' : 'Copy recommendation'}
                            >
                              {copiedKey === key ? <Check size={13} /> : <Copy size={13} />}
                              <span>{copiedKey === key ? (isIndo ? 'Disalin!' : 'Copied!') : (isIndo ? 'Salin Redline' : 'Copy Redline')}</span>
                            </button>
                          </div>
                          <div className="clause-redline-content">
                            {item.rekomendasi}
                          </div>
                        </div>
                      )}

                      {/* 4. Additional Supporting Regulations if > 1 */}
                      {item.supporting_regulations && item.supporting_regulations.length > 1 && (
                        <div style={{ marginTop: '16px' }}>
                          <div className="clause-col-header">
                            <span>{t.crSources} Lainnya ({item.supporting_regulations.length - 1})</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {item.supporting_regulations.slice(1).map((reg, rIdx) => (
                              <SupportingRegulationAccordion key={rIdx} reg={reg} />
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {playbookResults.length > 0 && (
        <div style={{ marginTop: '24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ShieldCheck size={16} style={{ color: '#7c3aed' }} />
              <span style={{ fontWeight: 700, fontSize: '0.92rem', color: 'var(--text-primary)' }}>
                {isIndo ? 'Bagian 2 — Pemeriksaan Legal Playbook (Aturan Internal)' : 'Part 2 — Legal Playbook Rules Check'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.76rem', fontWeight: 600 }}>
              <span style={{ padding: '2px 9px', borderRadius: '999px', background: 'rgba(239, 68, 68, 0.12)', color: '#dc2626' }}>
                {playbookResults.filter((p) => p.violated_count > 0).length} {isIndo ? 'Melanggar' : 'Violated'}
              </span>
              <span style={{ padding: '2px 9px', borderRadius: '999px', background: 'rgba(16, 185, 129, 0.12)', color: '#059669' }}>
                {playbookResults.filter((p) => p.violated_count === 0).length} {isIndo ? 'Sesuai' : 'Compliant'}
              </span>
            </div>
          </div>

          <div className="clause-audit-list">
            {playbookResults.map((pr, pIdx) => {
              const pKey = `pb-${pr.pasal}-${pIdx}`;
              const isOpen = expandedPlaybookKeys.has(pKey);
              const hasViolations = pr.violated_count > 0;
              return (
                <div key={pKey} className={`clause-audit-card ${hasViolations ? 'clause-tone-fatal' : 'clause-tone-compliant'}`}>
                  <div className="clause-audit-header">
                    <button
                      type="button"
                      className="clause-audit-toggle"
                      onClick={() =>
                        setExpandedPlaybookKeys((prev) => {
                          const next = new Set(prev);
                          if (next.has(pKey)) next.delete(pKey);
                          else next.add(pKey);
                          return next;
                        })
                      }
                      aria-expanded={isOpen}
                    >
                      <ChevronDown size={18} className={`clause-chevron ${isOpen ? 'clause-chevron--open' : ''}`} aria-hidden="true" />
                      <span className="clause-pasal-title">{pr.pasal}</span>
                      <span className={`clause-pasal-preview ${isOpen ? 'clause-pasal-preview--hidden' : ''}`}>
                        {pr.isi_pasal}
                      </span>
                    </button>

                    <div className="clause-audit-header-right">
                      {pr.matched_categories?.map((cat) => (
                        <span
                          key={cat}
                          className="citation-badge"
                          style={{
                            background: 'rgba(124, 58, 237, 0.1)',
                            color: '#7c3aed',
                            borderColor: 'rgba(124, 58, 237, 0.28)',
                          }}
                        >
                          {cat}
                        </span>
                      ))}
                      <span
                        className="citation-badge"
                        style={
                          hasViolations
                            ? { background: 'rgba(239, 68, 68, 0.12)', color: '#dc2626', borderColor: 'rgba(239, 68, 68, 0.3)', fontWeight: 700 }
                            : { background: 'rgba(16, 185, 129, 0.12)', color: '#059669', borderColor: 'rgba(16, 185, 129, 0.3)', fontWeight: 700 }
                        }
                      >
                        {hasViolations
                          ? `${pr.violated_count} ${isIndo ? 'Pelanggaran' : pr.violated_count === 1 ? 'Violation' : 'Violations'}`
                          : (isIndo ? 'Sesuai Playbook' : 'Playbook Compliant')}
                      </span>
                    </div>
                  </div>

                  {isOpen && (
                    <div style={{ padding: '12px 16px 16px', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', background: 'var(--bg-element)', padding: '10px 12px', borderRadius: '8px' }}>
                        {pr.isi_pasal}
                      </div>
                      {pr.rule_findings.map((f, fIdx) => {
                        const isViol = f.status === 'VIOLATED';
                        return (
                          <div
                            key={`${f.rule_title}-${fIdx}`}
                            style={{
                              padding: '10px 12px',
                              borderRadius: '8px',
                              border: `1px solid ${isViol ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.28)'}`,
                              background: isViol ? 'rgba(239, 68, 68, 0.04)' : 'rgba(16, 185, 129, 0.04)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '4px',
                              fontSize: '0.82rem',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ color: 'var(--text-primary)' }}>{f.rule_title}</strong>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.72rem', color: '#7c3aed', fontWeight: 600 }}>{f.category}</span>
                                <span
                                  style={{
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    padding: '2px 7px',
                                    borderRadius: '999px',
                                    background: isViol ? 'rgba(239, 68, 68, 0.14)' : 'rgba(16, 185, 129, 0.14)',
                                    color: isViol ? '#dc2626' : '#059669',
                                  }}
                                >
                                  {isViol ? 'VIOLATED' : 'COMPLIANT'}
                                </span>
                              </div>
                            </div>
                            {f.explanation && <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{f.explanation}</p>}
                            {isViol && f.recommendation && (
                              <p style={{ margin: '2px 0 0', color: 'var(--text-primary)' }}>
                                <strong>{isIndo ? 'Saran:' : 'Recommendation:'}</strong> {f.recommendation}
                              </p>
                            )}
                            {isViol && f.preferred_fallback && (
                              <div style={{ marginTop: '4px', padding: '6px 8px', borderRadius: '6px', background: 'rgba(124, 58, 237, 0.06)', fontSize: '0.78rem' }}>
                                <strong>{isIndo ? 'Fallback Playbook:' : 'Preferred Fallback:'}</strong> {f.preferred_fallback}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(termGlossary.length > 0 || termMismatches.length > 0) && (
        <div
          className="compliance-section-card"
          style={{
            marginTop: '20px',
            border: '1px solid var(--border-subtle, rgba(148,163,184,0.22))',
            borderRadius: '12px',
            background: 'var(--bg-surface, var(--card-bg, #fff))',
            overflow: 'hidden',
          }}
        >
          <button
            type="button"
            onClick={() => setTermExpanded((prev) => !prev)}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 18px',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <BookOpen size={18} style={{ color: 'var(--accent-primary, #2563eb)' }} />
              <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                Terminology Consistency (Bilingual)
              </span>
              {termMismatches.length > 0 ? (
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '2px 10px',
                    borderRadius: '999px',
                    background: 'rgba(245, 158, 11, 0.14)',
                    color: '#d97706',
                  }}
                >
                  {termMismatches.length} mismatch{termMismatches.length === 1 ? '' : 'es'}
                </span>
              ) : (
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    padding: '2px 10px',
                    borderRadius: '999px',
                    background: 'rgba(16, 185, 129, 0.14)',
                    color: '#059669',
                  }}
                >
                  All {termGlossary.length} defined terms consistent
                </span>
              )}
            </div>
            <ChevronDown
              size={16}
              style={{
                transform: termExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 150ms ease',
              }}
            />
          </button>

          {termExpanded && (
            <div style={{ padding: '0 18px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {termMismatches.length === 0 ? (
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary, #64748b)' }}>
                  Every occurrence of the {termGlossary.length} extracted defined term{termGlossary.length === 1 ? '' : 's'} matches its counterpart across EN and ID clauses. Manage locked terms in the Document Editor Glossary.
                </p>
              ) : (
                termMismatches.map((m, idx) => (
                  <div
                    key={`${m.segment_id}-${m.source_term}-${idx}`}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(245, 158, 11, 0.28)',
                      background: 'rgba(245, 158, 11, 0.05)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{m.clause_label}</span>
                      <span style={{ fontSize: '0.78rem', color: '#b45309', fontWeight: 500 }}>
                        Found <strong>{m.matched_text || m.source_term}</strong> → expected <strong>{m.expected_term}</strong>
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '0.8rem', color: 'var(--text-secondary, #475569)' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.72rem', textTransform: 'uppercase', opacity: 0.75, marginBottom: '2px' }}>EN</div>
                        <div>{m.en_snippet}</div>
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.72rem', textTransform: 'uppercase', opacity: 0.75, marginBottom: '2px' }}>ID</div>
                        <div>{m.id_snippet}</div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <VerbatimLawDrawer
        isOpen={!!verbatimTarget}
        onClose={() => setVerbatimTarget(null)}
        regulation={verbatimTarget?.reg || null}
        citation={verbatimTarget?.citation}
      />
    </div>
  );
}

export function SupportingRegulationAccordion({ reg }: { reg: SupportingRegulation }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className={`source-item ${isOpen ? 'open' : ''}`}>
      <button className="source-header" onClick={() => setIsOpen(!isOpen)}>
        <div className="source-title">
          <span className="source-tag">{reg.sektor}</span>
          {reg.jenis} {reg.nomor}
          {typeof reg.confidence_pct === 'number' && (
            <span
              style={{
                ...getConfidencePillStyle(reg.confidence_pct),
                fontSize: '0.68rem',
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: '999px',
                marginLeft: '6px',
                whiteSpace: 'nowrap',
              }}
              title={
                `AI Match Confidence: ${reg.confidence_pct}%` +
                (typeof reg.similarity_pct === 'number' ? ` · Vector Similarity: ${reg.similarity_pct}%` : '') +
                (typeof reg.rerank_score === 'number' ? ` · Reranker Score: ${reg.rerank_score}` : '')
              }
            >
              {reg.confidence_pct}%
            </span>
          )}
        </div>
        <ChevronDown size={16} className="source-icon" />
      </button>
      <div className="source-content whitespace-pre-line">
        {formatStatutoryText(reg.teks)}
      </div>
    </div>
  );
}

function AuditScoreMeter({
  targetScore,
  isUnregulated,
  label,
}: {
  targetScore: number;
  isUnregulated: boolean;
  label: string;
}) {
  const [displayScore, setDisplayScore] = useState(0);

  useEffect(() => {
    let frameId: number;
    const start = performance.now();
    const duration = 850; // ms

    const animate = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / duration);
      // easeOutCubic: 1 - (1 - progress)^3
      const ease = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(ease * targetScore));

      if (progress < 1) {
        frameId = requestAnimationFrame(animate);
      }
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, [targetScore]);

  // Radius = 42, Circumference = 2 * PI * 42 ≈ 263.89
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - displayScore / 100);

  const strokeGradientId = isUnregulated
    ? 'score-grad-cyan'
    : targetScore >= 80
      ? 'score-grad-green'
      : targetScore >= 60
        ? 'score-grad-amber'
        : 'score-grad-red';

  return (
    <div className="compliance-score-meter-wrap" title={`Skor Kepatuhan: ${targetScore}%`}>
      <svg className="compliance-score-svg" viewBox="0 0 100 100" width="104" height="104">
        <defs>
          <linearGradient id="score-grad-cyan" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
          <linearGradient id="score-grad-green" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#34d399" />
            <stop offset="100%" stopColor="#10b981" />
          </linearGradient>
          <linearGradient id="score-grad-amber" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
          <linearGradient id="score-grad-red" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#f87171" />
            <stop offset="100%" stopColor="#ef4444" />
          </linearGradient>
        </defs>
        {/* Background track */}
        <circle
          cx="50"
          cy="50"
          r={radius}
          className="score-track"
          strokeWidth="7"
          fill="none"
        />
        {/* Animated Progress Meter */}
        <circle
          cx="50"
          cy="50"
          r={radius}
          className="score-fill"
          strokeWidth="7.5"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          stroke={`url(#${strokeGradientId})`}
          fill="none"
          transform="rotate(-90 50 50)"
        />
      </svg>

      <div className="compliance-score-inner">
        <span className="compliance-score-number">{displayScore}%</span>
        <span className="compliance-score-label">{label}</span>
      </div>
    </div>
  );
}