/**
 * Left panel: scene hierarchy (select / rename / visibility / duplicate / delete),
 * the Add menu of primitives, model import (GLB/GLTF/OBJ), library models and image planes.
 */
'use client';

import { useRef, useState, type ReactNode } from 'react';
import { Box, Boxes, ChevronDown, Circle, Cone, Copy, Cylinder, Eye, EyeOff, Image as ImageIcon, Infinity as InfinityIcon, Library, Loader2, Orbit, Pencil, Pill, Plus, Shapes, Square, Torus, Trash2, TriangleAlert, Upload } from 'lucide-react';
import { AssetPicker } from '@/components/AssetPicker';
import { UploadButton } from '@/components/ui/Upload';
import { Badge, Button, ConfirmDialog, EmptyState } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { useStudio } from './store';
import { addImageFromAsset, addModelFromAsset, addPrimitive, duplicateObject, hydrateObject, importModelFiles } from './actions';
import { S, objectsCount, type StringKey } from './strings';
import { Dropdown, MenuList, ToolButton, type MenuItem } from './ui';
import { PRIMITIVES, type PrimitiveKind, type SceneObject } from './types';

const PRIMITIVE_ICON: Record<PrimitiveKind, ReactNode> = {
  box: <Box />,
  sphere: <Circle />,
  cylinder: <Cylinder />,
  torusKnot: <InfinityIcon />,
  cone: <Cone />,
  plane: <Square />,
  torus: <Torus />,
  capsule: <Pill />,
};

const KIND_ICON = { primitive: <Shapes />, model: <Boxes />, image: <ImageIcon /> } as const;

function RenameInput({ initial, label, onCommit, onCancel }: { initial: string; label: string; onCommit: (v: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      autoFocus
      value={value}
      aria-label={label}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onBlur={() => (value.trim() ? onCommit(value) : onCancel())}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && value.trim()) onCommit(value);
        if (e.key === 'Escape') onCancel();
      }}
      className="field h-7 min-w-0 flex-1 rounded-lg px-2.5 py-0 text-xs"
    />
  );
}

export function Hierarchy() {
  const { s } = useStrings(S);
  const { t } = useI18n();
  const objects = useStudio((st) => st.scene.objects);
  const selectedId = useStudio((st) => st.scene.selectedId);
  const runtime = useStudio((st) => st.runtime);
  const sceneName = useStudio((st) => st.scene.name);
  const projectId = useStudio((st) => st.project.id);
  const dirty = useStudio((st) => st.project.dirty);
  const select = useStudio((st) => st.select);
  const renameObject = useStudio((st) => st.renameObject);
  const toggleVisibility = useStudio((st) => st.toggleVisibility);
  const removeObject = useStudio((st) => st.removeObject);

  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SceneObject | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const onImport = async (files: FileList | null) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    setImporting(true);
    try {
      await importModelFiles(list, { projectId });
    } finally {
      setImporting(false);
    }
  };

  const addItems: MenuItem[] = PRIMITIVES.map((k) => ({
    icon: PRIMITIVE_ICON[k],
    label: s[k as StringKey],
    onClick: () => addPrimitive(k),
  }));

  const imageItems: MenuItem[] = [
    {
      node: (
        <UploadButton accept="image/*" kind="image" projectId={projectId} label={t('uploadFile')} variant="ghost" size="xs" icon={<Upload />} className="block w-full [&>button]:w-full [&>button]:justify-start [&>button]:px-2.5" onUploaded={(a) => void addImageFromAsset(a)} />
      ),
    },
    { icon: <Library />, label: s.fromLibrary, onClick: () => setImagePickerOpen(true) },
  ];

  const onDuplicate = async (o: SceneObject) => {
    setBusyId(o.id);
    try {
      await duplicateObject(o.id);
    } catch (e) {
      console.warn('[studio3d] duplicate failed', e instanceof Error ? e.message : e);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="glass flex flex-col rounded-2xl">
      <header className="flex items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-display text-sm font-semibold text-white">{s.hierarchyTitle}</h2>
          <p className="truncate text-[11px] text-mist-500">
            {sceneName || s.untitled}
            {dirty && <span className="ms-1.5 text-warning-400">· {s.unsaved}</span>}
          </p>
        </div>
        <Badge tone="neutral" className="tabular-nums">
          {objectsCount(s, objects.length)}
        </Badge>
      </header>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] px-3 py-2.5">
        <Dropdown
          trigger={
            <Button size="sm" variant="primary" icon={<Plus />} className="pe-2">
              {s.add}
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </Button>
          }
        >
          <MenuList items={addItems} />
        </Dropdown>
        <ToolButton icon={importing ? <Loader2 className="animate-spin" /> : <Upload />} label={s.importModel} onClick={() => fileRef.current?.click()} disabled={importing} />
        <ToolButton icon={<Library />} label={s.fromLibrary} onClick={() => setLibraryOpen(true)} />
        <Dropdown trigger={<ToolButton icon={<ImageIcon />} label={s.imagePlane} />}>
          <MenuList items={imageItems} />
        </Dropdown>
        <input
          ref={fileRef}
          type="file"
          accept=".glb,.gltf,.obj,model/gltf-binary,model/gltf+json,text/x-obj"
          multiple
          className="sr-only"
          onChange={(e) => {
            void onImport(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {objects.length === 0 ? (
        <div className="p-3">
          <EmptyState compact icon={<Shapes />} title={s.emptyScene} description={s.emptySceneDesc} action={<Button size="sm" variant="primary" icon={<Plus />} onClick={() => addPrimitive('box')}>{s.add}</Button>} className="bg-transparent" />
        </div>
      ) : (
        <ul className="max-h-[36vh] space-y-0.5 overflow-y-auto p-2 lg:max-h-[34vh]">
          {objects.map((o) => {
            const rt = runtime[o.id];
            const selected = o.id === selectedId;
            return (
              <li
                key={o.id}
                onClick={() => select(o.id)}
                onDoubleClick={() => setRenaming(o.id)}
                className={cn(
                  'group flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 transition-colors',
                  selected ? 'bg-brand-500/15 ring-1 ring-brand-400/40' : 'hover:bg-white/[0.04]',
                  !o.visible && 'opacity-50',
                )}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-white/[0.04] text-mist-300 [&>svg]:h-3.5 [&>svg]:w-3.5">
                  {o.type === 'primitive' && o.primitive ? PRIMITIVE_ICON[o.primitive] : KIND_ICON[o.type]}
                </span>
                {renaming === o.id ? (
                  <RenameInput
                    label={t('rename')}
                    initial={o.name}
                    onCancel={() => setRenaming(null)}
                    onCommit={(v) => {
                      renameObject(o.id, v);
                      setRenaming(null);
                    }}
                  />
                ) : (
                  <span className="min-w-0 flex-1 truncate text-xs text-mist-100" title={o.name}>
                    {o.name}
                  </span>
                )}
                {rt?.loading && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-brand-300" />}
                {rt?.error && !rt.loading && (
                  <button type="button" title={s.missingAsset} aria-label={s.missingAsset} onClick={(e) => { e.stopPropagation(); void hydrateObject(o.id); }} className="cursor-pointer text-danger-400 transition hover:text-danger-500">
                    <TriangleAlert className="h-3.5 w-3.5" />
                  </button>
                )}
                {o.animation.type !== 'none' && <Orbit className="h-3 w-3 shrink-0 text-accent-300" />}
                <span className={cn('flex items-center gap-0.5 transition-opacity', selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100')}>
                  <ToolButton size="sm" icon={o.visible ? <Eye /> : <EyeOff />} label={o.visible ? s.hideObject : s.showObject} onClick={(e) => { e.stopPropagation(); toggleVisibility(o.id); }} />
                  <ToolButton size="sm" icon={busyId === o.id ? <Loader2 className="animate-spin" /> : <Copy />} label={t('duplicate')} disabled={busyId !== null} onClick={(e) => { e.stopPropagation(); void onDuplicate(o); }} />
                  <ToolButton size="sm" icon={<Pencil />} label={t('rename')} onClick={(e) => { e.stopPropagation(); setRenaming(o.id); }} />
                  <ToolButton size="sm" danger icon={<Trash2 />} label={t('delete')} onClick={(e) => { e.stopPropagation(); setPendingDelete(o); }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <AssetPicker
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        onPick={async (a) => {
          try {
            await addModelFromAsset(a);
          } catch {
            /* reported through toasts */
          }
        }}
        kinds={['3d']}
        title={s.libraryTitle}
        selectLabel={s.librarySelect}
      />
      <AssetPicker
        open={imagePickerOpen}
        onClose={() => setImagePickerOpen(false)}
        onPick={async (a) => {
          await addImageFromAsset(a);
        }}
        kinds={['image']}
        title={s.imageTitle}
        selectLabel={s.imageSelect}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) removeObject(pendingDelete.id);
        }}
        title={s.deleteObjectTitle}
        message={pendingDelete ? s.deleteObjectMsg.replace('{name}', pendingDelete.name) : ''}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
      />
    </section>
  );
}
