'use client';
/**
 * Export: plays the timeline in real time from 0 while a MediaRecorder captures
 * `canvas.captureStream(fps)` plus the master audio (routed through a MediaStreamDestination),
 * then uploads the Blob to /api/editor/export (multipart).
 */
import { api } from '@/lib/api';
import type { Asset, ExportRecord } from '@/lib/types';
import { ensureAudio, startExportTap, stopExportTap } from './media';
import { useEditor } from './store';

export type ExportFormat = 'mp4' | 'webm';
export type Quality = 'high' | 'standard' | 'draft';
export const BITRATES: Record<Quality, number> = { high: 12_000_000, standard: 8_000_000, draft: 4_000_000 };

export interface RecorderSupport {
  available: boolean;
  /** The browser can record MP4 (H.264) natively. */
  mp4Native: boolean;
  mp4Mime: string | null;
  webmMime: string | null;
}

const MP4_CANDIDATES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'];
const WEBM_CANDIDATES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export function detectRecorder(): RecorderSupport {
  if (typeof MediaRecorder === 'undefined' || typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') {
    return { available: false, mp4Native: false, mp4Mime: null, webmMime: null };
  }
  const ok = (mime: string) => {
    try {
      return MediaRecorder.isTypeSupported(mime);
    } catch {
      return false;
    }
  };
  const mp4Mime = MP4_CANDIDATES.find(ok) ?? null;
  return { available: true, mp4Native: !!mp4Mime, mp4Mime, webmMime: WEBM_CANDIDATES.find(ok) ?? null };
}

export interface ExportResponse {
  asset: Asset;
  export: ExportRecord;
  ffmpeg: { available: boolean; version: string | null };
  note: string | null;
}

export class ExportCancelled extends Error {
  constructor() {
    super('Export cancelled');
    this.name = 'ExportCancelled';
  }
}

export interface RecordOptions {
  canvas: HTMLCanvasElement;
  fps: number;
  /** Content length in seconds (latest clip end). */
  duration: number;
  quality: Quality;
  /** Format requested from the server (`mp4` allows server-side conversion). */
  format: ExportFormat;
  onProgress: (percent: number) => void;
  signal: AbortSignal;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Records the timeline in real time. Must be called from a user gesture (creates/resumes the AudioContext). */
export async function recordTimeline(opts: RecordOptions): Promise<{ blob: Blob; recordedFormat: ExportFormat }> {
  const { canvas, fps, duration, quality, format, onProgress, signal } = opts;
  const support = detectRecorder();
  if (!support.available || (!support.mp4Mime && !support.webmMime)) throw new Error('UNSUPPORTED');
  void ensureAudio(); // inside the gesture: lazily creates the AudioContext and resumes it
  const st = useEditor.getState();
  st.pause();
  st.setPlayhead(0); // seek to 0 so the first frame shows the timeline start
  st.setExporting(true);
  await sleep(450); // let pending seeks land before the recorder starts
  if (signal.aborted) {
    useEditor.getState().setExporting(false);
    throw new ExportCancelled();
  }
  const stream = canvas.captureStream(fps);
  const audioStream = startExportTap();
  audioStream?.getAudioTracks().forEach((t) => stream.addTrack(t));
  const mime = format === 'mp4' && support.mp4Mime ? support.mp4Mime : (support.webmMime ?? support.mp4Mime ?? '');
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: BITRATES[quality], audioBitsPerSecond: 192_000 });
  } catch {
    recorder = new MediaRecorder(stream); // browser default codecs
  }
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  const stopped = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = (e) => {
      const err = (e as Event & { error?: DOMException }).error;
      reject(new Error(err?.message || 'Recorder error'));
    };
  });
  recorder.start(500);
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    useEditor.getState().pause();
    if (recorder.state !== 'inactive') recorder.stop();
  };
  const unsub = useEditor.subscribe((s) => {
    onProgress(Math.min(100, (s.playhead / Math.max(0.01, duration)) * 100));
    if (s.playhead >= duration - 0.01 || !s.playing) finish();
  });
  const onAbort = () => finish();
  signal.addEventListener('abort', onAbort);
  const timeout = setTimeout(finish, duration * 1000 + 8000);
  useEditor.getState().play();
  try {
    await stopped;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', onAbort);
    unsub();
    stopExportTap();
    stream.getTracks().forEach((t) => t.stop());
    useEditor.getState().setExporting(false);
  }
  if (signal.aborted) throw new ExportCancelled();
  const type = recorder.mimeType || mime || chunks[0]?.type || 'video/webm';
  return { blob: new Blob(chunks, { type }), recordedFormat: type.includes('mp4') ? 'mp4' : 'webm' };
}

export async function uploadExport(blob: Blob, opts: { name: string; format: ExportFormat; recordedFormat: ExportFormat; projectId: string | null }): Promise<ExportResponse> {
  const base = (opts.name.trim() || 'editor-export').replace(/\.[a-z0-9]+$/i, '');
  const fileName = `${base}.${opts.recordedFormat === 'mp4' ? 'mp4' : 'webm'}`;
  const fd = new FormData();
  fd.append('file', new File([blob], fileName, { type: blob.type }), fileName);
  fd.append('name', base);
  fd.append('format', opts.format);
  if (opts.projectId) fd.append('projectId', opts.projectId);
  return api.form<ExportResponse>('/api/editor/export', fd);
}
