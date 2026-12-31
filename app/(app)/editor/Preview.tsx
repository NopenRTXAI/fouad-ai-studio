'use client';
/**
 * Canvas preview: composites every visible clip per frame at the aspect's internal
 * resolution, driven by the store playhead through requestAnimationFrame. Hidden
 * <video>/<img>/<audio> elements (one per media clip) feed drawImage / the audio graph.
 */
import { useCallback, useEffect, useMemo, type RefObject } from 'react';
import { Clapperboard, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { useStrings } from '@/lib/i18n';
import type { Asset } from '@/lib/types';
import { cn } from '@/lib/cn';
import { ASPECT_SIZE, clipEnd, formatTime } from './model';
import { captureThumbnail, ensureAudio, getMedia, markFrameReady, mediaEntries, onFrameReady, registerMedia, setMediaGain, setThumbnail, unregisterMedia } from './media';
import { drawMedia, drawText, fadeAlpha } from './render';
import { S } from './strings';
import { useEditor } from './store';
import type { Clip, TimelineProject } from './types';

type Sound = HTMLVideoElement | HTMLAudioElement;
type Visual = HTMLVideoElement | HTMLImageElement;
const isSound = (el: Element | undefined): el is Sound => !!el && (el instanceof HTMLVideoElement || el instanceof HTMLAudioElement);
const hasFrame = (el: Element | undefined): el is Visual =>
  !!el && (el instanceof HTMLImageElement ? el.complete && el.naturalWidth > 0 : el instanceof HTMLVideoElement && el.readyState >= 2);

interface Props {
  assetsById: Record<string, Asset>;
  /** Shared with the exporter so `captureStream()` records this canvas. */
  canvasRef: RefObject<HTMLCanvasElement | null>;
  className?: string;
}

/** Keeps a hidden media element in sync with the clip's local time (seek only when drift > 50 ms). */
function syncMedia(el: Sound, target: number, speed: number, playing: boolean) {
  let t = Math.max(0, target);
  if (Number.isFinite(el.duration) && el.duration > 0) t = Math.min(t, Math.max(0, el.duration - 0.05));
  if (Math.abs(el.currentTime - t) > 0.05) {
    try {
      el.currentTime = t;
    } catch {
      /* metadata not ready yet */
    }
  }
  if (el.playbackRate !== speed) el.playbackRate = speed;
  if (!playing) {
    if (!el.paused) el.pause();
    return;
  }
  if (el.ended) return; // source shorter than the clip: hold the last frame
  if (el.paused) void el.play().catch(() => undefined);
}

function render(doc: TimelineProject, playhead: number, playing: boolean, ctx: CanvasRenderingContext2D, W: number, H: number, thumbs: Set<string>) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const active = new Set<string>();
  // Tracks are listed top-to-bottom in the timeline; the top track paints last (above the others).
  for (let ti = doc.tracks.length - 1; ti >= 0; ti--) {
    const track = doc.tracks[ti];
    for (const clip of track.clips) {
      if (playhead < clip.start || playhead >= clipEnd(clip)) continue;
      active.add(clip.id);
      if (clip.type === 'text') {
        drawText(ctx, clip, playhead, W, H);
        continue;
      }
      const el = getMedia(clip.id);
      if (!el) continue;
      // Local source time: t = (playhead - clip.start) * speed + inPoint
      const local = (playhead - clip.start) * clip.speed + clip.inPoint;
      if (isSound(el)) {
        syncMedia(el, local, clip.speed, playing);
        const gain = clip.muted || track.muted ? 0 : clip.volume * (clip.type === 'audio' ? fadeAlpha(clip, playhead) : 1);
        setMediaGain(el, gain);
      }
      if (hasFrame(el)) drawMedia(ctx, el, clip, playhead, W, H);
      if (el instanceof HTMLVideoElement && clip.assetId && !thumbs.has(clip.assetId) && el.readyState >= 2) {
        const url = captureThumbnail(el);
        if (url) {
          thumbs.add(clip.assetId);
          setThumbnail(clip.assetId, url);
        }
      }
    }
  }
  for (const [id, el] of mediaEntries()) if (!active.has(id) && isSound(el) && !el.paused) el.pause();
}

/** One hidden element per media clip; registers itself with the media registry (keyed by clip id). */
function MediaNode({ clip, src }: { clip: Clip; src: string | undefined }) {
  const ref = useCallback(
    (el: Sound | HTMLImageElement | null) => {
      if (!el) return;
      registerMedia(clip.id, el);
      return () => unregisterMedia(clip.id, el);
    },
    [clip.id],
  );
  const ready = useCallback(() => markFrameReady(), []);
  // A real layout size keeps browsers from down-scaling the decode (drawImage may need the full resolution).
  if (clip.type === 'image') return <img ref={ref} src={src} alt="" onLoad={ready} style={{ width: 320, height: 180 }} />;
  if (clip.type === 'audio') return <audio ref={ref} src={src} preload="metadata" onLoadedMetadata={ready} onSeeked={ready} />;
  return <video ref={ref} src={src} preload="metadata" playsInline onLoadedData={ready} onSeeked={ready} onCanPlay={ready} className="h-9 w-16" />;
}

function TimeDisplay() {
  const { s } = useStrings(S);
  const playhead = useEditor((st) => st.playhead);
  const duration = useEditor((st) => st.doc.duration);
  return (
    <span className="font-mono text-xs tabular-nums text-mist-200" dir="ltr">
      <span className="text-white">{formatTime(playhead)}</span>
      <span className="text-mist-500"> {s.of} </span>
      <span className="text-mist-400">{formatTime(duration)}</span>
    </span>
  );
}

export function Preview({ assetsById, canvasRef, className }: Props) {
  const { s, f } = useStrings(S);
  const doc = useEditor((st) => st.doc);
  const playing = useEditor((st) => st.playing);
  const exporting = useEditor((st) => st.exporting);
  const { width, height } = ASPECT_SIZE[doc.aspect];
  const mediaClips = useMemo(() => doc.tracks.flatMap((t) => t.clips.filter((c) => c.type !== 'text')), [doc.tracks]);
  const hasClips = useMemo(() => doc.tracks.some((t) => t.clips.length > 0), [doc.tracks]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let raf = 0;
    let dirty = true;
    const thumbs = new Set<string>();
    const unsub = useEditor.subscribe(() => {
      dirty = true;
    });
    const unsubReady = onFrameReady(() => {
      dirty = true;
    });
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      useEditor.getState().tick(now);
      const st = useEditor.getState();
      if (!st.playing && !dirty) return;
      dirty = false;
      render(st.doc, st.playhead, st.playing, ctx, canvas.width, canvas.height, thumbs);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
      unsubReady();
    };
  }, [width, height, assetsById]);

  const toggle = () => {
    ensureAudio(); // AudioContext must be created from the user gesture that starts playback
    useEditor.getState().togglePlay();
  };

  return (
    <section className={cn('glass flex min-h-0 flex-col overflow-hidden rounded-2xl', className)}>
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
        <div className="flex items-center gap-2">
          <Clapperboard className="h-4 w-4 text-brand-300" />
          <h2 className="font-display text-xs font-semibold tracking-wide text-mist-100 uppercase">{s.preview}</h2>
        </div>
        <Badge tone="accent" className="font-mono">
          {f('resolution', { w: width, h: height, fps: doc.fps })}
        </Badge>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center bg-ink-950/70 p-3">
        <canvas ref={canvasRef} width={width} height={height} className="block max-h-full max-w-full rounded-lg shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)]" />
        {!hasClips && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
            <Clapperboard className="h-8 w-8 text-mist-500" />
            <p className="text-sm font-medium text-mist-200">{s.emptyPreview}</p>
            <p className="max-w-xs text-xs text-mist-500">{s.emptyPreviewHint}</p>
          </div>
        )}
        {exporting && <div className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-danger-400/40" />}
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-white/[0.06] px-3 py-2">
        <div className="flex items-center gap-1">
          <Button size="iconSm" variant="ghost" icon={<SkipBack />} title={s.goToStart} onClick={() => useEditor.getState().setPlayhead(0)} disabled={exporting} />
          <Button size="icon" variant="primary" icon={playing ? <Pause /> : <Play />} title={playing ? s.pause : s.play} aria-label={playing ? s.pause : s.play} className="h-9 w-9" onClick={toggle} disabled={exporting} />
          <Button size="iconSm" variant="ghost" icon={<SkipForward />} title={s.goToEnd} onClick={() => useEditor.getState().setPlayhead(useEditor.getState().doc.duration)} disabled={exporting} />
        </div>
        <TimeDisplay />
      </footer>
      <div aria-hidden className="pointer-events-none fixed start-0 top-0 -z-10 h-px w-px overflow-hidden opacity-[0.01]">
        {mediaClips.map((clip) => (
          <MediaNode key={clip.id} clip={clip} src={clip.assetId ? assetsById[clip.assetId]?.url : undefined} />
        ))}
      </div>
    </section>
  );
}
