import type { Asset } from '@/lib/types';
import type { AspectId, Clip, ClipType, FilterId, Grade, Keyframes, TextStyle, TimelineProject, Track, TrackKind, TransitionId } from './types';

/** Internal canvas resolution per aspect ratio. */
export const ASPECT_SIZE: Record<AspectId, { width: number; height: number }> = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1080, height: 1080 },
};
export const ASPECT_CHOICES: AspectId[] = ['16:9', '9:16', '1:1'];
export const FPS_CHOICES = [24, 30, 60];

export const MIN_CLIP_DURATION = 0.1;
export const MIN_SOURCE_OFFSET = 0.05;
export const SNAP_STEP = 0.1;
export const MIN_TIMELINE_LENGTH = 10;
export const HISTORY_LIMIT = 50;
export const SPEED_MIN = 0.25;
export const SPEED_MAX = 3;
export const DEFAULT_IMAGE_DURATION = 4;
export const DEFAULT_MEDIA_DURATION = 5;
export const DEFAULT_TRANSITION_DURATION = 0.5;

export const FILTERS: FilterId[] = ['none', 'warm', 'cool', 'noir', 'vivid', 'dreamy', 'mono', 'sepia', 'contrast'];
export const TRANSITIONS: TransitionId[] = ['none', 'fade', 'slide', 'zoom'];

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
export const round1 = (n: number) => Math.round(n * 10) / 10;
export const round3 = (n: number) => Math.round(n * 1000) / 1000;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function easeInOut(p: number): number {
  const t = clamp(p, 0, 1);
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export const clone = <T>(v: T): T => (typeof structuredClone === 'function' ? structuredClone(v) : (JSON.parse(JSON.stringify(v)) as T));

export const uid = (prefix = 'id') => `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

export const clipEnd = (c: Clip) => c.start + c.duration;

/** Length of the timeline: the latest clip end (never shorter than MIN_TIMELINE_LENGTH). */
export function projectDuration(tracks: Track[]): number {
  let end = MIN_TIMELINE_LENGTH;
  for (const t of tracks) for (const c of t.clips) if (clipEnd(c) > end) end = clipEnd(c);
  return round3(end);
}

export function trackLabel(kind: TrackKind, index: number): string {
  return `${kind === 'video' ? 'V' : kind === 'audio' ? 'A' : 'T'}${index}`;
}

export function nextTrackName(tracks: Track[], kind: TrackKind): string {
  const count = tracks.filter((t) => t.kind === kind).length;
  let label = trackLabel(kind, count + 1);
  while (tracks.some((t) => t.name === label)) label = trackLabel(kind, Number(label.slice(1)) + 1);
  return label;
}

export function createTrack(kind: TrackKind, name: string, muted = false): Track {
  return { id: uid('track'), kind, name, muted, clips: [] };
}

const DEFAULT_GRADE: Grade = { brightness: 1, contrast: 1, saturation: 1, hue: 0 };

export function defaultKeyframes(): Keyframes {
  return {};
}

export function createClip(type: ClipType, start: number, duration: number, extra: Partial<Clip> = {}): Clip {
  return {
    id: uid('clip'),
    trackId: '',
    type,
    start: Math.max(0, start),
    duration: Math.max(MIN_CLIP_DURATION, duration),
    inPoint: 0,
    speed: 1,
    volume: 1,
    muted: false,
    transition: 'none',
    transitionDuration: DEFAULT_TRANSITION_DURATION,
    filter: 'none',
    grade: { ...DEFAULT_GRADE },
    opacity: 1,
    keyframes: defaultKeyframes(),
    ...extra,
  };
}

export function defaultProject(name: string): TimelineProject {
  return { name, aspect: '16:9', fps: 30, tracks: [], duration: MIN_TIMELINE_LENGTH };
}

/** Builds a clip for a library asset; images get a fixed default duration, media use `asset.duration ?? 5`. */
export function clipFromAsset(asset: Asset, start: number): Clip | null {
  if (asset.kind === 'video') {
    const duration = asset.duration ?? DEFAULT_MEDIA_DURATION;
    return createClip('video', start, duration, { assetId: asset.id, name: asset.name, sourceDuration: asset.duration ?? null });
  }
  if (asset.kind === 'image') return createClip('image', start, DEFAULT_IMAGE_DURATION, { assetId: asset.id, name: asset.name, sourceDuration: null });
  if (asset.kind === 'audio') {
    const duration = asset.duration ?? DEFAULT_MEDIA_DURATION;
    return createClip('audio', start, duration, { assetId: asset.id, name: asset.name, sourceDuration: asset.duration ?? null });
  }
  return null;
}

export const HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function isHexColor(v: string): boolean {
  return HEX_COLOR.test(v.trim());
}

export function textClip(start: number, content: string, style: 'title' | 'subtitle'): Clip {
  const text = style === 'subtitle' ? { content, fontSize: 44, color: '#ffffff', background: 'rgba(0,0,0,0.62)', x: 0.5, y: 0.9, font: 'Inter, Tajawal, "Noto Kufi Arabic", sans-serif' } : { content, fontSize: 72, color: '#ffffff', background: 'transparent', x: 0.5, y: 0.5, font: '"Space Grotesk", Inter, "Noto Kufi Arabic", sans-serif' };
  return createClip('text', start, 3, { text, name: content });
}

/** Which assets a track kind can hold (images live on video tracks). */
export function trackAccepts(kind: TrackKind, assetKind: Asset['kind'] | ClipType): boolean {
  if (kind === 'video') return assetKind === 'video' || assetKind === 'image';
  if (kind === 'audio') return assetKind === 'audio';
  return false;
}

export function findClip(tracks: Track[], id: string | null): { clip: Clip; track: Track } | null {
  if (!id) return null;
  for (const track of tracks) {
    const clip = track.clips.find((c) => c.id === id);
    if (clip) return { clip, track };
  }
  return null;
}

/** Snaps `value` to the nearest target (clip edges, playhead, 0) when within `threshold` seconds. */
export function snapToTargets(value: number, targets: number[], threshold: number): number {
  let best = value;
  let bestDist = Math.abs(threshold);
  for (const t of targets) {
    const d = Math.abs(t - value);
    if (d < bestDist) {
      bestDist = d;
      best = t;
    }
  }
  return best;
}

export function snapToGrid(value: number, step: number, threshold: number): number {
  const g = Math.round(value / step) * step;
  return Math.abs(g - value) <= threshold ? g : value;
}

/** Neighbours of a clip on its own track (sorted by start). */
export function clipBounds(track: Track, clip: Clip): { lower: number; upper: number } {
  let lower = 0;
  let upper = Infinity;
  for (const c of track.clips) {
    if (c.id === clip.id) continue;
    const end = clipEnd(c);
    if (end <= clip.start + 1e-6 && end > lower) lower = end;
    if (c.start >= clipEnd(clip) - 1e-6 && c.start < upper) upper = c.start;
  }
  return { lower, upper };
}

/** Places `clip` so it never overlaps: keeps `start` when free, otherwise pushes it after the last clip. */
export function resolveFreeStart(track: Track, clip: Clip, start: number): number {
  const s = Math.max(0, round3(start));
  const dur = clip.duration;
  const clash = track.clips.some((c) => c.id !== clip.id && s < clipEnd(c) - 1e-6 && s + dur > c.start + 1e-6);
  if (!clash) return s;
  let end = 0;
  for (const c of track.clips) if (clipEnd(c) > end) end = clipEnd(c);
  return round3(end);
}

/** CSS filter chain for the canvas: grading + preset. */
export function filterCss(grade: Grade, filter: FilterId): string {
  const g = `brightness(${grade.brightness}) contrast(${grade.contrast}) saturate(${grade.saturation}) hue-rotate(${grade.hue}deg)`;
  const preset = FILTER_CSS[filter];
  return preset ? `${g} ${preset}` : g;
}

export const FILTER_CSS: Record<FilterId, string> = {
  none: '',
  warm: 'sepia(0.28) saturate(1.35) hue-rotate(-12deg)',
  cool: 'hue-rotate(14deg) saturate(1.12) brightness(1.05)',
  noir: 'grayscale(1) contrast(1.45) brightness(0.92)',
  vivid: 'saturate(1.8) contrast(1.15)',
  dreamy: 'sepia(0.2) saturate(1.15) brightness(1.1) blur(0.6px)',
  mono: 'grayscale(1)',
  sepia: 'sepia(0.85) contrast(0.9) brightness(1.02)',
  contrast: 'contrast(1.5) saturate(0.85)',
};

/** `mm:ss.d` — the editor's main time display. */
export function formatTime(sec: number, tenths = true): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  const whole = Math.floor(rest).toString().padStart(2, '0');
  const d = Math.floor((rest - Math.floor(rest)) * 10);
  return `${m.toString().padStart(2, '0')}:${whole}${tenths ? `.${d}` : ''}`;
}

/** `m:ss` for compact labels (ruler, clip badges). */
export function formatShort(sec: number): string {
  const s = Math.max(0, Math.round(sec * 10) / 10);
  const m = Math.floor(s / 60);
  const rest = (s - m * 60).toFixed(1);
  return m > 0 ? `${m}:${rest.padStart(4, '0')}` : `${rest}s`;
}

/* ─── validation of persisted data (autosave draft / project.data) ─────────── */

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown, def: number, min = -Infinity, max = Infinity) => (isNum(v) ? clamp(v, min, max) : def);
const str = (v: unknown, def = '') => (typeof v === 'string' ? v : def);
const pair = (v: unknown): [number, number] | undefined => (Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]) ? [v[0], v[1]] : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : def);

function normalizeText(v: unknown): TextStyle | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const t = v as Record<string, unknown>;
  const color = str(t.color);
  const bg = str(t.background);
  return {
    content: str(t.content),
    fontSize: num(t.fontSize, 64, 8, 600),
    color: isHexColor(color) ? color : '#ffffff',
    background: bg === 'transparent' || /^(#[0-9a-f]{3,8}|rgba?\(|hsla?\()/i.test(bg) ? bg : 'transparent',
    x: num(t.x, 0.5, 0, 1),
    y: num(t.y, 0.5, 0, 1),
    font: str(t.font, 'Inter, Tajawal, "Noto Kufi Arabic", sans-serif'),
  };
}

function normalizeClip(v: unknown, kind: TrackKind): Clip | null {
  if (!v || typeof v !== 'object') return null;
  const c = v as Record<string, unknown>;
  const type = oneOf(c.type, ['video', 'image', 'audio', 'text'] as const, kind === 'audio' ? 'audio' : kind === 'text' ? 'text' : 'video');
  if (!trackAccepts(kind, type)) return null;
  const start = num(c.start, 0, 0);
  const duration = num(c.duration, DEFAULT_MEDIA_DURATION, MIN_CLIP_DURATION);
  const text = normalizeText(c.text);
  return {
    id: str(c.id) || uid('clip'),
    trackId: str(c.trackId),
    assetId: typeof c.assetId === 'string' && c.assetId ? c.assetId : undefined,
    type,
    start,
    duration,
    inPoint: num(c.inPoint, 0, 0),
    speed: num(c.speed, 1, SPEED_MIN, SPEED_MAX),
    volume: num(c.volume, 1, 0, 1),
    muted: Boolean(c.muted),
    transition: oneOf(c.transition, TRANSITIONS, 'none'),
    transitionDuration: num(c.transitionDuration, DEFAULT_TRANSITION_DURATION, 0.05, 5),
    filter: oneOf(c.filter, FILTERS, 'none'),
    grade: {
      brightness: num((c.grade as Record<string, unknown> | undefined)?.brightness, 1, 0, 2),
      contrast: num((c.grade as Record<string, unknown> | undefined)?.contrast, 1, 0, 2),
      saturation: num((c.grade as Record<string, unknown> | undefined)?.saturation, 1, 0, 2),
      hue: num((c.grade as Record<string, unknown> | undefined)?.hue, 0, -180, 180),
    },
    opacity: num(c.opacity, 1, 0, 1),
    keyframes: {
      opacity: pair((c.keyframes as Record<string, unknown> | undefined)?.opacity),
      scale: pair((c.keyframes as Record<string, unknown> | undefined)?.scale),
      x: pair((c.keyframes as Record<string, unknown> | undefined)?.x),
      y: pair((c.keyframes as Record<string, unknown> | undefined)?.y),
    },
    text,
    name: typeof c.name === 'string' ? c.name : undefined,
    sourceDuration: isNum(c.sourceDuration) ? c.sourceDuration : null,
  };
}

/** Parses unknown persisted data into a valid `TimelineProject` (null when the shape is not a project). */
export function normalizeProject(raw: unknown, fallbackName: string): TimelineProject | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.tracks)) return null;
  const tracks: Track[] = [];
  for (const tr of r.tracks) {
    if (!tr || typeof tr !== 'object') continue;
    const t = tr as Record<string, unknown>;
    const kind = oneOf<TrackKind>(t.kind, ['video', 'audio', 'text'] as const, 'video');
    const clips: Clip[] = [];
    for (const c of Array.isArray(t.clips) ? t.clips : []) {
      const n = normalizeClip(c, kind);
      if (n) clips.push(n);
    }
    clips.sort((a, b) => a.start - b.start);
    tracks.push({ id: str(t.id) || uid('track'), kind, name: str(t.name, trackLabel(kind, tracks.length + 1)), muted: Boolean(t.muted), clips });
  }
  const aspect = oneOf<AspectId>(r.aspect, ASPECT_CHOICES, '16:9');
  const fpsRaw = num(r.fps, 30, 1, 120);
  const fps = FPS_CHOICES.includes(fpsRaw) ? fpsRaw : 30;
  return { name: str(r.name, fallbackName) || fallbackName, aspect, fps, tracks, duration: projectDuration(tracks) };
}
