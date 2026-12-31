/**
 * 3D STUDIO — interactive three.js scene editor with AI 3D generation.
 * The R3F viewport is loaded client-only (`ssr: false`); everything else is shared UI.
 */
'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { errorMessage } from '@/lib/api';
import { useToast } from '@/components/ui';
import { useStrings } from '@/lib/i18n';
import { Hierarchy } from './Hierarchy';
import { AiBuilder } from './AiBuilder';
import { AiGenerate } from './AiGenerate';
import { Inspector } from './Inspector';
import { Toolbar } from './Toolbar';
import { OpenProjectsModal, SaveProjectModal } from './ProjectsModal';
import { SnapshotNotice, type SnapshotResult } from './SnapshotNotice';
import { getSelected, useStudio } from './store';
import { downloadBlob, frameSelected, markHydrated, restoreDraft, saveProject, saveSnapshot, writeDraft } from './actions';
import { setNotifier } from './notify';
import { S } from './strings';

function ViewportSkeleton() {
  const { s } = useStrings(S);
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3">
      <Loader2 className="h-6 w-6 animate-spin text-brand-400" />
      <p className="text-xs text-mist-500">{s.loadingViewport}</p>
    </div>
  );
}

/** WebGL canvas + three.js are client-only and code-split from the page shell. */
const Viewport = dynamic(() => import('./Viewport'), { ssr: false, loading: () => <ViewportSkeleton /> });

const LANG_KEY = 'fouad.lang';

export default function Studio3DPage() {
  const { s, lang } = useStrings(S);
  const toast = useToast();
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [saveModal, setSaveModal] = useState<{ open: boolean; asNew: boolean }>({ open: false, asNew: false });
  const [snapshot, setSnapshot] = useState<SnapshotResult | null>(null);
  const restored = useRef(false);
  const modalOpenRef = useRef(false);

  // Non-React actions (import / export / projects) report through the shared toasts in the active language.
  useEffect(() => setNotifier(toast, lang), [toast, lang]);

  // Restore the unsaved scene once the saved language has been applied (so toasts are localised).
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LANG_KEY);
    } catch {
      /* private mode */
    }
    const run = () => {
      if (restored.current) return;
      restored.current = true;
      if (!restoreDraft()) markHydrated();
    };
    if (!saved) {
      run();
      return;
    }
    const timer = setTimeout(run, 80);
    return () => clearTimeout(timer);
  }, [lang]);

  // Autosave the scene (JSON only) as a local draft, debounced.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = useStudio.subscribe((st, prev) => {
      if (st.scene === prev.scene && st.project === prev.project) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(writeDraft, 800);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const onBefore = (e: BeforeUnloadEvent) => {
      if (!useStudio.getState().project.dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBefore);
    return () => window.removeEventListener('beforeunload', onBefore);
  }, []);

  useEffect(() => {
    modalOpenRef.current = projectsOpen || saveModal.open;
  }, [projectsOpen, saveModal]);

  const persist = useCallback(
    async (asNew: boolean, name: string) => {
      const st = useStudio.getState();
      const ref = await saveProject({ id: st.project.id, name, asNew });
      const cur = useStudio.getState();
      cur.patchScene({ name: ref.name });
      cur.setProject({ id: ref.id, name: ref.name, dirty: false });
      writeDraft();
      toast.success(s.saved);
    },
    [toast, s],
  );

  /** Quick save: existing project → PATCH directly; otherwise the name dialog. */
  const save = useCallback(
    async (asNew = false) => {
      const st = useStudio.getState();
      if (st.project.id && !asNew) {
        const name = st.scene.name || st.project.name;
        try {
          await persist(false, name);
        } catch (e) {
          toast.error(s.saveFailed, errorMessage(e));
        }
        return;
      }
      setSaveModal({ open: true, asNew });
    },
    [persist, toast, s],
  );

  const onSnapshot = useCallback(async () => {
    try {
      const res = await saveSnapshot({ projectId: useStudio.getState().project.id });
      if (res) setSnapshot({ assetId: res.asset.id, assetName: res.asset.name, blob: res.blob, draft: res.draft });
    } catch (e) {
      toast.error(s.snapshotFailed, errorMessage(e));
    }
  }, [toast, s]);

  // Keyboard shortcuts: W/E/R transform · Esc deselect · Del delete · F frame · Space play · Ctrl+S save.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = Boolean(target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable));
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void save(e.shiftKey);
        return;
      }
      if (typing || mod || e.altKey || modalOpenRef.current) return;
      const st = useStudio.getState();
      const key = e.key.toLowerCase();
      if (key === 'escape') st.select(null);
      else if (key === 'w') st.setMode('translate');
      else if (key === 'e') st.setMode('rotate');
      else if (key === 'r') st.setMode('scale');
      else if (key === 'delete' || key === 'backspace') {
        const sel = getSelected();
        if (sel) st.removeObject(sel.id);
      } else if (key === 'f') void frameSelected();
      else if (key === ' ') {
        e.preventDefault();
        st.patchScene({ playing: !st.scene.playing });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save]);

  const closeSnapshot = useCallback(() => setSnapshot(null), []);

  return (
    <div className="animate-fade-up flex flex-col gap-3 lg:h-[calc(100vh-64px-48px)] lg:flex-row">
      <aside className="scrollbar-none order-2 flex flex-col gap-3 lg:order-1 lg:w-[280px] lg:shrink-0 lg:overflow-y-auto">
        <Hierarchy />
        <AiGenerate />
        <AiBuilder />
      </aside>

      <section className="order-1 flex h-[52vh] min-h-[360px] flex-col gap-3 lg:order-2 lg:h-auto lg:min-h-0 lg:flex-1">
        <Toolbar onSnapshot={() => void onSnapshot()} onOpenProject={() => setProjectsOpen(true)} onSave={() => void save(false)} onSaveAs={() => void save(true)} />
        <div className="glass-strong relative min-h-0 flex-1 overflow-hidden rounded-2xl p-1.5">
          <Viewport />
        </div>
      </section>

      <Inspector />

      <OpenProjectsModal open={projectsOpen} onClose={() => setProjectsOpen(false)} />
      <SaveProjectModal
        open={saveModal.open}
        asNew={saveModal.asNew}
        onClose={() => setSaveModal((m) => ({ ...m, open: false }))}
      />
      {snapshot && <SnapshotNotice result={snapshot} onClose={closeSnapshot} onDownload={() => downloadBlob(snapshot.blob, '3d-render.png')} />}
    </div>
  );
}
