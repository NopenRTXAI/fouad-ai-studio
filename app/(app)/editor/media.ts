'use client';
/**
 * Client-only media services shared by the Preview, the Timeline and the exporter:
 *  - a registry of the hidden <video>/<img>/<audio> elements (keyed by clip id)
 *  - a lazily created AudioContext that routes every media element through a gain → master chain
 *  - a "frame ready" event so the canvas redraws after async seeks/loads
 *  - small thumbnails extracted from video elements for the timeline clip blocks
 */
import { useCallback, useSyncExternalStore } from 'react';

export type Media = HTMLVideoElement | HTMLImageElement | HTMLAudioElement;
const isMediaElement = (el: Media | undefined): el is HTMLVideoElement | HTMLAudioElement =>
  !!el && (el instanceof HTMLVideoElement || el instanceof HTMLAudioElement);

/* ─── registry ─────────────────────────────────────────────────────────────── */

const registry = new Map<string, Media>();
const readyListeners = new Set<() => void>();

/** Call whenever a media element produced a new frame (loadeddata, seeked, …) so canvases redraw. */
export function markFrameReady() {
  for (const l of readyListeners) l();
}
export function onFrameReady(cb: () => void): () => void {
  readyListeners.add(cb);
  return () => {
    readyListeners.delete(cb);
  };
}
export function registerMedia(id: string, el: Media) {
  registry.set(id, el);
  if (isMediaElement(el)) attachAudio(el);
}
export function unregisterMedia(id: string, el: Media) {
  if (registry.get(id) === el) registry.delete(id);
  if (isMediaElement(el)) detachAudio(el);
}
export function getMedia(id: string): Media | undefined {
  return registry.get(id);
}
/** Registry entries as [clipId, element] pairs. */
export function mediaEntries(): [string, Media][] {
  return Array.from(registry.entries());
}

/* ─── audio engine ──────────────────────────────────────────────────────────── */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let exportTap: MediaStreamAudioDestinationNode | null = null;

interface Chain {
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  lastGain: number;
}
const chains = new WeakMap<HTMLVideoElement | HTMLAudioElement, Chain>();

export function audioContext(): AudioContext | null {
  return ctx;
}

/** Creates the AudioContext on first use (call from a user gesture) and connects every registered element. */
export function ensureAudio(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctor = typeof AudioContext !== 'undefined' ? AudioContext : (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      for (const [, el] of mediaEntries()) if (isMediaElement(el)) attachAudio(el);
    }
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    return ctx;
  } catch {
    return ctx;
  }
}

/** `createMediaElementSource` may only be called once per element — the chain is kept in a WeakMap. */
function attachAudio(el: HTMLVideoElement | HTMLAudioElement) {
  if (!ctx || !master) return;
  try {
    let chain = chains.get(el);
    if (!chain) {
      const source = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      chain = { source, gain, lastGain: -1 };
      chains.set(el, chain);
    }
    chain.source.connect(chain.gain);
    chain.gain.connect(master);
  } catch {
    /* element already bound to another context or unsupported — falls back to direct output */
  }
}

function detachAudio(el: HTMLVideoElement | HTMLAudioElement) {
  const chain = chains.get(el);
  if (!chain) return;
  try {
    chain.source.disconnect();
    chain.gain.disconnect();
  } catch {
    /* already disconnected */
  }
  chain.lastGain = -1;
}

export function setMediaGain(el: HTMLVideoElement | HTMLAudioElement, value: number) {
  if (!ctx) return;
  const chain = chains.get(el);
  if (!chain) return;
  const v = Math.max(0, Math.min(1.5, value));
  if (Math.abs(v - chain.lastGain) < 0.005) return;
  chain.lastGain = v;
  chain.gain.gain.setTargetAtTime(v, ctx.currentTime, 0.015);
}

/** During export, master also feeds a MediaStream destination whose track joins the recording. */
export function startExportTap(): MediaStream | null {
  if (!ctx || !master) return null;
  stopExportTap();
  exportTap = ctx.createMediaStreamDestination();
  master.connect(exportTap); // clip gains already feed master — a second path would double the level
  return exportTap.stream;
}

export function stopExportTap() {
  if (!exportTap) return;
  try {
    master?.disconnect(exportTap);
  } catch {
    /* ignore */
  }
  exportTap = null;
}

/* ─── thumbnails ────────────────────────────────────────────────────────────── */

const thumbnails = new Map<string, string>();
const thumbListeners = new Set<() => void>();

export function setThumbnail(assetId: string, dataUrl: string) {
  if (thumbnails.get(assetId) === dataUrl) return;
  thumbnails.set(assetId, dataUrl);
  for (const l of thumbListeners) l();
}

function subscribeThumbs(cb: () => void) {
  thumbListeners.add(cb);
  return () => {
    thumbListeners.delete(cb);
  };
}

/** Data-URL thumbnail for a video asset (undefined until the preview has decoded a frame). */
export function useThumbnail(assetId: string | undefined): string | undefined {
  const get = useCallback(() => (assetId ? thumbnails.get(assetId) : undefined), [assetId]);
  return useSyncExternalStore(subscribeThumbs, get, get);
}

/** Renders a 96×54 JPEG thumbnail from a video element. */
export function captureThumbnail(el: HTMLVideoElement): string | null {
  try {
    if (el.videoWidth === 0 || el.videoHeight === 0) return null;
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 54;
    const g = c.getContext('2d');
    if (!g) return null;
    const scale = Math.max(96 / el.videoWidth, 54 / el.videoHeight);
    const w = el.videoWidth * scale;
    const h = el.videoHeight * scale;
    g.drawImage(el, (96 - w) / 2, (54 - h) / 2, w, h);
    return c.toDataURL('image/jpeg', 0.7);
  } catch {
    return null;
  }
}
