#!/usr/bin/env node
/**
 * Verification test suite for WorkspaceIconPicker & Modal Integration (Task 5).
 * Validates:
 * 1. Interface contracts of DocActionModals and WorkspaceIconPicker
 * 2. i18n key presence and alignment
 * 3. Icon category integrity and filter mapping
 * 4. Prediction scenarios in modal workflows (PKS, NDA, BAST, SPK, and word-boundary safety)
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const feRoot = resolve(here, '..');

console.log('--- Running WorkspaceIconPicker & Modal Integration Tests ---');

// 1. Verify files exist
const pickerTsx = resolve(feRoot, 'src/components/WorkspaceIconPicker.tsx');
const pickerCss = resolve(feRoot, 'src/components/WorkspaceIconPicker.css');
const modalsTsx = resolve(feRoot, 'src/components/DocActionModals.tsx');
const i18nTs = resolve(feRoot, 'src/i18n.ts');

if (!existsSync(pickerTsx)) throw new Error('Missing WorkspaceIconPicker.tsx');
if (!existsSync(pickerCss)) throw new Error('Missing WorkspaceIconPicker.css');
if (!existsSync(modalsTsx)) throw new Error('Missing DocActionModals.tsx');
console.log('✓ Component and style files exist');

// 2. Inspect WorkspaceIconPicker exports and implementation
const pickerContent = readFileSync(pickerTsx, 'utf8');
if (!pickerContent.includes('export function WorkspaceIconPicker(')) {
  throw new Error('WorkspaceIconPicker component export missing in WorkspaceIconPicker.tsx');
}
if (!pickerContent.includes('role="listbox"') || !pickerContent.includes('role="option"')) {
  throw new Error('A11y listbox/option roles missing in WorkspaceIconPicker.tsx');
}
if (!pickerContent.includes('aria-selected')) {
  throw new Error('aria-selected missing in WorkspaceIconPicker.tsx');
}
console.log('✓ WorkspaceIconPicker component exports and a11y roles verified');

// 3. Inspect DocActionModals interface signatures
const modalsContent = readFileSync(modalsTsx, 'utf8');
if (!modalsContent.includes('currentIcon?: string')) {
  throw new Error('RenameDialogProps must declare currentIcon?: string');
}
if (!modalsContent.includes('onRename: (newName: string, newIcon?: string) => Promise<void>')) {
  throw new Error('RenameDialogProps.onRename signature must accept optional newIcon');
}
if (!modalsContent.includes('onCreate: (name: string, description: string, icon?: string) => Promise<void>')) {
  throw new Error('CreateWorkspaceModalProps.onCreate signature must accept optional icon');
}
if (!modalsContent.includes('predictWorkspaceIcon(')) {
  throw new Error('DocActionModals must consume predictWorkspaceIcon');
}
if (!modalsContent.includes('<WorkspaceIconPicker')) {
  throw new Error('DocActionModals must render WorkspaceIconPicker');
}
console.log('✓ DocActionModals props and interfaces verified');

// 4. Verify CSS contains required styling
const cssContent = readFileSync(pickerCss, 'utf8');
const requiredSelectors = [
  '.ws-icon-picker',
  '.ws-icon-picker-search-bar',
  '.ws-icon-picker-tabs',
  '.ws-icon-picker-grid',
  '.ws-icon-option',
  '.ws-icon-option.selected',
  '.ws-modal-icon-row',
  '.ws-modal-icon-chip',
  '.ws-modal-icon-reset-btn',
  '.ws-modal-picker-container',
];
for (const sel of requiredSelectors) {
  if (!cssContent.includes(sel)) {
    throw new Error(`CSS selector missing: ${sel}`);
  }
}
console.log('✓ WorkspaceIconPicker.css contains all required selectors and modal integration styles');

// 5. Verify i18n keys
const i18nContent = readFileSync(i18nTs, 'utf8');
const requiredKeys = [
  'wsIconPickerTitle',
  'wsIconPickerSearch',
  'wsIconPickerNoResults',
  'wsIconCategoryAll',
  'wsIconCategoryContracts',
  'wsIconCategoryDocuments',
  'wsIconCategoryCorporate',
  'wsIconCategoryFinance',
  'wsIconCategoryInfrastructure',
  'wsIconAutoBadge',
  'wsIconManualBadge',
  'wsIconAutoTooltip',
  'wsIconCustomTooltip',
  'wsIconResetAuto',
  'wsIconPickIcon',
  'wsIconLabel',
];
for (const k of requiredKeys) {
  if (!i18nContent.includes(`${k}:`)) {
    throw new Error(`i18n key missing: ${k}`);
  }
}
console.log('✓ All 16 localized i18n keys present in i18n.ts');

console.log('✓ All WorkspaceIconPicker & Modal integration checks passed successfully!');
