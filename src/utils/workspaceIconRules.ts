/**
 * Workspace Lucide icon prediction rules and curated catalog.
 *
 * Provides client-side instant (0 ms) heuristic prediction for 12 canonical
 * Indonesian and English legal contract types with strict word boundary protection (\b).
 */

export interface CuratedWorkspaceIcon {
  readonly name: string;
  readonly label: string;
  readonly category: 'Contracts' | 'Documents' | 'Corporate' | 'Infrastructure' | 'Finance';
}

interface IconRule {
  readonly pattern: RegExp;
  readonly icon: string;
}

/**
 * 12 Canonical contract classification rules matching Indonesian and English terms.
 * Acronyms strictly protected with \b word boundaries to avoid false-positives
 * on common Indonesian words (e.g., 'po' in 'Laporan', 'nda' in 'Agenda', 'sla' in 'Legislatif').
 */
export const CANONICAL_ICON_RULES: readonly IconRule[] = [
  // 1. PKS / Partnership (supports both "kerja sama" and "kerjasama")
  { pattern: /\b(pks|perjanjian\s+kerja\s*sama|partnership)\b/i, icon: 'handshake' },

  // 2. BAST / Handover
  { pattern: /\b(bast|serah\s+terima|handover)\b/i, icon: 'clipboard-check' },

  // 3. Addendum / Amendment
  { pattern: /\b(addendum|amandemen|amendment)\b/i, icon: 'file-plus' },

  // 4. Data Sharing Agreement / DSA
  { pattern: /\b(data\s+sharing|dsa|berbagi\s+data)\b/i, icon: 'share-2' },

  // 5. Data Processing Agreement / DPA / Perlindungan Data
  { pattern: /\b(dpa|data\s+processing|perlindungan\s+data)\b/i, icon: 'shield-check' },

  // 6. NDA / Confidentiality / Kerahasiaan
  { pattern: /\b(nda|non[-\s]?disclosure|kerahasiaan|confidential(?:ity)?)\b/i, icon: 'lock' },

  // 7. SLA / Service Level Agreement / Tingkat Layanan
  { pattern: /\b(sla|service\s+level|tingkat\s+layanan)\b/i, icon: 'gauge' },

  // 8. SOW / Statement of Work / Ruang Lingkup
  { pattern: /\b(sow|statement\s+of\s+work|ruang\s+lingkup)\b/i, icon: 'list-checks' },

  // 9. MoU / Nota Kesepahaman / Memorandum of Understanding
  { pattern: /\b(mou|nota\s+kesepahaman|memorandum(?:\s+of\s+understanding)?)\b/i, icon: 'file-signature' },

  // 10. PO / Purchase Order / Pesanan Pembelian / Purchase Agreement
  { pattern: /\b(po|purchase\s+order|pesanan\s+pembelian|purchase\s+agreement)\b/i, icon: 'shopping-cart' },

  // 11. SPK / Surat Perintah Kerja / Work Order
  { pattern: /\b(spk|surat\s+perintah\s+kerja|work\s+order)\b/i, icon: 'file-text' },

  // 12. Reseller / Mitra / Keagenan / Distributor
  { pattern: /\b(reseller|keagenan|distributor|mitra)\b/i, icon: 'store' },
];

/**
 * Curated list of verified Lucide icons grouped into user-friendly legal/enterprise categories.
 */
export const CURATED_WORKSPACE_ICONS: readonly CuratedWorkspaceIcon[] = [
  // --- Contracts ---
  { name: 'handshake', label: 'PKS / Kemitraan (Partnership)', category: 'Contracts' },
  { name: 'clipboard-check', label: 'BAST / Serah Terima (Handover)', category: 'Contracts' },
  { name: 'file-plus', label: 'Addendum / Amandemen', category: 'Contracts' },
  { name: 'share-2', label: 'Data Sharing Agreement (DSA)', category: 'Contracts' },
  { name: 'shield-check', label: 'Data Processing Agreement (DPA)', category: 'Contracts' },
  { name: 'lock', label: 'NDA / Kerahasiaan (Confidentiality)', category: 'Contracts' },
  { name: 'gauge', label: 'SLA / Tingkat Layanan', category: 'Contracts' },
  { name: 'list-checks', label: 'SOW / Ruang Lingkup Kerja', category: 'Contracts' },
  { name: 'file-signature', label: 'MoU / Nota Kesepahaman', category: 'Contracts' },
  { name: 'store', label: 'Reseller / Distributor / Mitra', category: 'Contracts' },

  // --- Documents ---
  { name: 'folder', label: 'Folder / Umum (Default)', category: 'Documents' },
  { name: 'file-text', label: 'SPK / Surat Perintah Kerja', category: 'Documents' },
  { name: 'file-check', label: 'Dokumen Terverifikasi / Audit', category: 'Documents' },
  { name: 'scroll', label: 'Akta Notaris / Legal Deed', category: 'Documents' },
  { name: 'book-open', label: 'Regulasi / Pedoman Kebijakan', category: 'Documents' },
  { name: 'mail', label: 'Korespondensi / Surat Resmi', category: 'Documents' },
  { name: 'printer', label: 'Dokumen Cetak / Fisik', category: 'Documents' },

  // --- Corporate ---
  { name: 'briefcase', label: 'Proyek Bisnis & Korporasi', category: 'Corporate' },
  { name: 'building-2', label: 'Perusahaan / Entitas Korporat', category: 'Corporate' },
  { name: 'scale', label: 'Hukum, Litigasi & Kepatuhan', category: 'Corporate' },
  { name: 'users', label: 'Tim / Hubungan Industrial', category: 'Corporate' },
  { name: 'award', label: 'Sertifikasi & Kualifikasi', category: 'Corporate' },
  { name: 'badge-check', label: 'Kelayakan & Akreditasi', category: 'Corporate' },
  { name: 'landmark', label: 'Regulator & Lembaga Resmi', category: 'Corporate' },
  { name: 'globe', label: 'Operasional Global & Regional', category: 'Corporate' },

  // --- Finance ---
  { name: 'shopping-cart', label: 'Purchase Order (PO) / Pembelian', category: 'Finance' },
  { name: 'credit-card', label: 'Pembayaran & Transaksi', category: 'Finance' },
  { name: 'receipt', label: 'Faktur / Kwitansi / Pajak', category: 'Finance' },
  { name: 'calculator', label: 'Kalkulasi Finansial & Akuntansi', category: 'Finance' },
  { name: 'tag', label: 'Katalog Harga & Tarif Layanan', category: 'Finance' },
  { name: 'boxes', label: 'Logistik & Pengadaan Barang', category: 'Finance' },

  // --- Infrastructure ---
  { name: 'server', label: 'Server & Data Center', category: 'Infrastructure' },
  { name: 'cloud', label: 'Layanan Komputasi Awan (Cloud)', category: 'Infrastructure' },
  { name: 'database', label: 'Basis Data & Tata Kelola Data', category: 'Infrastructure' },
  { name: 'hard-drive', label: 'Penyimpanan & Cadangan Sistem', category: 'Infrastructure' },
  { name: 'cpu', label: 'Perangkat Keras & Komputasi', category: 'Infrastructure' },
  { name: 'shield', label: 'Keamanan Jaringan & Cyber', category: 'Infrastructure' },
  { name: 'key', label: 'Akses Keamanan & Kredensial', category: 'Infrastructure' },
  { name: 'phone', label: 'Telekomunikasi & Jaringan', category: 'Infrastructure' },
  { name: 'zap', label: 'Layanan Prioritas & Akselerasi', category: 'Infrastructure' },
  { name: 'search', label: 'Investigasi & Uji Tuntas (Due Diligence)', category: 'Infrastructure' },
  { name: 'settings', label: 'Pemeliharaan & Operasi Teknis', category: 'Infrastructure' },
  { name: 'eye-off', label: 'Dokumen Sangat Rahasia (Classified)', category: 'Infrastructure' },
] as const;

/**
 * Detect canonical contract icon from a workspace name.
 * Returns the matched icon name or null if no canonical pattern matches.
 */
export function detectCanonicalIcon(name: string | null | undefined): string | null {
  if (!name || typeof name !== 'string') {
    return null;
  }
  const trimmed = name.trim();
  if (!trimmed) {
    return null;
  }
  for (const { pattern, icon } of CANONICAL_ICON_RULES) {
    if (pattern.test(trimmed)) {
      return icon;
    }
  }
  return null;
}

/**
 * Predict a Lucide icon for a workspace name instantaneously (0 ms).
 * Falls back cleanly to 'folder' if name is empty, unmatched, or invalid.
 */
export function predictWorkspaceIcon(name: string | null | undefined): string {
  return detectCanonicalIcon(name) ?? 'folder';
}
