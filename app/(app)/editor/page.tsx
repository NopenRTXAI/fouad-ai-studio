'use client';
/**
 * Video Editor page: full-height workspace (toolbar · library · preview + inspector · timeline),
 * asset index, autosaved draft (localStorage), keyboard shortcuts and dialogs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FolderOpen, Keyboard, Library, Save, SlidersHorizontal } from 'lucide-react';
import { Badge, Button, ConfirmDialog, useToast } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import { api, errorMessage } from '@/lib/api';
import { useLocalStorage } from '@/lib/hooks';
import type { Asset } from '@/lib/types';
import { ExportDialog } from './ExportDialog';
import { Inspector } from './Inspector';
import { LibraryPanel, type MediaKind } from './LibraryPanel';
import { ensureAudio } from './media';
import { Preview } from './Preview';
import { ProjectDialog } from './ProjectDialog';
import { S } from './strings';
import { ShortcutsHelp } from './ShortcutsHelp';
import { useEditor } from './store';
import { Timeline } from './Timeline';
import type { EditorDraft, SrtCue, TimelineProject, Track } from './types';

const DRAFT_KEY = 'fouad.editor.draft';

export default function EditorPage() {
  const { s, f } = useStrings(S);
  const { t } = useI18n();
  const toast = useToast();
  const doc = useEditor((st) => st.doc);
  const exporting = useEditor((st) => st.exporting);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hydratedRef = useRef(false);

  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [assetsError, setAssetsError] = useState<string | null>(null);
  const [draggedAsset, setDraggedAsset] = useState<Asset | null>(null);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [exportOpen, setExportOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [trackToDelete, setTrackToDelete] = useState<Track | null>(null);
  const [draft, setDraft] = useLocalStorage<EditorDraft | null>(DRAFT_KEY, null);

  /* ─── asset index (all kinds, so every clip resolves its URL) ───────────── */
  const assetsById = useMemo(() => Object.fromEntries(assets.map((a) => [a.id, a])), [assets]);
  const loadAssets = useCallback(async (kind?: MediaKind) => {
    const d = await api.get<{ assets: Asset[] }>(kind ? `/api/assets?kind=${kind}&limit=200` : '/api/assets?limit=400');
    const incoming = d.assets ?? [];
    setAssets((prev) => {
      // A kind refresh replaces that kind entirely (deleted assets disappear); other kinds are kept.
      const kept = prev.filter((a) => !kind || a.kind !== kind || incoming.some((i) => i.id === a.id));
      const map = new Map(kept.map((a) => [a.id, a] as const));
      for (const a of incoming) map.set(a.id, a);
      return Array.from(map.values());
    });
    return incoming;
  }, []);
  const mergeAssets = useCallback((incoming: Asset[]) => {
    setAssets((prev) => {
      const map = new Map(prev.map((a) => [a.id, a] as const));
      for (const a of incoming) map.set(a.id, a);
      return Array.from(map.values());
    });
  }, []);
  const reloadKind = useCallback(
    async (kind: MediaKind) => {
      setAssetsError(null);
      try {
        await loadAssets(kind);
      } catch (e) {
        setAssetsError(errorMessage(e));
      }
    },
    [loadAssets],
  );
  useEffect(() => {
    let cancelled = false;
    setAssetsLoading(true);
    loadAssets()
      .catch((e) => {
        if (!cancelled) setAssetsError(errorMessage(e));
      })
      .finally(() => {
        if (!cancelled) setAssetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAssets]);

  /* ─── autosaved draft (useLocalStorage) ──────────────────────────────────── */
  useEffect(() => {
    if (hydratedRef.current) return;
    if (draft && draft.version === 1 && draft.project && typeof draft.project === 'object') {
      const st = useEditor.getState();
      if (st.loadProject(draft.project, s.untitled)) {
        setProjectId(draft.projectId ?? null);
        if (draft.project.tracks.length) toast.info(s.draftRestored, draft.project.name);
      }
      hydratedRef.current = true;
      return;
    }
    // localStorage hydration is asynchronous — wait one frame before treating the store as fresh
    const id = requestAnimationFrame(() => {
      hydratedRef.current = true;
    });
    return () => cancelAnimationFrame(id);
  }, [draft, toast, s.draftRestored, s.untitled]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const st = useEditor.getState();
    const timer = setTimeout(() => {
      setDraft({ version: 1, project: st.doc, projectId, savedAt: Date.now() });
    }, 400);
    return () => clearTimeout(timer);
  }, [doc, projectId, setDraft]);

  useEffect(() => () => useEditor.getState().pause(), []);

  /* ─── project persistence ───────────────────────────────────────────────── */
  const quickSave = async () => {
    if (!doc.name.trim() || !projectId) {
      setProjectsOpen(true);
      return;
    }
    try {
      await api.patch(`/api/projects/${projectId}`, { name: doc.name, data: doc });
      toast.success(s.projectSaved, doc.name);
    } catch (e) {
      toast.error(s.projectSaveFailed, e);
    }
  };
  const loadProject = (id: string, data: unknown, name: string) => {
    const ok = useEditor.getState().loadProject(data, name);
    if (ok) setProjectId(id);
    else toast.error(s.emptyProjectData, name);
  };
  const startNew = () => {
    useEditor.getState().newProject(s.untitled);
    setProjectId(null);
  };
  const quickSaveRef = useRef(quickSave);
  quickSaveRef.current = quickSave;

  /* ─── timeline handlers ─────────────────────────────────────────────────── */
  const place = (asset: Asset, trackId: string | null, at: number) => {
    const r = useEditor.getState().placeAsset(asset, trackId, at);
    if (!r) {
      toast.warning(s.dropNotAllowed, asset.name);
      return;
    }
    toast.info(r.pushed ? s.pushedToEnd : s.addedToTimeline, asset.name);
  };
  const importSrt = (cues: SrtCue[]) => {
    const n = cues.length ? useEditor.getState().importSubtitles(cues, 'SRT') : 0;
    if (n) toast.success(f('srtImported', { n }));
    else toast.error(s.srtInvalid);
  };

  /* ─── keyboard shortcuts (paused while typing or while a dialog is open) ─── */
  const shortcutsOn = !exporting && !exportOpen && !projectsOpen && !helpOpen && !trackToDelete;
  useEffect(() => {
    if (!shortcutsOn) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      const st = useEditor.getState();
      if (e.code === 'Space') {
        if (tag === 'BUTTON' || tag === 'A') return; // let focused controls handle Space
        e.preventDefault();
        ensureAudio();
        st.togglePlay();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
        return;
      }
      if (mod && e.code === 'KeyY') {
        e.preventDefault();
        st.redo();
        return;
      }
      if (mod && e.code === 'KeyD') {
        e.preventDefault();
        if (!st.duplicateClip()) toast.info(s.selectFirst);
        return;
      }
      if (mod && e.code === 'KeyS') {
        e.preventDefault(); // keep the browser "Save page" dialog from opening
        void quickSaveRef.current();
        return;
      }
      if (mod || e.altKey) return;
      switch (e.code) {
        case 'KeyS':
          if (!st.splitAtPlayhead()) toast.info(s.splitHint);
          return;
        case 'Delete':
        case 'Backspace':
          e.preventDefault();
          if (!st.removeSelected()) toast.info(s.selectFirst);
          return;
        case 'ArrowLeft':
        case 'ArrowRight': {
          e.preventDefault();
          const step = (e.shiftKey ? 1 : 1 / st.doc.fps) * (e.code === 'ArrowLeft' ? -1 : 1);
          st.setPlayhead(st.playhead + step);
          return;
        }
        case 'Home':
          st.setPlayhead(0);
          return;
        case 'End':
          st.setPlayhead(st.doc.duration);
          return;
        case 'Equal':
        case 'NumpadAdd':
          st.zoomBy(1.3);
          return;
        case 'Minus':
        case 'NumpadSubtract':
          st.zoomBy(1 / 1.3);
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shortcutsOn, toast, s.selectFirst, s.splitHint]);

  const clipCount = useMemo(() => doc.tracks.reduce((n, tr) => n + tr.clips.length, 0), [doc.tracks]);

  return (
    <div className="animate-fade-up flex flex-col gap-3 lg:h-[calc(100vh-64px-48px)] lg:min-h-[640px]">
      {/* top toolbar */}
      <div className="glass flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2">
        <div className="me-auto flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500/30 to-accent-500/20 text-brand-300">
            <Save className="h-3.5 w-3.5" />
          </span>
          <h1 className="font-display truncate text-sm font-semibold text-white">{doc.name || s.untitled}</h1>
          <Badge tone={projectId ? 'success' : 'neutral'} dot className="hidden sm:inline-flex">
            {projectId ? s.saved : s.draft}
          </Badge>
        </div>
        <Button size="sm" variant="ghost" icon={<Save />} onClick={() => void quickSave()} disabled={exporting}>
          {t('save')}
        </Button>
        <Button size="sm" variant="outline" icon={<FolderOpen />} onClick={() => setProjectsOpen(true)} disabled={exporting}>
          {s.projects}
        </Button>
        <span className="hidden h-5 w-px bg-white/[0.08] md:block" />
        <Button size="iconSm" variant={libraryOpen ? 'secondary' : 'ghost'} icon={<Library />} title={s.library} aria-label={s.library} onClick={() => setLibraryOpen((v) => !v)} aria-pressed={libraryOpen} />
        <Button size="iconSm" variant={inspectorOpen ? 'secondary' : 'ghost'} icon={<SlidersHorizontal />} title={s.inspector} aria-label={s.inspector} onClick={() => setInspectorOpen((v) => !v)} aria-pressed={inspectorOpen} />
        <Button size="iconSm" variant="ghost" icon={<Keyboard />} title={s.shortcuts} aria-label={s.shortcuts} onClick={() => setHelpOpen(true)} />
        <Button size="sm" variant="primary" icon={<Download />} loading={exporting} onClick={() => setExportOpen(true)} disabled={exporting}>
          {s.export}
        </Button>
      </div>

      {/* main row: library · preview (+ mobile inspector) · inspector */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
        {libraryOpen && (
          <LibraryPanel
            className="h-80 shrink-0 lg:h-auto lg:w-60 xl:w-72"
            assets={assets}
            loading={assetsLoading}
            error={assetsError}
            projectId={projectId}
            busy={exporting}
            reload={reloadKind}
            onUploaded={(a) => mergeAssets([a])}
            onAdded={(a) => place(a, null, useEditor.getState().playhead)}
            onExtracted={(a) => mergeAssets([a])}
            onDragChange={setDraggedAsset}
          />
        )}
        <div className="flex min-h-0 flex-col gap-3 lg:flex-1">
          <Preview className="min-h-[240px] flex-1 lg:min-h-0" assetsById={assetsById} canvasRef={canvasRef} />
          {inspectorOpen && (
            <div className="lg:hidden">
              <Inspector className="max-h-[26rem]" assetsById={assetsById} busy={exporting} />
            </div>
          )}
        </div>
        {inspectorOpen && <Inspector className="hidden w-72 shrink-0 lg:flex xl:w-80" assetsById={assetsById} busy={exporting} />}
      </div>

      <Timeline
        className="h-[300px] shrink-0 lg:h-80"
        assetsById={assetsById}
        draggedAsset={draggedAsset}
        busy={exporting}
        onDropAsset={place}
        onDeleteTrack={setTrackToDelete}
        onImportSrt={importSrt}
      />

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} projectId={projectId} project={doc} canvasRef={canvasRef} clipCount={clipCount} onExported={(a) => mergeAssets([a])} />
      <ProjectDialog open={projectsOpen} onClose={() => setProjectsOpen(false)} projectId={projectId} project={doc} onLoad={loadProject} onNew={startNew} onSaved={(id) => setProjectId(id)} />
      <ShortcutsHelp open={helpOpen} onClose={() => setHelpOpen(false)} />
      <ConfirmDialog
        open={!!trackToDelete}
        onClose={() => setTrackToDelete(null)}
        onConfirm={() => {
          if (trackToDelete) useEditor.getState().removeTrack(trackToDelete.id);
        }}
        title={s.deleteTrackTitle}
        message={`${trackToDelete?.name ?? ''} — ${s.deleteTrackMsg}`}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
      />
    </div>
  );
}
