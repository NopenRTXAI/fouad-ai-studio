/**
 * High-level studio actions shared by the toolbar, hierarchy and AI panel.
 * All of them run client-side and talk to the store / HTTP API / asset library.
 */
import { ApiClientError, api, assetUrl, errorMessage } from '@/lib/api';
import { uploadFiles } from '@/lib/upload';
import type { Asset, Job, Project, VideoDraft } from '@/lib/types';
import type { AssetFormat, PrimitiveKind, SceneObject, SceneState } from './types';
import { createDefaultScene, createImageObject, createModelObject, createPrimitiveObject, looksLikeScene, newId, normalizeScene } from './types';
import type { ProjectRef, RuntimeObject } from './store';
import { disposeRuntime, useStudio } from './store';
import { LoadError, loadModelFromAsset, loadTexture, makeGeometry, modelRuntimeFromParsed, parseModel, sniffFormat, type ParsedModel } from './loader';
import { notify, tr } from './notify';
import type { StringKey } from './strings';
import type * as THREE from 'three';

const DRAFT_KEY = 'fouad.studio3d.draft';
const MAX_IMPORT_BYTES = 150 * 1024 * 1024;
const stripExt = (n: string): string => n.replace(/\.[^.]+$/, '').trim();
const slug = (n: string): string =>
  (n || 'scene')
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .slice(0, 60)
    .toLowerCase() || 'scene';
const hintFromFile = (n: string): AssetFormat | undefined => {
  const ext = /\.([^.]+)$/.exec(n)?.[1]?.toLowerCase();
  return ext === 'glb' || ext === 'gltf' || ext === 'obj' ? ext : undefined;
};

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ─── objects ─────────────────────────────────────────────────────────────────

const nextIndex = (): number => useStudio.getState().scene.objects.length;

function addParsedModel(parsed: ParsedModel, opts: { name: string; assetId?: string; assetName?: string }): SceneObject {
  const st = useStudio.getState();
  const obj = createModelObject({ name: opts.name, assetId: opts.assetId, assetFormat: parsed.format, assetName: opts.assetName, material: parsed.rep, index: st.scene.objects.length });
  st.addObject(obj, modelRuntimeFromParsed(parsed));
  return obj;
}

export function addPrimitive(kind: PrimitiveKind) {
  const st = useStudio.getState();
  const same = st.scene.objects.filter((o) => o.type === 'primitive' && o.primitive === kind).length + 1;
  st.addObject(createPrimitiveObject(kind, `${tr(kind as StringKey)} ${same}`, nextIndex()));
}

function reportLoadError(e: unknown, fileName: string, fallbackKey: 'importFailed' | 'libraryFailed' = 'importFailed') {
  if (e instanceof LoadError) {
    if (e.code === 'UNSUPPORTED') return notify.error(fallbackKey, undefined, tr('unsupportedFile', { name: fileName }));
    if (e.code === 'TOO_LARGE') return notify.error(fallbackKey, undefined, tr('fileTooLarge', { name: fileName }));
    if (e.code === 'EXTERNAL') return notify.error(fallbackKey, undefined, tr('externalRefs', { name: fileName }));
    if (e.code === 'PARSE' || e.code === 'EMPTY') return notify.error(fallbackKey, undefined, tr('parseError', { reason: e.message }));
    return notify.error(fallbackKey, undefined, tr('fetchFailed'));
  }
  notify.error(fallbackKey, undefined, errorMessage(e));
}

/** Imports GLB / GLTF / OBJ files: parse → add to scene → persist in the library (so `assetId` survives reloads). */
export async function importModelFiles(files: File[], opts: { projectId?: string | null } = {}): Promise<{ added: SceneObject[]; failed: number }> {
  const added: SceneObject[] = [];
  let failed = 0;
  for (const file of files) {
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new LoadError('TOO_LARGE', 'too large');
      const bytes = await file.arrayBuffer();
      const format = sniffFormat(bytes) ?? hintFromFile(file.name);
      if (!format || format === 'image') throw new LoadError('UNSUPPORTED', file.name);
      const parsed = await parseModel(bytes, format, file.name);
      const obj = addParsedModel(parsed, { name: stripExt(file.name) || tr('kindModel') });
      added.push(obj);
      notify.success('imported', { name: obj.name });
      void uploadFiles([file], { kind: '3d', projectId: opts.projectId })
        .then(([asset]) => {
          useStudio.getState().updateObject(obj.id, { assetId: asset.id, assetFormat: parsed.format, assetName: asset.name });
        })
        .catch((e) => {
          console.warn('[studio3d] library upload failed', e instanceof Error ? e.message : e);
          notify.warning('uploadKept');
        });
    } catch (e) {
      failed += 1;
      reportLoadError(e, file.name);
    }
  }
  return { added, failed };
}

/** "Add from library": downloads the asset and parses it (format sniffed from the bytes). */
export async function addModelFromAsset(asset: Asset): Promise<SceneObject> {
  try {
    const parsed = await loadModelFromAsset(asset, hintFromFile(asset.name));
    const obj = addParsedModel(parsed, { name: stripExt(asset.name) || tr('kindModel'), assetId: asset.id, assetName: asset.name });
    notify.success('imported', { name: obj.name });
    return obj;
  } catch (e) {
    reportLoadError(e, asset.name);
    throw e;
  }
}

/** Loads the texture of an image plane. `fresh` re-derives the plane size / height from the picture. */
export async function hydrateImage(id: string, opts: { fresh?: boolean } = {}): Promise<boolean> {
  const st = useStudio.getState();
  const obj = st.scene.objects.find((o) => o.id === id);
  if (!obj || obj.type !== 'image' || !obj.assetId) return false;
  st.setRuntime(id, { kind: 'image', loading: true, error: undefined });
  try {
    const tex = await loadTexture(assetUrl(obj.assetId));
    const cur = useStudio.getState();
    if (!cur.scene.objects.some((o) => o.id === id)) {
      tex.dispose();
      return false;
    }
    cur.setRuntime(id, { kind: 'image', texture: tex, loading: false });
    if (opts.fresh) {
      const img = tex.image as { width?: number; height?: number } | undefined;
      const w = img?.width ?? 0;
      const h = img?.height ?? 0;
      const size: [number, number] = w && h ? [2, Math.max(0.05, (2 * h) / w)] : (obj.size ?? [2, 2]);
      cur.updateObject(id, { size, position: [obj.position[0], size[1] / 2, obj.position[2]] });
    }
    return true;
  } catch (e) {
    const cur = useStudio.getState();
    if (cur.scene.objects.some((o) => o.id === id)) cur.setRuntime(id, { kind: 'image', loading: false, error: e instanceof LoadError ? e.code : 'PARSE' });
    return false;
  }
}

export async function addImageFromAsset(asset: Asset): Promise<SceneObject> {
  const st = useStudio.getState();
  const obj = createImageObject({ name: stripExt(asset.name) || tr('kindImage'), assetId: asset.id, width: asset.width ?? undefined, height: asset.height ?? undefined, index: nextIndex() });
  st.addObject(obj, { kind: 'image', loading: true });
  await hydrateImage(obj.id, { fresh: true });
  return obj;
}

/** Retry loading a persisted asset-backed object. */
export async function hydrateObject(id: string) {
  const st = useStudio.getState();
  const obj = st.scene.objects.find((o) => o.id === id);
  if (!obj?.assetId) return;
  if (obj.type === 'image') return hydrateImage(id);
  st.setRuntime(id, { kind: 'model', scale: 1, offset: [0, 0, 0], applied: new Set(), loading: true, error: undefined });
  try {
    const parsed = await loadModelFromAsset({ id: obj.assetId, name: obj.assetName ?? obj.name }, obj.assetFormat);
    const cur = useStudio.getState();
    if (!cur.scene.objects.some((o) => o.id === id)) {
      disposeRuntime(modelRuntimeFromParsed(parsed));
      return;
    }
    cur.setRuntime(id, modelRuntimeFromParsed(parsed));
  } catch (e) {
    const cur = useStudio.getState();
    if (cur.scene.objects.some((o) => o.id === id)) cur.setRuntime(id, { kind: 'model', scale: 1, offset: [0, 0, 0], applied: new Set(), loading: false, error: e instanceof LoadError ? e.code : 'PARSE' });
    reportLoadError(e, obj.assetName ?? obj.name, 'libraryFailed');
  }
}

/** Loads every persisted asset-backed object that has no runtime yet (project open / draft restore). */
export async function hydrateRuntimes(scene: SceneState, opts: { fresh?: boolean } = {}): Promise<number> {
  const objects = scene.objects.filter((o) => o.assetId && (o.type === 'model' || o.type === 'image'));
  let missing = 0;
  await Promise.all(
    objects.map(async (o) => {
      if (o.type === 'image') {
        const ok = await hydrateImage(o.id, { fresh: opts.fresh });
        if (!ok) missing += 1;
        return;
      }
      const st = useStudio.getState();
      st.setRuntime(o.id, { kind: 'model', scale: 1, offset: [0, 0, 0], applied: new Set(), loading: true });
      try {
        const parsed = await loadModelFromAsset({ id: o.assetId as string, name: o.assetName ?? o.name }, o.assetFormat);
        const cur = useStudio.getState();
        if (!cur.scene.objects.some((x) => x.id === o.id)) {
          disposeRuntime(modelRuntimeFromParsed(parsed));
          return;
        }
        cur.setRuntime(o.id, modelRuntimeFromParsed(parsed));
      } catch {
        const cur = useStudio.getState();
        if (cur.scene.objects.some((x) => x.id === o.id)) cur.setRuntime(o.id, { kind: 'model', scale: 1, offset: [0, 0, 0], applied: new Set(), loading: false, error: 'PARSE' });
        missing += 1;
      }
    }),
  );
  if (missing) notify.warning('missingSceneAsset');
  return missing;
}

/** Duplicates an object (models are cloned so the two copies stay independent). */
export async function duplicateObject(id: string): Promise<SceneObject | null> {
  const st = useStudio.getState();
  const src = st.scene.objects.find((o) => o.id === id);
  if (!src) return null;
  const THREE = await import('three');
  const copy: SceneObject = JSON.parse(JSON.stringify(src)) as SceneObject;
  copy.id = newId();
  copy.name = tr('copyName', { name: src.name });
  copy.position = [src.position[0] + 1, src.position[1], src.position[2] + 1];
  const rt = st.runtime[src.id];
  let runtime: RuntimeObject | undefined;
  if (rt?.kind === 'model' && rt.object) {
    const clone = rt.object.clone(true);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    runtime = { ...rt, object: clone, applied: new Set(rt.applied) };
  } else if (rt?.kind === 'image' && rt.texture) {
    const tex = rt.texture.clone();
    tex.needsUpdate = true;
    runtime = { ...rt, texture: tex, loading: false };
  }
  st.addObject(copy, runtime);
  return copy;
}

/** AI output → scene: tries every output asset of a succeeded job until one parses as a 3D model. */
export async function addGeneratedOutput(job: Job, assets: Record<string, Asset> | Asset[]): Promise<SceneObject | null> {
  const all = (Array.isArray(assets) ? assets : Object.values(assets)).filter(Boolean) as Asset[];
  const ids = Array.isArray(job.params.output_asset_ids) ? (job.params.output_asset_ids as string[]) : [];
  const candidates = all.filter((a) => a.id === job.assetId || ids.includes(a.id) || a.kind === '3d');
  candidates.sort((a, b) => (a.kind === '3d' ? -1 : 0) - (b.kind === '3d' ? -1 : 0));
  const prompt = String(job.params.user_prompt ?? job.params.prompt ?? '').trim();
  for (const asset of candidates) {
    try {
      const parsed = await loadModelFromAsset(asset, hintFromFile(asset.name));
      const obj = addParsedModel(parsed, { name: prompt ? prompt.slice(0, 48) : stripExt(asset.name) || tr('kindModel'), assetId: asset.id, assetName: asset.name });
      notify.success('added');
      return obj;
    } catch {
      /* try the next output */
    }
  }
  notify.error('noUsableOutput');
  return null;
}

// ─── camera ──────────────────────────────────────────────────────────────────

export function resetCamera() {
  const st = useStudio.getState();
  st.setCameraGoal({ position: [...st.scene.camera.position], target: [0, 0, 0] });
}

/** Frames the selected object (or everything when nothing is selected) from the current viewing angle. */
export async function frameSelected() {
  const THREE = await import('three');
  const st = useStudio.getState();
  const sel = st.scene.objects.find((o) => o.id === st.scene.selectedId) ?? null;
  const camera = st.bridge.camera;
  const box = new THREE.Box3();
  const targets = sel ? [sel] : st.scene.objects.filter((o) => o.visible);
  for (const o of targets) {
    let local: THREE.Box3 | null = null;
    if (o.type === 'primitive' && o.primitive) {
      const geo = await makeGeometry(o.primitive);
      geo.computeBoundingBox();
      local = geo.boundingBox ? geo.boundingBox.clone() : null;
      geo.dispose();
    } else if (o.type === 'model') {
      const rt = st.runtime[o.id];
      if (rt?.kind === 'model' && rt.box) local = rt.box.clone();
    } else if (o.type === 'image') {
      const [w, h] = o.size ?? [2, 2];
      local = new THREE.Box3(new THREE.Vector3(-w / 2, -h / 2, 0), new THREE.Vector3(w / 2, h / 2, 0));
    }
    if (!local || local.isEmpty()) continue;
    const mat = new THREE.Matrix4().compose(new THREE.Vector3(...o.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rotation)), new THREE.Vector3(...o.scale));
    local.applyMatrix4(mat);
    box.union(local);
  }
  if (box.isEmpty()) return resetCamera();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const radius = Math.max(0.5, size.length() / 2);
  const fov = (st.scene.camera.fov * Math.PI) / 180;
  const dist = (radius / Math.sin(fov / 2)) * 1.25;
  const dir = camera ? camera.position.clone().sub(center) : new THREE.Vector3(1, 0.7, 1.2).multiplyScalar(dist);
  if (dir.lengthSq() < 1e-6) dir.set(1, 0.7, 1.2);
  dir.normalize().multiplyScalar(dist);
  st.setCameraGoal({ position: [center.x + dir.x, center.y + dir.y, center.z + dir.z], target: [center.x, center.y, center.z] });
}

// ─── snapshot & export ───────────────────────────────────────────────────────

export async function takeSnapshot(): Promise<{ blob: Blob; dataUrl: string } | null> {
  const { gl, scene, camera } = useStudio.getState().bridge;
  if (!gl || !scene || !camera) return null;
  gl.render(scene, camera);
  const dataUrl = gl.domElement.toDataURL('image/png');
  const blob = await (await fetch(dataUrl)).blob();
  return { blob, dataUrl };
}

/** Small PNG data URL for the project card (the API caps thumbnails at 500 000 chars). */
export function makeThumbnail(maxChars = 500_000): string | null {
  const gl = useStudio.getState().bridge.gl;
  if (!gl) return null;
  const src = gl.domElement as HTMLCanvasElement;
  const ar = src.width && src.height ? src.width / src.height : 16 / 9;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (const w of [320, 240, 160, 96, 64, 40]) {
    const h = Math.max(8, Math.round(w / ar));
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(src, 0, 0, w, h);
    const url = canvas.toDataURL('image/png');
    if (url.length <= maxChars) return url;
  }
  return null;
}

export type ExportFormat = 'glb' | 'gltf' | 'obj';

/** Builds a clean export tree (base transforms, no gizmo / grid / helpers) and converts it. */
export async function exportSceneFile(format: ExportFormat): Promise<{ blob: Blob; fileName: string }> {
  const THREE = await import('three');
  const st = useStudio.getState();
  const root = new THREE.Group();
  root.name = st.scene.name || 'Scene';
  let count = 0;
  for (const obj of st.scene.objects) {
    if (!obj.visible) continue;
    const g = new THREE.Group();
    g.name = obj.name || obj.id;
    g.position.set(...obj.position);
    g.rotation.set(...obj.rotation);
    g.scale.set(...obj.scale);
    const m = obj.material;
    if (obj.type === 'primitive' && obj.primitive) {
      const mesh = new THREE.Mesh(
        await makeGeometry(obj.primitive),
        new THREE.MeshStandardMaterial({
          color: m.color,
          metalness: m.metalness,
          roughness: m.roughness,
          emissive: m.emissive,
          emissiveIntensity: m.emissiveIntensity,
          opacity: m.opacity,
          transparent: m.opacity < 1,
          wireframe: m.wireframe,
          flatShading: m.flatShading,
          side: obj.primitive === 'plane' ? THREE.DoubleSide : THREE.FrontSide,
        }),
      );
      mesh.name = obj.name || obj.id;
      g.add(mesh);
    } else if (obj.type === 'model') {
      const rt = st.runtime[obj.id];
      if (!rt || rt.kind !== 'model' || !rt.object) continue;
      const inner = new THREE.Group();
      inner.scale.setScalar(rt.scale);
      inner.position.set(...rt.offset);
      inner.add(rt.object.clone(true));
      g.add(inner);
    } else {
      const rt = st.runtime[obj.id];
      if (!rt || rt.kind !== 'image' || !rt.texture) continue;
      const [w, h] = obj.size ?? [2, 2];
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: rt.texture, color: m.color, opacity: m.opacity, transparent: m.opacity < 1, side: THREE.DoubleSide }));
      mesh.name = obj.name || obj.id;
      g.add(mesh);
    }
    root.add(g);
    count += 1;
  }
  if (!count) throw new LoadError('EMPTY', 'nothing to export');
  const name = slug(st.scene.name || 'scene');
  if (format === 'obj') {
    const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js');
    return { blob: new Blob([new OBJExporter().parse(root)], { type: 'text/plain' }), fileName: `${name}.obj` };
  }
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const result = await new GLTFExporter().parseAsync(root, { binary: format === 'glb', trs: true, onlyVisible: true });
  if (result instanceof ArrayBuffer) return { blob: new Blob([result], { type: 'model/gltf-binary' }), fileName: `${name}.glb` };
  return { blob: new Blob([JSON.stringify(result, null, 2)], { type: 'model/gltf+json' }), fileName: `${name}.gltf` };
}

/** Renders a PNG, saves it to the library and prepares the Video Studio hand-off payload. */
export async function saveSnapshot(opts: { projectId?: string | null }): Promise<{ asset: Asset; blob: Blob; draft: VideoDraft } | null> {
  const snap = await takeSnapshot();
  if (!snap) {
    notify.error('snapshotFailed');
    return null;
  }
  const file = new File([snap.blob], '3d-render.png', { type: 'image/png' });
  const [asset] = await uploadFiles([file], { kind: 'image', projectId: opts.projectId, prompt: tr('renderPrompt') });
  const draft: VideoDraft = { prompt: tr('renderPrompt'), mode: 'image_to_video', inputAssetId: asset.id, projectId: opts.projectId ?? null };
  return { asset, blob: snap.blob, draft };
}

// ─── projects & draft ──────────────────────────────────────────────────────────

export function scenePayload(scene: SceneState): Record<string, unknown> {
  return { scene, version: 1 };
}

export async function saveProject(opts: { id: string | null; name: string; asNew?: boolean }): Promise<ProjectRef> {
  const st = useStudio.getState();
  const name = opts.name.trim() || tr('untitled');
  const scene: SceneState = { ...st.scene, name };
  const body = { name, kind: '3d' as const, data: scenePayload(scene), thumbnail: makeThumbnail() };
  let project: Project;
  if (opts.id && !opts.asNew) {
    try {
      project = (await api.patch<{ project: Project }>(`/api/projects/${opts.id}`, body)).project;
    } catch (e) {
      // The draft pointed at a project that no longer exists → create a new one instead of losing the scene.
      if (!(e instanceof ApiClientError && e.status === 404)) throw e;
      project = (await api.post<{ project: Project }>('/api/projects', body)).project;
    }
  } else {
    project = (await api.post<{ project: Project }>('/api/projects', body)).project;
  }
  const ref: ProjectRef = { id: project.id, name: project.name, dirty: false };
  useStudio.getState().setProject(ref);
  return ref;
}

export async function openProject(project: Project): Promise<void> {
  const data = (project.data ?? {}) as Record<string, unknown>;
  const raw = data.scene ?? data;
  if (!looksLikeScene(raw)) throw new LoadError('PARSE', 'no scene stored');
  const scene = normalizeScene(raw);
  useStudio.getState().loadScene(scene, { id: project.id, name: project.name, dirty: false });
  await hydrateRuntimes(scene);
}

export function newScene(): SceneState {
  const scene = createDefaultScene('');
  useStudio.getState().loadScene(scene, null);
  clearDraft();
  return scene;
}

export function writeDraft() {
  const st = useStudio.getState();
  if (!st.hydrated) return;
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ scene: st.scene, project: st.project, at: Date.now() }));
  } catch {
    /* storage full */
  }
}

export function clearDraft() {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}

/** Restores the unsaved scene from localStorage. Returns true when a scene was restored. */
export function restoreDraft(): boolean {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw) as { scene?: unknown; project?: { id?: unknown; name?: unknown } };
    if (!looksLikeScene(d?.scene)) return false;
    const scene = normalizeScene(d.scene);
    const p = d.project;
    const project = p && typeof p.id === 'string' && p.id ? { id: p.id, name: typeof p.name === 'string' ? p.name : scene.name, dirty: true } : null;
    const st = useStudio.getState();
    st.loadScene(scene, project);
    st.setHydrated();
    void hydrateRuntimes(scene);
    notify.info('restoredDraft', undefined, tr('draftRestoredDesc'));
    return true;
  } catch {
    return false;
  }
}

/** Marks the store hydrated even when nothing was restored (enables autosave). */
export function markHydrated() {
  useStudio.getState().setHydrated();
}
