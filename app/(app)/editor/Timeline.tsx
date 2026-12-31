'use client';
/**
 * Timeline: toolbar (transport · edit · tracks · aspect/fps · zoom), time ruler, track headers
 * and lanes with absolutely positioned clip blocks. Interactions: select, move, trim, scrub,
 * drag-and-drop assets, horizontal scroll, zoom.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { AudioLines, Captions, Copy, Film, Maximize2, Music, Pause, Play, Plus, Redo2, Scissors, SkipBack, SkipForward, Trash2, Type, Undo2, Upload, Volume2, VolumeX, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react';
import { Button, EmptyState, InlineSelect } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset } from '@/lib/types';
import { cn } from '@/lib/cn';
import { ASPECT_CHOICES, FPS_CHOICES, SNAP_STEP, clipEnd, formatTime, snapToGrid, snapToTargets, trackAccepts } from './model';
import { ensureAudio, useThumbnail } from './media';
import { parseSrt } from './srt';
import { S } from './strings';
import { MAX_ZOOM, MIN_ZOOM, useEditor } from './store';
import type { Clip, SrtCue, Track, TrackKind } from './types';

export const HEADER_W = 148;
export const LANE_H = 56;
const RULER_H = 28;
const END_PAD = 8; // seconds of empty space after the last clip
const RULER_STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

interface Props {
  assetsById: Record<string, Asset>;
  draggedAsset: Asset | null;
  busy: boolean;
  onDropAsset: (asset: Asset, trackId: string | null, at: number) => void;
  onDeleteTrack: (track: Track) => void;
  onImportSrt: (cues: SrtCue[]) => void;
  className?: string;
}

const KIND_ICON: Record<TrackKind, LucideIcon> = { video: Film, audio: Music, text: Type };
const CLIP_STYLE: Record<Clip['type'], string> = {
  video: 'bg-brand-500/20 border-brand-400/40',
  audio: 'bg-accent-500/20 border-accent-400/40',
  text: 'bg-amber-500/20 border-amber-400/40',
  image: 'bg-brand-500/20 border-brand-400/40',
};
const CLIP_ICON: Record<Clip['type'], LucideIcon> = { video: Film, image: Film, audio: Music, text: Type };

/** Measures an element's width with ResizeObserver. */
function useElementWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

/* ─── clip block ───────────────────────────────────────────────────────────── */

interface BlockProps {
  clip: Clip;
  trackMuted: boolean;
  selected: boolean;
  px: number;
  asset: Asset | undefined;
  rtl: boolean;
  busy: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
}

const ClipBlock = memo(function ClipBlock({ clip, trackMuted, selected, px, asset, rtl, busy, scrollRef }: BlockProps) {
  const { s } = useStrings(S);
  const thumb = useThumbnail(clip.assetId);
  const Icon = CLIP_ICON[clip.type];
  const name = clip.type === 'text' ? clip.text?.content : (clip.name ?? asset?.name ?? s.missingAsset);
  const left = clip.start * px;
  const width = Math.max(8, clip.duration * px);
  const backgroundImage = clip.type === 'video' && thumb ? `url(${thumb})` : clip.type === 'image' && asset ? `url(${asset.url})` : undefined;

  const autoScroll = (clientX: number) => {
    const sc = scrollRef.current;
    if (!sc) return;
    const r = sc.getBoundingClientRect();
    if (clientX > r.right - 40) sc.scrollLeft += 16;
    else if (clientX < r.left + HEADER_W + 40) sc.scrollLeft -= 16;
  };

  const beginDrag = (e: RPointerEvent<HTMLDivElement>, mode: 'move' | 'start' | 'end') => {
    if (busy || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    useEditor.getState().select(clip.id);
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* capture not available */
    }
    const x0 = e.clientX;
    const origin = { start: clip.start, end: clipEnd(clip), duration: clip.duration };
    const thr = 8 / px;
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientX - x0) < 3) return;
      moved = true;
      const dtx = (ev.clientX - x0) / px;
      const st = useEditor.getState();
      const targets = [0, st.playhead];
      for (const t of st.doc.tracks) for (const c of t.clips) if (c.id !== clip.id) targets.push(c.start, clipEnd(c));
      if (mode === 'move') {
        let t = origin.start + dtx;
        const s1 = snapToTargets(t, targets, thr);
        const s2 = snapToTargets(t + origin.duration, targets, thr) - origin.duration;
        t = Math.abs(s1 - t) <= Math.abs(s2 - t) ? s1 : s2;
        st.moveClip(clip.id, snapToGrid(t, SNAP_STEP, thr));
      } else if (mode === 'start') st.trimClip(clip.id, 'start', snapToGrid(snapToTargets(origin.start + dtx, targets, thr), SNAP_STEP, thr));
      else st.trimClip(clip.id, 'end', snapToGrid(snapToTargets(origin.end + dtx, targets, thr), SNAP_STEP, thr));
      autoScroll(ev.clientX);
    };
    const onUp = () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      onPointerDown={(e) => beginDrag(e, 'move')}
      className={cn('group absolute inset-y-1 overflow-hidden rounded-lg border transition-shadow duration-150', CLIP_STYLE[clip.type], selected ? 'border-accent-400/90 shadow-[0_0_0_2px_rgba(34,211,238,0.35)]' : 'cursor-grab hover:brightness-110', busy && 'pointer-events-none')}
      style={{ left, width }}
      title={`${name ?? ''} · ${clip.duration.toFixed(1)}s`}
    >
      {backgroundImage && <div className="pointer-events-none absolute inset-0 opacity-40 [background-size:auto_100%] [background-repeat:repeat-x]" style={{ backgroundImage }} />}
      <div className="relative flex h-full items-center gap-1.5 px-2">
        <Icon className={cn('h-3.5 w-3.5 shrink-0', clip.type === 'audio' ? 'text-accent-300' : clip.type === 'text' ? 'text-amber-300' : 'text-brand-300')} />
        <span className="truncate text-[11px] font-medium text-mist-100">{name}</span>
        {(clip.muted || trackMuted) && clip.type !== 'text' && <VolumeX className="h-3 w-3 shrink-0 text-danger-400" />}
        {clip.transition !== 'none' && clip.type !== 'audio' && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-400" />}
      </div>
      {width > 44 && (
        <span className="pointer-events-none absolute end-1.5 bottom-1 font-mono text-[9px] text-mist-300 tabular-nums" dir="ltr">
          {clip.duration.toFixed(1)}
          {s.secondsShort}
        </span>
      )}
      {selected && (
        <>
          <div onPointerDown={(e) => beginDrag(e, 'start')} className="absolute inset-y-0 start-0 w-2 cursor-ew-resize bg-accent-400/30 transition hover:bg-accent-400/70" />
          <div onPointerDown={(e) => beginDrag(e, 'end')} className="absolute inset-y-0 end-0 w-2 cursor-ew-resize bg-accent-400/30 transition hover:bg-accent-400/70" />
        </>
      )}
    </div>
  );
});

/* ─── lane ─────────────────────────────────────────────────────────────────── */

interface LaneProps {
  track: Track;
  px: number;
  duration: number;
  assetsById: Record<string, Asset>;
  draggedAsset: Asset | null;
  busy: boolean;
  rtl: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  onDropAsset: (asset: Asset, trackId: string, at: number) => void;
}

function Lane({ track, px, duration, assetsById, draggedAsset, busy, rtl, scrollRef, onDropAsset }: LaneProps) {
  const { s } = useStrings(S);
  const laneRef = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [dropTime, setDropTime] = useState<number | null>(null);
  const selectedId = useEditor((st) => st.selectedClipId);

  const timeAt = (clientX: number) => {
    const r = laneRef.current?.getBoundingClientRect();
    return r ? (clientX - r.left) / px : 0;
  };

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (busy || e.button !== 0 || e.target !== e.currentTarget) return;
    const st = useEditor.getState();
    st.select(null);
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const scrub = (ev: PointerEvent) => st.setPlayhead(Math.max(0, Math.min(duration, timeAt(ev.clientX))));
    scrub(e.nativeEvent);
    const up = () => {
      el.removeEventListener('pointermove', scrub);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', scrub);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  const accepts = !!draggedAsset && trackAccepts(track.kind, draggedAsset.kind);
  const onDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!accepts) {
      setOver(false);
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setOver(true);
    setDropTime(timeAt(e.clientX));
  };
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    setDropTime(null);
    if (!accepts || !draggedAsset) return;
    onDropAsset(draggedAsset, track.id, snapToGrid(timeAt(e.clientX), SNAP_STEP, 8 / px));
  };

  return (
    <div
      ref={laneRef}
      onPointerDown={onPointerDown}
      onDragOver={onDragOver}
      onDragLeave={() => {
        setOver(false);
        setDropTime(null);
      }}
      onDrop={onDrop}
      className={cn('relative border-b border-white/[0.06] transition-colors', over ? 'bg-accent-500/10' : 'bg-ink-950/40 hover:bg-white/[0.02]')}
      style={{ height: LANE_H }}
    >
      {track.muted && <div className="pointer-events-none absolute inset-0 bg-black/40" />}
      {track.clips.length === 0 && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-[10px] text-mist-500/70">{s.laneEmpty}</span>}
      {track.clips.map((c) => (
        <ClipBlock key={c.id} clip={c} trackMuted={track.muted} selected={selectedId === c.id} px={px} asset={c.assetId ? assetsById[c.assetId] : undefined} rtl={rtl} busy={busy} scrollRef={scrollRef} />
      ))}
      {over && dropTime !== null && (
        <div className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-accent-400" style={{ left: dropTime * px }}>
          <span className="absolute start-1 top-1 rounded bg-accent-400 px-1 font-mono text-[9px] text-ink-950 tabular-nums">{formatTime(Math.max(0, dropTime))}</span>
        </div>
      )}
    </div>
  );
}

/* ─── ruler ────────────────────────────────────────────────────────────────── */

type Tick = { t: number; major: boolean };

/** Tick marks + labels (memoised so the per-frame playhead updates of the ruler are cheap). */
const TickLayer = memo(function TickLayer({ ticks, px, subSecond }: { ticks: Tick[]; px: number; subSecond: boolean }) {
  return (
    <>
      {ticks.map(({ t, major }) => (
        <div key={t} className={cn('absolute bottom-0 w-px', major ? 'h-2.5 bg-mist-400/60' : 'h-1.5 bg-white/15')} style={{ left: t * px }} />
      ))}
      {ticks
        .filter((x) => x.major)
        .map(({ t }) => (
          <span key={`l${t}`} className="pointer-events-none absolute start-1 top-1 font-mono text-[10px] text-mist-400 tabular-nums" style={{ left: t * px }}>
            {formatTime(t, subSecond)}
          </span>
        ))}
    </>
  );
});

function Ruler({ px, length }: { px: number; length: number }) {
  const playhead = useEditor((st) => st.playhead);
  const major = RULER_STEPS.find((st) => st * px >= 72) ?? 600;
  const minor = major / 5;
  const ticks = useMemo(() => {
    const out: Tick[] = [];
    for (let t = 0; t <= length + 1e-6; t += minor) out.push({ t, major: Math.abs(t / major - Math.round(t / major)) < 1e-6 });
    return out;
  }, [minor, major, length]);
  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const st = useEditor.getState();
    const rect = e.currentTarget.getBoundingClientRect();
    const el = e.currentTarget;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const scrub = (ev: PointerEvent) => st.setPlayhead(Math.max(0, Math.min(st.doc.duration, (ev.clientX - rect.left) / px)));
    scrub(e.nativeEvent);
    const up = () => {
      el.removeEventListener('pointermove', scrub);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
    el.addEventListener('pointermove', scrub);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };

  return (
    <div onPointerDown={onPointerDown} className="sticky top-0 z-40 cursor-ew-resize select-none border-b border-white/[0.08] bg-ink-900/95 backdrop-blur-xl" style={{ height: RULER_H }}>
      <TickLayer ticks={ticks} px={px} subSecond={major < 1} />
      {/* playhead marker inside the ruler (the line itself is drawn under the sticky ruler) */}
      <div className="pointer-events-none absolute inset-y-0 w-px bg-accent-400 shadow-[0_0_6px_rgba(34,211,238,0.8)]" style={{ left: playhead * px }}>
        <span className="absolute start-1/2 top-0 h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent border-t-accent-400" />
      </div>
    </div>
  );
}

/* ─── track header ─────────────────────────────────────────────────────────── */

function TrackHeader({ track, onDelete }: { track: Track; onDelete: (t: Track) => void }) {
  const { s, dir } = useStrings(S);
  const Icon = KIND_ICON[track.kind];
  return (
    <div dir={dir} className="sticky start-0 z-30 flex items-center gap-2 border-b border-e border-white/[0.08] bg-ink-900/95 px-2 backdrop-blur-xl" style={{ height: LANE_H }}>
      <span className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', track.kind === 'video' ? 'bg-brand-500/20 text-brand-300' : track.kind === 'audio' ? 'bg-accent-500/20 text-accent-300' : 'bg-amber-500/20 text-amber-300')}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="truncate font-mono text-[11px] font-semibold tracking-wide text-mist-100">{track.name}</span>
      <span className="text-[10px] text-mist-500">{track.clips.length}</span>
      <div className="ms-auto flex items-center gap-0.5">
        <Button size="iconSm" variant="ghost" className="h-7 w-7" icon={track.muted ? <VolumeX className="text-danger-400" /> : <Volume2 />} title={track.muted ? s.unmuteTrack : s.muteTrack} aria-label={track.muted ? s.unmuteTrack : s.muteTrack} onClick={() => useEditor.getState().toggleTrackMute(track.id)} />
        <Button size="iconSm" variant="ghost" className="h-7 w-7 hover:text-danger-400" icon={<Trash2 />} title={s.deleteTrack} aria-label={s.deleteTrack} onClick={() => onDelete(track)} />
      </div>
    </div>
  );
}

/* ─── timeline ──────────────────────────────────────────────────────────────── */

export function Timeline({ assetsById, draggedAsset, busy, onDropAsset, onDeleteTrack, onImportSrt, className }: Props) {
  const { s, dir } = useStrings(S);
  const { t } = useI18n();
  const rtl = dir === 'rtl';
  const doc = useEditor((st) => st.doc);
  const playhead = useEditor((st) => st.playhead);
  const playing = useEditor((st) => st.playing);
  const selectedId = useEditor((st) => st.selectedClipId);
  const px = useEditor((st) => st.pxPerSec);
  const canUndo = useEditor((st) => st.past.length > 0);
  const canRedo = useEditor((st) => st.future.length > 0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerW = useElementWidth(scrollRef);
  const srtRef = useRef<HTMLInputElement>(null);

  const length = doc.duration + END_PAD;
  const contentWidth = Math.max(containerW, Math.ceil(length * px));
  const set = useEditor.getState;

  // Ctrl/Cmd + wheel zooms around the pointer (native listener so the default page zoom can be prevented).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const st = useEditor.getState();
      const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(st.pxPerSec * (e.deltaY > 0 ? 0.85 : 1.18))));
      if (next === st.pxPerSec) return;
      // Keep the time under the pointer stationary
      const r = el.getBoundingClientRect();
      const x = e.clientX - r.left + el.scrollLeft - HEADER_W;
      const timeAtPointer = x / st.pxPerSec;
      st.setZoom(next);
      requestAnimationFrame(() => {
        el.scrollLeft = timeAtPointer * next - (e.clientX - r.left) + HEADER_W;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const fit = () => {
    const available = Math.max(120, containerW - HEADER_W - 48);
    set().setZoom(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, available / Math.max(1, length))));
  };
  const zoom = (factor: number) => set().zoomBy(factor);

  const onSrtFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      onImportSrt(parseSrt(await file.text()));
    } catch {
      onImportSrt([]);
    }
  };

  const playPause = () => {
    ensureAudio(); // AudioContext must be created inside the user gesture
    set().togglePlay();
  };

  const tracks = doc.tracks;
  const clipCount = useMemo(() => tracks.reduce((n, t) => n + t.clips.length, 0), [tracks]);

  return (
    <section className={cn('glass flex min-h-0 flex-col overflow-hidden rounded-2xl', className)}>
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] px-3 py-2">
        <div className="flex items-center gap-1">
          <Button size="iconSm" variant="ghost" icon={<SkipBack />} title={s.goToStart} disabled={busy} onClick={() => set().setPlayhead(0)} />
          <Button size="iconSm" variant={playing ? 'primary' : 'outline'} icon={playing ? <Pause /> : <Play />} title={playing ? s.pause : s.play} aria-label={playing ? s.pause : s.play} disabled={busy} onClick={playPause} />
          <Button size="iconSm" variant="ghost" icon={<SkipForward />} title={s.goToEnd} disabled={busy} onClick={() => set().setPlayhead(doc.duration)} />
        </div>
        <span className="font-mono text-xs tabular-nums text-mist-200" dir="ltr">
          <span className="text-white">{formatTime(playhead)}</span>
          <span className="text-mist-500"> {s.of} </span>
          <span className="text-mist-400">{formatTime(doc.duration)}</span>
        </span>
        <span className="mx-1 h-5 w-px bg-white/[0.08]" />
        <div className="flex items-center gap-1">
          <Button size="iconSm" variant="ghost" icon={<Scissors />} title={s.split} aria-label={s.split} disabled={busy} onClick={() => set().splitAtPlayhead()} />
          <Button size="iconSm" variant="ghost" className="hover:text-danger-400" icon={<Trash2 />} title={t('delete')} aria-label={t('delete')} disabled={busy || !selectedId} onClick={() => set().removeSelected()} />
          <Button size="iconSm" variant="ghost" icon={<Copy />} title={s.duplicate} aria-label={s.duplicate} disabled={busy || !selectedId} onClick={() => set().duplicateClip()} />
          <Button size="iconSm" variant="ghost" icon={<Undo2 />} title={s.undo} aria-label={s.undo} disabled={busy || !canUndo} onClick={() => set().undo()} />
          <Button size="iconSm" variant="ghost" icon={<Redo2 />} title={s.redo} aria-label={s.redo} disabled={busy || !canRedo} onClick={() => set().redo()} />
        </div>
        <span className="mx-1 hidden h-5 w-px bg-white/[0.08] sm:block" />
        <div className="hidden items-center gap-1 sm:flex">
          <Button size="iconSm" variant="ghost" icon={<Film className="text-brand-300" />} title={s.addVideoTrack} aria-label={s.addVideoTrack} disabled={busy} onClick={() => set().addTrack('video')} />
          <Button size="iconSm" variant="ghost" icon={<Music className="text-accent-300" />} title={s.addAudioTrack} aria-label={s.addAudioTrack} disabled={busy} onClick={() => set().addTrack('audio')} />
          <Button size="iconSm" variant="ghost" icon={<Type className="text-amber-300" />} title={s.addTextTrack} aria-label={s.addTextTrack} disabled={busy} onClick={() => set().addTrack('text')} />
          <span className="mx-1 hidden h-5 w-px bg-white/[0.08] md:block" />
          <Button size="xs" variant="outline" icon={<Type className="text-amber-300" />} disabled={busy} onClick={() => set().addTextClip('title', s.defaultText)}>
            {s.addText}
          </Button>
          <Button size="xs" variant="outline" icon={<Captions className="text-amber-300" />} disabled={busy} onClick={() => set().addTextClip('subtitle', s.defaultSubtitle)}>
            {s.addSubtitle}
          </Button>
          <Button size="xs" variant="outline" icon={<Upload />} disabled={busy} onClick={() => srtRef.current?.click()}>
            {s.importSrt}
          </Button>
          <input ref={srtRef} type="file" accept=".srt,text/plain" className="hidden" onChange={(e) => void onSrtFile(e.target.files?.[0])} />
        </div>
        <div className="ms-auto flex items-center gap-1.5">
          <label className="flex items-center gap-1 text-[10px] text-mist-500">
            <span className="hidden md:inline">{s.aspect}</span>
            <InlineSelect value={doc.aspect} className="w-[5.5rem]" onChange={(e) => set().setAspect(e.target.value as (typeof ASPECT_CHOICES)[number])} aria-label={s.aspect} disabled={busy}>
              {ASPECT_CHOICES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </InlineSelect>
          </label>
          <label className="flex items-center gap-1 text-[10px] text-mist-500">
            <span className="hidden md:inline">{s.fps}</span>
            <InlineSelect value={String(doc.fps)} className="w-[4.5rem]" onChange={(e) => set().setFps(Number(e.target.value))} aria-label={s.fps} disabled={busy}>
              {FPS_CHOICES.map((f) => (
                <option key={f} value={f}>
                  {f} fps
                </option>
              ))}
            </InlineSelect>
          </label>
          <span className="hidden h-5 w-px bg-white/[0.08] sm:block" />
          <div className="hidden items-center gap-1 sm:flex">
            <Button size="iconSm" variant="ghost" icon={<ZoomOut />} title={s.zoomOut} aria-label={s.zoomOut} disabled={px <= MIN_ZOOM} onClick={() => zoom(1 / 1.3)} />
            <div className="w-20">
              <input type="range" min={MIN_ZOOM} max={MAX_ZOOM} step={1} value={px} aria-label={s.zoom} onChange={(e) => set().setZoom(Number(e.target.value))} className="h-1 w-full cursor-pointer appearance-none rounded-full bg-ink-600 accent-brand-500 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-brand-500" />
            </div>
            <Button size="iconSm" variant="ghost" icon={<ZoomIn />} title={s.zoomIn} aria-label={s.zoomIn} disabled={px >= MAX_ZOOM} onClick={() => zoom(1.3)} />
            <Button size="iconSm" variant="ghost" icon={<Maximize2 />} title={s.fitTimeline} aria-label={s.fitTimeline} onClick={fit} />
          </div>
          <span className="font-mono text-[10px] text-mist-500 tabular-nums" dir="ltr">
            {px}
            px/s
          </span>
        </div>
      </div>
      {/* scrollable grid: header column (sticky start) + ruler row (sticky top) + lanes */}
      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto bg-ink-950/30" dir="ltr">
        <div className="relative grid" style={{ gridTemplateColumns: `${HEADER_W}px minmax(0,1fr)`, width: contentWidth, minWidth: '100%' }}>
          <div className="sticky top-0 start-0 z-[45] border-b border-e border-white/[0.08] bg-ink-900/95 backdrop-blur-xl" style={{ height: RULER_H }} />
          <Ruler px={px} length={length} />
          {tracks.map((track) => (
            <div key={track.id} className="contents">
              <TrackHeader track={track} onDelete={onDeleteTrack} />
              <Lane track={track} px={px} duration={doc.duration} assetsById={assetsById} draggedAsset={draggedAsset} busy={busy} rtl={rtl} scrollRef={scrollRef} onDropAsset={onDropAsset} />
            </div>
          ))}
          {tracks.length === 0 && (
            <div className="col-span-2">
              <EmptyState
                compact
                icon={<Scissors />}
                title={s.emptyTimeline}
                description={s.emptyTimelineHint}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button size="sm" variant="primary" icon={<Plus />} onClick={() => set().addTrack('video')}>
                      {s.addVideoTrack}
                    </Button>
                    <Button size="sm" variant="outline" icon={<AudioLines />} onClick={() => set().addTrack('audio')}>
                      {s.addAudioTrack}
                    </Button>
                    <Button size="sm" variant="outline" icon={<Type />} onClick={() => set().addTrack('text')}>
                      {s.addTextTrack}
                    </Button>
                  </div>
                }
              />
            </div>
          )}
          {tracks.length > 0 && clipCount === 0 && (
            <div className="col-span-2 py-3 text-center text-[10px] text-mist-500">{s.laneEmpty}</div>
          )}
          {/* playhead */}
          <div className="pointer-events-none absolute z-20 w-px bg-accent-400 shadow-[0_0_8px_rgba(34,211,238,0.6)]" style={{ left: HEADER_W + playhead * px, top: RULER_H, bottom: 0 }} />
        </div>
      </div>
    </section>
  );
}
