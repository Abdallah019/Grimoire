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
  'topbar.shell': 'يعمل في الجزء المحدد',
  // notices
  'notify.bell': '{name} يحتاج انتباهك',
  'notice.noTerminal': 'لا توجد طرفية مفتوحة — اضغط {key}T لفتح واحدة',
  'notice.editorNoFolder': 'يعمل «فتح في VS Code» في تبويبات الطرفية المحلية — مجلد هذا التبويب غير معروف.',
  // new tab dialog
  'newTab.name': 'اسم التبويب',
  'newTab.namePlaceholder': 'اختياري — يُستخدم اسم البرنامج الجاري افتراضيًا',
  'newTab.shell': 'الصدفة',
  'newTab.default': 'الافتراضي',
  'newTab.open': 'فتح التبويب',
  // shortcuts reference: mouse gestures
  'mouse.renameTab.keys': 'نقر مزدوج على تبويب',
  'mouse.renameTab.action': 'إعادة تسمية ذلك التبويب',
  'mouse.dragTab.keys': 'اسحب تبويبًا',
  'mouse.dragTab.action': 'إعادة ترتيب التبويبات',
  'mouse.middleClickTab.keys': 'نقر بالزر الأوسط على تبويب',
  'mouse.middleClickTab.action': 'إغلاق ذلك التبويب',
  'mouse.renamePane.keys': 'نقر مزدوج على اسم جزء مقسوم',
  'mouse.renamePane.action': 'إعادة تسمية ذلك الجزء (تلميح لما يُستخدم له)',
  'mouse.closePane.keys': 'مرّر فوق جزء مقسوم ← ×',
  'mouse.closePane.action': 'إغلاق ذلك الجزء فقط',
  'mouse.resizePanes.keys': 'اسحب الفاصل بين الأجزاء',
  'mouse.resizePanes.action': 'تغيير حجم الأجزاء على الجانبين',
  'mouse.rightClick.keys': 'نقر بالزر الأيمن في الطرفية',
  'mouse.rightClick.action': 'لصق (عند تفعيله في الإعدادات)',
  'mouse.dropFiles.keys': 'أفلت ملفات أو مجلدات على الطرفية',
  'mouse.dropFiles.action': 'كتابة مساراتها، مقتبسة بما يناسب تلك الصدفة',
  'notice.editorFailed': 'تعذّر فتح VS Code — هل هو مثبّت؟',
  'settings.defaultShell': 'الصدفة الافتراضية للتبويبات الجديدة',
  'settings.defaultShellSystem': 'افتراضي النظام',
  'settings.explorerMenu': 'إضافة «فتح في Grimoire» إلى قائمة النقر بزر الماوس الأيمن في مستكشف الملفات',
  'settings.explorerMenuInstalledOnly': 'في التطبيق المثبّت فقط',
  'settings.showInFinder': 'إظهار في Finder',
  'settings.showInExplorer': 'إظهار في المستكشف',
  'settings.showFolder': 'إظهار المجلد',
  'shell.cmd': 'موجه الأوامر',
  'topbar.shortcuts': 'اختصارات لوحة المفاتيح',
  'topbar.settings': 'الإعدادات',
  // sidebar
  'sidebar.filter': 'تصفية المكتبة…',
  'sidebar.snippets': 'الأوامر',
  'sidebar.runbooks': 'الإجراءات',
  'sidebar.connections': 'الاتصالات',
  'sidebar.history': 'السجل',
  'sidebar.resize': 'تغيير عرض الشريط الجانبي',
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
  'btn.edit': 'تعديل',
  'btn.reset': 'إعادة تعيين',
  'btn.ok': 'موافق',
  // confirm dialogs
  'confirm.typeTitle': 'كتابة هذا الأمر؟',
  'confirm.type': 'كتابة',
  'confirm.closeRunbookTitle': 'إغلاق هذا الإجراء؟',
  // keyboard shortcuts
  'shortcuts.title': 'اختصارات لوحة المفاتيح',
  'shortcuts.mouse': 'الفأرة',
  'shortcuts.press': 'اضغط المفتاح… (Esc للإلغاء)',
  'shortcuts.navNote': 'التنقل بين التبويبات بالأرقام والأسهم ثابت وغير قابل للتعديل.',
  'shortcuts.needMod': 'استخدم ⌘/Ctrl مع مفتاح (لا يُسمح بـ Alt).',
  'shortcuts.conflict': 'مستخدم بالفعل بواسطة',
  'shortcuts.navName': 'التنقل بين التبويبات',
  'shortcut.palette': 'لوحة الأوامر (الأوامر، الإجراءات، الاتصالات)',
  'shortcut.newTab': 'تبويب جديد',
  'shortcut.closeTab': 'إغلاق التبويب (أو الجزء المركّز في التقسيم)',
  'shortcut.split': 'تقسيم الجزء',
  'shortcut.toggleSidebar': 'إظهار/إخفاء الشريط الجانبي للمكتبة',
  'shortcut.find': 'البحث في السجل',
  'shortcut.clear': 'مسح الطرفية (الشاشة والسجل)',
  'shortcut.saveScrollback': 'حفظ السجل إلى ملف',
  'shortcut.prevTab': 'التبويب السابق',
  'shortcut.nextTab': 'التبويب التالي',
  'shortcut.shortcuts': 'عرض اختصارات لوحة المفاتيح',
  'shortcut.jumpTab': 'الانتقال إلى التبويب 1–9',
  'shortcut.prevNextTab': 'التبويب السابق / التالي',
  'shortcut.movePane': 'التنقل بين الأجزاء المقسّمة',
  // export picker
  'export.title': 'تصدير المكتبة',
  'export.selectAll': 'تحديد الكل',
  'export.noFolder': '(بدون مجلد)',
  'export.button': 'تصدير المحدد…',
  'export.empty': 'لا يوجد ما يُصدَّر.',
  // confirm close
  'confirmClose.body': 'إغلاق هذا التبويب؟ سيؤدي هذا إلى إنهاء جلسته.',
  'confirmClose.pane': 'إغلاق هذا الجزء؟ سيؤدي هذا إلى إنهاء جلسته.',
  'pane.close': 'إغلاق هذا الجزء',
  'pane.rename': 'انقر نقرًا مزدوجًا لإعادة التسمية',
  'pane.namePlaceholder': 'تسمية…',
  // palette
  'palette.search': 'ابحث في الأوامر والإجراءات والاتصالات…',
  // settings
  'settings.title': 'الإعدادات',
  'settings.theme': 'السمة',
  'settings.fontSize': 'حجم الخط',
  'settings.fontFamily': 'نوع الخط',
  'settings.language': 'اللغة',
  'settings.library': 'المكتبة',
  'settings.shortcuts': 'اختصارات لوحة المفاتيح',
  'settings.exportFolders': 'تصدير المجلدات…',
  'settings.importSsh': 'استيراد من ~/.ssh/config',
  'settings.uninstall': 'إلغاء التثبيت',
  'settings.consoleModern': 'وحدة تحكم Windows: الوضع الحديث',
  'settings.consoleCompat': 'وحدة تحكم Windows: وضع التوافق',
  'settings.consoleCompatHint':
    'قد تُعرض البرامج التي تملأ الشاشة مثل Claude Code بشكل غير صحيح في هذا الوضع (نص متداخل أو مقطوع). إعادة تثبيت Grimoire من مثبّت حديث تُصلح ذلك.',
  // paste guard
  'paste.title': 'سيُنفَّذ هذا تلقائيًا',
  'paste.warning': 'يحتوي على {n} أسطر، لذا يُنفَّذ بمجرد كتابته. راجعه أولًا.',
  'paste.confirm': 'تنفيذ على أي حال',
  'session.sshMissing':
    'لا يوجد عميل ssh مثبّت. في Windows، أضِفه من الإعدادات ← الميزات الاختيارية ← «OpenSSH Client»، ثم أعد فتح هذا الاتصال.',
  // folders
  'folder.new': 'مجلد جديد',
  'folder.namePlaceholder': 'اسم المجلد',
  'folder.create': 'إنشاء',
  'folder.hint': 'يظهر المجلد في هذا القسم فورًا؛ انقل العناصر إليه بتعيين مجلدها إلى هذا الاسم. استخدم / لوضعه داخل مجلد آخر، مثل Network/Switches.',
  'folder.empty': 'فارغ — عيّن مجلد عنصر إلى “{path}”.',
  'folder.deleteEmpty': 'حذف المجلد الفارغ “{name}”'
}

const CATALOG: Record<Lang, Record<string, string>> = { en: {}, ar: AR }

export type TFn = (key: string, fallback: string) => string

export function useT(): { t: TFn; lang: Lang; rtl: boolean } {
  const { settings } = useSettings()
  const lang = settings.language
  const t: TFn = (key, fallback) => CATALOG[lang][key] ?? fallback
  return { t, lang, rtl: lang === 'ar' }
}
