import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Car,
  FileSpreadsheet,
  FileText,
  FileWarning,
  FolderOpen,
  Receipt,
  Route,
  Search,
  ShieldAlert,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { NavSection } from '../types/domain';
import { formatSAR } from '../utils/formatters';
import { trDriverStatus } from '../utils/i18n';

interface SearchResult {
  id: string;
  section: NavSection;
  category: string;
  title: string;
  subtitle: string;
}

interface GlobalSearchProps {
  onNavigate: (section: NavSection) => void;
}

const CATEGORY_ICONS: Record<NavSection, React.ComponentType<{ className?: string }>> = {
  overview: Search,
  drivers: Truck,
  trips: Route,
  employees: Users,
  closing: Wallet,
  attendance: Users,
  finance: Receipt,
  invoices: FileText,
  'driver-penalties': ShieldAlert,
  'car-penalties': FileWarning,
  'fleet-issues': AlertTriangle,
  'customer-cars': Car,
  quotations: FileSpreadsheet,
  documents: FolderOpen,
  settings: Search,
};

export function GlobalSearch({ onNavigate }: GlobalSearchProps) {
  const {
    drivers,
    trips,
    employees,
    vouchers,
    invoices,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
    quotations,
  } = useWorkspace();

  const { isAr, t } = useLanguage();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 0);
      } else if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: SearchResult[] = [];
    const push = (r: SearchResult) => {
      if (out.length < 30) out.push(r);
    };

    for (const d of drivers) {
      if (
        d.nameEn.toLowerCase().includes(q) ||
        (d.nameAr ?? '').toLowerCase().includes(q) ||
        (d.iqamaNo ?? '').toLowerCase().includes(q) ||
        (d.mobile ?? '').toLowerCase().includes(q) ||
        (d.plateNo ?? '').toLowerCase().includes(q)
      ) {
        push({
          id: `d-${d.id}`,
          section: 'drivers',
          category: t('Driver', 'سائق'),
          title: isAr && d.nameAr ? `${d.nameAr} (${d.nameEn})` : d.nameEn,
          subtitle: `${d.plateNo || t('No plate', 'بدون لوحة')} · ${t('Iqama', 'الإقامة')} ${d.iqamaNo || '—'} · ${trDriverStatus(d.status, isAr)}`,
        });
      }
    }

    for (const e of employees) {
      if (
        e.nameEn.toLowerCase().includes(q) ||
        (e.nameAr ?? '').toLowerCase().includes(q) ||
        e.designationEn.toLowerCase().includes(q) ||
        (e.iqamaNo ?? '').toLowerCase().includes(q) ||
        (e.mobile ?? '').toLowerCase().includes(q) ||
        e.branch.toLowerCase().includes(q)
      ) {
        push({
          id: `e-${e.id}`,
          section: 'employees',
          category: t('Employee', 'موظف'),
          title: isAr && e.nameAr ? `${e.nameAr} (${e.nameEn})` : e.nameEn,
          subtitle: `${isAr && e.designationAr ? e.designationAr : e.designationEn} · ${e.branch} · ${t('Net', 'الصافي')} ${formatSAR(e.basicSalary + e.allowances - e.deductions)} ${t('SAR', 'ر.س')}`,
        });
      }
    }

    for (const inv of invoices) {
      if (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.poRef ?? '').toLowerCase().includes(q) ||
        inv.status.toLowerCase().includes(q) ||
        inv.items.some((it) => it.description.toLowerCase().includes(q) || (it.plateOrRoute ?? '').toLowerCase().includes(q))
      ) {
        push({
          id: `inv-${inv.id}`,
          section: 'invoices',
          category: t('Invoice', 'فاتورة'),
          title: `${inv.invoiceNo} — ${inv.customerName}`,
          subtitle: `${inv.issueDate} · ${inv.status}`,
        });
      }
    }

    for (const v of vouchers) {
      if (
        v.voucherNo.toLowerCase().includes(q) ||
        v.paidToEn.toLowerCase().includes(q) ||
        (v.paidToAr ?? '').toLowerCase().includes(q) ||
        (v.invoiceNo ?? '').toLowerCase().includes(q) ||
        v.descriptionEn.toLowerCase().includes(q)
      ) {
        push({
          id: `v-${v.id}`,
          section: 'finance',
          category: t('Voucher', 'أمر صرف'),
          title: `#${v.voucherNo} — ${isAr && v.paidToAr ? v.paidToAr : v.paidToEn}`,
          subtitle: `${isAr && v.descriptionAr ? v.descriptionAr : v.descriptionEn} · ${formatSAR(v.amount)} ${t('SAR', 'ر.س')}`,
        });
      }
    }

    for (const trip of trips) {
      if (
        (trip.tripNo ?? '').toLowerCase().includes(q) ||
        trip.driverName.toLowerCase().includes(q) ||
        trip.origin.toLowerCase().includes(q) ||
        trip.destination.toLowerCase().includes(q) ||
        trip.status.toLowerCase().includes(q)
      ) {
        push({
          id: `t-${trip.id}`,
          section: 'trips',
          category: t('Trip', 'رحلة'),
          title: `${trip.driverName} · ${trip.origin} → ${trip.destination}`,
          subtitle: `${t('Trip', 'رحلة')} #${trip.tripNo || '—'} · ${trip.status}`,
        });
      }
    }

    for (const p of driverPenalties) {
      if (
        p.driverName.toLowerCase().includes(q) ||
        p.penaltyType.toLowerCase().includes(q) ||
        (p.remarks ?? '').toLowerCase().includes(q)
      ) {
        push({
          id: `dp-${p.id}`,
          section: 'driver-penalties',
          category: t('Driver Penalty', 'مخالفة سائق'),
          title: `${p.driverName} — ${p.penaltyType}`,
          subtitle: `${formatSAR(p.amount)} ${t('SAR', 'ر.س')} · ${p.status}`,
        });
      }
    }

    for (const c of customerCars) {
      if (
        c.make.toLowerCase().includes(q) ||
        c.plateNo.toLowerCase().includes(q) ||
        (c.destination ?? '').toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q)
      ) {
        push({
          id: `cc-${c.id}`,
          section: 'customer-cars',
          category: t('Customer Car', 'سيارة عميل'),
          title: `${c.make} (${c.plateNo})`,
          subtitle: `${c.origin || 'Jeddah'} → ${c.destination || t('Unspecified', 'غير محدد')} · ${c.status}`,
        });
      }
    }

    for (const f of fleetIssues) {
      if (
        f.plateNo.toLowerCase().includes(q) ||
        f.company.toLowerCase().includes(q) ||
        f.issue.toLowerCase().includes(q)
      ) {
        push({
          id: `fi-${f.id}`,
          section: 'fleet-issues',
          category: t('Fleet Issue', 'عطل أسطول'),
          title: `${f.plateNo} — ${f.issue}`,
          subtitle: `${f.company} · ${f.status}`,
        });
      }
    }

    for (const qt of quotations) {
      if (
        qt.customerName.toLowerCase().includes(q) ||
        (qt.refNo ?? '').toLowerCase().includes(q) ||
        qt.items.some((it) => it.plateNo.toLowerCase().includes(q))
      ) {
        push({
          id: `qt-${qt.id}`,
          section: 'quotations',
          category: t('Quotation', 'عرض سعر'),
          title: `${qt.customerName} (${qt.items.length} ${t('units', 'مركبات')})`,
          subtitle: `${t('Ref', 'مرجع')} ${qt.refNo || '—'} · ${qt.branch}`,
        });
      }
    }

    for (const cp of carPenalties) {
      if (
        cp.plateNo.toLowerCase().includes(q) ||
        (cp.city ?? '').toLowerCase().includes(q) ||
        (cp.violationNo ?? '').toLowerCase().includes(q) ||
        (cp.remarks ?? '').toLowerCase().includes(q)
      ) {
        push({
          id: `cp-${cp.id}`,
          section: 'car-penalties',
          category: t('Traffic Violation', 'مخالفة مرورية'),
          title: `${cp.plateNo} — ${formatSAR(cp.amount)} ${t('SAR', 'ر.س')}`,
          subtitle: `${cp.city || '—'} · ${cp.date || cp.batchDate}`,
        });
      }
    }

    return out;
  }, [
    query,
    drivers,
    employees,
    invoices,
    vouchers,
    trips,
    driverPenalties,
    customerCars,
    fleetIssues,
    quotations,
    carPenalties,
    isAr,
    t,
  ]);

  return (
    <div ref={wrapperRef} className="relative flex-1 max-w-md no-print">
      <div className="relative">
        <Search className={`w-3.5 h-3.5 text-slate-400 absolute ${isAr ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 pointer-events-none`} />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          placeholder={t(
            'Search drivers, plates, staff, invoices... (Ctrl+K)',
            'ابحث عن سائق أو لوحة أو موظف أو فاتورة...'
          )}
          className={`w-full ${isAr ? 'pr-9 pl-8' : 'pl-9 pr-8'} py-1.5 text-xs bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 transition-colors`}
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            className={`p-0.5 text-slate-400 hover:text-slate-700 absolute ${isAr ? 'left-2' : 'right-2'} top-1/2 -translate-y-1/2 cursor-pointer`}
            aria-label={t('Clear search', 'مسح البحث')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && query.trim().length > 0 && (
        <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden z-50 max-h-96 overflow-y-auto">
          {results.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500">
              {t(`No records found matching “${query.trim()}”`, `لا توجد سجلات مطابقة لـ «${query.trim()}»`)}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {results.map((res) => {
                const Icon = CATEGORY_ICONS[res.section];
                return (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => {
                      onNavigate(res.section);
                      setOpen(false);
                      setQuery('');
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-slate-50 flex items-center gap-3 cursor-pointer"
                  >
                    <Icon className="w-4 h-4 text-[#A17A28] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-900 truncate">{res.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{res.subtitle}</div>
                    </div>
                    <span className="text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded shrink-0">
                      {res.category}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
