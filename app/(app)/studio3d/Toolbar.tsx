/**
 * Toolbar above the viewport: add / import, transform mode, camera, animation,
 * snapshot, export (GLB / GLTF / OBJ) and project open / save.
 */
'use client';

import { useRef, useState } from 'react';
import { Box, Camera, ChevronDown, Download, FilePlus2, FolderOpen, Loader2, Move, Pause, Play, Plus, RotateCcw, RotateCw, Save, Scaling, Target, Upload } from 'lucide-react';
import { Button } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import { errorMessage } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useStudio } from './store';
import { addPrimitive, downloadBlob, exportSceneFile, importModelFiles, resetCamera, frameSelected, type ExportFormat } from './actions';
import { notify } from './notify';
import { PRIMITIVES, type PrimitiveKind } from './types';
import { S, type StringKey } from './strings';
import { Dropdown, MenuList, ToolButton, type MenuItem } from './ui';

interface ToolbarProps {
  onSnapshot: () => void | Promise<void>;
  onOpenProject: () => void;
  onSave: () => void;
  onSaveAs: () => void;
}

const Divider = () => <span className="mx-0.5 h-6 w-px shrink-0 bg-white/10" aria-hidden />;

export function Toolbar({ onSnapshot, onOpenProject, onSave, onSaveAs }: ToolbarProps) {
  const { s } = useStrings(S);
  const { t } = useI18n();
  const mode = useStudio((st) => st.mode);
  const setMode = useStudio((st) => st.setMode);
  const playing = useStudio((st) => st.scene.playing);
  const patchScene = useStudio((st) => st.patchScene);
  const dirty = useStudio((st) => st.project.dirty);
  const projectId = useStudio((st) => st.project.id);
  const importing = useStudio((st) => Object.values(st.runtime).some((r) => r.loading));
  const fileRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);

  const addItems: MenuItem[] = PRIMITIVES.map((k) => ({
    icon: <Box />,
    label: s[k as StringKey],
    onClick: () => addPrimitive(k as PrimitiveKind),
  }));

  const doExport = async (format: ExportFormat) => {
    setExporting(true);
    try {
      const { blob, fileName } = await exportSceneFile(format);
      downloadBlob(blob, fileName);
      notify.success('exported', { name: fileName });
    } catch (e) {
      notify.error('exportFailed', undefined, errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="glass flex flex-wrap items-center gap-1 rounded-2xl px-2 py-1.5" role="toolbar" aria-label={s.sceneTitle}>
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
      <ToolButton icon={<Upload />} label={`${s.import} (${s.importHint})`} onClick={() => fileRef.current?.click()} disabled={importing} />
      <input
        ref={fileRef}
        type="file"
        accept=".glb,.gltf,.obj,model/gltf-binary,model/gltf+json,text/x-obj"
        multiple
        className="sr-only"
        onChange={(e) => {
          void importModelFiles(Array.from(e.target.files ?? []), { projectId });
          e.target.value = '';
        }}
      />

      <Divider />

      <ToolButton icon={<Move />} label={s.move} kbd="W" active={mode === 'translate'} onClick={() => setMode('translate')} />
      <ToolButton icon={<RotateCw />} label={s.rotate} kbd="E" active={mode === 'rotate'} onClick={() => setMode('rotate')} />
      <ToolButton icon={<Scaling />} label={s.scale} kbd="R" active={mode === 'scale'} onClick={() => setMode('scale')} />

      <Divider />

      <ToolButton icon={playing ? <Pause /> : <Play />} label={playing ? s.pause : s.play} kbd="Space" active={playing} onClick={() => patchScene({ playing: !playing })} />
      <ToolButton icon={<Target />} label={s.frameSelection} kbd="F" onClick={() => void frameSelected()} />
      <ToolButton icon={<RotateCcw />} label={s.resetCamera} onClick={() => resetCamera()} />

      <Divider />

      <ToolButton icon={<Camera />} label={s.snapshot} onClick={() => void onSnapshot()} />
      <Dropdown
        trigger={
          <ToolButton icon={exporting ? <Loader2 className="animate-spin" /> : <Download />} label={s.export} disabled={exporting}>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </ToolButton>
        }
      >
        <MenuList
          items={[
            { icon: <Download />, label: s.exportGlb, onClick: () => void doExport('glb') },
            { icon: <Download />, label: s.exportGltf, onClick: () => void doExport('gltf') },
            { icon: <Download />, label: s.exportObj, onClick: () => void doExport('obj') },
          ]}
        />
      </Dropdown>

      <Divider />

      <ToolButton icon={<FolderOpen />} label={s.openProject} onClick={onOpenProject} />
      <ToolButton icon={<Save />} label={s.saveProject} kbd="Ctrl+S" onClick={onSave}>
        {dirty && <span className="absolute end-1 top-1 h-1.5 w-1.5 rounded-full bg-warning-400" aria-hidden />}
      </ToolButton>
      <ToolButton icon={<FilePlus2 />} label={s.saveAs} kbd="Ctrl+Shift+S" onClick={onSaveAs} className={cn(dirty && 'text-warning-400')} />
    </div>
  );
}
