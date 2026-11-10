#!/usr/bin/env node
/**
 * Workspace Icon integrity and heuristic rule verification script.
 * Usage: node scripts/test-workspace-icon.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import assert from 'node:assert/strict';
import * as LucideIcons from 'lucide-react';

const here = dirname(fileURLToPath(import.meta.url));
const rulesPath = resolve(here, '../src/utils/workspaceIconRules.ts');
const componentPath = resolve(here, '../src/components/WorkspaceIcon.tsx');

const rulesContent = readFileSync(rulesPath, 'utf8');
const componentContent = readFileSync(componentPath, 'utf8');

console.log('--- Workspace Icon Verification Suite ---');

// 1. Verify all icons in WorkspaceIcon.tsx match actual exports in lucide-react
const iconMapMatch = componentContent.match(/export const ICON_MAP:\s*Record<string,\s*ComponentType<LucideProps>>\s*=\s*\{([\s\S]*?)\n\};/);
assert.ok(iconMapMatch, 'Could not find ICON_MAP in WorkspaceIcon.tsx');

const iconMapBody = iconMapMatch[1];
const mappedEntries = [...iconMapBody.matchAll(/'([a-z0-9-]+)'\s*:\s*([A-Za-z0-9]+)/g)];
assert.ok(mappedEntries.length >= 40, `Expected at least 40 mapped icons, found ${mappedEntries.length}`);

for (const [, kebabName, componentIdentifier] of mappedEntries) {
  assert.ok(
    LucideIcons[componentIdentifier],
    `Icon "${kebabName}" maps to "${componentIdentifier}" which is NOT exported by lucide-react!`
  );
  assert.equal(
    typeof LucideIcons[componentIdentifier],
    'object' || 'function',
    `lucide-react export "${componentIdentifier}" is not a valid component`
  );
}
console.log(`✓ Verified ${mappedEntries.length} icon mappings against real lucide-react exports`);

// 2. Verify CURATED_WORKSPACE_ICONS catalog in rules
const curatedMatch = rulesContent.match(/export const CURATED_WORKSPACE_ICONS:\s*readonly\s*CuratedWorkspaceIcon\[\]\s*=\s*\[([\s\S]*?)\n\] as const;/);
assert.ok(curatedMatch, 'Could not find CURATED_WORKSPACE_ICONS in workspaceIconRules.ts');

const curatedItems = [...curatedMatch[1].matchAll(/name:\s*'([a-z0-9-]+)',\s*label:\s*'([^']+)',\s*category:\s*'([^']+)'/g)];
assert.ok(curatedItems.length >= 35, `Expected at least 35 curated icons, found ${curatedItems.length}`);

const validCategories = new Set(['Contracts', 'Documents', 'Corporate', 'Infrastructure', 'Finance']);
const curatedNames = new Set();
const mappedNames = new Set(mappedEntries.map(e => e[1]));

for (const [, name, label, category] of curatedItems) {
  assert.ok(/^[a-z0-9-]+$/.test(name), `Curated icon name "${name}" is not kebab-case`);
  assert.ok(label.length > 0, `Curated icon "${name}" missing label`);
  assert.ok(validCategories.has(category), `Curated icon "${name}" has invalid category "${category}"`);
  assert.ok(!curatedNames.has(name), `Duplicate curated icon "${name}"`);
  assert.ok(mappedNames.has(name), `Curated icon "${name}" is missing in WorkspaceIcon ICON_MAP`);
  curatedNames.add(name);
}
console.log(`✓ Verified ${curatedItems.length} curated icons in CURATED_WORKSPACE_ICONS`);

// 3. Verify Canonical Rules exist and match patterns
const canonicalList = [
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
];
for (const icon of canonicalList) {
  assert.ok(rulesContent.includes(`icon: '${icon}'`), `Canonical icon "${icon}" not found in rules`);
  assert.ok(mappedNames.has(icon), `Canonical icon "${icon}" not found in ICON_MAP`);
}
assert.ok(mappedNames.has('folder'), '"folder" fallback must be present in ICON_MAP');
console.log(`✓ Verified all 12 canonical contract icons + folder default`);

console.log('✓ All workspace icon verification checks passed successfully!');
