import React, { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileDiff,
  FilePlus2,
  FileText,
  LayoutTemplate,
  Plus,
  ShieldAlert,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ComplianceMatrixResponse,
  ComplianceStatus,
  SopDraftResponse,
  SopReviseResponse,
  SopTemplateDraftResponse,
  SopTemplateItem,
  SopValidateResponse,
  TextSourceItem,
} from './sop/sopApi';
import {
  createComplianceMatrix,
  createSopDraft,
  createSopFromTemplate,
  deleteSopTemplate,
  downloadSopRunDocx,
  extractSopFileText,
  listSopTemplates,
  reviseSop,
  uploadSopTemplate,
  validateSopDraft,
} from './sop/sopApi';
import './SopStudio.css';

type SopTab = 'draft' | 'revise' | 'matrix' | 'template' | 'validate';

const STATUS_CLASS: Record<ComplianceStatus, string> = {
  Terpenuhi: 'sop-pill-terpenuhi',
  Sebagian: 'sop-pill-sebagian',
  'Belum Diatur': 'sop-pill-belum',
  'Perlu Verifikasi': 'sop-pill-verifikasi',
};

export const SopStudio: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SopTab>('draft');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Shared templates list (used in Tab 1 & Tab 4)
  const [templates, setTemplates] = useState<SopTemplateItem[]>([]);

  // Tab 1: Draft SOP Baru (Case 8)
  const [draftPrompt, setDraftPrompt] = useState('');
  const [draftRegName, setDraftRegName] = useState('Regulasi Sumber');
  const [draftRegText, setDraftRegText] = useState('');
  const [draftExampleSop, setDraftExampleSop] = useState('');
  const [draftResult, setDraftResult] = useState<SopDraftResponse | null>(null);

  // Tab 2: Revisi SOP (Case 9)
  const [revExistingSop, setRevExistingSop] = useState('');
  const [revOldReg, setRevOldReg] = useState('');
  const [revNewReg, setRevNewReg] = useState('');
  const [revPrompt, setRevPrompt] = useState('');
  const [revShowUnchanged, setRevShowUnchanged] = useState(false);
  const [revResult, setRevResult] = useState<SopReviseResponse | null>(null);

  // Tab 3: Matriks Kepatuhan (Case 10)
  const [matRegText, setMatRegText] = useState('');
  const [matPrompt, setMatPrompt] = useState('');
  const [matSops, setMatSops] = useState<TextSourceItem[]>([
    { name: 'SOP Internal 1', text: '' },
  ]);
  const [matFilter, setMatFilter] = useState<string>('ALL');
  const [matResult, setMatResult] = useState<ComplianceMatrixResponse | null>(null);

  // Tab 4: Template Bank DOCX (Case 11)
  const [tplTitle, setTplTitle] = useState('');
  const [tplFile, setTplFile] = useState<File | null>(null);
  const [selectedTplId, setSelectedTplId] = useState('');
  const [tplPrompt, setTplPrompt] = useState('');
  const [tplRegText, setTplRegText] = useState('');
  const [tplApprovedExample, setTplApprovedExample] = useState('');
  const [tplResult, setTplResult] = useState<SopTemplateDraftResponse | null>(null);

  // Tab 5: Validasi Draft (Case 12)
  const [valDraftText, setValDraftText] = useState('');
  const [valRegText, setValRegText] = useState('');
  const [valRefSopText, setValRefSopText] = useState('');
  const [valCategoryFilter, setValCategoryFilter] = useState<string>('ALL');
  const [valResult, setValResult] = useState<SopValidateResponse | null>(null);

  useEffect(() => {
    listSopTemplates()
      .then((items) => {
        setTemplates(items);
        if (items.length > 0 && !selectedTplId) {
          setSelectedTplId(items[0].id);
        }
      })
      .catch(() => {
        // Non-blocking on initial load
      });
  }, []);

  const handleFileExtract = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onText: (text: string, filename: string) => void
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const res = await extractSopFileText(file);
      onText(res.text, res.filename);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Gagal mengekstrak teks dari file.');
    }
  };

  const sendDraftToValidator = (draftText: string, regText = '') => {
    setValDraftText(draftText);
    if (regText) setValRegText(regText);
    setActiveTab('validate');
  };

  // ── Handlers ──

  const handleRunDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftPrompt.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await createSopDraft({
        prompt: draftPrompt,
        regulation_texts: draftRegText.trim()
          ? [{ name: draftRegName || 'Regulasi Sumber', text: draftRegText }]
          : [],
        example_sop_text: draftExampleSop.trim() || undefined,
      });
      setDraftResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Gagal menyusun draft SOP.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunRevise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revExistingSop.trim() || !revOldReg.trim() || !revNewReg.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await reviseSop({
        existing_sop_text: revExistingSop,
        old_regulation_text: revOldReg,
        new_regulation_text: revNewReg,
        prompt: revPrompt,
      });
      setRevResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Gagal menganalisis revisi SOP.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunMatrix = async (e: React.FormEvent) => {
    e.preventDefault();
    const validSops = matSops.filter((s) => s.text.trim());
    if (!matRegText.trim() || validSops.length === 0) {
      setError('Harap isi teks regulasi dan minimal 1 SOP internal.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await createComplianceMatrix({
        regulation_text: matRegText,
        internal_sops: validSops,
        prompt: matPrompt,
      });
      setMatResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Gagal menyusun matriks kepatuhan.');
    } finally {
      setLoading(false);
    }
  };

  const handleUploadTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplFile || !tplTitle.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const created = await uploadSopTemplate(tplFile, tplTitle.trim());
      setTemplates((prev) => [created, ...prev]);
      setSelectedTplId(created.id);
      setTplTitle('');
      setTplFile(null);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Gagal mengunggah template .docx.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunTemplateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTplId || !tplPrompt.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await createSopFromTemplate({
        template_id: selectedTplId,
        prompt: tplPrompt,
        approved_example_text: tplApprovedExample.trim() || undefined,
        regulation_texts: tplRegText.trim()
          ? [{ name: 'Regulasi Sumber', text: tplRegText }]
          : [],
      });
      setTplResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Gagal menyusun draft sesuai template Bank.');
    } finally {
      setLoading(false);
    }
  };

  const handleRunValidate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valDraftText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await validateSopDraft({
        draft_text: valDraftText,
        source_regulations: valRegText.trim()
          ? [{ name: 'Regulasi Sumber', text: valRegText }]
          : [],
        reference_sops: valRefSopText.trim()
          ? [{ name: 'SOP Referensi', text: valRefSopText }]
          : [],
      });
      setValResult(res);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Gagal memvalidasi draft SOP.');
    } finally {
      setLoading(false);
    }
  };

  const selectedTemplateObj = templates.find((t) => t.id === selectedTplId);

  return (
    <div className="sop-studio">
      <div className="sop-header">
        <div>
          <h1>SOP &amp; BPP Studio</h1>
          <p className="sop-subtitle">
            Penyusunan, revisi terdampak regulasi, pemetaan kepatuhan, template Bank DOCX, dan validasi pra-finalisasi.
          </p>
        </div>
      </div>

      <div className="sop-tabs" role="tablist">
        <button
          type="button"
          className={`sop-tab-btn ${activeTab === 'draft' ? 'active' : ''}`}
          onClick={() => setActiveTab('draft')}
        >
          <FilePlus2 size={16} /> Draft SOP Baru
        </button>
        <button
          type="button"
          className={`sop-tab-btn ${activeTab === 'revise' ? 'active' : ''}`}
          onClick={() => setActiveTab('revise')}
        >
          <FileDiff size={16} /> Revisi SOP
        </button>
        <button
          type="button"
          className={`sop-tab-btn ${activeTab === 'matrix' ? 'active' : ''}`}
          onClick={() => setActiveTab('matrix')}
        >
          <Table2 size={16} /> Matriks Kepatuhan
        </button>
        <button
          type="button"
          className={`sop-tab-btn ${activeTab === 'template' ? 'active' : ''}`}
          onClick={() => setActiveTab('template')}
        >
          <LayoutTemplate size={16} /> Template Bank (DOCX)
        </button>
        <button
          type="button"
          className={`sop-tab-btn ${activeTab === 'validate' ? 'active' : ''}`}
          onClick={() => setActiveTab('validate')}
        >
          <FileCheck2 size={16} /> Validasi Draft
        </button>
      </div>

      {error && (
        <div className="sop-error-box">
          <strong>Error:</strong> {error}
        </div>
      )}

      {/* ── TAB 1: DRAFT SOP BARU (Case 8) ───────────────────────────────── */}
      {activeTab === 'draft' && (
        <div className="sop-grid">
          <form className="sop-card" onSubmit={handleRunDraft}>
            <h2>Susun Draft SOP dari Regulasi</h2>
            <div className="sop-field">
              <label>Instruksi Penyusunan SOP</label>
              <textarea
                placeholder="Contoh: Susun SOP Keamanan Informasi Perbankan sesuai POJK terkait, mencakup kontrol akses, enkripsi, dan pelaporan insiden."
                value={draftPrompt}
                onChange={(e) => setDraftPrompt(e.target.value)}
                required
              />
            </div>
            <div className="sop-field">
              <label>Nama Regulasi Sumber</label>
              <input
                type="text"
                value={draftRegName}
                onChange={(e) => setDraftRegName(e.target.value)}
              />
            </div>
            <div className="sop-field">
              <label>
                <span>Teks Regulasi Sumber</span>
                <label className="sop-btn-upload">
                  <Upload size={13} /> Upload DOCX/TXT
                  <input
                    type="file"
                    accept=".docx,.txt,.md"
                    hidden
                    onChange={(e) =>
                      handleFileExtract(e, (text, fn) => {
                        setDraftRegText(text);
                        setDraftRegName(fn);
                      })
                    }
                  />
                </label>
              </label>
              <textarea
                placeholder="Tempel teks pasal regulasi sumber (opsional jika ingin pencarian RAG otomatis)."
                value={draftRegText}
                onChange={(e) => setDraftRegText(e.target.value)}
              />
            </div>
            <div className="sop-field">
              <label>
                <span>Contoh SOP Internal (Opsional)</span>
                <label className="sop-btn-upload">
                  <Upload size={13} /> Upload DOCX/TXT
                  <input
                    type="file"
                    accept=".docx,.txt,.md"
                    hidden
                    onChange={(e) => handleFileExtract(e, (text) => setDraftExampleSop(text))}
                  />
                </label>
              </label>
              <textarea
                placeholder="Tempel contoh gaya/terminologi SOP internal."
                value={draftExampleSop}
                onChange={(e) => setDraftExampleSop(e.target.value)}
              />
            </div>
            <button type="submit" className="sop-btn sop-btn-primary" disabled={loading}>
              {loading ? 'Menyusun Draft...' : 'Susun Draft SOP'}
            </button>
          </form>

          <div className="sop-card">
            {!draftResult ? (
              <div className="sop-empty-state">
                Draft SOP 7-bagian beserta Matriks Ketelusuran Regulasi akan tampil di sini.
              </div>
            ) : (
              <>
                <div className="sop-draft-banner">
                  <span>STATUS: {draftResult.approval_status} (BELUM DISAHKAN)</span>
                  <div className="sop-btn-row">
                    <button
                      type="button"
                      className="sop-btn sop-btn-secondary"
                      onClick={() =>
                        sendDraftToValidator(draftResult.draft_markdown, draftRegText)
                      }
                    >
                      <FileCheck2 size={15} /> Validasi Draft Ini
                    </button>
                    <button
                      type="button"
                      className="sop-btn sop-btn-primary"
                      onClick={() => downloadSopRunDocx(draftResult.run_id, draftResult.title)}
                    >
                      <Download size={15} /> Export DOCX
                    </button>
                  </div>
                </div>

                <h3>Matriks Ketelusuran Kewajiban ke Regulasi</h3>
                <div className="sop-table-wrap">
                  <table className="sop-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Regulasi</th>
                        <th>Pasal/Ayat</th>
                        <th>Kewajiban</th>
                        <th>Bagian SOP</th>
                        <th>Status Sumber</th>
                      </tr>
                    </thead>
                    <tbody>
                      {draftResult.traceability_matrix.map((row) => (
                        <tr key={row.obligation_id}>
                          <td>{row.obligation_id}</td>
                          <td>{row.regulation_source}</td>
                          <td>{row.pasal_ayat}</td>
                          <td>{row.obligation_summary}</td>
                          <td>
                            {row.sop_section} ({row.sop_clause_ref})
                          </td>
                          <td>
                            <span
                              className={`sop-pill ${
                                row.source_verified ? 'sop-pill-terpenuhi' : 'sop-pill-verifikasi'
                              }`}
                            >
                              {row.source_verified ? 'Terverifikasi' : 'Perlu Cek'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="sop-markdown-body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {draftResult.draft_markdown}
                  </ReactMarkdown>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 2: REVISI SOP (Case 9) ───────────────────────────────────── */}
      {activeTab === 'revise' && (
        <div className="sop-grid">
          <form className="sop-card" onSubmit={handleRunRevise}>
            <h2>Analisis Revisi SOP Akibat Perubahan Regulasi</h2>
            <div className="sop-field">
              <label>
                <span>SOP Eksisting</span>
                <label className="sop-btn-upload">
                  <Upload size={13} /> Upload DOCX/TXT
                  <input
                    type="file"
                    accept=".docx,.txt,.md"
                    hidden
                    onChange={(e) => handleFileExtract(e, (text) => setRevExistingSop(text))}
                  />
                </label>
              </label>
              <textarea
                placeholder="Tempel isi SOP eksisting..."
                value={revExistingSop}
                onChange={(e) => setRevExistingSop(e.target.value)}
                required
              />
            </div>
            <div className="sop-field">
              <label>Regulasi Lama</label>
              <textarea
                placeholder="Tempel ketentuan regulasi lama..."
                value={revOldReg}
                onChange={(e) => setRevOldReg(e.target.value)}
                required
              />
            </div>
            <div className="sop-field">
              <label>Regulasi Baru</label>
              <textarea
                placeholder="Tempel ketentuan regulasi terbaru..."
                value={revNewReg}
                onChange={(e) => setRevNewReg(e.target.value)}
                required
              />
            </div>
            <div className="sop-field">
              <label>Catatan Tambahan (Opsional)</label>
              <input
                type="text"
                value={revPrompt}
                onChange={(e) => setRevPrompt(e.target.value)}
                placeholder="Fokus penyesuaian..."
              />
            </div>
            <button type="submit" className="sop-btn sop-btn-primary" disabled={loading}>
              {loading ? 'Menganalisis Dampak...' : 'Analisis & Susun Usulan Revisi'}
            </button>
          </form>

          <div className="sop-card">
            {!revResult ? (
              <div className="sop-empty-state">
                Perbandingan Before vs. After per bagian terdampak serta bagian tidak terdampak (utuh) akan tampil di sini.
              </div>
            ) : (
              <>
                <div className="sop-draft-banner">
                  <span>
                    {revResult.impacted_count} Bagian Terdampak / {revResult.unchanged_count} Bagian Utuh —{' '}
                    {revResult.approval_status}
                  </span>
                  <div className="sop-btn-row">
                    <button
                      type="button"
                      className="sop-btn sop-btn-secondary"
                      onClick={() =>
                        sendDraftToValidator(revResult.revised_full_markdown, revNewReg)
                      }
                    >
                      <FileCheck2 size={15} /> Validasi Draft Ini
                    </button>
                    <button
                      type="button"
                      className="sop-btn sop-btn-primary"
                      onClick={() => downloadSopRunDocx(revResult.run_id, revResult.title)}
                    >
                      <Download size={15} /> Export Revised DOCX
                    </button>
                  </div>
                </div>

                {revResult.revisions.map((rev) => (
                  <div key={rev.section_id} className="sop-card" style={{ padding: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong>
                        [{rev.section_id}] {rev.section_title}
                      </strong>
                      <span className="sop-pill sop-pill-sebagian">
                        {rev.old_regulation_ref} &rarr; {rev.new_regulation_ref}
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569' }}>
                      <strong>Alasan Perubahan:</strong> {rev.change_reason}
                    </p>
                    <div className="sop-diff-grid">
                      <div className="sop-diff-before">
                        <strong>Sebelum:</strong>
                        {'\n'}
                        {rev.before_text}
                      </div>
                      <div className="sop-diff-after">
                        <strong>Sesudah (Usulan Redaksi):</strong>
                        {'\n'}
                        {rev.proposed_redaction || rev.after_text}
                      </div>
                    </div>
                  </div>
                ))}

                <div>
                  <button
                    type="button"
                    className="sop-btn sop-btn-secondary"
                    onClick={() => setRevShowUnchanged((v) => !v)}
                  >
                    {revShowUnchanged
                      ? 'Sembunyikan Bagian Tidak Terdampak'
                      : `Lihat ${revResult.unchanged_sections.length} Bagian Tidak Terdampak (Utuh)`}
                  </button>
                  {revShowUnchanged && (
                    <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {revResult.unchanged_sections.map((sec) => (
                        <div
                          key={sec.section_id}
                          style={{
                            background: '#f8fafc',
                            border: '1px solid #e2e8f0',
                            borderRadius: 8,
                            padding: 10,
                            fontSize: '0.82rem',
                            whiteSpace: 'pre-wrap',
                          }}
                        >
                          <strong>
                            [{sec.section_id}] {sec.heading}
                          </strong>
                          {'\n'}
                          {sec.raw}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 3: MATRIKS KEPATUHAN (Case 10) ───────────────────────────── */}
      {activeTab === 'matrix' && (
        <div className="sop-grid">
          <form className="sop-card" onSubmit={handleRunMatrix}>
            <h2>Pemetaan Kepatuhan Regulasi vs SOP</h2>
            <div className="sop-field">
              <label>
                <span>Teks Regulasi Target</span>
                <label className="sop-btn-upload">
                  <Upload size={13} /> Upload DOCX/TXT
                  <input
                    type="file"
                    accept=".docx,.txt,.md"
                    hidden
                    onChange={(e) => handleFileExtract(e, (text) => setMatRegText(text))}
                  />
                </label>
              </label>
              <textarea
                placeholder="Tempel pasal-pasal regulasi yang akan dipetakan..."
                value={matRegText}
                onChange={(e) => setMatRegText(e.target.value)}
                required
              />
            </div>

            {matSops.map((sop, idx) => (
              <div key={idx} className="sop-field" style={{ borderTop: '1px solid #e2e8f0', paddingTop: 10 }}>
                <label>
                  <span>SOP Internal #{idx + 1}</span>
                  <div className="sop-btn-row">
                    <label className="sop-btn-upload">
                      <Upload size={12} /> DOCX/TXT
                      <input
                        type="file"
                        accept=".docx,.txt,.md"
                        hidden
                        onChange={(e) =>
                          handleFileExtract(e, (text, fn) => {
                            setMatSops((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { name: fn, text } : item
                              )
                            );
                          })
                        }
                      />
                    </label>
                    {matSops.length > 1 && (
                      <button
                        type="button"
                        className="sop-btn-upload"
                        style={{ background: 'none', border: 'none', color: '#dc2626' }}
                        onClick={() =>
                          setMatSops((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </label>
                <input
                  type="text"
                  value={sop.name}
                  onChange={(e) =>
                    setMatSops((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                    )
                  }
                  placeholder="Nama SOP"
                />
                <textarea
                  value={sop.text}
                  onChange={(e) =>
                    setMatSops((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item))
                    )
                  }
                  placeholder="Tempel isi SOP..."
                />
              </div>
            ))}

            <button
              type="button"
              className="sop-btn sop-btn-secondary"
              onClick={() =>
                setMatSops((prev) => [
                  ...prev,
                  { name: `SOP Internal ${prev.length + 1}`, text: '' },
                ])
              }
            >
              <Plus size={15} /> Tambah SOP Internal
            </button>

            <div className="sop-field">
              <label>Fokus Pemetaan (Opsional)</label>
              <input
                type="text"
                value={matPrompt}
                onChange={(e) => setMatPrompt(e.target.value)}
                placeholder="Contoh: Fokus pada manajemen insiden & enkripsi"
              />
            </div>

            <button type="submit" className="sop-btn sop-btn-primary" disabled={loading}>
              {loading ? 'Memetakan Kepatuhan...' : 'Buat Matriks Kepatuhan'}
            </button>
          </form>

          <div className="sop-card">
            {!matResult ? (
              <div className="sop-empty-state">
                Matriks kepatuhan 8-kolom dengan verifikasi bukti pendukung otomatis akan tampil di sini.
              </div>
            ) : (
              <>
                <div className="sop-draft-banner">
                  <span>{matResult.title}</span>
                  <button
                    type="button"
                    className="sop-btn sop-btn-primary"
                    onClick={() => downloadSopRunDocx(matResult.run_id, matResult.title)}
                  >
                    <Download size={15} /> Export Matrix DOCX
                  </button>
                </div>

                <div className="sop-btn-row">
                  {(['ALL', 'Terpenuhi', 'Sebagian', 'Belum Diatur', 'Perlu Verifikasi'] as const).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        className={`sop-btn ${
                          matFilter === st ? 'sop-btn-primary' : 'sop-btn-secondary'
                        }`}
                        onClick={() => setMatFilter(st)}
                      >
                        {st === 'ALL'
                          ? `Semua (${matResult.rows.length})`
                          : `${st} (${matResult.summary[st] || 0})`}
                      </button>
                    )
                  )}
                </div>

                <div className="sop-table-wrap">
                  <table className="sop-table">
                    <thead>
                      <tr>
                        <th>Pasal</th>
                        <th>Kewajiban</th>
                        <th>Dokumen Internal</th>
                        <th>Bagian SOP</th>
                        <th>Status</th>
                        <th>Bukti Pendukung</th>
                        <th>Gap</th>
                        <th>Rekomendasi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {matResult.rows
                        .filter((r) => matFilter === 'ALL' || r.status === matFilter)
                        .map((row, i) => (
                          <tr key={i}>
                            <td>{row.pasal_ketentuan}</td>
                            <td>{row.kewajiban}</td>
                            <td>{row.dokumen_internal}</td>
                            <td>{row.bagian_sop}</td>
                            <td>
                              <span className={`sop-pill ${STATUS_CLASS[row.status]}`}>
                                {row.status}
                              </span>
                            </td>
                            <td>{row.bukti_pendukung}</td>
                            <td>{row.gap}</td>
                            <td>{row.rekomendasi}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 4: TEMPLATE BANK DOCX (Case 11) ──────────────────────────── */}
      {activeTab === 'template' && (
        <div className="sop-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <form className="sop-card" onSubmit={handleUploadTemplate}>
              <h2>1. Unggah Template Bank (.docx)</h2>
              <div className="sop-field">
                <label>Nama Template</label>
                <input
                  type="text"
                  value={tplTitle}
                  onChange={(e) => setTplTitle(e.target.value)}
                  placeholder="Contoh: Template SOP Standar Bank v2"
                  required
                />
              </div>
              <div className="sop-field">
                <label>File Template (.docx)</label>
                <input
                  type="file"
                  accept=".docx"
                  onChange={(e) => setTplFile(e.target.files?.[0] || null)}
                  required
                />
              </div>
              <button type="submit" className="sop-btn sop-btn-secondary" disabled={loading}>
                <Upload size={15} /> Simpan Template DOCX
              </button>
            </form>

            <form className="sop-card" onSubmit={handleRunTemplateDraft}>
              <h2>2. Susun Draft Mengikuti Template</h2>
              <div className="sop-field">
                <label>Pilih Template Bank</label>
                <select
                  value={selectedTplId}
                  onChange={(e) => setSelectedTplId(e.target.value)}
                  required
                >
                  <option value="">-- Pilih template --</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} ({t.source_filename})
                    </option>
                  ))}
                </select>
              </div>
              {selectedTemplateObj && (
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: 10,
                    fontSize: '0.78rem',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <strong>Struktur Terdeteksi:</strong>
                    <button
                      type="button"
                      style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}
                      onClick={() => {
                        deleteSopTemplate(selectedTemplateObj.id).then(() => {
                          setTemplates((prev) => prev.filter((x) => x.id !== selectedTemplateObj.id));
                          setSelectedTplId('');
                        });
                      }}
                    >
                      Hapus
                    </button>
                  </div>
                  {selectedTemplateObj.structure_json?.outline_text || '(Struktur standar)'}
                </div>
              )}
              <div className="sop-field">
                <label>Instruksi Draft</label>
                <textarea
                  value={tplPrompt}
                  onChange={(e) => setTplPrompt(e.target.value)}
                  placeholder="Susun SOP Pengelolaan Risiko TI mengikuti struktur template..."
                  required
                />
              </div>
              <div className="sop-field">
                <label>Regulasi Sumber (Opsional)</label>
                <textarea
                  value={tplRegText}
                  onChange={(e) => setTplRegText(e.target.value)}
                  placeholder="Tempel teks regulasi..."
                />
              </div>
              <div className="sop-field">
                <label>Contoh SOP yang Sudah Disetujui (Opsional)</label>
                <textarea
                  value={tplApprovedExample}
                  onChange={(e) => setTplApprovedExample(e.target.value)}
                  placeholder="Tempel contoh SOP yang sudah disetujui untuk referensi gaya..."
                />
              </div>
              <button type="submit" className="sop-btn sop-btn-primary" disabled={loading || !selectedTplId}>
                {loading ? 'Menyusun Draft...' : 'Generate Draft Sesuai Template'}
              </button>
            </form>
          </div>

          <div className="sop-card">
            {!tplResult ? (
              <div className="sop-empty-state">
                Draft SOP yang mengikuti struktur &amp; gaya Template Bank akan tampil di sini dan siap diunduh sebagai file Word (.docx) editable.
              </div>
            ) : (
              <>
                <div className="sop-draft-banner">
                  <span>STATUS: {tplResult.approval_status}</span>
                  <div className="sop-btn-row">
                    <button
                      type="button"
                      className="sop-btn sop-btn-secondary"
                      onClick={() => sendDraftToValidator(tplResult.draft_markdown, tplRegText)}
                    >
                      <FileCheck2 size={15} /> Validasi Draft Ini
                    </button>
                    <button
                      type="button"
                      className="sop-btn sop-btn-primary"
                      onClick={() => downloadSopRunDocx(tplResult.run_id, tplResult.title)}
                    >
                      <Download size={15} /> Download DOCX
                    </button>
                  </div>
                </div>

                <div className="sop-btn-row" style={{ fontSize: '0.8rem' }}>
                  <span className="sop-pill sop-pill-terpenuhi">
                    <CheckCircle2 size={12} /> Penomoran:{' '}
                    {tplResult.template_compliance.numbering_preserved ? 'Sesuai' : 'Cek'}
                  </span>
                  <span className="sop-pill sop-pill-terpenuhi">
                    Tabel: {tplResult.template_compliance.tables_included ? 'Tersedia' : 'Tidak'}
                  </span>
                  <span className="sop-pill sop-pill-belum">
                    Watermark Draft: Aktif
                  </span>
                </div>

                <div className="sop-markdown-body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {tplResult.draft_markdown}
                  </ReactMarkdown>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── TAB 5: VALIDASI DRAFT (Case 12) ──────────────────────────────── */}
      {activeTab === 'validate' && (
        <div className="sop-grid">
          <form className="sop-card" onSubmit={handleRunValidate}>
            <h2>Validasi Draft Sebelum Finalisasi</h2>
            <div className="sop-field">
              <label>
                <span>Draf SOP yang Akan Divalidasi</span>
                <label className="sop-btn-upload">
                  <Upload size={13} /> Upload DOCX/TXT
                  <input
                    type="file"
                    accept=".docx,.txt,.md"
                    hidden
                    onChange={(e) => handleFileExtract(e, (text) => setValDraftText(text))}
                  />
                </label>
              </label>
              <textarea
                placeholder="Tempel teks draf SOP hasil AI..."
                value={valDraftText}
                onChange={(e) => setValDraftText(e.target.value)}
                required
              />
            </div>
            <div className="sop-field">
              <label>Regulasi Sumber</label>
              <textarea
                placeholder="Tempel teks regulasi sumber untuk verifikasi sitasi..."
                value={valRegText}
                onChange={(e) => setValRegText(e.target.value)}
              />
            </div>
            <div className="sop-field">
              <label>SOP Referensi Internal (Opsional)</label>
              <textarea
                placeholder="Tempel SOP referensi untuk pengecekan konsistensi..."
                value={valRefSopText}
                onChange={(e) => setValRefSopText(e.target.value)}
              />
            </div>
            <button type="submit" className="sop-btn sop-btn-primary" disabled={loading}>
              {loading ? 'Memvalidasi Draft...' : 'Jalankan Validasi Pra-Finalisasi'}
            </button>
          </form>

          <div className="sop-card">
            {!valResult ? (
              <div className="sop-empty-state">
                Temuan audit 5-kategori (Tanpa Dasar Regulasi, Salah Kutip, Belum Lengkap, Bertentangan, Perlu Keputusan Internal) akan tampil di sini.
              </div>
            ) : (
              <>
                <div className="sop-draft-banner">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <ShieldAlert size={16} /> DRAFT — MEMERLUKAN PERSETUJUAN (Tidak Disahkan Otomatis)
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569' }}>
                  {valResult.disclaimer}
                </p>

                {valResult.unmatched_citations.length > 0 && (
                  <div className="sop-error-box">
                    <AlertTriangle size={14} /> Sitasi Pasal tidak ditemukan di regulasi sumber:{' '}
                    <strong>{valResult.unmatched_citations.join(', ')}</strong>
                  </div>
                )}

                <div className="sop-btn-row">
                  {(['ALL', 'TANPA_DASAR_REGULASI', 'SALAH_KUTIP', 'BELUM_LENGKAP', 'BERTENTANGAN', 'PERLU_KEPUTUSAN_INTERNAL'] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`sop-btn ${
                          valCategoryFilter === cat ? 'sop-btn-primary' : 'sop-btn-secondary'
                        }`}
                        onClick={() => setValCategoryFilter(cat)}
                      >
                        {cat === 'ALL'
                          ? `Semua (${valResult.summary.total_findings})`
                          : `${cat} (${valResult.summary.by_category[cat] || 0})`}
                      </button>
                    )
                  )}
                </div>

                <div className="sop-table-wrap">
                  <table className="sop-table">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Kategori</th>
                        <th>Keparahan</th>
                        <th>Bagian</th>
                        <th>Temuan</th>
                        <th>Saran Perbaikan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {valResult.findings
                        .filter(
                          (f) => valCategoryFilter === 'ALL' || f.category === valCategoryFilter
                        )
                        .map((f) => (
                          <tr key={f.finding_id}>
                            <td>{f.finding_id}</td>
                            <td>
                              <code>{f.category}</code>
                            </td>
                            <td>
                              <span
                                className={`sop-pill ${
                                  f.severity === 'Tinggi'
                                    ? 'sop-pill-tinggi'
                                    : f.severity === 'Sedang'
                                    ? 'sop-pill-sedang'
                                    : 'sop-pill-rendah'
                                }`}
                              >
                                {f.severity}
                              </span>
                            </td>
                            <td>{f.draft_section}</td>
                            <td>
                              <div>{f.issue_description}</div>
                              {f.draft_excerpt && f.draft_excerpt !== '-' && (
                                <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 4 }}>
                                  <FileText size={11} /> Kutipan: &ldquo;{f.draft_excerpt}&rdquo;
                                </div>
                              )}
                            </td>
                            <td>{f.suggested_correction}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SopStudio;
