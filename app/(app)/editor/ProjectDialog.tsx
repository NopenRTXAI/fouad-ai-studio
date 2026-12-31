'use client';
/** Projects: Save (POST) / Update (PATCH), Open, Rename, New, Delete — editor-kind projects from /api/projects. */
import { useEffect, useState } from 'react';
import { Check, FolderOpen, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { Badge, Button, ConfirmDialog, EmptyState, Input, Modal, Skeleton, useToast } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import { api, errorMessage, timeAgo } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import type { Project } from '@/lib/types';
import { cn } from '@/lib/cn';
import { S } from './strings';
import type { TimelineProject } from './types';

interface Props {
  open: boolean;
  onClose: () => void;
  projectId: string | null;
  project: TimelineProject;
  onLoad: (id: string, data: unknown, name: string) => void;
  onNew: () => void;
  /** Receives the saved project id (null when detached) so the autosave draft stays linked. */
  onSaved: (id: string | null, name?: string) => void;
}

export function ProjectDialog({ open, onClose, projectId, project, onLoad, onNew, onSaved }: Props) {
  const { s } = useStrings(S);
  const { t, lang } = useI18n();
  const toast = useToast();
  const list = useAsync(() => api.get<{ projects: Project[] }>('/api/projects?kind=editor'), [], { enabled: open });
  const [name, setName] = useState(project.name);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [confirmNew, setConfirmNew] = useState(false);

  useEffect(() => {
    if (open) {
      setName(project.name);
      setRenaming(null);
      setDeleting(null);
    }
  }, [open, project.name]);

  const save = async (asNew: boolean) => {
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error(t('required'));
      return;
    }
    setSaving(true);
    try {
      const editing = !!projectId && !asNew;
      const res = editing ? await api.patch<{ project: Project }>(`/api/projects/${projectId}`, { name: trimmed, data: project }) : await api.post<{ project: Project }>('/api/projects', { name: trimmed, kind: 'editor', data: project });
      toast.success(s.projectSaved, res.project.name);
      onSaved(res.project.id, res.project.name);
      await list.reload(true);
    } catch (e) {
      toast.error(s.projectSaveFailed, e instanceof Error ? e : errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const openProject = (p: Project) => {
    onLoad(p.id, p.data, p.name);
    toast.success(s.projectOpened, p.name);
    onClose();
  };

  const commitRename = async () => {
    if (!renaming || !renameValue.trim()) {
      setRenaming(null);
      return;
    }
    try {
      const res = await api.patch<{ project: Project }>(`/api/projects/${renaming.id}`, { name: renameValue.trim() });
      toast.success(t('rename'), res.project.name);
      if (renaming.id === projectId) onSaved(renaming.id, res.project.name);
      await list.reload(true);
    } catch (e) {
      toast.error(s.projectSaveFailed, e instanceof Error ? e : errorMessage(e));
    }
    setRenaming(null);
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await api.del(`/api/projects/${deleting.id}`);
      if (deleting.id === projectId) onSaved(null);
      await list.reload(true);
    } catch (e) {
      toast.error(s.projectDeleteFailed, e instanceof Error ? e : errorMessage(e));
    }
  };

  const startNew = () => {
    onNew();
    setConfirmNew(false);
    onClose();
  };

  const projects = list.data?.projects ?? [];

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={s.projectsTitle}
        description={s.projectsDesc}
        size="lg"
        footer={
          <>
            <Button variant="ghost" icon={<Plus />} onClick={() => setConfirmNew(true)}>
              {s.newTimeline}
            </Button>
            <div className="ms-auto flex gap-2">
              {projectId && (
                <Button loading={saving} icon={<Save />} onClick={() => void save(true)}>
                  {s.saveAsNew}
                </Button>
              )}
              <Button variant="primary" loading={saving} icon={<Save />} onClick={() => void save(false)}>
                {projectId ? s.saveProject : s.saveAsNew}
              </Button>
            </div>
          </>
        }
      >
        <div className="space-y-5">
          <Input label={s.projectName} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void save(false)} />
          <div>
            <p className="mb-2 font-display text-[11px] font-semibold tracking-[0.14em] text-mist-300 uppercase">{s.savedProjects}</p>
            {list.error ? (
              <p className="rounded-xl border border-danger-500/30 bg-danger-500/10 p-3 text-xs text-danger-300">
                {s.loadProjectsFailed}: {list.error}
              </p>
            ) : list.loading && !projects.length ? (
              <div className="space-y-2">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 rounded-xl" />
                ))}
              </div>
            ) : !projects.length ? (
              <EmptyState compact icon={<FolderOpen />} title={s.noProjects} />
            ) : (
              <ul className="space-y-2">
                {projects.map((p) => {
                  const current = p.id === projectId;
                  const isRenaming = renaming?.id === p.id;
                  return (
                    <li key={p.id} className={cn('flex flex-wrap items-center gap-3 rounded-xl border p-3 transition', current ? 'border-brand-400/60 bg-brand-500/10' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/15')}>
                      <div className="min-w-0 flex-1">
                        {isRenaming ? (
                          <Input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} autoFocus maxLength={120} className="h-9" onKeyDown={(e) => e.key === 'Enter' && void commitRename()} wrapperClass="max-w-xs" />
                        ) : (
                          <>
                            <p className="truncate text-sm font-medium text-mist-100">{p.name}</p>
                            <p className="mt-0.5 flex items-center gap-2 text-[11px] text-mist-500">
                              <span dir="auto">
                                {s.updated} {timeAgo(p.updatedAt, lang)}
                              </span>
                              {current && <Badge tone="brand">{t('project')}</Badge>}
                            </p>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        {isRenaming ? (
                          <>
                            <Button size="iconSm" variant="success" icon={<Check />} onClick={() => void commitRename()} aria-label={t('confirm')} />
                            <Button size="iconSm" variant="ghost" onClick={() => setRenaming(null)} aria-label={t('cancel')}>
                              ×
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button size="xs" variant={current ? 'ghost' : 'primary'} icon={<FolderOpen />} disabled={current} onClick={() => openProject(p)}>
                              {current ? t('project') : t('open')}
                            </Button>
                            <Button
                              size="iconSm"
                              variant="ghost"
                              icon={<Pencil />}
                              title={t('rename')}
                              aria-label={t('rename')}
                              onClick={() => {
                                setRenaming(p);
                                setRenameValue(p.name);
                              }}
                            />
                            <Button size="iconSm" variant="ghost" className="hover:text-danger-400" icon={<Trash2 />} title={s.deleteProject} aria-label={s.deleteProject} onClick={() => setDeleting(p)} />
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </Modal>
      <ConfirmDialog open={!!deleting} onClose={() => setDeleting(null)} onConfirm={confirmDelete} title={s.deleteProjectTitle} message={s.deleteProjectMsg} confirmLabel={t('delete')} cancelLabel={t('cancel')} />
      <ConfirmDialog open={confirmNew} onClose={() => setConfirmNew(false)} onConfirm={startNew} title={s.newTimelineTitle} message={s.newTimelineMsg} confirmLabel={s.startNew} cancelLabel={t('cancel')} />
    </>
  );
}
