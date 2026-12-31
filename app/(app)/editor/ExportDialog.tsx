'use client';
/** Export dialog: ffmpeg status, format choice (MP4 native / MP4 via server FFmpeg / WebM), real-time recording, upload, result. */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Badge, Button, Input, Modal, ProgressRing, Select, useToast } from '@/components/ui';
import { useI18n, useStrings } from '@/lib/i18n';
import { api, assetUrl, errorMessage, formatBytes } from '@/lib/api';
import { useAsync } from '@/lib/hooks';
import type { Asset, SystemStatus } from '@/lib/types';
import { cn } from '@/lib/cn';
import { detectRecorder, ExportCancelled, recordTimeline, uploadExport, type ExportFormat, type ExportResponse, type Quality } from './exporter';
import { ASPECT_SIZE, formatTime } from './model';
import { S } from './strings';
import { useEditor } from './store';
import type { TimelineProject } from './types';

type Phase = 'setup' | 'recording' | 'uploading' | 'done' | 'error';

interface Props {
  open: boolean;
  onClose: () => void;
  projectId: string | null;
  project: TimelineProject;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  clipCount: number;
  onExported: (asset: Asset) => void;
}

function FormatCard({ title, hint, active, disabled, onClick }: { title: string; hint: string; active: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn('flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-start transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40', active ? 'border-brand-400/70 bg-brand-500/15 text-white shadow-[0_0_0_1px_rgba(139,92,246,0.25)]' : 'border-white/[0.07] bg-white/[0.02] text-mist-200 hover:border-white/20 hover:bg-white/[0.04]')}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        <span className={cn('flex h-4 w-4 items-center justify-center rounded-full border', active ? 'border-brand-400 bg-brand-500' : 'border-white/20')}>
          {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
        </span>
        {title}
      </span>
      <span className="text-xs leading-relaxed text-mist-400">{hint}</span>
    </button>
  );
}

export function ExportDialog({ open, onClose, projectId, project, canvasRef, clipCount, onExported }: Props) {
  const { s, f } = useStrings(S);
  const { t } = useI18n();
  const toast = useToast();
  const status = useAsync(() => api.get<SystemStatus>('/api/system/status'), [], { enabled: open });
  const [support, setSupport] = useState(() => detectRecorder());
  const [format, setFormat] = useState<ExportFormat>('mp4');
  const [quality, setQuality] = useState<Quality>('standard');
  const [name, setName] = useState(project.name);
  const [phase, setPhase] = useState<Phase>('setup');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ExportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const choseRef = useRef(false);

  const fps = useEditor((st) => st.doc.fps);
  const aspect = useEditor((st) => st.doc.aspect);
  const { width, height } = ASPECT_SIZE[aspect];

  useEffect(() => {
    if (open) setSupport(detectRecorder());
  }, [open]);
  useEffect(() => {
    if (open) {
      setName(project.name);
      choseRef.current = false;
      setPhase('setup');
      setError(null);
      setResult(null);
      setProgress(0);
    }
  }, [open, project.name]);

  const serverMp4 = !!status.data?.ffmpeg;
  const mp4Possible = support.mp4Native || serverMp4;
  const choose = (fmt: ExportFormat) => {
    choseRef.current = true;
    setFormat(fmt);
  };
  // Default to MP4 whenever it is possible (native or via server FFmpeg) until the user picks a format
  useEffect(() => {
    if (choseRef.current) {
      if (!mp4Possible && format === 'mp4') setFormat('webm');
      return;
    }
    setFormat(mp4Possible ? 'mp4' : 'webm');
  }, [mp4Possible, format]);

  // Content length = latest clip end (the project keeps at least 10 s of ruler space)
  const contentEnd = useMemo(() => project.tracks.reduce((m, tr) => tr.clips.reduce((n, c) => Math.max(n, c.start + c.duration), m), 0), [project.tracks]);
  const running = phase === 'recording' || phase === 'uploading';

  const close = () => {
    if (running) return;
    onClose();
  };

  const start = async () => {
    const canvas = canvasRef.current;
    if (!canvas || clipCount === 0 || running) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setPhase('recording');
    setProgress(0);
    setError(null);
    setResult(null);
    try {
      // Called synchronously from the click so the AudioContext is created inside the gesture
      const { blob, recordedFormat } = await recordTimeline({ canvas, fps, duration: contentEnd, quality, format, onProgress: setProgress, signal: controller.signal });
      if (controller.signal.aborted) throw new ExportCancelled();
      setPhase('uploading');
      const res = await uploadExport(blob, { name, format, recordedFormat, projectId });
      setResult(res);
      setPhase('done');
      onExported(res.asset);
      toast.success(s.exportDone, res.asset.name);
    } catch (e) {
      if (e instanceof ExportCancelled) {
        setPhase('setup');
        toast.info(s.exportCancelled);
        return;
      }
      const msg = e instanceof Error && e.message === 'UNSUPPORTED' ? s.unsupported : errorMessage(e);
      setError(msg);
      setPhase('error');
      toast.error(s.exportFailed, msg);
    } finally {
      controllerRef.current = null;
    }
  };

  const cancel = () => controllerRef.current?.abort();

  const recordedAs = format === 'mp4' && !support.mp4Native ? s.mp4Server : format === 'mp4' ? s.mp4Native : s.webmHint;

  return (
    <Modal open={open} onClose={close} title={s.exportTitle} description={s.exportDesc} size="md" hideClose={running} footer={phase === 'setup' || phase === 'error' ? (
      <>
        <Button variant="ghost" onClick={close}>
          {t('cancel')}
        </Button>
        <Button variant="primary" disabled={clipCount === 0 || !support.available} onClick={() => void start()}>
          {s.startExport}
        </Button>
      </>
    ) : phase === 'done' ? (
      <>
        <Button variant="ghost" onClick={() => setPhase('setup')}>
          {t('back')}
        </Button>
        <Button variant="ghost" onClick={close}>
          {t('close')}
        </Button>
      </>
    ) : undefined}>
      {clipCount === 0 && (phase === 'setup' || phase === 'error') ? (
        <p className="rounded-xl border border-warning-400/30 bg-warning-400/10 p-3 text-sm text-warning-400">{s.exportEmpty}</p>
      ) : (
        <div className="space-y-5">
          {/* ffmpeg status */}
          <div className="flex flex-wrap items-center gap-2">
            {status.loading ? (
              <Badge tone="neutral" dot>
                {t('loading')}
              </Badge>
            ) : status.data?.ffmpeg ? (
              <Badge tone="success" dot>
                {f('ffmpegVersion', { version: status.data.ffmpegVersion ?? '—' })}
              </Badge>
            ) : (
              <Badge tone="warning" dot>
                {t('ffmpegMissing')}
              </Badge>
            )}
          </div>

          {!support.available && (phase === 'setup' || phase === 'error') && <p className="rounded-xl border border-danger-500/30 bg-danger-500/10 p-3 text-sm text-danger-400">{s.unsupported}</p>}

          {(phase === 'setup' || phase === 'error') && (
            <>
              <div>
                <p className="mb-1.5 text-xs font-medium text-mist-300">{s.format}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <FormatCard title={s.mp4} hint={support.mp4Native ? s.mp4Native : s.mp4Server} active={format === 'mp4'} disabled={!mp4Possible} onClick={() => choose('mp4')} />
                  <FormatCard title={s.webm} hint={s.webmHint} active={format === 'webm'} onClick={() => choose('webm')} />
                </div>
                <p className="mt-2 text-[11px] text-mist-500">{recordedAs}</p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select label={s.quality} value={quality} onChange={(e) => setQuality(e.target.value as Quality)} options={[{ value: 'high', label: s.qHigh }, { value: 'standard', label: s.qStandard }, { value: 'draft', label: s.qDraft }]} />
                <Input label={s.projectName} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-mist-400">
                <span className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 font-mono tabular-nums" dir="ltr">
                  {f('outputSize', { w: width, h: height, fps })}
                </span>
                <span className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 font-mono tabular-nums" dir="ltr">
                  {f('exportLength', { time: formatTime(contentEnd) })}
                </span>
              </div>
              {phase === 'error' && error && (
                <p className="rounded-xl border border-danger-500/30 bg-danger-500/10 p-3 text-sm text-danger-300">{error}</p>
              )}
            </>
          )}

          {phase === 'recording' && (
            <div className="flex flex-col items-center gap-4 py-4">
              <ProgressRing value={progress} size={120} stroke={8}>
                <span className="font-display text-2xl font-semibold text-white tabular-nums">{Math.round(progress)}%</span>
              </ProgressRing>
              <p className="text-sm text-mist-200">{s.recording}</p>
              <p className="font-mono text-xs text-mist-500 tabular-nums" dir="ltr">
                {formatTime((progress / 100) * contentEnd)} {s.of} {formatTime(contentEnd)}
              </p>
              <Button variant="outline" onClick={cancel}>
                {s.cancelExport}
              </Button>
            </div>
          )}

          {phase === 'uploading' && (
            <div className="flex flex-col items-center gap-3 py-8">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/10 border-t-accent-400" />
              <p className="text-sm text-mist-200">{s.uploading}</p>
            </div>
          )}

          {phase === 'done' && result && (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl border border-success-500/30 bg-success-500/10 p-4">
                <Badge tone="success" dot>
                  {s.exportDone}
                </Badge>
                <p className="min-w-0 flex-1 truncate text-sm text-mist-100">{result.asset.name}</p>
                <span className="font-mono text-xs text-mist-400 tabular-nums">{formatBytes(result.asset.size)}</span>
              </div>
              <p className="text-xs text-mist-400">{s.savedToLibrary}</p>
              {result.note && (
                <p className="rounded-xl border border-warning-400/30 bg-warning-400/10 p-3 text-xs text-warning-400">
                  {result.note}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={assetUrl(result.asset.id, true)}
                  download={result.asset.name}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 px-4 text-sm font-medium text-white shadow-lg shadow-violet-900/40 transition hover:from-violet-500 hover:via-purple-500 hover:to-fuchsia-500"
                >
                  {t('download')}
                </a>
                <span className="font-mono text-[10px] text-mist-500 uppercase">{result.export.format}</span>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
