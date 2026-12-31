'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from './api';
import type { Lang } from './types';

/**
 * Common UI strings (navigation, shell, generic actions). Each page keeps its
 * own dictionary in `strings.ts` and selects `S[lang]`.
 */
const COMMON = {
  en: {
    nav_dashboard: 'Dashboard',
    nav_video: 'Video Generator',
    nav_image: 'Image Studio',
    nav_3d: '3D Studio',
    nav_editor: 'Video Editor',
    nav_assistant: 'AI Assistant',
    nav_projects: 'Projects',
    nav_assets: 'Asset Library',
    nav_models: 'AI Models',
    nav_api: 'API Settings',
    nav_account: 'Account',
    tagline: 'AI video, image & 3D production studio',
    studio: 'STUDIO',
    collapse: 'Collapse sidebar',
    openMenu: 'Open menu',
    close: 'Close',
    newProject: 'New project',
    jobs: 'Jobs',
    noJobs: 'No active generations',
    jobsRunning: '{n} generations in progress',
    viewJobs: 'View all',
    view: 'View',
    language: 'Language',
    english: 'English',
    arabic: 'العربية',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    rename: 'Rename',
    duplicate: 'Duplicate',
    download: 'Download',
    upload: 'Upload',
    uploadFile: 'Upload file',
    loading: 'Loading…',
    retry: 'Retry',
    search: 'Search',
    name: 'Name',
    open: 'Open',
    copy: 'Copy',
    copied: 'Copied',
    back: 'Back',
    next: 'Next',
    confirm: 'Confirm',
    areYouSure: 'Are you sure?',
    actionCannotBeUndone: 'This action cannot be undone.',
    required: 'Required',
    status: 'Status',
    type: 'Type',
    created: 'Created',
    updated: 'Updated',
    size: 'Size',
    duration: 'Duration',
    prompt: 'Prompt',
    model: 'Model',
    provider: 'Provider',
    project: 'Project',
    noProject: 'No project',
    all: 'All',
    none: 'None',
    yes: 'Yes',
    no: 'No',
    enabled: 'Enabled',
    disabled: 'Disabled',
    connected: 'Connected',
    notConnected: 'Not connected',
    test: 'Test connection',
    testing: 'Testing…',
    keyNotSet: 'No key saved',
    signOut: 'Sign out',
    settings: 'Settings',
    error: 'Error',
    success: 'Success',
    failed: 'Failed',
    queued: 'Queued',
    running: 'Running',
    cancelled: 'Cancelled',
    completed: 'Completed',
    inProgress: 'In progress',
    details: 'Details',
    options: 'Options',
    apply: 'Apply',
    reset: 'Reset',
    refresh: 'Refresh',
    cancelJob: 'Cancel generation',
    result: 'Result',
    history: 'History',
    empty: 'Nothing here yet',
    ffmpeg: 'FFmpeg',
    ffmpegAvailable: 'FFmpeg available — MP4 export enabled',
    ffmpegMissing: 'FFmpeg not found on the server — exports stay as WebM recordings',
    workerOffline: 'Background worker is not running — jobs will stay queued',
    workerOnline: 'Background worker running',
    aiBrain: 'AI brain',
    brainMissing: 'OpenRouter key missing — the AI assistant and prompt tools are disabled',
    connectProvider: 'Connect a provider',
    connectProviderDesc: 'Real generation needs a connected provider. Nothing is simulated — add an image, video, audio or 3D provider once, then generate from every studio.',
    writePromptFirst: 'Draft the prompt with AI',
    learnMore: 'Learn more',
    of: 'of',
    items: 'items',
    wordCount: '{n} chars',
    renameAsset: 'Rename asset',
    searchPlaceholder: 'Search…',
    loadingDots: 'Loading…',
    noAssetsOfType: 'No assets of this type yet.',
    selected: 'Selected',
    play: 'Play',
    playAudio: 'Play audio',
    actions: 'Actions',
  },
  ar: {
    nav_dashboard: 'لوحة التحكم',
    nav_video: 'مولّد الفيديو',
    nav_image: 'استوديو الصور',
    nav_3d: 'استوديو ثلاثي الأبعاد',
    nav_editor: 'محرر الفيديو',
    nav_assistant: 'المساعد الذكي',
    nav_projects: 'المشاريع',
    nav_assets: 'مكتبة الأصول',
    nav_models: 'نماذج الذكاء الاصطناعي',
    nav_api: 'إعدادات API',
    nav_account: 'الحساب',
    tagline: 'استوديو إنتاج الفيديو والصور والثلاثي الأبعاد بالذكاء الاصطناعي',
    studio: 'STUDIO',
    collapse: 'طيّ الشريط الجانبي',
    openMenu: 'فتح القائمة',
    close: 'إغلاق',
    newProject: 'مشروع جديد',
    jobs: 'المهام',
    noJobs: 'لا توجد عمليات توليد جارية',
    jobsRunning: '{n} عملية توليد قيد التنفيذ',
    viewJobs: 'عرض الكل',
    view: 'عرض',
    language: 'اللغة',
    english: 'English',
    arabic: 'العربية',
    save: 'حفظ',
    cancel: 'إلغاء',
    delete: 'حذف',
    edit: 'تعديل',
    rename: 'إعادة تسمية',
    duplicate: 'نسخ',
    download: 'تنزيل',
    upload: 'رفع',
    uploadFile: 'رفع ملف',
    loading: 'جارٍ التحميل…',
    retry: 'إعادة المحاولة',
    search: 'بحث',
    name: 'الاسم',
    open: 'فتح',
    copy: 'نسخ',
    copied: 'تم النسخ',
    back: 'رجوع',
    next: 'التالي',
    confirm: 'تأكيد',
    areYouSure: 'هل أنت متأكد؟',
    actionCannotBeUndone: 'لا يمكن التراجع عن هذا الإجراء.',
    required: 'مطلوب',
    status: 'الحالة',
    type: 'النوع',
    created: 'تاريخ الإنشاء',
    updated: 'آخر تحديث',
    size: 'الحجم',
    duration: 'المدة',
    prompt: 'الأمر (Prompt)',
    model: 'النموذج',
    provider: 'المزوّد',
    project: 'المشروع',
    noProject: 'بدون مشروع',
    all: 'الكل',
    none: 'بدون',
    yes: 'نعم',
    no: 'لا',
    enabled: 'مفعّل',
    disabled: 'معطّل',
    connected: 'متصل',
    notConnected: 'غير متصل',
    test: 'اختبار الاتصال',
    testing: 'جارٍ الاختبار…',
    keyNotSet: 'لم يتم حفظ مفتاح',
    signOut: 'تسجيل الخروج',
    settings: 'الإعدادات',
    error: 'خطأ',
    success: 'نجاح',
    failed: 'فشل',
    queued: 'في قائمة الانتظار',
    running: 'قيد التشغيل',
    cancelled: 'ملغى',
    completed: 'مكتمل',
    inProgress: 'قيد التنفيذ',
    details: 'التفاصيل',
    options: 'الخيارات',
    apply: 'تطبيق',
    reset: 'إعادة ضبط',
    refresh: 'تحديث',
    cancelJob: 'إلغاء التوليد',
    result: 'النتيجة',
    history: 'السجل',
    empty: 'لا يوجد شيء بعد',
    ffmpeg: 'FFmpeg',
    ffmpegAvailable: 'FFmpeg متاح — تصدير MP4 مفعّل',
    ffmpegMissing: 'FFmpeg غير موجود على الخادم — تبقى الصادرات بتسجيل WebM',
    workerOffline: 'معالج الخلفية لا يعمل — ستبقى المهام في قائمة الانتظار',
    workerOnline: 'معالج الخلفية يعمل',
    aiBrain: 'العقل الذكي',
    brainMissing: 'مفتاح OpenRouter غير موجود — المساعد الذكي وأدوات الأوامر معطّلة',
    connectProvider: 'ربط مزوّد',
    connectProviderDesc: 'التوليد الحقيقي يتطلب مزوّداً متصلاً. لا يتم محاكاة أي نتيجة — اربط مزوّد صور أو فيديو أو صوت أو ثلاثي الأبعاد مرة واحدة، ثم ولّد من كل الاستوديوهات.',
    writePromptFirst: 'صياغة الأمر بالذكاء الاصطناعي',
    learnMore: 'اعرف المزيد',
    of: 'من',
    items: 'عنصر',
    wordCount: '{n} حرف',
    renameAsset: 'إعادة تسمية الأصل',
    searchPlaceholder: 'بحث…',
    loadingDots: 'جارٍ التحميل…',
    noAssetsOfType: 'لا توجد أصول من هذا النوع بعد.',
    selected: 'المحدد',
    play: 'تشغيل',
    playAudio: 'تشغيل الصوت',
    actions: 'إجراءات',
  },
} as const;

export type CommonKey = keyof typeof COMMON.en;

interface I18nValue {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  setLang: (l: Lang) => void;
  t: (key: CommonKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);
const STORAGE_KEY = 'fouad.lang';

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'ar') setLangState(saved);
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore */
    }
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    void api.patch('/api/account', { lang: l }).catch(() => undefined);
  }, []);

  const t = useCallback(
    (key: CommonKey, vars?: Record<string, string | number>) => {
      const base = COMMON[lang][key] ?? key;
      if (!vars) return base;
      return base.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, dir: lang === 'ar' ? ('rtl' as const) : ('ltr' as const), setLang, t }), [lang, setLang, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** True when the user has not yet chosen a language on this device. */
export function hasLocalLangChoice(): boolean {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEY));
  } catch {
    return true;
  }
}

export function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

type DeepStringify<T> = { [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]> };
type FlattenKeys<T, P extends string = ''> = { [K in keyof T & string]: T[K] extends string ? `${P}${K}` : FlattenKeys<T[K], `${P}${K}.`> }[keyof T & string];

function lookup(obj: unknown, path: string): string {
  let cur: unknown = obj;
  for (const part of path.split('.')) cur = cur && typeof cur === 'object' ? (cur as Record<string, unknown>)[part] : undefined;
  return typeof cur === 'string' ? cur : '';
}

/**
 * Typed accessor for a page-local dictionary: `const { lang, dir, s, f } = useStrings(S)`
 * where `S = { en, ar } as const` (flat or nested string groups). `f('kinds.video', vars)` supports dotted keys + vars.
 */
export function useStrings<T extends object>(dict: { en: T; ar: DeepStringify<T> }): { lang: Lang; dir: 'ltr' | 'rtl'; s: DeepStringify<T>; f: (key: FlattenKeys<T> | string, vars?: Record<string, string | number>) => string } {
  const { lang, dir } = useI18n();
  const f = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      const base = lookup(dict[lang], key) || lookup(dict.en, key) || key;
      if (!vars) return base;
      return base.replace(/\{(\w+)\}/g, (_m: string, k: string) => String(vars[k] ?? ''));
    },
    [lang],
  );
  return { lang, dir, s: dict[lang] as DeepStringify<T>, f };
}

export const COMMON_STRINGS = COMMON;
