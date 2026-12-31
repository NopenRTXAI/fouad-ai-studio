/**
 * Client-side zustand store for the 3D Studio.
 *
 * `scene` is the JSON-serialisable SceneState (saved into projects). Everything
 * that cannot be serialised — parsed THREE objects, textures, mesh refs — lives
 * in `runtime` / `meshes` / `bakers` / `bridge`, keyed by object id.
 */
import { create } from 'zustand';
import type * as THREE from 'three';
import type { AssetFormat, InspectorTab, MaterialKey, SceneAnimation, SceneMaterial, SceneObject, SceneState, TransformMode, Vec3 } from './types';
import { createDefaultScene, MATERIAL_KEYS, round3 } from './types';

export interface ModelRuntime {
  kind: 'model';
  /** Parsed root (glTF scene or OBJ group). */
  object?: THREE.Object3D;
  /** Normalisation wrapper: `<group position={offset} scale={scale}>` around the root. */
  scale: number;
  offset: Vec3;
  /** Local bounds after normalisation — selection outline and camera framing. */
  box?: THREE.Box3;
  /** Representative material averaged from the model's own materials. */
  rep?: SceneMaterial;
  /** Material keys currently overridden on the loaded meshes. */
  applied: Set<MaterialKey>;
  format?: AssetFormat;
  loading: boolean;
  error?: string;
}

export interface ImageRuntime {
  kind: 'image';
  texture?: THREE.Texture;
  loading: boolean;
  error?: string;
}

export type RuntimeObject = ModelRuntime | ImageRuntime;

export interface CameraGoal {
  position: Vec3;
  target: Vec3;
}

/** Structural shape of drei/three OrbitControls (avoids importing drei into the store). */
export interface OrbitLike {
  enabled: boolean;
  target: THREE.Vector3;
  update: () => void;
}

/** Mutable handles registered by components living inside the R3F canvas. */
export interface ViewportBridge {
  gl?: THREE.WebGLRenderer;
  scene?: THREE.Scene;
  camera?: THREE.PerspectiveCamera;
  controls?: OrbitLike | null;
}

export interface ProjectRef {
  id: string | null;
  name: string;
  dirty: boolean;
}

export interface StudioStore {
  scene: SceneState;
  runtime: Record<string, RuntimeObject>;
  meshes: Record<string, THREE.Object3D>;
  /** Per-object "bake animation into base transform" callbacks (invoked when a gizmo drag starts). */
  bakers: Record<string, () => void>;
  bridge: ViewportBridge;
  project: ProjectRef;
  mode: TransformMode;
  dragging: boolean;
  tab: InspectorTab;
  cameraGoal: CameraGoal | null;
  cameraGoalToken: number;
  /** Bumped (debounced) when geometry/transforms settle — soft shadows re-render on change. */
  revision: number;
  hydrated: boolean;

  select: (id: string | null) => void;
  setTab: (tab: InspectorTab) => void;
  setMode: (mode: TransformMode) => void;
  setDragging: (v: boolean) => void;
  setCameraGoal: (goal: CameraGoal) => void;
  loadScene: (scene: SceneState, project?: ProjectRef | null) => void;
  patchScene: (patch: Partial<SceneState>) => void;
  addObject: (obj: SceneObject, runtime?: RuntimeObject) => void;
  updateObject: (id: string, patch: Partial<Omit<SceneObject, 'id'>>) => void;
  updateMaterial: (id: string, patch: Partial<SceneMaterial>) => void;
  updateAnimation: (id: string, patch: Partial<SceneAnimation>) => void;
  renameObject: (id: string, name: string) => void;
  toggleVisibility: (id: string) => void;
  removeObject: (id: string) => void;
  setRuntime: (id: string, patch: Partial<RuntimeObject>) => void;
  clearRuntime: (id: string) => void;
  registerMesh: (id: string, mesh: THREE.Object3D | null) => void;
  registerBaker: (id: string, fn: (() => void) | null) => void;
  setProject: (p: ProjectRef) => void;
  setHydrated: () => void;
  bumpRevision: () => void;
}

const TEXTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'displacementMap', 'specularMap', 'envMap'] as const;

/** Frees GPU resources of a parsed model / texture. */
export function disposeRuntime(rt: RuntimeObject) {
  if (rt.kind === 'image') {
    rt.texture?.dispose();
    return;
  }
  rt.object?.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
    for (const m of mats) {
      const holder = m as unknown as Record<(typeof TEXTURE_SLOTS)[number], THREE.Texture | undefined>;
      for (const slot of TEXTURE_SLOTS) holder[slot]?.dispose();
      m.dispose();
    }
  });
}

const roundVec = (v: Vec3): Vec3 => [round3(v[0]), round3(v[1]), round3(v[2])];

let revisionTimer: ReturnType<typeof setTimeout> | null = null;
/** Debounced revision bump so drags/sliders re-render soft shadows only once they settle. */
export function scheduleRevision() {
  if (revisionTimer) clearTimeout(revisionTimer);
  revisionTimer = setTimeout(() => {
    revisionTimer = null;
    useStudio.getState().bumpRevision();
  }, 160);
}

export const useStudio = create<StudioStore>()((set, get) => {
  const markDirty = (s: StudioStore): ProjectRef => ({ ...s.project, dirty: true });
  const patchObject = (id: string, fn: (o: SceneObject) => SceneObject): Partial<StudioStore> | null => {
    const s = get();
    const idx = s.scene.objects.findIndex((o) => o.id === id);
    if (idx === -1) return null;
    const objects = s.scene.objects.slice();
    objects[idx] = fn(objects[idx]);
    return { scene: { ...s.scene, objects }, project: markDirty(s) };
  };
  return {
    scene: createDefaultScene(),
    runtime: {},
    meshes: {},
    bakers: {},
    bridge: {},
    project: { id: null, name: '', dirty: false },
    mode: 'translate',
    dragging: false,
    tab: 'object',
    cameraGoal: null,
    cameraGoalToken: 0,
    revision: 0,
    hydrated: false,

    select: (id) => set((s) => (s.scene.selectedId === id ? {} : { scene: { ...s.scene, selectedId: id } })),
    setTab: (tab) => set((s) => (s.tab === tab ? {} : { tab })),
    setMode: (mode) => set((s) => (s.mode === mode ? {} : { mode })),
    setDragging: (v) => {
      if (get().dragging === v) return;
      set({ dragging: v });
      if (!v) scheduleRevision();
    },
    setCameraGoal: (goal) => set((s) => ({ cameraGoal: goal, cameraGoalToken: s.cameraGoalToken + 1 })),

    loadScene: (scene, project = null) => {
      const s = get();
      for (const rt of Object.values(s.runtime)) disposeRuntime(rt);
      set({
        scene,
        runtime: {},
        meshes: {},
        bakers: {},
        project: project ? { id: project.id, name: project.name || scene.name, dirty: false } : { id: null, name: scene.name, dirty: false },
        dragging: false,
        cameraGoal: { position: [...scene.camera.position], target: [0, 0, 0] },
        cameraGoalToken: s.cameraGoalToken + 1,
        revision: s.revision + 1,
      });
    },

    patchScene: (patch) => {
      const p = { ...patch };
      if (p.camera && (!p.camera.position.every(Number.isFinite) || !Number.isFinite(p.camera.fov))) delete p.camera;
      set((s) => ({ scene: { ...s.scene, ...p }, project: markDirty(s) }));
      if ('ground' in patch) scheduleRevision();
    },

    addObject: (obj, runtime) =>
      set((s) => ({
        scene: { ...s.scene, objects: [...s.scene.objects, obj], selectedId: obj.id },
        runtime: runtime ? { ...s.runtime, [obj.id]: runtime } : s.runtime,
        project: markDirty(s),
        revision: s.revision + 1,
      })),

    updateObject: (id, patch) => {
      const next = patchObject(id, (o) => ({ ...o, ...patch }));
      if (!next) return;
      set(next);
      if ('position' in patch || 'rotation' in patch || 'scale' in patch) scheduleRevision();
    },

    updateMaterial: (id, patch) => {
      const next = patchObject(id, (o) => ({ ...o, material: { ...o.material, ...patch } }));
      if (next) set(next);
    },

    updateAnimation: (id, patch) => {
      const next = patchObject(id, (o) => ({ ...o, animation: { ...o.animation, ...patch } }));
      if (next) set(next);
    },

    renameObject: (id, name) => {
      const next = patchObject(id, (o) => ({ ...o, name: name.trim() || o.name }));
      if (next) set(next);
    },

    toggleVisibility: (id) => {
      const next = patchObject(id, (o) => ({ ...o, visible: !o.visible }));
      if (next) {
        set(next);
        scheduleRevision();
      }
    },

    removeObject: (id) => {
      const s = get();
      const idx = s.scene.objects.findIndex((o) => o.id === id);
      if (idx === -1) return;
      const objects = s.scene.objects.slice();
      objects.splice(idx, 1);
      const runtime = { ...s.runtime };
      const meshes = { ...s.meshes };
      const bakers = { ...s.bakers };
      const rt = runtime[id];
      delete runtime[id];
      delete meshes[id];
      delete bakers[id];
      set({ scene: { ...s.scene, objects, selectedId: s.scene.selectedId === id ? null : s.scene.selectedId }, runtime, meshes, bakers, project: markDirty(s), dragging: false, revision: s.revision + 1 });
      if (rt) disposeRuntime(rt);
    },

    // Merge a runtime record. A freshly parsed model replaces (and disposes) the previous one.
    setRuntime: (id, patch) => {
      const s = get();
      const prev = s.runtime[id];
      if (!prev || prev.kind !== patch.kind) {
        if (prev) disposeRuntime(prev);
        set({ runtime: { ...s.runtime, [id]: patch as RuntimeObject }, revision: s.revision + 1 });
        return;
      }
      const replacesObject = prev.kind === 'model' && patch.kind === 'model' && patch.object !== undefined && patch.object !== prev.object;
      if (replacesObject && prev.object) disposeRuntime(prev);
      const merged: RuntimeObject = { ...prev, ...patch } as RuntimeObject;
      set({ runtime: { ...s.runtime, [id]: merged }, revision: s.revision + 1 });
    },

    clearRuntime: (id) => {
      const s = get();
      const rt = s.runtime[id];
      if (!rt) return;
      const runtime = { ...s.runtime };
      delete runtime[id];
      set({ runtime, revision: s.revision + 1 });
      disposeRuntime(rt);
    },

    registerMesh: (id, mesh) => {
      if (get().meshes[id] === (mesh ?? undefined)) return;
      const meshes = { ...get().meshes };
      if (mesh) meshes[id] = mesh;
      else delete meshes[id];
      set({ meshes });
    },

    registerBaker: (id, fn) => {
      if (fn) get().bakers[id] = fn;
      else delete get().bakers[id];
    },

    setProject: (p) => set({ project: p }),
    setHydrated: () => set({ hydrated: true }),
    bumpRevision: () => set((s) => ({ revision: s.revision + 1 })),
  };
});

/** The selected object (or null) — for imperative code (gizmo, export, snapshot). */
export const getSelected = (): SceneObject | null => {
  const { scene } = useStudio.getState();
  return scene.objects.find((o) => o.id === scene.selectedId) ?? null;
};

/** Which material properties make sense for an object type. */
export const editableMaterialKeys = (type: SceneObject['type']): MaterialKey[] => (type === 'image' ? ['color', 'opacity', 'wireframe'] : [...MATERIAL_KEYS]);

/** Gizmo → store: only the channels of the active mode (others may carry animation offsets). */
export const writeTransformFromMesh = (id: string, mesh: THREE.Object3D, mode: TransformMode) => {
  const { updateObject } = useStudio.getState();
  if (mode === 'translate') updateObject(id, { position: roundVec([mesh.position.x, mesh.position.y, mesh.position.z]) });
  else if (mode === 'rotate') updateObject(id, { rotation: roundVec([mesh.rotation.x, mesh.rotation.y, mesh.rotation.z]) });
  else {
    const clampS = (v: number) => (Math.abs(v) < 0.001 ? 0.001 : round3(v));
    updateObject(id, { scale: [clampS(mesh.scale.x), clampS(mesh.scale.y), clampS(mesh.scale.z)] });
  }
};
