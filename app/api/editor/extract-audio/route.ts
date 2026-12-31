import fs from 'node:fs';
import path from 'node:path';
import { requireUser } from '@/lib/auth';
import { ASSETS_DIR, TMP_DIR } from '@/lib/config';
import { ApiError, h, json, readJson } from '@/lib/http';
import { extractAudioMp3, getFfmpegInfo } from '@/lib/ffmpeg';
import { saveBuffer } from '@/lib/media';
import { assetFilePath, getAsset, insertAsset } from '@/lib/repos/content';
import { randomToken } from '@/lib/ids';
import { vRecord, vStr } from '@/lib/util';

/** POST /api/editor/extract-audio {assetId} — pulls the audio track of a video into an MP3 asset for the audio tracks. */
export const POST = h(async (req) => {
  const user = await requireUser();
  const body = vRecord(await readJson(req), 'body');
  const asset = getAsset(vStr(body.assetId, { name: 'assetId', max: 60, required: true }), user.id);
  if (!asset) throw new ApiError(404, 'Asset not found', 'NOT_FOUND');
  if (!getFfmpegInfo().available) throw new ApiError(503, 'FFmpeg is not installed on the server', 'NO_FFMPEG');
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const token = randomToken(8);
  const tmpOut = path.join(TMP_DIR, `${token}.mp3`);
  const res = await extractAudioMp3(assetFilePath(asset.fileName), tmpOut);
  if (!res.ok) throw new ApiError(502, `Audio extraction failed: ${res.error}`, 'FFMPEG_FAILED');
  const buffer = fs.readFileSync(tmpOut);
  fs.rmSync(tmpOut, { force: true });
  const audio = insertAsset({ userId: user.id, projectId: asset.projectId, kind: 'audio', name: `${asset.name.replace(/\.[a-z0-9]+$/i, '')}-audio.mp3`, mime: 'audio/mpeg', size: buffer.length, prompt: asset.prompt, meta: { extractedFrom: asset.id }, source: 'editor', ext: 'mp3' });
  saveBuffer(ASSETS_DIR, audio.fileName, buffer);
  return json({ asset: audio }, { status: 201 });
});
