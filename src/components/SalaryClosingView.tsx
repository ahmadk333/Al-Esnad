import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit2,
  FileSpreadsheet,
  FileText,
  Printer,
  Search,
  Upload,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { CarPenalty, Driver, DriverPenalty, Employee } from '../types/domain';
import { downloadClosingExcelTemplate, normPlate } from '../utils/excelImport';
import { openExcelImport } from '../utils/excelImportEvent';
import {
  amountToArabicWords,
  amountToEnglishWords,
  exportToCsv,
  formatDateDisplay,
  formatSAR,
} from '../utils/formatters';
import { trBranch, trCarType, trDriverStatus } from '../utils/i18n';
import { openPrintPreview } from '../utils/printPreview';
import { BrandLogo } from './BrandLogo';
import { Modal } from './Modal';
import { MonthlyHistoryCard } from './MonthlyHistoryCard';

type ClosingTab = 'all' | 'employees' | 'drivers';
type PenaltyScope = 'all-open' | 'month-only';

interface LineItem {
  labelEn: string;
  labelAr?: string;
  detail?: string;
  amount: number;
  tone?: 'danger';
}

interface AttendanceCounts {
  P: number;
  A: number;
  L: number;
  S: number;
  H: number;
  W: number;
}

interface ClosingRow {
  kind: 'employee' | 'driver';
  id: string;
  nameEn: string;
  nameAr?: string;
  roleEn: string;
  roleAr?: string;
  iqamaNo?: string;
  mobile?: string;
  branch: string;
  joiningDate?: string;
  plateNo?: string;
  plateAr?: string;
  statusLabel?: string;
  earnings: LineItem[];
  deductions: LineItem[];
  gross: number;
  totalDeductions: number;
  net: number;
  carryForward: number;
  driverPenalties: DriverPenalty[];
  carPenalties: CarPenalty[];
  attendanceCounts?: AttendanceCounts;
  notes?: string;
  sourceEmployee?: Employee;
  sourceDriver?: Driver;
}

type SlipPreviewTarget =
  | { mode: 'all' }
  | { mode: 'employees' }
  | { mode: 'drivers' }
  | { mode: 'single'; rowKey: string };

function emptyAttendanceCounts(): AttendanceCounts {
  return { P: 0, A: 0, L: 0, S: 0, H: 0, W: 0 };
}

export function SalaryClosingView() {
  const {
    drivers,
    employees,
    attendance,
    driverPenalties,
    carPenalties,
    settings,
    saveDriver,
    saveEmployee,
    markClosingDeductionsSettled,
    showToast,
  } = useWorkspace();
  const { isAr, t } = useLanguage();
  const sar = isAr ? 'ر.س' : 'SAR';

  const [monthKey, setMonthKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [tab, setTab] = useState<ClosingTab>('all');
  const [includeCarFines, setIncludeCarFines] = useState(true);
  const [penaltyScope, setPenaltyScope] = useState<PenaltyScope>('all-open');
  const [includeInactiveDrivers, setIncludeInactiveDrivers] = useState(false);
  const [search, setSearch] = useState('');
  const [slipModal, setSlipModal] = useState<SlipPreviewTarget | null>(null);
  const [editingDriver, setEditingDriver] = useState<Driver | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [finalizing, setFinalizing] = useState(false);

  // Sync body class so PrintPreviewModal prints only the salary slips modal
  useEffect(() => {
    if (!slipModal) return;
    document.body.classList.add('printing-modal');
    return () => {
      document.body.classList.remove('printing-modal');
    };
  }, [slipModal]);

  const monthAttendanceSheet = useMemo(
    () => attendance.find((a) => a.monthKey === monthKey),
    [attendance, monthKey]
  );

  // Eligible unpaid/outstanding penalties based on selected scope
  const eligibleDriverPenalties = useMemo(() => {
    return driverPenalties.filter((p) => {
      if (p.status !== 'Outstanding') return false;
      if (penaltyScope === 'month-only') {
        return (p.date ?? '').startsWith(monthKey);
      }
      return true;
    });
  }, [driverPenalties, penaltyScope, monthKey]);

  const eligibleCarPenalties = useMemo(() => {
    if (!includeCarFines) return [];
    return carPenalties.filter((c) => {
      if (c.status !== 'Unpaid') return false;
      if (penaltyScope === 'month-only') {
        return (c.date ?? '').startsWith(monthKey) || (c.batchDate ?? '').startsWith(monthKey);
      }
      return true;
    });
  }, [carPenalties, includeCarFines, penaltyScope, monthKey]);

  // Build normalized plate -> driver lookup
  const driversIncluded = useMemo(() => {
    return drivers.filter((d) => includeInactiveDrivers || d.status === 'Current');
  }, [drivers, includeInactiveDrivers]);

  const driverPlateMap = useMemo(() => {
    const map = new Map<string, Driver>();
    for (const d of driversIncluded) {
      const np = normPlate(d.plateNo);
      if (np) map.set(np, d);
    }
    return map;
  }, [driversIncluded]);

  // Compute unmatched unpaid car fines so nothing slips through due to a missing plate
  const unmatchedCarFines = useMemo(() => {
    if (!includeCarFines) return [];
    return eligibleCarPenalties.filter((c) => {
      const np = normPlate(c.plateNo);
      return !np || !driverPlateMap.has(np);
    });
  }, [includeCarFines, eligibleCarPenalties, driverPlateMap]);

  const employeeRows = useMemo<ClosingRow[]>(() => {
    return employees.map((emp) => {
      const counts = emptyAttendanceCounts();
      const rec = monthAttendanceSheet?.records[emp.id] ?? {};
      for (const code of Object.values(rec)) {
        if (code === 'P' || code === 'A' || code === 'L' || code === 'S' || code === 'H' || code === 'W') {
          counts[code] += 1;
        }
      }

      const basic = emp.basicSalary ?? 0;
      const allow = emp.allowances ?? 0;
      const ded = emp.deductions ?? 0;
      const gross = basic + allow;
      const net = Math.max(0, gross - ded);
      const carryForward = Math.max(0, ded - gross);

      const earnings: LineItem[] = [
        { labelEn: 'Basic Salary', labelAr: 'الراتب الأساسي', amount: basic },
        { labelEn: 'Allowances', labelAr: 'البدلات', amount: allow },
      ];
      const deductions: LineItem[] =
        ded > 0
          ? [{ labelEn: 'Deductions & Advances', labelAr: 'الخصومات والسلف', amount: ded, tone: 'danger' }]
          : [{ labelEn: 'Deductions & Advances', labelAr: 'الخصومات والسلف', amount: 0 }];

      return {
        kind: 'employee',
        id: emp.id,
        nameEn: emp.nameEn,
        nameAr: emp.nameAr,
        roleEn: emp.designationEn,
        roleAr: emp.designationAr,
        iqamaNo: emp.iqamaNo,
        mobile: emp.mobile,
        branch: emp.branch,
        joiningDate: emp.joiningDate,
        earnings,
        deductions,
        gross,
        totalDeductions: ded,
        net,
        carryForward,
        driverPenalties: [],
        carPenalties: [],
        attendanceCounts: counts,
        notes: emp.notes,
        sourceEmployee: emp,
      };
    });
  }, [employees, monthAttendanceSheet]);

  const driverRows = useMemo<ClosingRow[]>(() => {
    // Group driver penalties by driverId
    const dpByDriver = new Map<string, DriverPenalty[]>();
    for (const p of eligibleDriverPenalties) {
      const arr = dpByDriver.get(p.driverId) ?? [];
      arr.push(p);
      dpByDriver.set(p.driverId, arr);
    }

    // Group unpaid car fines by matched plateNo -> driverId
    const cpByDriver = new Map<string, CarPenalty[]>();
    for (const c of eligibleCarPenalties) {
      const matched = driverPlateMap.get(normPlate(c.plateNo));
      if (!matched) continue;
      const arr = cpByDriver.get(matched.id) ?? [];
      arr.push(c);
      cpByDriver.set(matched.id, arr);
    }

    return driversIncluded.map((d) => {
      const basic = d.basicSalary ?? 0;
      const allow = d.allowances ?? 0;
      const bonus = d.tripBonus ?? 0;
      const advance = d.advance ?? 0;
      const manualDed = d.deductions ?? 0;

      const dPens = dpByDriver.get(d.id) ?? [];
      const cFines = cpByDriver.get(d.id) ?? [];
      const dPenTotal = dPens.reduce((sum, p) => sum + p.amount, 0);
      const cFineTotal = cFines.reduce((sum, c) => sum + c.amount, 0);

      const gross = basic + allow + bonus;
      const totalDeductions = advance + manualDed + dPenTotal + cFineTotal;
      const net = Math.max(0, gross - totalDeductions);
      const carryForward = Math.max(0, totalDeductions - gross);

      const earnings: LineItem[] = [
        { labelEn: 'Basic Salary', labelAr: 'الراتب الأساسي', amount: basic },
        { labelEn: 'Allowances', labelAr: 'البدلات', amount: allow },
      ];
      if (bonus > 0) {
        earnings.push({ labelEn: 'Trip Bonus / Commission', labelAr: 'مكافأة الرحلات / العمولة', amount: bonus });
      }

      const deductions: LineItem[] = [];
      if (advance > 0) {
        deductions.push({ labelEn: 'Salary Advance', labelAr: 'سلفة راتب', amount: advance, tone: 'danger' });
      }
      if (manualDed > 0) {
        deductions.push({ labelEn: 'Other Deductions', labelAr: 'خصومات أخرى', amount: manualDed, tone: 'danger' });
      }
      for (const p of dPens) {
        deductions.push({
          labelEn: `Driver Penalty: ${p.penaltyType}`,
          labelAr: 'مخالفة سائق',
          detail: [formatDateDisplay(p.date), p.remarks].filter(Boolean).join(' · '),
          amount: p.amount,
          tone: 'danger',
        });
      }
      for (const c of cFines) {
        deductions.push({
          labelEn: `Car Fine (${c.plateNo})`,
          labelAr: 'مخالفة مرورية',
          detail: [
            c.violationNo ? `#${c.violationNo}` : '',
            c.date ? formatDateDisplay(c.date) : '',
            c.city ?? '',
          ]
            .filter(Boolean)
            .join(' · '),
          amount: c.amount,
          tone: 'danger',
        });
      }
      if (deductions.length === 0) {
        deductions.push({ labelEn: 'Deductions & Fines', labelAr: 'الخصومات والمخالفات', amount: 0 });
      }

      return {
        kind: 'driver',
        id: d.id,
        nameEn: d.nameEn,
        nameAr: d.nameAr,
        roleEn: d.carType ? `Driver — ${d.carType}` : 'Fleet Driver',
        roleAr: d.carType ? `سائق — ${trCarType(d.carType, true)}` : 'سائق أسطول',
        iqamaNo: d.iqamaNo,
        mobile: d.mobile,
        branch: d.branch,
        joiningDate: d.joiningDate,
        plateNo: d.plateNo,
        plateAr: d.plateAr,
        statusLabel: d.status,
        earnings,
        deductions,
        gross,
        totalDeductions,
        net,
        carryForward,
        driverPenalties: dPens,
        carPenalties: cFines,
        notes: d.notes,
        sourceDriver: d,
      };
    });
  }, [driversIncluded, eligibleDriverPenalties, eligibleCarPenalties, driverPlateMap]);

  const queryLower = search.trim().toLowerCase();

  const filteredEmployees = useMemo(() => {
    if (!queryLower) return employeeRows;
    return employeeRows.filter(
      (r) =>
        r.nameEn.toLowerCase().includes(queryLower) ||
        (r.nameAr ?? '').includes(queryLower) ||
        (r.iqamaNo ?? '').toLowerCase().includes(queryLower) ||
        (r.mobile ?? '').toLowerCase().includes(queryLower) ||
        r.roleEn.toLowerCase().includes(queryLower)
    );
  }, [employeeRows, queryLower]);

  const filteredDrivers = useMemo(() => {
    if (!queryLower) return driverRows;
    return driverRows.filter(
      (r) =>
        r.nameEn.toLowerCase().includes(queryLower) ||
        (r.nameAr ?? '').includes(queryLower) ||
        (r.iqamaNo ?? '').toLowerCase().includes(queryLower) ||
        (r.plateNo ?? '').toLowerCase().includes(queryLower) ||
        (r.mobile ?? '').toLowerCase().includes(queryLower)
    );
  }, [driverRows, queryLower]);

  const allRows = useMemo(() => [...employeeRows, ...driverRows], [employeeRows, driverRows]);

  // Totals for KPI strip
  const totals = useMemo(() => {
    const empNet = employeeRows.reduce((s, r) => s + r.net, 0);
    const drvNet = driverRows.reduce((s, r) => s + r.net, 0);
    const dpIds = driverRows.flatMap((r) => r.driverPenalties.map((p) => p.id));
    const cpIds = driverRows.flatMap((r) => r.carPenalties.map((c) => c.id));
    const dpSum = driverRows.reduce((s, r) => s + r.driverPenalties.reduce((a, p) => a + p.amount, 0), 0);
    const cpSum = driverRows.reduce((s, r) => s + r.carPenalties.reduce((a, c) => a + c.amount, 0), 0);
    return {
      empNet,
      drvNet,
      grandNet: empNet + drvNet,
      dpIds,
      cpIds,
      dpSum,
      cpSum,
      finesTotal: dpSum + cpSum,
    };
  }, [employeeRows, driverRows]);

  const slipRows = useMemo<ClosingRow[]>(() => {
    if (!slipModal) return [];
    if (slipModal.mode === 'all') return [...filteredEmployees, ...filteredDrivers];
    if (slipModal.mode === 'employees') return filteredEmployees;
    if (slipModal.mode === 'drivers') return filteredDrivers;
    const found = allRows.find((r) => `${r.kind}:${r.id}` === slipModal.rowKey);
    return found ? [found] : [];
  }, [slipModal, filteredEmployees, filteredDrivers, allRows]);

  const handleDownloadTemplate = () => {
    downloadClosingExcelTemplate(
      { employees, drivers, driverPenalties, carPenalties, attendance },
      monthKey
    );
    showToast(
      t(
        `Excel closing template downloaded for ${monthKey}. Fill in today's data and upload it back.`,
        `تم تنزيل قالب إكسل لإغلاق شهر ${monthKey}. أدخل البيانات ثم ارفعه مجدداً.`
      )
    );
  };

  const handleExportCsv = () => {
    const combined = [...filteredEmployees, ...filteredDrivers];
    exportToCsv(
      `al-esnad-month-end-closing-${monthKey}`,
      [
        'Type',
        'Name',
        'Arabic Name',
        'Role / Vehicle',
        'Plate No',
        'Iqama No',
        'Branch',
        'Status',
        'Gross Earnings (SAR)',
        'Advance & Manual Ded (SAR)',
        'Driver Penalties (SAR)',
        'Car Fines (SAR)',
        'Total Deductions (SAR)',
        'Net Payable (SAR)',
        'Carry Forward (SAR)',
      ],
      combined.map((r) => {
        const dpSum = r.driverPenalties.reduce((a, p) => a + p.amount, 0);
        const cpSum = r.carPenalties.reduce((a, c) => a + c.amount, 0);
        const manualSum = Math.max(0, r.totalDeductions - dpSum - cpSum);
        return [
          r.kind === 'employee' ? 'Employee' : 'Driver',
          r.nameEn,
          r.nameAr ?? '',
          r.roleEn,
          r.plateNo ?? '',
          r.iqamaNo ?? '',
          r.branch,
          r.statusLabel ?? 'Active',
          r.gross.toFixed(2),
          manualSum.toFixed(2),
          dpSum.toFixed(2),
          cpSum.toFixed(2),
          r.totalDeductions.toFixed(2),
          r.net.toFixed(2),
          r.carryForward.toFixed(2),
        ];
      })
    );
  };

  const handleFinalizeDeductions = async () => {
    setFinalizing(true);
    try {
      await markClosingDeductionsSettled(totals.dpIds, totals.cpIds);
      setConfirmFinalize(false);
    } finally {
      setFinalizing(false);
    }
  };

  const handleSaveDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDriver) return;
    await saveDriver(editingDriver, false);
    setEditingDriver(null);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    await saveEmployee(editingEmployee, false);
    setEditingEmployee(null);
  };

  const totalPendingFinesCount = totals.dpIds.length + totals.cpIds.length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 pb-4 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {t('Month-End Closing & Salary Slips', 'إغلاق الشهر وكشوف الرواتب')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {t(
              'Upload Excel data, review employee & driver salaries with auto-linked car fines and penalties, and print all bilingual salary slips in one click.',
              'ارفع ملف الإكسل، راجع رواتب الموظفين والسائقين مع خصم المخالفات المرورية ومخالفات السائقين تلقائياً، واطبع جميع كشوف الرواتب دفعة واحدة.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
            <span>{t('Month:', 'الشهر:')}</span>
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="text-xs font-mono text-slate-900 bg-transparent focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            {t('Excel Template', 'قالب إكسل')}
          </button>
          <button
            type="button"
            onClick={() => openExcelImport()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#A17A28] bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('Upload Excel', 'رفع إكسل')}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t('Export CSV', 'تصدير CSV')}
          </button>
          <button
            type="button"
            onClick={() => setSlipModal({ mode: 'all' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t(
              `Print All Slips (${filteredEmployees.length + filteredDrivers.length})`,
              `طباعة جميع الكشوف (${filteredEmployees.length + filteredDrivers.length})`
            )}
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">{t('Employees Net Payroll', 'صافي رواتب الموظفين')}</div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {formatSAR(totals.empNet)} <span className="text-xs font-medium text-slate-500">{sar}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {t(`${employeeRows.length} employees`, `${employeeRows.length} موظف`)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">{t('Drivers Net Payroll', 'صافي رواتب السائقين')}</div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {formatSAR(totals.drvNet)} <span className="text-xs font-medium text-slate-500">{sar}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {t(`${driverRows.length} drivers included`, `${driverRows.length} سائق مشمول`)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">{t('Penalties & Car Fines', 'المخالفات والغرامات')}</div>
          <div className="text-xl font-bold font-mono text-red-700 mt-1 tabular-nums">
            {formatSAR(totals.finesTotal)} <span className="text-xs font-medium text-red-500">{sar}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {t(
              `${totals.dpIds.length} driver penalties · ${totals.cpIds.length} car fines`,
              `${totals.dpIds.length} مخالفة سائق · ${totals.cpIds.length} مخالفة مرورية`
            )}
          </div>
        </div>
        <div className="bg-[#F7F2E7] border border-amber-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-700">{t('Grand Total Payable', 'إجمالي المستحق للصرف')}</div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
            {formatSAR(totals.grandNet)} <span className="text-xs font-medium text-slate-600">{sar}</span>
          </div>
          <div className="text-[11px] text-slate-600 mt-1">
            {t(`Period: ${monthKey}`, `الفترة: ${monthKey}`)}
          </div>
        </div>
      </div>

      {/* Unmatched car fines warning */}
      {includeCarFines && unmatchedCarFines.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900 no-print">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong>
                {t(
                  `${unmatchedCarFines.length} unpaid car fine(s) did not match any active driver plate number`,
                  `${unmatchedCarFines.length} مخالفة مرورية غير مدفوعة لا تطابق رقم لوحة أي سائق حالي`
                )}
              </strong>
              <span className="text-amber-800 mx-1.5">
                ({formatSAR(unmatchedCarFines.reduce((s, c) => s + c.amount, 0))} {sar} ·{' '}
                {unmatchedCarFines
                  .slice(0, 4)
                  .map((c) => c.plateNo)
                  .join(', ')}
                {unmatchedCarFines.length > 4 ? '...' : ''})
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Controls toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-3 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'all', labelEn: `All (${employeeRows.length + driverRows.length})`, labelAr: `الكل (${employeeRows.length + driverRows.length})` },
                { id: 'employees', labelEn: `Employees (${employeeRows.length})`, labelAr: `الموظفون (${employeeRows.length})` },
                { id: 'drivers', labelEn: `Drivers (${driverRows.length})`, labelAr: `السائقون (${driverRows.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTab(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                  tab === opt.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {isAr ? opt.labelAr : opt.labelEn}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                isAr ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Search name, iqama, plate...', 'ابحث بالاسم أو الإقامة أو اللوحة...')}
              className={`w-full py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 ${
                isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCarFines}
                onChange={(e) => setIncludeCarFines(e.target.checked)}
                className="rounded border-slate-300 text-slate-900"
              />
              <span>{t('Auto-deduct unpaid car fines by plate no', 'خصم المخالفات المرورية تلقائياً حسب اللوحة')}</span>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-600">
              <span>{t('Penalties:', 'المخالفات:')}</span>
              <select
                value={penaltyScope}
                onChange={(e) => setPenaltyScope(e.target.value as PenaltyScope)}
                className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md"
              >
                <option value="all-open">{t('All Outstanding / Unpaid', 'جميع غير المسددة')}</option>
                <option value="month-only">{t(`Month ${monthKey} Only`, `شهر ${monthKey} فقط`)}</option>
              </select>
            </label>

            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeInactiveDrivers}
                onChange={(e) => setIncludeInactiveDrivers(e.target.checked)}
                className="rounded border-slate-300 text-slate-900"
              />
              <span>{t('Include Left & Fired drivers', 'تضمين المغادرين والمفصولين')}</span>
            </label>
          </div>

          {totalPendingFinesCount > 0 && !confirmFinalize && (
            <button
              type="button"
              onClick={() => setConfirmFinalize(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {t(
                `Mark ${totalPendingFinesCount} Fines as Deducted`,
                `اعتماد خصم ${totalPendingFinesCount} مخالفة`
              )}
            </button>
          )}
        </div>

        {/* Inline finalize confirmation (no window.confirm) */}
        {confirmFinalize && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-emerald-900">
              {t(
                `Mark ${totals.dpIds.length} driver penalties as Deducted and ${totals.cpIds.length} matched car fines as Paid? Print or save all salary slips first if you still need the itemized breakdown.`,
                `سيتم تحويل ${totals.dpIds.length} مخالفة سائق إلى "مخصومة" و${totals.cpIds.length} مخالفة مرورية إلى "مدفوعة". يُفضل طباعة أو حفظ كشوف الرواتب أولاً.`
              )}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={finalizing}
                onClick={() => setConfirmFinalize(false)}
                className="px-3 py-1.5 bg-white border border-slate-200 rounded-md text-slate-700 cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                disabled={finalizing}
                onClick={() => void handleFinalizeDeductions()}
                className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-md cursor-pointer disabled:opacity-60"
              >
                {finalizing ? t('Updating...', 'جارٍ التحديث...') : t('Confirm & Finalize', 'تأكيد واعتماد')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Employees Table */}
      {(tab === 'all' || tab === 'employees') && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900">
              {t(`Employees Payroll (${filteredEmployees.length})`, `رواتب الموظفين (${filteredEmployees.length})`)}
            </h2>
            <button
              type="button"
              onClick={() => setSlipModal({ mode: 'employees' })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer no-print"
            >
              <Printer className="w-3 h-3" />
              {t('Print Employee Slips', 'طباعة كشوف الموظفين')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50/70 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">#</th>
                  <th className="py-2.5 px-4 font-medium">{t('Employee', 'الموظف')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Attendance', 'الحضور')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Basic', 'الأساسي')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Allowances', 'البدلات')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Deductions', 'الخصومات')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Net Salary', 'صافي الراتب')}</th>
                  <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEmployees.map((row, idx) => {
                  const att = row.attendanceCounts;
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">{isAr && row.nameAr ? row.nameAr : row.nameEn}</div>
                        <div className="text-[11px] text-slate-500">
                          {isAr && row.roleAr ? row.roleAr : row.roleEn} · {trBranch(row.branch, isAr)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {att && att.P + att.A + att.L + att.S + att.H + att.W > 0 ? (
                          <span>
                            <span className="text-emerald-700 font-semibold">P:{att.P}</span>{' '}
                            <span className={att.A > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'}>A:{att.A}</span>{' '}
                            <span className="text-amber-700">L:{att.L}</span>{' '}
                            <span className="text-slate-500">S:{att.S}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 font-sans">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatSAR(row.sourceEmployee?.basicSalary ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatSAR(row.sourceEmployee?.allowances ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-red-700">
                        {formatSAR(row.totalDeductions)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {formatSAR(row.net)} {sar}
                      </td>
                      <td className="py-2.5 px-4 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => row.sourceEmployee && setEditingEmployee({ ...row.sourceEmployee })}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title={t('Edit salary', 'تعديل الراتب')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSlipModal({ mode: 'single', rowKey: `employee:${row.id}` })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            {t('Slip', 'كشف')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredEmployees.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                      {t('No matching employees.', 'لا يوجد موظفون مطابقون.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Drivers Table */}
      {(tab === 'all' || tab === 'drivers') && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold text-slate-900">
              {t(`Drivers Closing (${filteredDrivers.length})`, `إغلاق رواتب السائقين (${filteredDrivers.length})`)}
            </h2>
            <button
              type="button"
              onClick={() => setSlipModal({ mode: 'drivers' })}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer no-print"
            >
              <Printer className="w-3 h-3" />
              {t('Print Driver Slips', 'طباعة كشوف السائقين')}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50/70 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">#</th>
                  <th className="py-2.5 px-4 font-medium">{t('Driver / Plate', 'السائق / اللوحة')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Gross (Salary+Bonus)', 'الإجمالي')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Advance / Ded.', 'سلفة / خصومات')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Driver Penalties', 'مخالفات السائق')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Car Fines', 'مخالفات مرورية')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Net Payable', 'صافي المستحق')}</th>
                  <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDrivers.map((row, idx) => {
                  const dpSum = row.driverPenalties.reduce((a, p) => a + p.amount, 0);
                  const cpSum = row.carPenalties.reduce((a, c) => a + c.amount, 0);
                  const manualSum = Math.max(0, row.totalDeductions - dpSum - cpSum);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{idx + 1}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900">
                          {isAr && row.nameAr ? row.nameAr : row.nameEn}
                          {row.statusLabel && row.statusLabel !== 'Current' && (
                            <span className="mx-1.5 text-[10px] font-semibold text-red-700">
                              ({trDriverStatus(row.statusLabel as Driver['status'], isAr)})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {row.plateNo || t('No plate', 'بدون لوحة')} · {trBranch(row.branch, isAr)}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatSAR(row.gross)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-red-700">
                        {formatSAR(manualSum)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-red-700">
                        <div>{formatSAR(dpSum)}</div>
                        {row.driverPenalties.length > 0 && (
                          <div className="text-[10px] text-slate-400">({row.driverPenalties.length})</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-red-700">
                        <div>{formatSAR(cpSum)}</div>
                        {row.carPenalties.length > 0 && (
                          <div className="text-[10px] text-slate-400">({row.carPenalties.length})</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {formatSAR(row.net)} {sar}
                        </div>
                        {row.carryForward > 0 && (
                          <div className="text-[10px] text-red-700 font-medium">
                            {t(`Due: ${formatSAR(row.carryForward)}`, `متبقي: ${formatSAR(row.carryForward)}`)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => row.sourceDriver && setEditingDriver({ ...row.sourceDriver })}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title={t('Edit driver salary', 'تعديل راتب السائق')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSlipModal({ mode: 'single', rowKey: `driver:${row.id}` })}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            {t('Slip', 'كشف')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredDrivers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                      {t('No matching drivers.', 'لا يوجد سائقون مطابقون.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Every Month Details & History */}
      <div className="no-print">
        <MonthlyHistoryCard
          selectedMonth={monthKey}
          onSelectMonth={(mk) => setMonthKey(mk)}
          defaultExpanded={true}
        />
      </div>

      {/* Quick Edit Driver Payroll Modal */}
      <Modal
        open={Boolean(editingDriver)}
        onClose={() => setEditingDriver(null)}
        title={t('Edit Driver Salary', 'تعديل راتب السائق')}
        subtitle={editingDriver ? `${editingDriver.nameEn}${editingDriver.plateNo ? ` · ${editingDriver.plateNo}` : ''}` : ''}
        maxWidth="lg"
      >
        {editingDriver && (
          <form onSubmit={handleSaveDriver} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Basic Salary', 'الراتب الأساسي')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingDriver.basicSalary ?? 0}
                  onChange={(e) => setEditingDriver({ ...editingDriver, basicSalary: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Allowances', 'البدلات')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingDriver.allowances ?? 0}
                  onChange={(e) => setEditingDriver({ ...editingDriver, allowances: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Trip Bonus', 'مكافأة الرحلات')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingDriver.tripBonus ?? 0}
                  onChange={(e) => setEditingDriver({ ...editingDriver, tripBonus: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Salary Advance', 'سلفة راتب')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingDriver.advance ?? 0}
                  onChange={(e) => setEditingDriver({ ...editingDriver, advance: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-700">{`${t('Other Manual Deductions', 'خصومات أخرى')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingDriver.deductions ?? 0}
                  onChange={(e) => setEditingDriver({ ...editingDriver, deductions: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingDriver(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {t('Save Salary', 'حفظ الراتب')}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Quick Edit Employee Payroll Modal */}
      <Modal
        open={Boolean(editingEmployee)}
        onClose={() => setEditingEmployee(null)}
        title={t('Edit Employee Salary', 'تعديل راتب الموظف')}
        subtitle={editingEmployee?.nameEn ?? ''}
        maxWidth="lg"
      >
        {editingEmployee && (
          <form onSubmit={handleSaveEmployee} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Basic Salary', 'الراتب الأساسي')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingEmployee.basicSalary}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, basicSalary: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Allowances', 'البدلات')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingEmployee.allowances}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, allowances: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block col-span-2">
                <span className="text-xs font-medium text-slate-700">{`${t('Deductions & Advances', 'الخصومات والسلف')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editingEmployee.deductions}
                  onChange={(e) => setEditingEmployee({ ...editingEmployee, deductions: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingEmployee(null)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {t('Save Salary', 'حفظ الراتب')}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Single or Bulk Bilingual Salary Slips Modal */}
      {slipModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print-modal-root"
          onClick={() => setSlipModal(null)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto print-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 bg-slate-50 border-b border-slate-200 sticky top-0 z-10 no-print">
              <div className="text-xs font-semibold text-slate-700">
                {t(
                  `Salary Slips Ready: ${slipRows.length} page(s) — Period ${monthKey}`,
                  `كشوف الرواتب الجاهزة: ${slipRows.length} صفحة — فترة ${monthKey}`
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openPrintPreview}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  {t('Print / Save PDF', 'طباعة / حفظ PDF')}
                </button>
                <button
                  type="button"
                  onClick={() => setSlipModal(null)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  {t('Close', 'إغلاق')}
                </button>
              </div>
            </div>

            {/* Slips Body — each .payslip-page gets its own printed A4 page */}
            <div className="divide-y-2 divide-dashed divide-slate-300">
              {slipRows.map((row) => {
                const maxRows = Math.max(row.earnings.length, row.deductions.length, 2);
                const att = row.attendanceCounts;
                return (
                  <div key={`${row.kind}:${row.id}`} className="payslip-page p-8 space-y-5 bg-white">
                    {/* Slip Header */}
                    <div className="flex items-start justify-between border-b-2 app-accent-border pb-4 gap-4">
                      <div className="space-y-1">
                        <BrandLogo logoUrl={settings.logoUrl} className="h-11 w-auto object-contain" />
                        <div className="text-xs font-semibold app-accent-text">{settings.companyNameEn}</div>
                        <div className="text-xs text-slate-500 font-arabic">{settings.companyNameAr}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-xl font-bold text-slate-900 font-arabic">كشف راتب</div>
                        <div className="text-base font-semibold text-slate-900">
                          {row.kind === 'driver' ? 'DRIVER SALARY SLIP' : 'EMPLOYEE SALARY SLIP'}
                        </div>
                        <div className="text-xs font-mono text-slate-600 mt-1">Period: {monthKey}</div>
                      </div>
                    </div>

                    {/* Person Info Block */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-[#FAF8F4] border border-slate-200 rounded-lg p-4 text-xs">
                      <div>
                        <div className="text-slate-500">{row.kind === 'driver' ? 'Driver Name / السائق' : 'Employee Name / الموظف'}</div>
                        <div className="font-semibold text-slate-900 mt-0.5">{row.nameEn}</div>
                        {row.nameAr && <div className="font-arabic text-slate-600">{row.nameAr}</div>}
                      </div>
                      <div>
                        <div className="text-slate-500">{row.kind === 'driver' ? 'Vehicle / المركبة' : 'Designation / المسمى'}</div>
                        <div className="font-medium text-slate-900 mt-0.5">{row.roleEn}</div>
                        {row.plateNo && (
                          <div className="font-mono text-slate-700 mt-0.5">
                            Plate: {row.plateNo}
                            {row.plateAr ? ` · ${row.plateAr}` : ''}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-slate-500">Branch / الفرع</div>
                        <div className="font-medium text-slate-900 mt-0.5">{row.branch}</div>
                        {row.statusLabel && (
                          <div className="text-[11px] text-slate-600 mt-0.5">Status: {row.statusLabel}</div>
                        )}
                      </div>
                      <div>
                        <div className="text-slate-500">Iqama No / الإقامة</div>
                        <div className="font-mono font-medium text-slate-900 mt-0.5">{row.iqamaNo || '—'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Mobile / الجوال</div>
                        <div className="font-mono text-slate-900 mt-0.5">{row.mobile || '—'}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Joining Date / الالتحاق</div>
                        <div className="font-mono text-slate-900 mt-0.5">
                          {row.joiningDate ? formatDateDisplay(row.joiningDate) : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Attendance summary strip for employees */}
                    {row.kind === 'employee' && att && att.P + att.A + att.L + att.S + att.H + att.W > 0 && (
                      <div className="flex flex-wrap items-center gap-4 px-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] font-mono text-slate-700">
                        <span className="font-sans font-semibold text-slate-600">Attendance ({monthKey}):</span>
                        <span>Present (P): <strong className="text-emerald-700">{att.P}</strong></span>
                        <span>Absent (A): <strong className={att.A > 0 ? 'text-red-700' : 'text-slate-900'}>{att.A}</strong></span>
                        <span>Leave (L): <strong>{att.L}</strong></span>
                        <span>Sick (S): <strong>{att.S}</strong></span>
                        <span>Holiday (H): <strong>{att.H}</strong></span>
                        <span>Weekend (W): <strong>{att.W}</strong></span>
                      </div>
                    )}

                    {/* Itemized Earnings & Deductions Table */}
                    <table className="w-full text-xs border border-slate-300 border-collapse">
                      <thead className="bg-[#1E2430] text-white">
                        <tr>
                          <th className="py-2.5 px-3 text-left border-r border-slate-600">
                            Earnings / <span className="font-arabic">الاستحقاقات</span>
                          </th>
                          <th className="py-2.5 px-3 text-right border-r border-slate-600 w-28">SAR</th>
                          <th className="py-2.5 px-3 text-left border-r border-slate-600">
                            Deductions &amp; Fines / <span className="font-arabic">الخصومات والمخالفات</span>
                          </th>
                          <th className="py-2.5 px-3 text-right w-28">SAR</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from({ length: maxRows }, (_, i) => {
                          const earn = row.earnings[i];
                          const ded = row.deductions[i];
                          return (
                            <tr key={i} className="border-b border-slate-200 align-top">
                              <td className="py-2 px-3 border-r border-slate-200">
                                {earn ? (
                                  <>
                                    <span>{earn.labelEn}</span>
                                    {earn.labelAr && (
                                      <span className="font-arabic text-slate-500 mx-1">/ {earn.labelAr}</span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right font-mono border-r border-slate-200 tabular-nums">
                                {earn ? formatSAR(earn.amount) : ''}
                              </td>
                              <td className="py-2 px-3 border-r border-slate-200">
                                {ded ? (
                                  <div>
                                    <div>
                                      <span>{ded.labelEn}</span>
                                      {ded.labelAr && (
                                        <span className="font-arabic text-slate-500 mx-1">/ {ded.labelAr}</span>
                                      )}
                                    </div>
                                    {ded.detail && (
                                      <div className="text-[10px] text-slate-500 font-mono mt-0.5">{ded.detail}</div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                              <td
                                className={`py-2 px-3 text-right font-mono tabular-nums ${
                                  ded && ded.amount > 0 ? 'text-red-700' : 'text-slate-400'
                                }`}
                              >
                                {ded ? formatSAR(ded.amount) : ''}
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-50 font-semibold">
                          <td className="py-2.5 px-3 border-r border-slate-200">
                            Gross Total / <span className="font-arabic">الإجمالي</span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono border-r border-slate-200 tabular-nums">
                            {formatSAR(row.gross)}
                          </td>
                          <td className="py-2.5 px-3 border-r border-slate-200">
                            Total Deductions / <span className="font-arabic">إجمالي الخصومات</span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-red-700 tabular-nums">
                            {formatSAR(row.totalDeductions)}
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Net Payable Box */}
                    <div className="bg-[#F7F2E7] border border-slate-300 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-700">
                          Net Payable Salary / <span className="font-arabic">صافي الراتب المستحق</span>
                        </div>
                        <div className="text-xs font-arabic text-slate-800 mt-0.5">
                          {amountToArabicWords(row.net)}
                        </div>
                        <div className="text-[11px] text-slate-600">{amountToEnglishWords(row.net)}</div>
                        {row.carryForward > 0 && (
                          <div className="text-[11px] font-semibold text-red-700 mt-1">
                            Remaining Balance Carried Forward / المتبقي للترحيل: {formatSAR(row.carryForward)} SAR
                          </div>
                        )}
                      </div>
                      <div className="text-2xl font-bold font-mono text-slate-900 tabular-nums shrink-0">
                        {formatSAR(row.net)} SAR
                      </div>
                    </div>

                    {row.notes && <div className="text-xs text-slate-500">Notes: {row.notes}</div>}

                    {/* Signature lines */}
                    <div className="grid grid-cols-3 gap-8 pt-10 text-center text-xs text-slate-700">
                      <div className="border-t border-slate-400 pt-2">
                        <div className="font-arabic font-semibold">المحاسب</div>
                        <div>Accountant</div>
                      </div>
                      <div className="border-t border-slate-400 pt-2">
                        <div className="font-arabic font-semibold">{row.kind === 'driver' ? 'السائق' : 'الموظف'}</div>
                        <div>{row.kind === 'driver' ? 'Driver' : 'Employee'}</div>
                      </div>
                      <div className="border-t border-slate-400 pt-2">
                        <div className="font-arabic font-semibold">المدير العام</div>
                        <div>General Manager</div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {slipRows.length === 0 && (
                <div className="p-10 text-center text-xs text-slate-500">
                  {t('No salary slips match the current filter.', 'لا توجد كشوف رواتب مطابقة.')}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
