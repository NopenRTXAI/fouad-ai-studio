'use client';
/**
 * Zustand store for the Video Editor: the document (tracks/clips) with an undo/redo
 * history stack (cap 50), playhead/playing, zoom (px per second) and the selection.
 * Every document mutation goes through `commit()` which snapshots the previous doc.
 */
import { create } from 'zustand';
import type { Asset } from '@/lib/types';
import {
  HISTORY_LIMIT,
  MIN_CLIP_DURATION,
  clipEnd,
  clipFromAsset,
  clone,
  createTrack,
  findClip,
  nextTrackName,
  normalizeProject,
  projectDuration,
  resolveFreeStart,
  round3,
  textClip,
  trackAccepts,
  uid,
} from './model';
import type { AspectId, Clip, SrtCue, TimelineProject, Track, TrackKind } from './types';

export const MIN_ZOOM = 8;
export const MAX_ZOOM = 600;
export const DEFAULT_ZOOM = 60;
const COALESCE_WINDOW_MS = 1200;

interface Coalesce {
  key: string | null;
  at: number;
}

export interface PlaceResult {
  clipId: string;
  trackId: string;
  /** True when the requested slot was occupied and the clip was pushed after the last clip. */
  pushed: boolean;
}

export interface EditorState {
  doc: TimelineProject;
  playhead: number;
  playing: boolean;
  /** Wall-clock anchor so playback advances in real time. */
  anchor: { wall: number; head: number } | null;
  pxPerSec: number;
  selectedClipId: string | null;
  past: TimelineProject[];
  future: TimelineProject[];
  exporting: boolean;
  _coalesce: Coalesce | null;

  // playback
  tick: (now: number) => void;
  setPlayhead: (t: number) => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  // view / selection
  setZoom: (px: number) => void;
  zoomBy: (factor: number) => void;
  select: (id: string | null) => void;
  // document
  loadProject: (doc: unknown, fallbackName?: string) => boolean;
  newProject: (name: string) => void;
  setName: (name: string) => void;
  setAspect: (a: AspectId) => void;
  setFps: (fps: number) => void;
  addTrack: (kind: TrackKind, name?: string) => string;
  removeTrack: (trackId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  renameTrack: (trackId: string, name: string) => void;
  insertClip: (clip: Clip) => boolean;
  placeAsset: (asset: Asset, trackId: string | null, at: number) => PlaceResult | null;
  updateClip: (id: string, patch: Partial<Clip>, coalesce?: string) => void;
  removeClip: (id: string) => void;
  removeSelected: () => boolean;
  moveClip: (id: string, start: number) => void;
  trimClip: (id: string, edge: 'start' | 'end', value: number) => void;
  splitAtPlayhead: () => number;
  duplicateClip: (id?: string | null) => string | null;
  addTextClip: (style: 'title' | 'subtitle', content: string) => string | null;
  importSubtitles: (cues: SrtCue[], trackName: string) => number;
  undo: () => void;
  redo: () => void;
  setExporting: (v: boolean) => void;
}

type Set = (partial: Partial<EditorState> | ((s: EditorState) => Partial<EditorState>)) => void;

/** Applies `fn` to the document and records history (coalescing rapid edits that share a key). */
function commit(set: Set, s: EditorState, fn: (doc: TimelineProject) => TimelineProject, coalesce?: string): boolean {
  const next = fn(s.doc);
  if (next === s.doc) return false;
  const now = Date.now();
  const c = s._coalesce;
  const same = !!coalesce && !!c && c.key === coalesce && now - c.at < COALESCE_WINDOW_MS;
  // Cap 50: when full, the oldest entry is dropped
  const past = same ? s.past : s.past.length >= HISTORY_LIMIT ? [...s.past.slice(1), clone(s.doc)] : [...s.past, clone(s.doc)];
  const selectedStillThere = s.selectedClipId ? findClip(next.tracks, s.selectedClipId) !== null : false;
  set({
    doc: { ...next, duration: projectDuration(next.tracks) },
    past,
    future: [],
    selectedClipId: selectedStillThere ? s.selectedClipId : null,
    _coalesce: coalesce ? { key: coalesce, at: now } : null,
  });
  return true;
}

function withTrack(doc: TimelineProject, trackId: string, fn: (t: Track) => Track): TimelineProject {
  let changed = false;
  const tracks = doc.tracks.map((t) => {
    if (t.id !== trackId) return t;
    const n = fn(t);
    if (n !== t) changed = true;
    return n;
  });
  return changed ? { ...doc, tracks } : doc;
}

function withClip(doc: TimelineProject, id: string, fn: (c: Clip) => Clip): TimelineProject {
  const found = findClip(doc.tracks, id);
  if (!found) return doc;
  return withTrack(doc, found.track.id, (t) => {
    let changed = false;
    const clips = t.clips.map((c) => {
      if (c.id !== id) return c;
      const n = fn(c);
      if (n !== c) changed = true;
      return n;
    });
    return changed ? { ...t, clips } : t;
  });
}

/** Free horizontal range [lower, upper) a clip may occupy on its own track (neighbours, 0). */
function bounds(track: Track, clip: Clip): { lower: number; upper: number } {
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

const overlaps = (aStart: number, aEnd: number, b: Clip) => aStart < clipEnd(b) - 1e-6 && aEnd > b.start + 1e-6;

/** Inserts on an existing track (pushing to the end when the slot is taken). */
function insertAt(tracks: Track[], trackId: string, clip: Clip): { tracks: Track[]; pushed: boolean } {
  let pushed = false;
  const next = tracks.map((t) => {
    if (t.id !== trackId) return t;
    const start = resolveFreeStart(t, clip, clip.start);
    pushed = pushed || Math.abs(start - round3(clip.start)) > 1e-6;
    return { ...t, clips: [...t.clips, { ...clip, trackId: t.id, start }].sort((a, b) => a.start - b.start) };
  });
  return { tracks: next, pushed };
}

export const useEditor = create<EditorState>()((set, get) => {
  const commitFn = (fn: (doc: TimelineProject) => TimelineProject, coalesce?: string) => commit(set, get(), fn, coalesce);

  return {
    doc: { name: '', aspect: '16:9', fps: 30, tracks: [], duration: 10 },
    playhead: 0,
    playing: false,
    anchor: null,
    pxPerSec: DEFAULT_ZOOM,
    selectedClipId: null,
    past: [],
    future: [],
    exporting: false,
    _coalesce: null,

    tick: (now) => {
      const s = get();
      if (!s.playing || !s.anchor) return;
      const t = s.anchor.head + (now - s.anchor.wall) / 1000;
      if (t >= s.doc.duration) set({ playhead: s.doc.duration, playing: false, anchor: null });
      else set({ playhead: t });
    },
    setPlayhead: (t) => {
      const s = get();
      const playhead = Math.max(0, Math.min(s.doc.duration, Number.isFinite(t) ? t : 0));
      set({ playhead, anchor: s.playing ? { wall: performance.now(), head: playhead } : null });
    },
    play: () => {
      const s = get();
      const head = s.playhead >= s.doc.duration - 0.01 ? 0 : s.playhead;
      set({ playing: true, playhead: head, anchor: { wall: performance.now(), head } });
    },
    pause: () => set({ playing: false, anchor: null }),
    togglePlay: () => {
      if (get().playing) get().pause();
      else get().play();
    },

    setZoom: (px) => set({ pxPerSec: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, px)) }),
    zoomBy: (factor) => set((s) => ({ pxPerSec: Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(s.pxPerSec * factor))) })),
    select: (id) => set({ selectedClipId: id && findClip(get().doc.tracks, id) ? id : null }),

    loadProject: (raw, fallbackName) => {
      const normalized = normalizeProject(raw, fallbackName ?? '');
      if (!normalized) return false;
      set({ doc: normalized, past: [], future: [], playhead: 0, playing: false, anchor: null, selectedClipId: null, _coalesce: null });
      return true;
    },
    newProject: (name) => {
      const s = get();
      set({ doc: { name, aspect: s.doc.aspect, fps: s.doc.fps, tracks: [], duration: 10 }, past: [], future: [], playhead: 0, playing: false, anchor: null, selectedClipId: null, _coalesce: null });
    },
    setName: (name) => commitFn((d) => ({ ...d, name: name.slice(0, 120) })),
    setAspect: (aspect) => commitFn((d) => ({ ...d, aspect })),
    setFps: (fps) => commitFn((d) => ({ ...d, fps })),

    addTrack: (kind, name) => {
      const s = get();
      const track = createTrack(kind, name ?? nextTrackName(s.doc.tracks, kind));
      commit(set, s, (d) => ({ ...d, tracks: [...d.tracks, track] }));
      return track.id;
    },
    removeTrack: (trackId) => commitFn((d) => ({ ...d, tracks: d.tracks.filter((t) => t.id !== trackId) })),
    toggleTrackMute: (trackId) => commitFn((d) => withTrack(d, trackId, (t) => ({ ...t, muted: !t.muted }))),
    renameTrack: (trackId, name) => commitFn((d) => withTrack(d, trackId, (t) => ({ ...t, name: name.trim().slice(0, 40) || t.name }))),

    insertClip: (clip) => {
      const s = get();
      const track = s.doc.tracks.find((t) => t.id === clip.trackId);
      if (!track || !trackAccepts(track.kind, clip.type)) return false;
      const { tracks, pushed } = insertAt(s.doc.tracks, track.id, clip);
      commit(set, s, (d) => ({ ...d, tracks }));
      set({ selectedClipId: clip.id, playhead: round3(clip.start) });
      return pushed;
    },

    placeAsset: (asset, trackId, at) => {
      const s = get();
      const base = clipFromAsset(asset, at);
      if (!base) return null;
      let track: Track;
      if (trackId) {
        const found = s.doc.tracks.find((t) => t.id === trackId);
        if (!found || !trackAccepts(found.kind, asset.kind)) return null;
        track = found;
      } else {
        // First compatible track with a free slot at `at`; otherwise the first compatible track (created when needed).
        const free = s.doc.tracks.find((t) => trackAccepts(t.kind, asset.kind) && !t.clips.some((c) => overlaps(at, at + base.duration, c)));
        if (free) track = free;
        else {
          const kind: TrackKind = asset.kind === 'audio' ? 'audio' : 'video';
          track = s.doc.tracks.find((t) => t.kind === kind) ?? createTrack(kind, nextTrackName(s.doc.tracks, kind));
        }
      }
      const clip: Clip = { ...base, trackId: track.id };
      const exists = s.doc.tracks.some((t) => t.id === track.id);
      let tracks: Track[];
      let pushed = false;
      if (exists) ({ tracks, pushed } = insertAt(s.doc.tracks, track.id, clip));
      else tracks = [...s.doc.tracks, { ...track, clips: [clip] }];
      commit(set, s, (d) => ({ ...d, tracks }));
      set({ selectedClipId: clip.id, playhead: round3(clip.start) });
      return { clipId: clip.id, trackId: track.id, pushed };
    },

    updateClip: (id, patch, coalesce) => commitFn((d) => withClip(d, id, (c) => ({ ...c, ...patch })), coalesce),

    removeClip: (id) =>
      commitFn((d) => {
        if (!findClip(d.tracks, id)) return d;
        return { ...d, tracks: d.tracks.map((t) => (t.clips.some((c) => c.id === id) ? { ...t, clips: t.clips.filter((c) => c.id !== id) } : t)) };
      }),
    removeSelected: () => {
      const s = get();
      if (!s.selectedClipId) return false;
      s.removeClip(s.selectedClipId);
      return true;
    },

    moveClip: (id, start) => {
      const s = get();
      const found = findClip(s.doc.tracks, id);
      if (!found) return;
      const { clip, track } = found;
      const { lower, upper } = bounds(track, clip);
      const target = Math.max(0, round3(Math.min(Math.max(start, lower), Math.min(upper - clip.duration, Infinity))));
      if (Math.abs(target - clip.start) < 1e-6) return;
      commit(set, s, (d) => withClip(d, id, (c) => ({ ...c, start: target })), `move:${id}`);
    },

    trimClip: (id, edge, value) => {
      const s = get();
      const found = findClip(s.doc.tracks, id);
      if (!found) return;
      const { clip, track } = found;
      const { lower, upper } = bounds(track, clip);
      const isMedia = clip.type === 'video' || clip.type === 'audio';
      if (edge === 'start') {
        // Moving the left edge by Δ advances the source offset by Δ × speed; it may never go below 0.
        const sourceLimit = isMedia ? clip.start - clip.inPoint / clip.speed : -Infinity;
        const newStart = Math.round(Math.min(Math.max(value, lower, sourceLimit), clipEnd(clip) - MIN_CLIP_DURATION) * 1000) / 1000;
        const delta = newStart - clip.start;
        if (Math.abs(delta) < 1e-6) return;
        commit(set, s, (d) => withClip(d, id, (c) => ({ ...c, start: newStart, duration: Math.max(MIN_CLIP_DURATION, round3(c.duration - delta)), inPoint: isMedia ? Math.max(0, round3(c.inPoint + delta * c.speed)) : c.inPoint })), `trim:${id}`);
      } else {
        const maxSource = isMedia && clip.sourceDuration ? (clip.sourceDuration - clip.inPoint) / clip.speed : Infinity;
        const newEnd = Math.round(Math.min(Math.max(value, clip.start + MIN_CLIP_DURATION), upper, clip.start + maxSource) * 1000) / 1000;
        const duration = round3(newEnd - clip.start);
        if (Math.abs(duration - clip.duration) < 1e-6) return;
        commit(set, s, (d) => withClip(d, id, (c) => ({ ...c, duration: Math.max(MIN_CLIP_DURATION, duration) })), `trim:${id}`);
      }
    },

    /** Splits the selected clip (or every clip under the playhead when nothing is selected). Returns the number of splits. */
    splitAtPlayhead: () => {
      const s = get();
      const t = s.playhead;
      const inside = (c: Clip) => t > c.start + MIN_CLIP_DURATION && t < clipEnd(c) - MIN_CLIP_DURATION;
      const selected = s.selectedClipId ? findClip(s.doc.tracks, s.selectedClipId) : null;
      let targets: Clip[];
      if (selected) {
        if (!inside(selected.clip)) return 0;
        targets = [selected.clip];
      } else {
        targets = s.doc.tracks.flatMap((tr) => tr.clips.filter(inside));
        if (!targets.length) return 0;
      }
      const ids = new Map<string, string>();
      for (const c of targets) ids.set(c.id, uid('clip'));
      commit(set, s, (d) => ({
        ...d,
        tracks: d.tracks.map((tr) => {
          if (!tr.clips.some((c) => ids.has(c.id))) return tr;
          const clips: Clip[] = [];
          for (const c of tr.clips) {
            const rightId = ids.get(c.id);
            if (!rightId) {
              clips.push(c);
              continue;
            }
            const cut = round3(t - c.start);
            const media = c.type === 'video' || c.type === 'audio';
            clips.push({ ...clone(c), duration: cut }, { ...clone(c), id: rightId, start: round3(t), duration: round3(c.duration - cut), inPoint: media ? round3(c.inPoint + cut * c.speed) : c.inPoint });
          }
          return { ...tr, clips };
        }),
      }));
      if (targets.length === 1) set({ selectedClipId: ids.get(targets[0].id) ?? null });
      return targets.length;
    },

    duplicateClip: (id) => {
      const s = get();
      const target = id ?? s.selectedClipId;
      const found = target ? findClip(s.doc.tracks, target) : null;
      if (!found) return null;
      const copy: Clip = { ...clone(found.clip), id: uid('clip'), start: round3(clipEnd(found.clip)) };
      const { tracks } = insertAt(s.doc.tracks, found.track.id, copy);
      commit(set, s, (d) => ({ ...d, tracks }));
      set({ selectedClipId: copy.id });
      return copy.id;
    },

    addTextClip: (style, content) => {
      const s = get();
      const base = textClip(s.playhead, content, style);
      const existing = s.doc.tracks.find((t) => t.kind === 'text');
      const track = existing ?? createTrack('text', nextTrackName(s.doc.tracks, 'text'));
      const clip: Clip = { ...base, trackId: track.id };
      let tracks: Track[];
      if (existing) ({ tracks } = insertAt(s.doc.tracks, track.id, clip));
      else tracks = [...s.doc.tracks, { ...track, clips: [clip] }];
      commit(set, s, (d) => ({ ...d, tracks }));
      set({ selectedClipId: clip.id });
      return clip.id;
    },

    importSubtitles: (cues, trackName) => {
      const s = get();
      if (!cues.length) return 0;
      const clash = (t: Track) => cues.some((q) => t.clips.some((c) => overlaps(q.start, q.end, c)));
      const existing = s.doc.tracks.find((t) => t.kind === 'text' && !clash(t));
      const track = existing ?? createTrack('text', s.doc.tracks.some((t) => t.name === trackName) ? nextTrackName(s.doc.tracks, 'text') : trackName);
      const clips: Clip[] = cues.map((q) => ({ ...textClip(q.start, q.text, 'subtitle'), trackId: track.id, duration: Math.max(MIN_CLIP_DURATION, round3(q.end - q.start)) }));
      const tracks = existing ? s.doc.tracks.map((t) => (t.id === track.id ? { ...t, clips: [...t.clips, ...clips].sort((a, b) => a.start - b.start) } : t)) : [...s.doc.tracks, { ...track, clips }];
      commit(set, s, (d) => ({ ...d, tracks }));
      return cues.length;
    },

    undo: () => {
      const s = get();
      if (!s.past.length) return;
      const prev = s.past[s.past.length - 1];
      set({ doc: prev, past: s.past.slice(0, -1), future: [clone(s.doc), ...s.future].slice(0, HISTORY_LIMIT), selectedClipId: s.selectedClipId && findClip(prev.tracks, s.selectedClipId) ? s.selectedClipId : null, _coalesce: null, playhead: Math.min(s.playhead, prev.duration) });
    },
    redo: () => {
      const s = get();
      if (!s.future.length) return;
      const next = s.future[0];
      set({ doc: next, future: s.future.slice(1), past: [...s.past, clone(s.doc)].slice(-HISTORY_LIMIT), selectedClipId: s.selectedClipId && findClip(next.tracks, s.selectedClipId) ? s.selectedClipId : null, _coalesce: null, playhead: Math.min(s.playhead, next.duration) });
    },
    setExporting: (v) => set({ exporting: v }),
  };
});

export type EditorStore = typeof useEditor;
