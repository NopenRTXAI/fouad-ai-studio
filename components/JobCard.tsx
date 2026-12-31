'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Ban, CheckCircle2, Download, ExternalLink, RefreshCw, XCircle, Clock, Loader2, Sparkles, Zap } from 'lucide-react';
import { Badge, type BadgeTone, Button, ProgressRing, ProgressBar } from './ui';
import { assetUrl, timeAgo } from '@/lib/api';
import { api } from '@/lib/api';
import type { Asset, Job, JobStatus } from '@/lib/types';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';

export const JOB_STRINGS = {
  en: { queued: 'Queued', running: 'Rendering', succeeded: 'Completed', failed: 'Failed', cancelled: 'Cancelled', retry: 'Retry', cancel: 'Cancel', download: 'Download', open: 'Open', stage: 'Stage', elapsed: 'Elapsed', model: 'Model', errorDetails: 'Error details' },
  ar: { queued: 'في قائمة الانتظار', running: 'جارٍ التوليد', succeeded: 'مكتمل', failed: 'فشل', cancelled: 'ملغى', retry: 'إعادة المحاولة', cancel: 'إلغاء', download: 'تنزيل', open: 'فتح', stage: 'المرحلة', elapsed: 'الوقت المنقضي', model: 'النموذج', errorDetails: 'تفاصيل الخطأ' },
};

const TONE: Record<JobStatus, BadgeTone> = { queued: 'neutral', running: 'brand', succeeded: 'success', failed: 'danger', cancelled: 'warning' };

export function JobStatusBadge({ job }: { job: Job }) {
  const { lang } = useI18n();
  const s = JOB_STRINGS[lang];
  return (
    <Badge tone={TONE[job.status]} dot icon={job.status === 'running' || job.status === 'queued' ? <Loader2 className="animate-spin" /> : job.status === 'succeeded' ? <CheckCircle2 /> : job.status === 'failed' ? <XCircle /> : job.status === 'cancelled' ? <Ban /> : <Clock />}>
      {s[job.status]}
    </Badge>
  );
}

interface Props {
  job: Job;
  assets?: Asset[];
  onCancel?: (job: Job) => void;
  onRetry?: (job: Job) => void;
  compact?: boolean;
}

/** Live progress + result card for a generation job. */
export function JobCard({ job, assets = [], onCancel, onRetry, compact }: Props) {
  const { lang, t } = useI18n();
  const s = JOB_STRINGS[lang];
  const [cancelling, setCancelling] = useState(false);
  const active = job.status === 'running' || job.status === 'queued';
  const params = job.params as { duration?: number; aspect?: string; resolution?: string; user_prompt?: string; prompt?: string };
  const outputs = assets.filter((a) => a.id === job.assetId || (Array.isArray(job.params.output_asset_ids) && (job.params.output_asset_ids as string[]).includes(a.id)));

  return (
    <div className={cn('glass rounded-2xl p-4', compact ? '' : 'p-5')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">{job.kind === '3d' ? '3D' : job.kind.toUpperCase()}</Badge>
            <JobStatusBadge job={job} />
            {typeof params.user_prompt === 'string' && params.user_prompt && <span className="text-[10px] text-mist-500">{timeAgo(job.createdAt, lang)}</span>}
          </div>
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-mist-200" title={String(params.user_prompt ?? params.prompt ?? '')}>
            {String(params.user_prompt ?? params.prompt ?? '')}
          </p>
        </div>
        {active && onCancel && (
          <Button
            size="xs"
            variant="ghost"
            loading={cancelling}
            onClick={async () => {
              setCancelling(true);
              try {
                await api.del(`/api/jobs/${job.id}`);
              } finally {
                setCancelling(false);
                onCancel(job);
              }
            }}
          >
            {s.cancel}
          </Button>
        )}
      </div>

      {active && (
        <div className="mt-4 flex items-center gap-4">
          <ProgressRing value={job.progress} size={56} stroke={5}>
            <span className="text-xs font-semibold tabular-nums text-white">{Math.round(job.progress)}%</span>
          </ProgressRing>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-mist-100">{job.stage || s[job.status]}</p>
            <ProgressBar value={job.progress} className="mt-2" />
            <p className="mt-1 text-[10px] text-mist-500">{s.elapsed}: {Math.round(((job.finishedAt ?? Date.now()) - (job.startedAt ?? job.createdAt)) / 1000)}s</p>
          </div>
        </div>
      )}

      {job.status === 'failed' && (
        <div className="mt-4 rounded-xl border border-danger-500/20 bg-danger-500/[0.06] p-3">
          <p className="text-xs font-medium text-danger-400">{s.errorDetails}</p>
          <p className="mt-1 break-words text-xs leading-relaxed text-mist-200">{job.error}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {onRetry && <Button size="xs" variant="outline" icon={<RefreshCw />} onClick={() => onRetry(job)}>{s.retry}</Button>}
            <Link href="/models" className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-ink-700 px-2.5 text-[11px] text-mist-100 hover:bg-ink-600"><Zap className="h-3 w-3" /> {t('connectProvider')}</Link>
          </div>
        </div>
      )}

      {job.status === 'succeeded' && outputs.length > 0 && (
        <div className="mt-4 grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(outputs.length, 4)}, minmax(0,1fr))` }}>
          {outputs.map((a) => (
            <div key={a.id} className="group relative overflow-hidden rounded-xl border border-white/[0.06] bg-black">
              {a.kind === 'image' && <img src={a.url} alt={a.name} className="aspect-video w-full object-cover" />}
              {a.kind === 'video' && <video src={a.url} muted loop playsInline autoPlay className="aspect-video w-full object-cover" />}
              {a.kind === 'audio' && (
                <div className="flex aspect-video w-full items-center justify-center p-3">
                  <audio src={a.url} controls className="w-full" />
                </div>
              )}
              {a.kind === '3d' && <div className="flex aspect-video w-full flex-col items-center justify-center gap-1 text-brand-300"><Sparkles className="h-6 w-6" /><span className="text-[10px]">{a.name}</span></div>}
              <div className="absolute inset-x-0 bottom-0 flex justify-end gap-1 bg-gradient-to-t from-black/80 to-transparent p-1.5 opacity-0 transition group-hover:opacity-100">
                <a href={assetUrl(a.id, true)} download={a.name} className="rounded-md bg-white/15 p-1 text-white backdrop-blur hover:bg-white/25" aria-label="Download"><Download className="h-3.5 w-3.5" /></a>
                <Link href={a.url} target="_blank" className="rounded-md bg-white/15 p-1 text-white backdrop-blur hover:bg-white/25" aria-label="Open"><ExternalLink className="h-3.5 w-3.5" /></Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {!compact && job.status === 'succeeded' && (
        <p className="mt-3 text-[10px] text-mist-500">
          {s.model}: {String(job.params.model ?? '—')} · {params.resolution ?? ''} {params.aspect ?? ''} {params.duration ? `· ${params.duration}s` : ''}
        </p>
      )}
    </div>
  );
}

