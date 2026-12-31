import fs from 'node:fs';
import path from 'node:path';
import { requireUser } from '@/lib/auth';
import { ASSETS_DIR, TMP_DIR } from '@/lib/config';
import { ApiError, h, json } from '@/lib/http';
import { convertToMp4, getFfmpegInfo } from '@/lib/ffmpeg';
import { extFor, mimeForName, safeFileName, saveBuffer } from '@/lib/media';
import { insertAsset, insertExport } from '@/lib/repos/content';
import { randomToken } from '@/lib/ids';
import { vOneOf } from '@/lib/util';

/**
 * POST /api/editor/export (multipart) — file (canvas recording), name, format=mp4|webm, projectId?
 * When MP4 is requested and FFmpeg is available, the browser recording is transcoded to H.264/AAC MP4.
 * Otherwise the original is kept and the export record explains why.
 */
export const POST = h(async (req) => {
  const user = await requireUser();
  const form = await req.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'A recorded video file is required', 'VALIDATION');
  const nameField = form.get('name');
  const baseName = safeFileName(typeof nameField === 'string' && nameField.trim() ? nameField.trim() : 'editor-export');
  const format = vOneOf(form.get('format'), ['mp4', 'webm'], 'format', 'mp4');
  const projectIdField = form.get('projectId');
  const projectId = typeof projectIdField === 'string' && projectIdField ? projectIdField : null;

  const srcMime = file.type || mimeForName(baseName);
  let buffer = Buffer.from(await file.arrayBuffer());
  let mime = srcMime;
  let ext = extFor(srcMime, baseName);
  let status = 'completed';
  let note: string | null = null;

  if (format === 'mp4') {
    const ffmpeg = getFfmpegInfo();
    // Browser recordings are WebM (VP9/Opus) or MP4 (H.264/Opus in Chrome); both are normalised to H.264 + AAC.
    if (ffmpeg.available) {
      fs.mkdirSync(TMP_DIR, { recursive: true });
      const token = randomToken(8);
      const tmpIn = path.join(TMP_DIR, `${token}-in.${ext}`);
      const tmpOut = path.join(TMP_DIR, `${token}-out.mp4`);
      fs.writeFileSync(tmpIn, buffer);
      const res = await convertToMp4(tmpIn, tmpOut);
      if (res.ok) {
        buffer = fs.readFileSync(tmpOut);
        mime = 'video/mp4';
        ext = 'mp4';
      } else {
        status = 'conversion-failed';
        note = `MP4 conversion failed: ${res.error}`;
      }
      fs.rmSync(tmpIn, { force: true });
      fs.rmSync(tmpOut, { force: true });
    } else {
      status = 'no-ffmpeg';
      note = mime === 'video/mp4' ? 'FFmpeg is not installed on the server, so the browser MP4 recording (Opus audio) was kept as-is.' : 'FFmpeg is not installed on the server, so the browser recording was kept in its original format.';
    }
  }

  const displayName = `${baseName.replace(/\.[a-z0-9]+$/i, '')}.${ext}`;
  const asset = insertAsset({ userId: user.id, projectId, kind: 'video', name: displayName, mime, size: buffer.length, prompt: 'Video editor export', meta: { editor: true, note }, source: 'editor', ext });
  saveBuffer(ASSETS_DIR, asset.fileName, buffer);
  const record = insertExport({ userId: user.id, projectId, name: displayName, format: ext, assetId: asset.id, size: buffer.length, status });
  return json({ asset, export: record, ffmpeg: getFfmpegInfo(), note }, { status: 201 });
});
