'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Languages, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, X, Loader2, ChevronDown, Radio } from 'lucide-react';
import { Logo, PageHeader, BackgroundFX } from './Shell';
import { useAuth } from '@/lib/auth-context';
import { useActiveJobs } from '@/lib/hooks';
import { useI18n, type CommonKey } from '@/lib/i18n';
import { NAV } from '@/lib/nav';
import { ProgressRing } from './ui/Progress';
import { Button } from './ui/Button';
import { cn } from '@/lib/cn';

const TITLES: Record<string, CommonKey> = { '/': 'nav_dashboard', '/video': 'nav_video', '/image': 'nav_image', '/studio3d': 'nav_3d', '/editor': 'nav_editor', '/assistant': 'nav_assistant', '/projects': 'nav_projects', '/assets': 'nav_assets', '/models': 'nav_models', '/settings/api': 'nav_api', '/settings/account': 'nav_account' };

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, setupRequired, signOut } = useAuth();
  const { t, lang, setLang } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const jobs = useActiveJobs();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [jobsOpen, setJobsOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace(setupRequired ? '/setup' : '/login');
  }, [user, loading, setupRequired, router]);
  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '[' && e.ctrlKey) setCollapsed((c) => !c);
      if (e.key === 'Escape') setJobsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setJobsOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const title = TITLES[pathname];
  const navItems = useMemo(() => NAV.map((n) => ({ ...n, active: pathname === n.href || (n.href !== '/' && pathname.startsWith(n.href)) })), [pathname]);
  const groups = { create: navItems.filter((n) => n.group === 'create'), library: navItems.filter((n) => n.group === 'library'), system: navItems.filter((n) => n.group === 'system') };
  const labels: Record<'create' | 'library' | 'system', string> = { create: lang === 'ar' ? 'إنشاء' : 'Create', library: lang === 'ar' ? 'المكتبة' : 'Library', system: lang === 'ar' ? 'النظام' : 'System' };

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <Logo size={56} wordmark={false} />
          <Loader2 className="h-5 w-5 animate-spin text-brand-400" />
        </div>
      </div>
    );
  }

  const SidebarContent = (
    <>
      <div className={cn('flex h-16 items-center px-4', collapsed && 'justify-center px-0')}>
        <Logo size={34} wordmark={!collapsed} />
        <button type="button" onClick={() => setMobileOpen(false)} className="absolute end-3 top-4 rounded-lg p-1.5 text-mist-400 hover:text-white lg:hidden">
          <X className="h-5 w-5" />
        </button>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4 scrollbar-none">
        {(['create', 'library', 'system'] as const).map((g) => (
          <div key={g}>
            {!collapsed && <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-[0.2em] text-mist-500 uppercase">{labels[g]}</p>}
            <ul className="space-y-0.5">
              {groups[g].map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={t(item.key)}
                      className={cn(
                        'group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-all duration-200',
                        collapsed && 'justify-center px-0',
                        item.active ? 'bg-white/[0.07] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' : 'text-mist-400 hover:bg-white/[0.04] hover:text-mist-100',
                      )}
                    >
                      {item.active && <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-gradient-to-b from-brand-400 to-accent-400" />}
                      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors', item.active && item.accent ? `bg-gradient-to-br ${item.accent} text-white shadow-lg` : 'bg-white/[0.04] text-mist-400 group-hover:text-white')}>
                        <Icon className="h-4 w-4" />
                      </span>
                      {!collapsed && <span className="truncate">{t(item.key)}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/[0.06] p-3">
        <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-accent-500 text-xs font-bold text-white">{user.name.slice(0, 1).toUpperCase()}</span>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-mist-100">{user.name}</p>
              <p className="truncate text-[10px] text-mist-500">{user.email}</p>
            </div>
          )}
          {!collapsed && (
            <button type="button" onClick={() => void signOut()} title={t('signOut')} className="cursor-pointer rounded-lg p-1.5 text-mist-500 transition hover:bg-white/5 hover:text-danger-400">
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="relative flex min-h-screen">
      <BackgroundFX />
      {/* Desktop sidebar */}
      <aside className={cn('sticky top-0 hidden h-screen shrink-0 flex-col border-e border-white/[0.06] bg-ink-950/70 backdrop-blur-xl transition-[width] duration-300 lg:flex', collapsed ? 'w-[76px]' : 'w-[260px]')}>
        {SidebarContent}
        <button type="button" onClick={() => setCollapsed((c) => !c)} title={t('collapse')} className="absolute -end-3 top-[70px] hidden h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-ink-800 text-mist-400 shadow-lg hover:text-white lg:flex">
          {collapsed ? <PanelLeftOpen className="h-3 w-3" /> : <PanelLeftClose className="h-3 w-3" />}
        </button>
      </aside>
      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/70 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-[280px] animate-slide-in flex-col border-e border-white/[0.06] bg-ink-950/95 backdrop-blur-xl">{SidebarContent}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/[0.06] bg-ink-950/70 px-4 backdrop-blur-xl md:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} className="cursor-pointer rounded-lg p-2 text-mist-300 hover:bg-white/5 lg:hidden" aria-label={t('openMenu')}>
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            {title ? <h1 className="truncate font-display text-sm font-semibold text-white sm:text-base">{t(title)}</h1> : null}
            {jobs.length > 0 && <p className="hidden text-[11px] text-mist-500 sm:block">{t('jobsRunning', { n: jobs.length })}</p>}
          </div>

          <button type="button" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} className="hidden h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-ink-800/70 px-3 text-xs font-medium text-mist-200 transition hover:border-white/20 hover:text-white sm:flex">
            <Languages className="h-3.5 w-3.5" />
            {lang === 'en' ? 'العربية' : 'English'}
          </button>

          <div className="relative" ref={menuRef}>
            <button type="button" onClick={() => setJobsOpen((o) => !o)} className={cn('relative flex h-9 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs transition', jobs.length ? 'border-brand-400/40 bg-brand-500/10 text-white' : 'border-white/10 bg-ink-800/70 text-mist-300 hover:text-white')}>
              <Radio className={cn('h-3.5 w-3.5', jobs.length && 'animate-pulse text-brand-300')} />
              <span className="hidden sm:inline">{t('jobs')}</span>
              {jobs.length > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-gradient-to-r from-brand-500 to-accent-500 px-1.5 text-[10px] font-bold text-white">{jobs.length}</span>}
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>
            {jobsOpen && (
              <div className="absolute end-0 top-12 z-40 w-[320px] animate-scale-in overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-800/95 shadow-2xl backdrop-blur-xl">
                <p className="border-b border-white/[0.06] px-4 py-2.5 text-xs font-semibold text-mist-200">{t('jobs')}</p>
                {jobs.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-mist-500">{t('noJobs')}</p>
                ) : (
                  <ul className="max-h-72 overflow-y-auto p-2">
                    {jobs.map((j) => (
                      <li key={j.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/5">
                        <ProgressRing value={j.progress} size={34} stroke={3}>
                          <span className="text-[9px] font-semibold text-white">{Math.round(j.progress)}</span>
                        </ProgressRing>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs text-mist-100">{String((j.params as { user_prompt?: string }).user_prompt ?? '')}</p>
                          <p className="truncate text-[10px] text-mist-500">{j.stage || j.status}</p>
                        </div>
                        <Link href={`/${j.kind === 'video' ? 'video' : j.kind === 'image' ? 'image' : j.kind === '3d' ? 'studio3d' : 'assets'}`} className="text-[10px] text-accent-300 hover:underline">
                          {t('view')}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="border-t border-white/[0.06] p-2">
                  <Link href="/projects" className="block rounded-lg px-2 py-1.5 text-center text-xs text-mist-300 hover:bg-white/5 hover:text-white">
                    {t('viewJobs')}
                  </Link>
                </div>
              </div>
            )}
          </div>

          <Link href="/projects?new=1" className="hidden h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3 text-xs font-medium text-white shadow-lg shadow-violet-900/30 hover:from-violet-500 hover:to-fuchsia-500 md:flex">
            <Plus className="h-3.5 w-3.5" /> {t('newProject')}
          </Link>

          <div className="relative">
            <button type="button" onClick={() => setUserOpen((o) => !o)} className="flex h-9 cursor-pointer items-center rounded-full bg-gradient-to-br from-brand-500 to-accent-500 px-3 text-xs font-bold text-white shadow-lg shadow-brand-900/30">
              {user.name.slice(0, 1).toUpperCase()}
            </button>
            {userOpen && (
              <div className="absolute end-0 top-12 z-40 w-56 animate-scale-in overflow-hidden rounded-2xl border border-white/[0.08] bg-ink-800/95 shadow-2xl backdrop-blur-xl">
                <div className="border-b border-white/[0.06] px-4 py-3">
                  <p className="truncate text-sm font-medium text-white">{user.name}</p>
                  <p className="truncate text-xs text-mist-500">{user.email}</p>
                </div>
                <div className="p-1.5 text-sm">
                  <Link href="/settings/account" className="block rounded-lg px-3 py-2 text-xs text-mist-200 hover:bg-white/5 hover:text-white">{t('nav_account')}</Link>
                  <Link href="/settings/api" className="block rounded-lg px-3 py-2 text-xs text-mist-200 hover:bg-white/5 hover:text-white">{t('nav_api')}</Link>
                  <button type="button" onClick={() => void signOut()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-danger-400 hover:bg-danger-500/10">
                    <LogOut className="h-3.5 w-3.5" /> {t('signOut')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>
        <main className="relative mx-auto w-full max-w-[1700px] flex-1 px-4 py-6 md:px-6">{children}</main>
        <footer className="mx-auto w-full max-w-[1700px] px-6 pb-4 text-center text-[10px] tracking-wide text-mist-500/70">FOUAD AI STUDIO</footer>
      </div>
    </div>
  );
}

