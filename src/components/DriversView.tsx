import React, { useMemo, useState } from 'react';
import { Download, Edit2, Plus, Printer, Search, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Driver, DriverStatus } from '../types/domain';
import { openExcelImport } from '../utils/excelImportEvent';
import { exportToCsv, formatDateDisplay, makeSafeId } from '../utils/formatters';
import { trBranch, trCarType, trDriverStatus } from '../utils/i18n';
import { openPrintPreview } from '../utils/printPreview';
import { Modal } from './Modal';

export function DriversView() {
  const { drivers, trips, saveDriver, deleteDriver } = useWorkspace();
  const { isAr, t } = useLanguage();
  const [statusTab, setStatusTab] = useState<'Current' | 'Left' | 'Fired' | 'All'>('Current');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Driver | null>(null);
  const [isNew, setIsNew] = useState(false);

  // Auto-compute trips per driver (eliminates #VALUE! and #REF! errors from Excel)
  const tripCountByDriver = useMemo(() => {
    const map = new Map<string, { total: number; ruhJed: number; jedRuh: number; other: number }>();
    for (const t of trips) {
      const cur = map.get(t.driverId) ?? { total: 0, ruhJed: 0, jedRuh: 0, other: 0 };
      cur.total += 1;
      if (t.origin === 'Riyadh' && t.destination === 'Jeddah') cur.ruhJed += 1;
      else if (t.origin === 'Jeddah' && t.destination === 'Riyadh') cur.jedRuh += 1;
      else cur.other += 1;
      map.set(t.driverId, cur);
    }
    return map;
  }, [trips]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drivers.filter((d) => {
      if (statusTab !== 'All' && d.status !== statusTab) return false;
      if (!q) return true;
      return (
        d.nameEn.toLowerCase().includes(q) ||
        (d.nameAr ?? '').includes(q) ||
        (d.iqamaNo ?? '').toLowerCase().includes(q) ||
        (d.plateNo ?? '').toLowerCase().includes(q) ||
        (d.mobile ?? '').toLowerCase().includes(q)
      );
    });
  }, [drivers, statusTab, search]);

  const currentCount = drivers.filter((d) => d.status === 'Current').length;
  const leftCount = drivers.filter((d) => d.status === 'Left').length;
  const firedCount = drivers.filter((d) => d.status === 'Fired').length;

  const openAdd = () => {
    setIsNew(true);
    setEditing({
      id: makeSafeId('drv'),
      driverNo: String(drivers.length + 1),
      nameEn: '',
      nameAr: '',
      iqamaNo: '',
      mobile: '',
      carType: 'Trailer',
      plateNo: '',
      plateAr: '',
      branch: 'Jeddah',
      joiningDate: new Date().toISOString().slice(0, 10),
      status: 'Current',
      notes: '',
    });
  };

  const openEdit = (driver: Driver) => {
    setIsNew(false);
    setEditing({ ...driver });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.nameEn.trim()) return;
    await saveDriver(editing, isNew);
    setEditing(null);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-drivers',
      [
        'No',
        'Driver Name',
        'Arabic Name',
        'Iqama No',
        'Mobile',
        'Car Type',
        'Plate No',
        'Plate Arabic',
        'Branch',
        'Joining Date',
        'Left Date',
        'Status',
        'Basic Salary',
        'Allowances',
        'Trip Bonus',
        'Advance',
        'Deductions',
        'Total Trips',
        'Notes',
      ],
      filtered.map((d) => [
        d.driverNo,
        d.nameEn,
        d.nameAr,
        d.iqamaNo,
        d.mobile,
        d.carType,
        d.plateNo,
        d.plateAr,
        d.branch,
        d.joiningDate,
        d.leftDate,
        d.status,
        d.basicSalary ?? 0,
        d.allowances ?? 0,
        d.tripBonus ?? 0,
        d.advance ?? 0,
        d.deductions ?? 0,
        tripCountByDriver.get(d.id)?.total ?? 0,
        d.notes,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Drivers & Fleet', 'السائقون والأسطول')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr ? (
              `${currentCount} حالي · ${leftCount} مغادر · ${firedCount} مفصول · إجمالي الرحلات متزامن مباشرة من سجل الرحلات`
            ) : (
              <>
                <span className="font-arabic">بيانات السائقين</span> · {currentCount} current · {leftCount} left · {firedCount} fired · Live trip totals synced from Trips Log
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openPrintPreview}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('Print', 'طباعة')}
          </button>
          <button
            type="button"
            onClick={() => openExcelImport('drivers')}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#A17A28] bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('Import Excel', 'استيراد إكسل')}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t('Export CSV', 'تصدير CSV')}
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Add Driver', 'إضافة سائق')}
          </button>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {(['Current', 'Left', 'Fired', 'All'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusTab(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                statusTab === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab === 'Current'
                ? `${t('Current', 'حالي')} (${currentCount})`
                : tab === 'Left'
                  ? `${t('Left', 'مغادر')} (${leftCount})`
                  : tab === 'Fired'
                    ? `${t('Fired', 'مفصول')} (${firedCount})`
                    : `${t('All', 'الكل')} (${drivers.length})`}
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
            placeholder={t('Search name, iqama, plate, phone...', 'ابحث بالاسم أو الإقامة أو اللوحة أو الجوال...')}
            className={`w-full py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-400 ${
              isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
      </div>

      {/* Drivers Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">#</th>
                <th className="py-2.5 px-4 font-medium">
                  {isAr ? 'اسم السائق' : (
                    <>Driver Name / <span className="font-arabic">الاسم</span></>
                  )}
                </th>
                <th className="py-2.5 px-4 font-medium">{t('Iqama No', 'رقم الإقامة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Mobile', 'رقم الجوال')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Vehicle / Plate', 'المركبة / اللوحة')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Joined / Left', 'الالتحاق / المغادرة')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Trips', 'الرحلات')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Status', 'الحالة')}</th>
                <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((d, idx) => {
                const stats = tripCountByDriver.get(d.id) ?? { total: 0, ruhJed: 0, jedRuh: 0, other: 0 };
                return (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{idx + 1}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{isAr && d.nameAr ? d.nameAr : d.nameEn}</div>
                      {isAr ? (
                        <div className="text-xs text-slate-500">{d.nameEn}</div>
                      ) : d.nameAr ? (
                        <div className="text-xs text-slate-500 font-arabic" dir="rtl">{d.nameAr}</div>
                      ) : (
                        <div className="text-xs text-rose-600">{t('Arabic name missing', 'الاسم بالعربية مفقود')}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs">
                      {d.iqamaNo || <span className="text-rose-600 font-sans">{t('Missing', 'ناقص')}</span>}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs">
                      {d.mobile || <span className="text-rose-600 font-sans">{t('Missing', 'ناقص')}</span>}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-xs text-slate-700 font-medium">{d.carType ? trCarType(d.carType, isAr) : '—'}</div>
                      <div className="text-xs font-mono text-slate-600">
                        {d.plateNo || <span className="text-amber-700 font-sans">{t('Unassigned', 'غير مخصصة')}</span>}
                        {d.plateAr && <span className="font-arabic text-slate-400 mx-1.5">· {d.plateAr}</span>}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                      <div>{formatDateDisplay(d.joiningDate)}</div>
                      {d.leftDate && (
                        <div className={d.status === 'Fired' ? 'text-red-700 font-medium' : 'text-amber-700'}>
                          {d.status === 'Fired' ? t('Fired', 'فصل') : t('Left', 'غادر')} {formatDateDisplay(d.leftDate)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <span className="font-mono font-semibold text-slate-900">{stats.total}</span>
                      {stats.total > 0 && (
                        <div className="text-[11px] text-slate-400 font-mono" dir="ltr">
                          {stats.ruhJed}R→J · {stats.jedRuh}J→R
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-xs font-medium">
                      <span
                        className={
                          d.status === 'Current'
                            ? 'text-emerald-700'
                            : d.status === 'Left'
                              ? 'text-amber-700'
                              : 'inline-flex items-center px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-semibold'
                        }
                      >
                        {trDriverStatus(d.status, isAr)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right no-print">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(d)}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                          title={t('Edit driver', 'تعديل السائق')}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteDriver(d.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          title={t('Delete driver', 'حذف السائق')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-slate-500">
                    {t('No drivers match your current filter.', 'لا يوجد سائقون يطابقون البحث الحالي.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Driver Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={isNew ? t('Add Driver', 'إضافة سائق') : `${t('Edit Driver', 'تعديل السائق')} — ${isAr && editing?.nameAr ? editing.nameAr : editing?.nameEn ?? ''}`}
        subtitle={t('Changes automatically update Trips Log and Penalty Summaries.', 'التغييرات تُحدّث تلقائياً سجل الرحلات وملخص المخالفات.')}
        maxWidth="2xl"
      >
        {editing && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Driver Name (English) *', 'اسم السائق (بالإنجليزية) *')}</span>
                <input
                  required
                  value={editing.nameEn}
                  onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Name in Arabic', 'الاسم بالعربية')}</span>
                <input
                  dir="rtl"
                  value={editing.nameAr ?? ''}
                  onChange={(e) => setEditing({ ...editing, nameAr: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-arabic focus:outline-none focus:border-slate-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Iqama No', 'رقم الإقامة')}</span>
                <input
                  value={editing.iqamaNo ?? ''}
                  onChange={(e) => setEditing({ ...editing, iqamaNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Mobile No', 'رقم الجوال')}</span>
                <input
                  value={editing.mobile ?? ''}
                  onChange={(e) => setEditing({ ...editing, mobile: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Car Type', 'نوع المركبة')}</span>
                <select
                  value={editing.carType ?? ''}
                  onChange={(e) => setEditing({ ...editing, carType: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-slate-500"
                >
                  <option value="">{t('Unassigned', 'غير مخصصة')}</option>
                  <option value="Car Carrier">{trCarType('Car Carrier', isAr)}</option>
                  <option value="Trailer">{trCarType('Trailer', isAr)}</option>
                  <option value="Lowbed">{trCarType('Lowbed', isAr)}</option>
                  <option value="Pickup">{trCarType('Pickup', isAr)}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Branch', 'الفرع')}</span>
                <select
                  value={editing.branch}
                  onChange={(e) => setEditing({ ...editing, branch: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-slate-500"
                >
                  <option value="Jeddah">{trBranch('Jeddah', isAr)}</option>
                  <option value="Riyadh">{trBranch('Riyadh', isAr)}</option>
                  <option value="Dammam">{trBranch('Dammam', isAr)}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Plate No (English)', 'رقم اللوحة (بالإنجليزية)')}</span>
                <input
                  value={editing.plateNo ?? ''}
                  onChange={(e) => setEditing({ ...editing, plateNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Plate (Arabic)', 'اللوحة بالعربية')}</span>
                <input
                  dir="rtl"
                  value={editing.plateAr ?? ''}
                  onChange={(e) => setEditing({ ...editing, plateAr: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Joining Date', 'تاريخ الالتحاق')}</span>
                <input
                  type="date"
                  value={editing.joiningDate ?? ''}
                  onChange={(e) => setEditing({ ...editing, joiningDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Status', 'الحالة')}</span>
                <select
                  value={editing.status}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as DriverStatus })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-slate-500"
                >
                  <option value="Current">{trDriverStatus('Current', isAr)}</option>
                  <option value="Left">{trDriverStatus('Left', isAr)}</option>
                  <option value="Fired">{trDriverStatus('Fired', isAr)}</option>
                </select>
              </label>
              {(editing.status === 'Left' || editing.status === 'Fired') && (
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-700">
                    {editing.status === 'Fired'
                      ? t('Fired / Termination Date', 'تاريخ الفصل')
                      : t('Left Date', 'تاريخ المغادرة')}
                  </span>
                  <input
                    type="date"
                    value={editing.leftDate ?? ''}
                    onChange={(e) => setEditing({ ...editing, leftDate: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                  />
                </label>
              )}
              <div className="sm:col-span-2 pt-3 mt-1 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-800 mb-3">
                  {t('Monthly Payroll (Optional — SAR)', 'الراتب الشهري (اختياري — ر.س)')}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">{t('Basic Salary', 'الأساسي')}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editing.basicSalary ?? 0}
                      onChange={(e) => setEditing({ ...editing, basicSalary: Number(e.target.value) || 0 })}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">{t('Allowances', 'البدلات')}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editing.allowances ?? 0}
                      onChange={(e) => setEditing({ ...editing, allowances: Number(e.target.value) || 0 })}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">{t('Trip Bonus', 'مكافأة رحلات')}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editing.tripBonus ?? 0}
                      onChange={(e) => setEditing({ ...editing, tripBonus: Number(e.target.value) || 0 })}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">{t('Advance', 'سلفة')}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editing.advance ?? 0}
                      onChange={(e) => setEditing({ ...editing, advance: Number(e.target.value) || 0 })}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                    />
                  </label>
                  <label className="block col-span-2 sm:col-span-1">
                    <span className="text-[11px] font-medium text-slate-600">{t('Deductions', 'خصومات أخرى')}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editing.deductions ?? 0}
                      onChange={(e) => setEditing({ ...editing, deductions: Number(e.target.value) || 0 })}
                      className="mt-1 w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                    />
                  </label>
                </div>
              </div>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">{t('Notes', 'ملاحظات')}</span>
                <textarea
                  rows={2}
                  value={editing.notes ?? ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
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
                {isNew ? t('Create Driver', 'إضافة السائق') : t('Save Changes', 'حفظ التغييرات')}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
