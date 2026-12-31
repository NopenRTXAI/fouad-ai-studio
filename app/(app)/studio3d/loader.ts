/**
 * Parsing / normalisation of imported models (GLB · GLTF · OBJ) and image textures.
 * `three` is imported dynamically so the page shell stays light. Client-side only.
 */
import type * as THREE from 'three';
import type { Asset } from '@/lib/types';
import { assetUrl } from '@/lib/api';
import type { AssetFormat, PrimitiveKind, SceneMaterial } from './types';
import { PRIMITIVE_SPECS } from './types';
import type { ModelRuntime } from './store';

export type LoadCode = 'UNSUPPORTED' | 'EXTERNAL' | 'PARSE' | 'FETCH' | 'EMPTY' | 'TOO_LARGE';

export class LoadError extends Error {
  code: LoadCode;
  constructor(code: LoadCode, message: string) {
    super(message);
    this.name = 'LoadError';
    this.code = code;
  }
}

export interface ParsedModel {
  root: THREE.Object3D;
  scale: number;
  offset: [number, number, number];
  box: THREE.Box3;
  rep: SceneMaterial;
  format: AssetFormat;
}

/** Imported models are scaled so their largest dimension is this many world units. */
const TARGET_SIZE = 2;
const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';
const OBJ_COLORS = ['#c9ccd8', '#a78bfa', '#67e8f9', '#f9a8d4', '#fcd34d', '#86efac'];

const asVec = (v: THREE.Vector3): [number, number, number] => [round3(v.x), round3(v.y), round3(v.z)];
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const isMesh = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true;
const materialsOf = (o: THREE.Object3D): THREE.Material[] => {
  if (!isMesh(o)) return [];
  return Array.isArray(o.material) ? o.material : [o.material];
};

/** GLB magic → 'glb'; JSON with an `asset` block → 'gltf'; `v`/`f` lines → 'obj'. */
export function sniffFormat(bytes: ArrayBuffer): AssetFormat | null {
  const u8 = new Uint8Array(bytes);
  if (u8.length >= 12 && u8[0] === 0x67 && u8[1] === 0x6c && u8[2] === 0x54 && u8[3] === 0x46) return 'glb';
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(u8);
  } catch {
    return null;
  }
  const head = text.slice(0, 4000);
  if (/^\s*\{/.test(head) && /"asset"\s*:/.test(head) && /"version"\s*:/.test(head)) return 'gltf';
  if (/(^|\n)\s*v\s+-?\d/i.test(head) && /(^|\n)\s*f\s+\d/m.test(head)) return 'obj';
  return null;
}

/** JSON chunk of a GLB (or null when the bytes are not GLB). */
function glbJsonChunk(bytes: ArrayBuffer): Record<string, unknown> | null {
  if (bytes.byteLength < 20) return null;
  const dv = new DataView(bytes);
  if (dv.getUint32(0, true) !== 0x46546c67) return null;
  const length = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== 0x4e4f534a) return null;
  try {
    return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, Math.min(length, bytes.byteLength - 20)))) as Record<string, unknown>;
  } catch {
    return null;
  }
}

type GltfJson = { buffers?: { uri?: string }[]; images?: { uri?: string }[]; extensionsRequired?: string[] };

const hasExternalRefs = (json: GltfJson | null): boolean => Boolean(json && ((json.buffers ?? []).some((b) => b.uri && !b.uri.startsWith('data:')) || (json.images ?? []).some((i) => i.uri && !i.uri.startsWith('data:'))));
const needsDraco = (json: GltfJson | null): boolean => Boolean(json?.extensionsRequired?.includes('KHR_draco_mesh_compression'));

let draco: Promise<unknown> | null = null;
/** Best-effort Draco support (decoder fetched from Google's CDN only when a model needs it). */
const getDracoLoader = (): Promise<unknown> => {
  if (!draco) {
    draco = import('three/examples/jsm/loaders/DRACOLoader.js').then(({ DRACOLoader }) => new DRACOLoader().setDecoderPath(DRACO_DECODER_PATH)).catch(() => null);
  }
  return draco;
};

/** Parses bytes of the given format into a normalised, shadow-ready scene graph. */
export async function parseModel(bytes: ArrayBuffer, format: AssetFormat, fileName = 'model'): Promise<ParsedModel> {
  const THREE = await import('three');
  let root: THREE.Object3D;
  try {
    if (format === 'obj') {
      const text = new TextDecoder().decode(bytes);
      const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
      root = new OBJLoader().parse(text);
      let i = 0;
      root.traverse((o) => {
        if (!isMesh(o)) return;
          o.material = new THREE.MeshStandardMaterial({ color: OBJ_COLORS[i++ % OBJ_COLORS.length], roughness: 0.55, metalness: 0.1 });
      });
      if (!root.children.length) throw new Error('no geometry found');
    } else {
      const text = format === 'gltf' ? new TextDecoder().decode(bytes) : null;
      let json: GltfJson | null = null;
      if (text) {
        try {
          json = JSON.parse(text) as GltfJson;
        } catch {
          json = null;
        }
      } else {
        json = glbJsonChunk(bytes);
      }
      if (hasExternalRefs(json)) throw new LoadError('EXTERNAL', 'external buffers or images');
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      const loader = new GLTFLoader();
      if (needsDraco(json)) loader.setDRACOLoader((await getDracoLoader()) as never);
      const gltf = await loader.parseAsync(text ?? bytes, '');
      root = gltf.scene || gltf.scenes[0];
    }
  } catch (e) {
    if (e instanceof LoadError) throw e;
    throw new LoadError('PARSE', e instanceof Error ? e.message : String(e));
  }
  if (!root) throw new LoadError('EMPTY', 'empty scene');

  // Shadow flags + remember native transparency (so opacity edits never break alpha-blended materials).
  root.traverse((o) => {
    if (!isMesh(o)) return;
    o.castShadow = true;
    o.receiveShadow = true;
    for (const m of materialsOf(o)) if (m.userData.baseTransparent === undefined) m.userData.baseTransparent = m.transparent;
  });

  root.updateMatrixWorld(true);
  const raw = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  raw.getSize(size);
  raw.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z);
  const scale = maxDim > 1e-9 ? TARGET_SIZE / maxDim : 1;
  const offsetVec = new THREE.Vector3(-center.x * scale, -raw.min.y * scale, -center.z * scale);
  const box = new THREE.Box3(raw.min.clone().multiplyScalar(scale).add(offsetVec), raw.max.clone().multiplyScalar(scale).add(offsetVec));
  return { root, scale: round3(scale), offset: asVec(offsetVec), box, rep: averageMaterial(root), format };
}

/** Representative material averaged over every mesh — what the Material tab shows for a model. */
function averageMaterial(root: THREE.Object3D): SceneMaterial {
  let n = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  let metal = 0;
  let metalN = 0;
  let rough = 0;
  let roughN = 0;
  let emR = 0;
  let emG = 0;
  let emB = 0;
  let emI = 0;
  let emN = 0;
  let op = 0;
  root.traverse((o) => {
    for (const m of materialsOf(o)) {
      const mat = m as THREE.MeshStandardMaterial;
      n += 1;
      r += mat.color?.r ?? 1;
      g += mat.color?.g ?? 1;
      b += mat.color?.b ?? 1;
      op += mat.opacity ?? 1;
      if ('metalness' in mat) {
        metal += mat.metalness;
        metalN += 1;
      }
      if ('roughness' in mat) {
        rough += mat.roughness;
        roughN += 1;
      } else if ('shininess' in mat) {
        rough += 1 - (Math.min(Math.max((mat as unknown as { shininess: number }).shininess, 0), 100) / 100) * 0.6;
        roughN += 1;
      }
      if (mat.emissive) {
        emR += mat.emissive.r;
        emG += mat.emissive.g;
        emB += mat.emissive.b;
        emI += mat.emissiveIntensity ?? 0;
        emN += 1;
      }
    }
  });
  if (!n) return { color: '#ffffff', metalness: 0, roughness: 0.8, emissive: '#000000', emissiveIntensity: 0, opacity: 1, wireframe: false, flatShading: false };
  // Averaged linear RGB → sRGB hex (same value THREE.Color.getHexString() would produce).
  const lin = (c: number) => {
    const v = c <= 0.0031308 ? (c <= 0 ? 0 : c * 12.92) : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  };
  const hex = (cr: number, cg: number, cb: number) => '#' + [lin(cr), lin(cg), lin(cb)].map((v) => v.toString(16).padStart(2, '0')).join('');
  const emissive = emN ? hex(emR / emN, emG / emN, emB / emN) : '#000000';
  return {
    color: hex(r / n, g / n, b / n),
    metalness: round3(metalN ? metal / metalN : 0),
    roughness: round3(roughN ? rough / roughN : 0.8),
    emissive: /^#000000$/.test(emissive) ? '#000000' : emissive,
    emissiveIntensity: round3(emN ? emI / emN : 0),
    opacity: round3(op / n),
    wireframe: false,
    flatShading: false,
  };
}

/** Applies only the given material properties to every mesh under `root` (imported models). */
export function applyMaterialPatch(root: THREE.Object3D, patch: Partial<SceneMaterial>) {
  root.traverse((o) => {
    if (!isMesh(o)) return;
    for (const m of materialsOf(o)) {
      const mat = m as THREE.MeshStandardMaterial & { wireframe?: boolean; flatShading?: boolean; transparent: boolean; opacity: number; userData: Record<string, unknown> };
      if (patch.color !== undefined && mat.color) mat.color.set(patch.color);
      if (patch.metalness !== undefined && 'metalness' in mat) mat.metalness = patch.metalness;
      if (patch.roughness !== undefined && 'roughness' in mat) mat.roughness = patch.roughness;
      if (patch.emissive !== undefined && 'emissive' in mat) mat.emissive.set(patch.emissive);
      if (patch.emissiveIntensity !== undefined && 'emissiveIntensity' in mat) mat.emissiveIntensity = patch.emissiveIntensity;
      if (patch.opacity !== undefined) {
        mat.opacity = patch.opacity;
        mat.transparent = patch.opacity < 0.999 || Boolean(mat.userData.baseTransparent);
      }
      if (patch.wireframe !== undefined && 'wireframe' in mat) mat.wireframe = patch.wireframe;
      if (patch.flatShading !== undefined && 'flatShading' in mat) {
        mat.flatShading = patch.flatShading;
        mat.needsUpdate = true;
      }
    }
  });
}

/** Downloads an asset file as bytes (throws LoadError on HTTP failure). */
export async function fetchAssetBytes(assetId: string): Promise<ArrayBuffer> {
  const res = await fetch(assetUrl(assetId), { cache: 'no-store' }).catch(() => null);
  if (!res || !res.ok) throw new LoadError('FETCH', `HTTP ${res?.status ?? 'network'}`);
  return res.arrayBuffer();
}

/** Loads a persisted model asset back into a runtime record. */
export async function loadModelFromAsset(asset: Pick<Asset, 'id' | 'name'> & { kind?: string }, hint?: AssetFormat): Promise<ParsedModel> {
  const bytes = await fetchAssetBytes(asset.id);
  const format = sniffFormat(bytes) ?? hint;
  if (!format || format === 'image') throw new LoadError('UNSUPPORTED', asset.name);
  return parseModel(bytes, format, asset.name);
}

export const modelRuntimeFromParsed = (parsed: ParsedModel): ModelRuntime => ({
  kind: 'model',
  object: parsed.root,
  scale: parsed.scale,
  offset: parsed.offset,
  box: parsed.box,
  rep: parsed.rep,
  applied: new Set(),
  format: parsed.format,
  loading: false,
});

/** Loads an image texture from a URL (sRGB, lightly filtered). */
export async function loadTexture(url: string): Promise<THREE.Texture> {
  const THREE = await import('three');
  try {
    const tex = await new THREE.TextureLoader().loadAsync(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  } catch (e) {
    throw new LoadError('FETCH', e instanceof Error ? e.message : 'image');
  }
}

/** Three.js geometry for a primitive (export path; the viewport builds the same via JSX). */
export async function makeGeometry(kind: PrimitiveKind): Promise<THREE.BufferGeometry> {
  const THREE = await import('three');
  const a = PRIMITIVE_SPECS[kind].args;
  switch (kind) {
    case 'box':
      return new THREE.BoxGeometry(a[0], a[1], a[2]);
    case 'sphere':
      return new THREE.SphereGeometry(a[0], a[1], a[2]);
    case 'cylinder':
      return new THREE.CylinderGeometry(a[0], a[1], a[2], a[3]);
    case 'torusKnot':
      return new THREE.TorusKnotGeometry(a[0], a[1], a[2], a[3]);
    case 'cone':
      return new THREE.ConeGeometry(a[0], a[1], a[2]);
    case 'plane':
      return new THREE.PlaneGeometry(a[0], a[1]);
    case 'torus':
      return new THREE.TorusGeometry(a[0], a[1], a[2], a[3]);
    case 'capsule':
      return new THREE.CapsuleGeometry(a[0], a[1], a[2], a[3]);
  }
}
