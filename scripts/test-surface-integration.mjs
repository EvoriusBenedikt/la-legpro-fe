#!/usr/bin/env node
/**
 * Verification test suite for Surface Integration: Home Cards, Notebook Detail & Breadcrumbs (Task 6).
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const feRoot = resolve(here, '..');

console.log('--- Running Task 6 Surface Integration Verification Tests ---');

// 1. Verify PenggunaHome.tsx
const homeTsx = resolve(feRoot, 'src/components/PenggunaHome.tsx');
const homeContent = readFileSync(homeTsx, 'utf8');

if (!homeContent.includes("import { WorkspaceIcon } from './WorkspaceIcon';")) {
  throw new Error('PenggunaHome.tsx must import WorkspaceIcon');
}
if (!homeContent.includes('icon?: string;') || !homeContent.includes('interface NotebookRow extends ComplianceHistoryRow')) {
  throw new Error('NotebookRow in PenggunaHome.tsx must include optional icon property');
}
if (!homeContent.includes('handleCreateWorkspace = async (name: string, description: string, icon?: string)')) {
  throw new Error('handleCreateWorkspace in PenggunaHome.tsx must accept icon parameter');
}
if (!homeContent.includes('api.post(\'/api/compliance-history/notebooks\', { name, description, icon })')) {
  throw new Error('handleCreateWorkspace in PenggunaHome.tsx must send icon in payload');
}
if (!homeContent.includes('<WorkspaceIcon name={doc.icon} size={24} className="ph-glyph-icon" />')) {
  throw new Error('Recent cards in PenggunaHome.tsx must render WorkspaceIcon with size 24');
}
if (!homeContent.includes('<WorkspaceIcon name={doc.icon} size={18} className="ph-glyph-icon" />')) {
  throw new Error('Compact cards and/or Table rows in PenggunaHome.tsx must render WorkspaceIcon with size 18');
}
if (!homeContent.includes('currentIcon={renameTarget.icon}')) {
  throw new Error('RenameDialog in PenggunaHome.tsx must pass currentIcon');
}
if (!homeContent.includes('api.put(`/api/compliance-history/notebooks/${renameTarget.id}`, { name: newName, icon: newIcon })')) {
  throw new Error('Rename handler in PenggunaHome.tsx must send icon in payload');
}
console.log('✓ PenggunaHome.tsx surface integration verified');

// 2. Verify PenggunaShell.tsx
const shellTsx = resolve(feRoot, 'src/components/PenggunaShell.tsx');
const shellContent = readFileSync(shellTsx, 'utf8');

if (!shellContent.includes("import { WorkspaceIcon } from './WorkspaceIcon';")) {
  throw new Error('PenggunaShell.tsx must import WorkspaceIcon');
}
if (!shellContent.includes('export interface PenggunaCrumb') || !shellContent.includes('icon?: string;')) {
  throw new Error('PenggunaCrumb in PenggunaShell.tsx must declare optional icon');
}
if (!shellContent.includes('<WorkspaceIcon name={node.icon} size={14} className="ph-crumb-icon" />')) {
  throw new Error('PenggunaShell.tsx must render WorkspaceIcon inside breadcrumb nodes');
}
console.log('✓ PenggunaShell.tsx breadcrumb icon integration verified');

// 3. Verify PenggunaNotebook.tsx
const nbTsx = resolve(feRoot, 'src/components/PenggunaNotebook.tsx');
const nbContent = readFileSync(nbTsx, 'utf8');

if (!nbContent.includes("import { WorkspaceIcon } from './WorkspaceIcon';")) {
  throw new Error('PenggunaNotebook.tsx must import WorkspaceIcon');
}
if (!nbContent.includes("const [notebookIcon, setNotebookIcon] = useState<string>('folder');")) {
  throw new Error('PenggunaNotebook.tsx must track notebookIcon state');
}
if (!nbContent.includes("setNotebookIcon(res.data.notebook_icon || 'folder');")) {
  throw new Error('PenggunaNotebook.tsx must set notebookIcon from documents response');
}
if (!nbContent.includes('icon: notebookIcon')) {
  throw new Error('PenggunaNotebook.tsx must provide icon in workspace crumb');
}
if (!nbContent.includes('handleRenameWorkspace = async (newName: string, newIcon?: string)')) {
  throw new Error('handleRenameWorkspace in PenggunaNotebook.tsx must accept newIcon parameter');
}
if (!nbContent.includes('api.put(`/api/compliance-history/notebooks/${reportId}`, { name: newName, icon: newIcon })')) {
  throw new Error('handleRenameWorkspace in PenggunaNotebook.tsx must pass icon in payload');
}
if (!nbContent.includes('currentIcon={notebookIcon}')) {
  throw new Error('PenggunaNotebook.tsx must pass currentIcon to RenameDialog');
}
if (!nbContent.includes('className="nb-panel-icon-badge"') || !nbContent.includes('<WorkspaceIcon name={notebookIcon} size={38} />')) {
  throw new Error('PenggunaNotebook.tsx must render WorkspaceIcon inside nb-panel-icon-badge in empty state');
}
if (!nbContent.includes('<WorkspaceIcon name={notebookIcon} size={18} className="nb-docs-heading-icon" />')) {
  throw new Error('PenggunaNotebook.tsx must render WorkspaceIcon in middle column header');
}
console.log('✓ PenggunaNotebook.tsx detail and empty state integration verified');

// 4. Verify CSS adjustments
const homeCss = readFileSync(resolve(feRoot, 'src/components/PenggunaHome.css'), 'utf8');
const shellCss = readFileSync(resolve(feRoot, 'src/components/PenggunaShell.css'), 'utf8');
const nbCss = readFileSync(resolve(feRoot, 'src/components/PenggunaNotebook.css'), 'utf8');

if (!homeCss.includes('.ph-glyph-icon')) {
  throw new Error('PenggunaHome.css must define .ph-glyph-icon');
}
if (!shellCss.includes('.ph-crumb-icon')) {
  throw new Error('PenggunaShell.css must define .ph-crumb-icon');
}
if (!nbCss.includes('.nb-panel-icon-badge') || !nbCss.includes('.nb-docs-heading-icon')) {
  throw new Error('PenggunaNotebook.css must define .nb-panel-icon-badge and .nb-docs-heading-icon');
}
console.log('✓ CSS adjustments verified');

console.log('--- All Task 6 surface integration tests PASSED! ---');
