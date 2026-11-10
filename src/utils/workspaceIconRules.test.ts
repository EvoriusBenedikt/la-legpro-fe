/// <reference types="node" />
/**
 * Unit tests for workspaceIconRules
 * Run via: node --experimental-strip-types src/utils/workspaceIconRules.test.ts
 */
import assert from 'node:assert/strict';
import {
  predictWorkspaceIcon,
  detectCanonicalIcon,
  CURATED_WORKSPACE_ICONS,
  type CuratedWorkspaceIcon,
} from './workspaceIconRules.ts';

function runTests() {
  console.log('--- Running workspaceIconRules Tests ---');

  // 1. PKS / Partnership -> handshake
  assert.equal(predictWorkspaceIcon('PKS Lintasarta 2026'), 'handshake');
  assert.equal(predictWorkspaceIcon('Perjanjian Kerjasama Tripartit'), 'handshake');
  assert.equal(predictWorkspaceIcon('Perjanjian Kerja Sama Tripartit'), 'handshake');
  assert.equal(predictWorkspaceIcon('Strategic Partnership 2026'), 'handshake');

  // 2. BAST / Handover -> clipboard-check
  assert.equal(predictWorkspaceIcon('BAST Proyek Fiber'), 'clipboard-check');
  assert.equal(predictWorkspaceIcon('Berita Acara Serah Terima'), 'clipboard-check');
  assert.equal(predictWorkspaceIcon('Hardware Handover Docs'), 'clipboard-check');

  // 3. Addendum / Amendment -> file-plus
  assert.equal(predictWorkspaceIcon('Addendum No 1'), 'file-plus');
  assert.equal(predictWorkspaceIcon('Amandemen Perjanjian No 2'), 'file-plus');
  assert.equal(predictWorkspaceIcon('Contract Amendment 2026'), 'file-plus');

  // 4. Data Sharing / DSA -> share-2
  assert.equal(predictWorkspaceIcon('Data Sharing Agreement v2'), 'share-2');
  assert.equal(predictWorkspaceIcon('DSA Telco Feed'), 'share-2');
  assert.equal(predictWorkspaceIcon('Berbagi Data Pelanggan'), 'share-2');

  // 5. DPA / Data Processing -> shield-check
  assert.equal(predictWorkspaceIcon('Data Processing Agreement (DPA)'), 'shield-check');
  assert.equal(predictWorkspaceIcon('DPA Cloud Vendor'), 'shield-check');
  assert.equal(predictWorkspaceIcon('Perlindungan Data Pribadi'), 'shield-check');

  // 6. NDA / Confidentiality -> lock
  assert.equal(predictWorkspaceIcon('Perjanjian Kerahasiaan (NDA)'), 'lock');
  assert.equal(predictWorkspaceIcon('Non-Disclosure Agreement'), 'lock');
  assert.equal(predictWorkspaceIcon('Surat Kerahasiaan Mitra'), 'lock');
  assert.equal(predictWorkspaceIcon('Confidentiality Document'), 'lock');
  assert.equal(predictWorkspaceIcon('Non Disclosure Agreement'), 'lock');
  assert.equal(predictWorkspaceIcon('Nondisclosure Agreement'), 'lock');

  // 7. SLA / Service Level -> gauge
  assert.equal(predictWorkspaceIcon('SLA Datacenter Tier 3'), 'gauge');
  assert.equal(predictWorkspaceIcon('Service Level Agreement'), 'gauge');
  assert.equal(predictWorkspaceIcon('Perjanjian Tingkat Layanan'), 'gauge');

  // 8. SOW / Statement of Work -> list-checks
  assert.equal(predictWorkspaceIcon('SOW Managed Services'), 'list-checks');
  assert.equal(predictWorkspaceIcon('Statement of Work Phase 1'), 'list-checks');
  assert.equal(predictWorkspaceIcon('Ruang Lingkup Pekerjaan'), 'list-checks');

  // 9. MoU / Memorandum -> file-signature
  assert.equal(predictWorkspaceIcon('MoU Kerjasama Universitas'), 'file-signature');
  assert.equal(predictWorkspaceIcon('MOU Lintasarta'), 'file-signature');
  assert.equal(predictWorkspaceIcon('Nota Kesepahaman B2B'), 'file-signature');
  assert.equal(predictWorkspaceIcon('Memorandum of Understanding'), 'file-signature');
  assert.equal(predictWorkspaceIcon('Memorandum Kerjasama'), 'file-signature');

  // 10. PO / Purchase Order -> shopping-cart
  assert.equal(predictWorkspaceIcon('PO Server GPU'), 'shopping-cart');
  assert.equal(predictWorkspaceIcon('Purchase Order Perangkat'), 'shopping-cart');
  assert.equal(predictWorkspaceIcon('Pesanan Pembelian Router'), 'shopping-cart');
  assert.equal(predictWorkspaceIcon('Purchase Agreement Dell'), 'shopping-cart');

  // 11. SPK / Work Order -> file-text
  assert.equal(predictWorkspaceIcon('SPK Instalasi Tower'), 'file-text');
  assert.equal(predictWorkspaceIcon('Surat Perintah Kerja Mandiri'), 'file-text');
  assert.equal(predictWorkspaceIcon('Work Order Cabang Bandung'), 'file-text');

  // 12. Reseller / Mitra / Distributor -> store
  assert.equal(predictWorkspaceIcon('Reseller Agreement PT ABC'), 'store');
  assert.equal(predictWorkspaceIcon('Perjanjian Keagenan Distribusi'), 'store');
  assert.equal(predictWorkspaceIcon('Distributor Tunggal Jawa Barat'), 'store');
  assert.equal(predictWorkspaceIcon('Mitra Usaha Bersama'), 'store');

  // Boundary Protection (no false matches on Indonesian words)
  assert.equal(predictWorkspaceIcon('Laporan Keuangan'), 'folder');
  assert.equal(predictWorkspaceIcon('Agenda Rapat'), 'folder');
  assert.equal(predictWorkspaceIcon('Standar Dokumen'), 'folder');
  assert.equal(predictWorkspaceIcon('Kelompok Diskusi'), 'folder');
  assert.equal(predictWorkspaceIcon('Legislatif Nasional'), 'folder');
  assert.equal(predictWorkspaceIcon('Pasal Pidana Khusus'), 'folder');
  assert.equal(predictWorkspaceIcon('Disposisi Surat'), 'folder');
  assert.equal(predictWorkspaceIcon('Random Project Without Category'), 'folder');

  // Edge cases
  assert.equal(predictWorkspaceIcon(''), 'folder');
  assert.equal(predictWorkspaceIcon('   '), 'folder');
  assert.equal(predictWorkspaceIcon(null as unknown as string), 'folder');
  assert.equal(predictWorkspaceIcon(undefined as unknown as string), 'folder');

  // detectCanonicalIcon returns null for unmatched
  assert.equal(detectCanonicalIcon('Random Project Without Category'), null);
  assert.equal(detectCanonicalIcon(''), null);
  assert.equal(detectCanonicalIcon('PKS Lintasarta 2026'), 'handshake');

  // Curated list validation
  assert.ok(CURATED_WORKSPACE_ICONS.length >= 35, 'CURATED_WORKSPACE_ICONS must have at least 35 icons');
  const allowedCategories = new Set(['Contracts', 'Documents', 'Corporate', 'Infrastructure', 'Finance']);
  const seenNames = new Set<string>();

  for (const item of CURATED_WORKSPACE_ICONS as readonly CuratedWorkspaceIcon[]) {
    assert.ok(item.name, 'Icon item must have a name');
    assert.ok(/^[a-z0-9-]+$/.test(item.name), `Icon name "${item.name}" must be kebab-case`);
    assert.ok(item.label, `Icon item "${item.name}" must have a label`);
    assert.ok(allowedCategories.has(item.category), `Icon "${item.name}" category "${item.category}" must be valid`);
    assert.ok(!seenNames.has(item.name), `Duplicate icon name "${item.name}" in curated list`);
    seenNames.add(item.name);
  }

  // Ensure default and all canonical icons are present in CURATED_WORKSPACE_ICONS
  const requiredIcons = [
    'handshake',
    'clipboard-check',
    'file-plus',
    'share-2',
    'shield-check',
    'lock',
    'gauge',
    'list-checks',
    'file-signature',
    'shopping-cart',
    'file-text',
    'store',
    'folder',
  ];
  for (const req of requiredIcons) {
    assert.ok(seenNames.has(req), `Curated list must contain canonical icon "${req}"`);
  }

  console.log('✓ All workspaceIconRules tests passed successfully!');
}

runTests();
