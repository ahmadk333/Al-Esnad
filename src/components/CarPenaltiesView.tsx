import React, { useMemo, useState } from 'react';
import { Download, Plus, Printer, Search, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { CarPenalty, CarPenaltyStatus } from '../types/domain';
import { openExcelImport } from '../utils/excelImportEvent';
import { exportToCsv, formatDateDisplay, formatSARInt, makeSafeId } from '../utils/formatters';
import { trCarPenaltyStatus, trCurrency } from '../utils/i18n';
import { openPrintPreview } from '../utils/printPreview';
import { Modal } from './Modal';

export function CarPenaltiesView() {
  const { isAr, t } = useLanguage();
  const { carPenalties, saveCarPenalty, deleteCarPenalty } = useWorkspace();
  const [batchFilter, setBatchFilter] = useState<'All' | '2026-11-26' | '2026-12-10'>('All');
  const [plateFilter, setPlateFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | CarPenaltyStatus>('All');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState<CarPenalty | null>(null);
  const [viewMode, setViewMode] = useState<'rows' | 'by-plate'>('rows');

  const uniquePlates = useMemo(
    () => Array.from(new Set(carPenalties.map((c) => c.plateNo))).sort(),
    [carPenalties]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return carPenalties.filter((c) => {
      if (batchFilter !== 'All' && c.batchDate !== batchFilter) return false;
      if (plateFilter !== 'All' && c.plateNo !== plateFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.plateNo.toLowerCase().includes(q) ||
        (c.city ?? '').includes(q) ||
        (c.violationNo ?? '').toLowerCase().includes(q) ||
        (c.remarks ?? '').toLowerCase().includes(q) ||
        (c.mark ?? '').includes(q)
      );
    });
  }, [carPenalties, batchFilter, plateFilter, statusFilter, search]);

  const totals = useMemo(() => {
    const totalAmount = filtered.reduce((acc, c) => acc + c.amount, 0);
    const unpaidAmount = filtered.filter((c) => c.status === 'Unpaid').reduce((acc, c) => acc + c.amount, 0);
    const paidAmount = filtered.filter((c) => c.status === 'Paid').reduce((acc, c) => acc + c.amount, 0);
    return { count: filtered.length, totalAmount, unpaidAmount, paidAmount };
  }, [filtered]);

  const byPlate = useMemo(() => {
    const map = new Map<string, { plateNo: string; mark: string; count: number; total: number; unpaid: number }>();
    for (const c of filtered) {
      const cur = map.get(c.plateNo) ?? { plateNo: c.plateNo, mark: c.mark ?? '', count: 0, total: 0, unpaid: 0 };
      cur.count += 1;
      cur.total += c.amount;
      if (c.status === 'Unpaid') cur.unpaid += c.amount;
      map.set(c.plateNo, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filtered]);

  const openAdd = () => {
    setAdding({
      id: makeSafeId('vio'),
      batchDate: '2026-12-10',
      serialNo: carPenalties.length + 1,
      mark: 'رأس تريلا',
      plateNo: '',
      amount: 150,
      date: new Date().toISOString().slice(0, 10),
      time: '',
      city: 'الرياض',
      violationNo: '',
      remarks: '',
      status: 'Unpaid',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding || !adding.plateNo.trim()) return;
    await saveCarPenalty(adding, true);
    setAdding(null);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-traffic-violations',
      ['Batch Date', 'S.No', 'Mark', 'Plate No', 'Amount (SAR)', 'Date', 'Time', 'City', 'Violation No', 'Remarks', 'Status'],
      filtered.map((c) => [c.batchDate, c.serialNo, c.mark, c.plateNo, c.amount, c.date, c.time, c.city, c.violationNo, c.remarks, c.status])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Traffic Violations', 'مخالفات السيارات')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr
              ? `${carPenalties.length} مخالفة مجمعة من تقارير 26/11/2026 و 10/12/2026`
              : (
                <>
                  <span className="font-arabic">مخالفات السيارات</span> · {carPenalties.length} violations consolidated from 26/11/2026 and 10/12/2026 reports
                </>
              )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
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
            onClick={() => openExcelImport('car-penalties')}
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
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap no-print"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Add Violation', 'إضافة مخالفة')}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Matching Violations', 'المخالفات المطابقة')}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{totals.count}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Total Amount (SAR)', `إجمالي المبلغ (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{formatSARInt(totals.totalAmount)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Unpaid (SAR)', `غير مدفوعة (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-red-700 mt-1">{formatSARInt(totals.unpaidAmount)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Paid (SAR)', `مدفوعة (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-emerald-700 mt-1">{formatSARInt(totals.paidAmount)}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('rows')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'rows' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t('All Rows', 'جميع المخالفات')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('by-plate')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'by-plate' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {t('Summary by Plate', 'ملخص حسب اللوحة')}
            </button>
          </div>
          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value as 'All' | '2026-11-26' | '2026-12-10')}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="All">{t('All Batches', 'جميع التقارير')}</option>
            <option value="2026-11-26">{t('Batch 26/11/2026 (133)', 'دفعة 26/11/2026 (133)')}</option>
            <option value="2026-12-10">{t('Batch 10/12/2026 (87)', 'دفعة 10/12/2026 (87)')}</option>
          </select>
          <select
            value={plateFilter}
            onChange={(e) => setPlateFilter(e.target.value)}
            className="px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
          >
            <option value="All">{t('All Plates', 'جميع اللوحات')}</option>
            {uniquePlates.map((pl) => (
              <option key={pl} value={pl}>{pl}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'All' | CarPenaltyStatus)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="All">{t('All Statuses', 'جميع الحالات')}</option>
            <option value="Unpaid">{trCarPenaltyStatus('Unpaid', isAr)}</option>
            <option value="Paid">{trCarPenaltyStatus('Paid', isAr)}</option>
            <option value="Disputed">{trCarPenaltyStatus('Disputed', isAr)}</option>
          </select>
        </div>
        <div className="relative w-full lg:w-64">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
              isAr ? 'right-3' : 'left-3'
            }`}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search plate, city, violation #...', 'ابحث باللوحة أو المدينة أو رقم المخالفة...')}
            className={`w-full py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 ${
              isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
      </div>

      {viewMode === 'by-plate' ? (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">{t('Plate No', 'رقم اللوحة')}</th>
                  <th className="py-2.5 px-4 font-medium">
                    {isAr ? 'نوع المركبة' : (<>Vehicle Type / <span className="font-arabic">النوع</span></>)}
                  </th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Violations', 'المخالفات')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Total (SAR)', `الإجمالي (${trCurrency(isAr)})`)}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Unpaid (SAR)', `غير مدفوعة (${trCurrency(isAr)})`)}</th>
                  <th className="py-2.5 px-4 font-medium text-right no-print">{t('Inspect', 'عرض')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {byPlate.map((row) => (
                  <tr key={row.plateNo} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{row.plateNo}</td>
                    <td className="py-2.5 px-4 font-arabic text-xs text-slate-600">{row.mark || '—'}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs">{row.count}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900">{formatSARInt(row.total)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-red-700">{formatSARInt(row.unpaid)}</td>
                    <td className="py-2.5 px-4 text-right no-print">
                      <button
                        type="button"
                        onClick={() => {
                          setPlateFilter(row.plateNo);
                          setViewMode('rows');
                        }}
                        className="text-xs font-medium text-amber-700 hover:underline cursor-pointer"
                      >
                        {t('View rows →', 'عرض الصفوف ←')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200 sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 font-medium">{t('S.No', 'م')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('Plate No', 'رقم اللوحة')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('Type', 'النوع')}</th>
                  <th className="py-2.5 px-3 font-medium">{t('Date / Time', 'التاريخ / الوقت')}</th>
                  <th className="py-2.5 px-3 font-medium">
                    {isAr ? 'المدينة' : (<>City / <span className="font-arabic">المدينة</span></>)}
                  </th>
                  <th className="py-2.5 px-3 font-medium">{t('Violation No & Remarks', 'رقم المخالفة والملاحظات')}</th>
                  <th className="py-2.5 px-3 font-medium text-right">{trCurrency(isAr)}</th>
                  <th className="py-2.5 px-3 font-medium">{t('Status', 'الحالة')}</th>
                  <th className="py-2.5 px-3 font-medium text-right no-print" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-2 px-3 font-mono text-xs text-slate-400">{c.serialNo || '—'}</td>
                    <td className="py-2 px-3 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">{c.plateNo}</td>
                    <td className="py-2 px-3 font-arabic text-xs text-slate-600 whitespace-nowrap">{c.mark}</td>
                    <td className="py-2 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {formatDateDisplay(c.date)} {c.time && <span className="text-slate-400">· {c.time}</span>}
                    </td>
                    <td className="py-2 px-3 font-arabic text-xs text-slate-800 whitespace-nowrap">{c.city || '—'}</td>
                    <td className="py-2 px-3 text-xs text-slate-600 max-w-xs">
                      {c.violationNo && <span className="font-mono text-slate-800 me-1.5">#{c.violationNo}</span>}
                      <span>{c.remarks || ''}</span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-xs font-semibold text-slate-900">{formatSARInt(c.amount)}</td>
                    <td className="py-2 px-3">
                      <select
                        value={c.status}
                        onChange={(e) => saveCarPenalty({ ...c, status: e.target.value as CarPenaltyStatus }, false)}
                        className={`text-xs font-medium bg-transparent border border-slate-200 rounded-md px-2 py-0.5 cursor-pointer ${
                          c.status === 'Paid' ? 'text-emerald-700' : c.status === 'Disputed' ? 'text-amber-700' : 'text-red-700'
                        }`}
                      >
                        <option value="Unpaid">{trCarPenaltyStatus('Unpaid', isAr)}</option>
                        <option value="Paid">{trCarPenaltyStatus('Paid', isAr)}</option>
                        <option value="Disputed">{trCarPenaltyStatus('Disputed', isAr)}</option>
                      </select>
                    </td>
                    <td className="py-2 px-3 text-right no-print">
                      <button
                        type="button"
                        onClick={() => deleteCarPenalty(c.id)}
                        className="p-1 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                        title={t('Delete violation', 'حذف المخالفة')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={Boolean(adding)} onClose={() => setAdding(null)} title={t('Add Traffic Violation', 'إضافة مخالفة مرورية')} maxWidth="lg">
        {adding && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Plate No *', 'رقم اللوحة *')}</span>
                <input
                  required
                  value={adding.plateNo}
                  onChange={(e) => setAdding({ ...adding, plateNo: e.target.value })}
                  placeholder={t('e.g., 1525UXA', 'مثال: 1525UXA')}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Vehicle Type / Mark', 'نوع المركبة')}</span>
                <input
                  value={adding.mark ?? ''}
                  onChange={(e) => setAdding({ ...adding, mark: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg"
                />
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
                <span className="text-xs font-medium text-slate-700">{t('Violation Date', 'تاريخ المخالفة')}</span>
                <input
                  type="date"
                  value={adding.date ?? ''}
                  onChange={(e) => setAdding({ ...adding, date: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Time', 'الوقت')}</span>
                <input
                  value={adding.time ?? ''}
                  onChange={(e) => setAdding({ ...adding, time: e.target.value })}
                  placeholder="14:30"
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('City', 'المدينة')}</span>
                <input
                  value={adding.city ?? ''}
                  onChange={(e) => setAdding({ ...adding, city: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Violation No', 'رقم المخالفة')}</span>
                <input
                  value={adding.violationNo ?? ''}
                  onChange={(e) => setAdding({ ...adding, violationNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Batch Report Date', 'تاريخ التقرير')}</span>
                <input
                  type="date"
                  value={adding.batchDate}
                  onChange={(e) => setAdding({ ...adding, batchDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">{t('Remarks', 'ملاحظات')}</span>
                <input
                  value={adding.remarks ?? ''}
                  onChange={(e) => setAdding({ ...adding, remarks: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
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
                {t('Save Violation', 'حفظ المخالفة')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
