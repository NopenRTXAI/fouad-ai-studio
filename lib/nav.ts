import { Clapperboard, Box, Scissors, Sparkles, FolderOpen, Library, Cpu, KeyRound, UserRound, LayoutDashboard, Image as ImageIcon, type LucideIcon } from 'lucide-react';
import type { CommonKey } from './i18n';

export interface NavItem {
  href: string;
  key: CommonKey;
  icon: LucideIcon;
  group: 'create' | 'library' | 'system';
  accent?: string;
}

export const NAV: NavItem[] = [
  { href: '/', key: 'nav_dashboard', icon: LayoutDashboard, group: 'create' },
  { href: '/video', key: 'nav_video', icon: Clapperboard, group: 'create', accent: 'from-violet-500 to-fuchsia-500' },
  { href: '/image', key: 'nav_image', icon: ImageIcon, group: 'create', accent: 'from-pink-500 to-rose-500' },
  { href: '/studio3d', key: 'nav_3d', icon: Box, group: 'create', accent: 'from-cyan-500 to-sky-500' },
  { href: '/editor', key: 'nav_editor', icon: Scissors, group: 'create', accent: 'from-emerald-500 to-teal-500' },
  { href: '/assistant', key: 'nav_assistant', icon: Sparkles, group: 'create', accent: 'from-amber-400 to-orange-500' },
  { href: '/projects', key: 'nav_projects', icon: FolderOpen, group: 'library' },
  { href: '/assets', key: 'nav_assets', icon: Library, group: 'library' },
  { href: '/models', key: 'nav_models', icon: Cpu, group: 'library' },
  { href: '/settings/api', key: 'nav_api', icon: KeyRound, group: 'system' },
  { href: '/settings/account', key: 'nav_account', icon: UserRound, group: 'system' },
];

export const SETTINGS_PATHS = ['/settings/api', '/settings/account'];
