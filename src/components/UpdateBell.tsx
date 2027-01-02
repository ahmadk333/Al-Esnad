import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCircle2, Download, Loader2, RefreshCw, Settings as SettingsIcon } from 'lucide-react';
import { useDesktopUpdate } from '../context/DesktopUpdateContext';
import { useLanguage } from '../context/LanguageContext';

interface UpdateBellProps {
  onOpenSettings: () => void;
}

export function UpdateBell({ onOpenSettings }: UpdateBellProps) {
  const {
    isDesktopApp,
    installedVersion,
    payload,
    hasNotification,
    startingDownload,
    checking,
    checkForUpdates,
    downloadAndInstallUpdate,
    installUpdate,
  } = useDesktopUpdate();
  const { isAr, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="relative no-print">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`relative p-2 rounded-lg border transition-colors cursor-pointer ${
          hasNotification
            ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
            : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50'
        }`}
        aria-label={t('Updates & Notifications', 'التحديثات والإشعارات')}
        title={t('Updates & Notifications', 'التحديثات والإشعارات')}
      >
        <Bell className="w-4 h-4" />
        {hasNotification && (
          <span
            className={`absolute -top-1 ${isAr ? '-left-1' : '-right-1'} flex h-2.5 w-2.5`}
            aria-hidden="true"
          >
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600 ring-2 ring-white" />
          </span>
        )}
      </button>

      {open && (
        <div
          className={`absolute ${isAr ? 'left-0' : 'right-0'} mt-2 w-[min(90vw,320px)] bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden`}
        >
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-900">
                {t('Software Updates', 'تحديثات البرنامج')}
              </div>
              {installedVersion && (
                <div className="text-[11px] text-slate-500 font-mono">
                  v{installedVersion}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <SettingsIcon className="w-3 h-3" />
              {t('Settings', 'الإعدادات')}
            </button>
          </div>

          <div className="p-4 space-y-3 text-xs">
            {!isDesktopApp ? (
              <div className="flex items-start gap-2.5 text-slate-600">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-medium text-slate-900">
                    {t('Web version is always up to date', 'نسخة الويب محدّثة تلقائياً دائماً')}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {t(
                      'Desktop app updates appear here automatically when a new release is published.',
                      'تظهر تحديثات برنامج الكمبيوتر هنا تلقائياً عند نشر إصدار جديد.'
                    )}
                  </div>
                </div>
              </div>
            ) : payload?.status === 'available' ? (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <Download className="w-4 h-4 text-[#A17A28] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-slate-900">
                      {t(
                        `New update available${payload.version ? ` (v${payload.version})` : ''}`,
                        `يتوفر تحديث جديد${payload.version ? ` (الإصدار ${payload.version})` : ''}`
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {t(
                        'Applies right inside this open window — no closing, no reinstall, and you stay signed in.',
                        'يُطبّق مباشرة داخل نفس النافذة المفتوحة دون إغلاق أو إعادة تثبيت ودون تسجيل خروج.'
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={startingDownload}
                  onClick={() => void downloadAndInstallUpdate()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#A17A28] hover:bg-[#B88E34] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {startingDownload ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  {t('Update & Restart', 'تحديث وإعادة التشغيل')}
                </button>
              </div>
            ) : payload?.status === 'downloading' ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <Loader2 className="w-4 h-4 text-[#A17A28] animate-spin" />
                  {t(
                    `Downloading update... ${payload.percent ?? 0}%`,
                    `جارٍ تنزيل التحديث... ${payload.percent ?? 0}%`
                  )}
                </div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#A17A28] transition-all duration-200"
                    style={{ width: `${Math.min(100, Math.max(2, payload.percent ?? 0))}%` }}
                  />
                </div>
                <p className="text-[11px] text-slate-500">
                  {t(
                    'Will restart automatically when finished.',
                    'سيتم إعادة التشغيل تلقائياً بعد الانتهاء.'
                  )}
                </p>
              </div>
            ) : payload?.status === 'installing' ? (
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Loader2 className="w-4 h-4 text-[#A17A28] animate-spin" />
                {t('Applying update inside this window...', 'جارٍ تطبيق التحديث داخل النافذة...')}
              </div>
            ) : payload?.status === 'downloaded' ? (
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-slate-900">
                      {t(
                        `Update ready${payload.version ? ` (v${payload.version})` : ''}`,
                        `التحديث جاهز${payload.version ? ` (الإصدار ${payload.version})` : ''}`
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {t(
                        'Restart now to apply changes silently and stay signed in.',
                        'أعد التشغيل الآن لتطبيق التغييرات بصمت مع بقائك مسجلاً للدخول.'
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void installUpdate()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t('Restart & Apply', 'إعادة التشغيل والتطبيق')}
                </button>
              </div>
            ) : payload?.status === 'checking' ? (
              <div className="flex items-center gap-2 text-slate-700">
                <Loader2 className="w-4 h-4 text-[#A17A28] animate-spin" />
                {t('Checking for updates...', 'جارٍ التحقق من التحديثات...')}
              </div>
            ) : payload?.status === 'not-available' ? (
              <div className="flex items-start gap-2.5 text-emerald-700">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">{t('You are up to date', 'البرنامج محدّث إلى آخر إصدار')}</div>
                  {installedVersion && (
                    <div className="text-[11px] text-slate-500 font-mono mt-0.5">v{installedVersion}</div>
                  )}
                </div>
              </div>
            ) : payload?.status === 'error' ? (
              <div className="text-red-700 space-y-1">
                <div className="font-semibold">{t('Update check failed', 'تعذر التحقق من التحديثات')}</div>
                <div className="text-[11px] text-red-600 break-words">{payload.message}</div>
              </div>
            ) : payload?.status === 'unconfigured' ? (
              <div className="text-slate-600 text-[11px]">
                {t(
                  'Auto-update source is not connected in this build.',
                  'مصدر التحديث التلقائي غير مرتبط في هذه النسخة.'
                )}
              </div>
            ) : (
              <div className="text-slate-600 text-[11px]">
                {t(
                  'No new updates right now. Click below to check for the latest release.',
                  'لا توجد تحديثات جديدة حالياً. اضغط بالأسفل للتحقق من آخر إصدار.'
                )}
              </div>
            )}

            {isDesktopApp && payload?.status !== 'downloading' && payload?.status !== 'installing' && (
              <button
                type="button"
                disabled={checking}
                onClick={() => void checkForUpdates()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                {t('Check for Updates', 'التحقق من التحديثات')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
