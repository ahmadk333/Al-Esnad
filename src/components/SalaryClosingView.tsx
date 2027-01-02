import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  FileText,
  Printer,
  Search,
  Upload,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type {
  AttendanceCode,
  CarPenalty,
  Driver,
  DriverPenalty,
  Employee,
  FleetIssue,
  Trip,
  Voucher,
} from '../types/domain';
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
  codeLabel?: string;
  nameEn: string;
  nameAr?: string;
  roleEn: string;
  roleAr?: string;
  iqamaNo?: string;
  mobile?: string;
  dateOfBirth?: string;
  branch: string;
  joiningDate?: string;
  leftDate?: string;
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
  settledDriverPenalties: DriverPenalty[];
  settledCarPenalties: CarPenalty[];
  monthTrips: Trip[];
  monthVouchers: Voucher[];
  monthFleetIssues: FleetIssue[];
  attendanceCounts?: AttendanceCounts;
  attendanceDays?: Record<string, AttendanceCode>;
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

function normPersonMatch(val: string | undefined): string {
  return (val ?? '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, '')
    .trim();
}

function voucherMatchesPerson(v: Voucher, nameEn: string, nameAr?: string, iqamaNo?: string): boolean {
  const paidEn = normPersonMatch(v.paidToEn);
  const paidAr = normPersonMatch(v.paidToAr);
  const nEn = normPersonMatch(nameEn);
  const nAr = normPersonMatch(nameAr);
  const iq = normPersonMatch(iqamaNo);
  if (nEn && (paidEn === nEn || paidAr === nEn || (nEn.length >= 5 && paidEn.includes(nEn)))) return true;
  if (nAr && (paidAr === nAr || paidEn === nAr || (nAr.length >= 5 && paidAr.includes(nAr)))) return true;
  if (iq && iq.length >= 8 && (normPersonMatch(v.notes).includes(iq) || normPersonMatch(v.descriptionEn).includes(iq))) {
    return true;
  }
  return false;
}

function attendanceCellClass(code: AttendanceCode): string {
  switch (code) {
    case 'P':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300';
    case 'A':
      return 'bg-red-100 text-red-800 border-red-300 font-bold';
    case 'L':
      return 'bg-amber-100 text-amber-800 border-amber-300';
    case 'S':
      return 'bg-sky-100 text-sky-800 border-sky-300';
    case 'H':
      return 'bg-purple-100 text-purple-800 border-purple-300';
    case 'W':
      return 'bg-slate-200 text-slate-600 border-slate-300';
    default:
      return 'bg-white text-slate-300 border-slate-200';
  }
}

export function SalaryClosingView() {
  const {
    drivers,
    trips,
    employees,
    attendance,
    vouchers,
    driverPenalties,
    carPenalties,
    fleetIssues,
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
  const [showFullMonthDetails, setShowFullMonthDetails] = useState(true);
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

  const monthVouchersAll = useMemo(
    () => vouchers.filter((v) => v.monthKey === monthKey || (v.date ?? '').startsWith(monthKey)),
    [vouchers, monthKey]
  );

  const monthTripsAll = useMemo(
    () => trips.filter((tr) => (tr.departureDate ?? '').startsWith(monthKey) || (tr.deliveryDate ?? '').startsWith(monthKey)),
    [trips, monthKey]
  );

  const monthFleetIssuesAll = useMemo(
    () => fleetIssues.filter((fi) => (fi.date ?? '').startsWith(monthKey)),
    [fleetIssues, monthKey]
  );

  const daysInSelectedMonth = useMemo(() => {
    const [yr, mo] = monthKey.split('-').map(Number);
    return yr && mo ? new Date(yr, mo, 0).getDate() : 30;
  }, [monthKey]);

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

  // Already settled/paid fines recorded in this month (shown for full-month transparency, never double-deducted)
  const settledDriverPenaltiesMonth = useMemo(
    () => driverPenalties.filter((p) => p.status !== 'Outstanding' && (p.date ?? '').startsWith(monthKey)),
    [driverPenalties, monthKey]
  );

  const settledCarPenaltiesMonth = useMemo(
    () =>
      carPenalties.filter(
        (c) =>
          c.status !== 'Unpaid' &&
          ((c.date ?? '').startsWith(monthKey) || (c.batchDate ?? '').startsWith(monthKey))
      ),
    [carPenalties, monthKey]
  );

  // Build set of driver IDs / plates with any activity in the selected month so active Left/Fired drivers aren't hidden
  const driversIncluded = useMemo(() => {
    if (includeInactiveDrivers) return drivers;
    const activeIds = new Set<string>();
    const activePlates = new Set<string>();
    for (const tr of monthTripsAll) activeIds.add(tr.driverId);
    for (const p of eligibleDriverPenalties) activeIds.add(p.driverId);
    for (const p of settledDriverPenaltiesMonth) activeIds.add(p.driverId);
    for (const c of eligibleCarPenalties) {
      const np = normPlate(c.plateNo);
      if (np) activePlates.add(np);
    }
    for (const c of settledCarPenaltiesMonth) {
      const np = normPlate(c.plateNo);
      if (np) activePlates.add(np);
    }
    for (const fi of monthFleetIssuesAll) {
      const np = normPlate(fi.plateNo);
      if (np) activePlates.add(np);
    }
    return drivers.filter((d) => {
      if (d.status === 'Current') return true;
      if (activeIds.has(d.id)) return true;
      const np = normPlate(d.plateNo);
      if (np && activePlates.has(np)) return true;
      return monthVouchersAll.some((v) => voucherMatchesPerson(v, d.nameEn, d.nameAr, d.iqamaNo));
    });
  }, [
    drivers,
    includeInactiveDrivers,
    monthTripsAll,
    eligibleDriverPenalties,
    settledDriverPenaltiesMonth,
    eligibleCarPenalties,
    settledCarPenaltiesMonth,
    monthFleetIssuesAll,
    monthVouchersAll,
  ]);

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

      const empVouchers = monthVouchersAll.filter((v) =>
        voucherMatchesPerson(v, emp.nameEn, emp.nameAr, emp.iqamaNo)
      );

      return {
        kind: 'employee',
        id: emp.id,
        codeLabel: emp.serialNo ? `EMP-${String(emp.serialNo).padStart(3, '0')}` : undefined,
        nameEn: emp.nameEn,
        nameAr: emp.nameAr,
        roleEn: emp.designationEn,
        roleAr: emp.designationAr,
        iqamaNo: emp.iqamaNo,
        mobile: emp.mobile,
        dateOfBirth: emp.dateOfBirth,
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
        settledDriverPenalties: [],
        settledCarPenalties: [],
        monthTrips: [],
        monthVouchers: empVouchers,
        monthFleetIssues: [],
        attendanceCounts: counts,
        attendanceDays: rec,
        notes: emp.notes,
        sourceEmployee: emp,
      };
    });
  }, [employees, monthAttendanceSheet, monthVouchersAll]);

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

    // Group settled/paid fines in monthKey for full-month transparency
    const settledDpByDriver = new Map<string, DriverPenalty[]>();
    for (const p of settledDriverPenaltiesMonth) {
      const arr = settledDpByDriver.get(p.driverId) ?? [];
      arr.push(p);
      settledDpByDriver.set(p.driverId, arr);
    }
    const settledCpByDriver = new Map<string, CarPenalty[]>();
    for (const c of settledCarPenaltiesMonth) {
      const matched = driverPlateMap.get(normPlate(c.plateNo));
      if (!matched) continue;
      const arr = settledCpByDriver.get(matched.id) ?? [];
      arr.push(c);
      settledCpByDriver.set(matched.id, arr);
    }

    // Group trips in monthKey by driverId or normalized name
    const tripsByDriver = new Map<string, Trip[]>();
    for (const tr of monthTripsAll) {
      const arr = tripsByDriver.get(tr.driverId) ?? [];
      arr.push(tr);
      tripsByDriver.set(tr.driverId, arr);
    }

    // Group fleet issues in monthKey by matched plateNo -> driverId
    const issuesByDriver = new Map<string, FleetIssue[]>();
    for (const fi of monthFleetIssuesAll) {
      const matched = driverPlateMap.get(normPlate(fi.plateNo));
      if (!matched) continue;
      const arr = issuesByDriver.get(matched.id) ?? [];
      arr.push(fi);
      issuesByDriver.set(matched.id, arr);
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

      const dTrips = (tripsByDriver.get(d.id) ?? []).slice().sort((a, b) =>
        (a.departureDate || a.deliveryDate || '').localeCompare(b.departureDate || b.deliveryDate || '')
      );
      const dVouchers = monthVouchersAll.filter((v) =>
        voucherMatchesPerson(v, d.nameEn, d.nameAr, d.iqamaNo)
      );
      const dIssues = issuesByDriver.get(d.id) ?? [];
      const dSettledPen = settledDpByDriver.get(d.id) ?? [];
      const dSettledCar = settledCpByDriver.get(d.id) ?? [];

      return {
        kind: 'driver',
        id: d.id,
        codeLabel: d.driverNo ? `DRV-${d.driverNo}` : undefined,
        nameEn: d.nameEn,
        nameAr: d.nameAr,
        roleEn: d.carType ? `Driver — ${d.carType}` : 'Fleet Driver',
        roleAr: d.carType ? `سائق — ${trCarType(d.carType, true)}` : 'سائق أسطول',
        iqamaNo: d.iqamaNo,
        mobile: d.mobile,
        branch: d.branch,
        joiningDate: d.joiningDate,
        leftDate: d.leftDate,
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
        settledDriverPenalties: dSettledPen,
        settledCarPenalties: dSettledCar,
        monthTrips: dTrips,
        monthVouchers: dVouchers,
        monthFleetIssues: dIssues,
        notes: d.notes,
        sourceDriver: d,
      };
    });
  }, [
    driversIncluded,
    eligibleDriverPenalties,
    eligibleCarPenalties,
    settledDriverPenaltiesMonth,
    settledCarPenaltiesMonth,
    monthTripsAll,
    monthVouchersAll,
    monthFleetIssuesAll,
    driverPlateMap,
  ]);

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
        'Mobile',
        'Branch',
        'Status',
        'Attendance (P/A/L/S/H/W)',
        'Trips in Month',
        'Vouchers Paid (SAR)',
        'Fleet Issues in Month',
        'Gross Earnings (SAR)',
        'Advance & Manual Ded (SAR)',
        'Driver Penalties (SAR)',
        'Car Fines (SAR)',
        'Settled Fines Info (SAR)',
        'Total Deductions (SAR)',
        'Net Payable (SAR)',
        'Carry Forward (SAR)',
        'Notes',
      ],
      combined.map((r) => {
        const dpSum = r.driverPenalties.reduce((a, p) => a + p.amount, 0);
        const cpSum = r.carPenalties.reduce((a, c) => a + c.amount, 0);
        const settledSum =
          r.settledDriverPenalties.reduce((a, p) => a + p.amount, 0) +
          r.settledCarPenalties.reduce((a, c) => a + c.amount, 0);
        const voucherSum = r.monthVouchers.reduce((a, v) => a + v.amount, 0);
        const manualSum = Math.max(0, r.totalDeductions - dpSum - cpSum);
        const attStr = r.attendanceCounts
          ? `${r.attendanceCounts.P}/${r.attendanceCounts.A}/${r.attendanceCounts.L}/${r.attendanceCounts.S}/${r.attendanceCounts.H}/${r.attendanceCounts.W}`
          : '';
        return [
          r.kind === 'employee' ? 'Employee' : 'Driver',
          r.nameEn,
          r.nameAr ?? '',
          r.roleEn,
          r.plateNo ?? '',
          r.iqamaNo ?? '',
          r.mobile ?? '',
          r.branch,
          r.statusLabel ?? 'Active',
          attStr,
          String(r.monthTrips.length),
          voucherSum.toFixed(2),
          String(r.monthFleetIssues.length),
          r.gross.toFixed(2),
          manualSum.toFixed(2),
          dpSum.toFixed(2),
          cpSum.toFixed(2),
          settledSum.toFixed(2),
          r.totalDeductions.toFixed(2),
          r.net.toFixed(2),
          r.carryForward.toFixed(2),
          r.notes ?? '',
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
                        <button
                          type="button"
                          onClick={() => {
                            setShowFullMonthDetails(true);
                            setSlipModal({ mode: 'single', rowKey: `employee:${row.id}` });
                          }}
                          className="text-left hover:underline font-medium text-slate-900 cursor-pointer"
                        >
                          {isAr && row.nameAr ? row.nameAr : row.nameEn}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          {isAr && row.roleAr ? row.roleAr : row.roleEn} · {trBranch(row.branch, isAr)}
                          {row.monthVouchers.length > 0 && (
                            <span className="mx-1.5 text-slate-600 font-mono">
                              · {row.monthVouchers.length} {t('voucher(s)', 'سند')}
                            </span>
                          )}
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
                            onClick={() => {
                              setShowFullMonthDetails(true);
                              setSlipModal({ mode: 'single', rowKey: `employee:${row.id}` });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3 h-3" />
                            {t('Details / Slip', 'التفاصيل / كشف')}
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
                        <button
                          type="button"
                          onClick={() => {
                            setShowFullMonthDetails(true);
                            setSlipModal({ mode: 'single', rowKey: `driver:${row.id}` });
                          }}
                          className="text-left hover:underline font-medium text-slate-900 cursor-pointer"
                        >
                          {isAr && row.nameAr ? row.nameAr : row.nameEn}
                          {row.statusLabel && row.statusLabel !== 'Current' && (
                            <span className="mx-1.5 text-[10px] font-semibold text-red-700">
                              ({trDriverStatus(row.statusLabel as Driver['status'], isAr)})
                            </span>
                          )}
                        </button>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {row.plateNo || t('No plate', 'بدون لوحة')} · {trBranch(row.branch, isAr)}
                          {row.monthTrips.length > 0 && ` · ${row.monthTrips.length} ${t('trips', 'رحلات')}`}
                          {row.monthVouchers.length > 0 && ` · ${row.monthVouchers.length} ${t('vch', 'سند')}`}
                          {row.monthFleetIssues.length > 0 && ` · ${row.monthFleetIssues.length} ${t('issues', 'أعطال')}`}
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
                            onClick={() => {
                              setShowFullMonthDetails(true);
                              setSlipModal({ mode: 'single', rowKey: `driver:${row.id}` });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            {t('Details / Slip', 'التفاصيل / كشف')}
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
                  `Monthly Reports / Slips: ${slipRows.length} page(s) — Period ${monthKey}`,
                  `التقارير وكشوف الرواتب الشهرية: ${slipRows.length} صفحة — فترة ${monthKey}`
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showFullMonthDetails}
                    onChange={(e) => setShowFullMonthDetails(e.target.checked)}
                    className="rounded border-slate-300 text-slate-900"
                  />
                  <span>{t('Include full month details', 'تضمين تفاصيل الشهر الكاملة')}</span>
                </label>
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
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#FAF8F4] border border-slate-200 rounded-lg p-4 text-xs">
                      <div>
                        <div className="text-slate-500">{row.kind === 'driver' ? 'Driver Name / السائق' : 'Employee Name / الموظف'}</div>
                        <div className="font-semibold text-slate-900 mt-0.5">{row.nameEn}</div>
                        {row.nameAr && <div className="font-arabic text-slate-600">{row.nameAr}</div>}
                        {row.codeLabel && <div className="text-[10px] font-mono text-slate-500 mt-0.5">{row.codeLabel}</div>}
                      </div>
                      <div>
                        <div className="text-slate-500">{row.kind === 'driver' ? 'Vehicle / المركبة' : 'Designation / المسمى'}</div>
                        <div className="font-medium text-slate-900 mt-0.5">{row.roleEn}</div>
                        {row.roleAr && <div className="font-arabic text-slate-500 text-[11px]">{row.roleAr}</div>}
                        {row.plateNo && (
                          <div className="font-mono text-slate-700 mt-0.5">
                            Plate: {row.plateNo}
                            {row.plateAr ? ` · ${row.plateAr}` : ''}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-slate-500">Branch &amp; Status / الفرع</div>
                        <div className="font-medium text-slate-900 mt-0.5">{row.branch}</div>
                        <div className="text-[11px] text-slate-600 mt-0.5">{row.statusLabel || 'Active'}</div>
                        {row.leftDate && (
                          <div className="text-[10px] font-mono text-red-700 mt-0.5">
                            Exit: {formatDateDisplay(row.leftDate)}
                          </div>
                        )}
                      </div>
                      <div>
                        <div className="text-slate-500">Iqama &amp; Contact / الهوية</div>
                        <div className="font-mono font-medium text-slate-900 mt-0.5">{row.iqamaNo || '—'}</div>
                        <div className="font-mono text-slate-700 mt-0.5">{row.mobile || '—'}</div>
                        <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                          Joined: {row.joiningDate ? formatDateDisplay(row.joiningDate) : '—'}
                          {row.dateOfBirth ? ` · DOB: ${formatDateDisplay(row.dateOfBirth)}` : ''}
                        </div>
                      </div>
                    </div>

                    {/* Attendance summary & day-by-day grid for employees */}
                    {row.kind === 'employee' && att && att.P + att.A + att.L + att.S + att.H + att.W > 0 && (
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-700">
                          <span className="font-sans font-semibold text-slate-700">Attendance ({monthKey}):</span>
                          <span>Present (P): <strong className="text-emerald-700">{att.P}</strong></span>
                          <span>Absent (A): <strong className={att.A > 0 ? 'text-red-700' : 'text-slate-900'}>{att.A}</strong></span>
                          <span>Leave (L): <strong>{att.L}</strong></span>
                          <span>Sick (S): <strong>{att.S}</strong></span>
                          <span>Holiday (H): <strong>{att.H}</strong></span>
                          <span>Weekend (W): <strong>{att.W}</strong></span>
                        </div>
                        {showFullMonthDetails && row.attendanceDays && (
                          <div className="grid grid-cols-[repeat(11,minmax(0,1fr))] sm:grid-cols-[repeat(16,minmax(0,1fr))] gap-1 pt-1">
                            {Array.from({ length: daysInSelectedMonth }, (_, di) => {
                              const day = String(di + 1);
                              const code = (row.attendanceDays?.[day] ?? '') as AttendanceCode;
                              return (
                                <div
                                  key={day}
                                  className={`border rounded text-center py-0.5 leading-tight ${attendanceCellClass(code)}`}
                                >
                                  <div className="text-[8px] opacity-70">{day}</div>
                                  <div className="text-[9px] font-mono font-semibold">{code || '·'}</div>
                                </div>
                              );
                            })}
                          </div>
                        )}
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

                    {showFullMonthDetails && (
                      <div className="space-y-3 text-[11px]">
                        {/* Already settled/paid fines in selected month (transparency only, not double-deducted) */}
                        {(row.settledDriverPenalties.length > 0 || row.settledCarPenalties.length > 0) && (
                          <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-slate-100 px-3 py-1.5 font-semibold text-slate-700">
                              Previously Settled / Paid Fines in {monthKey} /{' '}
                              <span className="font-arabic">مخالفات مسددة مسبقاً هذا الشهر (للاطلاع فقط)</span>
                            </div>
                            <table className="w-full text-[10px] border-collapse">
                              <tbody>
                                {row.settledDriverPenalties.map((p) => (
                                  <tr key={p.id} className="border-t border-slate-200">
                                    <td className="py-1 px-3 font-mono text-slate-500">{formatDateDisplay(p.date)}</td>
                                    <td className="py-1 px-3 text-slate-700">Driver Penalty: {p.penaltyType}</td>
                                    <td className="py-1 px-3 text-slate-500">{p.remarks || '—'}</td>
                                    <td className="py-1 px-3 text-slate-600">{p.status}</td>
                                    <td className="py-1 px-3 text-right font-mono">{formatSAR(p.amount)} SAR</td>
                                  </tr>
                                ))}
                                {row.settledCarPenalties.map((c) => (
                                  <tr key={c.id} className="border-t border-slate-200">
                                    <td className="py-1 px-3 font-mono text-slate-500">{formatDateDisplay(c.date || c.batchDate)}</td>
                                    <td className="py-1 px-3 text-slate-700">Car Fine ({c.plateNo})</td>
                                    <td className="py-1 px-3 text-slate-500">
                                      {[c.violationNo ? `#${c.violationNo}` : '', c.city ?? ''].filter(Boolean).join(' · ') || '—'}
                                    </td>
                                    <td className="py-1 px-3 text-slate-600">{c.status}</td>
                                    <td className="py-1 px-3 text-right font-mono">{formatSAR(c.amount)} SAR</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Driver Trips in Month */}
                        {row.kind === 'driver' && row.monthTrips.length > 0 && (
                          <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 flex items-center justify-between">
                              <span>
                                Trips in {monthKey} / <span className="font-arabic">رحلات الشهر</span>
                              </span>
                              <span className="font-mono text-slate-600">{row.monthTrips.length} trip(s)</span>
                            </div>
                            <table className="w-full text-[10px] border-collapse">
                              <thead className="bg-slate-50 text-slate-500 border-t border-slate-200">
                                <tr>
                                  <th className="py-1 px-3 text-left">Trip #</th>
                                  <th className="py-1 px-3 text-left">Date</th>
                                  <th className="py-1 px-3 text-left">Route</th>
                                  <th className="py-1 px-3 text-left">Cargo</th>
                                  <th className="py-1 px-3 text-right">Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {row.monthTrips.map((tr) => (
                                  <tr key={tr.id} className="border-t border-slate-200">
                                    <td className="py-1 px-3 font-mono">{tr.tripNo || '—'}</td>
                                    <td className="py-1 px-3 font-mono text-slate-600">
                                      {formatDateDisplay(tr.departureDate || tr.deliveryDate)}
                                    </td>
                                    <td className="py-1 px-3">{tr.origin} → {tr.destination}</td>
                                    <td className="py-1 px-3 text-slate-600">{tr.cargo || '—'}</td>
                                    <td className="py-1 px-3 text-right">{tr.status}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Driver Fleet Issues in Month */}
                        {row.kind === 'driver' && row.monthFleetIssues.length > 0 && (
                          <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 flex items-center justify-between">
                              <span>
                                Fleet Issues ({row.plateNo}) in {monthKey} /{' '}
                                <span className="font-arabic">أعطال المركبة</span>
                              </span>
                              <span className="font-mono text-slate-600">{row.monthFleetIssues.length} issue(s)</span>
                            </div>
                            <table className="w-full text-[10px] border-collapse">
                              <tbody>
                                {row.monthFleetIssues.map((fi) => (
                                  <tr key={fi.id} className="border-t border-slate-200">
                                    <td className="py-1 px-3 font-mono text-slate-500">{formatDateDisplay(fi.date)}</td>
                                    <td className="py-1 px-3">{fi.company}</td>
                                    <td className="py-1 px-3">{fi.issue}</td>
                                    <td className="py-1 px-3 text-right font-mono">{formatSAR(fi.penaltyAmount)} SAR</td>
                                    <td className="py-1 px-3 text-right">{fi.status}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                        {/* Cash / Vouchers Paid in Month (Both Employees & Drivers) */}
                        {row.monthVouchers.length > 0 && (
                          <div className="border border-slate-200 rounded-lg overflow-hidden">
                            <div className="bg-slate-100 px-3 py-1.5 font-semibold text-slate-700 flex items-center justify-between">
                              <span>
                                Cash &amp; Vouchers Paid in {monthKey} /{' '}
                                <span className="font-arabic">السندات والمدفوعات</span>
                              </span>
                              <span className="font-mono text-slate-800">
                                Total: {formatSAR(row.monthVouchers.reduce((s, v) => s + v.amount, 0))} SAR
                              </span>
                            </div>
                            <table className="w-full text-[10px] border-collapse">
                              <tbody>
                                {row.monthVouchers.map((v) => (
                                  <tr key={v.id} className="border-t border-slate-200">
                                    <td className="py-1 px-3 font-mono">{v.voucherNo}</td>
                                    <td className="py-1 px-3 font-mono text-slate-500">{formatDateDisplay(v.date)}</td>
                                    <td className="py-1 px-3">{v.descriptionEn}</td>
                                    <td className="py-1 px-3 text-slate-500">{v.paymentMethod}</td>
                                    <td className="py-1 px-3 text-right font-mono font-semibold">{formatSAR(v.amount)} SAR</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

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
