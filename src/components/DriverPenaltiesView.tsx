import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Download, Plus, Printer, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { openExcelImport } from '../utils/excelImportEvent';
import { openPrintPreview } from '../utils/printPreview';
import type { DriverPenalty, DriverPenaltyStatus } from '../types/domain';
import { exportToCsv, formatDateDisplay, formatSARInt, makeSafeId } from '../utils/formatters';
import {
  trCarType,
  trCurrency,
  trDriverPenaltyStatus,
  trDriverStatus,
  trPenaltyType,
} from '../utils/i18n';
import { Modal } from './Modal';

export function DriverPenaltiesView() {
  const { isAr, t } = useLanguage();
  const { drivers, driverPenalties, saveDriverPenalty, deleteDriverPenalty } = useWorkspace();
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [adding, setAdding] = useState<DriverPenalty | null>(null);

  const summaryRows = useMemo(() => {
    return drivers
      .filter((d) => d.iqamaNo) // drivers with formal penalty sheets
      .map((d) => {
        const list = driverPenalties.filter((p) => p.driverId === d.id);
        const total = list.reduce((a, p) => a + p.amount, 0);
        const deducted = list.filter((p) => p.status === 'Deducted').reduce((a, p) => a + p.amount, 0);
        const waived = list.filter((p) => p.status === 'Waived').reduce((a, p) => a + p.amount, 0);
        const outstanding = list.filter((p) => p.status === 'Outstanding').reduce((a, p) => a + p.amount, 0);
        return { driver: d, count: list.length, total, deducted, waived, outstanding, list };
      })
      .sort((a, b) => b.outstanding - a.outstanding || b.total - a.total);
  }, [drivers, driverPenalties]);

  const grandTotals = useMemo(
    () =>
      summaryRows.reduce(
        (acc, r) => ({
          count: acc.count + r.count,
          total: acc.total + r.total,
          deducted: acc.deducted + r.deducted,
          waived: acc.waived + r.waived,
          outstanding: acc.outstanding + r.outstanding,
        }),
        { count: 0, total: 0, deducted: 0, waived: 0, outstanding: 0 }
      ),
    [summaryRows]
  );

  const selected = useMemo(
    () => summaryRows.find((r) => r.driver.id === selectedDriverId) ?? null,
    [summaryRows, selectedDriverId]
  );

  const openAdd = (driverId?: string) => {
    const target = drivers.find((d) => d.id === (driverId ?? selectedDriverId)) ?? drivers[0];
    setAdding({
      id: makeSafeId('dpen'),
      driverId: target?.id ?? '',
      driverName: target?.nameEn ?? '',
      date: new Date().toISOString().slice(0, 10),
      time: '',
      penaltyType: 'Late',
      remarks: '',
      amount: 200,
      status: 'Outstanding',
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding || !adding.driverId) return;
    await saveDriverPenalty(adding, true);
    setAdding(null);
  };

  const updateStatus = async (p: DriverPenalty, status: DriverPenaltyStatus) => {
    await saveDriverPenalty({ ...p, status }, false);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-driver-penalties',
      ['Driver', 'Date', 'Penalty Type', 'Remarks', 'Amount (SAR)', 'Status'],
      driverPenalties.map((p) => [p.driverName, p.date, p.penaltyType, p.remarks, p.amount, p.status])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {selected
              ? t(
                  `${selected.driver.nameEn} — Penalty Record`,
                  `${selected.driver.nameAr || selected.driver.nameEn} — سجل المخالفات`
                )
              : t('Driver Penalties Summary', 'ملخص مخالفات السائقين')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr
              ? `${grandTotals.count} مخالفة مسجلة · ${formatSARInt(grandTotals.outstanding)} ${trCurrency(isAr)} مستحقة`
              : (
                <>
                  <span className="font-arabic">ملخص مخالفات السائقين</span> · {grandTotals.count} total penalties · {formatSARInt(grandTotals.outstanding)} SAR outstanding
                </>
              )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {selected && (
            <button
              type="button"
              onClick={() => setSelectedDriverId(null)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {isAr ? <ArrowRight className="w-3.5 h-3.5" /> : <ArrowLeft className="w-3.5 h-3.5" />}
              {t('All Drivers', 'جميع السائقين')}
            </button>
          )}
          <button
            type="button"
            onClick={openPrintPreview}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap no-print"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('Print', 'طباعة')}
          </button>
          <button
            type="button"
            onClick={() => openExcelImport('driver-penalties')}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#A17A28] bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap no-print"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('Import Excel', 'استيراد إكسل')}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap no-print"
          >
            <Download className="w-3.5 h-3.5" />
            {t('Export CSV', 'تصدير CSV')}
          </button>
          <button
            type="button"
            onClick={() => openAdd(selected?.driver.id)}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap no-print"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Add Penalty', 'إضافة مخالفة')}
          </button>
        </div>
      </div>

      {/* Totals strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Total Penalties', 'إجمالي المخالفات')}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{selected ? selected.count : grandTotals.count}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Total Amount (SAR)', `إجمالي المبلغ (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">
            {formatSARInt(selected ? selected.total : grandTotals.total)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Deducted / Waived', 'مخصومة / معفاة')}</p>
          <p className="text-xl font-semibold font-mono text-emerald-700 mt-1">
            {formatSARInt(selected ? selected.deducted + selected.waived : grandTotals.deducted + grandTotals.waived)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Outstanding (SAR)', `المستحقة (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-red-700 mt-1">
            {formatSARInt(selected ? selected.outstanding : grandTotals.outstanding)}
          </p>
        </div>
      </div>

      {!selected ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">#</th>
                  <th className="py-2.5 px-4 font-medium">{t('Driver Name', 'اسم السائق')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Vehicle / Plate', 'المركبة / اللوحة')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Status', 'الحالة')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Count', 'العدد')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Total (SAR)', `الإجمالي (${trCurrency(isAr)})`)}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Deducted', 'المخصومة')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Waived', 'المعفاة')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Outstanding', 'المستحقة')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summaryRows.map((row, idx) => (
                  <tr
                    key={row.driver.id}
                    onClick={() => setSelectedDriverId(row.driver.id)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900 underline decoration-slate-300 underline-offset-2">
                        {isAr && row.driver.nameAr ? row.driver.nameAr : row.driver.nameEn}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">{row.driver.iqamaNo}</div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {row.driver.carType ? trCarType(row.driver.carType, isAr) : '—'} · <span className="font-mono">{row.driver.plateNo || '—'}</span>
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <span
                        className={
                          row.driver.status === 'Current'
                            ? 'text-emerald-700'
                            : row.driver.status === 'Left'
                              ? 'text-amber-700'
                              : 'text-red-700 font-medium'
                        }
                      >
                        {trDriverStatus(row.driver.status, isAr)}
                        {row.driver.leftDate ? ` (${formatDateDisplay(row.driver.leftDate)})` : ''}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs">{row.count}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-800">{formatSARInt(row.total)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-emerald-700">{formatSARInt(row.deducted)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500">{formatSARInt(row.waived)}</td>
                    <td className={`py-2.5 px-4 text-right font-mono text-xs font-semibold ${row.outstanding > 0 ? 'text-red-700' : 'text-slate-400'}`}>
                      {formatSARInt(row.outstanding)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200 font-mono text-xs font-semibold text-slate-900">
                <tr>
                  <td colSpan={4} className="py-2.5 px-4 font-sans">{t('TOTAL', 'الإجمالي')}</td>
                  <td className="py-2.5 px-4 text-right">{grandTotals.count}</td>
                  <td className="py-2.5 px-4 text-right">{formatSARInt(grandTotals.total)}</td>
                  <td className="py-2.5 px-4 text-right text-emerald-700">{formatSARInt(grandTotals.deducted)}</td>
                  <td className="py-2.5 px-4 text-right">{formatSARInt(grandTotals.waived)}</td>
                  <td className="py-2.5 px-4 text-right text-red-700">{formatSARInt(grandTotals.outstanding)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
            <span>{t('Iqama', 'الإقامة')}: <strong className="font-mono text-slate-900">{selected.driver.iqamaNo}</strong></span>
            <span>{t('Mobile', 'الجوال')}: <strong className="font-mono text-slate-900">{selected.driver.mobile || t('Missing', 'غير مسجل')}</strong></span>
            <span>{t('Vehicle', 'المركبة')}: <strong className="text-slate-900">{selected.driver.carType ? trCarType(selected.driver.carType, isAr) : '—'} · {selected.driver.plateNo || '—'}</strong></span>
            <span>
              {t('Status', 'الحالة')}:{' '}
              <strong
                className={
                  selected.driver.status === 'Current'
                    ? 'text-emerald-700'
                    : selected.driver.status === 'Left'
                      ? 'text-amber-700'
                      : 'text-red-700'
                }
              >
                {trDriverStatus(selected.driver.status, isAr)}
              </strong>
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-white text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">#</th>
                  <th className="py-2.5 px-4 font-medium">{t('Date', 'التاريخ')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Penalty Type', 'نوع المخالفة')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Remarks', 'ملاحظات')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Amount (SAR)', `المبلغ (${trCurrency(isAr)})`)}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Status', 'الحالة')}</th>
                  <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selected.list.map((p, i) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{i + 1}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{formatDateDisplay(p.date)}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{trPenaltyType(p.penaltyType, isAr)}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 max-w-md">{p.remarks}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900">
                      {formatSARInt(p.amount)}
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        value={p.status}
                        onChange={(e) => updateStatus(p, e.target.value as DriverPenaltyStatus)}
                        className={`text-xs font-medium bg-transparent border border-slate-200 rounded-md px-2 py-1 cursor-pointer ${
                          p.status === 'Deducted'
                            ? 'text-emerald-700'
                            : p.status === 'Waived'
                              ? 'text-slate-500'
                              : 'text-red-700'
                        }`}
                      >
                        <option value="Outstanding">{trDriverPenaltyStatus('Outstanding', isAr)}</option>
                        <option value="Deducted">{trDriverPenaltyStatus('Deducted', isAr)}</option>
                        <option value="Waived">{trDriverPenaltyStatus('Waived', isAr)}</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-right no-print">
                      <button
                        type="button"
                        onClick={() => deleteDriverPenalty(p.id)}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                        title={t('Delete penalty', 'حذف المخالفة')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
                {selected.list.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                      {t(
                        `No penalties recorded for ${selected.driver.nameEn}.`,
                        `لا توجد مخالفات مسجلة للسائق ${selected.driver.nameAr || selected.driver.nameEn}.`
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(adding)}
        onClose={() => setAdding(null)}
        title={t('Add Driver Penalty', 'إضافة مخالفة سائق')}
        subtitle={t('Automatically updates the driver summary and outstanding totals.', 'يُحدّث ملخص السائق وإجمالي المستحقات تلقائياً.')}
        maxWidth="lg"
      >
        {adding && (
          <form onSubmit={handleCreate} className="space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Driver *', 'السائق *')}</span>
              <select
                required
                value={adding.driverId}
                onChange={(e) => {
                  const drv = drivers.find((d) => d.id === e.target.value);
                  setAdding({ ...adding, driverId: e.target.value, driverName: drv?.nameEn ?? '' });
                }}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isAr && d.nameAr ? d.nameAr : d.nameEn} {d.plateNo ? `— ${d.plateNo}` : ''}
                  </option>
                ))}
              </select>
            </label>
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
                <span className="text-xs font-medium text-slate-700">{t('Penalty Type *', 'نوع المخالفة *')}</span>
                <select
                  value={adding.penaltyType}
                  onChange={(e) => setAdding({ ...adding, penaltyType: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Extra Diesel">{trPenaltyType('Extra Diesel', isAr)}</option>
                  <option value="Vehicle Damage">{trPenaltyType('Vehicle Damage', isAr)}</option>
                  <option value="Late">{trPenaltyType('Late', isAr)}</option>
                  <option value="Misconduct">{trPenaltyType('Misconduct', isAr)}</option>
                  <option value="Other">{trPenaltyType('Other', isAr)}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Amount (SAR) *', `المبلغ (${trCurrency(isAr)}) *`)}</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={adding.amount}
                  onChange={(e) => setAdding({ ...adding, amount: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Status', 'الحالة')}</span>
                <select
                  value={adding.status}
                  onChange={(e) => setAdding({ ...adding, status: e.target.value as DriverPenaltyStatus })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Outstanding">{trDriverPenaltyStatus('Outstanding', isAr)}</option>
                  <option value="Deducted">{trDriverPenaltyStatus('Deducted', isAr)}</option>
                  <option value="Waived">{trDriverPenaltyStatus('Waived', isAr)}</option>
                </select>
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Remarks', 'ملاحظات')}</span>
              <textarea
                rows={2}
                value={adding.remarks ?? ''}
                onChange={(e) => setAdding({ ...adding, remarks: e.target.value })}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAdding(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {t('Save Penalty', 'حفظ المخالفة')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
