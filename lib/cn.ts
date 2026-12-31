/** Joins truthy class names (accepts any value type so `cond && "class"` patterns type-check). */
export function cn(...parts: unknown[]): string {
  const out: string[] = [];
  for (const p of parts) {
    if (typeof p === 'string') {
      if (p.trim()) out.push(p);
    } else if (p !== false && p !== null && p !== undefined && p !== 0 && p !== '') out.push(String(p));
  }
  return out.join(' ');
}
