# FOUAD AI STUDIO — Developer Conventions

Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS v4 · SQLite (better-sqlite3) ·
Three.js 0.180 + @react-three/fiber 9 + @react-three/drei 10 · zustand 5 · lucide-react icons.

## Golden rules

1. **Never fake generation.** Media only appears through real jobs: `POST /api/generate` → poll `/api/jobs` → asset URLs.
   If no provider can serve a request the API answers `400 NO_PROVIDER`; show `ProviderGate` in that case.
2. **Keys never reach the browser.** All provider keys are encrypted server-side. Client code only sees `hasKey` / `keyHint`.
3. **Server-only modules** (import ONLY from `app/api/**`, `lib/jobs/**`, `instrumentation.ts`):
   `lib/db`, `lib/repos/*`, `lib/http`, `lib/auth`, `lib/secrets`, `lib/media`, `lib/ffmpeg`, `lib/openrouter`,
   `lib/providers/*`, `lib/generate`, `lib/jobs/*`. Importing these from a client component breaks the bundle.
   Client-safe modules: `lib/types`, `lib/options`, `lib/prompt`, `lib/api`, `lib/hooks`, `lib/i18n`, `lib/auth-context`,
   `lib/upload`, `lib/assistant-client`, `lib/cn`, `lib/nav`.
4. Route files (`route.ts`) may only export HTTP handlers (`GET`, `POST`…) — `node scripts/check-routes.js` enforces it.
5. Every page is bilingual (English + Arabic) and RTL-safe.

## Page layout

```
app/(app)/<route>/page.tsx      # 'use client' page component
app/(app)/<route>/strings.ts    # const S = { en: {...}, ar: {...} } as const
app/(app)/<route)/*.tsx        # page-local components
```

`app/(app)/layout.tsx` wraps every page in `<AppShell>` (sidebar + topbar + background). Page content:

```tsx
<PageHeader title={s.title} subtitle={s.subtitle} actions={<Button variant="primary">…</Button>} />
<div className="grid gap-6 xl:grid-cols-[400px_1fr]">…</div>
```

### i18n

```ts
import { useStrings } from '@/lib/i18n';
const S = { en: { title: 'Video Generator', generate: 'Generate' }, ar: { title: 'مولّد الفيديو', generate: 'توليد' } } as const;
const { lang, dir, s } = useStrings(S);      // s.generate
```

Common UI words (save/cancel/delete/status…) come from `useI18n().t(key)` (keys in `lib/i18n.tsx`, `COMMON`).
`<html dir>` switches automatically; use **logical** utilities (`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`) instead of left/right.

### Design tokens (globals.css `@theme`)

| Token | Use |
| --- | --- |
| `bg-ink-950 … bg-ink-500` | backgrounds (950 page, 900 panels, 800 inputs, 700 buttons) |
| `text-mist-500 … text-mist-100` | text (500 muted, 300 labels, 100 primary) |
| `brand-400/500/600` violet, `accent-300/400/500` cyan | gradients, focus, highlights |
| `success-*`, `warning-*`, `danger-*` | status colours |
| `font-display` | headings (Space Grotesk / Arabic font) |
| utilities `glass`, `glass-strong`, `text-gradient`, `bg-grid`, `field`, `scrollbar-none`, `shimmer` | surfaces/text/inputs |
| animations `animate-fade-up`, `animate-fade-in`, `animate-scale-in`, `animate-slide-in`, `animate-shimmer`, `animate-spin-slow`, `animate-float`, `animate-conic`, `animate-pulse-soft` | transitions & loaders |

## Shared components

### `components/ui` (import from `@/components/ui`)

| Component | Props |
| --- | --- |
| `Button` | `variant: primary\|secondary\|ghost\|danger\|outline\|success`, `size: xs\|sm\|md\|lg\|icon\|iconSm`, `loading`, `icon`, `block` + button props |
| `Input` / `Textarea` / `Select` | `label`, `hint`, `error`, `left`, `right`, `wrapperClass` + native props. `Select` takes `options: {value,label}[]`, `placeholder` |
| `InlineSelect` | compact bare select for toolbars |
| `Slider` | `label`, `value`, `min`, `max`, `step`, `onChange`, `format`, `hint`, `showValue` |
| `Toggle` | `checked`, `onChange`, `label`, `description` |
| `Badge` | `tone: neutral\|brand\|success\|warning\|danger\|accent\|info`, `dot`, `icon` |
| `Card` | `title`, `description`, `actions`, `padding`, `bodyClass` |
| `Tabs` | `items: {id,label,icon?,badge?}[]`, `value`, `onChange`, `size` |
| `ChipGroup` | `options: {id,label,icon?}[]`, `value`, `onChange`, `columns` — single-select option chips |
| `Modal` | `open`, `onClose`, `title`, `description`, `footer`, `size: sm\|md\|lg\|xl\|full`, `bodyClass` |
| `ConfirmDialog` | `open`, `onClose`, `onConfirm`, `title`, `message`, `confirmLabel`, `cancelLabel`, `danger`, `loading` |
| `ProgressRing` (`value` 0-100, `size`, `stroke`), `ProgressBar` (`value`, `tone`), `ProcessingHalo` (`label`) | loaders |
| `Skeleton`, `Spinner`, `EmptyState` (`icon`, `title`, `description`, `action`, `compact`) | states |
| `useToast()` → `.success(title, desc?) .error(title, errOrMsg?) .info .warning` | notifications |
| `Markdown` (`text`, `hideCodeBlocks`) | renders chat text |
| `UploadButton` / `UploadDropzone` (`onUploaded(asset)`, `accept`, `multiple`, `kind`, `projectId`, `label`, `title`, `hint`) | upload to library |

### Feature components

| Import | What |
| --- | --- |
| `@/components/Shell` → `PageHeader` (`eyebrow,title,subtitle,actions`), `Logo`, `BackgroundFX` | layout |
| `@/components/AssetTile` → `AssetTile` (`asset, onSelect, selected, onDelete, onRename, extraActions, compact, aspect`), `AssetGrid` (`assets, onSelect, selectedId, onDelete, onRename, empty, compact, extraActions, cols`), `AssetPreview` | media cards |
| `@/components/AssetPicker` → `AssetPicker` (`open,onClose,onPick,kinds,title,selectLabel,projectId`) | choose existing asset |
| `@/components/ModelSelect` → `useProviders(kind, capability?)` → `{data: Provider[], loading}`, `ModelSelect` (`kind, capability, value:{providerId,model}, onChange`), `ProviderGate` (`kind, capability?, title?, description?, action?` — null when a provider exists), `ProviderPill` | providers |
| `@/components/JobCard` → `JobCard` (`job, assets?, onCancel?, onRetry?, compact`), `JobStatusBadge` | job progress |
| `@/lib/hooks` → `useAsync(fn, deps, {enabled})` → `{data,error,loading,reload}`, `useJobs(ids)` → `{jobs,byId,assets,active}`, `useActiveJobs()`, `useDebounced`, `useLocalStorage`, `takeStoredDraft(key)` / `storeDraft(key, v)`, `isActive`, `isTerminal` | data |
| `@/lib/api` → `api.get/post/patch/put/del/form`, `errorMessage(e)`, `formatBytes`, `formatDuration`, `timeAgo`, `formatDate`, `assetUrl(id, download?)` | HTTP |
| `@/lib/upload` → `uploadFiles(files, {kind, projectId, prompt})` → `Asset[]` | uploads |
| `@/lib/assistant-client` → `runAssistant({content, action?, conversationId?, onDelta?})` → `{content,conversationId}`, `parseBrief(text)`, `stripJsonBlocks(text)` | AI brain |
| `@/lib/auth-context` → `useAuth()` → `{user, loading, refresh, signOut}` | session |
| `@/lib/prompt` → `VIDEO_STYLES`, `IMAGE_STYLES`, `CAMERA_MOVES`, `LIGHTING`, `COMPOSITIONS`, `MOTION` (`{id,label,prompt}[]`), `descriptorLabel(list,id)` | prompt vocabulary |
| `@/lib/options` → `ASPECTS`, `RESOLUTIONS`, `FPS`, `QUALITY`, `*_OPTIONS`, `VIDEO_MODES`, `IMAGE_MODES`, `GenerateMode` | option catalogs |
| `@/lib/types` | `Asset`, `Job`, `Project`, `Provider`, `User`, `AdapterMeta`, `ORModel`, `SystemStatus` … |

## HTTP API (all JSON unless noted; errors → `{ error: { code, message, details? } }`; 401 when logged out)

| Method & path | Body / Query → Response |
| --- | --- |
| `POST /api/generate` | `{ kind: 'video'\|'image'\|'audio'\|'3d', mode: GenerateMode, prompt, negative?, providerId?, model?, projectId?, inputAssetIds?: string[], params?: { aspect, resolution, duration, fps, quality, n, strength, seed, style, camera, lighting, composition, motion, image_style } }` → `202 { job }`. `400 NO_PROVIDER` when nothing qualifies. Video modes: `text_to_video / image_to_video / video_to_video`; image: `generate / edit / variation / upscale / remove_background / remove_object`; audio: `speech / music`; 3D: `text_to_3d / image_to_3d`. Inputs: image modes need an image asset (except `generate`), `image_to_video`/`video_to_video` need the matching asset kind. |
| `GET /api/jobs?ids=a,b` (also `?kind=image&status=running&limit=20`, `?active=1`, `?projectId=`) | `{ jobs: Job[], assets: Asset[] }` (assets = outputs referenced by jobs) |
| `GET /api/jobs/:id` · `DELETE /api/jobs/:id` | `{ job, assets }` · cancel |
| `GET /api/assets?kind=image\|video\|audio\|3d\|other&q=&source=upload\|generated\|editor\|studio3d&projectId=&limit=` | `{ assets }` — `asset.url` streams with Range support (`/api/assets/:id/file`, `?download=1` to download) |
| `POST /api/assets` (multipart `file`, `name?`, `kind?`, `width?`, `height?`, `duration?`, `prompt?`, `projectId?`) | `201 { asset }` |
| `PATCH /api/assets/:id` `{name?, prompt?, projectId?}` · `DELETE` | `{ asset }` |
| `GET /api/projects?kind=&q=` · `POST {name, kind: video\|image\|3d\|editor\|assistant\|general, data?, thumbnail?}` | `{ projects }` · `201 { project }` |
| `GET /api/projects/:id` → `{ project, jobs, assets, exports }` · `PATCH {name?, data?, thumbnail?}` · `DELETE` · `POST /api/projects/:id/duplicate` | `{ project }` |
| `GET /api/providers?kind=&capability=` → `{ providers, adapters: AdapterMeta[], capabilityLabels, kindLabels }` · `POST {adapter, kind, name, baseUrl?, apiKey?, config?}` → `201 { provider }` |
| `GET/PATCH/DELETE /api/providers/:id` (`PATCH {name?, baseUrl?, apiKey? (null removes), config?, enabled?}`) · `POST /api/providers/:id/test` → `{ result: {ok,message,latencyMs}, provider }` · `GET /api/providers/:id/models` | |
| `POST /api/editor/export` (multipart `file` Blob, `name`, `format: mp4\|webm`, `projectId?`) | `201 { asset, export, ffmpeg: {available,version}, note }` — MP4 conversion happens only when FFmpeg exists on the server |
| `POST /api/editor/extract-audio {assetId}` | `201 { asset }` (audio MP3) or `503 NO_FFMPEG` |
| `GET /api/system/status` | `{ ffmpeg, ffmpegVersion, worker, dataDir, nodeVersion, counts, openrouter: {configured, model, source}, ready: {video,image,audio,'3d'}, providers[] }` |
| `POST /api/assistant/chat` | SSE stream; use `runAssistant()` helper |
| `GET /api/auth/me` · `POST /api/auth/logout` | `{ user, setupRequired }` |

## Cross-page hand-off

Any page can prefill the Video Generator: `storeDraft(VIDEO_DRAFT_KEY /* 'fouad.video.draft' from lib/options */, draft: VideoDraft)` then `router.push('/video')`. The Video page reads it with `takeStoredDraft` on mount. `VideoDraft` is defined in `lib/types.ts`.

## Job lifecycle

`queued` → `running` (progress 0-100, `stage` text) → `succeeded` (`assetId`, `params.output_asset_ids`) | `failed` (`error`) | `cancelled`.
Poll with `useJobs(ids)`; it stops when all jobs are terminal and returns output `assets`.

## Styling checklist

- Surfaces: `glass rounded-2xl` for panels; `glass-strong` for modals/popovers.
- Inputs: `field` utility (+ `h-10` for inputs/selects, `min-h-24` for textareas).
- Primary action: `Button variant="primary"` (violet→fuchsia gradient). Destructive: `variant="danger"`.
- Lists/grids: `grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-4`.
- Muted text `text-mist-400/500`, labels `text-xs font-medium text-mist-300`, headings `font-display`.
- Loading: `Skeleton` shimmer, `ProgressRing`, `ProcessingHalo`; page transitions `animate-fade-up`.
- Responsive: single column on mobile, two/three-column workspace from `lg`/`xl`. Touch targets ≥ 36px.

## Quality gate before you finish

1. `npx tsc --noEmit -p tsconfig.json` passes.
2. No import of server-only modules from client code; no new npm dependencies.
3. Every user-visible string goes through `strings.ts` (en + ar).
4. Empty / loading / error states exist for every data panel; failures surface the server message (never swallowed).
