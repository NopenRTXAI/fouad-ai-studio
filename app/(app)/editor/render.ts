/** Canvas compositing helpers: keyframe interpolation, transitions, media and text drawing. */
import { clamp, clipEnd, easeInOut, filterCss, lerp } from './model';
import type { Clip } from './types';

const kf = (pair: [number, number] | undefined, e: number, fallback: number) => (pair ? lerp(pair[0], pair[1], e) : fallback);

export interface Motion {
  alpha: number;
  scale: number;
  dx: number;
  dy: number;
}

/** Half-width of transitions (never longer than half the clip). */
const transitionSpan = (clip: Clip) => Math.max(0.01, Math.min(clip.transitionDuration, clip.duration / 2));

/** Ease-in-out factors of the clip's incoming / outgoing transition (1 = no ramp active). */
function transitionRamp(clip: Clip, playhead: number): [number, number] {
  if (clip.transition === 'none') return [1, 1];
  const td = transitionSpan(clip);
  const eIn = easeInOut(clamp((playhead - clip.start) / td, 0, 1));
  const eOut = easeInOut(clamp((clipEnd(clip) - playhead) / td, 0, 1));
  return [eIn, eOut];
}

/** Audio level multiplier for audio clips with a fade transition. */
export function fadeAlpha(clip: Clip, playhead: number): number {
  if (clip.transition !== 'fade') return 1;
  const [a, b] = transitionRamp(clip, playhead);
  return a * b;
}

/** Opacity / scale / offsets at `playhead`, interpolated from keyframes (ease-in-out) + transitions. */
export function motion(clip: Clip, playhead: number, width: number, height: number): Motion {
  const p = clamp((playhead - clip.start) / Math.max(0.01, clip.duration), 0, 1);
  const e = easeInOut(p);
  let alpha = kf(clip.keyframes.opacity, e, clip.opacity);
  let scale = kf(clip.keyframes.scale, e, 1);
  let dx = kf(clip.keyframes.x, e, 0) * width;
  let dy = kf(clip.keyframes.y, e, 0) * height;
  if (clip.transition !== 'none') {
    const [eIn, eOut] = transitionRamp(clip, playhead);
    if (clip.transition === 'fade') alpha *= eIn * eOut;
    else if (clip.transition === 'slide') dx += (1 - eIn) * width - (1 - eOut) * width;
    else scale *= 0.6 + 0.4 * eIn + 0.4 * (1 - eOut);
  }
  return { alpha: clamp(alpha, 0, 1), scale: Math.max(0, scale), dx, dy };
}

/** Draws a video/image frame with the clip's filter, opacity, scale and position (contain-fit). */
export function drawMedia(ctx: CanvasRenderingContext2D, src: HTMLVideoElement | HTMLImageElement, clip: Clip, playhead: number, W: number, H: number): void {
  const m = motion(clip, playhead, W, H);
  if (m.alpha <= 0.001) return;
  const sw = src instanceof HTMLVideoElement ? src.videoWidth : src.naturalWidth;
  const sh = src instanceof HTMLVideoElement ? src.videoHeight : src.naturalHeight;
  if (!sw || !sh) return;
  ctx.save();
  ctx.globalAlpha = m.alpha;
  ctx.filter = filterCss(clip.grade, clip.filter);
  ctx.translate(W / 2 + m.dx, H / 2 + m.dy);
  ctx.scale(m.scale, m.scale);
  ctx.translate(-W / 2, -H / 2);
  const k = Math.min(W / sw, H / sh);
  const w = sw * k;
  const h = sh * k;
  try {
    ctx.drawImage(src, (W - w) / 2, (H - h) / 2, w, h);
  } catch {
    /* frame not decoded yet */
  }
  ctx.restore();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${line} ${words[i]}`;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = words[i];
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

/** Draws a text clip: wrapped `fillText`, centred at the normalised position with a background box. */
export function drawText(ctx: CanvasRenderingContext2D, clip: Clip, playhead: number, W: number, H: number): void {
  const t = clip.text;
  if (!t || !t.content.trim()) return;
  const m = motion(clip, playhead, W, H);
  if (m.alpha <= 0.001) return;
  ctx.save();
  ctx.filter = 'none';
  ctx.globalAlpha = m.alpha;
  ctx.translate(t.x * W + m.dx, t.y * H + m.dy);
  ctx.scale(m.scale, m.scale);
  ctx.font = `${t.fontSize}px ${t.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrapLines(ctx, t.content, W * 0.9);
  const lineHeight = t.fontSize * 1.25;
  const blockH = lines.length * lineHeight;
  let blockW = 0;
  for (const l of lines) blockW = Math.max(blockW, ctx.measureText(l).width);
  const padX = t.fontSize * 0.5;
  const padY = t.fontSize * 0.35;
  if (t.background !== 'transparent') {
    ctx.fillStyle = t.background;
    roundRectPath(ctx, -blockW / 2 - padX, -blockH / 2 - padY, blockW + padX * 2, blockH + padY * 2, t.fontSize * 0.22);
    ctx.fill();
  }
  ctx.fillStyle = t.color;
  lines.forEach((line, i) => ctx.fillText(line, 0, -blockH / 2 + lineHeight * (i + 0.5)));
  ctx.restore();
}
