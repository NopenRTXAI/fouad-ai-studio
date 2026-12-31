import { requireUser } from '@/lib/auth';
import { MAX_UPLOAD_BYTES, ASSETS_DIR } from '@/lib/config';
import { ApiError, h, json } from '@/lib/http';
import { ACCEPTED_UPLOAD_MIMES, detectKind, extFor, mimeForName, safeFileName, saveBuffer } from '@/lib/media';
import { insertAsset, listAssets } from '@/lib/repos/content';
import type { AssetKind } from '@/lib/types';
import { vOneOf, vStr } from '@/lib/util';

const KINDS: AssetKind[] = ['image', 'video', 'audio', '3d', 'other'];

/** GET /api/assets?kind=image&q=&source=generated&projectId=&limit=60 */
export const GET = h(async (req) => {
  const user = await requireUser();
  const q = req.nextUrl.searchParams;
  const assets = listAssets(user.id, {
    kind: q.get('kind') || undefined,
    q: q.get('q') || undefined,
    projectId: q.get('projectId') || undefined,
    source: q.get('source') || undefined,
    limit: Math.min(400, Math.max(1, Number(q.get('limit')) || 60)),
  });
  return json({ assets }, { headers: { 'Cache-Control': 'no-store' } });
});

/** POST /api/assets — multipart upload: file, name?, kind?, width?, height?, duration?, prompt?, projectId? */
export const POST = h(async (req) => {
  const user = await requireUser();
  const form = await req.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, 'A file is required', 'VALIDATION');
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(413, 'File exceeds the upload limit', 'TOO_LARGE');
  const nameField = form.get('name');
  const original = typeof nameField === 'string' && nameField.trim() ? nameField : (file as File).name || 'file';
  const name = safeFileName(vStr(original, { name: 'name', max: 120, required: true }));
  const mimeField = form.get('mime');
  const mime = (typeof mimeField === 'string' && mimeField) || file.type || mimeForName(name);
  const kind = vOneOf<AssetKind>(form.get('kind'), KINDS, 'kind', detectKind(mime, name));
  if (kind !== 'other' && !/^(image|video|audio|model|text)\//.test(mime) && !ACCEPTED_UPLOAD_MIMES.includes(mime)) {
    throw new ApiError(415, 'Unsupported file type', 'UNSUPPORTED');
  }
  const opt = (v: FormDataEntryValue | null, label: string, min: number, max: number) => {
    if (v === null || v === '' || typeof v !== 'string') return null;
    if (!/^\d+(\.\d+)?$/.test(v)) throw new ApiError(400, `${label} must be a number`, 'VALIDATION');
    return Math.min(max, Math.max(min, Number(v)));
  };
  const projectId = form.get('projectId');
  const prompt = form.get('prompt');
  const buffer = Buffer.from(await file.arrayBuffer());
  const asset = insertAsset({
    userId: user.id,
    projectId: typeof projectId === 'string' && projectId ? projectId : null,
    kind,
    name,
    mime,
    size: buffer.length,
    width: opt(form.get('width'), 'width', 1, 20000),
    height: opt(form.get('height'), 'height', 1, 20000),
    duration: opt(form.get('duration'), 'duration', 0.01, 100000),
    prompt: typeof prompt === 'string' && prompt ? prompt : null,
    meta: { uploaded: true, originalName: (file as File).name },
    source: 'upload',
    ext: extFor(mime, name),
  });
  saveBuffer(ASSETS_DIR, asset.fileName, buffer);
  return json({ asset }, { status: 201 });
});
