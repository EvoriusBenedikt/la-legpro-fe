import type { ComponentType } from 'react';
import type { LucideProps } from 'lucide-react';
import {
  Award,
  BadgeCheck,
  BookOpen,
  Boxes,
  Briefcase,
  Building2,
  Calculator,
  ClipboardCheck,
  Cloud,
  Cpu,
  CreditCard,
  Database,
  EyeOff,
  FileCheck,
  FilePlus,
  FileSignature,
  FileText,
  Folder,
  Gauge,
  Globe,
  Handshake,
  HardDrive,
  Key,
  Landmark,
  ListChecks,
  Lock,
  Mail,
  Phone,
  Printer,
  Receipt,
  Scale,
  Scroll,
  Search,
  Server,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tag,
  Users,
  Zap,
} from 'lucide-react';
import {
  CURATED_WORKSPACE_ICONS,
  type CuratedWorkspaceIcon,
  predictWorkspaceIcon,
  detectCanonicalIcon,
} from '../utils/workspaceIconRules';

export {
  CURATED_WORKSPACE_ICONS,
  type CuratedWorkspaceIcon,
  predictWorkspaceIcon,
  detectCanonicalIcon,
};

export interface WorkspaceIconProps extends Omit<LucideProps, 'name'> {
  name?: string | null;
  size?: number | string;
  className?: string;
}

/**
 * Registry mapping whitelisted kebab-case icon names to their respective Lucide React SVG components.
 */
export const ICON_MAP: Record<string, ComponentType<LucideProps>> = {
  // Contracts
  'handshake': Handshake,
  'clipboard-check': ClipboardCheck,
  'file-plus': FilePlus,
  'share-2': Share2,
  'shield-check': ShieldCheck,
  'lock': Lock,
  'gauge': Gauge,
  'list-checks': ListChecks,
  'file-signature': FileSignature,
  'store': Store,

  // Documents
  'folder': Folder,
  'file-text': FileText,
  'file-check': FileCheck,
  'scroll': Scroll,
  'book-open': BookOpen,
  'mail': Mail,
  'printer': Printer,

  // Corporate
  'briefcase': Briefcase,
  'building-2': Building2,
  'scale': Scale,
  'users': Users,
  'award': Award,
  'badge-check': BadgeCheck,
  'landmark': Landmark,
  'globe': Globe,

  // Finance
  'shopping-cart': ShoppingCart,
  'credit-card': CreditCard,
  'receipt': Receipt,
  'calculator': Calculator,
  'tag': Tag,
  'boxes': Boxes,

  // Infrastructure
  'server': Server,
  'cloud': Cloud,
  'database': Database,
  'hard-drive': HardDrive,
  'cpu': Cpu,
  'shield': Shield,
  'key': Key,
  'phone': Phone,
  'zap': Zap,
  'search': Search,
  'settings': Settings,
  'eye-off': EyeOff,
};

/**
 * Reusable Lucide icon renderer for workspaces.
 * Safely resolves kebab-case icon names to SVG components, defaulting cleanly to Folder.
 */
export function WorkspaceIcon({
  name,
  size = 18,
  className,
  ...props
}: WorkspaceIconProps) {
  const normalizedKey = (name ?? '').trim().toLowerCase();
  const IconComponent = (normalizedKey ? ICON_MAP[normalizedKey] : undefined) ?? Folder;

  return (
    <IconComponent
      size={size}
      className={className}
      aria-hidden="true"
      {...props}
    />
  );
}

export default WorkspaceIcon;
