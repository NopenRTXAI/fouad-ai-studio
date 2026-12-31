/** Minimal but tolerant SRT parser: `index` line (optional), `HH:MM:SS,mmm --> HH:MM:SS,mmm`, text lines until a blank line. */
import type { SrtCue } from './types';

const TIME = /(\d{1,3}):(\d{2}):(\d{2})[,.](\d{1,3})/g;

const toSeconds = (h: number, m: number, s: number, ms: number) => h * 3600 + m * 60 + s + ms / (ms < 10 ? 100 : ms < 100 ? 10 : 1000);

export function parseSrt(text: string): SrtCue[] {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: SrtCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter((l) => l && !/^\d+$/.test(l));
    const timeLine = lines.find((l) => l.includes('-->'));
    if (!timeLine) continue;
    TIME.lastIndex = 0;
    const times = Array.from(timeLine.matchAll(TIME));
    if (times.length < 2) continue;
    const start = toSeconds(Number(times[0][1]), Number(times[0][2]), Number(times[0][3]), Number(times[0][4]));
    const end = toSeconds(Number(times[1][1]), Number(times[1][2]), Number(times[1][3]), Number(times[1][4]));
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const content = lines.slice(lines.indexOf(timeLine) + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (!content) continue;
    cues.push({ start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000, text: content });
  }
  return cues;
}
