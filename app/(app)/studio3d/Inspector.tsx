/**
 * Right panel / inspector with five tabs: Object (transform), Material, Lighting,
 * Environment (preset · background · fog · ground · camera) and Animation.
 */
'use client';

import { Box, Camera, Grid3x3, Orbit, Palette, Pause, Play, RotateCcw, Sun, Target } from 'lucide-react';
import { Button, ChipGroup, EmptyState, Input, Slider, Toggle } from '@/components/ui';
import { useStrings } from '@/lib/i18n';
import { ANIMATIONS, DEFAULT_LIGHTS, ENVIRONMENTS, PRIMITIVE_SPECS, SPAWN_COLORS, type AnimationType, type EnvironmentPreset, type InspectorTab, type MaterialKey, type SceneObject, type SceneLight, type Vec3 } from './types';
import { editableMaterialKeys, useStudio } from './store';
import { resetCamera, frameSelected } from './actions';
import { S, type StringKey } from './strings';
import { ColorField, IconTabs, SectionLabel, Vec3Control, type IconTab } from './ui';

const ANIM_LABEL: Record<AnimationType, StringKey> = { none: 'animNone', spin: 'animSpin', bob: 'animBob', orbit: 'animOrbit', pulse: 'animPulse' };
const ENV_LABEL: Record<EnvironmentPreset, StringKey> = { studio: 'envStudio', sunset: 'envSunset', neon: 'envNeon', night: 'envNight', none: 'envNone' };
const ANIM_ICON: Record<AnimationType, string> = { none: '', spin: '↻', bob: '↕', orbit: '◌', pulse: '◉' };

const lightReset = () => ({
  ambient: { ...DEFAULT_LIGHTS.ambient },
  key: { ...DEFAULT_LIGHTS.key, position: [...DEFAULT_LIGHTS.key.position] as Vec3 },
  fill: { ...DEFAULT_LIGHTS.fill, position: [...DEFAULT_LIGHTS.fill.position] as Vec3 },
  rim: { ...DEFAULT_LIGHTS.rim, position: [...DEFAULT_LIGHTS.rim.position] as Vec3 },
});

// ─── object ──────────────────────────────────────────────────────────────────

function ObjectTab({ obj }: { obj: SceneObject }) {
  const { s } = useStrings(S);
  const updateObject = useStudio((st) => st.updateObject);
  const renameObject = useStudio((st) => st.renameObject);
  const reset = () => {
    const spec = obj.primitive ? PRIMITIVE_SPECS[obj.primitive] : null;
    const y = obj.type === 'image' ? (obj.size?.[1] ?? 2) / 2 : 0;
    updateObject(obj.id, {
      position: spec ? [...spec.position] : [0, y, 0],
      rotation: spec ? [...spec.rotation] : [0, 0, 0],
      scale: [1, 1, 1],
    });
  };
  return (
    <div className="space-y-3">
      <Input label={s.objectName} value={obj.name} maxLength={120} onChange={(e) => renameObject(obj.id, e.target.value)} />
      <Vec3Control label={s.position} value={obj.position} onChange={(v) => updateObject(obj.id, { position: v })} min={-50} max={50} step={0.1} resetLabel={s.resetTransform} onReset={reset} />
      <Vec3Control label={s.rotation} value={obj.rotation} onChange={(v) => updateObject(obj.id, { rotation: v })} min={-Math.PI} max={Math.PI} step={Math.PI / 180} displayScale={180 / Math.PI} unit="°" />
      <Vec3Control
        label={s.scale}
        value={obj.scale}
        onChange={(v) => updateObject(obj.id, { scale: v.map((n) => (Math.abs(n) < 0.001 ? 0.001 : n)) as Vec3 })}
        min={-5}
        max={5}
        step={0.01}
        resetLabel="×1"
        onReset={() => updateObject(obj.id, { scale: [1, 1, 1] })}
      />
    </div>
  );
}

// ─── material ────────────────────────────────────────────────────────────────

function MaterialTab({ obj }: { obj: SceneObject }) {
  const { s } = useStrings(S);
  const updateMaterial = useStudio((st) => st.updateMaterial);
  const keys = editableMaterialKeys(obj.type);
  const has = (k: MaterialKey) => keys.includes(k);
  const m = obj.material;
  const set = (patch: Partial<typeof m>) => updateMaterial(obj.id, patch);
  return (
    <div className="space-y-4">
      {obj.type !== 'primitive' && <p className="text-[11px] leading-relaxed text-mist-500">{obj.type === 'image' ? s.imageMaterialHint : s.modelMaterialHint}</p>}
      {has('color') && (
        <div>
          <ColorField label={s.color} value={m.color} onChange={(c) => set({ color: c })} />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SPAWN_COLORS.map((c) => (
              <button key={c} type="button" title={c} aria-label={c} onClick={() => set({ color: c })} className={cnSwatch(m.color === c)} style={{ background: c }} />
            ))}
            <button type="button" title="#ffffff" aria-label="#ffffff" onClick={() => set({ color: '#ffffff' })} className={cnSwatch(m.color === '#ffffff')} style={{ background: '#ffffff' }} />
          </div>
        </div>
      )}
      {has('metalness') && <Slider label={s.metalness} value={m.metalness} min={0} max={1} step={0.01} onChange={(v) => set({ metalness: v })} />}
      {has('roughness') && <Slider label={s.roughness} value={m.roughness} min={0} max={1} step={0.01} onChange={(v) => set({ roughness: v })} />}
      {has('emissive') && (
        <div className="space-y-3 rounded-2xl border border-white/[0.05] bg-white/[0.015] p-3">
          <ColorField label={s.emissive} value={m.emissive} onChange={(c) => set({ emissive: c, emissiveIntensity: c === '#000000' ? m.emissiveIntensity : m.emissiveIntensity || 1 })} />
          <Slider label={s.emissiveIntensity} value={m.emissiveIntensity} min={0} max={5} step={0.05} onChange={(v) => set({ emissiveIntensity: v })} />
        </div>
      )}
      {has('opacity') && <Slider label={s.opacity} value={m.opacity} min={0.05} max={1} step={0.01} onChange={(v) => set({ opacity: v })} />}
      <div className="space-y-1">
        {has('wireframe') && <Toggle checked={m.wireframe} onChange={(v) => set({ wireframe: v })} label={s.wireframe} />}
        {has('flatShading') && <Toggle checked={m.flatShading} onChange={(v) => set({ flatShading: v })} label={s.flatShading} />}
      </div>
    </div>
  );
}

const cnSwatch = (active: boolean) => `h-6 w-6 cursor-pointer rounded-lg border transition hover:scale-110 ${active ? 'border-white shadow-[0_0_0_2px_rgba(103,232,249,0.6)]' : 'border-white/15'}`;

// ─── lighting ────────────────────────────────────────────────────────────────

type LightKey = 'ambient' | 'key' | 'fill' | 'rim';

function LightBlock({ title, light, max, onChange }: { title: string; light: SceneLight & { position?: Vec3; castShadow?: boolean }; max: number; onChange: (patch: Partial<SceneLight>) => void }) {
  const { s } = useStrings(S);
  return (
    <div className="space-y-3 rounded-2xl border border-white/[0.05] bg-white/[0.015] p-3">
      <p className="text-xs font-medium text-mist-100">{title}</p>
      <Slider label={s.intensity} value={light.intensity} min={0} max={max} step={0.05} onChange={(v) => onChange({ intensity: v })} />
      <ColorField label={s.color} value={light.color} onChange={(c) => onChange({ color: c })} />
      {light.position && <Vec3Control label={s.position} value={light.position} onChange={(v) => onChange({ position: v } as Partial<SceneLight>)} min={-20} max={20} step={0.5} />}
      {light.castShadow !== undefined && <Toggle checked={light.castShadow} onChange={(v) => onChange({ castShadow: v } as Partial<SceneLight>)} label={s.castShadow} />}
    </div>
  );
}

function LightingTab() {
  const { s } = useStrings(S);
  const lights = useStudio((st) => st.scene.lights);
  const patchScene = useStudio((st) => st.patchScene);
  const set = (key: LightKey, patch: Partial<SceneLight>) => patchScene({ lights: { ...lights, [key]: { ...lights[key], ...patch } } });
  return (
    <div className="space-y-3">
      <SectionLabel
        right={
          <button type="button" onClick={() => patchScene({ lights: lightReset() })} className="inline-flex cursor-pointer items-center gap-1 text-[10px] text-mist-500 transition hover:text-white">
            <RotateCcw className="h-3 w-3" /> {s.resetLights}
          </button>
        }
      >
        {s.tabLighting}
      </SectionLabel>
      <LightBlock title={s.ambient} light={lights.ambient} max={3} onChange={(p) => set('ambient', p)} />
      <LightBlock title={s.keyLight} light={lights.key} max={10} onChange={(p) => set('key', p)} />
      <LightBlock title={s.fillLight} light={lights.fill} max={10} onChange={(p) => set('fill', p)} />
      <LightBlock title={s.rimLight} light={lights.rim} max={10} onChange={(p) => set('rim', p)} />
    </div>
  );
}

// ─── environment ────────────────────────────────────────────────────────────

function EnvironmentTab() {
  const { s } = useStrings(S);
  const scene = useStudio((st) => st.scene);
  const patchScene = useStudio((st) => st.patchScene);
  const fov = Math.round(scene.camera.fov);
  return (
    <div className="space-y-4">
      <div>
        <SectionLabel>{s.environment}</SectionLabel>
        <ChipGroup columns={3} value={scene.environment} onChange={(id) => patchScene({ environment: id })} options={ENVIRONMENTS.map((id) => ({ id, label: s[ENV_LABEL[id]], icon: <Sun className={id === 'none' ? 'opacity-30' : 'text-accent-300'} /> }))} />
      </div>
      {scene.environment !== 'none' && <Slider label={s.envIntensity} value={scene.environmentIntensity} min={0} max={3} step={0.05} onChange={(v) => patchScene({ environmentIntensity: v })} />}

      <ColorField label={s.background} value={scene.background} onChange={(c) => patchScene({ background: c, ...(scene.fog ? { fog: { ...scene.fog, color: c } } : {}) })} />

      <div className="rounded-2xl border border-white/[0.05] bg-white/[0.015] p-3">
        <Toggle
          checked={Boolean(scene.fog)}
          onChange={(v) => patchScene({ fog: v ? { color: scene.background, near: 8, far: 60 } : null })}
          label={s.fog}
        />
        {scene.fog && (() => {
          const fog = scene.fog;
          return (
            <div className="mt-3 space-y-3">
              <Slider label={s.fogNear} value={fog.near} min={0} max={Math.max(1, fog.far - 1)} step={0.5} onChange={(v) => patchScene({ fog: { ...fog, near: v } })} />
              <Slider label={s.fogFar} value={fog.far} min={Math.max(1, fog.near + 1)} max={200} step={1} onChange={(v) => patchScene({ fog: { ...fog, far: v } })} />
            </div>
          );
        })()}
      </div>

      <div className="space-y-1">
        <Toggle checked={scene.ground.grid} onChange={(v) => patchScene({ ground: { ...scene.ground, grid: v } })} label={s.grid} />
        <Toggle checked={scene.ground.shadows} onChange={(v) => patchScene({ ground: { ...scene.ground, shadows: v } })} label={s.shadows} description={s.shadowsDesc} />
      </div>

      <div className="space-y-3 rounded-2xl border border-white/[0.05] bg-white/[0.015] p-3">
        <Slider label={s.fov} value={fov} min={10} max={120} step={1} format={(v) => `${v}°`} onChange={(v) => patchScene({ camera: { position: scene.camera.position, fov: v } })} />
        <div className="flex flex-wrap gap-2">
          <Button size="xs" variant="outline" icon={<Target />} onClick={() => void frameSelected()}>{s.frameSelection}</Button>
          <Button
            size="xs"
            variant="outline"
            icon={<Camera />}
            onClick={() => {
              const b = useStudio.getState().bridge;
              if (!b.camera) return;
              patchScene({ camera: { position: [b.camera.position.x, b.camera.position.y, b.camera.position.z], fov: b.camera.fov } });
            }}
          >
            {s.useCurrentView}
          </Button>
          <Button size="xs" variant="ghost" icon={<RotateCcw />} onClick={() => resetCamera()}>{s.resetCamera}</Button>
        </div>
      </div>
    </div>
  );
}

// ─── animation ───────────────────────────────────────────────────────────────

function AnimationTab({ obj }: { obj: SceneObject | null }) {
  const { s } = useStrings(S);
  const playing = useStudio((st) => st.scene.playing);
  const speedMul = useStudio((st) => st.scene.speedMultiplier);
  const autoRotate = useStudio((st) => st.scene.autoRotate);
  const patchScene = useStudio((st) => st.patchScene);
  const updateAnimation = useStudio((st) => st.updateAnimation);
  const anim = obj?.animation;
  const amplitudeMatters = anim && (anim.type === 'bob' || anim.type === 'pulse');
  return (
    <div className="space-y-4">
      <Button variant="primary" block icon={playing ? <Pause /> : <Play />} onClick={() => patchScene({ playing: !playing })}>
        {playing ? s.pause : s.play}
      </Button>
      <Slider label={s.globalSpeed} value={speedMul} min={0.1} max={3} step={0.1} format={(v) => `${v.toFixed(1)}×`} onChange={(v) => patchScene({ speedMultiplier: v })} />
      <Toggle checked={autoRotate} onChange={(v) => patchScene({ autoRotate: v })} label={s.autoRotate} description={s.autoRotateDesc} />

      <div className="border-t border-white/[0.06] pt-4">
        <SectionLabel>{s.animation}</SectionLabel>
        {obj && anim ? (
          <div className="space-y-3">
            <ChipGroup columns={3} value={anim.type} onChange={(id) => updateAnimation(obj.id, { type: id })} options={ANIMATIONS.map((id) => ({ id, label: s[ANIM_LABEL[id]], icon: ANIM_ICON[id] ? <span className="text-sm leading-none">{ANIM_ICON[id]}</span> : undefined }))} />
            {anim.type !== 'none' && (
              <>
                <Slider label={s.speed} value={anim.speed} min={0.1} max={5} step={0.1} format={(v) => `${v.toFixed(1)}×`} onChange={(v) => updateAnimation(obj.id, { speed: v })} />
                {amplitudeMatters && <Slider label={s.amplitude} value={anim.amplitude} min={0} max={2} step={0.05} onChange={(v) => updateAnimation(obj.id, { amplitude: v })} />}
              </>
            )}
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-mist-500">{s.animHint}</p>
        )}
      </div>
    </div>
  );
}

// ─── panel ───────────────────────────────────────────────────────────────────

export function Inspector() {
  const { s } = useStrings(S);
  const tab = useStudio((st) => st.tab);
  const setTab = useStudio((st) => st.setTab);
  const selected = useStudio((st) => st.scene.objects.find((o) => o.id === st.scene.selectedId) ?? null);
  const tabs: IconTab<InspectorTab>[] = [
    { id: 'object', label: s.tabObject, icon: <Box /> },
    { id: 'material', label: s.tabMaterial, icon: <Palette /> },
    { id: 'lighting', label: s.tabLighting, icon: <Sun /> },
    { id: 'environment', label: s.tabEnvironment, icon: <Grid3x3 /> },
    { id: 'animation', label: s.tabAnimation, icon: <Orbit /> },
  ];
  const needsSelection = tab === 'object' || tab === 'material';
  const activeLabel = tabs.find((x) => x.id === tab)?.label ?? '';
  const subtitle = needsSelection && selected ? selected.name : needsSelection ? s.noSelection : '';

  return (
    <aside className="glass order-3 flex max-h-[60vh] min-h-0 flex-col rounded-2xl lg:max-h-none lg:w-[320px] lg:shrink-0">
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2.5">
        <IconTabs tabs={tabs} value={tab} onChange={setTab} />
        <div className="min-w-0 text-end">
          <p className="truncate font-display text-xs font-semibold text-white">{activeLabel}</p>
          {subtitle && <p className="truncate text-[10px] text-mist-500">{subtitle}</p>}
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {needsSelection && !selected ? (
          <EmptyState compact icon={<Box />} title={s.noSelection} description={s.noSelectionDesc} className="bg-transparent" action={<Button size="sm" variant="outline" icon={<Camera />} onClick={() => resetCamera()}>{s.resetCamera}</Button>} />
        ) : tab === 'object' && selected ? (
          <ObjectTab key={selected.id} obj={selected} />
        ) : tab === 'material' && selected ? (
          <MaterialTab key={selected.id} obj={selected} />
        ) : tab === 'lighting' ? (
          <LightingTab />
        ) : tab === 'environment' ? (
          <EnvironmentTab />
        ) : (
          <AnimationTab obj={selected} />
        )}
      </div>
    </aside>
  );
}
