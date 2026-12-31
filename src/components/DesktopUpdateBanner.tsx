import { Loader2, RefreshCw } from 'lucide-react';
import { useDesktopUpdate } from '../context/DesktopUpdateContext';
import { useLanguage } from '../context/LanguageContext';

/**
 * Only renders inside the signed-in Shell during active update download or restart,
 * so nothing floats on the Sign-In screen or interrupts normal work.
 * Update availability alerts live in the top-bar Notification Bell and Settings.
 */
export function DesktopUpdateBanner() {
  const { isDesktopApp, payload, installUpdate } = useDesktopUpdate();
  const { isAr, t } = useLanguage();

  if (!isDesktopApp || !payload) return null;
  if (payload.status !== 'downloading' && payload.status !== 'installing' && payload.status !== 'downloaded') {
    return null;
  }

  return (
    <div
      className={`fixed bottom-5 ${isAr ? 'left-5' : 'right-5'} z-50 w-[min(92vw,340px)] rounded-xl border border-[#A17A28]/40 bg-[#1E2430] text-white shadow-2xl p-3.5 no-print`}
      role="status"
      aria-live="polite"
    >
      {payload.status === 'downloading' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2.5 text-xs font-semibold">
            <Loader2 className="w-4 h-4 text-[#D7B35F] animate-spin shrink-0" />
            <span>
              {t(
                `Downloading update... ${payload.percent ?? 0}%`,
                `جارٍ تنزيل التحديث... ${payload.percent ?? 0}%`
              )}
            </span>
          </div>
          <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#D7B35F] transition-all duration-200"
              style={{ width: `${Math.min(100, Math.max(2, payload.percent ?? 0))}%` }}
            />
          </div>
          <div className="text-[11px] text-slate-300">
            {t('Will restart automatically when finished.', 'سيتم إعادة التشغيل تلقائياً عند الانتهاء.')}
          </div>
        </div>
      )}

      {payload.status === 'installing' && (
        <div className="flex items-center gap-2.5 text-xs font-semibold">
          <Loader2 className="w-4 h-4 text-[#D7B35F] animate-spin shrink-0" />
          <span>
            {t(
              `Applying update${payload.version ? ` v${payload.version}` : ''} and restarting...`,
              `جارٍ تطبيق التحديث${payload.version ? ` v${payload.version}` : ''} وإعادة التشغيل...`
            )}
          </span>
        </div>
      )}

      {payload.status === 'downloaded' && (
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs font-semibold">
            {t('Update ready to restart', 'التحديث جاهز لإعادة التشغيل')}
          </div>
          <button
            type="button"
            onClick={() => void installUpdate()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {t('Restart Now', 'إعادة التشغيل')}
          </button>
        </div>
      )}
    </div>
  );
}
