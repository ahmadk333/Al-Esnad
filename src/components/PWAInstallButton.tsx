import React, { useState } from 'react';
import { Download, MonitorDown, Share, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useLanguage();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'full') {
      return (
        <div className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg">
          <MonitorDown className="w-4 h-4" />
          {t('Installed on this device', 'مُثبّت على هذا الجهاز')}
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'full'
            ? 'inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E2430] hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap'
            : 'inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap'
        }
      >
        <Download className="w-3.5 h-3.5" />
        {t('Install Software', 'تثبيت البرنامج')}
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={
          variant === 'full'
            ? 'inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#1E2430] hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap'
            : 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap'
        }
        title={t('Install Al Esnad as desktop or mobile software for offline use', 'تثبيت برنامج الإسناد للعمل بدون إنترنت')}
      >
        <MonitorDown className="w-3.5 h-3.5" />
        <span className={variant === 'compact' ? 'hidden md:inline' : ''}>{t('Install App', 'تثبيت البرنامج')}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 no-print"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {t('Install Al Esnad Software', 'تثبيت برنامج الإسناد')}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {t(
                    'Run in its own window and keep working offline on desktop or mobile.',
                    'يعمل في نافذة مستقلة وبدون إنترنت على الكمبيوتر أو الجوال.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label={t('Close', 'إغلاق')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs text-slate-700 space-y-2.5 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-slate-900">1.</span>
                  <span>
                    {t('Tap the', 'اضغط على زر')}{' '}
                    <Share className="w-3.5 h-3.5 inline mx-0.5 text-slate-900" />{' '}
                    <strong>{t('Share', 'مشاركة')}</strong> {t('button in Safari.', 'في متصفح سفاري.')}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-slate-900">2.</span>
                  <span>
                    {t('Scroll down and select', 'مرّر للأسفل واختر')}{' '}
                    <strong>{t('Add to Home Screen', 'إضافة إلى الشاشة الرئيسية')}</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-semibold text-slate-900">3.</span>
                  <span>
                    {t('Open', 'افتح')} <strong>{t('Al Esnad', 'الإسناد')}</strong>{' '}
                    {t('from your home screen — works offline.', 'من الشاشة الرئيسية — يعمل بدون إنترنت.')}
                  </span>
                </li>
              </ol>
            ) : (
              <div className="text-xs text-slate-700 space-y-2.5 bg-slate-50 border border-slate-200 rounded-lg p-4">
                <p className="font-semibold text-slate-900">{t('Desktop (Chrome / Edge)', 'الكمبيوتر (Chrome / Edge)')}</p>
                <p>
                  {t(
                    'Click the install icon in your browser’s address bar, or open menu →',
                    'اضغط على أيقونة التثبيت في شريط العنوان أو افتح القائمة ←'
                  )}{' '}
                  <strong>{t('Install Al Esnad Transportation', 'تثبيت الإسناد للنقليات')}</strong>.
                </p>
                <p className="font-semibold text-slate-900 pt-2">{t('Android (Chrome)', 'أندرويد (Chrome)')}</p>
                <p>
                  {t('Tap menu (⋮) →', 'اضغط على القائمة (⋮) ←')}{' '}
                  <strong>{t('Install app', 'تثبيت التطبيق')}</strong> {t('or', 'أو')}{' '}
                  <strong>{t('Add to Home screen', 'إضافة إلى الشاشة الرئيسية')}</strong>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 text-xs font-medium text-white bg-[#1E2430] hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              {t('Got it', 'حسناً')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
