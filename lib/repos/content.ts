import path from 'node:path';
import { getDb } from '../db';
import { newId } from '../ids';
import { parseJson } from '../util';
import { ASSETS_DIR } from '../config';
import type { Asset, AssetKind, ExportRecord, Project, ProjectKind } from '../types';

// ─── projects ─────────────────────────────────────────────────────────────────

export interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  kind: string;
  data: string;
  thumbnail: string | null;
  created_at: number;
  updated_at: number;
}

const toProject = (r: ProjectRow): Project => ({
  id: r.id,
  userId: r.user_id,
  name: r.name,
  kind: r.kind as ProjectKind,
  data: parseJson<Record<string, unknown>>(r.data, {}),
  thumbnail: r.thumbnail,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export function listProjects(userId: string, opts: { q?: string; kind?: string } = {}): Project[] {
  const where: string[] = ['user_id = ?'];
  const args: unknown[] = [userId];
  if (opts.q) {
    where.push('name LIKE ?');
    args.push(`%${opts.q}%`);
  }
  if (opts.kind && opts.kind !== 'all') {
    where.push('kind = ?');
    args.push(opts.kind);
  }
  const rows = getDb().prepare(`SELECT * FROM projects WHERE ${where.join(' AND ')} ORDER BY updated_at DESC`).all(...args) as ProjectRow[];
  return rows.map(toProject);
}

export const countProjects = (userId: string) => (getDb().prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?').get(userId) as { n: number }).n;
export const getProjectRow = (id: string) => getDb().prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow | undefined;
export const getProject = (id: string, userId: string): Project | null => {
  const row = getDb().prepare('SELECT * FROM projects WHERE id = ? AND user_id = ?').get(id, userId) as ProjectRow | undefined;
  return row ? toProject(row) : null;
};

export function createProject(userId: string, input: { name: string; kind: ProjectKind; data?: Record<string, unknown>; thumbnail?: string | null }): Project {
  const now = Date.now();
  const id = newId('prj');
  getDb().prepare('INSERT INTO projects (id, user_id, name, kind, data, thumbnail, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, userId, input.name, input.kind, JSON.stringify(input.data ?? {}), input.thumbnail ?? null, now, now);
  return toProject(getProjectRow(id)!);
}

export function updateProject(id: string, userId: string, patch: { name?: string; data?: Record<string, unknown>; thumbnail?: string | null }): Project | null {
  const current = getProject(id, userId);
  if (!current) return null;
  getDb()
    .prepare('UPDATE projects SET name = ?, data = ?, thumbnail = ?, updated_at = ? WHERE id = ?')
    .run(patch.name ?? current.name, JSON.stringify(patch.data ?? current.data), patch.thumbnail === undefined ? current.thumbnail : patch.thumbnail, Date.now(), id);
  return getProject(id, userId);
}

export function duplicateProject(id: string, userId: string): Project | null {
  const src = getProject(id, userId);
  if (!src) return null;
  return createProject(userId, { name: `${src.name} (copy)`, kind: src.kind, data: { ...src.data, duplicatedFrom: src.id }, thumbnail: src.thumbnail });
}

export function deleteProject(id: string, userId: string): boolean {
  const res = getDb().prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').run(id, userId);
  return Number(res.changes) > 0;
}

export const recentProjects = (userId: string, limit = 6) => listProjects(userId).slice(0, limit);

// ─── assets ───────────────────────────────────────────────────────────────────

export interface AssetRow {
  id: string;
  user_id: string;
  project_id: string | null;
  kind: string;
  name: string;
  file_name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  duration: number | null;
  prompt: string | null;
  meta: string;
  source: string;
  created_at: number;
}

export const assetUrl = (id: string) => `/api/assets/${id}/file`;

const toAsset = (r: AssetRow): Asset => ({
  id: r.id,
  userId: r.user_id,
  projectId: r.project_id,
  kind: r.kind as AssetKind,
  name: r.name,
  fileName: r.file_name,
  mime: r.mime,
  size: r.size,
  width: r.width,
  height: r.height,
  duration: r.duration,
  prompt: r.prompt,
  meta: parseJson<Record<string, unknown>>(r.meta, {}),
  source: r.source as Asset['source'],
  createdAt: r.created_at,
  url: assetUrl(r.id),
});

export const assetFilePath = (fileName: string) => path.join(ASSETS_DIR, path.basename(fileName));

export interface ListAssetOpts {
  kind?: string;
  q?: string;
  projectId?: string;
  source?: string;
  limit?: number;
}
export interface NewAsset {
  userId: string;
  projectId?: string | null;
  kind: AssetKind;
  name: string;
  mime: string;
  size: number;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  prompt?: string | null;
  meta?: Record<string, unknown>;
  source: Asset['source'];
  ext: string;
}

export function listAssets(userId: string, opts: ListAssetOpts = {}): Asset[] {
  const where = ['user_id = ?'];
  const args: unknown[] = [userId];
  if (opts.kind && opts.kind !== 'all') {
    where.push('kind = ?');
    args.push(opts.kind);
  }
  if (opts.q) {
    where.push('(name LIKE ? OR prompt LIKE ?)');
    args.push(`%${opts.q}%`, `%${opts.q}%`);
  }
  if (opts.projectId) {
    where.push('project_id = ?');
    args.push(opts.projectId);
  }
  if (opts.source) {
    where.push('source = ?');
    args.push(opts.source);
  }
  const limit = Math.min(Math.max(opts.limit ?? 60, 1), 400);
  const rows = getDb().prepare(`SELECT * FROM assets WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`).all(...args, limit) as AssetRow[];
  return rows.map(toAsset);
}

export const countAssets = (userId: string, kind?: string) => {
  if (kind && kind !== 'all') {
    return (getDb().prepare('SELECT COUNT(*) AS n FROM assets WHERE user_id = ? AND kind = ?').get(userId, kind) as { n: number }).n;
  }
  return (getDb().prepare('SELECT COUNT(*) AS n FROM assets WHERE user_id = ?').get(userId) as { n: number }).n;
};

export const getAssetRow = (id: string) => getDb().prepare('SELECT * FROM assets WHERE id = ?').get(id) as AssetRow | undefined;
export const getAsset = (id: string, userId: string): Asset | null => {
  const row = getDb().prepare('SELECT * FROM assets WHERE id = ? AND user_id = ?').get(id, userId) as AssetRow | undefined;
  return row ? toAsset(row) : null;
};

export function insertAsset(a: NewAsset): Asset {
  const id = newId('ast');
  const fileName = `${id}.${a.ext}`;
  const now = Date.now();
  getDb()
    .prepare('INSERT INTO assets (id, user_id, project_id, kind, name, file_name, mime, size, width, height, duration, prompt, meta, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, a.userId, a.projectId ?? null, a.kind, a.name, fileName, a.mime, a.size, a.width ?? null, a.height ?? null, a.duration ?? null, a.prompt ?? null, JSON.stringify(a.meta ?? {}), a.source, now);
  return toAsset(getAssetRow(id)!);
}

export function updateAsset(id: string, userId: string, patch: { name?: string; prompt?: string; projectId?: string | null }): Asset | null {
  const cur = getAsset(id, userId);
  if (!cur) return null;
  getDb()
    .prepare('UPDATE assets SET name = ?, prompt = ?, project_id = ? WHERE id = ?')
    .run(patch.name ?? cur.name, patch.prompt !== undefined ? patch.prompt : cur.prompt, patch.projectId !== undefined ? patch.projectId : cur.projectId, id);
  return getAsset(id, userId);
}

export function deleteAsset(id: string, userId: string): Asset | null {
  const cur = getAsset(id, userId);
  if (!cur) return null;
  getDb().prepare('DELETE FROM assets WHERE id = ?').run(id);
  return cur;
}

// ─── exports ─────────────────────────────────────────────────────────────────

export interface ExportRow {
  id: string;
  user_id: string;
  project_id: string | null;
  name: string;
  format: string;
  asset_id: string | null;
  size: number | null;
  status: string;
  created_at: number;
}

const toExport = (r: ExportRow): ExportRecord => ({
  id: r.id,
  userId: r.user_id,
  projectId: r.project_id,
  name: r.name,
  format: r.format,
  assetId: r.asset_id,
  size: r.size,
  status: r.status,
  createdAt: r.created_at,
});

export function listExports(userId: string, limit = 30): ExportRecord[] {
  return (getDb().prepare('SELECT * FROM exports WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(userId, Math.min(limit, 200)) as ExportRow[]).map(toExport);
}

export function insertExport(input: { userId: string; projectId?: string | null; name: string; format: string; assetId?: string | null; size?: number | null; status?: string }): ExportRecord {
  const id = newId('exp');
  getDb().prepare('INSERT INTO exports (id, user_id, project_id, name, format, asset_id, size, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(id, input.userId, input.projectId ?? null, input.name, input.format, input.assetId ?? null, input.size ?? null, input.status ?? 'completed', Date.now());
  return toExport(getDb().prepare('SELECT * FROM exports WHERE id = ?').get(id) as ExportRow);
}
