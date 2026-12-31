'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, Clapperboard, Image as ImageIcon, KeyRound, ListVideo, Loader2, MessageSquarePlus, Plus, Save, Send, Sparkles, Trash2, Wand2, X, type LucideIcon } from 'lucide-react';
import { Button, Card, ConfirmDialog, EmptyState, Markdown, Skeleton } from '@/components/ui';
import { JobCard } from '@/components/JobCard';
import { PageHeader } from '@/components/Shell';
import { api, errorMessage, timeAgo } from '@/lib/api';
import { parseBrief, runAssistant, stripJsonBlocks } from '@/lib/assistant-client';
import { useAsync, useJobs, storeDraft } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import { VIDEO_DRAFT_KEY } from '@/lib/options';
import type { AssistantAction } from '@/lib/assistant';
import type { ChatMessage, Conversation, Project, SystemStatus } from '@/lib/types';
import { ArtifactCard, classify, isObj, strings, type Artifact, type ArtifactActions, type ArtifactKind } from './artifacts';
import { ASSISTANT } from './strings';

type QuickKey = 'prompt' | 'improve' | 'storyboard' | 'images' | 'video' | 'save';
type DraftSettings = Record<string, unknown>;

const QUICK: [QuickKey, LucideIcon, keyof typeof ASSISTANT.en, keyof typeof ASSISTANT.en][] = [
  ['prompt', Wand2, 'generatePrompt', 'hintPrompt'],
  ['improve', Sparkles, 'improvePrompt', 'hintImprove'],
  ['storyboard', ListVideo, 'storyboard', 'hintStoryboard'],
  ['images', ImageIcon, 'createImages', 'hintImages'],
  ['video', Clapperboard, 'generateVideo', 'hintVideo'],
  ['save', Save, 'saveProject', 'hintSave'],
];

export default function AssistantPage() {
  const { lang, t } = useI18n();
  const { s, f } = useStrings(ASSISTANT);
  const router = useRouter();
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConv, setLoadingConversation] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [partial, setPartial] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<QuickKey | null>(null);
  const [jobIds, setJobIds] = useState<string[]>([]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [mobileList, setMobileList] = useState(false);
  const [savedName, setSavedName] = useState<string | null>(null);
  const { jobs, assets } = useJobs(jobIds);
  const status = useAsync(() => api.get<SystemStatus>('/api/system/status'), []);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadConvs = useCallback(async () => {
    try {
      const d = await api.get<{ conversations: Conversation[] }>('/api/conversations');
      setConvs(d.conversations);
      return d.conversations;
    } catch {
      return [];
    }
  }, []);

  const open = useCallback(async (id: string) => {
    setCurrentId(id);
    setMobileList(false);
    setLoadingConversation(true);
    setError(null);
    try {
      const d = await api.get<{ messages: ChatMessage[] }>(`/api/conversations/${id}`);
      setMessages(d.messages);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoadingConversation(false);
    }
  }, []);

  useEffect(() => {
    void loadConvs().then((list) => {
      if (list[0]) void open(list[0].id);
    });
  }, [loadConvs, open]);

  const newChat = () => {
    setCurrentId(null);
    setMessages([]);
    setError(null);
    setMobileList(false);
  };

  /** Last assistant artifact of one of the given shapes, searching newest → oldest. */
  const latestOf = useCallback(
    (kinds: ArtifactKind[]) => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const m = messages[i];
        if (m.role !== 'assistant') continue;
        const d = parseBrief(m.content) as Artifact | null;
        const k = classify(d);
        if (d && k && kinds.includes(k)) return d;
      }
      return null;
    },
    [messages],
  );
  const lastUserText = useMemo(() => [...messages].reverse().find((m) => m.role === 'user')?.content ?? '', [messages]);
  const currentConv = convs.find((c) => c.id === currentId);
  const brief = latestOf(['brief', 'prompt']);
  const briefSettings = (brief?.settings ?? {}) as DraftSettings;

  const send = async (content: string, action: AssistantAction = 'chat') => {
    const trimmed = content.trim();
    if (!trimmed || streaming) return;
    setStreaming(true);
    setPartial('');
    setError(null);
    setInput('');
    setMessages((prev) => [...prev, { id: `local-${Date.now()}`, conversationId: currentId ?? '', role: 'user', content: trimmed, meta: { action }, createdAt: Date.now() }]);
    abortRef.current = new AbortController();
    try {
      const r = await runAssistant({ content: trimmed, action, conversationId: currentId, signal: abortRef.current.signal, onDelta: (tx) => setPartial((p) => p + tx) });
      setMessages((prev) => [...prev, { id: r.messageId || `local-a-${Date.now()}`, conversationId: r.conversationId, role: 'assistant', content: r.content, meta: { action }, createdAt: Date.now() }]);
      if (r.conversationId !== currentId) setCurrentId(r.conversationId);
      void loadConvs();
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setError(errorMessage(e));
    } finally {
      setStreaming(false);
      setPartial('');
      setBusy(null);
    }
  };

  /** Hands a prompt + settings to the Video Generator. */
  const toVideo = (prompt: string, patch?: { negative?: string; settings?: DraftSettings; projectId?: string | null }) => {
    const st = patch?.settings ?? {};
    storeDraft(VIDEO_DRAFT_KEY, {
      prompt,
      negative: patch?.negative,
      style: st.style,
      camera: st.camera ?? st.camera_movement,
      lighting: st.lighting,
      composition: st.composition,
      duration: st.duration,
      aspect: st.aspect_ratio,
      resolution: st.resolution,
      projectId: patch?.projectId ?? currentConv?.projectId ?? null,
    });
    router.push('/video');
  };

  /** Real media generation through the job queue; explains when no provider can serve it. */
  const createMedia = async (kind: 'image' | 'video', prompts: string[], aspect?: string) => {
    const capability = kind === 'image' ? 'generate' : 'text_to_video';
    try {
      const provs = await api.get<{ providers: unknown[] }>(`/api/providers?kind=${kind}&capability=${capability}`);
      if (!provs.providers.length) {
        setError(`${kind === 'image' ? s.noImageProvider : s.noVideoProvider}. ${s.noProviderDesc}`);
        return false;
      }
      const created: string[] = [];
      for (const p of prompts) {
        const r = await api.post<{ job: { id: string } }>('/api/generate', { kind, mode: capability, prompt: p, projectId: currentConv?.projectId ?? undefined, params: { aspect: aspect || (kind === 'image' ? '1:1' : '16:9') } });
        created.push(r.job.id);
      }
      setJobIds((prev) => [...prev, ...created]);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };

  const artifactActions: ArtifactActions = useMemo(
    () => ({
      onUsePrompt: (prompt, patch) => toVideo(prompt, patch),
      onCreateImages: (prompts, aspect) => void createMedia('image', prompts, aspect),
      onCreateVideo: (prompt, settings) => toVideo(prompt, { settings }),
      onCreateVideos: async (prompts: string[]) => {
        if (await createMedia('video', prompts)) return;
      },
      onDraft: (text) => setInput(text),
      onSave: async (title, data) => {
        try {
          const r = await api.post<{ project: Project }>('/api/projects', { name: title || currentConv?.title || 'Assistant project', kind: 'assistant', data: { conversationId: currentId, brief: data, messages: messages.slice(-20) }, thumbnail: null });
          setSavedName(r.project.name);
          window.setTimeout(() => setSavedName(null), 5000);
        } catch (e) {
          setError(errorMessage(e));
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentConv, messages],
  );

  const quick = (key: QuickKey) => {
    if (streaming || busy) return;
    const idea = input.trim();
    const promptText = typeof brief?.prompt === 'string' ? brief.prompt : '';
    switch (key) {
      case 'prompt':
        if (idea) void send(idea, 'prompt');
        break;
      case 'improve': {
        const draft = idea || promptText;
        if (draft) void send(draft, 'improve');
        break;
      }
      case 'storyboard':
        void send(idea || promptText || lastUserText || s.seedPrompt, 'storyboard');
        break;
      case 'images': {
        const prompts = strings(brief?.image_prompts) || strings(latestOf(['imagePrompts', 'storyboard'])?.prompts);
        if (prompts.length) void createMedia('image', prompts, typeof briefSettings.aspect_ratio === 'string' ? briefSettings.aspect_ratio : undefined);
        else void send(idea || promptText || s.seedPrompt, 'images');
        break;
      }
      case 'video':
        if (promptText) toVideo(promptText, { negative: typeof brief?.negative_prompt === 'string' ? brief.negative_prompt : undefined, settings: briefSettings });
        break;
      case 'save': {
        const data = brief ?? latestOf(['storyboard', 'script', 'character', 'imagePrompts', 'shotlist']) ?? { messages: messages.slice(-10) };
        setBusy('save');
        void artifactActions.onSave((typeof brief?.title === 'string' && brief.title) || currentConv?.title || 'Assistant project', data);
        break;
      }
    }
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, partial, jobs.length]);

  const configured = Boolean(status.data?.openrouter.configured);
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  };
  const outputAssets = (j: (typeof jobs)[number]) => Object.values(assets).filter((a) => a.id === j.assetId || (Array.isArray(j.params.output_asset_ids) && (j.params.output_asset_ids as string[]).includes(a.id)));

  return (
    <div className="flex h-[calc(100vh-64px-48px)] flex-col">
      <PageHeader eyebrow={s.eyebrow} title={s.title} subtitle={s.subtitle} />
      {!status.loading && !configured && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning-400/25 bg-warning-400/[0.06] p-4">
          <div className="flex items-start gap-3">
            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-warning-400" />
            <div>
              <p className="text-sm font-semibold text-white">{s.noKeyTitle}</p>
              <p className="text-xs text-mist-300">{s.noKeyDesc}</p>
            </div>
          </div>
          <Link href="/settings/api">
            <Button variant="primary" size="sm">
              {s.goSettings}
            </Button>
          </Link>
        </div>
      )}
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] gap-4 lg:grid-cols-[260px_1fr]">
        {/* Conversations */}
        <Card className={mobileList ? 'flex' : 'hidden lg:flex'} padding={false} bodyClass="flex h-full w-full min-w-0 flex-col p-2">
          <div className="flex items-center justify-between gap-2 px-2 py-2">
            <p className="text-[11px] font-semibold tracking-[0.18em] text-mist-400 uppercase">{s.conversations}</p>
            <Button size="iconSm" variant="ghost" onClick={newChat} aria-label={s.newConversation}>
              <MessageSquarePlus />
            </Button>
          </div>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1 scrollbar-none">
            <button type="button" onClick={newChat} className={`mb-1 flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-start text-xs transition hover:bg-white/5 ${!currentId ? 'bg-white/[0.07] text-white' : 'text-mist-300'}`}>
              <Plus className="h-3.5 w-3.5" /> {s.newConversation}
            </button>
            {convs.length === 0 && <p className="px-3 py-4 text-center text-[11px] text-mist-500">{s.noConversations}</p>}
            {convs.map((c) => (
              <div key={c.id} className={`group flex items-center gap-1 rounded-xl transition ${c.id === currentId ? 'bg-white/[0.07]' : 'hover:bg-white/[0.04]'}`}>
                <button type="button" onClick={() => void open(c.id)} className="min-w-0 flex-1 cursor-pointer px-3 py-2 text-start">
                  <p className={`truncate text-xs ${c.id === currentId ? 'font-medium text-white' : 'text-mist-200'}`}>{c.title || s.unsavedConv}</p>
                  <p className="text-[10px] text-mist-500">{timeAgo(c.updatedAt, lang)}</p>
                </button>
                <button type="button" onClick={() => setDeleteId(c.id)} aria-label={s.deleteConv} className="cursor-pointer rounded-md p-1.5 text-mist-500 opacity-0 transition hover:bg-danger-500/15 hover:text-danger-400 group-hover:opacity-100 focus-visible:opacity-100">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </Card>

        {/* Chat */}
        <Card padding={false} bodyClass="flex h-full w-full min-w-0 min-h-0 flex-col p-0">
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Button size="iconSm" variant="ghost" className="lg:hidden" onClick={() => setMobileList((v) => !v)} aria-label={s.conversations}>
                <MessageSquarePlus />
              </Button>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400/30 to-orange-500/20 text-amber-300 [&>svg]:h-4 [&>svg]:w-4">
                <Sparkles />
              </span>
              <p className="truncate text-sm font-medium text-white">{currentConv?.title ?? s.unsavedConv}</p>
            </div>
            <Link href="/settings/api" className="text-[11px] text-accent-300 hover:underline">
              {s.goSettings}
            </Link>
          </div>

          <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
            {loadingConv && <Skeleton className="h-24 w-full" />}
            {!loadingConv && messages.length === 0 && !streaming && <EmptyState icon={<Sparkles />} title={s.emptyTitle} description={s.emptyDesc} />}
            {messages.map((m) => {
              if (m.role === 'user') {
                return (
                  <div key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-ee-md bg-gradient-to-br from-brand-500/25 to-accent-500/15 px-4 py-2.5 text-sm text-mist-100">
                      <p className="whitespace-pre-wrap">{m.content}</p>
                      {typeof m.meta.action === 'string' && m.meta.action !== 'chat' && <p className="mt-1 text-[10px] text-mist-400 capitalize">{m.meta.action}</p>}
                    </div>
                  </div>
                );
              }
              const data = parseBrief(m.content) as Artifact | null;
              const kind = classify(data);
              const prose = stripJsonBlocks(m.content);
              const showCard = Boolean(data && kind);
              const requested = typeof m.meta.requested === 'string' ? m.meta.requested : '';
              const model = typeof m.meta.model === 'string' ? m.meta.model : '';
              const actionLabel = typeof m.meta.action === 'string' && m.meta.action !== 'chat' ? m.meta.action : '';
              return (
                <div key={m.id} className="animate-fade-in">
                  {prose && <Markdown text={prose} className="max-w-3xl" />}
                  {showCard && data && <ArtifactCard data={data} actions={artifactActions} />}
                  {!prose && !showCard && <pre className="whitespace-pre-wrap text-sm text-mist-200">{m.content}</pre>}
                  {(model || actionLabel) && (
                    <p className="mt-1.5 text-[10px] text-mist-500">
                      {model && (requested && requested !== model ? `${f('answeredBy', { model })} · ${f('fallbackNote', { requested })}` : f('answeredBy', { model }))}
                      {typeof m.meta.action === 'string' && m.meta.action !== 'chat' ? ` · ${m.meta.action}` : ''}
                    </p>
                  )}
                </div>
              );
            })}
            {streaming && (
              <div className="animate-fade-in">
                {partial ? (
                  <div className="max-w-3xl">
                    <Markdown text={stripJsonBlocks(partial)} />
                    {partial.includes('```') && (
                      <p className="mt-2 flex items-center gap-1.5 text-[10px] text-mist-500">
                        <Loader2 className="h-3 w-3 animate-spin" /> {s.thinking}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-mist-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> {s.thinking}
                  </div>
                )}
              </div>
            )}
            {error && (
              <div className="rounded-2xl border border-danger-500/30 bg-danger-500/10 p-4">
                <p className="flex items-start gap-2 text-sm text-danger-400">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="break-words">{s.failTitle}: {error}</span>
                </p>
                {/openrouter|key/i.test(error) && (
                  <Link href="/settings/api" className="mt-2 inline-block text-xs text-accent-300 hover:underline">
                    {s.goSettings} →
                  </Link>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => void send(lastUserText || input)}>
                    {s.retry}
                  </Button>
                  <Link href="/models">
                    <Button size="sm" variant="outline">{s.connect}</Button>
                  </Link>
                </div>
              </div>
            )}
            {jobs.length > 0 && (
              <div className="space-y-2">
                <p className="text-[10px] font-semibold tracking-[0.18em] text-mist-400 uppercase">{s.jobsTitle}</p>
                {jobs.map((j) => (
                  <JobCard key={j.id} job={j} assets={outputAssets(j)} compact />
                ))}
              </div>
            )}
            {savedName && (
              <p className="flex items-center gap-2 rounded-xl border border-success-500/30 bg-success-500/10 px-3 py-2 text-xs text-success-400">
                <Check className="h-4 w-4" /> {s.savedProject}: {savedName}
              </p>
            )}
          </div>

          {/* Composer */}
          <div className="border-t border-white/[0.06] p-3">
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK.map(([key, Icon, label, hint]) => (
                <button key={key} type="button" title={s[hint]} disabled={streaming || busy === key} onClick={() => quick(key)} className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.08] bg-ink-800/70 px-3 text-xs font-medium text-mist-200 transition hover:border-brand-400/50 hover:bg-brand-500/10 hover:text-white disabled:opacity-50 [&>svg]:h-3.5 [&>svg]:w-3.5">
                  {busy === key ? <Loader2 className="animate-spin" /> : <Icon />}
                  {s[label]}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} rows={1} placeholder={s.placeholder} disabled={streaming} className="field min-h-11 max-h-40 flex-1 resize-none py-2.5" />
              {streaming ? (
                <Button size="icon" variant="danger" onClick={() => abortRef.current?.abort()} aria-label={s.stop}>
                  <X />
                </Button>
              ) : (
                <Button size="icon" variant="primary" loading={busy !== null} disabled={!input.trim()} onClick={() => void send(input)} aria-label={s.send}>
                  <Send />
                </Button>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] text-mist-500">{s.inputHint}</p>
              {messages.length === 0 && !streaming && (
                <div className="flex flex-wrap gap-1.5">
                  {[s.ideaBmw, s.ideaPerfume, s.ideaAstronaut, s.ideaCity].map((idea) => (
                    <button key={idea} type="button" onClick={() => void send(idea)} className="cursor-pointer rounded-full border border-white/[0.08] bg-white/[0.02] px-2.5 py-1 text-[10px] text-mist-300 transition hover:border-brand-400/50 hover:text-white">
                      {idea}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>
      </div>
      <ConfirmDialog
        open={Boolean(deleteId)}
        onClose={() => setDeleteId(null)}
        title={s.deleteConv}
        message={s.deleteConvMsg}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        onConfirm={async () => {
          if (!deleteId) return;
          await api.del(`/api/conversations/${deleteId}`).catch(() => undefined);
          if (deleteId === currentId) newChat();
          await loadConvs();
        }}
      />
    </div>
  );
}
