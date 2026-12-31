# FOUAD AI STUDIO

A professional AI video, image and 3D creation platform: prompt → production.
Built with Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, SQLite (better-sqlite3),
Three.js / React Three Fiber, and an extensible provider system. Bilingual (English / العربية, full RTL).

> **Nothing is simulated.** Media only appears when a *real* provider renders it. If nothing is connected,
> the studio tells you so and shows how to connect a provider. The AI brain (GLM via OpenRouter) writes
> prompts, scripts and storyboards — it never claims to generate media itself.

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
# first launch → /setup creates the administrator account, then /login
```

Production: `npm run build && npm start` (Node ≥ 20.9). FFmpeg is optional — when installed, editor
exports are converted to MP4 (otherwise the browser recording is kept as WebM).

## Pages

| Route | Page |
| --- | --- |
| `/` | Dashboard — system status, quick actions, recents, setup checklist |
| `/video` | AI Video Generator — text/image/video → video, text/image → 3D scene, styles, camera, lighting, composition, 480p–4K, 16:9/9:16/1:1, duration, FPS, quality, negative prompt, seed |
| `/image` | Image Studio — text/image to image, editing, variations, upscale, background & object removal, 10 styles |
| `/studio3d` | 3D Studio — scene editor, GLB/GLTF/OBJ import, transform gizmo, materials, lighting, environments, animation preview, GLB/GLTF/OBJ + PNG export, AI 3D generation, **AI Builder agent** |
| `/editor` | Video Editor — multi-track timeline (video, audio, text/subtitles), drag & drop, trim/split, transitions, filters, color grading, speed, keyframes, MP4 export |
| `/assistant` | AI Assistant — streaming chat with the creative director; briefs, storyboards, scripts; one click to render |
| `/projects` | Projects — new/save/rename/duplicate/delete, history, export history |
| `/assets` | Asset Library — uploads, generated media, exports |
| `/models` | AI Models — OpenRouter catalog, media providers, capability coverage |
| `/settings/api` | API Settings — OpenRouter key, model, test connection, usage |
| `/settings/account` | Account Settings — profile, language, password |

## Configuration

### AI brain (OpenRouter)

* Settings → **API Settings**: enter your API key manually (show/hide), **Save**, **Test connection**,
  **Replace** or **Delete**. Default model `z-ai/glm-5.3:free`; pick any catalog model or a custom model id.
* **Fallbacks**: OpenRouter model routing (`models` + `route: fallback`, max 3 ids). When the primary free model
  is rate-limited upstream, alternates are tried automatically and the UI shows which model actually answered.
* **Usage** is read live from `GET /key` (credits used, limit, free tier) when available.
* Keys are **encrypted at rest** (AES-256-GCM, `lib/secrets.ts`) and only a masked hint (last 4 chars) is
  ever returned to the browser. Keys are never logged. `OPENROUTER_API_KEY` works as an environment fallback.

### Media providers (AI Models page)

| Adapter | Kind | Needs | Notes |
| --- | --- | --- | --- |
| `pollinations` | image | no key | Auto-provisioned for every user (free, lightly watermarked, rate-limited) |
| `openrouter-images` | image | OpenRouter key (reused) | Gemini / GPT image models via `modalities: ["image","text"]` |
| `openai-images` | image | OpenAI-compatible key | `gpt-image-1`, `dall-e-3`, LocalAI/LiteLLM gateways; edits, background removal |
| `openrouter-videos` | video | OpenRouter key (reused) | Real video-output models (Gemini Omni) via OpenRouter's `POST /videos` API — submit → poll → authenticated download; the job reports the exact cost. Auto-provisioned when an OpenRouter key is saved.
| `frame-engine` | video | none | Free pipeline: your OpenRouter text model plans a keyframe storyboard → pollinations.ai renders each keyframe → FFmpeg assembles an MP4 with Ken Burns motion + cross-fades. Auto-provisioned when FFmpeg is installed. Continuity between frames is approximate (they are independent images).
| `openai-videos` | video | OpenAI-compatible key | Sora-style `/videos` endpoint (submit → poll → download) |
| `replicate` | image/video/audio/3D | Replicate token | Model (version or `owner/model`) per capability |
| `fal` | image/video/audio/3D | fal key | Queue API, model id per capability |

Each provider has name, endpoint, key, models, capabilities, **Test connection** (before saving or after),
last-test status/error and an enable toggle. Generation only runs through providers that really support the
requested capability (`POST /api/generate` answers `400 NO_PROVIDER` otherwise). To add a provider family,
implement `Adapter` in `lib/providers/*` and append it to `ADAPTERS` in `lib/providers/registry.ts`.

### Environment variables (`.env.example`)

`OPENROUTER_API_KEY` (fallback key) · `FOUAD_SECRET_KEY` (encryption key; default generated to
`data/.secret-key` — **back it up together with `data/fouad.db`**) · `FOUAD_DATA_DIR` ·
`FOUAD_INSECURE_COOKIES=true` (plain-HTTP deployments) · `FOUAD_DISABLE_INLINE_WORKER=true`.

## Architecture

```
app/                      Next.js App Router pages + API routes (route files export handlers only)
  (app)/…                 pages inside the shell (sidebar, topbar, i18n, auth guard) + strings.ts per page
  api/                    auth, account, settings/openrouter, providers, generate, jobs, assets, projects,
                          exports, editor, conversations, assistant/chat (SSE), system/status, health
components/               ui kit, AppShell, AssetTile/Picker, ModelSelect, JobCard, ProviderManager, Upload
lib/
  db.ts  repos/           SQLite schema + typed data access
  secrets.ts  auth.ts     AES-256-GCM secrets · scrypt passwords, DB-backed sessions
  openrouter.ts           chat completions (JSON + SSE), models catalog, usage, connection test
  providers/              registry + adapters (openai-images, openrouter-images, pollinations, openai-videos, replicate, fal)
  generate.ts  prompt.ts  request validation & prompt composition vocabulary
  jobs/worker.ts          in-process background worker (instrumentation.ts), polling, cancellation
  media.ts  ffmpeg.ts     Range-capable file serving · transcoding
  assistant.ts            brain instructions & actions (prompt, improve, storyboard, images, script, shots, character)
  i18n.tsx  hooks.ts  api.ts  upload.ts  assistant-client.ts   client utilities
docs/CONVENTIONS.md       developer conventions (shared components, API, design tokens)
data/                     runtime: SQLite DB, assets, exports, encryption key (gitignored)
```

**Generation pipeline**: page → `POST /api/generate` (validated, prompt composed, provider selected or
`NO_PROVIDER`) → job row (`queued`) → worker claims (`running`, progress + stage) → adapter → files stored in
`data/assets` → asset rows → job `succeeded` (or `failed` with the provider's message). Pages poll `/api/jobs?ids=…`
which returns jobs with their output assets.

**Security**: per-user data, httpOnly session cookies, SameSite + origin checks on mutations, rate-limited login,
scrypt password hashing, encrypted secrets, validated input, path-traversal-safe file serving, security headers.
Single-instance deployment (SQLite + in-process worker); use `FOUAD_DATA_DIR` on a persistent volume.

## Scripts

`npm run dev` · `npm run build` · `npm start` · `npm run typecheck` · `node scripts/check-routes.js`

## Known limitations

* **No fake results.** Without a provider that really supports a capability, generation returns `400 NO_PROVIDER`
  and the UI shows *Connect a provider*. Nothing is simulated.
* **Free-tier rate limits.** `z-ai/glm-5.3:free` is often rate-limited upstream (HTTP 429); the built-in
  fallbacks (`~z-ai/glm-latest:free`, `nvidia/nemotron-3.5-super-vl:free`) are tried automatically, and the
  upstream error text is shown when all of them fail.
* **Region restrictions.** OpenRouter image models (Google / OpenAI) answered *403 – not available in your
  region* from the build environment; the auto-provisioned Pollinations adapter produced real images there.
* **OpenRouter video models are region-restricted**: `google/gemini-omni-1.2-flash` / `1.1-flash` answered
  `403 – This model is not available in your region` from the build environment, exactly like the Google image
  models. The adapter follows OpenRouter's documented `/videos` flow and will work from an allowed region.
  The free AI Frame Engine generates real MP4s everywhere FFmpeg runs.
* **AI Frame Engine (free video)**: pollinations.ai now enforces *1 image every 45 seconds per network* —
  multi-keyframe jobs pace themselves automatically (a 3-keyframe clip takes ~2–4 minutes) and job warnings
  say so. If the free GLM pool is rate-limited (429, shared pool overload), the planner falls back to a local
  storyboard template — the job metadata and warnings state which planner actually ran. Frames are independent
  images, so character/scene continuity between keyframes is approximate; motion is camera-only (zoom/pan).
* **Video / 3D / audio generation with other providers** needs a key (OpenAI-compatible, Replicate or fal).
  The OpenRouter key powers text reasoning, image models and the OpenRouter Video provider.
* **Video Editor export** records the timeline in real time with `MediaRecorder` (H.264 in Chrome), then the
  server transcodes to H.264 + AAC MP4 when FFmpeg is present (the browser recording is kept as-is otherwise).
  Audio is the editor's master mix; the export takes as long as the timeline and needs the tab visible.
* **AI Builder agent (3D Studio)**: the OpenRouter text model (default GLM-5.3) drives six real tools —
  add/update/delete/duplicate object, set_scene (environment, fog, lights…), set_camera — applied live to the
  scene, with a visible log and one-click revert for each run. Free-model caveats: rounds can take 10–60s,
  the shared GLM pool may rate-limit (built-in fallbacks answer instead), and the model occasionally
  re-does work; the loop is capped at 8 rounds per run. It needs the OpenRouter key only — no 3D provider.
* **3D Studio**: `.gltf` files with external `.bin`/texture files are rejected (use a packed `.glb`);
  Draco-compressed GLBs fetch Google's decoder from a CDN; KTX2/meshopt and imported animation clips are not
  played; no undo/redo. Projects store the scene as JSON + thumbnail; AI-generated meshes require a 3D provider.
* **Single instance.** SQLite + an in-process background worker; scale by giving each instance its own
  `FOUAD_DATA_DIR` and disabling the inline worker (`FOUAD_DISABLE_INLINE_WORKER=true`) behind a queue.
* **Pollinations** images are lightly watermarked and rate-limited — use them for trials, not production work.
