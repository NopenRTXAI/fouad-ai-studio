/**
 * R3F canvas of the 3D Studio. Must be loaded client-only — `page.tsx` imports it
 * with `next/dynamic({ ssr: false })`.
 */
'use client';

import { Component, useCallback, useEffect, useRef, type ComponentRef, type ErrorInfo, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { Focus, TriangleAlert } from 'lucide-react';
import { useStrings } from '@/lib/i18n';
import { useStudio, type OrbitLike } from './store';
import { Gizmo, SceneObjects, isGizmoBusy } from './SceneObjects';
import { Ground, SceneBackdrop, SceneEnvironment, SceneLights } from './SceneEnvironment';
import { S, objectsCount } from './strings';

type OrbitImpl = ComponentRef<typeof OrbitControls>;

/** Registers renderer / scene / camera for imperative snapshot, export and framing. */
function Bridge() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const b = useStudio.getState().bridge;
    b.gl = gl;
    b.scene = scene;
    b.camera = camera as THREE.PerspectiveCamera;
    return () => {
      if (b.gl === gl) {
        b.gl = undefined;
        b.scene = undefined;
        b.camera = undefined;
      }
    };
  }, [gl, scene, camera]);
  return null;
}

/** Orbit controls: default for the gizmo (disabled while dragging) and the turntable. */
function OrbitRig() {
  const dragging = useStudio((s) => s.dragging);
  const autoRotate = useStudio((s) => s.scene.autoRotate);
  const controls = useThree((s) => s.controls) as unknown as OrbitImpl | null;
  useEffect(() => {
    const b = useStudio.getState().bridge;
    b.controls = controls as unknown as OrbitLike | null;
    return () => {
      b.controls = null;
    };
  }, [controls]);
  return <OrbitControls makeDefault enableDamping dampingFactor={0.08} autoRotate={autoRotate} autoRotateSpeed={1.2} enabled={!dragging} minDistance={0.2} maxDistance={150} target={[0, 0, 0]} />;
}

/** Smoothly moves the camera towards `cameraGoal` (reset / frame / project open). Keeps FOV in sync. */
function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null;
  const token = useStudio((s) => s.cameraGoalToken);
  const goal = useRef<{ pos: THREE.Vector3; tgt: THREE.Vector3 } | null>(null);

  useEffect(() => {
    const g = useStudio.getState().cameraGoal;
    goal.current = g ? { pos: new THREE.Vector3(g.position[0], g.position[1], g.position[2]), tgt: new THREE.Vector3(g.target[0], g.target[1], g.target[2]) } : null;
  }, [token]);

  const fov = useStudio((s) => s.scene.camera.fov);
  useEffect(() => {
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }, [fov, camera]);

  useFrame((_, delta) => {
    const g = goal.current;
    if (!g) return;
    const k = 1 - Math.exp(-Math.min(delta, 0.1) * 7);
    camera.position.lerp(g.pos, k);
    controls?.target.lerp(g.tgt, k);
    const arrived = camera.position.distanceToSquared(g.pos) < 1e-5 && (!controls || controls.target.distanceToSquared(g.tgt) < 1e-5);
    if (arrived) {
      camera.position.copy(g.pos);
      if (controls) controls.target.copy(g.tgt);
      goal.current = null;
    }
  });
  return null;
}

// ─── DOM overlays ────────────────────────────────────────────────────────────

function ViewportOverlay() {
  const { s } = useStrings(S);
  const mode = useStudio((s) => s.mode);
  const count = useStudio((s) => s.scene.objects.length);
  const autoRotate = useStudio((s) => s.scene.autoRotate);
  const label = mode === 'translate' ? s.move : mode === 'rotate' ? s.rotate : s.scale;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3">
      <span className="glass hidden rounded-full px-3 py-1 text-[11px] text-mist-300 md:inline-block">{s.hintShortcuts}</span>
      <span className="ms-auto flex items-center gap-2 rounded-full border border-white/[0.06] bg-ink-900/70 px-3 py-1 text-[11px] text-mist-200 tabular-nums backdrop-blur-md">
        <Focus className="h-3.5 w-3.5 text-accent-300" />
        {label} · {objectsCount(s, count)}
        {autoRotate && <span className="ms-1 rounded-full bg-accent-500/20 px-1.5 text-accent-300">{s.autoRotate}</span>}
      </span>
    </div>
  );
}

function ViewportError({ message }: { message: string }) {
  const { s } = useStrings(S);
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-danger-500/15 text-danger-400">
        <TriangleAlert className="h-6 w-6" />
      </div>
      <h3 className="font-display text-sm font-semibold text-white">{s.webglError}</h3>
      <p className="max-w-sm text-xs leading-relaxed text-mist-400">{s.webglErrorDesc}</p>
      <p className="max-w-sm break-words text-[10px] text-mist-500">{message}</p>
    </div>
  );
}

class ViewportBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[studio3d] viewport crashed', error, info.componentStack);
  }
  render() {
    return this.state.error ? <ViewportError message={this.state.error.message} /> : this.props.children;
  }
}

// ─── canvas ───────────────────────────────────────────────────────────────────

export default function Viewport() {
  const initial = useStudio.getState().scene.camera; // mount-time only; later changes go through CameraRig
  const onPointerMissed = useCallback((e: MouseEvent) => {
    if (e.button !== 0 || isGizmoBusy()) return;
    const st = useStudio.getState();
    if (st.dragging) return;
    st.select(null);
  }, []);

  return (
    <ViewportBoundary>
      <div className="relative h-full w-full overflow-hidden rounded-2xl">
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{ antialias: true, preserveDrawingBuffer: true }}
          camera={{ fov: initial.fov, position: [initial.position[0], initial.position[1], initial.position[2]], near: 0.05, far: 400 }}
          onPointerMissed={onPointerMissed}
          style={{ position: 'absolute', inset: 0 }}
        >
          <Bridge />
          <SceneBackdrop />
          <SceneEnvironment />
          <SceneLights />
          <Ground />
          <SceneObjects />
          <Gizmo />
          <OrbitRig />
          <CameraRig />
        </Canvas>
        <ViewportOverlay />
      </div>
    </ViewportBoundary>
  );
}
