'use client';

import { Library, X } from 'lucide-react';
import { AssetPicker } from '@/components/AssetPicker';
import { Badge, Button } from '@/components/ui';
import { UploadDropzone } from '@/components/ui/Upload';
import { formatBytes } from '@/lib/api';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset } from '@/lib/types';
import { S } from './strings';

interface Props {
  asset: Asset | null;
  onPick: (a: Asset) => void;
  onClear: () => void;
  projectId: string | null;
  pickerOpen: boolean;
  setPickerOpen: (v: boolean) => void;
}

/** Source image for input modes: dropzone + library picker + thumbnail of the current choice. */
export function InputImage({ asset, onPick, onClear, projectId, pickerOpen, setPickerOpen }: Props) {
  const { s } = useStrings(S);
  const { t } = useI18n();
  const dims = asset?.width && asset.height ? `${asset.width} × ${asset.height}` : null;
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium tracking-wide text-mist-300">{s.inputLabel}</span>
        <Badge tone="accent">{s.inputRequired}</Badge>
      </div>

      {asset && (
        <div className="flex items-center gap-3 rounded-2xl border border-brand-500/25 bg-brand-500/[0.06] p-2.5 animate-fade-in">
          <img src={asset.url} alt={asset.name} className="h-16 w-16 shrink-0 rounded-xl object-cover no-drag" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-mist-100" title={asset.name}>
              {asset.name}
            </p>
            <p className="truncate text-[11px] text-mist-500">
              {dims ? `${dims} · ` : ''}
              {formatBytes(asset.size)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button size="icon" variant="ghost" title={s.replaceFromLibrary} aria-label={s.replaceFromLibrary} onClick={() => setPickerOpen(true)} icon={<Library />} />
            <Button size="icon" variant="ghost" title={s.removeInput} aria-label={s.removeInput} onClick={onClear} icon={<X />} className="text-danger-400" />
          </div>
        </div>
      )}

      <UploadDropzone accept="image/*" kind="image" projectId={projectId} onUploaded={onPick} compact={Boolean(asset)} title={asset ? s.replaceTitle : s.uploadTitle} hint={asset ? undefined : s.uploadHint} />
      <Button variant="outline" block icon={<Library />} onClick={() => setPickerOpen(true)}>
        {s.chooseLibrary}
      </Button>

      <AssetPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={onPick} kinds={['image']} title={s.pickerTitle} selectLabel={s.pickerSelect} />
    </div>
  );
}
