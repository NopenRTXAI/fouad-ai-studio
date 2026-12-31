/**
 * JSON-serialisable scene schema for the 3D Studio.
 * Everything here is persisted in `project.data.scene` and mirrored into the
 * zustand store; parsed THREE objects / textures live outside this schema.
 */

export type Vec3 = [number, number, number];

export type ObjectType = 'primitive' | 'model' | 'image';
export type PrimitiveKind = 'box' | 'sphere' | 'cylinder' | 'torusKnot' | 'cone' | 'plane' | 'torus' | 'capsule';
export type AssetFormat = 'glb' | 'gltf' | 'obj' | 'image';
export type AnimationType = 'none' | 'spin' | 'bob' | 'orbit' | 'pulse';
export type EnvironmentPreset = 'studio' | 'sunset' | 'neon' | 'night' | 'none';
export type TransformMode = 'translate' | 'rotate' | 'scale';
export type InspectorTab = 'object' | 'material' | 'lighting' | 'environment' | 'animation';

export interface SceneMaterial {
  color: string;
  metalness: number;
  roughness: number;
  emissive: string;
  emissiveIntensity: number;
  opacity: number;
  wireframe: boolean;
  flatShading: boolean;
}

export interface SceneAnimation {
  type: AnimationType;
  speed: number;
  amplitude: number;
}

export interface SceneObject {
  id: string;
  name: string;
  type: ObjectType;
  primitive?: PrimitiveKind;
  /** Imported model / image persisted in the asset library so projects reload. */
  assetId?: string;
  /** Hint for re-parsing `assetId` (sniffed when absent). */
  assetFormat?: AssetFormat;
  /** Display name of the library asset (for the hierarchy). */
  assetName?: string;
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
  material: SceneMaterial;
  animation: SceneAnimation;
  visible: boolean;
  /** Plane width/height (image planes). */
  size?: [number, number];
}

export interface SceneLight {
  intensity: number;
  color: string;
}

export interface SceneKeyLight extends SceneLight {
  position: Vec3;
  castShadow: boolean;
}

export interface SceneFillLight extends SceneLight {
  position: Vec3;
}

export type SceneRimLight = SceneFillLight;

export interface SceneState {
  name: string;
  objects: SceneObject[];
  selectedId: string | null;
  environment: EnvironmentPreset;
  background: string;
  fog: { color: string; near: number; far: number } | null;
  lights: {
    ambient: SceneLight;
    key: SceneKeyLight;
    fill: SceneFillLight;
    rim: SceneRimLight;
  };
  ground: { grid: boolean; shadows: boolean };
  camera: { position: Vec3; fov: number };
  autoRotate: boolean;
  playing: boolean;
  /** Global multiplier for every per-object animation speed. */
  speedMultiplier: number;
  /** Intensity of the image-based lighting produced by the environment preset. */
  environmentIntensity: number;
}

export const PRIMITIVES: PrimitiveKind[] = ['box', 'sphere', 'cylinder', 'torusKnot', 'cone', 'plane', 'torus', 'capsule'];
export const ENVIRONMENTS: EnvironmentPreset[] = ['studio', 'sunset', 'neon', 'night', 'none'];
export const ANIMATIONS: AnimationType[] = ['none', 'spin', 'bob', 'orbit', 'pulse'];
export const MATERIAL_KEYS = ['color', 'metalness', 'roughness', 'emissive', 'emissiveIntensity', 'opacity', 'wireframe', 'flatShading'] as const;
export type MaterialKey = (typeof MATERIAL_KEYS)[number];

/** Geometry constructor arguments + spawn pose for every primitive (unit-ish sizes on the grid). */
export interface PrimitiveSpec {
  args: number[];
  position: Vec3;
  rotation: Vec3;
  /** Half extents of the geometry (selection outline). */
  extents: Vec3;
}

export const PRIMITIVE_SPECS: Record<PrimitiveKind, PrimitiveSpec> = {
  box: { args: [1, 1, 1], position: [0, 0.5, 0], rotation: [0, 0, 0], extents: [0.5, 0.5, 0.5] },
  sphere: { args: [0.5, 32, 24], position: [0, 0.5, 0], rotation: [0, 0, 0], extents: [0.5, 0.5, 0.5] },
  cylinder: { args: [0.5, 0.5, 1, 32], position: [0, 0.5, 0], rotation: [0, 0, 0], extents: [0.5, 0.5, 0.5] },
  torusKnot: { args: [0.5, 0.15, 128, 20], position: [0, 0.92, 0], rotation: [0, 0, 0], extents: [0.9, 0.9, 0.4] },
  cone: { args: [0.5, 1, 32], position: [0, 0.5, 0], rotation: [0, 0, 0], extents: [0.5, 0.5, 0.5] },
  plane: { args: [4, 4], position: [0, 0.01, 0], rotation: [-Math.PI / 2, 0, 0], extents: [2, 2, 0.01] },
  torus: { args: [0.5, 0.18, 24, 64], position: [0, 0.18, 0], rotation: [-Math.PI / 2, 0, 0], extents: [0.68, 0.68, 0.18] },
  capsule: { args: [0.3, 0.8, 8, 16], position: [0, 0.7, 0], rotation: [0, 0, 0], extents: [0.3, 0.7, 0.3] },
};

export const DEFAULT_CAMERA = { position: [4.2, 3.2, 5.6] as Vec3, fov: 45 };
export const DEFAULT_BACKGROUND = '#0b0b16';

export const DEFAULT_MATERIAL: SceneMaterial = {
  color: '#a78bfa',
  metalness: 0.25,
  roughness: 0.4,
  emissive: '#000000',
  emissiveIntensity: 0,
  opacity: 1,
  wireframe: false,
  flatShading: false,
};

/** A pleasant palette so newly added primitives are distinguishable. */
export const SPAWN_COLORS = ['#a78bfa', '#22d3ee', '#f472b6', '#fbbf24', '#4ade80', '#60a5fa', '#fb7185', '#c084fc'];

export const DEFAULT_LIGHTS: SceneState['lights'] = {
  ambient: { intensity: 0.35, color: '#ffffff' },
  key: { intensity: 2.4, color: '#ffffff', position: [4, 7, 5], castShadow: true },
  fill: { intensity: 0.5, color: '#9fb3ff', position: [-6, 3, -2] },
  rim: { intensity: 1.2, color: '#67e8f9', position: [0, 4, -6] },
};

export const DEFAULT_ANIMATION: SceneAnimation = { type: 'none', speed: 1, amplitude: 0.3 };

export const newId = (): string => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
};

export const DEFAULT_SCENE_NAME = '3D scene';

/** Default scene: a spinning torus knot on a plane, studio environment. */
export function createDefaultScene(name = DEFAULT_SCENE_NAME): SceneState {
  return {
    name,
    objects: [
      {
        id: newId(),
        name: 'Ground',
        type: 'primitive',
        primitive: 'plane',
        position: [0, -0.001, 0],
        rotation: [-Math.PI / 2, 0, 0],
        scale: [2, 2, 1],
        material: { ...DEFAULT_MATERIAL, color: '#1c1c2b', roughness: 0.85, metalness: 0.1 },
        animation: { ...DEFAULT_ANIMATION },
        visible: true,
      },
      {
        id: newId(),
        name: 'Torus Knot',
        type: 'primitive',
        primitive: 'torusKnot',
        position: [0, 1.12, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        material: { ...DEFAULT_MATERIAL, color: '#a78bfa', metalness: 0.6, roughness: 0.25 },
        animation: { type: 'spin', speed: 0.6, amplitude: 0.3 },
        visible: true,
      },
    ],
    selectedId: null,
    environment: 'studio',
    background: DEFAULT_BACKGROUND,
    fog: null,
    lights: {
      ambient: { ...DEFAULT_LIGHTS.ambient },
      key: { ...DEFAULT_LIGHTS.key, position: [...DEFAULT_LIGHTS.key.position] },
      fill: { ...DEFAULT_LIGHTS.fill, position: [...DEFAULT_LIGHTS.fill.position] },
      rim: { ...DEFAULT_LIGHTS.rim, position: [...DEFAULT_LIGHTS.rim.position] },
    },
    ground: { grid: true, shadows: true },
    camera: { position: [...DEFAULT_CAMERA.position], fov: DEFAULT_CAMERA.fov },
    autoRotate: false,
    playing: true,
    speedMultiplier: 1,
    environmentIntensity: 1,
  };
}

/** Offsets new objects so several spawns do not stack on the origin. */
export function spawnPosition(index: number, base: Vec3): Vec3 {
  const ring = Math.floor(index / 5);
  const slot = (index + ring) % 5;
  const offsets: [number, number][] = [
    [0, 0],
    [1.8, 0],
    [-1.8, 0],
    [0, 1.8],
    [0, -1.8],
  ];
  const [dx, dz] = offsets[slot] ?? [0, 0];
  return [base[0] + dx * (ring + 1), base[1], base[2] + dz * (ring + 1)];
}

export function createPrimitiveObject(kind: PrimitiveKind, name: string, index = 0, color?: string): SceneObject {
  const spec = PRIMITIVE_SPECS[kind];
  return {
    id: newId(),
    name,
    type: 'primitive',
    primitive: kind,
    position: spawnPosition(index, spec.position),
    rotation: [...spec.rotation],
    scale: [1, 1, 1],
    material: { ...DEFAULT_MATERIAL, color: color ?? SPAWN_COLORS[index % SPAWN_COLORS.length] },
    animation: { ...DEFAULT_ANIMATION },
    visible: true,
  };
}

export function createModelObject(input: { name: string; assetId?: string; assetFormat?: AssetFormat; assetName?: string; material?: Partial<SceneMaterial>; index?: number }): SceneObject {
  return {
    id: newId(),
    name: input.name,
    type: 'model',
    assetId: input.assetId,
    assetFormat: input.assetFormat,
    assetName: input.assetName,
    position: spawnPosition(input.index ?? 0, [0, 0, 0]),
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    material: { ...DEFAULT_MATERIAL, color: '#ffffff', metalness: 0, roughness: 0.8, ...input.material },
    animation: { ...DEFAULT_ANIMATION },
    visible: true,
  };
}

export function createImageObject(input: { name: string; assetId?: string; width?: number; height?: number; index?: number }): SceneObject {
  const w = input.width && input.width > 0 ? input.width : 1;
  const h = input.height && input.height > 0 ? input.height : 1;
  const planeW = 2;
  const planeH = Math.max(0.05, (planeW * h) / w);
  return {
    id: newId(),
    name: input.name,
    type: 'image',
    assetId: input.assetId,
    assetFormat: 'image',
    assetName: input.name,
    position: spawnPosition(input.index ?? 0, [0, planeH / 2, 0]),
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
    material: { ...DEFAULT_MATERIAL, color: '#ffffff', metalness: 0, roughness: 1 },
    animation: { ...DEFAULT_ANIMATION },
    visible: true,
    size: [planeW, planeH],
  };
}

export const noAnimation = (): SceneAnimation => ({ type: 'none', speed: 1, amplitude: 0.3 });

// ─── normalisation (defensive loading of persisted data) ─────────────────────

const num = (v: unknown, d: number, min = -Infinity, max = Infinity): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return d;
  return Math.min(max, Math.max(min, n));
};
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : typeof v === 'string' ? v === 'true' : d);
const str = (v: unknown, d = '', max = 120): string => (typeof v === 'string' ? v.slice(0, max) : d);
const vec3 = (v: unknown, d: Vec3, min = -Infinity, max = Infinity): Vec3 => {
  const a = Array.isArray(v) ? v : [];
  return [num(a[0], d[0], min, max), num(a[1], d[1], min, max), num(a[2], d[2], min, max)];
};
const hex = (v: unknown, d: string): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);

const normalizeMaterial = (v: unknown): SceneMaterial => {
  const m = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    color: hex(m.color, DEFAULT_MATERIAL.color),
    metalness: num(m.metalness, DEFAULT_MATERIAL.metalness, 0, 1),
    roughness: num(m.roughness, DEFAULT_MATERIAL.roughness, 0, 1),
    emissive: hex(m.emissive, '#000000'),
    emissiveIntensity: num(m.emissiveIntensity, 0, 0, 10),
    opacity: num(m.opacity, 1, 0, 1),
    wireframe: bool(m.wireframe, false),
    flatShading: bool(m.flatShading, false),
  };
};

const normalizeAnimation = (v: unknown): SceneAnimation => {
  const a = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    type: ANIMATIONS.includes(a.type as AnimationType) ? (a.type as AnimationType) : 'none',
    speed: num(a.speed, 1, 0.05, 10),
    amplitude: num(a.amplitude, 0.3, 0, 3),
  };
};

export function normalizeObject(raw: unknown): SceneObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const type: ObjectType | null = r.type === 'primitive' || r.type === 'model' || r.type === 'image' ? r.type : null;
  if (!type) return null;
  if (type === 'primitive' && !PRIMITIVES.includes(r.primitive as PrimitiveKind)) return null;
  const scale = vec3(r.scale, [1, 1, 1], -100, 100).map((s) => (Math.abs(s) < 0.001 ? 0.001 : s)) as Vec3;
  const size: [number, number] | undefined = Array.isArray(r.size) && r.size.length === 2 && [r.size[0], r.size[1]].every((n) => typeof n === 'number' && n > 0) ? ([r.size[0], r.size[1]] as [number, number]) : undefined;
  return {
    id: str(r.id) || newId(),
    name: str(r.name, 'Object'),
    type,
    primitive: type === 'primitive' ? (r.primitive as PrimitiveKind) : undefined,
    assetId: typeof r.assetId === 'string' && r.assetId ? r.assetId : undefined,
    assetFormat: r.assetFormat === 'glb' || r.assetFormat === 'gltf' || r.assetFormat === 'obj' || r.assetFormat === 'image' ? r.assetFormat : undefined,
    assetName: typeof r.assetName === 'string' && r.assetName ? r.assetName : undefined,
    position: vec3(r.position, [0, 0, 0], -1e4, 1e4),
    rotation: vec3(r.rotation, [0, 0, 0], -1e4, 1e4),
    scale,
    material: normalizeMaterial(r.material),
    animation: normalizeAnimation(r.animation),
    visible: bool(r.visible, true),
    size: type === 'image' ? size : undefined,
  };
}

/** Accepts any persisted JSON and returns a complete, safe SceneState. */
export function normalizeScene(raw: unknown): SceneState {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const d = createDefaultScene();
  const lights = (r.lights && typeof r.lights === 'object' ? r.lights : {}) as Record<string, unknown>;
  const light = (v: unknown, def: SceneLight): SceneLight => {
    const l = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
    return { intensity: num(l.intensity, def.intensity, 0, 20), color: hex(l.color, def.color) };
  };
  const fog = (r.fog && typeof r.fog === 'object' ? r.fog : null) as Record<string, unknown> | null;
  const fogNear = fog ? num(fog.near, 8, 0, 1000) : 0;
  const fogFar = fog ? num(fog.far, 60, 1, 2000) : 0;
  const camera = (r.camera && typeof r.camera === 'object' ? r.camera : {}) as Record<string, unknown>;
  return {
    name: str(r.name, d.name),
    objects: (Array.isArray(r.objects) ? r.objects : []).map(normalizeObject).filter((o): o is SceneObject => o !== null).slice(0, 400),
    selectedId: null,
    environment: ENVIRONMENTS.includes(r.environment as EnvironmentPreset) ? (r.environment as EnvironmentPreset) : d.environment,
    background: hex(r.background, d.background),
    fog: fog && fogFar > fogNear ? { color: hex(fog.color, d.background), near: fogNear, far: fogFar } : null,
    lights: {
      ambient: light(lights.ambient, d.lights.ambient),
      key: { ...light(lights.key, d.lights.key), position: vec3((lights.key as Record<string, unknown> | undefined)?.position, d.lights.key.position, -100, 100), castShadow: bool((lights.key as Record<string, unknown> | undefined)?.castShadow, true) },
      fill: { ...light(lights.fill, d.lights.fill), position: vec3((lights.fill as Record<string, unknown> | undefined)?.position, d.lights.fill.position, -100, 100) },
      rim: { ...light(lights.rim, d.lights.rim), position: vec3((lights.rim as Record<string, unknown> | undefined)?.position, d.lights.rim.position, -100, 100) },
    },
    ground: { grid: bool((r.ground as Record<string, unknown> | undefined)?.grid, true), shadows: bool((r.ground as Record<string, unknown> | undefined)?.shadows, true) },
    camera: { position: vec3(camera.position, d.camera.position, -1e4, 1e4), fov: num(camera.fov, d.camera.fov, 10, 120) },
    autoRotate: bool(r.autoRotate, false),
    playing: bool(r.playing, true),
    speedMultiplier: num(r.speedMultiplier, 1, 0.1, 5),
    environmentIntensity: num(r.environmentIntensity, 1, 0, 4),
  };
}

/** True when the persisted value looks like a scene (has an objects array). */
export const looksLikeScene = (raw: unknown): boolean => Boolean(raw && typeof raw === 'object' && Array.isArray((raw as { objects?: unknown }).objects));

export const round3 = (n: number): number => Math.round(n * 1000) / 1000;
