/**
 * AI Builder — the agent panel of the 3D Studio. The user describes anything;
 * the OpenRouter model answers with tool calls (add/update/delete/duplicate
 * objects, set the scene, move the camera) that are applied HERE to the live
 * scene, then the results are sent back for the next round. The log shows every
 * tool the model used, and the whole run can be reverted with one click.
 */
'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { Bot, Camera, CheckCircle2, Hammer, Layers, Loader2, RotateCcw, Square, TriangleAlert, Wand2, Zap } from 'lucide-react';
import { Badge, Button, Markdown, Textarea } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import { ApiClientError, api, errorMessage } from '@/lib/api';
import { useStudio } from './store';
import { ANIMATIONS, ENVIRONMENTS, createPrimitiveObject, newId, type AnimationType, type EnvironmentPreset, type PrimitiveKind, type SceneObject, type SceneState, type Vec3 } from './types';
import { S } from './strings';

interface AgentCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

interface AgentRound {
  reply: string | null;
  calls: AgentCall[];
  model: string | null;
  requestedModel: string | null;
}

type StepKind = 'call' | 'info' | 'error';
interface Step {
  kind: StepKind;
  text: string;
  detail?: string;
}

const MAX_ROUNDS = 8;
const HEX = /^#[0-9a-f]{6}$/i;

const isVec = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const rad = (deg: number): number => Math.round(((deg * Math.PI) / 180) * 1000) / 1000;
const hexOr = (v: unknown): string | undefined => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : undefined);

function vecPatch(args: Record<string, unknown>, key: string, deg = false): Vec3 | undefined {
  const v = args[key];
  if (!isVec(v)) return undefined;
  const out: Vec3 = [clamp(v[0], -500, 500), clamp(v[1], -500, 500), clamp(v[2], -500, 500)];
  return deg ? ([rad(out[0]), rad(out[1]), rad(out[2])] as Vec3) : out;
}

function materialPatch(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const color = hexOr(args.color);
  const emissive = hexOr(args.emissive);
  if (color) out.color = color;
  if (emissive) out.emissive = emissive;
  if (typeof args.metalness === 'number' && Number.isFinite(args.metalness)) out.metalness = clamp(args.metalness, 0, 1);
  if (typeof args.roughness === 'number' && Number.isFinite(args.roughness)) out.roughness = clamp(args.roughness, 0, 1);
  if (typeof args.emissiveIntensity === 'number' && Number.isFinite(args.emissiveIntensity)) out.emissiveIntensity = clamp(args.emissiveIntensity, 0, 10);
  if (typeof args.opacity === 'number' && Number.isFinite(args.opacity)) out.opacity = clamp(args.opacity, 0.01, 1);
  if (typeof args.wireframe === 'boolean') out.wireframe = args.wireframe;
  return out;
}

function animationPatch(args: Record<string, unknown>): Record<string, unknown> | undefined {
  const a = args.animation;
  if (!a || typeof a !== 'object') return undefined;
  const r = a as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof r.type === 'string' && (ANIMATIONS as readonly string[]).includes(r.type)) out.type = r.type as AnimationType;
  if (typeof r.speed === 'number' && Number.isFinite(r.speed)) out.speed = clamp(r.speed, 0.05, 10);
  if (typeof r.amplitude === 'number' && Number.isFinite(r.amplitude)) out.amplitude = clamp(r.amplitude, 0, 3);
  return Object.keys(out).length ? out : undefined;
}

/** Applies one agent tool call to the live store; returns a human summary. */
export function applyAgentCall(call: AgentCall): string {
  const st = useStudio.getState();
  const scene = st.scene;
  const args = call.args;

  const findTarget = (raw: unknown): SceneObject | null => {
    const t = typeof raw === 'string' ? raw.trim() : '';
    if (!t) return null;
    return scene.objects.find((o) => o.id === t) ?? scene.objects.find((o) => o.name === t) ?? scene.objects.find((o) => o.name.toLowerCase() === t.toLowerCase()) ?? null;
  };

  switch (call.name) {
    case 'add_object': {
      const kind = String(args.primitive ?? 'box') as PrimitiveKind;
      const name = String(args.name ?? 'Object').slice(0, 60) || 'Object';
      const base = createPrimitiveObject(kind, name, scene.objects.length, hexOr(args.color));
      const mat = materialPatch(args);
      const anim = animationPatch(args);
      const obj: SceneObject = {
        ...base,
        ...(vecPatch(args, 'position') ? { position: vecPatch(args, 'position')! } : {}),
        ...(vecPatch(args, 'rotationDeg', true) ? { rotation: vecPatch(args, 'rotationDeg', true)! } : {}),
        ...(vecPatch(args, 'scale') ? { scale: vecPatch(args, 'scale')! } : {}),
        material: { ...base.material, ...mat },
        animation: { ...base.animation, ...(anim ?? {}) },
      };
      st.addObject(obj);
      return `+ ${obj.name} (${kind})`;
    }

    case 'update_object': {
      const target = findTarget(args.target);
      if (!target) throw new Error(`Object "${String(args.target ?? '')}" not found`);
      const mat = materialPatch(args);
      const anim = animationPatch(args);
      const patch: Partial<SceneObject> = {};
      const position = vecPatch(args, 'position');
      const rotation = vecPatch(args, 'rotationDeg', true);
      const scale = vecPatch(args, 'scale');
      if (position) patch.position = position;
      if (rotation) patch.rotation = rotation;
      if (scale) patch.scale = scale;
      if (typeof args.visible === 'boolean') patch.visible = args.visible;
      if (Object.keys(mat).length) patch.material = { ...target.material, ...mat };
      if (anim) patch.animation = { ...target.animation, ...anim };
      if (Object.keys(patch).length) st.updateObject(target.id, patch);
      if (typeof args.rename === 'string' && args.rename.trim()) st.renameObject(target.id, args.rename.trim().slice(0, 60));
      return `~ ${target.name}`;
    }

    case 'delete_object': {
      const target = findTarget(args.target);
      if (!target) throw new Error(`Object "${String(args.target ?? '')}" not found`);
      st.removeObject(target.id);
      return `− ${target.name}`;
    }

    case 'duplicate_object': {
      const target = findTarget(args.target);
      if (!target) throw new Error(`Object "${String(args.target ?? '')}" not found`);
      const offset = vecPatch(args, 'offset');
      const copy: SceneObject = {
        ...structuredClone(target),
        id: newId(),
        name: typeof args.name === 'string' && args.name.trim() ? args.name.trim().slice(0, 60) : `${target.name} copy`,
        ...(offset ? { position: [round(target.position[0] + offset[0]), round(target.position[1] + offset[1]), round(target.position[2] + offset[2])] } : {}),
      };
      st.addObject(copy);
      return `+ ${copy.name} (copy of ${target.name})`;
    }

    case 'set_scene': {
      const patch: Partial<SceneState> = {};
      if (typeof args.environment === 'string' && (ENVIRONMENTS as readonly string[]).includes(args.environment)) patch.environment = args.environment as EnvironmentPreset;
      const bg = hexOr(args.background);
      if (bg) patch.background = bg;
      if (args.fog === null) patch.fog = null;
      else if (args.fog && typeof args.fog === 'object') {
        const f = args.fog as Record<string, unknown>;
        const near = typeof f.near === 'number' ? clamp(f.near, 0.1, 1000) : 8;
        const far = typeof f.far === 'number' ? clamp(f.far, near + 1, 2000) : 60;
        patch.fog = { color: hexOr(f.color) ?? scene.background, near, far };
      }
      const light = (key: 'ambientLight' | 'keyLight' | 'fillLight' | 'rimLight') => {
        const src = args[key];
        if (!src || typeof src !== 'object') return;
        const r = src as Record<string, unknown>;
        const out: Record<string, unknown> = {};
        if (typeof r.intensity === 'number' && Number.isFinite(r.intensity)) out.intensity = clamp(r.intensity, 0, 20);
        const c = hexOr(r.color);
        if (c) out.color = c;
        const p = vecPatch(r, 'position');
        if (p) out.position = p;
        return out;
      };
      const lights = { ...scene.lights };
      const amb = light('ambientLight');
      if (amb) lights.ambient = { ...lights.ambient, ...(amb as { intensity: number; color: string }) };
      const key = light('keyLight');
      if (key) lights.key = { ...lights.key, ...key } as typeof lights.key;
      const fill = light('fillLight');
      if (fill) lights.fill = { ...lights.fill, ...fill } as typeof lights.fill;
      const rim = light('rimLight');
      if (rim) lights.rim = { ...lights.rim, ...rim } as typeof lights.rim;
      patch.lights = lights;
      if (args.ground && typeof args.ground === 'object') {
        const g = args.ground as Record<string, unknown>;
        patch.ground = { grid: typeof g.grid === 'boolean' ? g.grid : scene.ground.grid, shadows: typeof g.shadows === 'boolean' ? g.shadows : scene.ground.shadows };
      }
      if (typeof args.autoRotate === 'boolean') patch.autoRotate = args.autoRotate;
      if (typeof args.speedMultiplier === 'number' && Number.isFinite(args.speedMultiplier)) patch.speedMultiplier = clamp(args.speedMultiplier, 0.1, 5);
      if (typeof args.environmentIntensity === 'number' && Number.isFinite(args.environmentIntensity)) patch.environmentIntensity = clamp(args.environmentIntensity, 0, 4);
      st.patchScene(patch);
      const bits = [patch.environment, patch.background ? 'bg' : null, patch.fog !== undefined ? 'fog' : null, amb || key || fill || rim ? 'lights' : null].filter(Boolean);
      return `scene: ${bits.join(', ') || 'updated'}`;
    }

    case 'set_camera': {
      const position = vecPatch(args, 'position');
      if (!position) throw new Error('Camera position [x, y, z] is required');
      const fov = typeof args.fov === 'number' && Number.isFinite(args.fov) ? clamp(args.fov, 10, 120) : scene.camera.fov;
      st.patchScene({ camera: { position, fov } });
      const target = vecPatch(args, 'target') ?? [0, 0, 0];
      st.setCameraGoal({ position, target });
      return `camera → [${position.map(round).join(', ')}]`;
    }

    default:
      throw new Error(`Unknown tool "${call.name}"`);
  }
}

const round = (n: number): number => Math.round(n * 100) / 100;

export function AiBuilder() {
  const { s, f } = useStrings(S);
  const { t } = useI18n();
  const [input, setInput] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [reply, setReply] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [revertTo, setRevertTo] = useState<SceneState | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const stop = () => abortRef.current?.abort();

  const revert = () => {
    if (!revertTo) return;
    const st = useStudio.getState();
    st.loadScene(structuredClone(revertTo), { id: st.project.id, name: st.project.name, dirty: true });
    setReply(null);
    setSteps([{ kind: 'info', text: s.builderCleared }]);
    setRevertTo(null);
  };

  const run = async () => {
    const text = input.trim();
    if (!text || running) return;
    const st = useStudio.getState();
    const snapshot = structuredClone(st.scene) as SceneState;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setReply(null);
    setRevertTo(snapshot);
    setSteps([{ kind: 'info', text: s.builderThinking }]);

    type Wire = { role: string; content?: string | null; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]; tool_call_id?: string; name?: string };
    const wire: Wire[] = [{ role: 'user', content: text }];
    let callsTotal = 0;

    try {
      for (let roundNo = 1; roundNo <= MAX_ROUNDS; roundNo++) {
        const res = await api.post<AgentRound>(
          '/api/studio3d/agent',
          { messages: wire.slice(-24), scene: useStudio.getState().scene },
          { signal: controller.signal },
        );
        if (res.model) setModelUsed(res.model);
        if (!res.calls.length) {
          setReply(res.reply ?? '');
          break;
        }
        wire.push({ role: 'assistant', content: res.reply ?? null, tool_calls: res.calls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: JSON.stringify(c.args) } })) });
        const done: Step[] = [];
        for (const call of res.calls) {
          callsTotal += 1;
          try {
            const summary = applyAgentCall(call);
            done.push({ kind: 'call', text: summary });
            wire.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: JSON.stringify({ ok: true, result: summary }) });
          } catch (e) {
            const msg = e instanceof Error ? e.message : 'tool failed';
            done.push({ kind: 'error', text: `${call.name}: ${msg}` });
            wire.push({ role: 'tool', tool_call_id: call.id, name: call.name, content: JSON.stringify({ ok: false, error: msg }) });
          }
        }
        setSteps((prev) => [...prev, ...done]);
        if (roundNo === MAX_ROUNDS) {
          setReply(s.builderRoundCap);
          break;
        }
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        setSteps((prev) => [...prev, { kind: 'info', text: s.builderStopped }]);
      } else {
        const msg = e instanceof ApiClientError ? e.message : errorMessage(e);
        setSteps((prev) => [...prev, { kind: 'error', text: msg }]);
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
      if (callsTotal > 0) setSteps((prev) => [...prev, { kind: 'info', text: f('builderDone', { n: String(callsTotal) }) }]);
    }
  };

  const iconFor = (k: StepKind) =>
    k === 'call' ? <Hammer className="h-3.5 w-3.5 shrink-0 text-accent-300" /> : k === 'error' ? <TriangleAlert className="h-3.5 w-3.5 shrink-0 text-danger-400" /> : <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-400" />;

  return (
    <section className="glass flex flex-col rounded-2xl">
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-white">{s.builderTitle}</h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-mist-500">{s.builderDesc}</p>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent-500/30 to-brand-500/20 text-accent-300">
          <Bot className="h-4 w-4" />
        </span>
      </header>

      <div className="space-y-3 p-4">
        <Textarea label={s.builderTitle} value={input} onChange={(e) => setInput(e.target.value)} placeholder={s.builderPlaceholder} rows={2} className="min-h-16" disabled={running} onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void run();
        }} />

        <div className="flex flex-wrap items-center gap-2">
          {running ? (
            <>
              <Button variant="primary" size="sm" loading icon={<Loader2 className="animate-spin" />}>
                {s.builderRunning}
              </Button>
              <Button variant="outline" size="sm" icon={<Square />} onClick={stop}>
                {s.builderStop}
              </Button>
            </>
          ) : (
            <Button variant="primary" size="sm" icon={<Wand2 />} disabled={!input.trim()} onClick={() => void run()}>
              {s.builderRun}
            </Button>
          )}
          {!running && revertTo && (
            <Button variant="ghost" size="sm" icon={<RotateCcw />} onClick={revert}>
              {s.builderRevert}
            </Button>
          )}
          {modelUsed && !running && <Badge tone="neutral" className="max-w-full truncate">{modelUsed}</Badge>}
        </div>

        {sawKeyNote(steps) && (
          <div className="rounded-xl border border-warning-400/20 bg-warning-400/[0.06] p-3 text-xs text-warning-400">
            <p>{s.builderKeyMissing}</p>
            <Link href="/settings/api" className="mt-1.5 inline-flex items-center gap-1 text-accent-300 hover:underline">
              <Zap className="h-3 w-3" /> {t('connectProvider')}
            </Link>
          </div>
        )}

        <div className="scrollbar max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-white/[0.06] bg-white/[0.015] p-2.5">
          {steps.length === 0 && <p className="flex items-center gap-2 text-xs text-mist-500"><Layers className="h-3.5 w-3.5" />{s.builderEmpty}</p>}
          {steps.map((st, i) => (
            <p key={i} className={`flex items-start gap-2 text-xs leading-relaxed ${st.kind === 'error' ? 'text-danger-400' : st.kind === 'call' ? 'text-mist-100' : 'text-mist-400'}`}>
              {iconFor(st.kind)}
              <span className="min-w-0 break-words">{st.text}</span>
            </p>
          ))}
        </div>

        {reply && (
          <div className="rounded-xl border border-brand-400/20 bg-brand-500/[0.06] p-3">
            <Markdown text={reply} className="text-xs" />
          </div>
        )}
      </div>
    </section>
  );
}

function sawKeyNote(steps: Step[]): boolean {
  return steps.some((st) => st.kind === 'error' && /API key|configured/i.test(st.text));
}
