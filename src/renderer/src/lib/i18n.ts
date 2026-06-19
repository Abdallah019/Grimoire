import { useSettings } from '../hooks/useSettings'

/**
 * Minimal offline i18n (gap 42). English is the source; Arabic strings cover
 * the primary chrome. Missing keys fall back to English, so partial coverage
 * degrades gracefully and the catalog can grow over time.
 */
type Lang = 'en' | 'ar'

const AR: Record<string, string> = {
  // topbar
  'topbar.library': 'إظهار/إخفاء المكتبة',
  'topbar.newTab': 'تبويب جديد',
  'topbar.openInEditor': 'فتح المجلد الحالي في VS Code',
  'topbar.shortcuts': 'اختصارات لوحة المفاتيح',
  'topbar.settings': 'الإعدادات',
  // sidebar
  'sidebar.filter': 'تصفية المكتبة…',
  'sidebar.snippets': 'الأوامر',
  'sidebar.runbooks': 'الإجراءات',
  'sidebar.connections': 'الاتصالات',
  'sidebar.history': 'السجل',
  'sidebar.newSnippet': 'أمر جديد',
  'sidebar.newRunbook': 'إجراء جديد',
  'sidebar.newConnection': 'اتصال جديد',
  'sidebar.emptySnippets': 'لا توجد أوامر بعد — أضف أمرًا لحفظه.',
  'sidebar.emptyRunbooks': 'لا توجد إجراءات بعد — أضف إجراءً موجّهًا.',
  'sidebar.emptyConnections': 'لا توجد اتصالات — أضف خادمًا.',
  // common buttons
  'btn.cancel': 'إلغاء',
  'btn.save': 'حفظ',
  'btn.saving': 'جارٍ الحفظ…',
  'btn.close': 'إغلاق',
  'btn.delete': 'حذف',
  'btn.done': 'تم',
  'btn.connect': 'اتصال',
  // confirm close
  'confirmClose.body': 'إغلاق هذا التبويب؟ سيؤدي هذا إلى إنهاء جلسته.',
  'confirmClose.pane': 'إغلاق هذا الجزء؟ سيؤدي هذا إلى إنهاء جلسته.',
  'pane.close': 'إغلاق هذا الجزء',
  // palette
  'palette.search': 'ابحث في الأوامر والإجراءات والاتصالات…',
  // settings
  'settings.title': 'الإعدادات',
  'settings.theme': 'السمة',
  'settings.fontSize': 'حجم الخط',
  'settings.fontFamily': 'نوع الخط',
  'settings.language': 'اللغة',
  'settings.library': 'المكتبة',
  'settings.uninstall': 'إلغاء التثبيت'
}

const CATALOG: Record<Lang, Record<string, string>> = { en: {}, ar: AR }

export type TFn = (key: string, fallback: string) => string

export function useT(): { t: TFn; lang: Lang; rtl: boolean } {
  const { settings } = useSettings()
  const lang = settings.language
  const t: TFn = (key, fallback) => CATALOG[lang][key] ?? fallback
  return { t, lang, rtl: lang === 'ar' }
}
