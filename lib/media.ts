import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { NextRequest } from 'next/server';
import { ApiError } from './http';
import type { AssetKind } from './types';

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'model/gltf-binary': 'glb',
  'model/gltf+json': 'gltf',
  'text/x-obj': 'obj',
  'application/octet-stream': 'bin',
  'application/json': 'json',
  'text/plain': 'txt',
};

export const ACCEPTED_UPLOAD_MIMES = Object.keys(MIME_EXT);

export function extFor(mime: string, name = ''): string {
  const fromName = path.extname(name).slice(1).toLowerCase();
  if (fromName && MIME_EXT[mime] !== fromName && ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'm4a', 'glb', 'gltf', 'obj', 'json', 'txt'].includes(fromName)) {
    return fromName === 'jpeg' ? 'jpg' : fromName;
  }
  return MIME_EXT[mime] || 'bin';
}

export function mimeForName(name: string): string {
  const ext = path.extname(name).slice(1).toLowerCase();
  const found = Object.entries(MIME_EXT).find(([, e]) => e === ext);
  return found ? found[0] : 'application/octet-stream';
}

export function detectKind(mime: string, name = ''): AssetKind {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('model/') || /\.(glb|gltf|obj)$/i.test(name)) return '3d';
  return 'other';
}

/** Strips path traversal and control characters; keeps a readable file name. */
export function safeFileName(name: string): string {
  const base = path.basename(name).replace(/[\u0000-\u001f/\\]/g, '').replace(/\s+/g, ' ').trim();
  const out = base.length ? base : 'file';
  return out.length > 120 ? out.slice(-120) : out;
}

export function assertInsideAssetsDir(filePath: string, assetsDir: string): string {
  const resolved = path.resolve(filePath);
  const root = path.resolve(assetsDir) + path.sep;
  if (!resolved.startsWith(root)) throw new ApiError(403, 'Forbidden path', 'FORBIDDEN');
  return resolved;
}

export function saveBuffer(dir: string, fileName: string, buffer: Buffer): string {
  fs.mkdirSync(dir, { recursive: true });
  const target = assertInsideAssetsDir(path.join(dir, fileName), dir);
  fs.writeFileSync(target, buffer);
  return fileName;
}

export function deleteFileIfExists(filePath: string): void {
  try {
    fs.unlinkSync(filePath);
  } catch {
    /* missing file is fine */
  }
}

export function byteLength(body: ArrayBuffer | Uint8Array | Blob): number {
  if (body instanceof Blob) return body.size;
  return body.byteLength;
}

/** Serves a local file with HTTP Range support so <video>/<audio> can seek. */
export function serveFile(req: NextRequest, filePath: string, mime: string, opts: { download?: boolean; fileName?: string } = {}): Response {
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    throw new ApiError(404, 'File not found', 'NOT_FOUND');
  }
  const size = fs.statSync(filePath).size;
  const disposition = opts.download
    ? `attachment; filename="${encodeURIComponent(opts.fileName || path.basename(filePath))}"`
    : 'inline';
  const headers: Record<string, string> = {
    'Accept-Ranges': 'bytes',
    'Content-Disposition': disposition,
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  };

  const range = req.headers.get('range');
  const match = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
  if (match) {
    let start = match[1] ? parseInt(match[1], 10) : NaN;
    const endParsed = match[2] ? parseInt(match[2], 10) : NaN;
    let end = Number.isNaN(endParsed) ? size - 1 : endParsed;
    if (Number.isNaN(start)) {
      // suffix range: last N bytes
      start = Math.max(size - (Number.isNaN(endParsed) ? 0 : endParsed), 0);
      end = size - 1;
    }
    if (end >= size) end = size - 1;
    if (start < 0 || start > end || start >= size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    const stream = Readable.toWeb(fs.createReadStream(filePath, { start, end })) as unknown as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Content-Type': mime },
    });
  }

  const stream = Readable.toWeb(fs.createReadStream(filePath)) as unknown as ReadableStream;
  return new Response(stream, { headers: { ...headers, 'Content-Length': String(size), 'Content-Type': mime } });
}
