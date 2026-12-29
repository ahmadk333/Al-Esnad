import * as XLSX from 'xlsx';
import type {
  AttendanceCode,
  AttendanceSheet,
  CarPenalty,
  CarPenaltyStatus,
  CustomerCar,
  CustomerCarStatus,
  Driver,
  DriverPenalty,
  DriverPenaltyStatus,
  DriverStatus,
  Employee,
  FleetIssue,
  FleetIssueStatus,
  PaymentMethod,
  Trip,
  TripStatus,
  Voucher,
  VoucherSource,
} from '../types/domain';
import type { ExcelImportTarget } from './excelImportEvent';
import { makeSafeId } from './formatters';

export interface WorkspaceSnapshotData {
  drivers: Driver[];
  trips: Trip[];
  employees: Employee[];
  attendance: AttendanceSheet[];
  vouchers: Voucher[];
  driverPenalties: DriverPenalty[];
  carPenalties: CarPenalty[];
  fleetIssues: FleetIssue[];
  customerCars: CustomerCar[];
}

export type PreviewAction = 'new' | 'update' | 'skip';

export interface ImportPreviewRow<T = unknown> {
  rowNum: number;
  action: PreviewAction;
  label: string;
  summary: string;
  reason?: string;
  record?: T;
}

export interface ParsedWorkbook {
  sheetNames: string[];
  workbook: XLSX.WorkBook;
}

export interface ImportPlan {
  target: ExcelImportTarget;
  rows: ImportPreviewRow[];
  counts: { newCount: number; updateCount: number; skipCount: number };
  nextData: Partial<WorkspaceSnapshotData>;
}

export async function readExcelFile(file: File): Promise<ParsedWorkbook> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  return {
    sheetNames: workbook.SheetNames,
    workbook,
  };
}

function normKey(key: string): string {
  return key
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '')
    .trim();
}

function normStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

function normCompare(val: string | undefined): string {
  return (val ?? '').toLowerCase().replace(/\s+/g, '').trim();
}

function parseNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const cleaned = normStr(val).replace(/sar|ر\.?س|,|\s/gi, '');
  if (!cleaned) return fallback;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function parseDateIso(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    // Excel serial date
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = normStr(val);
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  // YYYY/MM/DD
  const ymd = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return s.slice(0, 24);
}

function buildRowMap(raw: Record<string, unknown>): Map<string, unknown> {
  const m = new Map<string, unknown>();
  for (const [k, v] of Object.entries(raw)) {
    m.set(normKey(k), v);
  }
  return m;
}

function pick(rowMap: Map<string, unknown>, aliases: string[]): unknown {
  for (const alias of aliases) {
    const key = normKey(alias);
    if (rowMap.has(key)) {
      const val = rowMap.get(key);
      if (val !== null && val !== undefined && String(val).trim() !== '') return val;
    }
  }
  return '';
}

function parseDriverStatus(val: unknown): DriverStatus {
  const s = normStr(val).toLowerCase();
  if (s.includes('fired') || s.includes('terminat') || s.includes('dismiss') || s.includes('مفصول') || s.includes('فصل')) {
    return 'Fired';
  }
  if (s.includes('left') || s.includes('resign') || s.includes('exit') || s.includes('مغادر') || s.includes('غادر')) {
    return 'Left';
  }
  return 'Current';
}

function parseTripStatus(val: unknown): TripStatus {
  const s = normStr(val).toLowerCase();
  if (s.includes('cancel') || s.includes('ملغ')) return 'Cancelled';
  if (s.includes('transit') || s.includes('active') || s.includes('قيد')) return 'In Transit';
  if (s.includes('sched') || s.includes('مجدول')) return 'Scheduled';
  return 'Completed';
}

function parsePaymentMethod(val: unknown): PaymentMethod {
  const s = normStr(val).toLowerCase();
  if (s.includes('bank') || s.includes('transfer') || s.includes('تحويل') || s.includes('بنك')) return 'Bank Transfer';
  if (s.includes('cheque') || s.includes('check') || s.includes('شيك')) return 'Cheque';
  return 'Cash';
}

function parseVoucherSource(val: unknown): VoucherSource {
  const s = normStr(val).toLowerCase();
  if (s.includes('monthly') || s.includes('كشف') || s.includes('شهري')) return 'Monthly Cash';
  return 'Exchange Order';
}

function parseDriverPenaltyStatus(val: unknown): DriverPenaltyStatus {
  const s = normStr(val).toLowerCase();
  if (s.includes('deduct') || s.includes('مخصوم') || s.includes('paid')) return 'Deducted';
  if (s.includes('waiv') || s.includes('معف')) return 'Waived';
  return 'Outstanding';
}

function parseCarPenaltyStatus(val: unknown): CarPenaltyStatus {
  const s = normStr(val).toLowerCase();
  if (s.includes('paid') || s.includes('مدفوع')) return 'Paid';
  if (s.includes('disput') || s.includes('معترض')) return 'Disputed';
  return 'Unpaid';
}

function parseFleetIssueStatus(val: unknown): FleetIssueStatus {
  const s = normStr(val).toLowerCase();
  if (s.includes('resolv') || s.includes('closed') || s.includes('done') || s.includes('حل') || s.includes('مغلق')) {
    return 'Resolved';
  }
  return 'Open';
}

function parseCustomerCarStatus(val: unknown): CustomerCarStatus {
  const s = normStr(val).toLowerCase();
  if (s.includes('deliver') || s.includes('تسليم')) return 'Delivered';
  return 'Present Here';
}

function parseAttendanceCode(val: unknown): AttendanceCode {
  const s = normStr(val).toUpperCase();
  if (s === 'P' || s === 'PRESENT' || s === 'ح' || s === 'حاضر') return 'P';
  if (s === 'A' || s === 'ABSENT' || s === 'غ' || s === 'غائب') return 'A';
  if (s === 'L' || s === 'LEAVE' || s === 'إ' || s === 'اجازة' || s === 'إجازة') return 'L';
  if (s === 'S' || s === 'SICK' || s === 'م' || s === 'مرضي') return 'S';
  if (s === 'H' || s === 'HOLIDAY' || s === 'ع' || s === 'عطلة') return 'H';
  if (s === 'W' || s === 'WEEKEND' || s === 'WEEK OFF') return 'W';
  return '';
}

function getSheetRows(workbook: XLSX.WorkBook, sheetName: string): Record<string, unknown>[] {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
}

export function buildImportPlan(
  target: ExcelImportTarget,
  workbook: XLSX.WorkBook,
  sheetName: string,
  current: WorkspaceSnapshotData,
  options: { updateExisting: boolean; attendanceMonthKey: string }
): ImportPlan {
  const rawRows = getSheetRows(workbook, sheetName);
  const rows: ImportPreviewRow[] = [];
  let newCount = 0;
  let updateCount = 0;
  let skipCount = 0;
  const nextData: Partial<WorkspaceSnapshotData> = {};

  const track = (action: PreviewAction) => {
    if (action === 'new') newCount += 1;
    else if (action === 'update') updateCount += 1;
    else skipCount += 1;
  };

  if (target === 'drivers') {
    const list = [...current.drivers];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const nameEn = normStr(pick(m, ['Driver Name', 'Name', 'Name En', 'Driver', 'اسم السائق', 'الاسم']));
      if (!nameEn) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: '—', summary: '', reason: 'Missing driver name' });
        return;
      }
      const iqamaNo = normStr(pick(m, ['Iqama No', 'Iqama', 'ID No', 'رقم الإقامة', 'الإقامة']));
      const matchIdx = list.findIndex(
        (d) =>
          (iqamaNo && normCompare(d.iqamaNo) === normCompare(iqamaNo)) ||
          normCompare(d.nameEn) === normCompare(nameEn)
      );
      const statusRaw = pick(m, ['Status', 'الحالة']);
      const status = statusRaw ? parseDriverStatus(statusRaw) : matchIdx >= 0 ? list[matchIdx].status : 'Current';

      const base: Driver = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('drv'),
        driverNo: normStr(pick(m, ['No', '#', 'Driver No', 'رقم'])) || (matchIdx >= 0 ? list[matchIdx].driverNo : String(list.length + 1)),
        nameEn,
        nameAr: normStr(pick(m, ['Arabic Name', 'Name Ar', 'الاسم بالعربية'])) || (matchIdx >= 0 ? list[matchIdx].nameAr : ''),
        iqamaNo: iqamaNo || (matchIdx >= 0 ? list[matchIdx].iqamaNo : ''),
        mobile: normStr(pick(m, ['Mobile', 'Phone', 'Mobile No', 'رقم الجوال', 'الجوال'])) || (matchIdx >= 0 ? list[matchIdx].mobile : ''),
        carType: normStr(pick(m, ['Car Type', 'Vehicle Type', 'Vehicle', 'نوع المركبة'])) || (matchIdx >= 0 ? list[matchIdx].carType : ''),
        plateNo: normStr(pick(m, ['Plate No', 'Plate', 'رقم اللوحة', 'اللوحة'])) || (matchIdx >= 0 ? list[matchIdx].plateNo : ''),
        plateAr: normStr(pick(m, ['Plate Arabic', 'Plate Ar', 'اللوحة بالعربية'])) || (matchIdx >= 0 ? list[matchIdx].plateAr : ''),
        branch: normStr(pick(m, ['Branch', 'City', 'الفرع'])) || (matchIdx >= 0 ? list[matchIdx].branch : 'Jeddah'),
        joiningDate: parseDateIso(pick(m, ['Joining Date', 'Joined', 'Join Date', 'تاريخ الالتحاق'])) || (matchIdx >= 0 ? list[matchIdx].joiningDate : ''),
        leftDate: parseDateIso(pick(m, ['Left Date', 'Fired Date', 'Exit Date', 'تاريخ المغادرة', 'تاريخ الفصل'])) || (matchIdx >= 0 ? list[matchIdx].leftDate : ''),
        status,
        notes: normStr(pick(m, ['Notes', 'Remarks', 'ملاحظات'])) || (matchIdx >= 0 ? list[matchIdx].notes : ''),
      };

      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: nameEn, summary: `${status} · ${base.plateNo || '—'}`, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = base;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: nameEn, summary: `${status} · ${base.plateNo || '—'}`, record: base });
      } else {
        list.push(base);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: nameEn, summary: `${status} · ${base.plateNo || '—'}`, record: base });
      }
    });
    nextData.drivers = list;
  } else if (target === 'trips') {
    const list = [...current.trips];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const driverName = normStr(pick(m, ['Driver', 'Driver Name', 'اسم السائق', 'السائق']));
      const origin = normStr(pick(m, ['Origin', 'From', 'من'])) || 'Jeddah';
      const destination = normStr(pick(m, ['Destination', 'To', 'إلى', 'الى'])) || 'Riyadh';
      if (!driverName) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: '—', summary: `${origin} → ${destination}`, reason: 'Missing driver name' });
        return;
      }
      const tripNo = normStr(pick(m, ['Trip No', 'Trip #', 'No', 'رقم الرحلة']));
      const departureDate = parseDateIso(pick(m, ['Departure Date', 'Departure', 'Date', 'تاريخ المغادرة', 'التاريخ']));
      const deliveryDate = parseDateIso(pick(m, ['Delivery Date', 'Delivery', 'تاريخ التسليم']));
      const matchedDriver = current.drivers.find(
        (d) =>
          normCompare(d.nameEn) === normCompare(driverName) ||
          (d.nameAr && normCompare(d.nameAr) === normCompare(driverName))
      );
      const driverId = matchedDriver?.id ?? makeSafeId('drv');
      const matchIdx = list.findIndex(
        (t) =>
          (tripNo && normCompare(t.tripNo) === normCompare(tripNo)) ||
          (normCompare(t.driverName) === normCompare(driverName) &&
            departureDate &&
            t.departureDate === departureDate &&
            normCompare(t.origin) === normCompare(origin) &&
            normCompare(t.destination) === normCompare(destination))
      );
      const status = parseTripStatus(pick(m, ['Status', 'الحالة']));
      const rec: Trip = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('trp'),
        tripNo: tripNo || (matchIdx >= 0 ? list[matchIdx].tripNo : `TRP-${String(list.length + 1).padStart(3, '0')}`),
        driverId: matchedDriver?.id ?? (matchIdx >= 0 ? list[matchIdx].driverId : driverId),
        driverName: matchedDriver?.nameEn ?? driverName,
        departureDate,
        deliveryDate,
        origin,
        destination,
        cargo: normStr(pick(m, ['Cargo', 'Load', 'الحمولة'])),
        status,
        notes: normStr(pick(m, ['Notes', 'Remarks', 'ملاحظات'])),
      };
      if (!matchedDriver && matchIdx < 0) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: driverName, summary: `${origin} → ${destination}`, reason: 'Driver not found in Drivers list' });
        return;
      }
      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: rec.driverName, summary: `${origin} → ${destination}`, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = rec;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: rec.driverName, summary: `${origin} → ${destination} · ${status}`, record: rec });
      } else {
        list.unshift(rec);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: rec.driverName, summary: `${origin} → ${destination} · ${status}`, record: rec });
      }
    });
    nextData.trips = list;
  } else if (target === 'employees') {
    const list = [...current.employees];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const nameEn = normStr(pick(m, ['Employee Name', 'Name', 'Name En', 'اسم الموظف', 'الاسم']));
      if (!nameEn) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: '—', summary: '', reason: 'Missing employee name' });
        return;
      }
      const iqamaNo = normStr(pick(m, ['Iqama No', 'Iqama', 'رقم الإقامة', 'الإقامة']));
      const matchIdx = list.findIndex(
        (e) =>
          (iqamaNo && normCompare(e.iqamaNo) === normCompare(iqamaNo)) ||
          normCompare(e.nameEn) === normCompare(nameEn)
      );
      const rec: Employee = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('emp'),
        serialNo: matchIdx >= 0 ? list[matchIdx].serialNo : list.length + 1,
        nameEn,
        nameAr: normStr(pick(m, ['Arabic Name', 'Name Ar', 'الاسم بالعربية'])) || (matchIdx >= 0 ? list[matchIdx].nameAr : ''),
        designationEn: normStr(pick(m, ['Designation', 'Position', 'Role', 'Job Title', 'المسمى الوظيفي'])) || (matchIdx >= 0 ? list[matchIdx].designationEn : 'Staff'),
        designationAr: normStr(pick(m, ['Designation Ar', 'المسمى بالعربية'])) || (matchIdx >= 0 ? list[matchIdx].designationAr : ''),
        iqamaNo: iqamaNo || (matchIdx >= 0 ? list[matchIdx].iqamaNo : ''),
        mobile: normStr(pick(m, ['Mobile', 'Phone', 'رقم الجوال', 'الجوال'])) || (matchIdx >= 0 ? list[matchIdx].mobile : ''),
        dateOfBirth: parseDateIso(pick(m, ['DOB', 'Date of Birth', 'تاريخ الميلاد'])) || (matchIdx >= 0 ? list[matchIdx].dateOfBirth : ''),
        joiningDate: parseDateIso(pick(m, ['Joining Date', 'Join Date', 'تاريخ الالتحاق'])) || (matchIdx >= 0 ? list[matchIdx].joiningDate : ''),
        branch: normStr(pick(m, ['Branch', 'City', 'الفرع'])) || (matchIdx >= 0 ? list[matchIdx].branch : 'Jeddah'),
        basicSalary: parseNum(pick(m, ['Basic Salary', 'Basic', 'Salary', 'الراتب الأساسي']), matchIdx >= 0 ? list[matchIdx].basicSalary : 0),
        allowances: parseNum(pick(m, ['Allowances', 'Allowance', 'البدلات']), matchIdx >= 0 ? list[matchIdx].allowances : 0),
        deductions: parseNum(pick(m, ['Deductions', 'Deduction', 'الخصومات']), matchIdx >= 0 ? list[matchIdx].deductions : 0),
        notes: normStr(pick(m, ['Notes', 'Remarks', 'ملاحظات'])) || (matchIdx >= 0 ? list[matchIdx].notes : ''),
      };
      const net = Math.max(0, rec.basicSalary + rec.allowances - rec.deductions);
      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: nameEn, summary: `Net ${net} SAR`, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = rec;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: nameEn, summary: `Net ${net} SAR · ${rec.branch}`, record: rec });
      } else {
        list.push(rec);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: nameEn, summary: `Net ${net} SAR · ${rec.branch}`, record: rec });
      }
    });
    nextData.employees = list;
  } else if (target === 'attendance') {
    const monthKey = options.attendanceMonthKey || new Date().toISOString().slice(0, 7);
    const list = current.attendance.map((s) => ({
      ...s,
      records: { ...s.records },
    }));
    let sheetIdx = list.findIndex((s) => s.monthKey === monthKey);
    if (sheetIdx < 0) {
      list.push({ id: monthKey, monthKey, records: {} });
      sheetIdx = list.length - 1;
    }
    const sheet = list[sheetIdx];

    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const empName = normStr(pick(m, ['Employee', 'Employee Name', 'Name', 'اسم الموظف', 'الموظف']));
      const iqama = normStr(pick(m, ['Iqama', 'Iqama No', 'رقم الإقامة']));
      const emp = current.employees.find(
        (e) =>
          (iqama && normCompare(e.iqamaNo) === normCompare(iqama)) ||
          (empName && (normCompare(e.nameEn) === normCompare(empName) || normCompare(e.nameAr) === normCompare(empName)))
      );
      if (!emp) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: empName || '—', summary: monthKey, reason: 'Employee not found' });
        return;
      }

      const dayMap: Record<string, AttendanceCode> = { ...(sheet.records[emp.id] ?? {}) };
      let changedDays = 0;
      for (const [k, v] of Object.entries(raw)) {
        const cleanDay = k.trim();
        if (/^(?:[1-9]|[12]\d|3[01])$/.test(cleanDay)) {
          const code = parseAttendanceCode(v);
          if (code || normStr(v) === '') {
            dayMap[String(Number(cleanDay))] = code;
            if (code) changedDays += 1;
          }
        }
      }
      sheet.records[emp.id] = dayMap;
      track('update');
      rows.push({ rowNum: idx + 2, action: 'update', label: emp.nameEn, summary: `${monthKey} · ${changedDays} days marked` });
    });
    nextData.attendance = list;
  } else if (target === 'vouchers') {
    const list = [...current.vouchers];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const voucherNo = normStr(pick(m, ['Voucher No', 'Voucher #', 'Ref', 'No', 'رقم السند', 'رقم الأمر']));
      const paidToEn = normStr(pick(m, ['Paid To', 'Beneficiary', 'Paid To En', 'Payee', 'يصرف لـ', 'المستفيد']));
      const amount = parseNum(pick(m, ['Amount', 'Total', 'SAR', 'المبلغ']), 0);
      if (!paidToEn || amount <= 0) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: paidToEn || '—', summary: `${amount} SAR`, reason: 'Missing payee or amount' });
        return;
      }
      const date = parseDateIso(pick(m, ['Date', 'التاريخ'])) || new Date().toISOString().slice(0, 10);
      const monthKey = /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : new Date().toISOString().slice(0, 7);
      const matchIdx = voucherNo ? list.findIndex((v) => normCompare(v.voucherNo) === normCompare(voucherNo)) : -1;

      const rec: Voucher = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('vch'),
        voucherNo: voucherNo || `EO-${String(list.length + 1).padStart(3, '0')}`,
        date,
        monthKey,
        paidToEn,
        paidToAr: normStr(pick(m, ['Paid To Ar', 'Arabic Name', 'المستفيد بالعربية'])),
        descriptionEn: normStr(pick(m, ['Description', 'Details', 'Reason', 'البيان', 'الوصف'])) || 'Imported voucher',
        descriptionAr: normStr(pick(m, ['Description Ar', 'البيان بالعربية'])),
        invoiceNo: normStr(pick(m, ['Invoice No', 'Invoice', 'رقم الفاتورة'])),
        paymentMethod: parsePaymentMethod(pick(m, ['Payment Method', 'Method', 'طريقة الدفع'])),
        amount,
        preparedBy: normStr(pick(m, ['Prepared By', 'إعداد'])),
        source: parseVoucherSource(pick(m, ['Source', 'Type', 'المصدر'])),
        notes: normStr(pick(m, ['Notes', 'Remarks', 'ملاحظات'])),
      };

      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: rec.voucherNo, summary: `${paidToEn} · ${amount} SAR`, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = rec;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: rec.voucherNo, summary: `${paidToEn} · ${amount} SAR`, record: rec });
      } else {
        list.unshift(rec);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: rec.voucherNo, summary: `${paidToEn} · ${amount} SAR`, record: rec });
      }
    });
    nextData.vouchers = list;
  } else if (target === 'driver-penalties') {
    const list = [...current.driverPenalties];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const driverName = normStr(pick(m, ['Driver', 'Driver Name', 'اسم السائق', 'السائق']));
      const amount = parseNum(pick(m, ['Amount', 'Penalty Amount', 'المبلغ', 'الغرامة']), 0);
      const matchedDriver = current.drivers.find(
        (d) =>
          normCompare(d.nameEn) === normCompare(driverName) ||
          (d.nameAr && normCompare(d.nameAr) === normCompare(driverName))
      );
      if (!driverName || !matchedDriver || amount <= 0) {
        track('skip');
        rows.push({
          rowNum: idx + 2,
          action: 'skip',
          label: driverName || '—',
          summary: `${amount} SAR`,
          reason: !matchedDriver ? 'Driver not found' : 'Missing amount',
        });
        return;
      }
      const date = parseDateIso(pick(m, ['Date', 'التاريخ'])) || new Date().toISOString().slice(0, 10);
      const penaltyType = normStr(pick(m, ['Penalty Type', 'Type', 'نوع المخالفة'])) || 'Other';
      const matchIdx = list.findIndex(
        (p) =>
          p.driverId === matchedDriver.id &&
          p.date === date &&
          p.amount === amount &&
          normCompare(p.penaltyType) === normCompare(penaltyType)
      );
      const rec: DriverPenalty = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('dpen'),
        driverId: matchedDriver.id,
        driverName: matchedDriver.nameEn,
        date,
        time: normStr(pick(m, ['Time', 'الوقت'])),
        penaltyType,
        remarks: normStr(pick(m, ['Remarks', 'Notes', 'ملاحظات'])),
        amount,
        status: parseDriverPenaltyStatus(pick(m, ['Status', 'الحالة'])),
      };
      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: rec.driverName, summary: `${penaltyType} · ${amount} SAR`, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = rec;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: rec.driverName, summary: `${penaltyType} · ${amount} SAR`, record: rec });
      } else {
        list.unshift(rec);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: rec.driverName, summary: `${penaltyType} · ${amount} SAR`, record: rec });
      }
    });
    nextData.driverPenalties = list;
  } else if (target === 'car-penalties') {
    const list = [...current.carPenalties];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const plateNo = normStr(pick(m, ['Plate No', 'Plate', 'رقم اللوحة', 'اللوحة']));
      const amount = parseNum(pick(m, ['Amount', 'Fine', 'المبلغ', 'الغرامة']), 0);
      if (!plateNo || amount <= 0) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: plateNo || '—', summary: `${amount} SAR`, reason: 'Missing plate or amount' });
        return;
      }
      const violationNo = normStr(pick(m, ['Violation No', 'Violation #', 'Ticket No', 'رقم المخالفة']));
      const date = parseDateIso(pick(m, ['Date', 'التاريخ']));
      const batchDate = parseDateIso(pick(m, ['Batch Date', 'Report Date', 'تاريخ الكشف'])) || date || new Date().toISOString().slice(0, 10);
      const matchIdx = list.findIndex(
        (c) =>
          (violationNo && normCompare(c.violationNo) === normCompare(violationNo)) ||
          (normCompare(c.plateNo) === normCompare(plateNo) && date && c.date === date && c.amount === amount)
      );
      const rec: CarPenalty = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('cpen'),
        batchDate,
        serialNo: matchIdx >= 0 ? list[matchIdx].serialNo : list.length + 1,
        mark: normStr(pick(m, ['Mark', 'Car Type', 'Vehicle', 'النوع', 'العلامة'])),
        plateNo,
        amount,
        date,
        time: normStr(pick(m, ['Time', 'الوقت'])),
        city: normStr(pick(m, ['City', 'المدينة'])),
        violationNo,
        remarks: normStr(pick(m, ['Remarks', 'Notes', 'ملاحظات'])),
        status: parseCarPenaltyStatus(pick(m, ['Status', 'الحالة'])),
      };
      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: plateNo, summary: `${amount} SAR · ${rec.status}`, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = rec;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: plateNo, summary: `${amount} SAR · ${rec.status}`, record: rec });
      } else {
        list.unshift(rec);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: plateNo, summary: `${amount} SAR · ${rec.status}`, record: rec });
      }
    });
    nextData.carPenalties = list;
  } else if (target === 'fleet-issues') {
    const list = [...current.fleetIssues];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const plateNo = normStr(pick(m, ['Plate No', 'Plate', 'رقم اللوحة', 'اللوحة']));
      const issue = normStr(pick(m, ['Issue', 'Problem', 'Description', 'العطل', 'المشكلة']));
      if (!plateNo || !issue) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: plateNo || '—', summary: issue, reason: 'Missing plate or issue' });
        return;
      }
      const date = parseDateIso(pick(m, ['Date', 'التاريخ'])) || new Date().toISOString().slice(0, 10);
      const matchIdx = list.findIndex(
        (f) => normCompare(f.plateNo) === normCompare(plateNo) && f.date === date && normCompare(f.issue) === normCompare(issue)
      );
      const rec: FleetIssue = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('iss'),
        date,
        company: normStr(pick(m, ['Company', 'Client', 'Customer', 'الشركة', 'العميل'])) || 'DAYIM',
        carType: normStr(pick(m, ['Car Type', 'Vehicle Type', 'نوع المركبة'])),
        plateNo,
        issue,
        penaltyAmount: parseNum(pick(m, ['Penalty Amount', 'Penalty', 'Amount', 'الغرامة', 'المبلغ']), 0),
        status: parseFleetIssueStatus(pick(m, ['Status', 'الحالة'])),
      };
      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: plateNo, summary: issue, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = rec;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: plateNo, summary: `${issue} · ${rec.status}`, record: rec });
      } else {
        list.unshift(rec);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: plateNo, summary: `${issue} · ${rec.status}`, record: rec });
      }
    });
    nextData.fleetIssues = list;
  } else if (target === 'customer-cars') {
    const list = [...current.customerCars];
    rawRows.forEach((raw, idx) => {
      const m = buildRowMap(raw);
      const plateNo = normStr(pick(m, ['Plate No', 'Plate', 'رقم اللوحة', 'اللوحة']));
      const make = normStr(pick(m, ['Make', 'Model', 'Car', 'Brand', 'الشركة المصنعة', 'الماركة', 'السيارة']));
      if (!plateNo) {
        track('skip');
        rows.push({ rowNum: idx + 2, action: 'skip', label: '—', summary: make, reason: 'Missing plate number' });
        return;
      }
      const listDate = parseDateIso(pick(m, ['List Date', 'Date', 'تاريخ القائمة', 'التاريخ']));
      const matchIdx = list.findIndex((c) => normCompare(c.plateNo) === normCompare(plateNo));
      const rec: CustomerCar = {
        id: matchIdx >= 0 ? list[matchIdx].id : makeSafeId('ccar'),
        serialNo: matchIdx >= 0 ? list[matchIdx].serialNo : list.length + 1,
        listDate: listDate || (matchIdx >= 0 ? list[matchIdx].listDate : new Date().toISOString().slice(0, 10)),
        vehicleType: normStr(pick(m, ['Vehicle Type', 'Type', 'نوع المركبة'])) || (matchIdx >= 0 ? list[matchIdx].vehicleType : ''),
        make: make || (matchIdx >= 0 ? list[matchIdx].make : 'Car'),
        plateNo,
        origin: normStr(pick(m, ['Origin', 'From', 'من'])) || (matchIdx >= 0 ? list[matchIdx].origin : ''),
        destination: normStr(pick(m, ['Destination', 'To', 'إلى', 'الى'])) || (matchIdx >= 0 ? list[matchIdx].destination : ''),
        status: parseCustomerCarStatus(pick(m, ['Status', 'الحالة'])),
        dateReceived: parseDateIso(pick(m, ['Date Received', 'Received', 'تاريخ الاستلام'])) || (matchIdx >= 0 ? list[matchIdx].dateReceived : ''),
        dateDelivered: parseDateIso(pick(m, ['Date Delivered', 'Delivered', 'تاريخ التسليم'])) || (matchIdx >= 0 ? list[matchIdx].dateDelivered : ''),
        notes: normStr(pick(m, ['Notes', 'Remarks', 'ملاحظات'])) || (matchIdx >= 0 ? list[matchIdx].notes : ''),
      };
      if (matchIdx >= 0) {
        if (!options.updateExisting) {
          track('skip');
          rows.push({ rowNum: idx + 2, action: 'skip', label: plateNo, summary: `${rec.make} · ${rec.status}`, reason: 'Already exists' });
          return;
        }
        list[matchIdx] = rec;
        track('update');
        rows.push({ rowNum: idx + 2, action: 'update', label: plateNo, summary: `${rec.make} · ${rec.status}`, record: rec });
      } else {
        list.push(rec);
        track('new');
        rows.push({ rowNum: idx + 2, action: 'new', label: plateNo, summary: `${rec.make} · ${rec.status}`, record: rec });
      }
    });
    nextData.customerCars = list;
  }

  return {
    target,
    rows,
    counts: { newCount, updateCount, skipCount },
    nextData,
  };
}
