import { requireUser } from '@/lib/auth';
import { ApiError, h, json, readJson } from '@/lib/http';
import { chatWithTools, getOpenRouterConfig, type AgentMessage, type ToolCall, type ToolDef } from '@/lib/openrouter';
import { vRecord } from '@/lib/util';

/**
 * POST /api/studio3d/agent — one round of the AI Builder agent loop.
 * Receives the conversation (user / assistant tool_calls / tool results) plus the
 * CURRENT scene JSON, asks the OpenRouter model for the next tool calls, and
 * returns them. The client applies them to the zustand scene and calls again.
 * The server never mutates the scene — it is stateless per round.
 */

const PRIMS = ['box', 'sphere', 'cylinder', 'cone', 'plane', 'torus', 'capsule', 'torusKnot'] as const;
const ENVS = ['studio', 'sunset', 'neon', 'night', 'none'] as const;
const ANIMS = ['none', 'spin', 'bob', 'orbit', 'pulse'] as const;

const vecParam = (name: string, desc: string) => ({
  type: 'array',
  items: { type: 'number' },
  minItems: 3,
  maxItems: 3,
  description: desc,
});

const materialParams = {
  color: { type: 'string', description: "Hex colour, e.g. '#22d3ee'" },
  metalness: { type: 'number', description: '0..1' },
  roughness: { type: 'number', description: '0..1' },
  emissive: { type: 'string', description: "Hex glow colour, e.g. '#ff0066'" },
  emissiveIntensity: { type: 'number', description: '0..10 (0 = no glow)' },
  opacity: { type: 'number', description: '0..1 (1 = solid)' },
  wireframe: { type: 'boolean' },
};

const animationParam = {
  type: 'object',
  description: 'Motion applied to this object',
  properties: { type: { type: 'string', enum: [...ANIMS] }, speed: { type: 'number', description: '0.05..10, default 1' }, amplitude: { type: 'number', description: '0..3, default 0.3' } },
};

const TOOLS: ToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'add_object',
      description: 'Add a 3D object to the scene. Use several calls to compose complex things (a car = boxes + cylinders).',
      parameters: {
        type: 'object',
        required: ['name', 'primitive'],
        properties: {
          name: { type: 'string', description: 'Short hierarchy label, e.g. "Car body"' },
          primitive: { type: 'string', enum: [...PRIMS] },
          position: vecParam('position', '[x, y, z] metres; y is up, ground is y≈0'),
          rotationDeg: vecParam('rotation', '[x, y, z] DEGREES (converted to radians for you)'),
          scale: vecParam('scale', '[x, y, z] size multiplier (1,1,1 = unit-sized)'),
          ...materialParams,
          animation: animationParam,
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_object',
      description: 'Change an existing object: transform, material, animation, visibility or name. Only the given fields change.',
      parameters: {
        type: 'object',
        required: ['target'],
        properties: {
          target: { type: 'string', description: 'Object name or id from the scene list' },
          position: vecParam('position', '[x, y, z]'),
          rotationDeg: vecParam('rotation', '[x, y, z] degrees'),
          scale: vecParam('scale', '[x, y, z]'),
          ...materialParams,
          animation: animationParam,
          visible: { type: 'boolean' },
          rename: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: { name: 'delete_object', description: 'Remove an object from the scene.', parameters: { type: 'object', required: ['target'], properties: { target: { type: 'string', description: 'Object name or id' } } } },
  },
  {
    type: 'function',
    function: {
      name: 'duplicate_object',
      description: 'Clone an object (keeps material and animation), optionally renamed and offset.',
      parameters: { type: 'object', required: ['target'], properties: { target: { type: 'string' }, name: { type: 'string' }, offset: vecParam('offset', '[dx, dy, dz] added to the position') } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_scene',
      description: 'Change the stage: environment preset, background colour, fog, the three lights, ground, playback.',
      parameters: {
        type: 'object',
        properties: {
          environment: { type: 'string', enum: [...ENVS] },
          background: { type: 'string', description: 'Hex background colour' },
          fog: { type: ['object', 'null'], description: 'null removes fog', properties: { color: { type: 'string' }, near: { type: 'number' }, far: { type: 'number' } } },
          ambientLight: { type: 'object', properties: { intensity: { type: 'number', description: '0..20' }, color: { type: 'string' } } },
          keyLight: { type: 'object', properties: { intensity: { type: 'number' }, color: { type: 'string' }, position: vecParam('position', '[x, y, z]') } },
          fillLight: { type: 'object', properties: { intensity: { type: 'number' }, color: { type: 'string' }, position: vecParam('position', '[x, y, z]') } },
          rimLight: { type: 'object', properties: { intensity: { type: 'number' }, color: { type: 'string' }, position: vecParam('position', '[x, y, z]') } },
          ground: { type: 'object', properties: { grid: { type: 'boolean' }, shadows: { type: 'boolean' } } },
          autoRotate: { type: 'boolean', description: 'Slowly orbit the camera automatically' },
          speedMultiplier: { type: 'number', description: '0.1..5, global animation speed' },
          environmentIntensity: { type: 'number', description: '0..4, image-based lighting strength' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_camera',
      description: 'Move the camera: a position, the point it looks at, and its field of view.',
      parameters: { type: 'object', required: ['position'], properties: { position: vecParam('position', '[x, y, z] camera location'), target: vecParam('target', '[x, y, z] point to look at'), fov: { type: 'number', description: '10..120 degrees' } } },
    },
  },
];

/** Compact scene digest for the prompt (token-lean). */
function summarizeScene(scene: Record<string, unknown>): string {
  const objects = Array.isArray(scene.objects) ? (scene.objects as unknown[]).filter((o) => o && typeof o === 'object') : [];
  const lines = objects.slice(0, 80).map((o) => {
    const r = o as Record<string, unknown>;
    const p = Array.isArray(r.position) ? (r.position as number[]).map((n) => Math.round(Number(n) * 10) / 10) : [];
    const mat = (r.material && typeof r.material === 'object' ? r.material : {}) as Record<string, unknown>;
    const anim = (r.animation && typeof r.animation === 'object' ? r.animation : {}) as Record<string, unknown>;
    return `- ${JSON.stringify(r.id)} "${String(r.name ?? '?')}" ${r.type === 'primitive' ? `primitive ${r.primitive}` : String(r.type)} pos[${p.join(',')}] mat{color:${String(mat.color ?? '?')}, metal:${String(mat.metalness ?? '?')}, rough:${String(mat.roughness ?? '?')}}${anim && anim.type && anim.type !== 'none' ? ` anim:${String(anim.type)}` : ''}`;
  });
  const lights = (scene.lights && typeof scene.lights === 'object' ? scene.lights : {}) as Record<string, unknown>;
  const env = String(scene.environment ?? 'studio');
  return [`objects (${objects.length}):`, ...(lines.length ? lines : ['- (none)']), `environment: ${env}`, `lights: ${JSON.stringify(lights).slice(0, 400)}`].join('\n');
}

function systemPrompt(scene: Record<string, unknown>): string {
  return [
    'You are the AI Builder agent inside the 3D editor of FOUAD AI STUDIO. The user asks for anything — a snowman, a car, a neon city, a product mock-up — and YOU build it by calling the provided tools. You never answer with instructions for the user; you use the tools yourself.',
    '',
    'Coordinate system: ground plane is X/Z, +Y is up, units are metres (grid cells are 1m). Primitive base sizes: box 1×1×1, sphere Ø1, cylinder Ø1 h1, cone Ø1 h1, torus Ø1, capsule Ø0.6 h1.4, plane 4×4 (rotate -90° on X to lie flat as a floor). Scale multiplies size. Objects with y<0 sink under the ground.',
    '',
    'How to work:',
    '1. Call several tools in ONE response when it makes the build faster (e.g. all the parts of a snowman at once). Batches of 3-8 calls are fine.',
    '2. After each batch you receive the results; keep going until the request is fully built, then reply with a short summary of what you created and any tips.',
    '3. Compose complex shapes from primitives: cars = boxes + cylinder wheels; trees = cylinder trunk + sphere/cone foliage; lamps = cylinder + emissive sphere. Give parts meaningful names.',
    '4. Choose materials deliberately: emissive + emissiveIntensity for neon/lights, metalness for chrome, roughness for matte. Use set_scene to match the mood (e.g. neon preset + dark background + fog).',
    '5. To change an object that already exists, call update_object — do NOT delete and re-add it. delete_object is only for removing things the user asked to remove.',
    '6. If the user speaks Arabic, reply in Arabic; object names may be English or Arabic.',
    '7. Never claim an object exists unless you created or saw it in the scene list. Do not invent tools.',
    '',
    'Current scene:',
    summarizeScene(scene),
  ].join('\n');
}

const sanitizeCall = (raw: unknown): ToolCall | null => {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const fn = (r.function && typeof r.function === 'object' ? r.function : {}) as Record<string, unknown>;
  const name = typeof fn.name === 'string' ? fn.name.slice(0, 60) : '';
  if (!name || !TOOLS.some((t) => t.function.name === name)) return null;
  return {
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 80) : `call_${Math.random().toString(36).slice(2, 10)}`,
    type: 'function',
    function: { name, arguments: typeof fn.arguments === 'string' ? fn.arguments.slice(0, 4000) : '{}' },
  };
};

function sanitizeMessages(raw: unknown[]): AgentMessage[] {
  const out: AgentMessage[] = [];
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue;
    const r = m as Record<string, unknown>;
    if (r.role === 'user' && typeof r.content === 'string') out.push({ role: 'user', content: r.content.slice(0, 4000) });
    else if (r.role === 'assistant') {
      const calls = Array.isArray(r.tool_calls) ? r.tool_calls.map(sanitizeCall).filter((c): c is ToolCall => c !== null) : [];
      if (calls.length) out.push({ role: 'assistant', content: typeof r.content === 'string' ? r.content.slice(0, 4000) : null, tool_calls: calls });
      else if (typeof r.content === 'string' && r.content.trim()) out.push({ role: 'assistant', content: r.content.slice(0, 4000) });
    } else if (r.role === 'tool' && typeof r.tool_call_id === 'string' && typeof r.content === 'string') {
      out.push({ role: 'tool', tool_call_id: r.tool_call_id.slice(0, 80), name: typeof r.name === 'string' ? r.name.slice(0, 60) : undefined, content: r.content.slice(0, 2000) });
    }
  }
  const trimmed = out.slice(-30);
  // Long builds push the original request out of the window — keep it so the model never loses the brief.
  const firstUser = out.find((m) => m.role === 'user');
  if (firstUser && !trimmed.some((m) => m.role === 'user')) return [firstUser, ...trimmed];
  return trimmed;
}

export const POST = h(async (req) => {
  const user = await requireUser();
  const cfg = getOpenRouterConfig(user.id);
  if (!cfg.apiKey) throw new ApiError(400, 'OpenRouter API key is not configured — save it on the API Settings page to power the AI Builder.', 'NO_OPENROUTER_KEY');
  const body = vRecord(await readJson(req), 'body');
  const messages = sanitizeMessages(Array.isArray(body.messages) ? body.messages : []);
  if (!messages.some((m) => m.role === 'user')) throw new ApiError(400, 'A user message is required', 'VALIDATION');
  const scene = vRecord(body.scene, 'scene');
  const sceneJson = JSON.stringify(scene);
  if (sceneJson.length > 400_000) throw new ApiError(413, 'The scene is too large for the AI Builder', 'TOO_LARGE');

  const res = await chatWithTools({
    apiKey: cfg.apiKey,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    fallbacks: cfg.fallbacks,
    messages: [{ role: 'system', content: systemPrompt(scene) }, ...messages],
    tools: TOOLS,
    toolChoice: 'auto',
    maxTokens: 3000,
    signal: req.signal,
    retries: 2,
    reasoningEffort: 'low',
  });

  const msg = res.message;
  const calls = 'tool_calls' in msg && Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
  return json({
    reply: 'content' in msg && typeof msg.content === 'string' ? msg.content : null,
    calls: calls.map((c) => ({ id: c.id, name: c.function.name, args: safeParse(c.function.arguments) })),
    model: res.model,
    requestedModel: cfg.model,
  });
});

function safeParse(raw: string): Record<string, unknown> {
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
