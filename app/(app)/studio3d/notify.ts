/**
 * Toast + string access for non-React code (import / export / project actions).
 * The page registers the shared toast API and the active language on mount.
 */
import type { Lang } from '@/lib/types';
import { S, type StringKey } from './strings';

export interface ToastApiLike {
  success: (title: string, description?: string) => void;
  error: (title: string, descriptionOrError?: string | unknown) => void;
  info: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
}

let api: ToastApiLike | null = null;
let lang: Lang = 'en';

export function setNotifier(a: ToastApiLike | null, l: Lang) {
  api = a;
  lang = l;
}

/** Resolves a page string in the active language, with `{var}` substitution. */
export function tr(key: StringKey, vars?: Record<string, string | number>): string {
  const base: string = S[lang][key];
  if (!vars) return base;
  return base.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
}

export const currentLang = (): Lang => lang;

export const notify = {
  success: (key: StringKey, vars?: Record<string, string | number>, desc?: string) => api?.success(tr(key, vars), desc),
  error: (key: StringKey, vars?: Record<string, string | number>, desc?: string) => api?.error(tr(key, vars), desc),
  info: (key: StringKey, vars?: Record<string, string | number>, desc?: string) => api?.info(tr(key, vars), desc),
  warning: (key: StringKey, vars?: Record<string, string | number>, desc?: string) => api?.warning(tr(key, vars), desc),
};
