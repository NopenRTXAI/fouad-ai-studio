'use client';
/** Compact shortcuts help popover (modal). */
import { Modal } from '@/components/ui';
import { useStrings } from '@/lib/i18n';
import { S } from './strings';

const ROWS: { key: keyof (typeof S)['en']; keys: string[] }[] = [
  { key: 'scSpace', keys: ['Space'] },
  { key: 'scSplit', keys: ['S'] },
  { key: 'scDelete', keys: ['Del', '⌫'] },
  { key: 'scDuplicate', keys: ['Ctrl', 'D'] },
  { key: 'scUndo', keys: ['Ctrl', 'Z'] },
  { key: 'scRedo', keys: ['Ctrl', '⇧', 'Z'] },
  { key: 'scArrows', keys: ['←', '→', '⇧', '←/→'] },
  { key: 'scHome', keys: ['Home', 'End'] },
  { key: 'scZoom', keys: ['+', '−'] },
];

function Kbd({ children }: { children: string }) {
  return <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-white/10 bg-ink-800 px-1.5 font-mono text-[11px] text-mist-100 shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)]">{children}</kbd>;
}

export function ShortcutsHelp({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { s } = useStrings(S);
  return (
    <Modal open={open} onClose={onClose} title={s.shortcutsTitle} description={s.shortcutsHint} size="sm">
      <ul className="divide-y divide-white/[0.06]" dir="ltr">
        {ROWS.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-4 py-2.5">
            <span className="text-sm text-mist-200" dir="auto">
              {s[r.key]}
            </span>
            <span className="flex shrink-0 items-center gap-1">
              {r.keys.map((k, i) => (
                <Kbd key={i}>{k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
