import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Quotation } from '../types/domain';
import { exportToCsv, formatDateDisplay, formatSAR } from '../utils/formatters';
import { trBranch, trCarType, trCity, trCurrency } from '../utils/i18n';
import { openPrintPreview } from '../utils/printPreview';
import { BrandLogo } from './BrandLogo';

export function QuotationsView() {
  const { isAr, t } = useLanguage();
  const { quotations, settings, saveQuotation } = useWorkspace();
  const [activeId, setActiveId] = useState<string>(quotations[0]?.id ?? '');

  const activeQuote: Quotation | undefined = quotations.find((q) => q.id === activeId) ?? quotations[0];

  const handleUnitRateApply = async (rate: number) => {
    if (!activeQuote) return;
    const safe = Number.isFinite(rate) && rate >= 0 ? rate : 0;
    const updated: Quotation = {
      ...activeQuote,
      unitRate: safe,
      items: activeQuote.items.map((it) => ({ ...it, rate: safe })),
    };
    await saveQuotation(updated, false);
  };

  const handleItemUpdate = async (itemId: string, field: 'destination' | 'rate', value: string | number) => {
    if (!activeQuote) return;
    const updated: Quotation = {
      ...activeQuote,
      items: activeQuote.items.map((it) =>
        it.id === itemId
          ? { ...it, [field]: field === 'rate' ? Math.max(0, Number(value) || 0) : String(value) }
          : it
      ),
    };
    await saveQuotation(updated, false);
  };

  const handleExport = () => {
    if (!activeQuote) return;
    exportToCsv(
      `al-esnad-quotation-${activeQuote.customerName.toLowerCase()}`,
      ['S.No', 'Type', 'Mark', 'Plate No', 'From', 'To', 'Rate (SAR)'],
      activeQuote.items.map((it) => [it.serialNo, it.vehicleType, it.make, it.plateNo, it.origin, it.destination, it.rate])
    );
  };

  if (!activeQuote) {
    return <div className="p-8 text-sm text-slate-500">{t('No quotations available.', 'لا توجد عروض أسعار متاحة.')}</div>;
  }

  const grandTotal = activeQuote.items.reduce((acc, it) => acc + (it.rate || 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Quotations', 'عروض الأسعار')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {t(
              'Quotation Cars Transportation · Samarh (22 Dyna) & SixT (11 Hyundai) · Editable rates & print view',
              'عروض أسعار نقل السيارات · سمر (22 دينا) وسيكست (11 هيونداي) · أسعار قابلة للتعديل والطباعة'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t('Export CSV', 'تصدير CSV')}
          </button>
          <button
            type="button"
            onClick={openPrintPreview}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('Print Quotation', 'طباعة عرض السعر')}
          </button>
        </div>
      </div>

      {/* Quotation Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {quotations.map((q) => (
            <button
              key={q.id}
              type="button"
              onClick={() => setActiveId(q.id)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                activeQuote.id === q.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {q.customerName} ({t(`${q.items.length} units`, `${q.items.length} سيارة`)})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label className="text-slate-600">
            {t('Apply rate to all (SAR):', `تطبيق سعر موحد للكل (${trCurrency(isAr)}):`)}
          </label>
          <input
            type="number"
            min={0}
            defaultValue={activeQuote.unitRate}
            key={activeQuote.id}
            onBlur={(e) => handleUnitRateApply(Number(e.target.value) || 0)}
            className="w-28 px-2.5 py-1.5 font-mono text-xs bg-white border border-slate-200 rounded-lg"
          />
        </div>
      </div>

      {/* Printable Official Quotation Sheet */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden print-sheet">
        <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1">
            <BrandLogo logoUrl={settings.logoUrl} className="h-11 w-auto object-contain mb-1" />
            <div className="text-lg font-bold text-slate-900 font-arabic">{settings.companyNameAr}</div>
            <div className="text-sm font-semibold app-accent-text tracking-wide">{settings.companyNameEn}</div>
            <div className="text-xs text-slate-500 mt-2">
              {t('To', 'إلى')}: <strong className="text-slate-900">{activeQuote.addressedTo || activeQuote.customerName}</strong> · {t('Branch', 'الفرع')}: {trBranch(activeQuote.branch, isAr)}
            </div>
          </div>
          <div className="text-left sm:text-right text-xs space-y-1 text-slate-600">
            <div>{t('Ref', 'المرجع')}: <strong className="font-mono text-slate-900">{activeQuote.refNo || '—'}</strong></div>
            <div>{t('Date', 'التاريخ')}: <strong className="font-mono text-slate-900">{formatDateDisplay(activeQuote.quoteDate)}</strong></div>
            <div>{t('Customer', 'العميل')}: <strong className="text-slate-900">{activeQuote.customerName}</strong></div>
            <div>{t('Total Units', 'إجمالي المركبات')}: <strong className="font-mono text-slate-900">{activeQuote.items.length}</strong></div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-900 text-white text-xs">
              <tr>
                <th className="py-2.5 px-4 font-medium w-16">{t('S.No', 'م')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Type', 'النوع')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Make', 'الماركة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Plate No', 'رقم اللوحة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('From', 'من')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Destination', 'الوجهة')}</th>
                <th className="py-2.5 px-4 font-medium text-right w-36">{t('Rate (SAR)', `السعر (${trCurrency(isAr)})`)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeQuote.items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="py-2 px-4 font-mono text-xs text-slate-400">{item.serialNo}</td>
                  <td className="py-2 px-4 text-xs text-slate-700">{trCarType(item.vehicleType, isAr)}</td>
                  <td className="py-2 px-4 text-xs font-medium text-slate-900">{item.make}</td>
                  <td className="py-2 px-4 font-mono text-xs font-semibold text-slate-900">{item.plateNo}</td>
                  <td className="py-2 px-4 text-xs text-slate-600">{trCity(item.origin || 'Jeddah', isAr)}</td>
                  <td className="py-1.5 px-4">
                    <input
                      type="text"
                      defaultValue={item.destination ?? ''}
                      placeholder={t('Set city...', 'حدد المدينة...')}
                      onBlur={(e) => {
                        if (e.target.value !== (item.destination ?? '')) {
                          void handleItemUpdate(item.id, 'destination', e.target.value);
                        }
                      }}
                      className="w-36 px-2 py-1 text-xs border border-transparent hover:border-slate-200 focus:border-slate-400 rounded bg-transparent focus:bg-white focus:outline-none"
                    />
                  </td>
                  <td className="py-1.5 px-4 text-right">
                    <input
                      type="number"
                      min={0}
                      defaultValue={item.rate}
                      key={`${item.id}-${item.rate}`}
                      onBlur={(e) => {
                        const num = Number(e.target.value) || 0;
                        if (num !== item.rate) {
                          void handleItemUpdate(item.id, 'rate', num);
                        }
                      }}
                      className="w-28 px-2 py-1 text-xs font-mono text-right border border-transparent hover:border-slate-200 focus:border-slate-400 rounded bg-transparent focus:bg-white focus:outline-none"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-amber-50/50 border-t border-slate-200 text-xs font-semibold text-slate-900">
              <tr>
                <td colSpan={6} className="py-3 px-4">
                  {t(`Total Quotation (${activeQuote.items.length} vehicles)`, `إجمالي عرض السعر (${activeQuote.items.length} مركبة)`)}
                </td>
                <td className="py-3 px-4 text-right font-mono text-sm">
                  {formatSAR(grandTotal)} {trCurrency(isAr)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
