'use client';

import { api, errorMessage } from './api';
import type { Asset, AssetKind } from './types';

export interface Probe {
  width?: number;
  height?: number;
  duration?: number;
}

/** Reads dimensions / duration in the browser so the server stores useful metadata. */
export function probeFile(file: File): Promise<Probe> {
  const kind: AssetKind = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : /\.(glb|gltf|obj)$/i.test(file.name) ? '3d' : 'other';
  if (kind !== 'image' && kind !== 'video' && kind !== 'audio') return Promise.resolve({});
  const url = URL.createObjectURL(file);
  return new Promise<Probe>((resolve) => {
    const done = (p: Probe) => {
      URL.revokeObjectURL(url);
      resolve(p);
    };
    const timeout = setTimeout(() => done({}), 4000);
    if (kind === 'image') {
      const img = new Image();
      img.onload = () => {
        clearTimeout(timeout);
        done({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => {
        clearTimeout(timeout);
        done({});
      };
      img.src = url;
    } else if (kind === 'video') {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => {
        clearTimeout(timeout);
        done({ width: v.videoWidth, height: v.videoHeight, duration: Number.isFinite(v.duration) ? v.duration : undefined });
      };
      v.onerror = () => {
        clearTimeout(timeout);
        done({});
      };
      v.src = url;
    } else {
      const a = new Audio();
      a.onloadedmetadata = () => {
        clearTimeout(timeout);
        done({ duration: Number.isFinite(a.duration) ? a.duration : undefined });
      };
      a.onerror = () => {
        clearTimeout(timeout);
        done({});
      };
      a.src = url;
    }
  });
}

export interface UploadOptions {
  projectId?: string | null;
  prompt?: string | null;
  kind?: AssetKind;
  signal?: AbortSignal;
}

/** Uploads files sequentially to /api/assets and returns the created assets. */
export async function uploadFiles(files: File[], opts: UploadOptions = {}): Promise<Asset[]> {
  const out: Asset[] = [];
  for (const file of files) {
    const probe = await probeFile(file);
    const fd = new FormData();
    fd.append('file', file);
    if (opts.projectId) fd.append('projectId', opts.projectId);
    if (opts.prompt) fd.append('prompt', opts.prompt);
    if (opts.kind) fd.append('kind', opts.kind);
    if (probe.width) fd.append('width', String(probe.width));
    if (probe.height) fd.append('height', String(probe.height));
    if (probe.duration) fd.append('duration', String(probe.duration));
    const res = await api.form<{ asset: Asset }>('/api/assets', fd);
    if (!res?.asset) throw new Error(errorMessage(new Error('Upload failed')));
    out.push(res.asset);
  }
  return out;
}
