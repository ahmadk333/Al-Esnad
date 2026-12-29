import React, { useState } from 'react';
import { Check, Download, Plus, Printer, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { FleetIssue } from '../types/domain';
import { openExcelImport } from '../utils/excelImportEvent';
import { exportToCsv, formatDateDisplay, formatSARInt, makeSafeId } from '../utils/formatters';
import { trCarType, trCurrency, trIssueStatus, trIssueText } from '../utils/i18n';
import { openPrintPreview } from '../utils/printPreview';
import { Modal } from './Modal';

export function FleetIssuesView() {
  const { fleetIssues, saveFleetIssue, deleteFleetIssue } = useWorkspace();
  const { isAr, t } = useLanguage();
  const sar = trCurrency(isAr);
  const [adding, setAdding] = useState<FleetIssue | null>(null);

  const openCount = fleetIssues.filter((i) => i.status === 'Open').length;

  const openAdd = () => {
    setAdding({
      id: makeSafeId('iss'),
      date: new Date().toISOString().slice(0, 10),
      company: 'DAYIM',
      carType: 'Trailer',
      plateNo: '',
      issue: 'Offline',
      penaltyAmount: 0,
      status: 'Open',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding || !adding.plateNo.trim()) return;
    await saveFleetIssue(adding, true);
    setAdding(null);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-fleet-issues',
      ['Date', 'Company', 'Car Type', 'Plate No', 'Issue', 'Penalty (SAR)', 'Status'],
      fleetIssues.map((i) => [i.date, i.company, i.carType, i.plateNo, i.issue, i.penaltyAmount, i.status])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Fleet Issues & Offline Log', 'أعطال الأسطول وسجل التوقف')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr
              ? `متابعة توقفات العملاء (DAYIM وغيرها) · ${openCount} أعطال مفتوحة`
              : `Client downtime tracking (DAYIM & others) · ${openCount} open issues`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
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
            onClick={() => openExcelImport('fleet-issues')}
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
            {t('Log Issue', 'تسجيل عطل')}
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">#</th>
                <th className="py-2.5 px-4 font-medium">{t('Date', 'التاريخ')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Company', 'الشركة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Car Type', 'نوع المركبة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Plate No', 'رقم اللوحة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Issue / Remarks', 'العطل / ملاحظات')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{`${t('Penalty', 'الغرامة')} (${sar})`}</th>
                <th className="py-2.5 px-4 font-medium">{t('Status', 'الحالة')}</th>
                <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {fleetIssues.map((iss, idx) => (
                <tr key={iss.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{idx + 1}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{formatDateDisplay(iss.date)}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{iss.company}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{iss.carType ? trCarType(iss.carType, isAr) : '—'}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-900">{iss.plateNo}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{trIssueText(iss.issue, isAr)}</td>
                  <td className="py-2.5 px-4 text-right font-mono text-xs">{formatSARInt(iss.penaltyAmount)}</td>
                  <td className="py-2.5 px-4 text-xs font-medium">
                    <span className={iss.status === 'Open' ? 'text-amber-700' : 'text-emerald-700'}>
                      {trIssueStatus(iss.status, isAr)}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right no-print">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          saveFleetIssue({ ...iss, status: iss.status === 'Open' ? 'Resolved' : 'Open' }, false)
                        }
                        className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                        title={iss.status === 'Open' ? t('Mark Resolved', 'تحديد كمحلول') : t('Reopen', 'إعادة فتح')}
                      >
                        {iss.status === 'Open' ? <Check className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteFleetIssue(iss.id)}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                        title={t('Delete issue', 'حذف العطل')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {fleetIssues.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-slate-500">
                    {t('No fleet issues logged.', 'لا توجد أعطال مسجلة.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={Boolean(adding)} onClose={() => setAdding(null)} title={t('Log Fleet Issue', 'تسجيل عطل في الأسطول')} maxWidth="lg">
        {adding && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                <span className="text-xs font-medium text-slate-700">{t('Client Company *', 'الشركة العميلة *')}</span>
                <input
                  required
                  value={adding.company}
                  onChange={(e) => setAdding({ ...adding, company: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Car Type', 'نوع المركبة')}</span>
                <select
                  value={adding.carType ?? ''}
                  onChange={(e) => setAdding({ ...adding, carType: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Car Carrier">{trCarType('Car Carrier', isAr)}</option>
                  <option value="Trailer">{trCarType('Trailer', isAr)}</option>
                  <option value="Lowbed">{trCarType('Lowbed', isAr)}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Plate No *', 'رقم اللوحة *')}</span>
                <input
                  required
                  value={adding.plateNo}
                  onChange={(e) => setAdding({ ...adding, plateNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Issue / Remarks *', 'العطل / ملاحظات *')}</span>
                <input
                  required
                  value={adding.issue}
                  onChange={(e) => setAdding({ ...adding, issue: e.target.value })}
                  placeholder={t('Offline, Tyre Issue, Breakdown...', 'أوفلاين، مشكلة إطارات، عطل...')}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Penalty', 'الغرامة')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  value={adding.penaltyAmount}
                  onChange={(e) => setAdding({ ...adding, penaltyAmount: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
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
                {t('Save Issue', 'حفظ العطل')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
