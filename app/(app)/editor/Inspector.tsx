'use client';
/** Inspector: properties of the selected clip (timing, speed, audio, transitions, filters, grading, keyframes, text). */
import { useEffect, useState, type ReactNode } from 'react';
import { Film, Image as ImageIcon, Music, RotateCcw, SlidersHorizontal, Trash2, Type, type LucideIcon } from 'lucide-react';
import { Badge, Button, ChipGroup, EmptyState, Select, Slider, Textarea, Toggle } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset } from '@/lib/types';
import { cn } from '@/lib/cn';
import { FILTERS, SPEED_MAX, SPEED_MIN, TRANSITIONS, clipEnd, findClip, round1, round3 } from './model';
import { S } from './strings';
import { useEditor } from './store';
import type { Clip, FilterId, Keyframes, TransitionId } from './types';

interface Props {
  assetsById: Record<string, Asset>;
  busy: boolean;
  className?: string;
}

const ICON: Record<Clip['type'], LucideIcon> = { video: Film, image: ImageIcon, audio: Music, text: Type };
export const FONTS = ['Inter, Tajawal, "Noto Kufi Arabic", sans-serif', '"Space Grotesk", Inter, "Noto Kufi Arabic", sans-serif', 'Georgia, "Times New Roman", serif', 'Consolas, "Courier New", monospace'] as const;
const FILTER_KEY: Record<FilterId, keyof typeof S.en> = { none: 'f_none', warm: 'f_warm', cool: 'f_cool', noir: 'f_noir', vivid: 'f_vivid', dreamy: 'f_dreamy', mono: 'f_mono', sepia: 'f_sepia', contrast: 'f_contrast' };
const TRANSITION_KEY: Record<TransitionId, keyof typeof S.en> = { none: 'tr_none', fade: 'tr_fade', slide: 'tr_slide', zoom: 'tr_zoom' };
const ANIMATE_KEY: Record<keyof Keyframes, keyof typeof S.en> = { opacity: 'opacity', scale: 'scale', x: 'moveX', y: 'moveY' };
type KfKey = keyof Keyframes;

/** `1.50×` → `1.5×` */
const trimZeros = (v: number) => v.toFixed(2).replace(/\.?0+$/, '');

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('border-b border-white/[0.06] px-4 py-3', className)}>
      <h3 className="mb-2.5 font-display text-[11px] font-semibold tracking-[0.14em] text-mist-300 uppercase">{title}</h3>
      {children}
    </section>
  );
}

/** Numeric input that commits valid values live (coalesced so undo works per edit). */
function NumField({ label, value, min, max, step = 0.1, onCommit, disabled, className }: { label: string; value: number; min: number; max: number; step?: number; onCommit: (v: number) => void; disabled?: boolean; className?: string }) {
  const [text, setText] = useState(String(round3(value)));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(String(round3(value)));
  }, [value, focused]);
  const commit = (raw: string) => {
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) onCommit(n);
  };
  return (
    <label className={cn('block', className)}>
      <span className="mb-1 block text-[11px] font-medium text-mist-400">{label}</span>
      <input
        type="number"
        dir="ltr"
        inputMode="decimal"
        value={text}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(String(round3(value)));
        }}
        onChange={(e) => {
          setText(e.target.value);
          commit(e.target.value);
        }}
        className="field h-9 text-xs tabular-nums"
      />
    </label>
  );
}

const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbToHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;

/** Colour picker (hex) with optional alpha slider; understands `transparent` and `rgba()` values. */
function ColorField({ label, value, onChange, allowTransparent, disabled }: { label: string; value: string; onChange: (v: string) => void; allowTransparent?: boolean; disabled?: boolean }) {
  const { s, f } = useStrings(S);
  const { t } = useI18n();
  const transparent = value === 'transparent';
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(value);
  const hex = m ? rgbToHex(Number(m[1]), Number(m[2]), Number(m[3])) : /^#[0-9a-f]{3}$/i.test(value) ? rgbToHex(...hexToRgb(value)) : /^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff';
  const alpha = m && m[4] !== undefined ? Number(m[4]) : 1;
  const commit = (h: string, a: number) => {
    if (a >= 0.999) onChange(h);
    else {
      const [r, g, b] = hexToRgb(h);
      onChange(`rgba(${r},${g},${b},${round3(a)})`);
    }
  };
  return (
    <div>
      <span className="mb-1 block text-[11px] font-medium text-mist-400">{label}</span>
      <div className="flex items-center gap-2">
        <span className="h-8 w-8 shrink-0 rounded-lg border border-white/10" style={{ background: transparent ? 'repeating-conic-gradient(#444 0 25%, #222 0 50%) 50% / 8px 8px' : value }} />
        <input type="color" value={hex} disabled={disabled || transparent} onChange={(e) => commit(e.target.value, alpha)} className="field h-9 w-12 cursor-pointer p-1 [&::-webkit-color-swatch]:rounded-md [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0" aria-label={label} />
        <span className="font-mono text-[11px] text-mist-500 tabular-nums" dir="ltr">
          {transparent ? 'transparent' : hex}
        </span>
        {allowTransparent && (
          <button type="button" disabled={disabled} onClick={() => onChange(transparent ? hex : 'transparent')} className={cn('ms-auto cursor-pointer rounded-lg border px-2 py-1 text-[10px] transition', transparent ? 'border-brand-400/60 bg-brand-500/15 text-white' : 'border-white/10 text-mist-300 hover:bg-white/5')}>
            {s.transparent}
          </button>
        )}
      </div>
      {allowTransparent && !transparent && (
        <div className="mt-2">
          <Slider label={s.opacity} value={alpha} min={0} max={1} step={0.05} onChange={(a) => commit(hex, a)} format={(v) => f('percent', { v: Math.round(v * 100) })} />
        </div>
      )}
    </div>
  );
}

/** Toggle + from/to inputs for one animated property (top-level so its inputs keep focus across renders). */
function KeyframeRow({ k, pair, start, min, max, step, set }: { k: KfKey; pair: [number, number] | undefined; start: number; min: number; max: number; step: number; set: (value: [number, number] | undefined) => void }) {
  const { s, f } = useStrings(S);
  return (
    <div className="rounded-xl border border-white/[0.05] bg-white/[0.02] p-2.5">
      <Toggle checked={!!pair} onChange={(on) => set(on ? [start, start] : undefined)} label={f('animate', { name: s[ANIMATE_KEY[k]] })} />
      {pair && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <NumField label={s.from} value={pair[0]} min={min} max={max} step={step} onCommit={(v) => set([v, pair[1]])} />
          <NumField label={s.to} value={pair[1]} min={min} max={max} step={step} onCommit={(v) => set([pair[0], v])} />
        </div>
      )}
    </div>
  );
}

export function Inspector({ assetsById, busy, className }: Props) {
  const { s, f } = useStrings(S);
  const { t } = useI18n();
  const clip = useEditor((st) => findClip(st.doc.tracks, st.selectedClipId)?.clip ?? null);

  if (!clip)
    return (
      <aside className={cn('glass flex flex-col overflow-hidden rounded-2xl', className)}>
        <header className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-2.5">
          <SlidersHorizontal className="h-4 w-4 text-brand-300" />
          <h2 className="font-display text-xs font-semibold tracking-wide text-mist-100 uppercase">{s.inspector}</h2>
        </header>
        <div className="flex flex-1 items-center justify-center p-3">
          <EmptyState compact icon={<SlidersHorizontal />} title={s.selectClip} description={s.selectHint} className="h-full" />
        </div>
      </aside>
    );

  const c = clip;
  const text = c.type === 'text' ? c.text : undefined;
  const update = (patch: Partial<Clip>, coalesce?: string) => useEditor.getState().updateClip(c.id, patch, coalesce);
  const Icon = ICON[c.type];
  const isMedia = c.type === 'video' || c.type === 'audio';
  const isVisual = c.type !== 'audio';
  const name = c.type === 'text' ? text?.content : (c.name ?? (c.assetId ? assetsById[c.assetId]?.name : undefined) ?? s.missingAsset);
  const fontOptions = [s.font_sans, s.font_display, s.font_serif, s.font_mono].map((label, i) => ({ value: FONTS[i], label }));
  const filterOptions = FILTERS.map((id) => ({ id, label: s[FILTER_KEY[id]] }));
  const transitionOptions = (c.type === 'audio' ? (['none', 'fade'] as TransitionId[]) : TRANSITIONS).map((tr) => ({ value: tr, label: s[TRANSITION_KEY[tr]] }));
  const setKf = (k: KfKey, value: [number, number] | undefined) => update({ keyframes: { ...c.keyframes, [k]: value } });
  const gradeDefault = c.grade.brightness === 1 && c.grade.contrast === 1 && c.grade.saturation === 1 && c.grade.hue === 0;

  return (
    <aside className={cn('glass flex min-h-0 flex-col overflow-hidden rounded-2xl', className)}>
      <header className="flex items-center gap-2 border-b border-white/[0.06] px-3 py-2.5">
        <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', c.type === 'audio' ? 'bg-accent-500/20 text-accent-300' : c.type === 'text' ? 'bg-amber-500/20 text-amber-300' : 'bg-brand-500/20 text-brand-300')}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-mist-100" title={name}>
            {name}
          </p>
          <p className="font-mono text-[10px] text-mist-500 tabular-nums" dir="ltr">
            {c.start.toFixed(1)}s → {clipEnd(c).toFixed(1)}s
          </p>
        </div>
        <Badge tone={c.type === 'audio' ? 'accent' : c.type === 'text' ? 'warning' : 'brand'}>{s[c.type]}</Badge>
        <Button size="iconSm" variant="ghost" className="hover:text-danger-400" icon={<Trash2 />} title={t('delete')} aria-label={t('delete')} disabled={busy} onClick={() => useEditor.getState().removeClip(c.id)} />
      </header>
      <div className={cn('min-h-0 flex-1 overflow-y-auto scrollbar-none', busy && 'pointer-events-none opacity-60')}>
        <Section title={s.timing}>
          <div className="grid grid-cols-2 gap-2">
            <NumField label={s.start} value={c.start} min={0} max={100000} step={0.1} onCommit={(v) => useEditor.getState().moveClip(c.id, v)} />
            <NumField label={s.duration} value={c.duration} min={0.1} max={100000} step={0.1} onCommit={(v) => useEditor.getState().trimClip(c.id, 'end', c.start + v)} />
          </div>
          {isMedia && <Slider className="mt-3" label={s.speed} value={c.speed} min={SPEED_MIN} max={SPEED_MAX} step={0.05} format={(v) => f('times', { v: trimZeros(v) })} onChange={(v) => update({ speed: v }, 'speed')} />}
        </Section>

        {isMedia && (
          <Section title={s.audio}>
            <Slider label={s.volume} value={c.muted ? 0 : c.volume} min={0} max={1} step={0.05} format={(v) => f('percent', { v: Math.round(v * 100) })} onChange={(v) => update({ volume: v, muted: v === 0 ? c.muted : false }, 'volume')} />
            <div className="mt-1">
              <Toggle checked={c.muted} onChange={(m) => update({ muted: m })} label={s.mute} />
            </div>
          </Section>
        )}

        <Section title={s.transition}>
          <Select options={transitionOptions} value={c.transition} onChange={(e) => update({ transition: e.target.value as TransitionId })} />
          {c.transition !== 'none' && <Slider className="mt-3" label={s.transitionDuration} value={c.transitionDuration} min={0.1} max={2} step={0.05} format={(v) => f('seconds', { v: trimZeros(v) })} onChange={(v) => update({ transitionDuration: v }, 'transitionDuration')} />}
        </Section>

        {isVisual && c.type !== 'text' && (
          <>
            <Section title={s.filter}>
              <ChipGroup columns={3} options={filterOptions} value={c.filter} onChange={(id) => update({ filter: id })} />
            </Section>
            <Section title={s.grade}>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                <Slider label={s.brightness} value={c.grade.brightness} min={0} max={2} step={0.05} format={(v) => v.toFixed(2)} onChange={(v) => update({ grade: { ...c.grade, brightness: v } }, 'grade-brightness')} />
                <Slider label={s.contrast} value={c.grade.contrast} min={0} max={2} step={0.05} format={(v) => v.toFixed(2)} onChange={(v) => update({ grade: { ...c.grade, contrast: v } }, 'grade-contrast')} />
                <Slider label={s.saturation} value={c.grade.saturation} min={0} max={2} step={0.05} format={(v) => v.toFixed(2)} onChange={(v) => update({ grade: { ...c.grade, saturation: v } }, 'grade-saturation')} />
                <Slider label={s.hue} value={c.grade.hue} min={-180} max={180} step={1} format={(v) => f('degrees', { v: Math.round(v) })} onChange={(v) => update({ grade: { ...c.grade, hue: v } }, 'grade-hue')} />
              </div>
              <Button size="xs" variant="ghost" icon={<RotateCcw />} className="mt-2" disabled={gradeDefault} onClick={() => update({ grade: { brightness: 1, contrast: 1, saturation: 1, hue: 0 } })}>
                {t('reset')}
              </Button>
            </Section>
          </>
        )}

        {isVisual && (
          <Section title={s.opacity}>
            <Slider value={c.opacity} min={0} max={1} step={0.05} showValue={false} format={(v) => f('percent', { v: Math.round(v * 100) })} onChange={(v) => update({ opacity: v }, 'opacity')} />
            <div className="mt-1 space-y-2">
              <KeyframeRow k="opacity" pair={c.keyframes.opacity} start={c.opacity} min={0} max={1} step={0.05} set={(v) => setKf('opacity', v)} />
              <KeyframeRow k="scale" pair={c.keyframes.scale} start={1} min={0} max={3} step={0.05} set={(v) => setKf('scale', v)} />
              <KeyframeRow k="x" pair={c.keyframes.x} start={0} min={-1} max={1} step={0.05} set={(v) => setKf('x', v)} />
              <KeyframeRow k="y" pair={c.keyframes.y} start={0} min={-1} max={1} step={0.05} set={(v) => setKf('y', v)} />
            </div>
          </Section>
        )}

        {text && (
          <Section title={s.text}>
            <Textarea label={s.textContent} rows={3} value={text.content} onChange={(e) => update({ text: { ...text, content: e.target.value } }, 'text-content')} />
            <Slider className="mt-3" label={s.fontSize} value={text.fontSize} min={16} max={240} step={2} onChange={(v) => update({ text: { ...text, fontSize: Math.round(v) } }, 'text-size')} />
            <Select className="mt-3" label={s.font} options={fontOptions} value={text.font} onChange={(e) => update({ text: { ...text, font: e.target.value } })} />
            <div className="mt-3 space-y-3">
              <ColorField label={s.color} value={text.color} onChange={(v) => update({ text: { ...text, color: v } }, 'text-color')} />
              <ColorField label={s.background} value={text.background} allowTransparent onChange={(v) => update({ text: { ...text, background: v } }, 'text-bg')} />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-x-3">
              <Slider label={`${s.position} X`} value={text.x} min={0} max={1} step={0.01} format={(v) => f('percent', { v: Math.round(v * 100) })} onChange={(v) => update({ text: { ...text, x: round1(v) } }, 'text-x')} />
              <Slider label={`${s.position} Y`} value={text.y} min={0} max={1} step={0.01} format={(v) => f('percent', { v: Math.round(v * 100) })} onChange={(v) => update({ text: { ...text, y: round1(v) } }, 'text-y')} />
            </div>
          </Section>
        )}
      </div>
    </aside>
  );
}
