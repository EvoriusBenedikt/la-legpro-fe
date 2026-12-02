/* Sidebar navigation model (2026-10-11 monochrome sidebar redesign).
   Nav is data, not JSX: buildNav() reproduces the role gating the
   App.tsx routes enforce (pengguna → dewa) as a typed tree the Sidebar
   renders generically. Labels are i18n keys; icons are lucide
   components so the collapsed rail and the expanded rows share one
   source of truth. Adding/removing a destination = editing this file. */
import {
  BarChart2, CalendarClock, Database, FileCheck2, FileSearch, FolderTree, GitCompare, LayoutDashboard, Network, Scale,
  ShieldCheck, User, Users, type LucideIcon,
} from 'lucide-react';
import type { StringKey } from './i18n';

export interface NavItem {
  id: string;
  to: string;
  /** Omitted for indented child rows (text-only, per design brief). */
  icon?: LucideIcon;
  labelKey: StringKey;
  /** Optional explicit label (used for new admin sub-routes). */
  literalLabel?: string;
  /** Child row: active only when ?tab equals this value. */
  tab?: string;
  /** Parent row: active when ?tab is absent or not listed here. */
  tabExclude?: string[];
  /** Right-aligned count badge fed by useNavCounts. */
  badge?: 'pending' | 'users' | 'audit';
}

export interface NavContentGroup {
  parent: NavItem;
  children: NavItem[];
}

export interface NavModel {
  primary: NavItem[];
  content: NavContentGroup | null;
  secondary: NavItem[];
}

export function getRoleLevel(role: string): number {
  const levels: Record<string, number> = {
    pengguna: 1, manajer: 2, direktur: 3, admin: 4,
    'sekretaris perusahaan': 5, 'insinyur ti': 6, dewa: 7,
  };
  return levels[role.toLowerCase()] ?? 1;
}

export function buildNav(role: string): NavModel {
  const level = getRoleLevel(role);
  const isAdmin = role === 'admin';
  const isEngineer = role === 'insinyur ti';
  const isSekretaris = role === 'sekretaris perusahaan';
  const isDeveloper = role === 'developer';
  const isDewa = role === 'dewa';

  const opinion: NavItem = { id: 'opinion', to: '/opinion', icon: Scale, labelKey: 'navOpinion' };
  const contracts: NavItem = { id: 'contracts', to: '/contracts', icon: CalendarClock, labelKey: 'navContracts' };
  const sopStudio: NavItem = { id: 'sop-studio', to: '/sop-studio', icon: FileCheck2, labelKey: 'navSopStudio' };
  const policyAnalysis: NavItem = { id: 'policy-analysis', to: '/policy-analysis', icon: GitCompare, labelKey: 'navPolicyAnalysis' };
  const graph: NavItem = { id: 'graph', to: '/graph', icon: Network, labelKey: 'navGraph' };
  const adminOverview: NavItem = { id: 'admin', to: '/admin', icon: ShieldCheck, labelKey: 'navAdmin', literalLabel: 'Overview' };
  const adminUsers: NavItem = { id: 'admin-users', to: '/admin/users', icon: Users, labelKey: 'navAdmin', literalLabel: 'Users & Roles', badge: 'users' };
  const adminAudit: NavItem = { id: 'admin-audit', to: '/admin/audit', icon: FileSearch, labelKey: 'navAdmin', literalLabel: 'Audit & Compliance', badge: 'audit' };
  const adminTaxonomy: NavItem = { id: 'admin-taxonomy', to: '/admin/taxonomy', icon: FolderTree, labelKey: 'navTaxonomy', literalLabel: 'Taxonomy & KG Rules' };
  const monitoring: NavItem = { id: 'monitoring', to: '/monitoring', icon: BarChart2, labelKey: 'navMonitoring' };
  const repository: NavItem = {
    id: 'repository', to: '/repository', icon: Database, labelKey: 'navRepository',
    tabExclude: ['pending', 'history'],
  };

  /* Repository lives in the content group (parent + children), never in
     the primary list, for roles that have it at all. */
  const regularPrimary: NavItem[] = [
    opinion, contracts, sopStudio, policyAnalysis, ...(level >= 2 ? [graph] : []),
  ];

  let primary: NavItem[];
  if (isDewa) primary = [adminOverview, adminUsers, adminAudit, adminTaxonomy, monitoring, ...regularPrimary];
  else if (isEngineer) primary = [monitoring];
  else if (isAdmin) primary = [adminOverview, adminUsers, adminAudit, adminTaxonomy];
  else if (isSekretaris) primary = [adminOverview, adminAudit, ...regularPrimary];
  /* FEAT phase-1 (2026-10-23): pengguna gets the home dashboard as the
     first nav row; manajer/direktur keep the classic order (no /home
     route exists for them). */
  else primary = role === 'pengguna'
    ? [{ id: 'home', to: '/home', icon: LayoutDashboard, labelKey: 'navHome' }, ...regularPrimary]
    : regularPrimary;

  /* Content group: Repository parent + indented children deep-linking
     into the Repository's URL-persisted tabs (?tab=pending|history).
     The pending child (with its live count badge) only exists for
     roles the backend queue endpoint serves (level ≥ 5). */
  const hasRepository = !isAdmin && !isEngineer;
  const content: NavContentGroup | null = hasRepository
    ? {
      parent: repository,
      children: [
        { id: 'repo-docs', to: '/repository', labelKey: 'sbChildDocs' as StringKey, tabExclude: ['pending', 'history'] },
        ...(level >= 5
          ? [{
            id: 'repo-pending', to: '/repository', tab: 'pending',
            labelKey: 'sbChildPending' as StringKey, badge: 'pending' as const,
          }]
          : []),
        ...(level >= 5 || isDeveloper
          ? [{
            id: 'repo-scraping', to: '/repository/scraping',
            labelKey: 'sbChildScraping' as StringKey,
          }]
          : []),
        { id: 'repo-history', to: '/repository', tab: 'history', labelKey: 'sbChildHistory' as StringKey },
      ],
    }
    : null;

  /* Collapsible "Lainnya/More" group: deduplicated for admin (Settings is pinned bottom, Account is in topbar). */
  const secondary: NavItem[] =
    isAdmin
      ? []
      : isEngineer || isSekretaris || isDewa
        ? [
          { id: 'taxonomy', to: '/taxonomy', icon: FolderTree, labelKey: 'navTaxonomy' },
          { id: 'account', to: '/account', icon: User, labelKey: 'navAccount' },
        ]
        : [{ id: 'account', to: '/account', icon: User, labelKey: 'navAccount' }];

  return { primary, content, secondary };
}
