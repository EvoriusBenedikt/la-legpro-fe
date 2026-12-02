import api from '../../services/api';

export interface TextSourceItem {
  name: string;
  text: string;
}

export interface SopSectionItem {
  heading: string;
  content_markdown: string;
  regulation_refs: string[];
}

export interface TraceabilityRow {
  obligation_id: string;
  regulation_source: string;
  pasal_ayat: string;
  obligation_summary: string;
  sop_section: string;
  sop_clause_ref: string;
  source_verified?: boolean;
}

export interface SopDraftResponse {
  run_id: string;
  title: string;
  document_number_placeholder: string;
  approval_status: string;
  auto_approved: boolean;
  sections: Record<string, SopSectionItem>;
  missing_mandatory_sections: string[];
  traceability_matrix: TraceabilityRow[];
  sources_used: string[];
  draft_markdown: string;
  draft_html: string;
}

export interface SopRevisionItem {
  section_id: string;
  section_title: string;
  before_text: string;
  after_text: string;
  change_reason: string;
  old_regulation_ref: string;
  new_regulation_ref: string;
  proposed_redaction: string;
  diff_unified?: string;
}

export interface SopReviseResponse {
  run_id: string;
  title: string;
  approval_status: string;
  auto_approved: boolean;
  regulatory_changes_summary: Array<{
    old_provision: string;
    new_provision: string;
    change_type: string;
    basis: string;
  }>;
  revisions: SopRevisionItem[];
  unchanged_sections: Array<{ section_id: string; heading: string; raw: string }>;
  total_sections: number;
  impacted_count: number;
  unchanged_count: number;
  revised_full_markdown: string;
  draft_html: string;
}

export type ComplianceStatus = 'Terpenuhi' | 'Sebagian' | 'Belum Diatur' | 'Perlu Verifikasi';

export interface ComplianceMatrixRow {
  pasal_ketentuan: string;
  kewajiban: string;
  dokumen_internal: string;
  bagian_sop: string;
  status: ComplianceStatus;
  bukti_pendukung: string;
  gap: string;
  rekomendasi: string;
  evidence_verified: boolean;
}

export interface ComplianceMatrixResponse {
  run_id: string;
  title: string;
  approval_status: string;
  auto_approved: boolean;
  summary: Record<ComplianceStatus, number>;
  rows: ComplianceMatrixRow[];
  matrix_markdown: string;
}

export interface SopTemplateItem {
  id: string;
  user_id: string;
  title: string;
  description: string;
  source_filename: string;
  structure_json: {
    headings?: Array<{ level: number; style: string; text: string; numbering_pattern: string }>;
    tables?: Array<{ index: number; headers: string[]; row_count: number; col_count: number; is_metadata_table: boolean }>;
    placeholders?: string[];
    styles?: Record<string, unknown>;
    outline_text?: string;
  };
  created_at: string;
}

export interface SopTemplateDraftResponse {
  run_id: string;
  title: string;
  document_number: string;
  approval_status: string;
  auto_approved: boolean;
  metadata_values: Record<string, string>;
  draft_markdown: string;
  draft_html: string;
  template_compliance: {
    numbering_preserved: boolean;
    tables_included: boolean;
    placeholders_filled: boolean;
    draft_watermark_applied: boolean;
  };
}

export interface ValidationFinding {
  finding_id: string;
  category:
    | 'TANPA_DASAR_REGULASI'
    | 'SALAH_KUTIP'
    | 'BELUM_LENGKAP'
    | 'BERTENTANGAN'
    | 'PERLU_KEPUTUSAN_INTERNAL';
  severity: 'Tinggi' | 'Sedang' | 'Rendah';
  draft_section: string;
  draft_excerpt: string;
  source_reference: string;
  issue_description: string;
  suggested_correction: string;
}

export interface SopValidateResponse {
  run_id: string;
  title: string;
  approval_status: string;
  auto_approved: boolean;
  requires_human_signoff: boolean;
  disclaimer: string;
  unmatched_citations: string[];
  findings: ValidationFinding[];
  summary: {
    total_findings: number;
    by_category: Record<string, number>;
    by_severity: Record<string, number>;
  };
}

export async function extractSopFileText(file: File): Promise<{ filename: string; text: string }> {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post('/api/sop/extract-text', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function listSopTemplates(): Promise<SopTemplateItem[]> {
  const { data } = await api.get('/api/sop/templates');
  return data.templates || [];
}

export async function uploadSopTemplate(file: File, title: string, description = ''): Promise<SopTemplateItem> {
  const form = new FormData();
  form.append('file', file);
  form.append('title', title);
  form.append('description', description);
  const { data } = await api.post('/api/sop/templates/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return {
    id: data.id,
    user_id: '',
    title: data.title,
    description: data.description,
    source_filename: data.source_filename,
    structure_json: data.structure,
    created_at: new Date().toISOString(),
  };
}

export async function deleteSopTemplate(templateId: string): Promise<void> {
  await api.delete(`/api/sop/templates/${templateId}`);
}

export async function createSopDraft(payload: {
  prompt: string;
  reg_ids?: string[];
  regulation_texts?: TextSourceItem[];
  example_sop_text?: string;
  template_id?: string;
}): Promise<SopDraftResponse> {
  const { data } = await api.post('/api/sop/draft', payload);
  return data;
}

export async function reviseSop(payload: {
  existing_sop_text: string;
  old_regulation_text: string;
  new_regulation_text: string;
  prompt?: string;
}): Promise<SopReviseResponse> {
  const { data } = await api.post('/api/sop/revise', payload);
  return data;
}

export async function createComplianceMatrix(payload: {
  regulation_text: string;
  reg_ids?: string[];
  internal_sops: TextSourceItem[];
  prompt?: string;
}): Promise<ComplianceMatrixResponse> {
  const { data } = await api.post('/api/sop/compliance-matrix', payload);
  return data;
}

export async function createSopFromTemplate(payload: {
  template_id: string;
  approved_example_text?: string;
  regulation_texts?: TextSourceItem[];
  reg_ids?: string[];
  prompt: string;
  title?: string;
}): Promise<SopTemplateDraftResponse> {
  const { data } = await api.post('/api/sop/template-draft', payload);
  return data;
}

export async function validateSopDraft(payload: {
  draft_text: string;
  source_regulations?: TextSourceItem[];
  reference_sops?: TextSourceItem[];
  prompt?: string;
}): Promise<SopValidateResponse> {
  const { data } = await api.post('/api/sop/validate', payload);
  return data;
}

export async function downloadSopRunDocx(runId: string, filenamePrefix = 'Draft_SOP'): Promise<void> {
  const res = await api.post(`/api/sop/runs/${runId}/export/docx`, {}, { responseType: 'blob' });
  const blob = new Blob([res.data], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filenamePrefix.replace(/[^A-Za-z0-9._-]+/g, '_')}_DRAFT.docx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
