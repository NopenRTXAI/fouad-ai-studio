'use client';

import { useState, type ReactNode } from 'react';
import { Badge, Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useStrings } from '@/lib/i18n';
import { ASSISTANT } from './strings';

export type Artifact = Record<string, unknown>;
export type ArtifactKind = 'brief' | 'prompt' | 'improve' | 'storyboard' | 'shotlist' | 'script' | 'character' | 'imagePrompts' | 'unknown';

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : []);
export const text = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Identifies which artifact a JSON payload is (by shape). */
export function classify(d: unknown): ArtifactKind | null {
  if (!isObj(d)) return null;
  if (typeof d.improved_prompt === 'string') return 'improve';
  if (Array.isArray(d.shots)) {
    const first = d.shots[0];
    return isObj(first) && ('shot_size' in first || 'lens' in first) ? 'shotlist' : 'storyboard';
  }
  if (Array.isArray(d.scenes) && (Array.isArray(d.voiceover) || 'logline' in d)) return 'script';
  if ('appearance' in d && 'name' in d) return 'character';
  if (Array.isArray(d.prompts) && !Array.isArray(d.scenes)) return 'imagePrompts';
  if (Array.isArray(d.scenes) && Array.isArray(d.image_prompts)) return 'brief';
  if (typeof d.prompt === 'string') return 'prompt';
  return 'unknown';
}

export interface ArtifactActions {
  onUsePrompt: (prompt: string, patch?: { negative?: string; settings?: Record<string, unknown> }) => void;
  onCreateImages: (prompts: string[], aspect?: string) => void;
  onCreateVideo: (prompt: string, settings?: Record<string, unknown>) => void;
  onSave: (title: string, data: Artifact) => void;
  onDraft: (text: string) => void;
  onCreateVideos?: (prompts: string[]) => void;
}

function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-ink-900/50 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold tracking-[0.18em] text-mist-400 uppercase">{title}</p>
        {right}
      </div>
      {children}
    </div>
  );
}

function CopyButton({ text: value, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      size="xs"
      variant="ghost"
      onClick={async () => {
        await navigator.clipboard.writeText(value).catch(() => undefined);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? '✓' : label}
    </Button>
  );
}

/** Renders any structured artifact produced by the assistant, with actions that hand off to the studios. */
export function ArtifactCard({ data, actions, dense }: { data: Artifact; actions: ArtifactActions; dense?: boolean }) {
  const { s, f } = useStrings(ASSISTANT);
  const kind = classify(data);
  const title = text(data.title) || (kind === 'brief' ? s.brief : kind === 'storyboard' ? s.storyboardTitle : kind === 'script' ? s.script : kind === 'character' ? s.character : kind === 'improve' ? s.improved : kind === 'imagePrompts' ? s.imagePromptsTitle : kind === 'prompt' ? s.promptCard : kind === 'shotlist' ? s.shotlist : s.unknownArtifact);
  const settings = isObj(data.settings) ? (data.settings as Record<string, unknown>) : {};
  const usePrompt = () => actions.onUsePrompt(text(data.prompt) || text(data.improved_prompt), { negative: text(data.negative_prompt), settings });
  const settingsChips = settings && Object.keys(settings).length ? (
    <div className="flex flex-wrap gap-1.5">
      {Object.entries(settings).map(([k, v]) => (
        <Badge key={k} tone="info">
          {k.replace(/_/g, ' ')}: {String(v)}
        </Badge>
      ))}
    </div>
  ) : null;

  const shotCards = Array.isArray(data.scenes) && kind !== 'script' ? data.scenes.filter(isObj) : [];
  const storyboardShots = Array.isArray(data.shots) ? data.shots.filter(isObj) : [];
  const imagePrompts = strings(data.image_prompts).length ? strings(data.image_prompts) : strings(data.prompts);
  const aspect = typeof settings.aspect_ratio === 'string' ? settings.aspect_ratio : undefined;

  return (
    <div className={cn('mt-3 overflow-hidden rounded-2xl border border-brand-400/25 bg-gradient-to-b from-brand-500/[0.08] to-transparent', dense ? '' : 'animate-fade-up')}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.03] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-gradient-to-r from-brand-400 to-accent-400" />
          <h3 className="truncate font-display text-sm font-semibold text-white">{title}</h3>
          <Badge tone="brand">{kind === 'brief' ? 'Creative Brief' : kind}</Badge>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(text(data.prompt) || text(data.improved_prompt)) && <CopyButton text={text(data.prompt) || text(data.improved_prompt)} label={s.copy} />}
          {(kind === 'brief' || kind === 'prompt' || kind === 'improve') && <Button size="xs" variant="primary" onClick={usePrompt}>{s.useInVideo}</Button>}
          {imagePrompts.length > 0 && <Button size="xs" variant="outline" onClick={() => actions.onCreateImages(imagePrompts, aspect)}>{f('createNow', { n: imagePrompts.length })}</Button>}
          <Button size="xs" variant="outline" onClick={() => actions.onSave(title, data)}>{s.saveBrief}</Button>
        </div>
      </header>

      <div className="space-y-3 p-4">
        {kind === 'brief' && (
          <>
            {text(data.concept) && <p className="text-sm leading-relaxed text-mist-200">{text(data.concept)}</p>}
            <div className="grid gap-3 md:grid-cols-2">
              <Section title={s.finalPrompt}><p className="text-sm leading-relaxed text-mist-100">{text(data.prompt)}</p></Section>
              <div className="space-y-3">
                {text(data.negative_prompt) ? <p className="text-xs text-mist-400"><span className="font-medium text-mist-300">{s.negative}: </span>{text(data.negative_prompt)}</p> : null}
                <div className="flex flex-wrap gap-1.5">
                  {text(data.style) && <Badge tone="brand">{text(data.style)}</Badge>}
                  {text(data.camera_movement) && <Badge tone="accent">{s.camera}: {text(data.camera_movement)}</Badge>}
                  {text(data.lighting) && <Badge tone="accent">{s.lighting}: {text(data.lighting)}</Badge>}
                  {text(data.composition) && <Badge tone="accent">{text(data.composition)}</Badge>}
                </div>
              </div>
            </div>
            {shotCards.length > 0 && (
              <Section title={s.scenes} right={<Button size="xs" variant="outline" onClick={() => actions.onCreateImages(shotCards.map((c) => text(c.image_prompt) || text(c.description)), aspect)}>{s.generateAllImages}</Button>}>
                <div className="grid gap-2 md:grid-cols-2">
                  {shotCards.map((c, i) => (
                    <div key={i} className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <Badge tone="neutral">{s.shot} {String(c.index ?? i + 1)}</Badge>
                        {c.duration_seconds !== undefined && <Badge tone="neutral">{String(c.duration_seconds)}s</Badge>}
                        {text(c.camera) && <span className="text-[10px] text-mist-400">{text(c.camera)}</span>}
                      </div>
                      <p className="text-xs leading-relaxed text-mist-200">{text(c.description)}</p>
                      {text(c.lighting) && <p className="mt-1 text-[10px] text-mist-500">{s.lighting}: {text(c.lighting)}</p>}
                      <div className="mt-2 flex gap-1.5">
                        <Button size="xs" variant="ghost" onClick={() => actions.onCreateImages([text(c.image_prompt) || text(c.description)], aspect)}>{s.generateImage}</Button>
                        <Button size="xs" variant="ghost" onClick={() => actions.onCreateVideo(text(c.video_prompt) || text(c.description))}>{s.generateVideoShot}</Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Section>
            )}
            {imagePrompts.length > 0 && (
              <Section title={s.imagePrompts}>
                <ol className="space-y-1.5">
                  {imagePrompts.map((p, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-mist-200">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/[0.06] text-[10px] text-mist-300">{i + 1}</span>
                      <span className="min-w-0 flex-1">{p}</span>
                      <Button size="xs" variant="ghost" onClick={() => actions.onCreateImages([p], aspect)}>{s.generateImage}</Button>
                    </li>
                  ))}
                </ol>
              </Section>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              {strings(data.video_instructions).length > 0 && <Section title={s.videoInstructions}><ol className="list-decimal space-y-1 ps-4 text-xs text-mist-200">{strings(data.video_instructions).map((v, i) => <li key={i}>{v}</li>)}</ol></Section>}
              {strings(data.sound_design).length > 0 && <Section title={s.soundDesign}><ul className="list-disc space-y-1 ps-4 text-xs text-mist-200">{strings(data.sound_design).map((v, i) => <li key={i}>{v}</li>)}</ul></Section>}
            </div>
            {settingsChips && <div className="flex flex-wrap items-center gap-2 text-[10px] text-mist-400"><span className="font-medium text-mist-300 uppercase tracking-widest">{s.settings}</span>{settingsChips}</div>}
          </>
        )}

        {kind === 'prompt' && (
          <>
            <p className="text-sm leading-relaxed text-mist-100">{text(data.prompt)}</p>
            {text(data.negative_prompt) && <p className="text-xs text-mist-400">{s.negative}: {text(data.negative_prompt)}</p>}
            <div className="flex flex-wrap gap-1.5">{[text(data.camera_movement) && `${s.camera}: ${text(data.camera_movement)}`, text(data.lighting) && `${s.lighting}: ${text(data.lighting)}`, text(data.composition)].filter(Boolean).map((t) => <Badge key={t} tone="accent">{t}</Badge>)}</div>
            {settingsChips}
            {strings(data.notes).length > 0 && <Section title={s.notes}><ul className="list-disc space-y-1 ps-4 text-xs text-mist-200">{strings(data.notes).map((n, i) => <li key={i}>{n}</li>)}</ul></Section>}
          </>
        )}

        {kind === 'improve' && (
          <>
            <p className="text-sm leading-relaxed text-mist-100">{text(data.improved_prompt)}</p>
            {text(data.negative_prompt) && <p className="text-xs text-mist-400">{s.negative}: {text(data.negative_prompt)}</p>}
            <div className="flex items-center gap-2 text-xs text-mist-400">
              {typeof data.score_before === 'number' && <Badge tone="neutral">{s.before}: {data.score_before}/10</Badge>}
              <span>→</span>
              {typeof data.score_after === 'number' && <Badge tone="success">{s.after}: {data.score_after}/10</Badge>}
            </div>
            {strings(data.changes).length > 0 && <Section title={s.changes}><ul className="list-disc space-y-1 ps-4 text-xs text-mist-200">{strings(data.changes).map((c, i) => <li key={i}>{c}</li>)}</ul></Section>}
          </>
        )}

        {(kind === 'storyboard' || kind === 'shotlist') && (
          <>
            {text(data.logline) && <p className="text-sm text-mist-200">{text(data.logline)}</p>}
            <div className="grid gap-2 md:grid-cols-2">
              {storyboardShots.map((sh, i) => (
                <div key={i} className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <Badge tone="neutral">{s.shot} {String(sh.index ?? i + 1)}</Badge>
                    {text(sh.shot_size) && <Badge tone="info">{text(sh.shot_size)}</Badge>}
                    {text(sh.lens) && <span className="text-[10px] text-mist-400">{text(sh.lens)}</span>}
                    {sh.duration !== undefined || sh.duration_seconds !== undefined ? <Badge tone="neutral">{String(sh.duration ?? sh.duration_seconds)}s</Badge> : null}
                  </div>
                  <p className="text-xs leading-relaxed text-mist-200">{text(sh.description) || text(sh.subject_action)}</p>
                  <p className="mt-1 text-[10px] text-mist-500">{[text(sh.camera_move) || text(sh.camera), text(sh.lighting), text(sh.transition)].filter(Boolean).join(' · ')}</p>
                  <div className="mt-2 flex gap-1.5">
                    {(text(sh.image_prompt) || text(sh.description)) && <Button size="xs" variant="ghost" onClick={() => actions.onCreateImages([text(sh.image_prompt) || text(sh.description)])}>{s.generateImage}</Button>}
                    {(text(sh.video_prompt) || text(sh.prompt)) && <Button size="xs" variant="ghost" onClick={() => actions.onCreateVideo(text(sh.video_prompt) || text(sh.prompt))}>{s.generateVideoShot}</Button>}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => actions.onCreateImages(storyboardShots.map((sh) => text(sh.image_prompt) || text(sh.description)))}>{s.generateAllImages}</Button>
              <Button size="sm" variant="outline" onClick={() => (actions.onCreateVideos ? actions.onCreateVideos(storyboardShots.map((sh) => text(sh.video_prompt) || text(sh.prompt) || text(sh.description)).filter(Boolean)) : storyboardShots.forEach((sh) => actions.onCreateVideo(text(sh.video_prompt) || text(sh.prompt) || text(sh.description))))}>{s.generateAllVideos}</Button>
            </div>
          </>
        )}

        {kind === 'imagePrompts' && (
          <>
            <div className="flex flex-wrap gap-1.5">{text(data.style) && <Badge tone="brand">{text(data.style)}</Badge>}{text(data.aspect_ratio) && <Badge tone="accent">{text(data.aspect_ratio)}</Badge>}{text(data.negative_prompt) && <Badge tone="neutral">{s.negative}: {text(data.negative_prompt)}</Badge>}</div>
            <ol className="space-y-1.5">
              {imagePrompts.map((p, i) => (
                <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-mist-200">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/[0.06] text-[10px] text-mist-300">{i + 1}</span>
                  <span className="min-w-0 flex-1">{p}</span>
                  <Button size="xs" variant="ghost" onClick={() => actions.onCreateImages([p], text(data.aspect_ratio))}>{s.generateImage}</Button>
                </li>
              ))}
            </ol>
          </>
        )}

        {kind === 'script' && (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-3">
              {text(data.logline) && <p className="text-sm text-mist-200">{text(data.logline)}</p>}
              {(data.scenes as unknown[]).filter(isObj).map((sc, i) => (
                <div key={i} className="rounded-xl border border-white/[0.06] bg-ink-950/40 p-3">
                  <p className="text-[10px] font-semibold tracking-widest text-brand-300 uppercase">{text(sc.heading) || `${s.scenes} ${String(sc.scene ?? i + 1)}`}</p>
                  {text(sc.action) && <p className="mt-1 text-xs leading-relaxed text-mist-200">{text(sc.action)}</p>}
                  {text(sc.dialogue) && <p className="mt-1 border-s-2 border-accent-400/50 ps-2 text-xs italic text-mist-300">{text(sc.dialogue)}</p>}
                  <p className="mt-1 text-[10px] text-mist-500">{[text(sc.camera) && `${s.camera}: ${text(sc.camera)}`, text(sc.lighting) && `${s.lighting}: ${text(sc.lighting)}`, sc.duration_seconds !== undefined && `${sc.duration_seconds}s`].filter(Boolean).join(' · ')}</p>
                </div>
              ))}
            </div>
            <div className="space-y-3">
              {strings(data.voiceover).length > 0 && <Section title={s.voiceover}><ul className="list-disc space-y-1 ps-4 text-xs text-mist-200">{strings(data.voiceover).map((v, i) => <li key={i}>{v}</li>)}</ul></Section>}
              {strings(data.sound_design).length > 0 && <Section title={s.sound}><ul className="list-disc space-y-1 ps-4 text-xs text-mist-200">{strings(data.sound_design).map((v, i) => <li key={i}>{v}</li>)}</ul></Section>}
            </div>
          </div>
        )}

        {kind === 'character' && (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2 text-xs leading-relaxed text-mist-200">
              <p className="font-display text-base font-semibold text-white">{text(data.name)}</p>
              {text(data.description) && <p>{text(data.description)}</p>}
              {([
                [s.appearance, data.appearance],
                [s.personality, data.personality],
                [s.wardrobe, data.wardrobe],
                [s.voice, data.voice],
              ] as [string, unknown][]).map(([label, value]) => (text(value) ? (
                <p key={label}><span className="font-medium text-mist-300">{label}: </span>{text(value)}</p>
              ) : null))}
            </div>
            <div className="space-y-3">
              {strings(data.reference_prompts).length > 0 && <Section title={s.referencePrompts}><ol className="space-y-1.5 ps-4 text-xs text-mist-200 list-decimal">{strings(data.reference_prompts).map((p, i) => <li key={i}>{p}</li>)}</ol></Section>}
              {strings(data.consistency_tips).length > 0 && <Section title={s.consistency}><ul className="list-disc space-y-1 ps-4 text-xs text-mist-200">{strings(data.consistency_tips).map((t, i) => <li key={i}>{t}</li>)}</ul></Section>}
              {strings(data.reference_prompts).length > 0 && <Button size="sm" variant="outline" onClick={() => actions.onCreateImages(strings(data.reference_prompts), '1:1')}>{f('createNow', { n: strings(data.reference_prompts).length })}</Button>}
            </div>
          </div>
        )}

        {kind === 'unknown' && <pre className="overflow-x-auto rounded-xl border border-white/[0.06] bg-ink-950 p-3 font-mono text-xs text-mist-200">{JSON.stringify(data, null, 2)}</pre>}
      </div>
    </div>
  );
}
