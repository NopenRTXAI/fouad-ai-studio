export const ASSETS = {
  en: {
    eyebrow: 'ASSET LIBRARY', title: 'Asset Library',
    subtitle: 'Uploads, generated media, editor exports and 3D models — everything the studios can use, searchable in one place.',
    upload: 'Upload assets', uploadHint: 'Images, video, audio, GLB/GLTF/OBJ · up to 400 MB each · drop files or click to browse',
    search: 'Search assets…', all: 'All', kinds: { image: 'Images', video: 'Videos', audio: 'Audio', '3d': '3D models', other: 'Files' },
    total: '{n} assets · {size}',
    empty: 'No assets yet', emptyDesc: 'Upload media here or generate from the Video or Image studio.',
    useVideo: 'Use in Video Studio', useEditor: 'Open in Video Editor', deleted: 'Asset deleted', deleteMsg: 'The file is removed from the library. Projects keep their other assets.',
    renamed: 'Asset renamed', rename: 'Rename asset', name: 'Name', sources: { upload: 'Uploaded', generated: 'AI generated', editor: 'Editor export', studio3d: '3D Studio' }, uploaded: '{n} uploaded', uploadFailed: 'Upload failed', showUpload: 'Show upload', hideUpload: 'Hide upload', prompt: 'Prompt', aiGenerate: 'Generate with AI',
  },
  ar: {
    eyebrow: 'مكتبة الأصول', title: 'مكتبة الأصول',
    subtitle: 'الرفعات والوسائط المولّدة وصادرات المحرر والنماذج ثلاثية الأبعاد — كل ما تستطيع الاستوديوهات استخدامه، قابل للبحث في مكان واحد.',
    upload: 'رفع أصول', uploadHint: 'صور وفيديو وصوت وGLB/GLTF/OBJ · حتى 400 م.ب لكل ملف · أفلت الملفات أو انقر للاختيار',
    search: 'ابحث في الأصول…', all: 'الكل', kinds: { image: 'صور', video: 'فيديوهات', audio: 'صوت', '3d': 'نماذج ثلاثية الأبعاد', other: 'ملفات' },
    total: '{n} أصل · {size}',
    empty: 'لا أصول بعد', emptyDesc: 'ارفع وسائط هنا أو ولّد من استوديو الفيديو أو الصور.',
    useVideo: 'استخدام في مولّد الفيديو', useEditor: 'فتح في محرر الفيديو', deleted: 'تم حذف الأصل', deleteMsg: 'يُحذف الملف من المكتبة. تحتفظ المشاريع بأصولها الأخرى.',
    renamed: 'تمت إعادة تسمية الأصل', rename: 'إعادة تسمية الأصل', name: 'الاسم', sources: { upload: 'مرفوع', generated: 'مولّد بالذكاء الاصطناعي', editor: 'تصدير المحرر', studio3d: 'استوديو ثلاثي الأبعاد' }, uploaded: 'تم رفع {n}', uploadFailed: 'فشل الرفع', showUpload: 'إظهار الرفع', hideUpload: 'إخفاء الرفع', prompt: 'الأمر', aiGenerate: 'توليد بالذكاء الاصطناعي',
  },
} as const;
