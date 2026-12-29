import React, { useMemo, useState } from 'react';
import { Check, Download, Edit2, Plus, Printer, Search, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Trip, TripStatus } from '../types/domain';
import { openExcelImport } from '../utils/excelImportEvent';
import { exportToCsv, formatDateDisplay, makeSafeId } from '../utils/formatters';
import { trCarType, trCity, trDriverStatus, trTripStatus } from '../utils/i18n';
import { openPrintPreview } from '../utils/printPreview';
import { Modal } from './Modal';

export function TripsView() {
  const { trips, drivers, saveTrip, deleteTrip } = useWorkspace();
  const { isAr, t } = useLanguage();
  const [statusFilter, setStatusFilter] = useState<'All' | TripStatus>('All');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Trip | null>(null);
  const [isNew, setIsNew] = useState(false);

  const driverMap = useMemo(() => new Map(drivers.map((d) => [d.id, d])), [drivers]);

  const routeCounts = useMemo(() => {
    let ruhJed = 0;
    let jedRuh = 0;
    let dmmJed = 0;
    let jedDmm = 0;
    let ruhDmm = 0;
    let local = 0;
    let other = 0;
    for (const t of trips) {
      if (t.origin === t.destination) local++;
      else if (t.origin === 'Riyadh' && t.destination === 'Jeddah') ruhJed++;
      else if (t.origin === 'Jeddah' && t.destination === 'Riyadh') jedRuh++;
      else if (t.origin === 'Dammam' && t.destination === 'Jeddah') dmmJed++;
      else if (t.origin === 'Jeddah' && t.destination === 'Dammam') jedDmm++;
      else if (t.origin === 'Riyadh' && t.destination === 'Dammam') ruhDmm++;
      else other++;
    }
    return { ruhJed, jedRuh, dmmJed, jedDmm, ruhDmm, local, other };
  }, [trips]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trips.filter((t) => {
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (!q) return true;
      const d = driverMap.get(t.driverId);
      return (
        t.driverName.toLowerCase().includes(q) ||
        t.origin.toLowerCase().includes(q) ||
        t.destination.toLowerCase().includes(q) ||
        (d?.plateNo ?? '').toLowerCase().includes(q) ||
        (t.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [trips, statusFilter, search, driverMap]);

  const openAdd = () => {
    const defaultDriver = drivers.find((d) => d.status === 'Current') ?? drivers[0];
    setIsNew(true);
    setEditing({
      id: makeSafeId('trip'),
      tripNo: String(trips.length + 1),
      driverId: defaultDriver?.id ?? '',
      driverName: defaultDriver?.nameEn ?? '',
      departureDate: new Date().toISOString().slice(0, 10),
      deliveryDate: '',
      origin: 'Jeddah',
      destination: 'Riyadh',
      cargo: '',
      status: 'In Transit',
      notes: '',
    });
  };

  const handleDriverChange = (driverId: string) => {
    if (!editing) return;
    const d = driverMap.get(driverId);
    setEditing({ ...editing, driverId, driverName: d?.nameEn ?? editing.driverName });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.driverId) return;
    await saveTrip(editing, isNew);
    setEditing(null);
  };

  const markCompleted = async (t: Trip) => {
    await saveTrip(
      { ...t, status: 'Completed', deliveryDate: t.deliveryDate || new Date().toISOString().slice(0, 10) },
      false
    );
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-trips-log',
      ['Trip No', 'Driver', 'Iqama', 'Mobile', 'Car Type', 'Plate No', 'Departure Date', 'From', 'To', 'Delivery Date', 'Cargo', 'Status', 'Notes'],
      filtered.map((t) => {
        const d = driverMap.get(t.driverId);
        return [
          t.tripNo,
          t.driverName,
          d?.iqamaNo,
          d?.mobile,
          d?.carType,
          d?.plateNo,
          t.departureDate,
          t.origin,
          t.destination,
          t.deliveryDate,
          t.cargo,
          t.status,
          t.notes,
        ];
      })
    );
  };

  const CITIES = ['Jeddah', 'Riyadh', 'Dammam', 'Jubail', 'Madina', 'Taif', 'Makkah', 'Al Qaseem'];
  const arrow = isAr ? '←' : '→';

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Trips Log', 'سجل الرحلات')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr ? (
              'ربط تلقائي لرقم الإقامة والجوال ونوع المركبة ورقم اللوحة'
            ) : (
              <>
                <span className="font-arabic">سجل الرحلات</span> · Auto-linked driver Iqama, mobile, vehicle type, and plate number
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
            onClick={() => openExcelImport('trips')}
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
            {t('Log Trip', 'تسجيل رحلة')}
          </button>
        </div>
      </div>

      {/* Route Summary Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {[
          { label: t('Total Trips', 'إجمالي الرحلات'), value: trips.length },
          { label: `${trCity('Riyadh', isAr)} ${arrow} ${trCity('Jeddah', isAr)}`, value: routeCounts.ruhJed },
          { label: `${trCity('Jeddah', isAr)} ${arrow} ${trCity('Riyadh', isAr)}`, value: routeCounts.jedRuh },
          { label: t('Jubail / Other', 'الجبيل / أخرى'), value: routeCounts.other + routeCounts.dmmJed + routeCounts.jedDmm + routeCounts.ruhDmm },
          { label: t('Local Trips', 'رحلات محلية'), value: routeCounts.local },
          { label: t('In Transit', 'قيد النقل'), value: trips.filter((tr) => tr.status === 'In Transit').length },
        ].map((item) => (
          <div key={item.label} className="bg-white border border-slate-200 rounded-lg px-4 py-3">
            <p className="text-[11px] text-slate-500 truncate">{item.label}</p>
            <p className="text-lg font-semibold font-mono text-slate-900 mt-0.5 tabular-nums">{item.value}</p>
          </div>
        ))}
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start overflow-x-auto max-w-full">
          {(['All', 'In Transit', 'Completed', 'Scheduled'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'All' ? t('All', 'الكل') : trTripStatus(st, isAr)}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
              isAr ? 'right-3' : 'left-3'
            }`}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search driver, city, plate...', 'ابحث بالسائق أو المدينة أو اللوحة...')}
            className={`w-full py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 ${
              isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">{t('Trip', 'رحلة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Driver', 'السائق')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Auto-Linked Vehicle', 'المركبة المرتبطة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Route', 'المسار')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Departure', 'المغادرة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Delivery', 'التسليم')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Status', 'الحالة')}</th>
                <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((tr) => {
                const drv = driverMap.get(tr.driverId);
                return (
                  <tr key={tr.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">{tr.tripNo || '—'}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">
                        {isAr && drv?.nameAr ? drv.nameAr : tr.driverName}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {drv?.iqamaNo || '—'} · {drv?.mobile || '—'}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <div className="text-slate-700">{drv?.carType ? trCarType(drv.carType, isAr) : '—'}</div>
                      <div className="font-mono text-slate-500">{drv?.plateNo || '—'}</div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-800 font-medium">
                      {trCity(tr.origin, isAr)} {arrow} {trCity(tr.destination, isAr)}
                      {tr.notes && <div className="text-[11px] font-normal text-slate-500">{tr.notes}</div>}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{formatDateDisplay(tr.departureDate)}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{formatDateDisplay(tr.deliveryDate)}</td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      <span
                        className={
                          tr.status === 'Completed'
                            ? 'text-emerald-700'
                            : tr.status === 'In Transit'
                              ? 'text-amber-700'
                              : tr.status === 'Cancelled'
                                ? 'text-red-700'
                                : 'text-slate-600'
                        }
                      >
                        {trTripStatus(tr.status, isAr)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right no-print">
                      <div className="inline-flex items-center gap-1">
                        {tr.status === 'In Transit' && (
                          <button
                            type="button"
                            onClick={() => markCompleted(tr)}
                            className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                            title={t('Mark Completed', 'تحديد كمكتملة')}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsNew(false);
                            setEditing({ ...tr });
                          }}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                          title={t('Edit trip', 'تعديل الرحلة')}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTrip(tr.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          title={t('Delete trip', 'حذف الرحلة')}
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
        title={isNew ? t('Log New Trip', 'تسجيل رحلة جديدة') : `${t('Edit Trip', 'تعديل الرحلة')} #${editing?.tripNo ?? ''}`}
        subtitle={t(
          'Driver Iqama, mobile, vehicle type, and plate auto-link from Drivers & Fleet.',
          'تُربط الإقامة والجوال ونوع المركبة واللوحة تلقائياً من السائقين والأسطول.'
        )}
        maxWidth="xl"
      >
        {editing && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">{t('Driver *', 'السائق *')}</span>
                <select
                  required
                  value={editing.driverId}
                  onChange={(e) => handleDriverChange(e.target.value)}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isAr && d.nameAr ? d.nameAr : d.nameEn} {d.plateNo ? `— ${d.plateNo}` : ''}{' '}
                      {d.status !== 'Current' ? `(${trDriverStatus(d.status, isAr)})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Trip No', 'رقم الرحلة')}</span>
                <input
                  value={editing.tripNo ?? ''}
                  onChange={(e) => setEditing({ ...editing, tripNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Status', 'الحالة')}</span>
                <select
                  value={editing.status}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as TripStatus })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Scheduled">{trTripStatus('Scheduled', isAr)}</option>
                  <option value="In Transit">{trTripStatus('In Transit', isAr)}</option>
                  <option value="Completed">{trTripStatus('Completed', isAr)}</option>
                  <option value="Cancelled">{trTripStatus('Cancelled', isAr)}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Departure From', 'المغادرة من')}</span>
                <select
                  value={editing.origin}
                  onChange={(e) => setEditing({ ...editing, origin: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>{trCity(c, isAr)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Destination', 'الوجهة')}</span>
                <select
                  value={editing.destination}
                  onChange={(e) => setEditing({ ...editing, destination: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>{trCity(c, isAr)}</option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Departure Date', 'تاريخ المغادرة')}</span>
                <input
                  type="date"
                  value={editing.departureDate ?? ''}
                  onChange={(e) => setEditing({ ...editing, departureDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Delivery Date', 'تاريخ التسليم')}</span>
                <input
                  type="date"
                  value={editing.deliveryDate ?? ''}
                  onChange={(e) => setEditing({ ...editing, deliveryDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">{t('Cargo / Cars Carried', 'الحمولة / عدد السيارات')}</span>
                <input
                  value={editing.cargo ?? ''}
                  onChange={(e) => setEditing({ ...editing, cargo: e.target.value })}
                  placeholder={t('e.g., 6 Sedans', 'مثال: 6 سيارات سيدان')}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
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
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {isNew ? t('Save Trip', 'حفظ الرحلة') : t('Update Trip', 'تحديث الرحلة')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
