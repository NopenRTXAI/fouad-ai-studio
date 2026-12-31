/**
 * Scene objects inside the R3F canvas: primitives, imported models, image planes,
 * the transform gizmo and the per-object animation loop.
 */
'use client';

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { TransformControls } from '@react-three/drei';
import * as THREE from 'three';
import { MATERIAL_KEYS, PRIMITIVE_SPECS, round3, type PrimitiveKind, type SceneMaterial, type SceneObject } from './types';
import { applyMaterialPatch } from './loader';
import { useStudio, writeTransformFromMesh } from './store';

// ─── gizmo interaction guard (background clicks right after a gizmo drag must not deselect) ───
let gizmoBusyUntil = 0;
export const noteGizmoInteraction = () => {
  gizmoBusyUntil = performance.now() + 400;
};
export const isGizmoBusy = () => performance.now() < gizmoBusyUntil;

// ─── animation ────────────────────────────────────────────────────────────────

/** Applies the animated pose for `phase` (radians already weighted by speed) to the group. */
function animatedPose(g: THREE.Object3D, o: SceneObject, p: number) {
  const a = o.animation;
  switch (a.type) {
    case 'spin':
      g.position.set(o.position[0], o.position[1], o.position[2]);
      g.rotation.set(o.rotation[0], o.rotation[1] + p, o.rotation[2]);
      g.scale.set(o.scale[0], o.scale[1], o.scale[2]);
      break;
    case 'bob':
      g.position.set(o.position[0], o.position[1] + Math.sin(p * 2) * a.amplitude, o.position[2]);
      g.rotation.set(o.rotation[0], o.rotation[1], o.rotation[2]);
      g.scale.set(o.scale[0], o.scale[1], o.scale[2]);
      break;
    case 'orbit': {
      const r = Math.hypot(o.position[0], o.position[2]);
      const a0 = Math.atan2(o.position[2], o.position[0]);
      const ang = a0 + p;
      g.position.set(r * Math.cos(ang), o.position[1], r * Math.sin(ang));
      g.rotation.set(o.rotation[0], o.rotation[1], o.rotation[2]);
      g.scale.set(o.scale[0], o.scale[1], o.scale[2]);
      break;
    }
    case 'pulse': {
      const k = 1 + Math.sin(p * 2) * a.amplitude * 0.5;
      g.position.set(o.position[0], o.position[1], o.position[2]);
      g.rotation.set(o.rotation[0], o.rotation[1], o.rotation[2]);
      g.scale.set(o.scale[0] * k, o.scale[1] * k, o.scale[2] * k);
      break;
    }
    default:
      g.position.set(o.position[0], o.position[1], o.position[2]);
      g.rotation.set(o.rotation[0], o.rotation[1], o.rotation[2]);
      g.scale.set(o.scale[0], o.scale[1], o.scale[2]);
  }
}

/** The current animated pose becomes the new base pose (called when a gizmo drag starts). */
function bakePose(o: SceneObject, p: number): Partial<SceneObject> | null {
  if (p === 0 || o.animation.type === 'none') return null;
  const tmp = new THREE.Object3D();
  animatedPose(tmp, o, p);
  return {
    position: [round3(tmp.position.x), round3(tmp.position.y), round3(tmp.position.z)],
    rotation: [round3(tmp.rotation.x), round3(tmp.rotation.y), round3(tmp.rotation.z)],
    scale: [round3(tmp.scale.x), round3(tmp.scale.y), round3(tmp.scale.z)],
  };
}

// ─── geometry / selection helpers ────────────────────────────────────────────

function PrimitiveGeometry({ kind }: { kind: PrimitiveKind }) {
  const a = PRIMITIVE_SPECS[kind].args;
  switch (kind) {
    case 'box':
      return <boxGeometry args={[a[0], a[1], a[2]]} />;
    case 'sphere':
      return <sphereGeometry args={[a[0], a[1], a[2]]} />;
    case 'cylinder':
      return <cylinderGeometry args={[a[0], a[1], a[2], a[3]]} />;
    case 'torusKnot':
      return <torusKnotGeometry args={[a[0], a[1], a[2], a[3]]} />;
    case 'cone':
      return <coneGeometry args={[a[0], a[1], a[2]]} />;
    case 'plane':
      return <planeGeometry args={[a[0], a[1]]} />;
    case 'torus':
      return <torusGeometry args={[a[0], a[1], a[2], a[3]]} />;
    case 'capsule':
      return <capsuleGeometry args={[a[0], a[1], a[2], a[3]]} />;
  }
}

function SelectionBox({ box }: { box: THREE.Box3 }) {
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const sx = Math.max(size.x, 0.03);
  const sy = Math.max(size.y, 0.03);
  const sz = Math.max(size.z, 0.03);
  const geo = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, sy, sz)), [sx, sy, sz]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <lineSegments geometry={geo} position={[center.x, center.y, center.z]} renderOrder={20}>
      <lineBasicMaterial color="#67e8f9" transparent opacity={0.55} depthTest={false} toneMapped={false} />
    </lineSegments>
  );
}

function Placeholder({ error }: { error?: boolean }) {
  return (
    <mesh position={[0, 0.5, 0]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshBasicMaterial color={error ? '#f87171' : '#a78bfa'} wireframe transparent opacity={error ? 0.5 : 0.25} />
    </mesh>
  );
}

const sameSet = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((k) => b.has(k));
const differs = (a: SceneMaterial[keyof SceneMaterial], b: SceneMaterial[keyof SceneMaterial]) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) > 1e-3 : a !== b);

// ─── object view ──────────────────────────────────────────────────────────────

interface ViewProps {
  obj: SceneObject;
  selected: boolean;
}

const SceneObjectView = memo(function SceneObjectView({ obj, selected }: ViewProps) {
  const id = obj.id;
  const group = useRef<THREE.Group>(null);
  const runtime = useStudio((s) => s.runtime[id]);
  const registerMesh = useStudio((s) => s.registerMesh);
  const registerBaker = useStudio((s) => s.registerBaker);
  const dragging = useStudio((s) => s.dragging);
  const latest = useRef(obj);
  latest.current = obj;
  const phase = useRef(0);
  const wasAnimated = useRef(false);

  // Gizmo attach point + drag-start baker registration.
  useLayoutEffect(() => {
    registerMesh(id, group.current);
    return () => registerMesh(id, null);
  }, [id, registerMesh]);
  useEffect(() => {
    registerBaker(id, () => {
      const baked = bakePose(latest.current, phase.current);
      phase.current = 0;
      if (!baked) return;
      // Keep the frame loop in sync immediately (React commits the store update a tick later).
      latest.current = { ...latest.current, ...baked };
      useStudio.getState().updateObject(id, baked);
    });
    return () => registerBaker(id, null);
  }, [id, registerBaker]);
  // A new animation preset starts at phase zero.
  useEffect(() => {
    phase.current = 0;
  }, [obj.animation.type]);

  const isDraggingThis = dragging && selected;
  // Base pose follows the JSON unless the gizmo owns the transform (drag) or an animation writes it every frame.
  useLayoutEffect(() => {
    if (!group.current || isDraggingThis) return;
    if (obj.animation.type === 'none' || !wasAnimated.current) {
      const g = group.current;
      g.position.set(obj.position[0], obj.position[1], obj.position[2]);
      g.rotation.set(obj.rotation[0], obj.rotation[1], obj.rotation[2]);
      g.scale.set(obj.scale[0], obj.scale[1], obj.scale[2]);
    }
  }, [obj.position, obj.rotation, obj.scale, obj.animation.type, isDraggingThis]);

  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const o = latest.current;
    const st = useStudio.getState();
    if (o.animation.type === 'none' || (st.dragging && st.scene.selectedId === id)) {
      if (wasAnimated.current) {
        animatedPose(g, o, 0);
        wasAnimated.current = false;
      }
      return;
    }
    if (st.scene.playing) phase.current += Math.min(delta, 0.1) * o.animation.speed * st.scene.speedMultiplier;
    animatedPose(g, o, phase.current);
    wasAnimated.current = true;
  });

  // Imported models: apply only the material keys that differ from the model's own materials.
  const rtObject = runtime?.kind === 'model' ? runtime.object : null;
  const rtRep = runtime?.kind === 'model' ? runtime.rep : null;
  const rtApplied = runtime?.kind === 'model' ? runtime.applied : null;
  useEffect(() => {
    if (obj.type !== 'model' || !rtObject || !rtRep || !rtApplied) return;
    const keys = MATERIAL_KEYS.filter((k) => differs(obj.material[k], rtRep[k]) || rtApplied.has(k));
    if (!keys.length) return;
    const patch: Record<string, string | number | boolean> = {};
    for (const k of keys) patch[k] = obj.material[k];
    applyMaterialPatch(rtObject, patch as Partial<SceneMaterial>);
    const stillApplied = new Set(keys.filter((k) => differs(obj.material[k], rtRep[k])));
    if (!sameSet(stillApplied, rtApplied)) useStudio.getState().setRuntime(id, { kind: 'model', applied: stillApplied });
  }, [obj.material, obj.type, id, rtObject, rtRep, rtApplied]);

  const m = obj.material;
  const model = runtime?.kind === 'model' ? runtime : null;
  const image = runtime?.kind === 'image' ? runtime : null;
  const placeholder = (obj.type === 'model' && !model?.object) || (obj.type === 'image' && !image?.texture);

  const selectionBox = useMemo(() => {
    if (!selected) return null;
    if (obj.type === 'model' && model?.box) return model.box.clone();
    if (obj.type === 'image') {
      const [w, h] = obj.size ?? [2, 2];
      return new THREE.Box3(new THREE.Vector3(-w / 2, -h / 2, -0.01), new THREE.Vector3(w / 2, h / 2, 0.01));
    }
    const e = obj.primitive ? PRIMITIVE_SPECS[obj.primitive].extents : [0.5, 0.5, 0.5];
    return new THREE.Box3(new THREE.Vector3(-e[0], -e[1], -e[2]), new THREE.Vector3(e[0], e[1], e[2]));
  }, [selected, obj.type, obj.primitive, obj.size, model?.box]);

  const onSelect = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const st = useStudio.getState();
    if (isGizmoBusy() || st.dragging) return;
    st.select(id);
  }, [id]);

  return (
    <group ref={group} visible={obj.visible} onClick={onSelect} onPointerOver={() => (document.body.style.cursor = 'pointer')} onPointerOut={() => (document.body.style.cursor = '')}>
      {obj.type === 'primitive' && obj.primitive && (
        <mesh castShadow receiveShadow>
          <PrimitiveGeometry kind={obj.primitive} />
          <meshStandardMaterial
            key={obj.material.flatShading ? 'flat' : 'smooth'}
            color={m.color}
            metalness={m.metalness}
            roughness={m.roughness}
            emissive={m.emissive}
            emissiveIntensity={m.emissiveIntensity}
            opacity={m.opacity}
            transparent={m.opacity < 0.999}
            wireframe={m.wireframe}
            flatShading={m.flatShading}
            side={obj.primitive === 'plane' ? THREE.DoubleSide : THREE.FrontSide}
          />
        </mesh>
      )}
      {obj.type === 'model' && model?.object && (
        <group position={model.offset} scale={model.scale}>
          <primitive object={model.object} />
        </group>
      )}
      {obj.type === 'image' && image?.texture && (
        <mesh castShadow receiveShadow>
          <planeGeometry args={[obj.size?.[0] ?? 2, obj.size?.[1] ?? 2]} />
          <meshBasicMaterial map={image.texture} color={m.color} opacity={m.opacity} transparent={m.opacity < 0.999} wireframe={m.wireframe} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      )}
      {placeholder && <Placeholder error={Boolean(runtime?.error)} />}
      {selectionBox && <SelectionBox box={selectionBox} />}
    </group>
  );
});

export function SceneObjects() {
  const objects = useStudio((s) => s.scene.objects);
  const selectedId = useStudio((s) => s.scene.selectedId);
  return (
    <group>
      {objects.map((o) => (
        <SceneObjectView key={o.id} obj={o} selected={o.id === selectedId} />
      ))}
    </group>
  );
}

// ─── transform gizmo ──────────────────────────────────────────────────────────

export function Gizmo() {
  const selectedId = useStudio((s) => s.scene.selectedId);
  const target = useStudio((s) => (selectedId ? (s.meshes[selectedId] ?? null) : null));
  const mode = useStudio((s) => s.mode);

  const onObjectChange = useCallback(() => {
    const st = useStudio.getState();
    const g = st.scene.selectedId ? st.meshes[st.scene.selectedId] : null;
    if (st.scene.selectedId && g) writeTransformFromMesh(st.scene.selectedId, g, st.mode);
  }, []);
  const onMouseDown = useCallback(() => {
    const st = useStudio.getState();
    noteGizmoInteraction();
    st.setDragging(true);
    if (st.scene.selectedId) st.bakers[st.scene.selectedId]?.();
  }, []);
  const onMouseUp = useCallback(() => {
    noteGizmoInteraction();
    useStudio.getState().setDragging(false);
  }, []);

  useEffect(() => {
    const onUp = () => {
      if (useStudio.getState().dragging) useStudio.getState().setDragging(false);
    };
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (useStudio.getState().dragging) useStudio.getState().setDragging(false);
    };
  }, []);

  if (!target) return null;
  return <TransformControls object={target} mode={mode} size={0.85} onObjectChange={onObjectChange} onMouseDown={onMouseDown} onMouseUp={onMouseUp} />;
}
