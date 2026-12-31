import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { NavSection } from '../types/domain';
import { formatDateDisplay, formatSARInt } from '../utils/formatters';
import { trCity, trCurrency, trIssueText } from '../utils/i18n';
import { MonthlyHistoryCard } from './MonthlyHistoryCard';

interface OverviewViewProps {
  onNavigate: (section: NavSection) => void;
}

export function OverviewView({ onNavigate }: OverviewViewProps) {
  const { drivers, trips, employees, vouchers, driverPenalties, carPenalties, fleetIssues, customerCars, settings } =
    useWorkspace();
  const { isAr, t } = useLanguage();
  const sar = trCurrency(isAr);

  const stats = useMemo(() => {
    const activeDrivers = drivers.filter((d) => d.status === 'Current');
    const inTransitTrips = trips.filter((t) => t.status === 'In Transit');
    const completedTrips = trips.filter((t) => t.status === 'Completed');
    const outstandingDriverPen = driverPenalties
      .filter((p) => p.status === 'Outstanding')
      .reduce((acc, p) => acc + p.amount, 0);
    const unpaidCarViolations = carPenalties
      .filter((c) => c.status === 'Unpaid')
      .reduce((acc, c) => acc + c.amount, 0);
    const totalVouchers = vouchers.reduce((acc, v) => acc + v.amount, 0);
    const openIssues = fleetIssues.filter((i) => i.status === 'Open').length;
    const deliveredCars = customerCars.filter((c) => c.status === 'Delivered').length;
    const deliveryPct = customerCars.length ? Math.round((deliveredCars / customerCars.length) * 100) : 0;

    return {
      activeDrivers: activeDrivers.length,
      leftDrivers: drivers.length - activeDrivers.length,
      totalTrips: trips.length,
      inTransitTrips: inTransitTrips.length,
      completedTrips: completedTrips.length,
      employeesCount: employees.length,
      outstandingDriverPen,
      unpaidCarViolations,
      totalViolationsCount: carPenalties.length,
      totalVouchers,
      openIssues,
      deliveredCars,
      presentCars: customerCars.length - deliveredCars,
      deliveryPct,
    };
  }, [drivers, trips, employees, vouchers, driverPenalties, carPenalties, fleetIssues, customerCars]);

  const routeData = useMemo(() => {
    const map = new Map<string, number>();
    const arrow = isAr ? '←' : '→';
    for (const tr of trips) {
      const origin = trCity(tr.origin, isAr);
      const dest = trCity(tr.destination, isAr);
      const label =
        tr.origin === tr.destination
          ? isAr
            ? `محلية (${origin})`
            : `Local (${origin})`
          : `${origin} ${arrow} ${dest}`;
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([route, count]) => ({ route, count }))
      .sort((a, b) => b.count - a.count);
  }, [trips, isAr]);

  const violationByPlate = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of carPenalties) {
      map.set(c.plateNo, (map.get(c.plateNo) ?? 0) + c.amount);
    }
    return Array.from(map.entries())
      .map(([plate, amount]) => ({ plate, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [carPenalties]);

  const carPieData = useMemo(
    () => [
      { name: isAr ? 'تم التسليم' : 'Delivered', value: stats.deliveredCars, color: '#16A34A' },
      { name: isAr ? 'موجودة هنا' : 'Present Here', value: stats.presentCars, color: '#A17A28' },
    ],
    [stats.deliveredCars, stats.presentCars, isAr]
  );

  const missingDataItems = useMemo(() => {
    const alerts: { area: string; record: string; missing: string; target: NavSection }[] = [];
    for (const d of drivers.filter((x) => x.status === 'Current')) {
      const gaps: string[] = [];
      if (!d.nameAr) gaps.push(isAr ? 'الاسم بالعربية' : 'Arabic name');
      if (!d.mobile) gaps.push(isAr ? 'الجوال' : 'Mobile');
      if (!d.plateNo) gaps.push(isAr ? 'اللوحة' : 'Plate');
      if (!d.carType) gaps.push(isAr ? 'نوع المركبة' : 'Vehicle type');
      if (gaps.length > 0 && alerts.length < 8) {
        alerts.push({
          area: isAr ? 'السائقون' : 'Drivers',
          record: isAr && d.nameAr ? d.nameAr : d.nameEn,
          missing: gaps.join(isAr ? '، ' : ', '),
          target: 'drivers',
        });
      }
    }
    for (const e of employees) {
      const gaps: string[] = [];
      if (!e.iqamaNo) gaps.push(isAr ? 'الإقامة' : 'Iqama');
      if (!e.mobile) gaps.push(isAr ? 'الجوال' : 'Mobile');
      if (!e.joiningDate) gaps.push(isAr ? 'تاريخ الالتحاق' : 'Joining date');
      if (gaps.length > 0 && alerts.length < 12) {
        alerts.push({
          area: isAr ? 'الموظفون' : 'Employees',
          record: isAr && e.nameAr ? e.nameAr : e.nameEn,
          missing: gaps.join(isAr ? '، ' : ', '),
          target: 'employees',
        });
      }
    }
    return alerts;
  }, [drivers, employees, isAr]);

  const activeTrips = useMemo(() => trips.filter((t) => t.status === 'In Transit').slice(0, 5), [trips]);
  const openFleetIssues = useMemo(() => fleetIssues.filter((i) => i.status === 'Open').slice(0, 5), [fleetIssues]);

  return (
    <div className="space-y-6">
      {/* Header banner */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            {t('Operations Overview', 'نظرة عامة على العمليات')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr ? (
              <>
                {settings.companyNameAr} · {t('Head Office', 'المقر الرئيسي')}: {trCity(settings.headOffice, true)}
              </>
            ) : (
              <>
                {settings.companyNameEn} · <span className="font-arabic">{settings.companyNameAr}</span> · Head Office:{' '}
                {settings.headOffice}
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('trips')}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto no-print"
        >
          {t('Manage Trips', 'إدارة الرحلات')}
          {isAr ? <ArrowLeft className="w-3.5 h-3.5" /> : <ArrowRight className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Primary KPI Grid — flat hairline surfaces, zero nested cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('drivers')}
          className="text-left bg-white border border-slate-200 rounded-lg p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">{t('Active Drivers', 'السائقون النشطون')}</p>
          <p className="text-2xl font-semibold text-slate-900 mt-2 font-mono tabular-nums">{stats.activeDrivers}</p>
          <p className="text-xs text-slate-500 mt-1.5">
            {isAr
              ? `${stats.leftDrivers} مغادر · ${stats.employeesCount} موظف مكتب`
              : `${stats.leftDrivers} former · ${stats.employeesCount} office staff`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('trips')}
          className="text-left bg-white border border-slate-200 rounded-lg p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">{t('Total Trips Logged', 'إجمالي الرحلات المسجلة')}</p>
          <p className="text-2xl font-semibold text-slate-900 mt-2 font-mono tabular-nums">{stats.totalTrips}</p>
          <p className="text-xs text-slate-500 mt-1.5">
            {isAr ? `${stats.completedTrips} مكتملة` : `${stats.completedTrips} completed`} ·{' '}
            <span className="text-amber-700 font-medium">
              {isAr ? `${stats.inTransitTrips} قيد النقل` : `${stats.inTransitTrips} in transit`}
            </span>
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('driver-penalties')}
          className="text-left bg-white border border-slate-200 rounded-lg p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">{t('Outstanding Penalties', 'المخالفات المستحقة')}</p>
          <p className="text-2xl font-semibold text-red-700 mt-2 font-mono tabular-nums">
            {formatSARInt(stats.outstandingDriverPen)}{' '}
            <span className="text-xs font-sans font-normal text-slate-500">{sar}</span>
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {isAr
              ? `مخالفات السائقين · ${stats.totalViolationsCount} مخالفة مرورية`
              : `Driver penalties · ${stats.totalViolationsCount} car violations`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customer-cars')}
          className="text-left bg-white border border-slate-200 rounded-lg p-5 hover:border-slate-300 transition-colors cursor-pointer"
        >
          <p className="text-xs font-medium text-slate-500">{t('Customer Cars Delivered', 'نسبة تسليم سيارات العملاء')}</p>
          <p className="text-2xl font-semibold text-emerald-700 mt-2 font-mono tabular-nums">{stats.deliveryPct}%</p>
          <p className="text-xs text-slate-500 mt-1.5">
            {isAr
              ? `${stats.deliveredCars} تم التسليم · ${stats.presentCars} موجودة هنا`
              : `${stats.deliveredCars} delivered · ${stats.presentCars} present here`}
          </p>
        </button>
      </div>

      {/* Secondary finance & violations strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('car-penalties')}
          className="text-left bg-white border border-slate-200 rounded-lg px-5 py-4 hover:border-slate-300 transition-colors cursor-pointer flex items-center justify-between gap-4"
        >
          <div>
            <p className="text-xs text-slate-500">{t('Unpaid Traffic Violations', 'المخالفات المرورية غير المدفوعة')}</p>
            <p className="text-lg font-semibold text-slate-900 mt-1 font-mono tabular-nums">
              {formatSARInt(stats.unpaidCarViolations)} {sar}
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {isAr ? `${stats.totalViolationsCount} سجل` : `${stats.totalViolationsCount} rows`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('finance')}
          className="text-left bg-white border border-slate-200 rounded-lg px-5 py-4 hover:border-slate-300 transition-colors cursor-pointer flex items-center justify-between gap-4"
        >
          <div>
            <p className="text-xs text-slate-500">{t('Disbursed Vouchers & Cash', 'السندات والنقد المصروف')}</p>
            <p className="text-lg font-semibold text-slate-900 mt-1 font-mono tabular-nums">
              {formatSARInt(stats.totalVouchers)} {sar}
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {isAr ? `${vouchers.length} عملية` : `${vouchers.length} entries`}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('fleet-issues')}
          className="text-left bg-white border border-slate-200 rounded-lg px-5 py-4 hover:border-slate-300 transition-colors cursor-pointer flex items-center justify-between gap-4"
        >
          <div>
            <p className="text-xs text-slate-500">{t('Open Fleet Issues (DAYIM)', 'أعطال الأسطول المفتوحة (DAYIM)')}</p>
            <p className="text-lg font-semibold text-amber-700 mt-1 font-mono tabular-nums">{stats.openIssues}</p>
          </div>
          <span className="text-xs text-slate-500">{isAr ? 'عرض السجل ←' : 'View log →'}</span>
        </button>
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 lg:col-span-1">
          <h2 className="text-sm font-semibold text-slate-900">{t('Trips by Route', 'الرحلات حسب المسار')}</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {t('Auto-calculated from Trips Log', 'محتسبة تلقائياً من سجل الرحلات')}
          </p>
          <div className="h-56 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={routeData} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis type="category" dataKey="route" width={118} tick={{ fontSize: 11, fill: '#334155' }} />
                <Tooltip
                  formatter={(val) => [Number(val), t('Trips', 'الرحلات')]}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                />
                <Bar dataKey="count" fill="#1E2430" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 lg:col-span-1">
          <h2 className="text-sm font-semibold text-slate-900">
            {t('Top Violations by Plate (SAR)', 'أعلى المخالفات حسب اللوحة (ر.س)')}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            {t('Combined batches 26/11 & 10/12/2026', 'إجمالي كشفي 26/11 و 10/12/2026')}
          </p>
          <div className="h-56 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={violationByPlate} margin={{ top: 4, right: 8, left: 0, bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="plate"
                  angle={-30}
                  textAnchor="end"
                  height={48}
                  tick={{ fontSize: 10, fill: '#475569' }}
                />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} width={46} />
                <Tooltip
                  formatter={(val) => [`${formatSARInt(Number(val))} ${sar}`, t('Amount', 'المبلغ')]}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }}
                />
                <Bar dataKey="amount" fill="#A17A28" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 lg:col-span-1">
          <h2 className="text-sm font-semibold text-slate-900">{t('Customer Car Status', 'حالة سيارات العملاء')}</h2>
          <p className="text-xs text-slate-500 mt-0.5 mb-2">
            {isAr ? `إجمالي ${customerCars.length} مركبة مسجلة` : `Total ${customerCars.length} vehicles tracked`}
          </p>
          <div className="h-44 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={carPieData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={2}
                >
                  {carPieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#E2E8F0' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-center gap-6 text-xs text-slate-600 mt-2">
            <span>
              {t('Delivered', 'تم التسليم')}: <strong className="font-mono text-emerald-700">{stats.deliveredCars}</strong>
            </span>
            <span>
              {t('Present Here', 'موجودة هنا')}: <strong className="font-mono text-amber-700">{stats.presentCars}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Bottom operational tables */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              {t('Trips In Transit & Open Issues', 'الرحلات قيد النقل والأعطال المفتوحة')}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('fleet-issues')}
              className="text-xs font-medium text-amber-700 hover:text-amber-800 cursor-pointer no-print"
            >
              {t('View all', 'عرض الكل')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">{t('Type', 'النوع')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Driver / Plate', 'السائق / اللوحة')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Detail', 'التفاصيل')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Date', 'التاريخ')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeTrips.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-xs text-amber-700 font-medium">{t('In Transit', 'قيد النقل')}</td>
                    <td className="py-2.5 px-4 text-slate-900 font-medium">{tr.driverName}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {trCity(tr.origin, isAr)} {isAr ? '←' : '→'} {trCity(tr.destination, isAr)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500">
                      {formatDateDisplay(tr.departureDate)}
                    </td>
                  </tr>
                ))}
                {openFleetIssues.map((iss) => (
                  <tr key={iss.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-xs text-red-700 font-medium">{t('Fleet Issue', 'عطل أسطول')}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-900">{iss.plateNo}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {iss.company} · {trIssueText(iss.issue, isAr)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-500">
                      {formatDateDisplay(iss.date)}
                    </td>
                  </tr>
                ))}
                {activeTrips.length === 0 && openFleetIssues.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                      {t('No active trips in transit or open fleet issues.', 'لا توجد رحلات قيد النقل أو أعطال مفتوحة.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t('Missing Details Queue', 'البيانات الناقصة المطلوبة')}</h2>
              <p className="text-xs text-slate-500">
                {t('Replaces highlighted pink cells from Excel', 'بديل الخلايا المظللة باللون الوردي في ملفات الإكسل')}
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">{t('Sheet', 'القسم')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Name', 'الاسم')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Missing Fields', 'الحقول الناقصة')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {missingDataItems.map((item, i) => (
                  <tr
                    key={`${item.area}-${item.record}-${i}`}
                    onClick={() => onNavigate(item.target)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2.5 px-4 text-xs text-slate-500">{item.area}</td>
                    <td className="py-2.5 px-4 text-slate-900 font-medium">{item.record}</td>
                    <td className="py-2.5 px-4 text-xs text-amber-700">{item.missing}</td>
                  </tr>
                ))}
                {missingDataItems.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-xs text-emerald-700">
                      {t('All driver and employee profiles are complete.', 'جميع بيانات السائقين والموظفين مكتملة.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Every Month Details & History */}
      <MonthlyHistoryCard onSelectMonth={() => onNavigate('closing')} defaultExpanded={false} />
    </div>
  );
}
