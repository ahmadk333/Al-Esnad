import React, { useEffect, useMemo, useState } from 'react';
import { Download, Plus, Printer, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { openExcelImport } from '../utils/excelImportEvent';
import { openPrintPreview } from '../utils/printPreview';
import type { PaymentMethod, Voucher, VoucherSource } from '../types/domain';
import {
  amountToArabicWords,
  amountToEnglishWords,
  exportToCsv,
  formatDateDisplay,
  formatSAR,
  makeSafeId,
} from '../utils/formatters';
import { trCurrency, trPaymentMethod, trVoucherSource } from '../utils/i18n';
import { BrandLogo } from './BrandLogo';
import { Modal } from './Modal';

export function FinanceView() {
  const { isAr, t } = useLanguage();
  const { vouchers, settings, saveVoucher, deleteVoucher } = useWorkspace();
  const [tab, setTab] = useState<'all' | 'Exchange Order' | 'Monthly Cash'>('all');
  const [previewVoucher, setPreviewVoucher] = useState<Voucher | null>(null);
  const [adding, setAdding] = useState<Voucher | null>(null);

  useEffect(() => {
    if (!previewVoucher) return;
    document.body.classList.add('printing-modal');
    return () => {
      document.body.classList.remove('printing-modal');
    };
  }, [previewVoucher]);

  const filtered = useMemo(
    () => (tab === 'all' ? vouchers : vouchers.filter((v) => v.source === tab)),
    [vouchers, tab]
  );

  const totalCashGiven = useMemo(
    () => filtered.reduce((acc, v) => acc + v.amount, 0),
    [filtered]
  );

  const dailyTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of filtered) {
      map.set(v.date, (map.get(v.date) ?? 0) + v.amount);
    }
    return map;
  }, [filtered]);

  const openAdd = () => {
    const nextNum = String(452 + vouchers.length).padStart(5, '0');
    setAdding({
      id: makeSafeId('vch'),
      voucherNo: nextNum,
      date: new Date().toISOString().slice(0, 10),
      monthKey: '2026-12',
      paidToEn: '',
      paidToAr: '',
      descriptionEn: 'Salary',
      descriptionAr: 'راتب',
      invoiceNo: '',
      paymentMethod: 'Cash',
      amount: 1000,
      preparedBy: 'General Manager - المدير العام',
      source: 'Exchange Order',
      notes: '',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding || !adding.paidToEn.trim()) return;
    await saveVoucher(
      { ...adding, monthKey: adding.date.slice(0, 7) || '2026-12' },
      true
    );
    setAdding(null);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-vouchers-cash',
      ['Date', 'Voucher No', 'Paid To (EN)', 'Paid To (AR)', 'Description', 'Invoice No', 'Method', 'Amount (SAR)', 'Source', 'Notes'],
      filtered.map((v) => [
        v.date,
        v.voucherNo,
        v.paidToEn,
        v.paidToAr,
        v.descriptionEn,
        v.invoiceNo,
        v.paymentMethod,
        v.amount,
        v.source,
        v.notes,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {t('Cash & Exchange Orders', 'النقد وأوامر الصرف')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr
              ? 'أمر صرف وكشف النقد الشهري · سندات صرف رسمية ثنائية اللغة مع التفقيط التلقائي'
              : (
                <>
                  <span className="font-arabic">أمر صرف / كشف النقد الشهري</span> · Bilingual printable vouchers with automatic English &amp; Arabic words
                </>
              )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openPrintPreview}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('Print', 'طباعة')}
          </button>
          <button
            type="button"
            onClick={() => openExcelImport('vouchers')}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#A17A28] bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('Import Excel', 'استيراد إكسل')}
          </button>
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
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('New Exchange Order', 'أمر صرف جديد')}
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 hide-when-modal-print">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Number of Payments', 'عدد المدفوعات')}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{filtered.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Total Cash Given (SAR)', `إجمالي النقد المصروف (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{formatSAR(totalCashGiven)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Unique Payment Days', 'عدد أيام الصرف')}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{dailyTotals.size}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg no-print">
        {(['all', 'Exchange Order', 'Monthly Cash'] as const).map((tabKey) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setTab(tabKey)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              tab === tabKey ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tabKey === 'all' ? t('All Entries', 'جميع القيود') : trVoucherSource(tabKey, isAr)}
          </button>
        ))}
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden hide-when-modal-print">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">{t('Voucher No', 'رقم السند')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Date', 'التاريخ')}</th>
                <th className="py-2.5 px-4 font-medium">
                  {isAr ? 'أصرفوا إلى' : (<>Paid To / <span className="font-arabic">أصرفوا إلى</span></>)}
                </th>
                <th className="py-2.5 px-4 font-medium">{t('Description', 'التفاصيل')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Invoice', 'الفاتورة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Method', 'طريقة الصرف')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Amount (SAR)', `المبلغ (${trCurrency(isAr)})`)}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Day Total', 'إجمالي اليوم')}</th>
                <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((v) => (
                <tr key={v.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900">{v.voucherNo}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{formatDateDisplay(v.date)}</td>
                  <td className="py-2.5 px-4">
                    {isAr && v.paidToAr ? (
                      <>
                        <div className="font-medium text-slate-900 font-arabic">{v.paidToAr}</div>
                        <div className="text-xs text-slate-500">{v.paidToEn}</div>
                      </>
                    ) : (
                      <>
                        <div className="font-medium text-slate-900">{v.paidToEn}</div>
                        {v.paidToAr && <div className="text-xs text-slate-500 font-arabic" dir="rtl">{v.paidToAr}</div>}
                      </>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">
                    {isAr && v.descriptionAr ? (
                      <>
                        <div className="font-arabic">{v.descriptionAr}</div>
                        <div className="text-slate-400">{v.descriptionEn}</div>
                      </>
                    ) : (
                      <>
                        <div>{v.descriptionEn}</div>
                        {v.descriptionAr && <div className="text-slate-400 font-arabic">{v.descriptionAr}</div>}
                      </>
                    )}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{v.invoiceNo || '—'}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">{trPaymentMethod(v.paymentMethod, isAr)}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900">{formatSAR(v.amount)}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500">{formatSAR(dailyTotals.get(v.date) ?? 0)}</td>
                  <td className="py-2.5 px-4 text-right no-print">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewVoucher(v)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        title={t('Open Printable Exchange Order', 'عرض أمر الصرف للطباعة')}
                      >
                        <Printer className="w-3 h-3" />
                        {t('Voucher', 'السند')}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteVoucher(v.id)}
                        className="p-1.5 text-slate-400 hover:text-red-700 rounded-md cursor-pointer"
                        title={t('Delete voucher', 'حذف السند')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-amber-50/50 border-t border-slate-200 font-mono text-xs font-semibold text-slate-900">
              <tr>
                <td colSpan={6} className="py-2.5 px-4 font-sans">
                  {t(`Total (${filtered.length} entries)`, `الإجمالي (${filtered.length} قيد)`)}
                </td>
                <td className="py-2.5 px-4 text-right">{formatSAR(totalCashGiven)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Printable Official Bilingual Exchange Order Modal */}
      {previewVoucher && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 print-modal-root"
          onClick={() => setPreviewVoucher(null)}
        >
          <div
            className="bg-white w-full max-w-3xl rounded-xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto print-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-3 bg-slate-50 border-b border-slate-200 no-print">
              <span className="text-xs font-medium text-slate-600">
                {t(
                  `Official Exchange Order · Voucher #${previewVoucher.voucherNo}`,
                  `أمر صرف رسمي · سند رقم ${previewVoucher.voucherNo}`
                )}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openPrintPreview}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('Print / Save PDF', 'طباعة / حفظ PDF')}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewVoucher(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  {t('Close', 'إغلاق')}
                </button>
              </div>
            </div>

            <div className="p-8 space-y-5">
              {/* Official Header: Company & Logo left, Exchange Order title right */}
              <div className="flex items-start justify-between border-b-2 app-accent-border pb-4 gap-4">
                <div className="space-y-1">
                  <BrandLogo logoUrl={settings.logoUrl} className="h-11 w-auto object-contain mb-1" />
                  <div className="text-base font-bold text-slate-900 font-arabic">{settings.companyNameAr}</div>
                  <div className="text-xs font-semibold tracking-wide app-accent-text">{settings.companyNameEn}</div>
                  <div className="text-[11px] text-slate-500">
                    Finance Department | <span className="font-arabic">الإدارة المالية</span>
                    {settings.vatNo ? ` · VAT ${settings.vatNo}` : ''}
                  </div>
                </div>
                <div className="text-right shrink-0 space-y-0.5">
                  <div className="text-xl font-bold text-slate-900 font-arabic">أمر صرف</div>
                  <div className="text-base font-bold tracking-wide text-slate-900">EXCHANGE ORDER</div>
                  <div className="text-xs font-mono font-semibold app-accent-text pt-1">
                    Voucher #{previewVoucher.voucherNo}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Date: {formatDateDisplay(previewVoucher.date)}
                  </div>
                </div>
              </div>

              {/* Metadata grid */}
              <table className="w-full text-sm border border-slate-300 border-collapse">
                <tbody>
                  <tr className="border-b border-slate-300">
                    <td className="bg-[#F7F2E7] px-4 py-2.5 text-xs font-semibold text-slate-700 w-36 border-r border-slate-300">
                      Voucher No<div className="font-arabic font-normal">الرقم</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 border-r border-slate-300">
                      {previewVoucher.voucherNo}
                    </td>
                    <td className="bg-[#F7F2E7] px-4 py-2.5 text-xs font-semibold text-slate-700 w-28 border-r border-slate-300">
                      Date<div className="font-arabic font-normal">التاريخ</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-900">{formatDateDisplay(previewVoucher.date)}</td>
                  </tr>
                  <tr className="border-b border-slate-300">
                    <td className="bg-[#F7F2E7] px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-300">
                      Paid To<div className="font-arabic font-normal">أصرفوا إلى</div>
                    </td>
                    <td colSpan={3} className="px-4 py-2.5 font-semibold text-slate-900">
                      {previewVoucher.paidToEn}{' '}
                      {previewVoucher.paidToAr && <span className="font-arabic text-slate-600 ml-3">{previewVoucher.paidToAr}</span>}
                    </td>
                  </tr>
                  <tr>
                    <td className="bg-[#F7F2E7] px-4 py-2.5 text-xs font-semibold text-slate-700 border-r border-slate-300">
                      Amount in Words<div className="font-arabic font-normal">مبلغ وقدره</div>
                    </td>
                    <td colSpan={3} className="px-4 py-2.5 text-center">
                      <div className="font-arabic font-semibold text-slate-900">{amountToArabicWords(previewVoucher.amount)}</div>
                      <div className="text-xs font-semibold text-slate-700 mt-0.5">{amountToEnglishWords(previewVoucher.amount)}</div>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Line item */}
              <table className="w-full text-sm border border-slate-300 border-collapse">
                <thead className="bg-[#1E2430] text-white text-xs">
                  <tr>
                    <th className="py-2 px-4 text-left border-r border-slate-600">Description / <span className="font-arabic">التفاصيل</span></th>
                    <th className="py-2 px-4 text-center border-r border-slate-600">Invoice No / <span className="font-arabic">فاتورة</span></th>
                    <th className="py-2 px-4 text-center border-r border-slate-600">Method / <span className="font-arabic">طريقة الصرف</span></th>
                    <th className="py-2 px-4 text-right">Amount (SAR)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-3 px-4 border-r border-slate-300">
                      {previewVoucher.descriptionEn} {previewVoucher.descriptionAr && <span className="font-arabic text-slate-600">- {previewVoucher.descriptionAr}</span>}
                    </td>
                    <td className="py-3 px-4 text-center font-mono border-r border-slate-300">{previewVoucher.invoiceNo || '—'}</td>
                    <td className="py-3 px-4 text-center border-r border-slate-300">
                      {previewVoucher.paymentMethod === 'Cash' ? 'Cash - نقداً' : previewVoucher.paymentMethod}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">{formatSAR(previewVoucher.amount)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Amount Summary Box positioned cleanly down below payment line item */}
              <div className="flex flex-col sm:flex-row sm:items-stretch justify-between gap-4">
                <div className="flex-1 border border-slate-300 text-xs">
                  <div className="flex border-b border-slate-300">
                    <div className="bg-[#F7F2E7] px-4 py-2 font-semibold w-40 border-r border-slate-300 shrink-0">Notes / <span className="font-arabic">ملاحظات</span></div>
                    <div className="px-4 py-2 text-slate-700">{previewVoucher.notes || '—'}</div>
                  </div>
                  <div className="flex">
                    <div className="bg-[#F7F2E7] px-4 py-2 font-semibold w-40 border-r border-slate-300 shrink-0">Prepared by / <span className="font-arabic">معد أمر الصرف</span></div>
                    <div className="px-4 py-2 font-medium text-slate-900">{previewVoucher.preparedBy || 'General Manager - المدير العام'}</div>
                  </div>
                </div>
                <div className="bg-[#F7F2E7] border-2 app-accent-border rounded-lg px-6 py-3 flex flex-col items-center justify-center shrink-0 min-w-[200px]">
                  <div className="text-[11px] font-semibold text-slate-600">
                    Total Amount / <span className="font-arabic">إجمالي المبلغ</span>
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900 mt-0.5">
                    {formatSAR(previewVoucher.amount)} <span className="text-xs font-medium text-slate-600">SAR</span>
                  </div>
                </div>
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-3 gap-8 pt-10 text-center text-xs text-slate-700">
                <div className="border-t border-slate-500 pt-2">
                  <div className="font-arabic font-semibold">المحاسب</div>
                  <div>Accountant</div>
                </div>
                <div className="border-t border-slate-500 pt-2">
                  <div className="font-arabic font-semibold">المستلم</div>
                  <div>Recipient</div>
                </div>
                <div className="border-t border-slate-500 pt-2">
                  <div className="font-arabic font-semibold">المدير العام</div>
                  <div>General Manager</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Voucher Modal */}
      <Modal
        open={Boolean(adding)}
        onClose={() => setAdding(null)}
        title={t('Create Exchange Order', 'إنشاء أمر صرف جديد')}
        maxWidth="xl"
      >
        {adding && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Voucher No *', 'رقم السند *')}</span>
                <input
                  required
                  value={adding.voucherNo}
                  onChange={(e) => setAdding({ ...adding, voucherNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Date *', 'التاريخ *')}</span>
                <input
                  type="date"
                  required
                  value={adding.date}
                  onChange={(e) => setAdding({ ...adding, date: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Paid To (English) *', 'أصرفوا إلى (إنجليزي) *')}</span>
                <input
                  required
                  value={adding.paidToEn}
                  onChange={(e) => setAdding({ ...adding, paidToEn: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Paid To (Arabic)', 'أصرفوا إلى (عربي)')}</span>
                <input
                  dir="rtl"
                  value={adding.paidToAr ?? ''}
                  onChange={(e) => setAdding({ ...adding, paidToAr: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Description (English) *', 'التفاصيل (إنجليزي) *')}</span>
                <input
                  required
                  value={adding.descriptionEn}
                  onChange={(e) => setAdding({ ...adding, descriptionEn: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Description (Arabic)', 'التفاصيل (عربي)')}</span>
                <input
                  dir="rtl"
                  value={adding.descriptionAr ?? ''}
                  onChange={(e) => setAdding({ ...adding, descriptionAr: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Amount (SAR) *', `المبلغ (${trCurrency(isAr)}) *`)}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={adding.amount}
                  onChange={(e) => setAdding({ ...adding, amount: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Invoice No', 'رقم الفاتورة')}</span>
                <input
                  value={adding.invoiceNo ?? ''}
                  onChange={(e) => setAdding({ ...adding, invoiceNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Payment Method', 'طريقة الصرف')}</span>
                <select
                  value={adding.paymentMethod}
                  onChange={(e) => setAdding({ ...adding, paymentMethod: e.target.value as PaymentMethod })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Cash">{trPaymentMethod('Cash', isAr)}</option>
                  <option value="Bank Transfer">{trPaymentMethod('Bank Transfer', isAr)}</option>
                  <option value="Cheque">{trPaymentMethod('Cheque', isAr)}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Source Ledger', 'السجل')}</span>
                <select
                  value={adding.source}
                  onChange={(e) => setAdding({ ...adding, source: e.target.value as VoucherSource })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Exchange Order">{trVoucherSource('Exchange Order', isAr)}</option>
                  <option value="Monthly Cash">{trVoucherSource('Monthly Cash', isAr)}</option>
                </select>
              </label>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 space-y-1">
              <div className="font-arabic">{amountToArabicWords(adding.amount)}</div>
              <div>{amountToEnglishWords(adding.amount)}</div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAdding(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {t('Save Exchange Order', 'حفظ أمر الصرف')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
