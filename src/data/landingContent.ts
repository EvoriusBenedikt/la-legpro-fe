export type LandingLocale = 'en' | 'id';

export interface LandingStat {
  value: string;
  label: string;
}

export interface CapabilityCard {
  id: 'compliance' | 'risk' | 'audit';
  badge: string;
  title: string;
  body: string;
  items: string[];
  previewTag: string;
  previewMeta: string;
}

export interface TeaserTab {
  id: 'workspace' | 'clauses' | 'pulse';
  label: string;
  caption: string;
  bullets: string[];
  imageSrc: string;
  imageAlt: string;
}

export interface WorkflowStep {
  num: string;
  title: string;
  body: string;
}

export interface ComparisonRow {
  aspect: string;
  manual: string;
  withApp: string;
}

export interface PilotImpactCard {
  id: 'vendor' | 'policy' | 'audit';
  metric: string;
  title: string;
  body: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface LandingContent {
  nav: {
    capabilities: string;
    product: string;
    how: string;
    security: string;
    faq: string;
    signIn: string;
    requestDemo: string;
    langAria: string;
  };
  hero: {
    eyebrow: string;
    title: string;
    titleAccent: string;
    lede: string;
    ctaPrimary: string;
    ctaSecondary: string;
    trustline: string;
    calloutRefs: string;
    calloutPasal: string;
    stats: LandingStat[];
  };
  regulatory: {
    label: string;
    tags: string[];
  };
  capabilities: {
    eyebrow: string;
    title: string;
    body: string;
    cards: CapabilityCard[];
  };
  teaser: {
    eyebrow: string;
    title: string;
    body: string;
    tabs: TeaserTab[];
  };
  how: {
    eyebrow: string;
    title: string;
    body: string;
    steps: WorkflowStep[];
  };
  impact: {
    eyebrow: string;
    title: string;
    body: string;
    manualHeader: string;
    appHeader: string;
    rows: ComparisonRow[];
    cards: PilotImpactCard[];
    fineprint: string;
  };
  security: {
    eyebrow: string;
    title: string;
    body: string;
    controls: string[];
    perimeterTitle: string;
    perimeterBody: string;
    diagramVpcLabel: string;
    diagramBoundaryLabel: string;
    diagramExternalLabel: string;
  };
  faq: {
    eyebrow: string;
    title: string;
    body: string;
    items: FaqItem[];
  };
  demo: {
    eyebrow: string;
    title: string;
    body: string;
    highlights: string[];
    fullNameLabel: string;
    fullNamePlaceholder: string;
    workEmailLabel: string;
    workEmailPlaceholder: string;
    companyLabel: string;
    companyPlaceholder: string;
    teamSizeLabel: string;
    peopleUnit: string;
    submitLabel: string;
    submittingLabel: string;
    errRequired: string;
    errInvalidEmail: string;
    errSubmitFailed: string;
    fallbackEmail: string;
    successTitle: string;
    successBody: string;
  };
  footer: {
    tagline: string;
    copyright: string;
  };
}

export const TEAM_SIZES = ['1–10', '11–50', '51–200', '200+'] as const;

export const LANDING_CONTENT: Record<LandingLocale, LandingContent> = {
  en: {
    nav: {
      capabilities: 'Capabilities',
      product: 'Product',
      how: 'How it Works',
      security: 'Security',
      faq: 'FAQ',
      signIn: 'Sign in',
      requestDemo: 'Request a Demo',
      langAria: 'Language selector',
    },
    hero: {
      eyebrow: 'Indonesian Legal Compliance AI',
      title: 'Govern legal policy with',
      titleAccent: 'full confidence',
      lede: 'Cross-check contracts, internal SOPs, and regulatory obligations in minutes—every finding cited directly to exact Indonesian Pasal and internal policy clauses.',
      ctaPrimary: 'Request a Demo',
      ctaSecondary: 'Sign in to App',
      trustline: 'Built for Indonesian enterprise legal, risk & corporate secretary teams',
      calloutRefs: 'Toggle internal & regulatory refs',
      calloutPasal: 'Cited to exact Pasal',
      stats: [
        { value: '53,000+', label: 'Indexed Indonesian legal clauses' },
        { value: '22+', label: 'Official JDIH & regulatory portals' },
        { value: '1,000+', label: 'Active laws, POJK & ministerial rules' },
        { value: '80%', label: 'Faster initial contract triage' },
      ],
    },
    regulatory: {
      label: 'Grounded in official Indonesian regulatory corpora',
      tags: [
        'UU PDP No. 27/2022',
        'POJK & SEOJK',
        'UU ITE',
        'KUHPerdata',
        'UU Cipta Kerja',
        '22+ JDIH Portals',
      ],
    },
    capabilities: {
      eyebrow: 'Capabilities',
      title: 'Built for high-stakes legal review',
      body: 'Every workspace combines your private reference documents with live Indonesian regulations—zero black-box summaries.',
      cards: [
        {
          id: 'compliance',
          badge: 'Pasal-level grounding',
          title: 'Compliance & Policy Cross-Check',
          body: 'Verify vendor agreements and draft policies against your internal playbook and statutory rules simultaneously.',
          items: [
            'Exact Pasal & Ayat citations per finding',
            'Toggle internal SOPs & scraped JDIH sources',
            'Bilingual ID / EN clause alignment',
          ],
          previewTag: 'UU PDP Art. 20',
          previewMeta: 'Compliant · Verified',
        },
        {
          id: 'risk',
          badge: 'Gap & risk detection',
          title: 'Automated Risk & Missing Clauses',
          body: 'Surface missing mandatory clauses, uncapped liability, and conflicting termination terms before signing.',
          items: [
            'Severity tiers: Compliant, At Risk, Fatal',
            'Missing mandatory clause detection',
            'Pre-ingestion URL preview & validation',
          ],
          previewTag: '6 Risks Flagged',
          previewMeta: 'Missing SLA Cap',
        },
        {
          id: 'audit',
          badge: 'Defensible trail',
          title: 'Audit Trail & Executive Reporting',
          body: 'Export clean compliance matrices, redline recommendations, and immutable review logs for leadership.',
          items: [
            'One-click DOCX & PDF review export',
            'Interactive risk drawer & clause-level review',
            'Role-scoped access & audit logging',
          ],
          previewTag: 'Audit Ready',
          previewMeta: 'DOCX · PDF Export',
        },
      ],
    },
    teaser: {
      eyebrow: 'Product',
      title: 'Inside the Legal Analyzer workspace',
      body: 'Switch between core views to see how teams organize references, inspect flagged clauses, and monitor compliance.',
      tabs: [
        {
          id: 'workspace',
          label: 'Workspace & Reference Base',
          caption: 'Organize internal policies, uploaded contracts, and scraped regulatory URLs—toggle any source active in AI cross-check.',
          bullets: [
            'Mix private PDFs/DOCX with live JDIH URLs',
            'One-click active/inactive source toggles',
            'Side-by-side document & findings drawer',
          ],
          imageSrc: '/images/landing/workspace-references.webp',
          imageAlt: 'Legal Analyzer Workspace and Reference Base view',
        },
        {
          id: 'clauses',
          label: 'Clause Review & Citations',
          caption: 'Inspect every flagged Perlu Revisi or Fatal clause mapped directly to exact statutory Pasal and internal policy rules.',
          bullets: [
            'Clear Compliant, At Risk & Fatal badges',
            'Inline verbatim law drawer per citation',
            'Interactive risk drawer & clause-level review',
          ],
          imageSrc: '/images/landing/clause-review.webp',
          imageAlt: 'Legal Analyzer Clause Review and Citations view',
        },
        {
          id: 'pulse',
          label: 'Legal Pulse Dashboard',
          caption: 'Track active workspaces, total monitored documents, flagged risks, and reviewed clauses from one calm command surface.',
          bullets: [
            'Live workspace & risk rollups at a glance',
            'Expiring contract & unread edit indicators',
            'Instant search across all monitored agreements',
          ],
          imageSrc: '/images/landing/legal-pulse.webp',
          imageAlt: 'Legal Analyzer Legal Pulse Dashboard view',
        },
      ],
    },
    how: {
      eyebrow: 'How it Works',
      title: 'From raw draft to cited review in four steps',
      body: 'No prompt engineering required—upload your agreement and let structured legal pipelines do the heavy lifting.',
      steps: [
        { num: '01', title: 'Upload', body: 'Drop PDF or DOCX contracts (with automatic OCR for scanned Indonesian scans) and select your reference base.' },
        { num: '02', title: 'Scan', body: 'AI extracts clauses, validates active Reference Base toggles, and cross-checks against laws and internal SOPs.' },
        { num: '03', title: 'Review findings', body: 'Inspect cited Pasal, missing clauses, and risk tiers in the interactive drawer or collaborative editor.' },
        { num: '04', title: 'Export report', body: 'Download audit-ready compliance reports or revised DOCX drafts with full review traceability.' },
      ],
    },
    impact: {
      eyebrow: 'Impact',
      title: 'Built to replace manual Ctrl+F reviews',
      body: 'Compare traditional contract triage with Legal Analyzer across everyday legal operations.',
      manualHeader: 'Manual Review',
      appHeader: 'With Legal Analyzer',
      rows: [
        { aspect: 'Initial contract triage', manual: '3–5 hours of manual reading & Ctrl+F', withApp: 'Under 3 minutes per agreement' },
        { aspect: 'Regulatory verification', manual: 'Scattered PDFs across JDIH & folders', withApp: '53,000+ indexed Pasal cited inline' },
        { aspect: 'Internal SOP alignment', manual: 'Relies on individual reviewer memory', withApp: 'Automated cross-check vs. active SOPs' },
        { aspect: 'Audit & handoff trail', manual: 'Ad-hoc email threads & static notes', withApp: 'Versioned history & 1-click export' },
      ],
      cards: [
        { id: 'vendor', metric: '80% faster', title: 'Vendor agreement review', body: 'Triage procurement PKS, NDA, and SLA drafts before routing to senior counsel.' },
        { id: 'policy', metric: '100% cited', title: 'Policy harmonization', body: 'Keep internal guidelines synchronized with newly issued OJK, Kominfo, and ministerial rules.' },
        { id: 'audit', metric: '100% traceable', title: 'Audit readiness', body: 'Maintain defensible, timestamped evidence of every compliance check and access grant.' },
      ],
      fineprint: 'Metrics reflect internal pilot benchmarks across Indonesian enterprise legal workflows.',
    },
    security: {
      eyebrow: 'Security',
      title: 'Enterprise-grade isolation by design',
      body: 'Your agreements never leave your controlled environment or train public foundation models.',
      controls: [
        'Need-to-know RBAC & document-level access grants (Umum, Rahasia, Terbatas)',
        'Short-lived signed sessions with role-scoped access (SSO/OIDC ready for enterprise)',
        'Immutable audit logging across every view, export, and access mutation',
        'Strict SSRF & upload guardrails with private workspace isolation',
        '100% customer data ownership—zero model training on your documents',
      ],
      perimeterTitle: 'Deploys inside your VPC or on-premises perimeter',
      perimeterBody: 'Run the entire application, vector index, object storage, and audit database inside your own network boundary with no external data egress.',
      diagramVpcLabel: 'Your VPC / On-Premises Perimeter',
      diagramBoundaryLabel: 'Hard Network Boundary',
      diagramExternalLabel: 'External Public Networks (Blocked)',
    },
    faq: {
      eyebrow: 'FAQ',
      title: 'Common questions from legal & IT teams',
      body: 'Everything you need to know about privacy, Indonesian OCR, deployment, and onboarding.',
      items: [
        {
          id: 'privacy',
          question: 'Are our contracts used to train any external AI models?',
          answer: 'No. Your uploaded contracts, internal SOPs, and queries are strictly isolated to your organization and are never used to train public or third-party foundation models.',
        },
        {
          id: 'ocr',
          question: 'Does it handle scanned Indonesian PDFs and stamps?',
          answer: 'Yes. Built-in OCR pipelines extract text from scanned Indonesian agreements, multi-column layouts, and legacy PDFs before running clause segmentation.',
        },
        {
          id: 'sop',
          question: 'Can we cross-check against our own internal SOPs and playbooks?',
          answer: 'Yes. Upload internal policies or import approved URLs into a workspace Reference Base and toggle them active alongside national regulations.',
        },
        {
          id: 'deploy',
          question: 'Can Legal Analyzer be deployed in our private VPC or on-premises?',
          answer: 'Yes. The entire stack (API, PostgreSQL + pgvector, MinIO object storage, and frontend) is containerized for private VPC or air-gapped on-premises deployment.',
        },
        {
          id: 'timeline',
          question: 'How long does implementation take?',
          answer: 'Typical pilot deployments go live within 1–2 weeks, including SSO integration, initial internal policy ingestion, and team onboarding.',
        },
      ],
    },
    demo: {
      eyebrow: 'Request a Demo',
      title: 'See Legal Analyzer on your own clauses',
      body: 'Book a 30-minute walkthrough tailored to your legal team, regulatory scope, and deployment requirements.',
      highlights: [
        'Live clause & Pasal walkthrough',
        'Indonesian regulatory coverage Q&A',
        'Security & VPC architecture pack',
      ],
      fullNameLabel: 'Full Name',
      fullNamePlaceholder: 'e.g., Andini Pratiwi',
      workEmailLabel: 'Work Email',
      workEmailPlaceholder: 'e.g., andini@company.co.id',
      companyLabel: 'Company / Institution',
      companyPlaceholder: 'e.g., PT Nusantara Infrastruktur',
      teamSizeLabel: 'Legal Team Size',
      peopleUnit: 'people',
      submitLabel: 'Request a Demo',
      submittingLabel: 'Sending request...',
      errRequired: 'Please complete your name, work email, and company.',
      errInvalidEmail: 'Please enter a valid work email address.',
      errSubmitFailed: 'Could not submit right now. Please email us directly at',
      fallbackEmail: 'support@lintasarta.co.id',
      successTitle: 'Demo request received',
      successBody: "We've received your request for {company} — we'll email {email} within 1 business day.",
    },
    footer: {
      tagline: 'Enterprise Legal Compliance & Contract Intelligence',
      copyright: '© 2026 Legal Analyzer · Lintasarta',
    },
  },
  id: {
    nav: {
      capabilities: 'Kapabilitas',
      product: 'Produk',
      how: 'Cara Kerja',
      security: 'Keamanan',
      faq: 'FAQ',
      signIn: 'Masuk',
      requestDemo: 'Minta Demo',
      langAria: 'Pilihan bahasa',
    },
    hero: {
      eyebrow: 'AI Kepatuhan Hukum Indonesia',
      title: 'Kelola kebijakan hukum dengan',
      titleAccent: 'penuh keyakinan',
      lede: 'Periksa kontrak, SOP internal, dan kewajiban regulasi dalam hitungan menit—setiap temuan dikutip langsung ke Pasal perundang-undangan dan klausul internal yang tepat.',
      ctaPrimary: 'Minta Demo',
      ctaSecondary: 'Masuk ke Aplikasi',
      trustline: 'Dirancang untuk tim legal, risiko, dan sekretaris perusahaan di Indonesia',
      calloutRefs: 'Aktifkan referensi internal & regulasi',
      calloutPasal: 'Dikutip hingga Pasal spesifik',
      stats: [
        { value: '53.000+', label: 'Klausul regulasi Indonesia terindeks' },
        { value: '22+', label: 'Portal JDIH & regulator resmi' },
        { value: '1.000+', label: 'UU, POJK & peraturan menteri aktif' },
        { value: '80%', label: 'Lebih cepat saat triase kontrak awal' },
      ],
    },
    regulatory: {
      label: 'Berbasis korpus regulasi resmi Indonesia',
      tags: [
        'UU PDP No. 27/2022',
        'POJK & SEOJK',
        'UU ITE',
        'KUHPerdata',
        'UU Cipta Kerja',
        '22+ Portal JDIH',
      ],
    },
    capabilities: {
      eyebrow: 'Kapabilitas',
      title: 'Dirancang untuk peninjauan hukum bernilai tinggi',
      body: 'Setiap workspace memadukan dokumen referensi privat Anda dengan regulasi Indonesia terkini—tanpa ringkasan kotak hitam.',
      cards: [
        {
          id: 'compliance',
          badge: 'Rujukan tingkat Pasal',
          title: 'Uji Silang Kepatuhan & Kebijakan',
          body: 'Verifikasi perjanjian vendor dan draf kebijakan terhadap playbook internal serta aturan perundang-undangan secara bersamaan.',
          items: [
            'Kutipan Pasal & Ayat tepat di setiap temuan',
            'Sakelar aktif/nonaktif SOP internal & JDIH',
            'Penyelarasan klausul dwibahasa ID / EN',
          ],
          previewTag: 'UU PDP Pasal 20',
          previewMeta: 'Sesuai · Terverifikasi',
        },
        {
          id: 'risk',
          badge: 'Deteksi risiko & celah',
          title: 'Deteksi Risiko & Klausul Hilang',
          body: 'Temukan klausul wajib yang terlewat, batas tanggung jawab tak terbatas, dan ketentuan pengakhiran yang bertentangan sebelum penandatanganan.',
          items: [
            'Tingkat keparahan: Sesuai, Berisiko, Fatal',
            'Deteksi otomatis klausul wajib yang hilang',
            'Pratinjau & validasi URL sebelum ingesti',
          ],
          previewTag: '6 Risiko Ditemukan',
          previewMeta: 'Batas SLA Hilang',
        },
        {
          id: 'audit',
          badge: 'Jejak yang dapat diaudit',
          title: 'Jejak Audit & Pelaporan Eksekutif',
          body: 'Ekspor matriks kepatuhan, rekomendasi redline, dan log peninjauan yang rapi untuk manajemen.',
          items: [
            'Ekspor laporan DOCX & PDF sekali klik',
            'Panel risiko interaktif & tinjauan per klausul',
            'Hak akses berbasis peran & log audit',
          ],
          previewTag: 'Siap Audit',
          previewMeta: 'Ekspor DOCX · PDF',
        },
      ],
    },
    teaser: {
      eyebrow: 'Produk',
      title: 'Di dalam workspace Legal Analyzer',
      body: 'Jelajahi tampilan utama untuk melihat bagaimana tim mengelola referensi, memeriksa klausul berisiko, dan memantau kepatuhan.',
      tabs: [
        {
          id: 'workspace',
          label: 'Workspace & Basis Referensi',
          caption: 'Kelola kebijakan internal, kontrak terunggah, dan URL regulasi—aktifkan sumber mana saja dalam uji silang AI.',
          bullets: [
            'Padukan PDF/DOCX privat dengan URL JDIH',
            'Aktifkan atau nonaktifkan referensi sekali klik',
            'Panel dokumen & hasil analisis berdampingan',
          ],
          imageSrc: '/images/landing/workspace-references.webp',
          imageAlt: 'Tampilan Workspace dan Basis Referensi Legal Analyzer',
        },
        {
          id: 'clauses',
          label: 'Tinjauan Klausul & Kutipan',
          caption: 'Periksa setiap klausul berstatus Perlu Revisi atau Fatal yang dipetakan langsung ke Pasal regulasi dan aturan internal.',
          bullets: [
            'Lencana jelas Sesuai, Berisiko & Fatal',
            'Panel teks asli peraturan per kutipan',
            'Panel risiko interaktif & tinjauan per klausul',
          ],
          imageSrc: '/images/landing/clause-review.webp',
          imageAlt: 'Tampilan Tinjauan Klausul dan Kutipan Legal Analyzer',
        },
        {
          id: 'pulse',
          label: 'Dasbor Legal Pulse',
          caption: 'Pantau workspace aktif, total dokumen, risiko tertandai, dan klausul tertinjau dari satu ringkasan yang tenang.',
          bullets: [
            'Ringkasan workspace & risiko secara langsung',
            'Indikator kontrak mendekati kedaluwarsa',
            'Pencarian instan di seluruh kontrak terpantau',
          ],
          imageSrc: '/images/landing/legal-pulse.webp',
          imageAlt: 'Tampilan Dasbor Legal Pulse Legal Analyzer',
        },
      ],
    },
    how: {
      eyebrow: 'Cara Kerja',
      title: 'Dari draf mentah ke tinjauan terkutip dalam empat langkah',
      body: 'Tanpa perlu menyusun prompt rumit—unggah perjanjian Anda dan biarkan pipeline hukum terstruktur bekerja.',
      steps: [
        { num: '01', title: 'Unggah', body: 'Masukkan kontrak PDF atau DOCX (dengan OCR otomatis untuk pindaian) dan pilih basis referensi.' },
        { num: '02', title: 'Pindai', body: 'AI mengekstrak klausul, memvalidasi sakelar Basis Referensi aktif, dan menguji silang terhadap regulasi & SOP.' },
        { num: '03', title: 'Tinjau temuan', body: 'Periksa kutipan Pasal, klausul hilang, dan tingkat risiko di panel interaktif atau editor kolaboratif.' },
        { num: '04', title: 'Ekspor laporan', body: 'Unduh laporan kepatuhan siap audit atau draf DOCX revisi dengan jejak peninjauan lengkap.' },
      ],
    },
    impact: {
      eyebrow: 'Dampak',
      title: 'Menggantikan peninjauan manual Ctrl+F',
      body: 'Bandingkan triase kontrak tradisional dengan Legal Analyzer dalam operasional tim hukum sehari-hari.',
      manualHeader: 'Tinjauan Manual',
      appHeader: 'Dengan Legal Analyzer',
      rows: [
        { aspect: 'Triase kontrak awal', manual: '3–5 jam membaca manual & Ctrl+F', withApp: 'Kurang dari 3 menit per perjanjian' },
        { aspect: 'Verifikasi regulasi', manual: 'PDF tersebar di JDIH & folder lokal', withApp: '53.000+ Pasal terindeks dikutip langsung' },
        { aspect: 'Keselarasan SOP internal', manual: 'Bergantung pada ingatan peninjau', withApp: 'Uji silang otomatis vs. SOP aktif' },
        { aspect: 'Jejak audit & serah terima', manual: 'Utas email & catatan terpisah', withApp: 'Riwayat berversi & ekspor sekali klik' },
      ],
      cards: [
        { id: 'vendor', metric: '80% lebih cepat', title: 'Peninjauan perjanjian vendor', body: 'Triase draf PKS, NDA, dan SLA pengadaan sebelum diteruskan ke penasihat senior.' },
        { id: 'policy', metric: '100% terkutip', title: 'Harmonisasi kebijakan', body: 'Pastikan pedoman internal selaras dengan peraturan OJK, Kominfo, dan kementerian terbaru.' },
        { id: 'audit', metric: '100% terlacak', title: 'Kesiapan audit', body: 'Simpan bukti berstempel waktu untuk setiap pemeriksaan kepatuhan dan pemberian akses.' },
      ],
      fineprint: 'Metrik mencerminkan tolok ukur pilot internal pada alur kerja hukum perusahaan di Indonesia.',
    },
    security: {
      eyebrow: 'Keamanan',
      title: 'Isolasi tingkat perusahaan sejak rancangan awal',
      body: 'Perjanjian Anda tidak pernah keluar dari lingkungan terkendali maupun melatih model AI publik.',
      controls: [
        'RBAC berbasis kebutuhan & pemberian akses per dokumen (Umum, Rahasia, Terbatas)',
        'Sesi bertanda tangan berumur pendek dengan akses berbasis peran (siap SSO/OIDC enterprise)',
        'Log audit permanen untuk setiap penayangan, ekspor, dan perubahan akses',
        'Pengaman SSRF & unggahan ketat dengan isolasi workspace privat',
        '100% kepemilikan data pelanggan—nol pelatihan model pada dokumen Anda',
      ],
      perimeterTitle: 'Berjalan di dalam VPC atau perimeter on-premises Anda',
      perimeterBody: 'Jalankan seluruh aplikasi, indeks vektor, penyimpanan objek, dan basis data audit di dalam batas jaringan Anda tanpa egress data eksternal.',
      diagramVpcLabel: 'VPC / Perimeter On-Premises Anda',
      diagramBoundaryLabel: 'Batas Jaringan Ketat',
      diagramExternalLabel: 'Jaringan Publik Eksternal (Diblokir)',
    },
    faq: {
      eyebrow: 'FAQ',
      title: 'Pertanyaan umum dari tim hukum & TI',
      body: 'Semua yang perlu Anda ketahui tentang privasi, OCR dokumen Indonesia, deployment, dan implementasi.',
      items: [
        {
          id: 'privacy',
          question: 'Apakah kontrak kami digunakan untuk melatih model AI eksternal?',
          answer: 'Tidak. Kontrak, SOP internal, dan kueri Anda sepenuhnya terisolasi untuk organisasi Anda dan tidak pernah digunakan untuk melatih model publik atau pihak ketiga.',
        },
        {
          id: 'ocr',
          question: 'Apakah mendukung PDF pindaian bahasa Indonesia dan stempel?',
          answer: 'Ya. Pipeline OCR bawaan mengekstrak teks dari perjanjian pindaian bahasa Indonesia, tata letak multi-kolom, dan PDF lama sebelum segmentasi klausul.',
        },
        {
          id: 'sop',
          question: 'Bisakah kami menguji silang dengan SOP dan playbook internal kami?',
          answer: 'Ya. Unggah kebijakan internal atau impor URL resmi ke Basis Referensi workspace dan aktifkan berdampingan dengan regulasi nasional.',
        },
        {
          id: 'deploy',
          question: 'Bisakah Legal Analyzer dipasang di VPC privat atau on-premises?',
          answer: 'Ya. Seluruh komponen (API, PostgreSQL + pgvector, penyimpanan objek MinIO, dan frontend) dikemas dalam kontainer untuk deployment VPC privat atau on-premises.',
        },
        {
          id: 'timeline',
          question: 'Berapa lama waktu implementasinya?',
          answer: 'Deployment pilot umumnya siap digunakan dalam 1–2 minggu, termasuk integrasi SSO, ingesti kebijakan internal awal, dan pelatihan tim.',
        },
      ],
    },
    demo: {
      eyebrow: 'Minta Demo',
      title: 'Lihat Legal Analyzer pada klausul Anda sendiri',
      body: 'Jadwalkan sesi 30 menit yang disesuaikan dengan kebutuhan tim hukum, cakupan regulasi, dan arsitektur deployment Anda.',
      highlights: [
        'Demo langsung klausul & kutipan Pasal',
        'Tanya jawab cakupan regulasi Indonesia',
        'Paket dokumentasi keamanan & arsitektur VPC',
      ],
      fullNameLabel: 'Nama Lengkap',
      fullNamePlaceholder: 'mis. Andini Pratiwi',
      workEmailLabel: 'Email Kantor',
      workEmailPlaceholder: 'mis. andini@perusahaan.co.id',
      companyLabel: 'Perusahaan / Institusi',
      companyPlaceholder: 'mis. PT Nusantara Infrastruktur',
      teamSizeLabel: 'Ukuran Tim Hukum',
      peopleUnit: 'orang',
      submitLabel: 'Minta Demo',
      submittingLabel: 'Mengirim permintaan...',
      errRequired: 'Mohon lengkapi nama lengkap, email kantor, dan perusahaan.',
      errInvalidEmail: 'Mohon masukkan alamat email kantor yang valid.',
      errSubmitFailed: 'Gagal mengirim saat ini. Silakan kirim email langsung ke',
      fallbackEmail: 'support@lintasarta.co.id',
      successTitle: 'Permintaan demo diterima',
      successBody: 'Kami telah menerima permintaan untuk {company} — kami akan menghubungi {email} dalam 1 hari kerja.',
    },
    footer: {
      tagline: 'Inteligensi Kepatuhan Hukum & Kontrak Perusahaan',
      copyright: '© 2026 Legal Analyzer · Lintasarta',
    },
  },
};
