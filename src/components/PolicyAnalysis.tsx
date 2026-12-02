import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileSearch,
  GitCompare,
  HelpCircle,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import api from '../services/api';
import { apiErrorMsg } from '../apiErrors';
import { msg, useStrings } from '../i18n';
import './PolicyAnalysis.css';

interface RagSourceItem {
  source_ref: string;
  judul: string;
  jenis?: string;
  source_type?: string;
}

interface ClauseRef {
  doc_id: string;
  document_title: string;
  source_ref: string;
  location: string;
  excerpt: string;
}

interface ExplicitConflictItem {
  pair_id: string;
  clause_a: ClauseRef;
  clause_b: ClauseRef;
  description: string;
  parameter_diff?: {
    parameter_name?: string;
    value_a?: string;
    value_b?: string;
    unit?: string;
  };
  harmonization_recommendation: string;
  prevailing_document: string | null;
  requires_hierarchy_review: boolean;
  hierarchy_guidance: string;
}

interface SemanticConflictItem {
  pair_id: string;
  clause_a: ClauseRef;
  clause_b: ClauseRef;
  conflict_description: string;
  security_or_compliance_impact: string;
  harmonization_recommendation: string;
}

interface DuplicationItem {
  pair_id: string;
  clause_a: ClauseRef;
  clause_b: ClauseRef;
  duplication_kind: 'identik' | 'substantif';
  lexical_similarity: number;
  substance_summary: string;
  consolidation_recommendation: string;
}

interface NeedsVerificationItem {
  pair_id: string;
  clause_a: ClauseRef;
  clause_b: ClauseRef;
  status: string;
  description: string;
  verification_question: string;
}

interface SuppressedFalsePositiveItem {
  pair_id: string;
  clause_a: ClauseRef;
  clause_b: ClauseRef;
  scope_difference_reason: string;
}

interface ConflictAnalysisResult {
  run_id?: string;
  explicit_conflicts: ExplicitConflictItem[];
  semantic_conflicts: SemanticConflictItem[];
  duplications: DuplicationItem[];
  needs_verification: NeedsVerificationItem[];
  suppressed_false_positives: SuppressedFalsePositiveItem[];
  summary: {
    documents_analyzed: number;
    provisions_extracted: number;
    explicit_conflicts_count: number;
    semantic_conflicts_count: number;
    duplications_count: number;
    needs_verification_count: number;
    suppressed_false_positives_count: number;
  };
}

interface ImpactedDocItem {
  document_title: string;
  source_ref: string;
  impact_type: 'direct' | 'indirect';
  internal_section: string;
  current_condition: string;
  evidence_excerpt: string;
  required_changes: string;
  revision_priority: 'tinggi' | 'sedang' | 'rendah';
  priority_rationale: string;
  regulatory_basis: string;
}

interface ImpactAnalysisResult {
  run_id?: string;
  impacted_documents: ImpactedDocItem[];
  unaffected_documents: { document_title: string; source_ref: string; reason: string }[];
  dropped_unverified_count: number;
  summary: {
    total_internal_documents: number;
    impacted_count: number;
    direct_impact_count: number;
    indirect_impact_count: number;
    high_priority_count: number;
    unaffected_count: number;
  };
}

interface PolicyAnalysisProps {
  reportId?: string;
}

export default function PolicyAnalysis({ reportId }: PolicyAnalysisProps) {
  const tr = useStrings();
  const [activeTab, setActiveTab] = useState<'conflicts' | 'impact'>('conflicts');
  const [internalSources, setInternalSources] = useState<RagSourceItem[]>([]);
  const [selectedRefs, setSelectedRefs] = useState<string[]>([]);
  const [loadingSources, setLoadingSources] = useState(false);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [conflictResult, setConflictResult] = useState<ConflictAnalysisResult | null>(null);
  const [showSuppressed, setShowSuppressed] = useState(false);

  const [regTitle, setRegTitle] = useState('');
  const [regText, setRegText] = useState('');
  const [impactPrompt, setImpactPrompt] = useState(
    'Identifikasi semua SOP yang terdampak oleh perubahan pengaturan pengelolaan aset informasi dan berikan rekomendasi penyesuaiannya.',
  );
  const [impactResult, setImpactResult] = useState<ImpactAnalysisResult | null>(null);

  const loadSources = useCallback(async () => {
    setLoadingSources(true);
    try {
      const resp = await api.get('/api/rag-sources/list');
      const raw: RagSourceItem[] = resp.data?.sources || resp.data?.items || [];
      const internals = raw.filter(
        (s) =>
          (s.source_ref || '').startsWith('internal:') ||
          (s.source_type || '').toLowerCase().includes('internal'),
      );
      setInternalSources(internals);
    } catch {
      // Optional source list; user can still run with reportId
    } finally {
      setLoadingSources(false);
    }
  }, []);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  const toggleRef = (ref: string) => {
    setSelectedRefs((prev) =>
      prev.includes(ref) ? prev.filter((item) => item !== ref) : [...prev, ref],
    );
  };

  const handleRunConflicts = async () => {
    setError(null);
    setRunning(true);
    try {
      const resp = await api.post('/api/policy-analysis/conflicts', {
        source_refs: selectedRefs.length >= 2 ? selectedRefs : undefined,
        report_id: selectedRefs.length < 2 ? reportId : undefined,
      });
      setConflictResult(resp.data);
    } catch (err) {
      setError(msg(tr, apiErrorMsg(err, 'errUnexpected')));
    } finally {
      setRunning(false);
    }
  };

  const handleRunImpact = async () => {
    setError(null);
    setRunning(true);
    try {
      const resp = await api.post('/api/policy-analysis/impact', {
        prompt_query: impactPrompt,
        regulation_title: regTitle || undefined,
        regulation_text: regText || undefined,
        report_id: reportId || undefined,
      });
      setImpactResult(resp.data);
    } catch (err) {
      setError(msg(tr, apiErrorMsg(err, 'errUnexpected')));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="pa-container">
      <div className="pa-header">
        <div>
          <h1 className="pa-title">
            <GitCompare size={22} />
            Analisis Kebijakan Internal &amp; Dampak Regulasi
          </h1>
          <p className="pa-subtitle">
            Deteksi konflik eksplisit/semantik, duplikasi SOP, disambiguasi cakupan, dan pemetaan dampak perubahan regulasi.
          </p>
        </div>
      </div>

      <div className="pa-tabs">
        <button
          type="button"
          className={`pa-tab ${activeTab === 'conflicts' ? 'active' : ''}`}
          onClick={() => setActiveTab('conflicts')}
        >
          <ShieldAlert size={16} />
          Konflik &amp; Duplikasi SOP
        </button>
        <button
          type="button"
          className={`pa-tab ${activeTab === 'impact' ? 'active' : ''}`}
          onClick={() => setActiveTab('impact')}
        >
          <FileSearch size={16} />
          Analisis Dampak Regulasi
        </button>
      </div>

      {error && <div className="pa-error">{error}</div>}

      {activeTab === 'conflicts' && (
        <>
          <div className="pa-panel">
            <div className="pa-card-head">
              <strong>Pilih Dokumen Kebijakan / SOP Internal (minimal 2)</strong>
              {loadingSources && <Loader2 size={16} className="spin" />}
            </div>

            {internalSources.length > 0 ? (
              <div className="pa-source-grid">
                {internalSources.map((src) => {
                  const isSel = selectedRefs.includes(src.source_ref);
                  return (
                    <label
                      key={src.source_ref}
                      className={`pa-source-item ${isSel ? 'selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={isSel}
                        onChange={() => toggleRef(src.source_ref)}
                      />
                      <span>{src.judul || src.source_ref}</span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="pa-subtitle">
                {reportId
                  ? 'Menggunakan dokumen internal pada workspace aktif.'
                  : 'Belum ada dokumen SOP internal terindeks. Unggah dokumen internal terlebih dahulu.'}
              </p>
            )}

            <div className="pa-actions">
              <button
                type="button"
                className="pa-btn-primary"
                disabled={running || (selectedRefs.length < 2 && !reportId)}
                onClick={handleRunConflicts}
              >
                {running ? <Loader2 size={16} className="spin" /> : <GitCompare size={16} />}
                Jalankan Analisis Konflik &amp; Duplikasi
              </button>
            </div>
          </div>

          {conflictResult && (
            <div className="pa-panel">
              <div className="pa-summary-row">
                <span className="pa-stat-pill danger">
                  Konflik Eksplisit: {conflictResult.summary.explicit_conflicts_count}
                </span>
                <span className="pa-stat-pill warning">
                  Konflik Semantik: {conflictResult.summary.semantic_conflicts_count}
                </span>
                <span className="pa-stat-pill info">
                  Duplikasi: {conflictResult.summary.duplications_count}
                </span>
                <span className="pa-stat-pill warning">
                  Perlu Verifikasi: {conflictResult.summary.needs_verification_count}
                </span>
                <span className="pa-stat-pill success">
                  Bukan Konflik (Cakupan Berbeda): {conflictResult.summary.suppressed_false_positives_count}
                </span>
              </div>

              {conflictResult.explicit_conflicts.map((item) => (
                <div key={item.pair_id} className="pa-card">
                  <div className="pa-card-head">
                    <span className="pa-badge explicit">
                      <AlertTriangle size={13} /> Konflik Eksplisit
                    </span>
                    {item.parameter_diff?.value_a && item.parameter_diff?.value_b && (
                      <span className="pa-stat-pill danger">
                        {item.parameter_diff.value_a} vs {item.parameter_diff.value_b}
                      </span>
                    )}
                  </div>
                  <p>{item.description}</p>
                  <div className="pa-clauses-grid">
                    <div className="pa-clause-box">
                      <div className="pa-clause-meta">
                        {item.clause_a.document_title} — {item.clause_a.location}
                      </div>
                      <div>{item.clause_a.excerpt}</div>
                    </div>
                    <div className="pa-clause-box">
                      <div className="pa-clause-meta">
                        {item.clause_b.document_title} — {item.clause_b.location}
                      </div>
                      <div>{item.clause_b.excerpt}</div>
                    </div>
                  </div>
                  {item.requires_hierarchy_review && (
                    <div className="pa-banner-warning">
                      <strong>Perlu Verifikasi Hierarki &amp; Status Dokumen:</strong>{' '}
                      {item.hierarchy_guidance}
                    </div>
                  )}
                  <div>
                    <strong>Rekomendasi Harmonisasi:</strong> {item.harmonization_recommendation}
                  </div>
                </div>
              ))}

              {conflictResult.semantic_conflicts.map((item) => (
                <div key={item.pair_id} className="pa-card">
                  <div className="pa-card-head">
                    <span className="pa-badge semantic">
                      <ShieldAlert size={13} /> Konflik Semantik
                    </span>
                  </div>
                  <p>{item.conflict_description}</p>
                  <div className="pa-clauses-grid">
                    <div className="pa-clause-box">
                      <div className="pa-clause-meta">
                        {item.clause_a.document_title} — {item.clause_a.location}
                      </div>
                      <div>{item.clause_a.excerpt}</div>
                    </div>
                    <div className="pa-clause-box">
                      <div className="pa-clause-meta">
                        {item.clause_b.document_title} — {item.clause_b.location}
                      </div>
                      <div>{item.clause_b.excerpt}</div>
                    </div>
                  </div>
                  <div className="pa-banner-danger">
                    <strong>Dampak Pengamanan Data &amp; Kepatuhan:</strong>{' '}
                    {item.security_or_compliance_impact}
                  </div>
                  <div>
                    <strong>Rekomendasi Harmonisasi:</strong> {item.harmonization_recommendation}
                  </div>
                </div>
              ))}

              {conflictResult.duplications.map((item) => (
                <div key={item.pair_id} className="pa-card">
                  <div className="pa-card-head">
                    <span className={`pa-badge ${item.duplication_kind}`}>
                      <Copy size={13} /> Duplikasi {item.duplication_kind === 'identik' ? 'Identik' : 'Substantif'}
                    </span>
                    <span className="pa-stat-pill">
                      Kemiripan leksikal: {Math.round((item.lexical_similarity || 0) * 100)}%
                    </span>
                  </div>
                  <p>{item.substance_summary}</p>
                  <div className="pa-clauses-grid">
                    <div className="pa-clause-box">
                      <div className="pa-clause-meta">
                        {item.clause_a.document_title} — {item.clause_a.location}
                      </div>
                      <div>{item.clause_a.excerpt}</div>
                    </div>
                    <div className="pa-clause-box">
                      <div className="pa-clause-meta">
                        {item.clause_b.document_title} — {item.clause_b.location}
                      </div>
                      <div>{item.clause_b.excerpt}</div>
                    </div>
                  </div>
                  <div>
                    <strong>Rekomendasi Konsolidasi / Referensi Silang:</strong>{' '}
                    {item.consolidation_recommendation}
                  </div>
                </div>
              ))}

              {conflictResult.needs_verification.map((item) => (
                <div key={item.pair_id} className="pa-card">
                  <div className="pa-card-head">
                    <span className="pa-badge verify">
                      <HelpCircle size={13} /> Perlu Verifikasi
                    </span>
                  </div>
                  <p>{item.description}</p>
                  <div className="pa-banner-warning">
                    <strong>Pertanyaan Klarifikasi:</strong> {item.verification_question}
                  </div>
                </div>
              ))}

              {conflictResult.suppressed_false_positives.length > 0 && (
                <div>
                  <button
                    type="button"
                    className="pa-btn-secondary"
                    onClick={() => setShowSuppressed((s) => !s)}
                  >
                    <CheckCircle2 size={15} />
                    {showSuppressed ? 'Sembunyikan' : 'Tampilkan'} Bukan Konflik (Cakupan Berbeda) (
                    {conflictResult.suppressed_false_positives.length})
                  </button>
                  {showSuppressed &&
                    conflictResult.suppressed_false_positives.map((item) => (
                      <div key={item.pair_id} className="pa-card" style={{ marginTop: '0.65rem' }}>
                        <div className="pa-clause-meta">
                          {item.clause_a.document_title} ({item.clause_a.location}) vs{' '}
                          {item.clause_b.document_title} ({item.clause_b.location})
                        </div>
                        <div>{item.scope_difference_reason}</div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === 'impact' && (
        <>
          <div className="pa-panel">
            <div className="pa-field">
              <label htmlFor="pa-reg-title">Judul / Nomor Regulasi (opsional)</label>
              <input
                id="pa-reg-title"
                className="pa-input"
                value={regTitle}
                onChange={(e) => setRegTitle(e.target.value)}
                placeholder="Contoh: POJK Pengelolaan Aset Informasi 2026"
              />
            </div>

            <div className="pa-field">
              <label htmlFor="pa-reg-text">Teks Perubahan Regulasi (opsional jika menggunakan korpus)</label>
              <textarea
                id="pa-reg-text"
                className="pa-textarea"
                rows={4}
                value={regText}
                onChange={(e) => setRegText(e.target.value)}
                placeholder="Tempel pasal atau ketentuan regulasi baru di sini..."
              />
            </div>

            <div className="pa-field">
              <label htmlFor="pa-impact-prompt">Instruksi / Pertanyaan Analisis Dampak</label>
              <textarea
                id="pa-impact-prompt"
                className="pa-textarea"
                rows={2}
                value={impactPrompt}
                onChange={(e) => setImpactPrompt(e.target.value)}
              />
            </div>

            <div className="pa-actions">
              <button
                type="button"
                className="pa-btn-primary"
                disabled={running || (!impactPrompt.trim() && !regText.trim())}
                onClick={handleRunImpact}
              >
                {running ? <Loader2 size={16} className="spin" /> : <FileSearch size={16} />}
                Petakan SOP Terdampak
              </button>
            </div>
          </div>

          {impactResult && (
            <div className="pa-panel">
              <div className="pa-summary-row">
                <span className="pa-stat-pill info">
                  Total SOP Dipindai: {impactResult.summary.total_internal_documents}
                </span>
                <span className="pa-stat-pill danger">
                  Terdampak Langsung: {impactResult.summary.direct_impact_count}
                </span>
                <span className="pa-stat-pill warning">
                  Terdampak Tidak Langsung: {impactResult.summary.indirect_impact_count}
                </span>
                <span className="pa-stat-pill danger">
                  Prioritas Tinggi: {impactResult.summary.high_priority_count}
                </span>
                <span className="pa-stat-pill success">
                  Tidak Terdampak: {impactResult.summary.unaffected_count}
                </span>
              </div>

              <div className="pa-table-wrap">
                <table className="pa-table">
                  <thead>
                    <tr>
                      <th>Dokumen SOP</th>
                      <th>Bab / Pasal</th>
                      <th>Jenis Dampak</th>
                      <th>Kondisi Saat Ini &amp; Bukti</th>
                      <th>Perubahan Diperlukan</th>
                      <th>Prioritas</th>
                      <th>Dasar Regulasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {impactResult.impacted_documents.map((doc) => (
                      <tr key={doc.source_ref}>
                        <td>
                          <strong>{doc.document_title}</strong>
                        </td>
                        <td>{doc.internal_section}</td>
                        <td>
                          <span
                            className={`pa-badge ${doc.impact_type === 'direct' ? 'explicit' : 'substantif'}`}
                          >
                            {doc.impact_type === 'direct' ? 'Langsung' : 'Tidak Langsung'}
                          </span>
                        </td>
                        <td>
                          <div>{doc.current_condition}</div>
                          {doc.evidence_excerpt && (
                            <small style={{ color: '#64748b' }}>“{doc.evidence_excerpt}”</small>
                          )}
                        </td>
                        <td>{doc.required_changes}</td>
                        <td>
                          <span
                            className={`pa-badge ${
                              doc.revision_priority === 'tinggi'
                                ? 'explicit'
                                : doc.revision_priority === 'sedang'
                                  ? 'verify'
                                  : 'substantif'
                            }`}
                          >
                            {doc.revision_priority}
                          </span>
                        </td>
                        <td>{doc.regulatory_basis}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
