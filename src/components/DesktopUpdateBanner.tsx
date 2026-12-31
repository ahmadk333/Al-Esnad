import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Loader2, RefreshCw, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { DesktopUpdatePayload } from '../types/desktop';

export function DesktopUpdateBanner() {
  const { isAr, t } = useLanguage();
  const [payload, setPayload] = useState<DesktopUpdatePayload | null>(null);
  const [startingDownload, setStartingDownload] = useState(false);

  useEffect(() => {
    const bridge = window.alEsnadDesktop;
    if (!bridge?.isDesktopApp || !bridge.onUpdateStatus) return;

    const unsubscribe = bridge.onUpdateStatus((next) => {
      if (next.status === 'checking' && !next.manual) return;
      if (next.status === 'downloading') setStartingDownload(false);
      if (next.status === 'downloaded' || next.status === 'installing') setStartingDownload(false);
      if (next.status === 'error') setStartingDownload(false);
      setPayload(next);
    });

    return unsubscribe;
  }, []);

  // Auto-dismiss quiet info messages after 6 seconds
  useEffect(() => {
    if (!payload) return;
    if (payload.status !== 'not-available' && payload.status !== 'unconfigured') return;
    const timer = setTimeout(() => setPayload(null), 6000);
    return () => clearTimeout(timer);
  }, [payload]);

  const bridge = window.alEsnadDesktop;
  if (!bridge?.isDesktopApp || !payload) return null;

  const handleUpdateAndRestart = async () => {
    setStartingDownload(true);
    if (bridge.downloadAndInstallUpdate) {
      await bridge.downloadAndInstallUpdate();
      return;
    }
    if (bridge.downloadUpdate) {
      await bridge.downloadUpdate();
    }
  };

  const handleInstall = async () => {
    if (!bridge.installUpdate) return;
    await bridge.installUpdate();
  };

  const handleRetry = async () => {
    if (!bridge.checkForUpdates) return;
    await bridge.checkForUpdates();
  };

  const dismiss = () => setPayload(null);

  return (
    <div
      className={`fixed top-[72px] ${isAr ? 'left-4' : 'right-4'} z-50 w-[min(92vw,380px)] rounded-xl border border-[#A17A28]/40 bg-[#1E2430] text-white shadow-2xl p-4 no-print`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 shrink-0">
          {payload.status === 'checking' && <Loader2 className="w-5 h-5 text-[#D7B35F] animate-spin" />}
          {payload.status === 'available' && <Download className="w-5 h-5 text-[#D7B35F]" />}
          {(payload.status === 'downloading' || payload.status === 'installing') && (
            <Loader2 className="w-5 h-5 text-[#D7B35F] animate-spin" />
          )}
          {payload.status === 'downloaded' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
          {payload.status === 'not-available' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
          {(payload.status === 'error' || payload.status === 'unconfigured') && (
            <RefreshCw className="w-5 h-5 text-amber-400" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          {payload.status === 'checking' && (
            <>
              <div className="text-sm font-semibold">{t('Checking for updates...', 'جارٍ التحقق من التحديثات...')}</div>
              <div className="text-xs text-slate-300 mt-0.5">
                {t('Please wait a moment.', 'يرجى الانتظار لحظة.')}
              </div>
            </>
          )}

          {payload.status === 'available' && (
            <>
              <div className="text-sm font-semibold">
                {t(
                  `Update available${payload.version ? ` (v${payload.version})` : ''}`,
                  `يتوفر تحديث جديد${payload.version ? ` (الإصدار ${payload.version})` : ''}`
                )}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {t(
                  'Installs automatically and keeps you signed in.',
                  'يتم التثبيت تلقائياً وإعادة التشغيل دون الحاجة لتسجيل الدخول مجدداً.'
                )}
              </div>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  disabled={startingDownload}
                  onClick={() => void handleUpdateAndRestart()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#A17A28] hover:bg-[#B88E34] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {startingDownload ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  {t('Update & Restart', 'تحديث وإعادة التشغيل')}
                </button>
                <button
                  type="button"
                  onClick={dismiss}
                  className="px-2.5 py-1.5 text-xs text-slate-300 hover:text-white rounded-lg cursor-pointer"
                >
                  {t('Later', 'لاحقاً')}
                </button>
              </div>
            </>
          )}

          {payload.status === 'downloading' && (
            <>
              <div className="text-sm font-semibold">
                {t(
                  `Downloading update... ${payload.percent ?? 0}%`,
                  `جارٍ تنزيل التحديث... ${payload.percent ?? 0}%`
                )}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {t(
                  'Will restart automatically — you will stay signed in.',
                  'سيتم إعادة التشغيل تلقائياً مع بقائك مسجلاً للدخول.'
                )}
              </div>
              <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden mt-2.5">
                <div
                  className="h-full bg-[#D7B35F] transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(2, payload.percent ?? 0))}%` }}
                />
              </div>
            </>
          )}

          {payload.status === 'installing' && (
            <>
              <div className="text-sm font-semibold">
                {t(
                  `Installing update${payload.version ? ` (v${payload.version})` : ''}...`,
                  `جارٍ تثبيت التحديث${payload.version ? ` (الإصدار ${payload.version})` : ''}...`
                )}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {t(
                  'Restarting automatically. You will stay signed in.',
                  'جارٍ إعادة التشغيل تلقائياً مع بقائك مسجلاً للدخول.'
                )}
              </div>
            </>
          )}

          {payload.status === 'downloaded' && (
            <>
              <div className="text-sm font-semibold">
                {t(
                  `Update ready${payload.version ? ` (v${payload.version})` : ''}`,
                  `التحديث جاهز للتثبيت${payload.version ? ` (الإصدار ${payload.version})` : ''}`
                )}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {t(
                  'Restart automatically to apply changes and stay signed in.',
                  'أعد التشغيل لتطبيق التحديثات مع بقائك مسجلاً للدخول.'
                )}
              </div>
              <div className="flex items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => void handleInstall()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {t('Restart & Apply', 'إعادة التشغيل والتطبيق')}
                </button>
              </div>
            </>
          )}

          {payload.status === 'not-available' && (
            <>
              <div className="text-sm font-semibold">{t('You are up to date', 'البرنامج محدّث إلى آخر إصدار')}</div>
              {payload.currentVersion && (
                <div className="text-xs text-slate-300 mt-0.5 font-mono">v{payload.currentVersion}</div>
              )}
            </>
          )}

          {payload.status === 'unconfigured' && (
            <>
              <div className="text-sm font-semibold">
                {t('Online update source not connected yet', 'مصدر التحديث التلقائي غير مرتبط بعد')}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">
                {t(
                  'Connect this project to GitHub Releases so future builds appear here automatically.',
                  'اربط هذا المشروع بإصدارات GitHub حتى تصل التحديثات تلقائياً إلى البرنامج.'
                )}
              </div>
            </>
          )}

          {payload.status === 'error' && (
            <>
              <div className="text-sm font-semibold">{t('Update check failed', 'تعذر التحقق من التحديثات')}</div>
              <div className="text-xs text-slate-300 mt-0.5 break-words">
                {payload.message ||
                  t(
                    'Check your internet connection and try again.',
                    'تحقق من اتصال الإنترنت وحاول مرة أخرى.'
                  )}
              </div>
              <div className="flex items-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={() => void handleRetry()}
                  className="px-2.5 py-1 text-xs font-medium bg-white/15 hover:bg-white/20 rounded-lg cursor-pointer"
                >
                  {t('Retry', 'إعادة المحاولة')}
                </button>
              </div>
            </>
          )}
        </div>

        {payload.status !== 'installing' && (
          <button
            type="button"
            onClick={dismiss}
            className="text-slate-400 hover:text-white cursor-pointer shrink-0"
            aria-label={t('Dismiss', 'إغلاق')}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
