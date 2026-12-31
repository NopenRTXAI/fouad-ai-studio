/**
 * Project modals: open a saved 3D scene (`GET /api/projects?kind=3d`) and the
 * save / save-as dialog (`POST` / `PATCH /api/projects`).
 */
'use client';

import { useEffect, useState } from 'react';
import { Box, FolderOpen, Loader2, Save, Trash2 } from 'lucide-react';
import { Button, ConfirmDialog, Input, Modal, useToast } from '@/components/ui';
import { useStrings, useI18n } from '@/lib/i18n';
import { api, errorMessage, formatDate } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import type { Project } from '@/lib/types';
import { looksLikeScene } from './types';
import { useStudio } from './store';
import { newScene, openProject, saveProject, writeDraft } from './actions';
import { S, objectsCount } from './strings';

const sceneOf = (p: Project): Record<string, unknown> | null => {
  const data = (p.data ?? {}) as Record<string, unknown>;
  const raw = data.scene ?? data;
  return looksLikeScene(raw) ? (raw as Record<string, unknown>) : null;
};

function ProjectThumb({ project }: { project: Project }) {
  if (project.thumbnail && project.thumbnail.startsWith('data:image/')) return <img src={project.thumbnail} alt="" className="h-full w-full object-cover" />;
  return (
    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-500/30 to-accent-500/20 text-brand-300">
      <Box className="h-6 w-6" />
    </div>
  );
}

export function OpenProjectsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { s, lang } = useStrings(S);
  const { t } = useI18n();
  const toast = useToast();
  const list = useAsync(async () => (await api.get<{ projects: Project[] }>('/api/projects?kind=3d')).projects, [open], { enabled: open });
  const current = useStudio((st) => st.project.id);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingNew, setPendingNew] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);

  const pick = async (p: Project) => {
    setBusyId(p.id);
    try {
      await openProject(p);
      writeDraft();
      onClose();
      toast.success(s.projectOpened.replace('{name}', p.name));
    } catch (e) {
      toast.error(s.openFailed, errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (p: Project) => {
    try {
      await api.del(`/api/projects/${p.id}`);
      void list.reload(true);
    } catch (e) {
      toast.error(s.openFailed, errorMessage(e));
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={s.openTitle}
        description={s.openDesc}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button variant="outline" icon={<Box />} onClick={() => setPendingNew(true)}>
              {s.newScene}
            </Button>
          </>
        }
      >
        {list.loading ? (
          <div className="space-y-2" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="shimmer animate-shimmer h-16 rounded-2xl bg-ink-800" />
            ))}
          </div>
        ) : list.error ? (
          <div className="rounded-xl border border-danger-500/20 bg-danger-500/[0.06] p-4 text-xs text-danger-400">
            <p className="break-words">{list.error}</p>
            <Button size="xs" variant="outline" className="mt-2" onClick={() => void list.reload()}>
              {t('retry')}
            </Button>
          </div>
        ) : list.data && list.data.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2">
            {list.data.map((p) => {
              const scene = sceneOf(p);
              const count = Array.isArray(scene?.objects) ? (scene?.objects as unknown[]).length : 0;
              const isCurrent = p.id === current;
              return (
                <li key={p.id} className={`group relative overflow-hidden rounded-2xl border transition ${isCurrent ? 'border-brand-400/60' : 'border-white/[0.07] hover:border-white/20'}`}>
                  <button type="button" disabled={busyId !== null} onClick={() => void pick(p)} className="flex w-full cursor-pointer items-center gap-3 p-2 text-start disabled:cursor-wait">
                    <div className="h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-white/[0.06] bg-ink-900">
                      <ProjectThumb project={p} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-mist-100" title={p.name}>
                        {p.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-mist-500">
                        {objectsCount(s, count)} · {formatDate(p.updatedAt, lang)}
                      </p>
                    </div>
                    {busyId === p.id ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-300" /> : <FolderOpen className="h-4 w-4 shrink-0 text-mist-500 transition group-hover:text-white" />}
                  </button>
                  <button
                    type="button"
                    title={t('delete')}
                    aria-label={t('delete')}
                    onClick={() => setPendingDelete(p)}
                    className="absolute end-2 top-2 cursor-pointer rounded-lg bg-ink-900/80 p-1.5 text-mist-400 opacity-0 backdrop-blur transition hover:bg-danger-500/20 hover:text-danger-400 focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.015] px-6 py-10 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500/20 to-accent-500/10 text-brand-300">
              <FolderOpen className="h-6 w-6" />
            </div>
            <p className="font-display text-sm font-semibold text-mist-100">{s.noProjects}</p>
            <p className="text-xs text-mist-400">{s.noProjectsDesc}</p>
            <Button variant="primary" size="sm" icon={<Save />} onClick={onClose}>
              {t('save')}
            </Button>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={pendingNew} onClose={() => setPendingNew(false)} onConfirm={() => { newScene(); }} title={s.newSceneTitle} message={s.newSceneMsg} confirmLabel={s.newScene} cancelLabel={t('cancel')} />
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (pendingDelete) await remove(pendingDelete);
        }}
        title={t('delete')}
        message={pendingDelete ? `${pendingDelete.name} — ${t('actionCannotBeUndone')}` : ''}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
      />
    </>
  );
}

export function SaveProjectModal({ open, asNew, onClose }: { open: boolean; asNew: boolean; onClose: () => void }) {
  const { s } = useStrings(S);
  const { t } = useI18n();
  const toast = useToast();
  const project = useStudio((st) => st.project);
  const sceneName = useStudio((st) => st.scene.name);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName(project.name || sceneName || '');
      setError(null);
    }
  }, [open, asNew, project.name, sceneName]);

  const save = async () => {
    const n = name.trim();
    if (!n) {
      setError(s.nameRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ref = await saveProject({ id: project.id, name: n, asNew });
      const st = useStudio.getState();
      st.patchScene({ name: n });
      st.setProject({ id: ref.id, name: ref.name, dirty: false });
      writeDraft();
      toast.success(s.saved);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={asNew || !project.id ? s.saveTitle : s.saveAs}
      description={s.saveDesc}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button variant="primary" icon={<Save />} loading={busy} onClick={() => void save()}>
            {asNew ? s.saveAsNew : t('save')}
          </Button>
        </>
      }
    >
      <Input
        label={s.projectName}
        value={name}
        autoFocus
        maxLength={120}
        error={error ?? undefined}
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save();
        }}
      />
    </Modal>
  );
}
