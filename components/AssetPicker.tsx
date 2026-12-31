'use client';

import { useEffect, useState } from 'react';
import { Button, Input, Modal } from './ui';
import { AssetGrid } from './AssetTile';
import { api } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { useI18n } from '@/lib/i18n';
import type { Asset, AssetKind } from '@/lib/types';
import { cn } from '@/lib/cn';

interface PickerProps {
  open: boolean;
  onClose: () => void;
  onPick: (a: Asset) => void | Promise<void>;
  kinds: AssetKind[];
  title?: string;
  selectLabel?: string;
  projectId?: string | null;
}

/** Modal gallery of the user's assets filtered by kind, with search and single select. */
export function AssetPicker({ open, onClose, onPick, kinds, title, selectLabel, projectId }: PickerProps) {
  const { t } = useI18n();
  const [kind, setKind] = useState<AssetKind>(kinds[0]);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<Asset | null>(null);
  const [busy, setBusy] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const debounced = useDebounced(q, 250);
  const key = `${open}|${kind}|${debounced}`;
  const pick = onPick;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true);
    api
      .get<{ assets: Asset[] }>(`/api/assets?kind=${kind}&limit=200&q=${encodeURIComponent(debounced)}${projectId ? `&projectId=${projectId}` : ''}`)
      .then((d) => {
        if (!cancelled) setAssets(d.assets);
      })
      .catch(() => {
        if (!cancelled) setAssets([]);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={!selected}
            onClick={async () => {
              if (selected) await onPick(selected);
              onClose();
            }}
          >
            {selectLabel}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1 rounded-xl border border-white/[0.07] bg-ink-900/70 p-1">
          {kinds.map((k) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={cn('cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition', kind === k ? 'bg-white/10 text-white' : 'text-mist-400 hover:text-white')}>
              {k === '3d' ? '3D' : k}
            </button>
          ))}
        </div>
        <Input placeholder={t('searchPlaceholder')} value={q} onChange={(e) => setQ(e.target.value)} wrapperClass="sm:ms-auto sm:w-72" />
      </div>
      {busy ? (
        <div className="py-10 text-center text-xs text-mist-500">{t('loadingDots')}</div>
      ) : assets.length ? (
        <AssetGrid assets={assets} onSelect={(a) => setSelected(a)} selectedId={selected?.id} compact cols={5} />
      ) : (
        <div className="py-10 text-center text-xs text-mist-500">{t('noAssetsOfType')}</div>
      )}
      {selected && (
        <p className="mt-3 text-xs text-mist-400">
          {t('selected')}: <span className="text-mist-100">{selected.name}</span>
        </p>
      )}
    </Modal>
  );
}
