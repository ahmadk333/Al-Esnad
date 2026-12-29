import React, { useMemo, useState } from 'react';
import { Check, Download, Edit2, Plus, Printer, Search, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { CustomerCar, CustomerCarStatus } from '../types/domain';
import { openExcelImport } from '../utils/excelImportEvent';
import { daysBetween, exportToCsv, formatDateDisplay, makeSafeId } from '../utils/formatters';
import { trCity, trCustomerCarStatus } from '../utils/i18n';
import { openPrintPreview } from '../utils/printPreview';
import { Modal } from './Modal';

export function CustomerCarsView() {
  const { customerCars, saveCustomerCar, deleteCustomerCar } = useWorkspace();
  const { isAr, t } = useLanguage();
  const [statusFilter, setStatusFilter] = useState<'All' | CustomerCarStatus>('All');
  const [destFilter, setDestFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<CustomerCar | null>(null);
  const [isNew, setIsNew] = useState(false);

  const destinationSummary = useMemo(() => {
    const map = new Map<string, { dest: string; total: number; delivered: number; present: number }>();
    for (const c of customerCars) {
      const key = c.destination?.trim() || 'Not given';
      const cur = map.get(key) ?? { dest: key, total: 0, delivered: 0, present: 0 };
      cur.total += 1;
      if (c.status === 'Delivered') cur.delivered += 1;
      else cur.present += 1;
      map.set(key, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [customerCars]);

  const totalCars = customerCars.length;
  const deliveredCount = customerCars.filter((c) => c.status === 'Delivered').length;
  const presentCount = totalCars - deliveredCount;
  const deliveryPct = totalCars ? Math.round((deliveredCount / totalCars) * 100) : 0;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customerCars.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      const dKey = c.destination?.trim() || 'Not given';
      if (destFilter !== 'All' && dKey !== destFilter) return false;
      if (!q) return true;
      return (
        c.make.toLowerCase().includes(q) ||
        c.plateNo.toLowerCase().includes(q) ||
        (c.destination ?? '').toLowerCase().includes(q)
      );
    });
  }, [customerCars, statusFilter, destFilter, search]);

  const openAdd = () => {
    setIsNew(true);
    setEditing({
      id: makeSafeId('cc'),
      serialNo: customerCars.length + 1,
      listDate: new Date().toISOString().slice(0, 10),
      vehicleType: 'Car',
      make: '',
      plateNo: '',
      origin: 'Jeddah',
      destination: 'Riyadh',
      status: 'Present Here',
      dateReceived: new Date().toISOString().slice(0, 10),
      dateDelivered: '',
      notes: '',
    });
  };

  const toggleDelivered = async (car: CustomerCar) => {
    const nextStatus: CustomerCarStatus = car.status === 'Delivered' ? 'Present Here' : 'Delivered';
    await saveCustomerCar(
      {
        ...car,
        status: nextStatus,
        dateDelivered: nextStatus === 'Delivered' ? car.dateDelivered || new Date().toISOString().slice(0, 10) : '',
      },
      false
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.make.trim() || !editing.plateNo.trim()) return;
    await saveCustomerCar(editing, isNew);
    setEditing(null);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-customer-cars',
      ['No', 'Type', 'Make', 'Plate No', 'From', 'To', 'Status', 'Date Received', 'Date Delivered', 'Days', 'Notes'],
      filtered.map((c, i) => [
        i + 1,
        c.vehicleType,
        c.make,
        c.plateNo,
        c.origin,
        c.destination || 'Not given',
        c.status,
        c.dateReceived,
        c.dateDelivered,
        daysBetween(c.dateReceived, c.dateDelivered) ?? '',
        c.notes,
      ])
    );
  };

  const arrow = isAr ? '←' : '→';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Customer Cars Status', 'حالة سيارات العملاء')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr ? (
              'فرع: جدة · إحصائيات فورية محدثة تلقائياً'
            ) : (
              <>
                <span className="font-arabic">حالة سيارات العميل</span> · Branch: Jeddah · Live counts correcting outdated spreadsheet totals
              </>
            )}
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
            onClick={() => openExcelImport('customer-cars')}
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
            {t('Add Car', 'إضافة سيارة')}
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Total Cars', 'إجمالي السيارات')}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{totalCars}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">
            {isAr ? 'تم التسليم' : (<>Delivered / <span className="font-arabic">تم التسليم</span></>)}
          </p>
          <p className="text-xl font-semibold font-mono text-emerald-700 mt-1">{deliveredCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">
            {isAr ? 'لم يُسلّم بعد' : (<>Present Here / <span className="font-arabic">لم يُسلّم بعد</span></>)}
          </p>
          <p className="text-xl font-semibold font-mono text-amber-700 mt-1">{presentCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Delivered %', 'نسبة التسليم')}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{deliveryPct}%</p>
        </div>
      </div>

      {/* By Destination Summary Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-900">
            {isAr ? 'حسب الوجهة' : (<>By Destination · <span className="font-arabic">حسب الوجهة</span></>)}
          </h2>
          {destFilter !== 'All' && (
            <button type="button" onClick={() => setDestFilter('All')} className="text-xs text-amber-700 hover:underline cursor-pointer no-print">
              {t('Clear filter', 'إلغاء التصفية')}
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-white text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-2 px-4 font-medium">{t('Destination', 'الوجهة')}</th>
                <th className="py-2 px-4 font-medium text-right">{t('Total', 'الإجمالي')}</th>
                <th className="py-2 px-4 font-medium text-right">{t('Delivered', 'تم التسليم')}</th>
                <th className="py-2 px-4 font-medium text-right">{t('Present Here', 'موجودة هنا')}</th>
                <th className="py-2 px-4 font-medium text-right">{t('Delivered %', 'النسبة')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {destinationSummary.map((row) => (
                <tr
                  key={row.dest}
                  onClick={() => setDestFilter(destFilter === row.dest ? 'All' : row.dest)}
                  className={`cursor-pointer ${destFilter === row.dest ? 'bg-amber-50/60' : 'hover:bg-slate-50/70'}`}
                >
                  <td className="py-2 px-4 font-medium text-slate-900">{trCity(row.dest, isAr)}</td>
                  <td className="py-2 px-4 text-right font-mono">{row.total}</td>
                  <td className="py-2 px-4 text-right font-mono text-emerald-700">{row.delivered}</td>
                  <td className="py-2 px-4 text-right font-mono text-amber-700">{row.present}</td>
                  <td className="py-2 px-4 text-right font-mono font-semibold text-slate-900">
                    {row.total ? Math.round((row.delivered / row.total) * 100) : 0}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['All', 'Present Here', 'Delivered'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {st === 'All' ? t('All', 'الكل') : trCustomerCarStatus(st, isAr)}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
              isAr ? 'right-3' : 'left-3'
            }`}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search make, plate, destination...', 'ابحث بالماركة أو اللوحة أو الوجهة...')}
            className={`w-full py-2 text-xs bg-white border border-slate-200 rounded-lg ${
              isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
      </div>

      {/* Cars Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">#</th>
                <th className="py-2.5 px-4 font-medium">{t('Make', 'الماركة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Plate No', 'رقم اللوحة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Route', 'المسار')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Received / Delivered', 'الاستلام / التسليم')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Days', 'الأيام')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Status', 'الحالة')}</th>
                <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c, idx) => {
                const dCount = daysBetween(c.dateReceived, c.dateDelivered);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{c.serialNo ?? idx + 1}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{c.make}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-800">{c.plateNo}</td>
                    <td className="py-2.5 px-4 text-xs">
                      <span className="text-slate-600">{trCity(c.origin || 'Jeddah', isAr)}</span>
                      <span className="text-slate-400 mx-1">{arrow}</span>
                      {c.destination ? (
                        <span className="text-slate-900 font-medium">{trCity(c.destination, isAr)}</span>
                      ) : (
                        <span className="text-rose-600">{t('Not given', 'غير محدد')}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                      {formatDateDisplay(c.dateReceived)} / {formatDateDisplay(c.dateDelivered)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700">{dCount ?? '—'}</td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      <span className={c.status === 'Delivered' ? 'text-emerald-700' : 'text-amber-700'}>
                        {trCustomerCarStatus(c.status, isAr)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right no-print">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleDelivered(c)}
                          className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                          title={c.status === 'Delivered' ? t('Mark Present Here', 'تحديد كموجودة هنا') : t('Mark Delivered', 'تحديد كمُسلمة')}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNew(false);
                            setEditing({ ...c });
                          }}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                          title={t('Edit car', 'تعديل السيارة')}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCustomerCar(c.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          title={t('Delete car', 'حذف السيارة')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={isNew ? t('Add Customer Car', 'إضافة سيارة عميل') : t('Edit Customer Car', 'تعديل سيارة عميل')}
        maxWidth="lg"
      >
        {editing && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Make / Model *', 'الماركة / الموديل *')}</span>
                <input
                  required
                  value={editing.make}
                  onChange={(e) => setEditing({ ...editing, make: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Plate No *', 'رقم اللوحة *')}</span>
                <input
                  required
                  value={editing.plateNo}
                  onChange={(e) => setEditing({ ...editing, plateNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('From', 'من')}</span>
                <input
                  value={editing.origin ?? ''}
                  onChange={(e) => setEditing({ ...editing, origin: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('To (Destination)', 'إلى (الوجهة)')}</span>
                <input
                  value={editing.destination ?? ''}
                  onChange={(e) => setEditing({ ...editing, destination: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Date Received', 'تاريخ الاستلام')}</span>
                <input
                  type="date"
                  value={editing.dateReceived ?? ''}
                  onChange={(e) => setEditing({ ...editing, dateReceived: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Date Delivered', 'تاريخ التسليم')}</span>
                <input
                  type="date"
                  value={editing.dateDelivered ?? ''}
                  onChange={(e) => setEditing({ ...editing, dateDelivered: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">{t('Status', 'الحالة')}</span>
                <select
                  value={editing.status}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as CustomerCarStatus })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Present Here">{trCustomerCarStatus('Present Here', isAr)}</option>
                  <option value="Delivered">{trCustomerCarStatus('Delivered', isAr)}</option>
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">{t('Notes', 'ملاحظات')}</span>
                <input
                  value={editing.notes ?? ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {t('Save Car', 'حفظ السيارة')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
