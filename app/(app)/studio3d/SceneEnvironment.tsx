/**
 * Lighting, environment presets (Lightformer rigs rendered by `<Environment>`),
 * backdrop colour / fog and the ground (grid + shadows) of the 3D Studio viewport.
 */
'use client';

import { memo, useLayoutEffect, useRef, type ReactNode } from 'react';
import { ContactShadows, Environment, Grid, Lightformer } from '@react-three/drei';
import type * as THREE from 'three';
import { useStudio } from './store';
import type { EnvironmentPreset, SceneKeyLight } from './types';

// ─── environment rigs ────────────────────────────────────────────────────────

function StudioRig() {
  return (
    <>
      {/* soft ceiling panel + overhead ring */}
      <Lightformer intensity={2} position={[0, 5, 0]} scale={[10, 10, 1]} />
      <Lightformer form="ring" intensity={3} position={[0, 3, 0]} scale={7} />
      {/* ring of six white soft boxes around the subject */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return <Lightformer key={i} intensity={1.6} position={[Math.cos(a) * 6, 1.8, Math.sin(a) * 6]} scale={[3, 4, 1]} />;
      })}
    </>
  );
}

function SunsetRig() {
  return (
    <>
      <Lightformer color="#ff7a3d" intensity={4} position={[-6, 1.5, 2]} scale={[8, 4, 1]} />
      <Lightformer color="#3b6cff" intensity={1.5} position={[6, 3, -3]} scale={[6, 3, 1]} />
      <Lightformer color="#ffd0a8" intensity={1} position={[0, 5, 0]} scale={8} />
    </>
  );
}

function NeonRig() {
  return (
    <>
      <Lightformer color="#ff2bd6" intensity={5} position={[-5, 1, 0]} scale={[6, 3, 1]} />
      <Lightformer color="#22d3ee" intensity={5} position={[5, 1, 0]} scale={[6, 3, 1]} />
      <Lightformer color="#7c3aed" intensity={2} position={[0, 4, -5]} scale={[5, 2, 1]} />
      <Lightformer color="#ffffff" intensity={0.5} position={[0, 5, 0]} scale={6} />
    </>
  );
}

function NightRig() {
  return (
    <>
      <Lightformer color="#3a5bff" intensity={0.8} position={[0, 4, -3]} scale={[6, 3, 1]} />
      <Lightformer color="#6b7cff" intensity={0.4} position={[4, 1, 3]} scale={[4, 2, 1]} />
      <Lightformer color="#1b2a6b" intensity={0.3} position={[0, 5, 0]} scale={8} />
    </>
  );
}

const RIGS: Record<Exclude<EnvironmentPreset, 'none'>, () => ReactNode> = { studio: StudioRig, sunset: SunsetRig, neon: NeonRig, night: NightRig };

/** Memoised so cube-map renders happen only when the preset itself changes. */
const EnvironmentPresetView = memo(function EnvironmentPresetView({ preset, intensity }: { preset: Exclude<EnvironmentPreset, 'none'>; intensity: number }) {
  const Rig = RIGS[preset];
  return (
    <Environment resolution={256} frames={1} environmentIntensity={intensity}>
      <Rig />
    </Environment>
  );
});

export function SceneEnvironment() {
  const preset = useStudio((s) => s.scene.environment);
  const intensity = useStudio((s) => s.scene.environmentIntensity);
  if (preset === 'none') return null;
  return <EnvironmentPresetView preset={preset} intensity={intensity} />;
}

export function SceneBackdrop() {
  const background = useStudio((s) => s.scene.background);
  const fog = useStudio((s) => s.scene.fog);
  return (
    <>
      <color attach="background" args={[background]} />
      {fog && <fog attach="fog" args={[fog.color, fog.near, fog.far]} />}
    </>
  );
}

// ─── direct lights ────────────────────────────────────────────────────────────

/** Key light with a wide shadow frustum (three only re-projects the shadow camera when asked). */
function KeyLight({ light }: { light: SceneKeyLight }) {
  const ref = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    const l = ref.current;
    if (!l) return;
    const cam = l.shadow.camera;
    cam.left = -12;
    cam.right = 12;
    cam.top = 12;
    cam.bottom = -12;
    cam.near = 0.5;
    cam.far = 60;
    cam.updateProjectionMatrix();
  }, []);
  return <directionalLight ref={ref} intensity={light.intensity} color={light.color} position={light.position} castShadow={light.castShadow} shadow-mapSize={[2048, 2048]} shadow-bias={-0.0002} shadow-normalBias={0.03} />;
}

export function SceneLights() {
  const lights = useStudio((s) => s.scene.lights);
  const { ambient, key, fill, rim } = lights;
  return (
    <>
      <ambientLight intensity={ambient.intensity} color={ambient.color} />
      <KeyLight light={key} />
      <directionalLight intensity={fill.intensity} color={fill.color} position={fill.position} />
      <directionalLight intensity={rim.intensity} color={rim.color} position={rim.position} />
    </>
  );
}

// ─── ground ───────────────────────────────────────────────────────────────────

export function Ground() {
  const grid = useStudio((s) => s.scene.ground.grid);
  const shadows = useStudio((s) => s.scene.ground.shadows);
  const revision = useStudio((s) => s.revision);
  const animating = useStudio((s) => s.scene.playing && s.scene.objects.some((o) => o.visible && o.animation.type !== 'none'));
  return (
    <>
      {grid && (
        <Grid
          args={[20, 20]}
          cellSize={0.5}
          cellThickness={0.6}
          cellColor="#2e2e44"
          sectionSize={2.5}
          sectionThickness={1.1}
          sectionColor="#8b5cf6"
          fadeDistance={45}
          fadeStrength={1.4}
          infiniteGrid
          followCamera={false}
          position={[0, 0, 0]}
        />
      )}
      {shadows && (
        <>
          {/* shadow catcher: real cast shadows from the key light */}
          <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]} receiveShadow>
            <planeGeometry args={[200, 200]} />
            <shadowMaterial transparent opacity={0.32} />
          </mesh>
          {/* soft contact shadows; re-rendered once per revision, continuously while animating */}
          <ContactShadows key={revision} position={[0, 0.001, 0]} opacity={0.5} scale={40} blur={2.2} far={8} resolution={256} frames={animating ? Infinity : 1} color="#000000" />
        </>
      )}
    </>
  );
}
