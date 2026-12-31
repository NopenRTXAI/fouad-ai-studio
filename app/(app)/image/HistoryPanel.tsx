'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Image as ImageIcon, RefreshCw } from 'lucide-react';
import { AssetGrid } from '@/components/AssetTile';
import { Button, Card, EmptyState, Skeleton } from '@/components/ui';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import { useI18n, useStrings } from '@/lib/i18n';
import type { Asset } from '@/lib/types';
import { S } from './strings';

interface Props {
  /** Incremented by the page to request a silent refresh (e.g. when a job finishes). */
  signal: number;
  /** Asset ids deleted during the session — filtered out until the next reload. */
  deleted: Set<string>;
  onOpen: (a: Asset, list: Asset[]) => void;
}

/** Latest generated images (GET /api/assets?kind=image&source=generated). */
export function HistoryPanel({ signal, deleted, onOpen }: Props) {
  const { s } = useStrings(S);
  const { t } = useI18n();
  const { data, error, loading, reload } = useAsync(() => api.get<{ assets: Asset[] }>('/api/assets?kind=image&source=generated&limit=60'), []);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void reload(true);
  }, [signal, reload]);

  const list = useMemo(() => (data?.assets ?? []).filter((a) => !deleted.has(a.id)), [data, deleted]);

  return (
    <Card
      title={t('history')}
      description={s.historyDesc}
      actions={
        <Button size="xs" variant="ghost" icon={<RefreshCw />} onClick={() => void reload()} disabled={loading}>
          {t('refresh')}
        </Button>
      }
    >
      {loading ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="aspect-[4/3]" />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <p className="text-xs text-danger-400">
            {s.historyError}: {error}
          </p>
          <Button size="sm" variant="outline" onClick={() => void reload()}>
            {t('retry')}
          </Button>
        </div>
      ) : list.length ? (
        <AssetGrid assets={list} onSelect={(a) => onOpen(a, list)} cols={3} compact />
      ) : (
        <EmptyState compact icon={<ImageIcon />} title={s.historyEmpty} description={s.historyEmptyDesc} />
      )}
    </Card>
  );
}
