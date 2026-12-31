import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

let cached: { available: boolean; version: string | null } | null = null;

export function getFfmpegInfo(): { available: boolean; version: string | null } {
  if (cached) return cached;
  try {
    const res = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', timeout: 5000 });
    if (res.status === 0) {
      const line = res.stdout.split('\n')[0] || '';
      const m = /ffmpeg version ([^\s]+)/.exec(line);
      cached = { available: true, version: m ? m[1] : 'unknown' };
    } else {
      cached = { available: false, version: null };
    }
  } catch {
    cached = { available: false, version: null };
  }
  return cached;
}

function run(args: string[], timeoutMs: number): Promise<{ ok: boolean; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stderr.on('data', (d) => {
      stderr += String(d);
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, stderr: e.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, stderr });
    });
  });
}

/** Transcodes any container (WebM/MOV…) to a browser-friendly MP4 (H.264 + AAC). */
export async function convertToMp4(input: string, output: string, opts: { audio?: boolean } = {}): Promise<{ ok: boolean; error?: string }> {
  const info = getFfmpegInfo();
  if (!info.available) return { ok: false, error: 'FFmpeg is not installed on the server' };
  if (!path.extname(output)) output += '.mp4';
  if (fs.existsSync(output)) fs.unlinkSync(output);
  const args = ['-i', input, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  if (opts.audio !== false) args.push('-c:a', 'aac', '-b:a', '160k');
  args.push(output);
  const res = await run(args, 10 * 60 * 1000);
  return res.ok ? { ok: true } : { ok: false, error: res.stderr || 'FFmpeg conversion failed' };
}

/** Extracts an audio track to a compact MP3 that can be used on the editor's audio tracks. */
export async function extractAudioMp3(input: string, output: string): Promise<{ ok: boolean; error?: string }> {
  const info = getFfmpegInfo();
  if (!info.available) return { ok: false, error: 'FFmpeg is not installed on the server' };
  if (!path.extname(output)) output += '.mp3';
  const res = await run(['-i', input, '-vn', '-c:a', 'libmp3lame', '-q:a', '4', output], 10 * 60 * 1000);
  return res.ok ? { ok: true } : { ok: false, error: res.stderr || 'FFmpeg audio extraction failed' };
}

export type FrameMotion = 'static' | 'in' | 'out' | 'pan-left' | 'pan-right';
export interface FrameSpec {
  file: string;
  motion: FrameMotion;
  /** Transition into the NEXT frame ('cut' becomes a 2-frame dip). */
  transition?: 'fade' | 'cut';
}

/**
 * Assembles keyframe images into an MP4 (H.264 + silent AAC): every frame gets a
 * slow zoom / pan (Ken Burns), frames are joined with cross-fades, and the result
 * is trimmed to the exact requested duration.
 */
export async function renderFrameVideo(
  frames: FrameSpec[],
  output: string,
  opts: { width: number; height: number; fps: number; duration: number },
): Promise<{ ok: boolean; error?: string }> {
  const info = getFfmpegInfo();
  if (!info.available) return { ok: false, error: 'FFmpeg is not installed on the server' };
  if (frames.length < 1) return { ok: false, error: 'No frames to render' };
  const { width, height, fps } = opts;
  const duration = Math.max(1, opts.duration);
  const n = frames.length;
  const fade = Math.max(0.2, Math.min(0.7, duration / (n * 3)));
  const segDur = (duration + (n - 1) * fade) / n;
  const segFrames = Math.max(2, Math.round(segDur * fps));
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const stem = `${path.basename(output, path.extname(output))}`;
  const dir = path.dirname(output);
  const segs: string[] = [];

  // Phase A — one still-image segment per frame (zoompan = Ken Burns motion).
  for (let i = 0; i < n; i++) {
    const seg = path.join(dir, `${stem}-seg${i}.mp4`);
    const zMap: Record<string, string> = { static: '1.03', in: `min(1+${(0.16 / segFrames).toFixed(6)}*on,1.16)`, out: `max(1.16-${(0.16 / segFrames).toFixed(6)}*on,1.0)` };
    const z = zMap[frames[i].motion] ?? '1.03';
    const x =
      frames[i].motion === 'pan-left'
        ? '(iw-iw/zoom)*(on/' + segFrames + ')'
        : frames[i].motion === 'pan-right'
          ? '(iw-iw/zoom)*(1-on/' + segFrames + ')'
          : 'iw/2-(iw/zoom/2)';
    const panZoom = frames[i].motion === 'pan-left' || frames[i].motion === 'pan-right' ? '1.16' : z;
    const vf = [
      `scale=${width * 4}:${height * 4}:force_original_aspect_ratio=increase`,
      `crop=${width * 4}:${height * 4}`,
      `zoompan=z='${panZoom}':x='${x}':y='ih/2-(ih/zoom/2)':d=${segFrames}:s=${width}x${height}:fps=${fps}`,
      'format=yuv420p',
    ].join(',');
    const res = await run(['-loop', '1', '-i', frames[i].file, '-vf', vf, '-t', String(segDur), '-r', String(fps), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', seg], 5 * 60 * 1000);
    if (!res.ok) return { ok: false, error: `FFmpeg could not render frame ${i + 1}: ${res.stderr.slice(-300)}` };
    segs.push(seg);
  }

  // Phase B — join segments with cross-fades ('cut' → 2-frame dip), exact total duration.
  const dip = Math.max(2 / fps, 0.05);
  try {
    let res: { ok: boolean; stderr: string };
    if (n === 1) {
      res = await run(
        ['-i', segs[0], '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(duration), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', output],
        5 * 60 * 1000,
      );
    } else {
      const args: string[] = [];
      for (const s of segs) args.push('-i', s);
      args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');
      const filters: string[] = [];
      let last = '[0:v]';
      let offset = 0;
      for (let i = 1; i < n; i++) {
        const useFade = frames[i - 1].transition === 'cut' ? dip : fade;
        offset += segDur - useFade;
        const out = i === n - 1 ? '[vx]' : `[x${i}]`;
        filters.push(`${last}[${i}:v]xfade=transition=fade:duration=${useFade.toFixed(3)}:offset=${offset.toFixed(3)}${out}`);
        last = i === n - 1 ? '[vx]' : `[x${i}]`;
      }
      filters.push('[vx]format=yuv420p[v]');
      args.push(
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[v]',
        '-map',
        `${n}:a`,
        '-t',
        String(duration),
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        '-movflags',
        '+faststart',
        output,
      );
      res = await run(args, 10 * 60 * 1000);
    }
    if (!res.ok) return { ok: false, error: `FFmpeg could not assemble the video: ${res.stderr.slice(-300)}` };
    return { ok: true };
  } finally {
    for (const s of segs) fs.rmSync(s, { force: true });
  }
}
