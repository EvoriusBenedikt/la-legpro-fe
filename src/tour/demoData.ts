import type { AgentActionProposal, AgentToolStep } from '../components/AgentPatchCard';
import type { ComplianceResult, ComplianceSummary } from '../components/ComplianceResultsViewer';
import type { ReviewStatus } from '../components/DocumentActionMenu';
import type { StringKey } from '../i18n';

export const DEMO_NOTEBOOK_ID = 'tour-demo-notebook';
export const DEMO_CONTRACT_ID = 'tour-demo-contract';

export function isTourDemoId(id?: string | null): boolean {
  return id === DEMO_NOTEBOOK_ID || id === DEMO_CONTRACT_ID;
}

export interface DemoOpinionSource {
  id: string;
  jenis: string;
  nomor: string;
  sektor: string;
  judul: string;
  snippet: string;
  rerank_score?: number;
  filename?: string | null;
}

export interface DemoOpinionMessage {
  id: number;
  role: 'user' | 'ai';
  content: string;
  sources?: DemoOpinionSource[];
  action_proposal?: AgentActionProposal | null;
  tool_steps?: AgentToolStep[];
  suggested_actions?: string[];
  kind?: 'greeting' | 'error';
  errorKey?: StringKey;
  errorParams?: Record<string, string | number>;
  attachment_ids?: string[];
}

export const DEMO_COMPLIANCE_SUMMARY: ComplianceSummary = {
  jenis_dokumen: 'Perjanjian Kerja Sama (PKS)',
  sektor_bisnis: 'Teknologi Informasi & Cloud',
  pihak_pertama: 'PT Aplikanusa Lintasarta',
  pihak_kedua: 'PT Nusantara Cloud',
  pokok_perjanjian:
    'Penyediaan infrastruktur komputasi awan, penyimpanan data terenkripsi, dan layanan terkelola Data Center Tier III.',
  tanggal_berakhir: '2027-06-30',
  skor_kepatuhan: 84,
  sesuai: 2,
  beresiko: 1,
  fatal: 0,
  tidak_diatur: 0,
  total_klausul: 3,
  pihak_kita: 'PT Aplikanusa Lintasarta',
  peran_kita: 'Penyedia Layanan',
  klausul_menguntungkan: 1,
  klausul_netral: 1,
  klausul_merugikan: 1,
  skor_posisi: 72,
};

export const DEMO_COMPLIANCE_RESULTS: ComplianceResult[] = [
  {
    pasal: 'Pasal 6 — Pelindungan & Pemrosesan Data Pribadi',
    judul: 'Pelindungan & Pemrosesan Data Pribadi',
    isi_pasal:
      'Para Pihak sepakat menjaga kerahasiaan data pelanggan yang diproses pada infrastruktur cloud selama masa perjanjian berlangsung.',
    status: 'BERESIKO',
    penjelasan:
      'Klausul belum mencantumkan batas waktu pemberitahuan tertulis maksimal 3 x 24 jam apabila terjadi kegagalan pelindungan data pribadi.',
    pasal_regulasi_terkait: 'UU No. 27 Tahun 2022 Pasal 46 ayat (1)',
    rekomendasi:
      'Tambahkan kewajiban pemberitahuan tertulis paling lambat 3 x 24 jam kepada subjek data dan otoritas terkait saat terjadi insiden data.',
    posisi_perusahaan: 'MERUGIKAN',
    catatan_posisi:
      'Tanpa batas waktu pelaporan insiden yang tegas, tanggung jawab pelaporan dapat dibebankan sepihak kepada penyedia infrastruktur.',
    supporting_regulations: [
      {
        jenis: 'UNDANG-UNDANG',
        nomor: '27 Tahun 2022',
        sektor: 'Pelindungan Data Pribadi',
        legal_status: 'Berlaku',
        teks: 'Dalam hal terjadi kegagalan Pelindungan Data Pribadi, Pengendali Data Pribadi wajib menyampaikan pemberitahuan secara tertulis paling lambat 3 x 24 (tiga kali dua puluh empat) jam.',
      },
    ],
  },
  {
    pasal: 'Pasal 2 — Ruang Lingkup Layanan & Tingkat Ketersediaan (SLA)',
    judul: 'Ruang Lingkup Layanan & Tingkat Ketersediaan (SLA)',
    isi_pasal:
      'Penyedia menjamin tingkat ketersediaan infrastruktur cloud sebesar 99,9% setiap bulan kalender dengan pemantauan keamanan 24/7.',
    status: 'SESUAI',
    penjelasan:
      'Komitmen tingkat layanan (SLA) dan standar keandalan sistem elektronik telah selaras dengan ketentuan penyelenggaraan sistem elektronik.',
    pasal_regulasi_terkait: 'PP No. 71 Tahun 2019 Pasal 14',
    rekomendasi: 'Pertahankan rumusan SLA dan lampirkan matriks kompensasi restitusi secara proporsional.',
    posisi_perusahaan: 'MENGUNTUNGKAN',
    supporting_regulations: [
      {
        jenis: 'PERATURAN PEMERINTAH',
        nomor: '71 Tahun 2019',
        sektor: 'Penyelenggaraan Sistem dan Transaksi Elektronik',
        legal_status: 'Berlaku',
        teks: 'Penyelenggara Sistem Elektronik wajib menyelenggarakan Sistem Elektronik secara andal dan aman serta bertanggung jawab terhadap beroperasinya Sistem Elektronik sebagaimana mestinya.',
      },
    ],
  },
  {
    pasal: 'Pasal 9 — Jangka Waktu & Pengakhiran Perjanjian',
    judul: 'Jangka Waktu & Pengakhiran Perjanjian',
    isi_pasal:
      'Perjanjian ini berlaku selama 24 (dua puluh empat) bulan dan dapat diakhiri lebih awal dengan pemberitahuan tertulis 60 hari sebelumnya.',
    status: 'SESUAI',
    penjelasan:
      'Prosedur pengakhiran lebih awal dan pemberitahuan tertulis telah diatur secara seimbang bagi kedua belah pihak.',
    pasal_regulasi_terkait: 'KUHPerdata Pasal 1266',
    rekomendasi: 'Pastikan tata cara migrasi dan penghapusan data pasca-pengakhiran tetap merujuk pada berita acara serah terima.',
    posisi_perusahaan: 'NETRAL',
    supporting_regulations: [],
  },
];

export const DEMO_NOTEBOOK_ROW = {
  id: DEMO_NOTEBOOK_ID,
  filename: 'PKS_Layanan_Cloud_Lintasarta_2026.pdf',
  company_name: 'PT Nusantara Cloud (Contoh Tutorial)',
  expiration_date: '2027-06-30',
  created_at: '2026-11-20T09:00:00Z',
  modified_at: '2026-11-20T09:00:00Z',
  last_accessed_at: '2026-11-23T06:00:00Z',
  document_count: 1,
  icon: 'handshake',
  recent_documents: ['PKS_Layanan_Cloud_Lintasarta_2026.pdf'],
};

export const DEMO_NOTEBOOK_DOC_ITEM = {
  id: DEMO_CONTRACT_ID,
  filename: 'PKS_Layanan_Cloud_Lintasarta_2026.pdf',
  company_name: 'PT Nusantara Cloud (Contoh Tutorial)',
  created_at: '2026-11-20T09:00:00Z',
  review_status: 'in_progress' as ReviewStatus,
};

export const DEMO_CONTRACT_DETAIL = {
  id: DEMO_CONTRACT_ID,
  notebook_id: DEMO_NOTEBOOK_ID,
  notebook_name: 'PT Nusantara Cloud (Contoh Tutorial)',
  filename: 'PKS_Layanan_Cloud_Lintasarta_2026.pdf',
  company_name: 'PT Nusantara Cloud (Contoh Tutorial)',
  expiration_date: '2027-06-30',
  created_at: '2026-11-20T09:00:00Z',
  review_status: 'in_progress' as ReviewStatus,
  results: {
    summary: DEMO_COMPLIANCE_SUMMARY,
    results: DEMO_COMPLIANCE_RESULTS,
    detected_contract_type: 'PKS',
    missing_clauses: [],
  },
};

export const DEMO_OPINION_MESSAGES: DemoOpinionMessage[] = [
  {
    id: 900001,
    role: 'user',
    content: 'Apa kewajiban pelaporan jika terjadi insiden kebocoran data pribadi menurut UU PDP?',
  },
  {
    id: 900002,
    role: 'ai',
    content:
      'Berdasarkan **Pasal 46 ayat (1) UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi** [1], apabila terjadi kegagalan pelindungan data pribadi, Pengendali Data Pribadi wajib menyampaikan pemberitahuan secara tertulis paling lambat **3 x 24 jam** kepada Subjek Data Pribadi dan lembaga penyelenggara PDP.',
    sources: [
      {
        id: 'demo-uu-27-2022',
        jenis: 'UNDANG-UNDANG',
        nomor: '27 Tahun 2022',
        judul: 'Pelindungan Data Pribadi',
        sektor: 'Teknologi Informasi',
        snippet:
          'Pasal 46 ayat (1): Dalam hal terjadi kegagalan Pelindungan Data Pribadi, Pengendali Data Pribadi wajib menyampaikan pemberitahuan secara tertulis paling lambat 3 x 24 (tiga kali dua puluh empat) jam kepada Subjek Data Pribadi dan Lembaga.',
        rerank_score: 0.96,
      },
    ],
  },
];
