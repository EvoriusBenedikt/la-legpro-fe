import { buildNav } from '../navConfig';
import type { StringKey } from '../i18n';
import type { TourDef, TourStep } from './types';

const PRIMARY_NAV_BODY_KEYS: Record<string, StringKey> = {
  home: 'tourNavHomeBody',
  opinion: 'tourNavOpinionBody',
  contracts: 'tourNavContractsBody',
  graph: 'tourNavGraphBody',
  admin: 'tourNavAdminBody',
  monitoring: 'tourNavMonitoringBody',
};

function buildShellSteps(role: string): TourStep[] {
  const model = buildNav(role);
  const steps: TourStep[] = [
    {
      titleKey: 'tourShellWelcomeTitle',
      bodyKey: 'tourShellWelcomeBody',
      kind: 'info',
    },
  ];

  for (const item of model.primary) {
    steps.push({
      target: `nav-${item.id}`,
      titleKey: item.labelKey,
      bodyKey: PRIMARY_NAV_BODY_KEYS[item.id] ?? 'tourNavDefaultBody',
      kind: 'info',
      placement: 'right',
      prepare: 'openSidebar',
    });
  }

  if (model.content) {
    steps.push({
      target: 'nav-repository',
      titleKey: 'navRepository',
      bodyKey: 'tourNavRepositoryBody',
      kind: 'info',
      placement: 'right',
      prepare: 'openSidebar',
    });
  }

  steps.push(
    {
      target: 'sidebar-toggle',
      titleKey: 'tourSidebarToggleTitle',
      bodyKey: 'tourSidebarToggleBody',
      kind: 'info',
      placement: 'right',
      prepare: 'openSidebar',
    },
    {
      target: 'nav-notifications',
      titleKey: 'notifications',
      bodyKey: 'tourNotificationsBody',
      kind: 'info',
      placement: 'right',
      prepare: 'openSidebar',
    },
    {
      target: 'nav-settings',
      titleKey: 'settings',
      bodyKey: 'tourSettingsBody',
      kind: 'info',
      placement: 'right',
      prepare: 'openSidebar',
    },
    {
      target: 'nav-help',
      titleKey: 'sbHelp',
      bodyKey: 'tourHelpBody',
      kind: 'info',
      placement: 'right',
      prepare: 'openSidebar',
    },
  );

  const firstNav =
    model.primary[0] ?? model.content?.children[0] ?? model.secondary[0];
  if (firstNav) {
    steps.push({
      target: `nav-${firstNav.id}`,
      titleKey: 'tourShellStartTitle',
      bodyKey: 'tourShellStartBody',
      labelParamKey: firstNav.labelKey,
      kind: 'action',
      placement: 'right',
      prepare: 'openSidebar',
    });
  }

  return steps;
}

export const TOURS: Record<string, TourDef> = {
  shell: {
    id: 'shell',
    version: 1,
    steps: ({ role }) => buildShellSteps(role),
  },
  'pengguna-home': {
    id: 'pengguna-home',
    version: 1,
    steps: [
      {
        titleKey: 'tourPenggunaWelcomeTitle',
        bodyKey: 'tourPenggunaWelcomeBody',
        kind: 'info',
      },
      {
        target: 'ph-search',
        titleKey: 'tourPhSearchTitle',
        bodyKey: 'tourPhSearchBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'ph-new-workspace',
        titleKey: 'tourPhNewWsTitle',
        bodyKey: 'tourPhNewWsBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'ph-new-workspace-mobile',
        titleKey: 'tourPhNewWsTitle',
        bodyKey: 'tourPhNewWsBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'ph-library',
        titleKey: 'tourPhLibraryTitle',
        bodyKey: 'tourPhLibraryBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'nav-notifications',
        titleKey: 'tourPhNotifTitle',
        bodyKey: 'tourPhNotifBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'nav-settings',
        titleKey: 'tourPhSettingsTitle',
        bodyKey: 'tourPhSettingsBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'ph-first-workspace',
        titleKey: 'tourPhFirstWsTitle',
        bodyKey: 'tourPhFirstWsBody',
        kind: 'action',
        placement: 'top',
      },
      {
        target: 'ph-empty-new-workspace',
        titleKey: 'tourPhEmptyWsTitle',
        bodyKey: 'tourPhEmptyWsBody',
        kind: 'info',
        placement: 'top',
      },
    ],
  },
  opinion: {
    id: 'opinion',
    version: 1,
    steps: [
      {
        target: 'op-input',
        titleKey: 'tourOpInputTitle',
        bodyKey: 'tourOpInputBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'op-attach',
        titleKey: 'tourOpAttachTitle',
        bodyKey: 'tourOpAttachBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'op-history',
        titleKey: 'tourOpHistoryTitle',
        bodyKey: 'tourOpHistoryBody',
        kind: 'info',
        placement: 'right',
      },
      {
        target: 'op-new-chat',
        titleKey: 'tourOpNewChatTitle',
        bodyKey: 'tourOpNewChatBody',
        kind: 'action',
        placement: 'right',
      },
    ],
  },
  contracts: {
    id: 'contracts',
    version: 1,
    steps: [
      {
        target: 'cm-upload',
        titleKey: 'tourCmUploadTitle',
        bodyKey: 'tourCmUploadBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'cm-filters',
        titleKey: 'tourCmFiltersTitle',
        bodyKey: 'tourCmFiltersBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'cm-first-expiry',
        titleKey: 'tourCmExpiryTitle',
        bodyKey: 'tourCmExpiryBody',
        kind: 'info',
        placement: 'left',
      },
      {
        target: 'cm-first-view',
        titleKey: 'tourCmOpenTitle',
        bodyKey: 'tourCmOpenBody',
        kind: 'action',
        placement: 'left',
      },
    ],
  },
  'pengguna-notebook': {
    id: 'pengguna-notebook',
    version: 1,
    steps: [
      {
        target: 'nb-references',
        titleKey: 'tourNbRefsTitle',
        bodyKey: 'tourNbRefsBody',
        kind: 'info',
        placement: 'right',
      },
      {
        target: 'nb-docs',
        titleKey: 'tourNbDocsTitle',
        bodyKey: 'tourNbDocsBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'nb-preview',
        titleKey: 'tourNbPreviewTitle',
        bodyKey: 'tourNbPreviewBody',
        kind: 'info',
        placement: 'left',
      },
      {
        target: 'nb-open-workspace',
        titleKey: 'tourNbOpenWsTitle',
        bodyKey: 'tourNbOpenWsBody',
        kind: 'action',
        placement: 'bottom',
      },
    ],
  },
  'pengguna-workspace': {
    id: 'pengguna-workspace',
    version: 1,
    steps: [
      {
        target: 'ws-preview',
        titleKey: 'tourWsPreviewTitle',
        bodyKey: 'tourWsPreviewBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'ws-analysis',
        titleKey: 'tourWsAnalysisTitle',
        bodyKey: 'tourWsAnalysisBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'ws-tool-chat',
        titleKey: 'tourWsChatTitle',
        bodyKey: 'tourWsChatBody',
        kind: 'info',
        placement: 'right',
      },
      {
        target: 'ws-tool-editor',
        titleKey: 'tourWsEditorTitle',
        bodyKey: 'tourWsEditorBody',
        kind: 'info',
        placement: 'right',
      },
    ],
  },
  repository: {
    id: 'repository',
    version: 1,
    steps: [
      {
        target: 'repo-search',
        titleKey: 'tourRepoSearchTitle',
        bodyKey: 'tourRepoSearchBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'repo-tabs',
        titleKey: 'tourRepoTabsTitle',
        bodyKey: 'tourRepoTabsBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'repo-pending-tab',
        titleKey: 'tourRepoPendingTitle',
        bodyKey: 'tourRepoPendingBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'repo-first-doc',
        titleKey: 'tourRepoOpenDocTitle',
        bodyKey: 'tourRepoOpenDocBody',
        kind: 'action',
        placement: 'top',
      },
    ],
  },
  graph: {
    id: 'graph',
    version: 1,
    steps: [
      {
        target: 'kg-canvas',
        titleKey: 'tourKgCanvasTitle',
        bodyKey: 'tourKgCanvasBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'kg-search',
        titleKey: 'tourKgSearchTitle',
        bodyKey: 'tourKgSearchBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'kg-view-toggle',
        titleKey: 'tourKgToggleTitle',
        bodyKey: 'tourKgToggleBody',
        kind: 'info',
        placement: 'bottom',
      },
    ],
  },
  admin: {
    id: 'admin',
    version: 1,
    steps: [
      {
        target: 'admin-access-grants',
        titleKey: 'tourAdmGrantsTitle',
        bodyKey: 'tourAdmGrantsBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'admin-users-table',
        titleKey: 'tourAdmUsersTitle',
        bodyKey: 'tourAdmUsersBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'admin-role-filter',
        titleKey: 'tourAdmRoleTitle',
        bodyKey: 'tourAdmRoleBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'admin-audit-logs',
        titleKey: 'tourAdmAuditTitle',
        bodyKey: 'tourAdmAuditBody',
        kind: 'info',
        placement: 'top',
      },
    ],
  },
  monitoring: {
    id: 'monitoring',
    version: 1,
    steps: [
      {
        target: 'mon-verdict',
        titleKey: 'tourMonVerdictTitle',
        bodyKey: 'tourMonVerdictBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'mon-kpis',
        titleKey: 'tourMonKpisTitle',
        bodyKey: 'tourMonKpisBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'mon-reload',
        titleKey: 'tourMonReloadTitle',
        bodyKey: 'tourMonReloadBody',
        kind: 'info',
        placement: 'bottom',
      },
    ],
  },
  taxonomy: {
    id: 'taxonomy',
    version: 1,
    steps: [
      {
        target: 'tax-add-btn',
        titleKey: 'tourTaxAddTitle',
        bodyKey: 'tourTaxAddBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'tax-table',
        titleKey: 'tourTaxTableTitle',
        bodyKey: 'tourTaxTableBody',
        kind: 'info',
        placement: 'top',
      },
    ],
  },
  scraping: {
    id: 'scraping',
    version: 1,
    steps: [
      {
        target: 'scr-dry-run',
        titleKey: 'tourScrDryRunTitle',
        bodyKey: 'tourScrDryRunBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'scr-categories',
        titleKey: 'tourScrCatsTitle',
        bodyKey: 'tourScrCatsBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'scr-sources',
        titleKey: 'tourScrSourcesTitle',
        bodyKey: 'tourScrSourcesBody',
        kind: 'info',
        placement: 'top',
      },
    ],
  },
  account: {
    id: 'account',
    version: 1,
    steps: [
      {
        target: 'acct-profile-card',
        titleKey: 'tourAcctCardTitle',
        bodyKey: 'tourAcctCardBody',
        kind: 'info',
        placement: 'right',
      },
      {
        target: 'acct-profile-form',
        titleKey: 'tourAcctFormTitle',
        bodyKey: 'tourAcctFormBody',
        kind: 'info',
        placement: 'top',
      },
      {
        target: 'acct-tab-preferences',
        titleKey: 'tourAcctPrefsTitle',
        bodyKey: 'tourAcctPrefsBody',
        kind: 'info',
        placement: 'bottom',
      },
      {
        target: 'acct-tab-security',
        titleKey: 'tourAcctSecurityTitle',
        bodyKey: 'tourAcctSecurityBody',
        kind: 'info',
        placement: 'bottom',
      },
    ],
  },
};

export function hasTour(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(TOURS, id);
}

export function resolveTourSteps(id: string, role: string): TourStep[] {
  const def = TOURS[id];
  if (!def) return [];
  return typeof def.steps === 'function' ? def.steps({ role }) : def.steps;
}

/** Map current pathname + user role to the corresponding page tour id. */
export function pageTourIdFor(pathname: string, role: string): string | null {
  const normRole = role.toLowerCase();
  if (normRole === 'pengguna') {
    if (pathname === '/home') return 'pengguna-home';
    if (pathname === '/contracts') return 'contracts';
    if (pathname === '/opinion') return 'opinion';
    if (pathname === '/account') return 'account';
    if (/^\/contracts\/[^/]+\/workspace\/?$/.test(pathname)) {
      return 'pengguna-workspace';
    }
    if (pathname.startsWith('/contracts/')) return 'pengguna-notebook';
    return 'pengguna-home';
  }

  if (pathname === '/opinion') return 'opinion';
  if (pathname === '/contracts') return 'contracts';
  if (pathname === '/repository/scraping') return 'scraping';
  if (pathname === '/repository') return 'repository';
  if (pathname === '/graph') return 'graph';
  if (pathname === '/admin') return 'admin';
  if (pathname === '/monitoring') return 'monitoring';
  if (pathname === '/taxonomy') return 'taxonomy';
  if (pathname === '/account') return 'account';
  return null;
}
