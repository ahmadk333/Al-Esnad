import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { BrandLogo } from './BrandLogo';

interface PrintDocHeaderProps {
  title: string;
}

export function PrintDocHeader({ title }: PrintDocHeaderProps) {
  const { settings } = useWorkspace();
  const { isAr, t } = useLanguage();
  const today = new Date().toLocaleDateString(isAr ? 'ar-SA' : 'en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="print-only hide-when-modal-print border-b-2 app-accent-border pb-3 mb-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <BrandLogo logoUrl={settings.logoUrl} className="h-11 w-auto object-contain" />
          <div>
            <div className="text-sm font-bold text-slate-900 font-arabic">{settings.companyNameAr}</div>
            <div className="text-xs font-semibold app-accent-text">{settings.companyNameEn}</div>
            <div className="text-[11px] text-slate-500">
              {settings.headOffice}
              {settings.crNo ? ` · ${t('CR', 'س.ت')}: ${settings.crNo}` : ''}
              {settings.vatNo ? ` · ${t('VAT', 'الرقم الضريبي')}: ${settings.vatNo}` : ''}
              {settings.phone ? ` · ${settings.phone}` : ''}
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-semibold text-slate-900">{title}</div>
          <div className="text-[11px] font-mono text-slate-500">
            {t('Printed:', 'تاريخ الطباعة:')} {today}
          </div>
        </div>
      </div>
    </div>
  );
}
