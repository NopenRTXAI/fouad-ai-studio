'use client';

import type { ReactNode } from 'react';
import { Languages } from 'lucide-react';
import { Logo } from './Shell';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';

const COPY = {
  en: { tagline: 'AI video, image & 3D production studio', headline: 'From prompt to production.', points: ['Prompt-to-video with real providers', 'Image studio, 3D editor, multi-track video editor', 'GLM-powered creative director via OpenRouter', 'Arabic & English · dark, focused, professional'] },
  ar: { tagline: 'استوديو إنتاج الفيديو والصور والثلاثي الأبعاد بالذكاء الاصطناعي', headline: 'من الفكرة إلى الإنتاج.', points: ['توليد فيديو حقيقي عبر مزوّدين', 'استوديو صور ومحرر ثلاثي الأبعاد ومحرر فيديو متعدد المسارات', 'مخرج إبداعي بنموذج GLM عبر OpenRouter', 'العربية والإنجليزية · واجهة داكنة احترافية'] },
};

/** Split-screen layout for /login and /setup: brand panel + form card. */
export function AuthLayout({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) {
  const { lang, setLang } = useI18n();
  const c = COPY[lang];
  return (
    <div className="relative flex min-h-screen items-stretch">
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_center,black_10%,transparent_70%)]" />
        <div className="absolute -top-40 end-[-10%] h-[520px] w-[520px] animate-float rounded-full bg-violet-600/20 blur-[120px]" />
        <div className="absolute bottom-[-20%] start-[-10%] h-[420px] w-[420px] animate-float-delayed rounded-full bg-cyan-500/15 blur-[120px]" />
      </div>
      <button type="button" onClick={() => setLang(lang === 'en' ? 'ar' : 'en')} className="fixed top-4 end-4 z-10 flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-ink-800/70 px-3 text-xs font-medium text-mist-200 backdrop-blur transition hover:border-white/20 hover:text-white">
        <Languages className="h-3.5 w-3.5" />
        {lang === 'en' ? 'العربية' : 'English'}
      </button>
      <div className="relative hidden flex-1 flex-col justify-between overflow-hidden border-e border-white/[0.06] bg-ink-950/60 p-10 lg:flex xl:p-14">
        <Logo />
        <div className="max-w-lg">
          <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white xl:text-5xl">{c.headline}</h1>
          <ul className="mt-8 space-y-3">
            {c.points.map((p) => (
              <li key={p} className="flex items-start gap-3 text-sm text-mist-300">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r from-brand-400 to-accent-400" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-mist-500">{c.tagline}</p>
      </div>
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md animate-fade-up">
          <div className="mb-6 lg:hidden">
            <Logo />
          </div>
          <div className="glass rounded-3xl p-7 sm:p-8">
            <h2 className="font-display text-xl font-semibold text-white">{title}</h2>
            {subtitle && <p className={cn('mt-1 text-sm text-mist-400')}>{subtitle}</p>}
            <div className="mt-6">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
