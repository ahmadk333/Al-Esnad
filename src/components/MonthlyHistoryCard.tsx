import { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronUp } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { formatSARInt } from '../utils/formatters';
import { trCurrency } from '../utils/i18n';

interface MonthBucket {
  monthKey: string;
  trips: number;
  vouchersCount: number;
  vouchersTotal: number;
  invoicesCount: number;
  invoicesTotal: number;
  driverPenaltiesCount: number;
  driverPenaltiesTotal: number;
  carPenaltiesCount: number;
  carPenaltiesTotal: number;
  fleetIssuesCount: number;
  customerCarsCount: number;
  attendanceDaysMarked: number;
}

interface MonthlyHistoryCardProps {
  selectedMonth?: string;
  onSelectMonth?: (monthKey: string) => void;
  defaultExpanded?: boolean;
}

function extractMonthKey(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{4}-\d{2})/);
  return match ? match[1] : null;
}

function calcInvoiceTotal(inv: {
  items: Array<{ quantity: number; unitPrice: number }>;
  vatEnabled: boolean;
  vatRate: number;
  discount: number;
}): number {
  const sub = inv.items.reduce((s, it) => s + it.quantity * it.unitPrice, 0);
  const afterDisc = Math.max(0, sub - (inv.discount || 0));
  const vat = inv.vatEnabled ? afterDisc * ((inv.vatRate || 0) / 100) : 0;
  return afterDisc + vat;
}

export function MonthlyHistoryCard({
  selectedMonth,
  onSelectMonth,
  defaultExpanded = true,
}: MonthlyHistoryCardProps) {
  const {
    trips,
    vouchers,
    invoices,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
    attendance,
  } = useWorkspace();
  const { isAr, t } = useLanguage();
  const sar = trCurrency(isAr);
  const [expanded, setExpanded] = useState(defaultExpanded);

  const months = useMemo<MonthBucket[]>(() => {
    const map = new Map<string, MonthBucket>();
    const ensure = (mk: string): MonthBucket => {
      let b = map.get(mk);
      if (!b) {
        b = {
          monthKey: mk,
          trips: 0,
          vouchersCount: 0,
          vouchersTotal: 0,
          invoicesCount: 0,
          invoicesTotal: 0,
          driverPenaltiesCount: 0,
          driverPenaltiesTotal: 0,
          carPenaltiesCount: 0,
          carPenaltiesTotal: 0,
          fleetIssuesCount: 0,
          customerCarsCount: 0,
          attendanceDaysMarked: 0,
        };
        map.set(mk, b);
      }
      return b;
    };

    for (const tr of trips) {
      const mk = extractMonthKey(tr.departureDate || tr.deliveryDate);
      if (mk) ensure(mk).trips += 1;
    }
    for (const v of vouchers) {
      const mk = extractMonthKey(v.monthKey || v.date);
      if (mk) {
        const b = ensure(mk);
        b.vouchersCount += 1;
        b.vouchersTotal += v.amount || 0;
      }
    }
    for (const inv of invoices) {
      const mk = extractMonthKey(inv.issueDate);
      if (mk) {
        const b = ensure(mk);
        b.invoicesCount += 1;
        b.invoicesTotal += calcInvoiceTotal(inv);
      }
    }
    for (const dp of driverPenalties) {
      const mk = extractMonthKey(dp.date);
      if (mk) {
        const b = ensure(mk);
        b.driverPenaltiesCount += 1;
        b.driverPenaltiesTotal += dp.amount || 0;
      }
    }
    for (const cp of carPenalties) {
      const mk = extractMonthKey(cp.date || cp.batchDate);
      if (mk) {
        const b = ensure(mk);
        b.carPenaltiesCount += 1;
        b.carPenaltiesTotal += cp.amount || 0;
      }
    }
    for (const fi of fleetIssues) {
      const mk = extractMonthKey(fi.date);
      if (mk) ensure(mk).fleetIssuesCount += 1;
    }
    for (const cc of customerCars) {
      const mk = extractMonthKey(cc.listDate || cc.dateReceived || cc.dateDelivered);
      if (mk) ensure(mk).customerCarsCount += 1;
    }
    for (const sheet of attendance) {
      const mk = extractMonthKey(sheet.monthKey);
      if (mk) {
        const b = ensure(mk);
        let count = 0;
        for (const rec of Object.values(sheet.records)) {
          for (const code of Object.values(rec)) {
            if (code) count += 1;
          }
        }
        b.attendanceDaysMarked += count;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  }, [trips, vouchers, invoices, driverPenalties, carPenalties, fleetIssues, customerCars, attendance]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-100/70 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <CalendarDays className="w-4 h-4 text-[#A17A28] shrink-0" />
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              {t(`Monthly Details & History (${months.length})`, `تفاصيل وسجل كل شهر (${months.length})`)}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {onSelectMonth
                ? t(
                    'Click any month to view its closing summary, trips, expenses, invoices, penalties, and attendance.',
                    'اضغط على أي شهر لعرض ملخص الإغلاق والرحلات والمصروفات والفواتير والمخالفات والحضور.'
                  )
                : t(
                    'Full breakdown by month across trips, vouchers, invoices, driver penalties, car fines, and attendance.',
                    'ملخص تفصيلي لكل شهر يشمل الرحلات والسندات والفواتير ومخالفات السائقين والمرور والحضور.'
                  )}
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50/70 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">{t('Month', 'الشهر')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('Trips', 'الرحلات')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('Vouchers', 'السندات')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('Invoices', 'الفواتير')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('Driver Pen.', 'مخالفات سائق')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('Car Fines', 'مخالفات مرور')}</th>
                <th className="py-2.5 px-3 font-medium text-right">{t('Issues', 'أعطال')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Attendance', 'الحضور')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {months.map((m) => {
                const isSelected = selectedMonth === m.monthKey;
                return (
                  <tr
                    key={m.monthKey}
                    onClick={() => onSelectMonth?.(m.monthKey)}
                    className={`${
                      onSelectMonth ? 'cursor-pointer hover:bg-amber-50/60' : 'hover:bg-slate-50/70'
                    } ${isSelected ? 'bg-amber-50/80' : ''}`}
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900 whitespace-nowrap">
                      {m.monthKey}
                      {isSelected && (
                        <span className="mx-1.5 text-[10px] font-sans font-medium text-[#A17A28]">
                          {t('Selected', 'محدد')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {m.trips || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                      {m.vouchersCount > 0 ? (
                        <>
                          {formatSARInt(m.vouchersTotal)} <span className="text-[10px] text-slate-400">{sar}</span>
                          <div className="text-[10px] text-slate-400">({m.vouchersCount})</div>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-emerald-700 whitespace-nowrap">
                      {m.invoicesCount > 0 ? (
                        <>
                          {formatSARInt(m.invoicesTotal)} <span className="text-[10px] text-slate-400">{sar}</span>
                          <div className="text-[10px] text-slate-400">({m.invoicesCount})</div>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-red-700 whitespace-nowrap">
                      {m.driverPenaltiesCount > 0 ? (
                        <>
                          {formatSARInt(m.driverPenaltiesTotal)}
                          <div className="text-[10px] text-slate-400">({m.driverPenaltiesCount})</div>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-red-700 whitespace-nowrap">
                      {m.carPenaltiesCount > 0 ? (
                        <>
                          {formatSARInt(m.carPenaltiesTotal)}
                          <div className="text-[10px] text-slate-400">({m.carPenaltiesCount})</div>
                        </>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-slate-700">
                      {m.fleetIssuesCount || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {m.attendanceDaysMarked > 0 ? t(`${m.attendanceDaysMarked} marks`, `${m.attendanceDaysMarked} سجل`) : '—'}
                    </td>
                  </tr>
                );
              })}
              {months.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                    {t('No dated monthly records yet.', 'لا توجد سجلات شهرية بتاريخ بعد.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
