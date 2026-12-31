import fs from 'node:fs';
import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson, readParam } from '@/lib/http';
import { assetFilePath, deleteAsset, getAsset, updateAsset } from '@/lib/repos/content';
import { vRecord, vStr } from '@/lib/util';

export const GET = h(async (_req, ctx) => {
  const user = await requireUser();
  const asset = getAsset(await readParam(ctx, 'id'), user.id);
  if (!asset) throw new ApiError(404, 'Asset not found', 'NOT_FOUND');
  return json({ asset });
});

export const PATCH = h(async (req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  if (!getAsset(id, user.id)) throw new ApiError(404, 'Asset not found', 'NOT_FOUND');
  const body = vRecord(await readJson(req), 'body');
  const patch: { name?: string; prompt?: string; projectId?: string | null } = {};
  if (body.name !== undefined) patch.name = vStr(body.name, { name: 'name', max: 120, required: true });
  if (body.prompt !== undefined) patch.prompt = vStr(body.prompt, { name: 'prompt', max: 4000 });
  if (body.projectId !== undefined) patch.projectId = body.projectId === null || body.projectId === '' ? null : vStr(body.projectId, { name: 'projectId', max: 60 });
  return json({ asset: updateAsset(id, user.id, patch) });
});

export const DELETE = h(async (_req, ctx) => {
  const user = await requireUser();
  const id = await readParam(ctx, 'id');
  const asset = deleteAsset(id, user.id);
  if (!asset) throw new ApiError(404, 'Asset not found', 'NOT_FOUND');
  const filePath = assetFilePath(asset.fileName);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  return new Response(null, { status: 204 });
});
