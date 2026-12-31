'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { cn } from '@/lib/cn';

type Block = { type: 'p'; text: string } | { type: 'h'; level: number; text: string } | { type: 'ul'; items: string[] } | { type: 'ol'; items: string[] } | { type: 'code'; lang: string; code: string } | { type: 'quote'; text: string };

function parseBlocks(text: string): Block[] {
  const lines = text.split('\n');
  const blocks: Block[] = [];
  let i = 0;
  const isListStart = (l: string) => /^\s*[-*•]\s+/.test(l);
  const isOlStart = (l: string) => /^\s*\d+[.)]\s+/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) buf.push(lines[i++]);
      i++;
      blocks.push({ type: 'code', lang, code: buf.join('\n') });
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      blocks.push({ type: 'h', level: h[1].length, text: h[2] });
      i++;
      continue;
    }
    if (isListStart(line)) {
      const items: string[] = [];
      while (i < lines.length && isListStart(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ''));
      blocks.push({ type: 'ul', items });
      continue;
    }
    if (isOlStart(line)) {
      const items: string[] = [];
      while (i < lines.length && isOlStart(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s+/, ''));
      blocks.push({ type: 'ol', items });
      continue;
    }
    if (/^>\s?/.test(line)) {
      blocks.push({ type: 'quote', text: line.replace(/^>\s?/, '') });
      i++;
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const buf = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\s*[-*•]\s|\s*\d+[.)]\s|>)/.test(lines[i])) buf.push(lines[i++]);
    blocks.push({ type: 'p', text: buf.join(' ') });
  }
  return blocks;
}

function inline(text: string, key: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) return <strong key={`${key}-${i}`} className="font-semibold text-white">{p.slice(2, -2)}</strong>;
    if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={`${key}-${i}`}>{p.slice(1, -1)}</em>;
    if (p.startsWith('`') && p.endsWith('`')) return <code key={`${key}-${i}`} className="rounded-md bg-white/[0.06] px-1 py-0.5 font-mono text-[0.85em] text-accent-300">{p.slice(1, -1)}</code>;
    return p;
  });
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => undefined);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="absolute end-2 top-2 cursor-pointer rounded-md border border-white/[0.08] bg-ink-800/90 p-1.5 text-mist-400 transition hover:text-white"
    >
      {done ? <Check className="h-3.5 w-3.5 text-success-400" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

/** Lightweight Markdown renderer for chat/assistant output (no external dependencies). */
export function Markdown({ text, className, hideCodeBlocks }: { text: string; className?: string; hideCodeBlocks?: boolean }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  return (
    <div className={cn('space-y-3 text-sm leading-relaxed text-mist-200', className)}>
      {blocks.map((b, i) => {
        switch (b.type) {
          case 'h':
            return (
              <p key={i} className={cn('font-display font-semibold text-white', b.level <= 2 ? 'text-base' : 'text-sm')}>
                {inline(b.text, `h${i}`)}
              </p>
            );
          case 'ul':
            return (
              <ul key={i} className="list-disc space-y-1 ps-5 marker:text-brand-400">
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `l${i}-${j}`)}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={i} className="list-decimal space-y-1 ps-5 marker:text-brand-400 marker:font-medium">
                {b.items.map((it, j) => (
                  <li key={j}>{inline(it, `n${i}-${j}`)}</li>
                ))}
              </ol>
            );
          case 'quote':
            return (
              <blockquote key={i} className="border-s-2 border-brand-400/60 bg-brand-500/[0.06] ps-3 italic text-mist-300">
                {inline(b.text, `q${i}`)}
              </blockquote>
            );
          case 'code':
            if (hideCodeBlocks) return null;
            return (
              <div key={i} className="relative">
                <pre className="overflow-x-auto rounded-xl border border-white/[0.06] bg-ink-950 p-3 pe-10 font-mono text-xs leading-relaxed text-mist-200">{b.code}</pre>
                <CopyButton text={b.code} />
              </div>
            );
          default:
            return <p key={i}>{inline(b.text, `p${i}`)}</p>;
        }
      })}
    </div>
  );
}
