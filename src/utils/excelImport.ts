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

export type ImportUpdateMode = 'update-and-fill' | 'fill-missing' | 'new-only' | 'replace-exact';

export type PreviewAction = 'new' | 'update' | 'unchanged' | 'skip' | 'remove';

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface ImportPreviewRow<T = unknown> {
  rowNum: number;
  sheetName?: string;
  target: ExcelImportTarget;
  action: PreviewAction;
  label: string;
  summary: string;
  changes?: FieldChange[];
  reason?: string;
  record?: T;
}

export interface ImportCounts {
  newCount: number;
  updateCount: number;
  unchangedCount: number;
  skipCount: number;
  removeCount: number;
}

export interface ParsedWorkbook {
  sheetNames: string[];
  workbook: XLSX.WorkBook;
}

export type RemovedIdsMap = Partial<Record<keyof WorkspaceSnapshotData, string[]>>;

export interface ImportPlan {
  target: ExcelImportTarget;
  rows: ImportPreviewRow[];
  counts: ImportCounts;
  nextData: Partial<WorkspaceSnapshotData>;
  removedIds: RemovedIdsMap;
  headerRowNum: number;
  headers: string[];
  maxHeaderScan: number;
  autoCreatedDriversCount: number;
  dataRowsInFile: number;
  footerStoppedAtRow?: number;
}

export interface SheetSyncResult {
  sheetName: string;
  target: ExcelImportTarget | 'ignore';
  rows: ImportPreviewRow[];
  counts: ImportCounts;
  headerRowNum: number;
  headers: string[];
  maxHeaderScan: number;
  dataRowsInFile: number;
  footerStoppedAtRow?: number;
}

export interface WorkbookSyncPlan {
  sheets: SheetSyncResult[];
  rows: ImportPreviewRow[];
  counts: ImportCounts;
  nextData: Partial<WorkspaceSnapshotData>;
  removedIds: RemovedIdsMap;
  changedTargets: ExcelImportTarget[];
  autoCreatedDriversCount: number;
  dataRowsInFile: number;
}

export interface SheetColumnOverride {
  headerRow?: number; // 1-based Excel row number; undefined = auto-detect
  plateColumn?: string; // explicit Excel column header name for plateNo
  nameColumn?: string; // explicit Excel column header name for driver/employee name
}

export interface ImportOptions {
  updateMode: ImportUpdateMode;
  attendanceMonthKey: string;
  sheetOverrides?: Record<string, SheetColumnOverride>;
  autoCreateMissingDrivers?: boolean;
  allowMultiplePerPlate?: boolean;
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
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, '')
    .trim();
}

function normStr(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\s+/g, ' ').trim();
}

function normCompare(val: string | undefined): string {
  return (val ?? '')
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, '')
    .trim();
}

export function normPlate(val: string | undefined): string {
  return (val ?? '').toLowerCase().replace(/[\s\-–—_\/\\.]+/g, '').trim();
}

const SAUDI_PLATE_RE = /^(?:[a-z]{2,4}[\s\-–—_\/]*\d{1,4}|\d{1,4}[\s\-–—_\/]*[a-z]{2,4}|[\u0621-\u064A](?:[\s\-–—_]*[\u0621-\u064A]){1,3}[\s\-–—_\/]*\d{1,4}|\d{1,4}[\s\-–—_\/]*[\u0621-\u064A](?:[\s\-–—_]*[\u0621-\u064A]){1,3})$/i;

const INVALID_PLATE_WORDS = new Set([
  'car', 'cars', 'type', 'make', 'model', 'vehicle', 'truck', 'trailer', 'head', 'pickup', 'van', 'bus',
  'plate', 'plateno', 'number', 'no', 'none', 'na', 'nil', 'pending', 'total', 'subtotal', 'grandtotal',
  'summary', 'count', 'notes', 'note', 'source', 'status', 'delivered', 'present', 'presenthere',
  'returned', 'returend', 'paid', 'unpaid', 'open', 'resolved', 'jeddah', 'riyadh', 'dammam', 'madina',
  'رأس', 'راس', 'سيارة', 'سيارات', 'شاحنة', 'مقطورة', 'نوع', 'النوع', 'الاجمالي', 'الإجمالي', 'المجموع', 'ملاحظات',
]);

function isLikelyPlateValue(val: unknown): boolean {
  const s = normStr(val);
  if (!s || s.length < 4 || s.length > 18) return false;
  return SAUDI_PLATE_RE.test(s);
}

/**
 * Rejects generic words ("Car", "Type", "Total", "Present Here", etc.) from ever being saved as a vehicle plate.
 * Real vehicle plates / chassis numbers always contain at least one digit.
 */
function isRealPlateValue(val: unknown): boolean {
  const s = normStr(val);
  if (!s || s.length < 3 || s.length > 24) return false;
  const compact = s.toLowerCase().replace(/[\s\-–—_\/\\.]+/g, '');
  if (INVALID_PLATE_WORDS.has(compact) || INVALID_PLATE_WORDS.has(s.toLowerCase())) return false;
  // Must contain at least one digit (e.g. "UER - 7042", "4324KXA", "أ ب ج 1234", or chassis)
  if (!/\d/.test(s)) return false;
  // Reject pure count labels like "33 cars"
  if (/^\d+\s*(cars?|vehicles?|items?|rows?|سيارة|سيارات)$/i.test(s)) return false;
  return true;
}

function isFooterTotalOrNotesRow(row: unknown[]): boolean {
  const vals = row.map(normStr).filter(Boolean);
  if (vals.length === 0) return false;
  const hasPlate = vals.some((v) => isLikelyPlateValue(v));
  const hasIqama = vals.some((v) => /^(?:1|2|05)\d{8,9}$/.test(v.replace(/\s+/g, '')));
  if (hasPlate || hasIqama) return false;

  const first = vals[0].toLowerCase();
  const second = (vals[1] ?? '').toLowerCase();
  const combinedFirst = `${first} ${second}`;

  if (
    first === 'total' ||
    first === 'grand total' ||
    first === 'sub total' ||
    first === 'subtotal' ||
    first.startsWith('total |') ||
    first.startsWith('total:') ||
    first.startsWith('total ') && first.includes('إجمال') ||
    first === 'الإجمالي' ||
    first === 'الاجمالي' ||
    first === 'المجموع' ||
    combinedFirst.includes('الإجمالي') && first.includes('total') ||
    combinedFirst.includes('الاجمالي') && first.includes('total')
  ) {
    return true;
  }

  // Footnote block below table (e.g. "Notes: Source: your Customer_Cars file...")
  if (
    vals.length <= 2 &&
    (first.startsWith('notes:') ||
      first.startsWith('note:') ||
      first.startsWith('source:') ||
      first.startsWith('ملاحظة:') ||
      first.startsWith('ملاحظات:'))
  ) {
    return true;
  }

  return false;
}

function isSummaryRow(data: Record<string, unknown>): boolean {
  const vals = Object.values(data).map(normStr).filter(Boolean);
  if (vals.length === 0) return false;
  // Never treat a row containing a vehicle plate or 10-digit Iqama/mobile as a summary row
  const hasEntityId = vals.some((v) => isLikelyPlateValue(v) || /^(?:1|2|05)\d{8,9}$/.test(v.replace(/\s+/g, '')));
  if (hasEntityId) return false;

  const firstVals = vals.slice(0, 3).map((v) => v.toLowerCase());
  return firstVals.some(
    (v) =>
      v === 'total' ||
      v === 'grand total' ||
      v === 'sub total' ||
      v === 'subtotal' ||
      v.startsWith('total |') ||
      v === 'total:' ||
      v === 'grand total:' ||
      v === 'count' ||
      v === 'summary' ||
      v === 'الاجمالي' ||
      v === 'الإجمالي' ||
      v === 'المجموع' ||
      v === 'اجمالي' ||
      v === 'إجمالي'
  );
}

function isEmptyCell(val: unknown): boolean {
  return val === null || val === undefined || String(val).trim() === '';
}

function parseNumStrict(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val >= 0 ? val : null;
  const cleaned = normStr(val).replace(/sar|ر\.?س|,|\s/gi, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseDateIso(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const s = normStr(val);
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  const ymd = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  // Never store arbitrary text like "Present Here" or "Delivered" in a date field!
  const jsDate = Date.parse(s);
  if (!Number.isNaN(jsDate) && /\d{4}/.test(s) && /[a-zA-Z]/.test(s)) {
    const d = new Date(jsDate);
    if (d.getUTCFullYear() >= 1990 && d.getUTCFullYear() <= 2100) {
      return d.toISOString().slice(0, 10);
    }
  }
  return '';
}

interface RowLookup {
  exact: Map<string, unknown>;
  tokens: Map<string, unknown>;
  raw: Record<string, unknown>;
}

function buildRowMap(raw: Record<string, unknown>): RowLookup {
  const exact = new Map<string, unknown>();
  const tokens = new Map<string, unknown>();
  for (const [k, v] of Object.entries(raw)) {
    const nk = normKey(k);
    if (nk && (!exact.has(nk) || isEmptyCell(exact.get(nk)))) {
      exact.set(nk, v);
    }
    // Also index bilingual/composite headers split on /, |, newline, (, ), :, -
    const parts = k.split(/[\/|\n\r():–—]+/).map(normKey).filter((p) => p.length >= 2);
    for (const p of parts) {
      if (!tokens.has(p) || isEmptyCell(tokens.get(p))) {
        tokens.set(p, v);
      }
    }
  }
  return { exact, tokens, raw };
}

function pickRaw(rowMap: RowLookup, aliases: string[], explicitHeader?: string): { found: boolean; value: unknown } {
  if (explicitHeader && Object.prototype.hasOwnProperty.call(rowMap.raw, explicitHeader)) {
    const val = rowMap.raw[explicitHeader];
    if (!isEmptyCell(val)) return { found: true, value: val };
  }
  for (const alias of aliases) {
    const key = normKey(alias);
    if (key && rowMap.exact.has(key)) {
      const val = rowMap.exact.get(key);
      if (!isEmptyCell(val)) return { found: true, value: val };
    }
  }
  for (const alias of aliases) {
    const key = normKey(alias);
    if (key && rowMap.tokens.has(key)) {
      const val = rowMap.tokens.get(key);
      if (!isEmptyCell(val)) return { found: true, value: val };
    }
  }
  // Substring fallback for descriptive headers (e.g. "Car Plate Number (KSA)")
  for (const alias of aliases) {
    const key = normKey(alias);
    if (key.length < 4) continue;
    for (const [hk, val] of rowMap.exact.entries()) {
      if (!isEmptyCell(val) && hk.includes(key)) {
        return { found: true, value: val };
      }
    }
  }
  return { found: false, value: '' };
}

function pickStr(rowMap: RowLookup, aliases: string[], explicitHeader?: string): string {
  const res = pickRaw(rowMap, aliases, explicitHeader);
  return res.found ? normStr(res.value) : '';
}

function pickDate(rowMap: RowLookup, aliases: string[]): string {
  const res = pickRaw(rowMap, aliases);
  return res.found ? parseDateIso(res.value) : '';
}

function pickNum(rowMap: RowLookup, aliases: string[]): number | null {
  const res = pickRaw(rowMap, aliases);
  return res.found ? parseNumStrict(res.value) : null;
}

const PLATE_ALIASES = [
  'Plate No', 'Plate', 'Plate Number', 'Plate Num', 'Plate #', 'PlateNo', 'Plate_No', 'Plate ID',
  'Plate Code', 'Plate Letter', 'Plate Letters', 'Veh Plate', 'Vehicle Plate No.',
  'Car Plate', 'Car Plate No', 'Car Plate Number', 'Vehicle Plate', 'Vehicle Plate No',
  'License Plate', 'Licence Plate', 'Plate/No', 'Reg No', 'Registration No', 'Registration', 'Reg #',
  'Car No', 'Car #', 'Car Number', 'Vehicle No', 'Vehicle #', 'Truck No', 'Truck #',
  'Chassis No', 'Chassis', 'VIN', 'Serial/Plate',
  'رقم اللوحة', 'رقم لوحة السيارة', 'رقم لوحة المركبة', 'لوحة السيارة', 'لوحة المركبة', 'لوحة', 'اللوحة', 'رقم السيارة', 'رقم الشاحنة',
];

const MAKE_ALIASES = [
  'Make', 'Model', 'Car Name', 'Car Make', 'Car Model', 'Brand',
  'Vehicle Name', 'Make / Model', 'Make/Model', 'Model / Make',
  'الشركة المصنعة', 'الماركة', 'اسم السيارة', 'الموديل',
];

const DRIVER_NAME_ALIASES = [
  'Driver Name', 'Driver', 'Name', 'Name En', 'Full Name', 'اسم السائق', 'السائق', 'الاسم',
];

const EMPLOYEE_NAME_ALIASES = [
  'Employee Name', 'Employee', 'Staff Name', 'Name', 'Name En', 'Full Name', 'اسم الموظف', 'الموظف', 'الاسم',
];

function parseDriverStatus(val: unknown): DriverStatus | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('fired') || s.includes('terminat') || s.includes('dismiss') || s.includes('مفصول') || s.includes('فصل')) {
    return 'Fired';
  }
  if (s.includes('left') || s.includes('resign') || s.includes('exit') || s.includes('مغادر') || s.includes('غادر')) {
    return 'Left';
  }
  if (s.includes('current') || s.includes('active') || s.includes('working') || s.includes('حالي') || s.includes('نشط')) {
    return 'Current';
  }
  return null;
}

function parseTripStatus(val: unknown): TripStatus | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('cancel') || s.includes('ملغ')) return 'Cancelled';
  if (s.includes('transit') || s.includes('active') || s.includes('قيد') || s.includes('جاري')) return 'In Transit';
  if (s.includes('sched') || s.includes('مجدول')) return 'Scheduled';
  if (s.includes('complet') || s.includes('deliver') || s.includes('done') || s.includes('مكتمل') || s.includes('تم')) return 'Completed';
  return null;
}

function parsePaymentMethod(val: unknown): PaymentMethod | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('bank') || s.includes('transfer') || s.includes('تحويل') || s.includes('بنك')) return 'Bank Transfer';
  if (s.includes('cheque') || s.includes('check') || s.includes('شيك')) return 'Cheque';
  if (s.includes('cash') || s.includes('نقد') || s.includes('كاش')) return 'Cash';
  return null;
}

function parseVoucherSource(val: unknown): VoucherSource | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('monthly') || s.includes('كشف') || s.includes('شهري')) return 'Monthly Cash';
  if (s.includes('exchange') || s.includes('order') || s.includes('أمر') || s.includes('سند')) return 'Exchange Order';
  return null;
}

function parseDriverPenaltyStatus(val: unknown): DriverPenaltyStatus | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('deduct') || s.includes('مخصوم') || s.includes('paid') || s.includes('مدفوع')) return 'Deducted';
  if (s.includes('waiv') || s.includes('معف')) return 'Waived';
  if (s.includes('outstand') || s.includes('unpaid') || s.includes('pending') || s.includes('غير مدفوع') || s.includes('مستحق')) return 'Outstanding';
  return null;
}

function parseCarPenaltyStatus(val: unknown): CarPenaltyStatus | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('paid') || s.includes('مدفوع')) return 'Paid';
  if (s.includes('disput') || s.includes('معترض')) return 'Disputed';
  if (s.includes('unpaid') || s.includes('pending') || s.includes('غير مدفوع') || s.includes('مستحق')) return 'Unpaid';
  return null;
}

function parseFleetIssueStatus(val: unknown): FleetIssueStatus | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('resolv') || s.includes('closed') || s.includes('done') || s.includes('fixed') || s.includes('حل') || s.includes('مغلق')) {
    return 'Resolved';
  }
  if (s.includes('open') || s.includes('pending') || s.includes('مفتوح')) return 'Open';
  return null;
}

function parseCustomerCarStatus(val: unknown): { status: CustomerCarStatus; isReturned: boolean } | null {
  const s = normStr(val).toLowerCase();
  if (!s) return null;
  if (s.includes('return') || s.includes('returend') || s.includes('retrun') || s.includes('مرتجع')) {
    return { status: 'Present Here', isReturned: true };
  }
  if (s.includes('deliver') || s.includes('تم التسليم') || s.includes('تسليم')) {
    return { status: 'Delivered', isReturned: false };
  }
  if (s.includes('present') || s.includes('here') || s.includes('موجود')) {
    return { status: 'Present Here', isReturned: false };
  }
  return null;
}

function parseAttendanceCode(val: unknown): AttendanceCode {
  const s = normStr(val).toUpperCase();
  if (s === 'P' || s === 'PRESENT' || s === 'ح' || s === 'حاضر') return 'P';
  if (s === 'A' || s === 'ABSENT' || s === 'غ' || s === 'غائب') return 'A';
  if (s === 'L' || s === 'LEAVE' || s === 'إ' || s === 'اجازة' || s === 'إجازة') return 'L';
  if (s === 'S' || s === 'SICK' || s === 'م' || s === 'مرضي') return 'S';
  if (s === 'H' || s === 'HOLIDAY' || s === 'ع' || s === 'عطلة') return 'H';
  if (s === 'W' || s === 'WEEKEND' || s === 'WEEK OFF' || s === 'OFF') return 'W';
  return '';
}

const KNOWN_HEADER_KEYS = new Set(
  [
    ...DRIVER_NAME_ALIASES, ...EMPLOYEE_NAME_ALIASES, ...PLATE_ALIASES, ...MAKE_ALIASES,
    'Arabic Name', 'Name Ar', 'الاسم بالعربية',
    'Iqama No', 'Iqama', 'ID No', 'رقم الإقامة', 'الإقامة', 'Mobile', 'Phone', 'Mobile No', 'رقم الجوال', 'الجوال',
    'Car Type', 'Vehicle Type', 'Type', 'نوع المركبة', 'النوع',
    'Branch', 'City', 'الفرع', 'المدينة', 'Joining Date', 'Joined', 'Join Date', 'تاريخ الالتحاق',
    'Left Date', 'Fired Date', 'Exit Date', 'تاريخ المغادرة', 'تاريخ الفصل', 'Status', 'الحالة',
    'Trip No', 'Trip #', 'رقم الرحلة', 'Departure Date', 'Departure', 'Delivery Date', 'Delivery',
    'Origin', 'From', 'من', 'Destination', 'To', 'إلى', 'الى', 'Cargo', 'Load', 'الحمولة',
    'Designation', 'Position', 'Role', 'Job Title', 'المسمى الوظيفي',
    'Basic Salary', 'Basic', 'Salary', 'الراتب الأساسي', 'الأساسي', 'Allowances', 'Allowance', 'البدلات',
    'Trip Bonus', 'Bonus', 'Trip Allowance', 'Commission', 'مكافأة', 'مكافأة رحلات', 'عمولة',
    'Advance', 'Salary Advance', 'Loan', 'سلفة', 'السلفة',
    'Deductions', 'Deduction', 'Other Deductions', 'الخصومات', 'خصومات', 'خصم',
    'Voucher No', 'Voucher #', 'رقم السند', 'رقم الأمر', 'Paid To', 'Beneficiary', 'Payee', 'المستفيد',
    'Description', 'Details', 'Reason', 'البيان', 'الوصف', 'Invoice No', 'Invoice', 'رقم الفاتورة',
    'Payment Method', 'Method', 'طريقة الدفع', 'Amount', 'Total', 'SAR', 'المبلغ', 'Source', 'المصدر',
    'Penalty Type', 'نوع المخالفة', 'Violation No', 'Violation #', 'Ticket No', 'رقم المخالفة', 'Fine', 'الغرامة',
    'Mark', 'العلامة', 'Batch Date', 'Report Date', 'تاريخ الكشف', 'Time', 'الوقت',
    'Issue', 'Problem', 'العطل', 'المشكلة', 'Company', 'Client', 'Customer', 'الشركة', 'العميل',
    'Penalty Amount', 'List Date', 'تاريخ القائمة',
    'Date Received', 'Received', 'تاريخ الاستلام', 'Date Delivered', 'Delivered', 'تاريخ التسليم',
    'Date', 'التاريخ', 'Notes', 'Remarks', 'ملاحظات', 'No', '#', 'Serial', 'S.No', 'Sr No', 'م',
  ].map(normKey)
);

interface ExtractedSheetTable {
  headers: string[];
  displayHeaders: string[];
  headerRowNum: number;
  maxHeaderScan: number;
  rows: Array<{ rowNum: number; data: Record<string, unknown> }>;
  footerStoppedAtRow?: number;
}

function headerCellMatchesKnown(cellText: string): boolean {
  const nk = normKey(cellText);
  if (!nk) return false;
  if (KNOWN_HEADER_KEYS.has(nk)) return true;
  const parts = cellText.split(/[\/|\n\r():–—]+/).map(normKey).filter((p) => p.length >= 2);
  return parts.some((p) => KNOWN_HEADER_KEYS.has(p));
}

function looksLikeDataRow(row: unknown[]): boolean {
  let plates = 0;
  let dates = 0;
  let nums = 0;
  for (const cell of row) {
    if (isEmptyCell(cell)) continue;
    if (isLikelyPlateValue(cell)) plates += 1;
    if (typeof cell === 'number') {
      nums += 1;
      if (cell > 35000 && cell < 70000) dates += 1;
    } else if (/^\d{4}-\d{2}-\d{2}|^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(normStr(cell))) {
      dates += 1;
    }
  }
  return plates > 0 || dates > 0 || nums >= 2;
}

/**
 * Scans up to 40 top rows to skip company title / KPI summary blocks
 * and accurately locate the real table header row (including 2-row bilingual headers).
 */
function extractSheetTable(
  workbook: XLSX.WorkBook,
  sheetName: string,
  headerRowOverride?: number
): ExtractedSheetTable {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) return { headers: [], displayHeaders: [], headerRowNum: 1, maxHeaderScan: 1, rows: [] };

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (!matrix.length) return { headers: [], displayHeaders: [], headerRowNum: 1, maxHeaderScan: 1, rows: [] };

  // Propagate merged cell values down/across so follower rows never lose date, driver, company, or destination
  const merges = sheet['!merges'];
  if (Array.isArray(merges) && merges.length > 0) {
    const range = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']) : { s: { r: 0, c: 0 } };
    for (const m of merges) {
      const startR = m.s.r - range.s.r;
      const endR = m.e.r - range.s.r;
      const startC = m.s.c - range.s.c;
      const endC = m.e.c - range.s.c;
      if (startR < 0 || startC < 0 || startR >= matrix.length) continue;
      const topRow = matrix[startR];
      if (!Array.isArray(topRow)) continue;
      const anchorVal = topRow[startC];
      if (isEmptyCell(anchorVal)) continue;
      // Only propagate vertical/small merges in data area (skip wide title banners across 5+ columns)
      if (endC - startC >= 4) continue;
      for (let r = startR; r <= Math.min(endR, matrix.length - 1); r++) {
        if (!Array.isArray(matrix[r])) continue;
        for (let c = startC; c <= endC; c++) {
          if (r === startR && c === startC) continue;
          if (isEmptyCell(matrix[r][c])) {
            matrix[r][c] = anchorVal;
          }
        }
      }
    }
  }

  const maxHeaderScan = Math.min(40, matrix.length);
  let bestHeaderIdx = 0;

  if (headerRowOverride && headerRowOverride >= 1 && headerRowOverride <= matrix.length) {
    bestHeaderIdx = headerRowOverride - 1;
  } else {
    let bestScore = -999;
    for (let i = 0; i < maxHeaderScan; i++) {
      const row = matrix[i];
      if (!Array.isArray(row)) continue;
      let nonEmpty = 0;
      let textCells = 0;
      let matched = 0;
      let dayCols = 0;
      let numericCells = 0;
      let plateInRow = 0;

      for (const cell of row) {
        const s = normStr(cell);
        if (!s) continue;
        nonEmpty += 1;
        if (typeof cell === 'number') {
          numericCells += 1;
        } else {
          textCells += 1;
          if (headerCellMatchesKnown(s)) matched += 1;
          if (isLikelyPlateValue(s)) plateInRow += 1;
        }
        if (/^(?:[1-9]|[12]\d|3[01])$/.test(s)) dayCols += 1;
      }

      if (nonEmpty < 2) continue;
      // Strongly discourage pure data rows from winning as header
      let score = matched * 14 + (dayCols >= 7 ? dayCols * 4 : 0) + Math.min(textCells, 12) * 2;
      if (plateInRow > 0) score -= 25;
      if (numericCells > textCells && dayCols < 7) score -= 20;
      if (nonEmpty <= 2) score -= 12;

      // Check the next few rows — a true header sits directly above real data rows!
      let dataRowsBelow = 0;
      for (let k = i + 1; k < Math.min(i + 6, matrix.length); k++) {
        const below = matrix[k];
        if (Array.isArray(below) && looksLikeDataRow(below)) dataRowsBelow += 1;
      }
      if (matched >= 2 && dataRowsBelow >= 2) {
        score += 18;
      }

      if (score > bestScore) {
        bestScore = score;
        bestHeaderIdx = i;
      }
    }
  }

  let dataStartIdx = bestHeaderIdx + 1;
  const rawHeaderRow = Array.isArray(matrix[bestHeaderIdx]) ? matrix[bestHeaderIdx] : [];
  let combinedHeaderRow = rawHeaderRow.map((c) => normStr(c));

  // If the very next row looks like a second-language sub-header (no plates/dates/numbers), merge it
  if (!headerRowOverride && bestHeaderIdx + 1 < matrix.length) {
    const nextRow = matrix[bestHeaderIdx + 1];
    if (Array.isArray(nextRow) && !looksLikeDataRow(nextRow)) {
      const subMatches = nextRow.filter((c) => {
        const s = normStr(c);
        return s && (headerCellMatchesKnown(s) || /[\u0600-\u06FF]/.test(s));
      }).length;
      if (subMatches >= 2) {
        const maxLen = Math.max(combinedHeaderRow.length, nextRow.length);
        combinedHeaderRow = Array.from({ length: maxLen }, (_, idx) => {
          const top = combinedHeaderRow[idx] ?? '';
          const sub = normStr(nextRow[idx]);
          if (top && sub && top !== sub) return `${top} / ${sub}`;
          return top || sub;
        });
        dataStartIdx = bestHeaderIdx + 2;
      }
    }
  }

  const headers = combinedHeaderRow.map((s, colIdx) => s || `__col_${colIdx + 1}`);
  const displayHeaders = headers.filter((h) => !h.startsWith('__col_'));

  const rows: Array<{ rowNum: number; data: Record<string, unknown> }> = [];
  let footerStoppedAtRow: number | undefined;
  for (let r = dataStartIdx; r < matrix.length; r++) {
    const arr = matrix[r];
    if (!Array.isArray(arr)) continue;
    const hasAnyValue = arr.some((c) => !isEmptyCell(c));
    if (!hasAnyValue) continue;
    // Once real data rows have been read, STOP at the TOTAL / الإجمالي row or footnote Notes/Source block
    // so summary tables, legends, and notes below the table never become fake entries!
    if (rows.length >= 1 && isFooterTotalOrNotesRow(arr)) {
      footerStoppedAtRow = r + 1;
      break;
    }
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = arr[c] ?? '';
    }
    rows.push({ rowNum: r + 1, data: obj });
  }

  return {
    headers,
    displayHeaders,
    headerRowNum: bestHeaderIdx + 1,
    maxHeaderScan,
    rows,
    footerStoppedAtRow,
  };
}

/**
 * Automatically detects which column most likely contains Saudi vehicle plate numbers
 * when header matching fails (e.g., unusual or blank header label).
 */
function guessPlateColumn(headers: string[], rows: Array<{ rowNum: number; data: Record<string, unknown> }>): string | undefined {
  const sample = rows.slice(0, 60);
  if (!sample.length) return undefined;
  let bestCol: string | undefined;
  let bestHits = 0;
  for (const h of headers) {
    const hn = normKey(h);
    if (hn && (hn.includes('date') || hn.includes('amount') || hn.includes('salary') || hn.includes('status') || hn.includes('note') || hn.includes('تاريخ') || hn.includes('مبلغ') || hn.includes('راتب') || hn.includes('حالة'))) {
      continue;
    }
    let hits = 0;
    let nonEmpty = 0;
    for (const r of sample) {
      const val = r.data[h];
      if (isEmptyCell(val)) continue;
      nonEmpty += 1;
      if (isLikelyPlateValue(val)) hits += 1;
    }
    if (nonEmpty === 0) continue;
    const ratio = hits / nonEmpty;
    if (hits >= Math.min(2, nonEmpty) && ratio >= 0.35 && hits > bestHits) {
      bestHits = hits;
      bestCol = h;
    }
  }
  return bestCol;
}

/**
 * Detects which app section an Excel sheet belongs to using both the sheet name
 * and its detected column headers.
 */
export function detectSheetTarget(workbook: XLSX.WorkBook, sheetName: string): ExcelImportTarget | 'ignore' {
  const sn = sheetName.toLowerCase();
  const { headers } = extractSheetTable(workbook, sheetName);
  const hSet = new Set(headers.map(normKey));
  const hasAny = (list: string[]) => list.some((k) => hSet.has(normKey(k)));
  const dayCount = headers.filter((h) => /^(?:[1-9]|[12]\d|3[01])$/.test(normStr(h))).length;

  // Strong header fingerprint first for attendance sheets
  if (dayCount >= 7) return 'attendance';

  // Sheet name keywords (EN & AR)
  if (sn.includes('attend') || sn.includes('حضور')) return 'attendance';
  if (sn.includes('driver pen') || sn.includes('driver_pen') || sn.includes('مخالفات السائق')) return 'driver-penalties';
  if (sn.includes('car pen') || sn.includes('traffic') || sn.includes('violation') || sn.includes('مخالفات السيارات') || sn.includes('مرور')) {
    return 'car-penalties';
  }
  if (sn.includes('issue') || sn.includes('offline') || sn.includes('breakdown') || sn.includes('عطل') || sn.includes('أعطال') || sn.includes('توقف')) {
    return 'fleet-issues';
  }
  if (sn.includes('customer') || sn.includes('سيارات العميل') || sn.includes('عملاء')) return 'customer-cars';
  if (sn.includes('trip') || sn.includes('رحل')) return 'trips';
  if (sn.includes('voucher') || sn.includes('cash') || sn.includes('exchange') || sn.includes('صرف') || sn.includes('نقد')) return 'vouchers';
  if (sn.includes('employee') || sn.includes('payroll') || sn.includes('staff') || sn.includes('salary') || sn.includes('موظف') || sn.includes('رواتب')) {
    return 'employees';
  }
  if (sn.includes('driver') || sn.includes('fleet') || sn.includes('سائق') || sn.includes('أسطول')) return 'drivers';

  // Fallback: column header scoring (check Violations/Fines BEFORE Customer Cars so fines NEVER pollute Customer Cars!)
  const hasAmount = hasAny(['Amount', 'Fine', 'Penalty Amount', 'المبلغ', 'الغرامة']);
  const hasFineHints = hasAny(['Violation No', 'Batch Date', 'Mark', 'City', 'Time', 'رقم المخالفة', 'تاريخ الكشف', 'المدينة', 'الوقت', 'العلامة']);
  if (hasAny(['Voucher No', 'Paid To', 'Beneficiary', 'Payment Method', 'رقم السند', 'المستفيد'])) return 'vouchers';
  if (hasAny(['Violation No', 'Batch Date', 'رقم المخالفة', 'تاريخ الكشف']) || (hasAmount && hasFineHints)) return 'car-penalties';
  if (hasAny(['Penalty Type', 'نوع المخالفة'])) return 'driver-penalties';
  if (hasAny(['Basic Salary', 'Allowances', 'Deductions', 'Designation', 'الراتب الأساسي', 'المسمى الوظيفي'])) return 'employees';
  if (hasAny(['Trip No', 'Departure Date', 'Delivery Date', 'Cargo', 'رقم الرحلة', 'تاريخ المغادرة'])) return 'trips';
  if (hasAny(['Issue', 'Problem', 'Penalty Amount', 'العطل', 'المشكلة'])) return 'fleet-issues';
  if (!hasAmount && hasAny([...MAKE_ALIASES, 'Date Received', 'Date Delivered', 'List Date', 'تاريخ الاستلام', 'تاريخ التسليم', 'Destination', 'الوجهة'])) {
    return 'customer-cars';
  }
  if (hasAny([...DRIVER_NAME_ALIASES, ...PLATE_ALIASES, 'Iqama No', 'رقم الإقامة'])) return 'drivers';

  return 'ignore';
}

function emptyCounts(): ImportCounts {
  return { newCount: 0, updateCount: 0, unchangedCount: 0, skipCount: 0, removeCount: 0 };
}

/**
 * Finds the sheet in the workbook that best matches the requested target section.
 */
export function findBestSheetForTarget(workbook: XLSX.WorkBook, target: ExcelImportTarget): string {
  for (const name of workbook.SheetNames) {
    if (detectSheetTarget(workbook, name) === target) return name;
  }
  return workbook.SheetNames[0] ?? '';
}

function isEmptyFieldValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim() === '';
  return false;
}

function fmtVal(val: unknown): string {
  if (val === null || val === undefined || String(val).trim() === '') return '—';
  return String(val);
}

/**
 * Non-destructive smart merge helper:
 * - Never overwrites an existing value with a blank Excel value.
 * - Tracks exact field changes so identical rows are classified as "unchanged".
 * - In `fill-missing` mode, only fills fields that are currently blank.
 */
function mergeFieldStr<T extends object>(
  current: T,
  field: keyof T,
  incoming: string,
  label: string,
  updateMode: ImportUpdateMode,
  changes: FieldChange[]
): string {
  const prev = normStr(current[field] as unknown);
  if (!incoming) return prev;
  if (prev === incoming) return prev;
  if (updateMode === 'new-only') return prev;
  if (updateMode === 'fill-missing' && !isEmptyFieldValue(prev)) return prev;
  changes.push({ field: label, from: fmtVal(prev), to: incoming });
  return incoming;
}

function mergeFieldNum<T extends object>(
  current: T,
  field: keyof T,
  incoming: number | null,
  label: string,
  updateMode: ImportUpdateMode,
  changes: FieldChange[],
  treatZeroAsMissing = false
): number {
  const prev = Number(current[field] ?? 0);
  if (incoming === null) return prev;
  if (prev === incoming) return prev;
  if (updateMode === 'new-only') return prev;
  if (updateMode === 'fill-missing' && !(treatZeroAsMissing && prev === 0)) return prev;
  changes.push({ field: label, from: String(prev), to: String(incoming) });
  return incoming;
}

function formatChangesText(changes: FieldChange[]): string {
  return changes.map((c) => `${c.field}: ${c.from} → ${c.to}`).join(' · ');
}

function hasConflictingIqama(a: string | undefined, b: string | undefined): boolean {
  const na = normCompare(a);
  const nb = normCompare(b);
  return Boolean(na && nb && na !== nb);
}

function findMatchingDriver(
  drivers: Driver[],
  driverName: string,
  iqamaNo: string,
  plateNo: string
): Driver | undefined {
  if (iqamaNo) {
    const byIqama = drivers.find((d) => d.iqamaNo && normCompare(d.iqamaNo) === normCompare(iqamaNo));
    if (byIqama) return byIqama;
  }
  if (driverName) {
    const needle = normCompare(driverName);
    const byName = drivers.find(
      (d) =>
        !hasConflictingIqama(d.iqamaNo, iqamaNo) &&
        (normCompare(d.nameEn) === needle || (d.nameAr && normCompare(d.nameAr) === needle))
    );
    if (byName) return byName;
  }
  if (plateNo) {
    const byPlate = drivers.find(
      (d) =>
        !hasConflictingIqama(d.iqamaNo, iqamaNo) &&
        d.plateNo &&
        normPlate(d.plateNo) === normPlate(plateNo)
    );
    if (byPlate) return byPlate;
  }
  return undefined;
}

function findMatchingEmployee(employees: Employee[], name: string, iqamaNo: string): Employee | undefined {
  if (iqamaNo) {
    const byIqama = employees.find((e) => e.iqamaNo && normCompare(e.iqamaNo) === normCompare(iqamaNo));
    if (byIqama) return byIqama;
  }
  if (name) {
    const needle = normCompare(name);
    return employees.find(
      (e) =>
        !hasConflictingIqama(e.iqamaNo, iqamaNo) &&
        (normCompare(e.nameEn) === needle || (e.nameAr && normCompare(e.nameAr) === needle))
    );
  }
  return undefined;
}

function processSheetIntoState(
  target: ExcelImportTarget,
  workbook: XLSX.WorkBook,
  sheetName: string,
  working: WorkspaceSnapshotData,
  options: ImportOptions
): {
  rows: ImportPreviewRow[];
  counts: ImportCounts;
  removedIds: string[];
  headerRowNum: number;
  headers: string[];
  maxHeaderScan: number;
  autoCreatedDriversCount: number;
  dataRowsInFile: number;
  footerStoppedAtRow?: number;
} {
  const override = options.sheetOverrides?.[sheetName];
  const {
    rows: tableRows,
    headers,
    displayHeaders,
    headerRowNum,
    maxHeaderScan,
    footerStoppedAtRow,
  } = extractSheetTable(workbook, sheetName, override?.headerRow);
  const autoPlateCol = override?.plateColumn || guessPlateColumn(headers, tableRows);
  const rows: ImportPreviewRow[] = [];
  const counts = emptyCounts();
  const removedIds: string[] = [];
  const matchedIds = new Set<string>();
  const mode = options.updateMode;
  const canOverwrite = mode === 'update-and-fill' || mode === 'replace-exact';
  const autoCreateDrivers = options.autoCreateMissingDrivers === true;
  const allowMultiPlate = options.allowMultiplePerPlate === true;
  let autoCreatedDriversCount = 0;

  const track = (action: PreviewAction) => {
    if (action === 'new') counts.newCount += 1;
    else if (action === 'update') counts.updateCount += 1;
    else if (action === 'unchanged') counts.unchangedCount += 1;
    else if (action === 'remove') counts.removeCount += 1;
    else counts.skipCount += 1;
  };

  const applyExactReplace = <T extends { id: string }>(
    list: T[],
    getLabel: (item: T) => string,
    getSummary: (item: T) => string
  ): T[] => {
    const matchedTotal = counts.newCount + counts.updateCount + counts.unchangedCount;
    if (mode !== 'replace-exact' || matchedTotal === 0) return list;
    const kept: T[] = [];
    for (const item of list) {
      if (matchedIds.has(item.id)) {
        kept.push(item);
      } else {
        removedIds.push(item.id);
        track('remove');
        rows.push({
          rowNum: 0,
          sheetName,
          target,
          action: 'remove',
          label: getLabel(item) || item.id,
          summary: getSummary(item),
          reason: 'Not in uploaded file (will be removed)',
        });
      }
    }
    return kept;
  };

  const skipSummaryRow = (rowNum: number, data: Record<string, unknown>) => {
    const sample = Object.values(data).map(normStr).filter(Boolean).slice(0, 2).join(' ');
    track('skip');
    rows.push({
      rowNum,
      sheetName,
      target,
      action: 'skip',
      label: sample || '—',
      summary: '',
      reason: 'Summary / total row',
    });
  };

  const ensureDriverForRow = (driverName: string, iqamaNo: string, plateNo: string): Driver | undefined => {
    const existing = findMatchingDriver(working.drivers, driverName, iqamaNo, plateNo);
    if (existing) return existing;
    if (!autoCreateDrivers) return undefined;
    const label = driverName || plateNo || iqamaNo;
    if (!label) return undefined;
    const created: Driver = {
      id: makeSafeId('drv'),
      driverNo: String(working.drivers.length + 1),
      nameEn: label,
      iqamaNo,
      plateNo,
      branch: 'Jeddah',
      status: 'Current',
      basicSalary: 0,
      allowances: 0,
      tripBonus: 0,
      advance: 0,
      deductions: 0,
      notes: `Auto-added during import from "${sheetName}"`,
    };
    working.drivers = [...working.drivers, created];
    autoCreatedDriversCount += 1;
    return created;
  };

  if (target === 'drivers') {
    const list = [...working.drivers];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const rawNameEn = pickStr(m, DRIVER_NAME_ALIASES, override?.nameColumn);
      const nameAr = pickStr(m, ['Arabic Name', 'Name Ar', 'الاسم بالعربية']);
      const iqamaNo = pickStr(m, ['Iqama No', 'Iqama', 'ID No', 'رقم الإقامة', 'الإقامة']);
      const plateNoEarly = pickStr(m, PLATE_ALIASES, override?.plateColumn) || (autoPlateCol ? normStr(data[autoPlateCol]) : '');
      const nameEn = rawNameEn || (!nameAr && (iqamaNo || plateNoEarly) ? `Driver ${plateNoEarly || iqamaNo}` : '');
      if (!nameEn && !nameAr) {
        track('skip');
        rows.push({ rowNum, sheetName, target, action: 'skip', label: '—', summary: '', reason: 'Missing driver name, Iqama, and plate' });
        continue;
      }
      const matchIdx = list.findIndex((d) => {
        // Two records with different Iqama numbers are ALWAYS different people
        if (hasConflictingIqama(d.iqamaNo, iqamaNo)) return false;
        if (iqamaNo && d.iqamaNo && normCompare(d.iqamaNo) === normCompare(iqamaNo)) return true;
        if (rawNameEn && normCompare(d.nameEn) === normCompare(rawNameEn)) return true;
        if (nameAr && d.nameAr && normCompare(d.nameAr) === normCompare(nameAr)) return true;
        return false;
      });

      const statusParsed = parseDriverStatus(pickRaw(m, ['Status', 'الحالة']).value);
      const driverNoIn = pickStr(m, ['No', '#', 'Driver No', 'رقم']);
      const mobileIn = pickStr(m, ['Mobile', 'Phone', 'Mobile No', 'رقم الجوال', 'الجوال']);
      const carTypeIn = pickStr(m, ['Car Type', 'Vehicle Type', 'Vehicle', 'نوع المركبة']);
      const plateNoIn = pickStr(m, PLATE_ALIASES, override?.plateColumn) || (autoPlateCol ? normStr(data[autoPlateCol]) : '');
      const plateArIn = pickStr(m, ['Plate Arabic', 'Plate Ar', 'اللوحة بالعربية']);
      const branchIn = pickStr(m, ['Branch', 'City', 'الفرع']);
      const joiningDateIn = pickDate(m, ['Joining Date', 'Joined', 'Join Date', 'تاريخ الالتحاق']);
      const leftDateIn = pickDate(m, ['Left Date', 'Fired Date', 'Exit Date', 'تاريخ المغادرة', 'تاريخ الفصل']);
      const basicIn = pickNum(m, ['Basic Salary', 'Basic', 'Salary', 'الراتب الأساسي', 'الأساسي']);
      const allowIn = pickNum(m, ['Allowances', 'Allowance', 'البدلات']);
      const bonusIn = pickNum(m, ['Trip Bonus', 'Bonus', 'Trip Allowance', 'Commission', 'مكافأة', 'مكافأة رحلات', 'عمولة']);
      const advanceIn = pickNum(m, ['Advance', 'Salary Advance', 'Loan', 'سلفة', 'السلفة']);
      const deductIn = pickNum(m, ['Deductions', 'Deduction', 'Other Deductions', 'الخصومات', 'خصومات', 'خصم']);
      const notesIn = pickStr(m, ['Notes', 'Remarks', 'ملاحظات']);

      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const updated: Driver = {
          ...existing,
          driverNo: mergeFieldStr(existing, 'driverNo', driverNoIn, 'No', mode, changes),
          nameEn: mergeFieldStr(existing, 'nameEn', nameEn, 'Name', mode, changes),
          nameAr: mergeFieldStr(existing, 'nameAr', nameAr, 'Arabic Name', mode, changes),
          iqamaNo: mergeFieldStr(existing, 'iqamaNo', iqamaNo, 'Iqama', mode, changes),
          mobile: mergeFieldStr(existing, 'mobile', mobileIn, 'Mobile', mode, changes),
          carType: mergeFieldStr(existing, 'carType', carTypeIn, 'Car Type', mode, changes),
          plateNo: mergeFieldStr(existing, 'plateNo', plateNoIn, 'Plate', mode, changes),
          plateAr: mergeFieldStr(existing, 'plateAr', plateArIn, 'Plate Ar', mode, changes),
          branch: mergeFieldStr(existing, 'branch', branchIn, 'Branch', mode, changes),
          joiningDate: mergeFieldStr(existing, 'joiningDate', joiningDateIn, 'Joined', mode, changes),
          leftDate: mergeFieldStr(existing, 'leftDate', leftDateIn, 'Exit Date', mode, changes),
          status:
            statusParsed && statusParsed !== existing.status && canOverwrite
              ? (changes.push({ field: 'Status', from: existing.status, to: statusParsed }), statusParsed)
              : existing.status,
          basicSalary: mergeFieldNum(existing, 'basicSalary', basicIn, 'Basic Salary', mode, changes, true),
          allowances: mergeFieldNum(existing, 'allowances', allowIn, 'Allowances', mode, changes, true),
          tripBonus: mergeFieldNum(existing, 'tripBonus', bonusIn, 'Trip Bonus', mode, changes, true),
          advance: mergeFieldNum(existing, 'advance', advanceIn, 'Advance', mode, changes, false),
          deductions: mergeFieldNum(existing, 'deductions', deductIn, 'Deductions', mode, changes, false),
          notes: mergeFieldStr(existing, 'notes', notesIn, 'Notes', mode, changes),
        };
        matchedIds.add(existing.id);

        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.nameEn || updated.nameAr || '—',
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.nameEn || existing.nameAr || '—',
            summary: `${existing.status} · ${existing.plateNo || '—'}`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        const created: Driver = {
          id: makeSafeId('drv'),
          driverNo: driverNoIn || String(list.length + 1),
          nameEn: nameEn || nameAr,
          nameAr,
          iqamaNo,
          mobile: mobileIn,
          carType: carTypeIn,
          plateNo: plateNoIn,
          plateAr: plateArIn,
          branch: branchIn || 'Jeddah',
          joiningDate: joiningDateIn,
          leftDate: leftDateIn,
          status: statusParsed ?? 'Current',
          basicSalary: basicIn ?? 0,
          allowances: allowIn ?? 0,
          tripBonus: bonusIn ?? 0,
          advance: advanceIn ?? 0,
          deductions: deductIn ?? 0,
          notes: notesIn,
        };
        list.push(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.nameEn,
          summary: `${created.status} · ${created.plateNo || '—'}${created.iqamaNo ? ` · ${created.iqamaNo}` : ''}`,
          record: created,
        });
      }
    }
    working.drivers = applyExactReplace(
      list,
      (d) => d.nameEn || d.nameAr || d.plateNo || '—',
      (d) => `${d.status} · ${d.plateNo || '—'}${d.iqamaNo ? ` · ${d.iqamaNo}` : ''}`
    );
  } else if (target === 'employees') {
    const list = [...working.employees];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const rawNameEn = pickStr(m, EMPLOYEE_NAME_ALIASES, override?.nameColumn);
      const nameAr = pickStr(m, ['Arabic Name', 'Name Ar', 'الاسم بالعربية']);
      const iqamaNo = pickStr(m, ['Iqama No', 'Iqama', 'رقم الإقامة', 'الإقامة']);
      const nameEn = rawNameEn || (!nameAr && iqamaNo ? `Employee ${iqamaNo}` : '');
      if (!nameEn && !nameAr) {
        track('skip');
        rows.push({ rowNum, sheetName, target, action: 'skip', label: '—', summary: '', reason: 'Missing employee name and Iqama' });
        continue;
      }
      const matchIdx = list.findIndex((e) => {
        if (hasConflictingIqama(e.iqamaNo, iqamaNo)) return false;
        if (iqamaNo && e.iqamaNo && normCompare(e.iqamaNo) === normCompare(iqamaNo)) return true;
        if (rawNameEn && normCompare(e.nameEn) === normCompare(rawNameEn)) return true;
        if (nameAr && e.nameAr && normCompare(e.nameAr) === normCompare(nameAr)) return true;
        return false;
      });

      const designationEnIn = pickStr(m, ['Designation', 'Position', 'Role', 'Job Title', 'المسمى الوظيفي']);
      const designationArIn = pickStr(m, ['Designation Ar', 'المسمى بالعربية']);
      const mobileIn = pickStr(m, ['Mobile', 'Phone', 'رقم الجوال', 'الجوال']);
      const dobIn = pickDate(m, ['DOB', 'Date of Birth', 'تاريخ الميلاد']);
      const joiningIn = pickDate(m, ['Joining Date', 'Join Date', 'تاريخ الالتحاق']);
      const branchIn = pickStr(m, ['Branch', 'City', 'الفرع']);
      const basicIn = pickNum(m, ['Basic Salary', 'Basic', 'Salary', 'الراتب الأساسي']);
      const allowIn = pickNum(m, ['Allowances', 'Allowance', 'البدلات']);
      const deductIn = pickNum(m, ['Deductions', 'Deduction', 'الخصومات']);
      const notesIn = pickStr(m, ['Notes', 'Remarks', 'ملاحظات']);

      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const updated: Employee = {
          ...existing,
          nameEn: mergeFieldStr(existing, 'nameEn', nameEn, 'Name', mode, changes),
          nameAr: mergeFieldStr(existing, 'nameAr', nameAr, 'Arabic Name', mode, changes),
          designationEn: mergeFieldStr(existing, 'designationEn', designationEnIn, 'Designation', mode, changes),
          designationAr: mergeFieldStr(existing, 'designationAr', designationArIn, 'Designation Ar', mode, changes),
          iqamaNo: mergeFieldStr(existing, 'iqamaNo', iqamaNo, 'Iqama', mode, changes),
          mobile: mergeFieldStr(existing, 'mobile', mobileIn, 'Mobile', mode, changes),
          dateOfBirth: mergeFieldStr(existing, 'dateOfBirth', dobIn, 'DOB', mode, changes),
          joiningDate: mergeFieldStr(existing, 'joiningDate', joiningIn, 'Joined', mode, changes),
          branch: mergeFieldStr(existing, 'branch', branchIn, 'Branch', mode, changes),
          basicSalary: mergeFieldNum(existing, 'basicSalary', basicIn, 'Basic Salary', mode, changes, true),
          allowances: mergeFieldNum(existing, 'allowances', allowIn, 'Allowances', mode, changes, true),
          deductions: mergeFieldNum(existing, 'deductions', deductIn, 'Deductions', mode, changes, false),
          notes: mergeFieldStr(existing, 'notes', notesIn, 'Notes', mode, changes),
        };
        matchedIds.add(existing.id);
        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.nameEn,
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          const net = Math.max(0, existing.basicSalary + existing.allowances - existing.deductions);
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.nameEn,
            summary: `Net ${net} SAR · ${existing.branch}`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        const created: Employee = {
          id: makeSafeId('emp'),
          serialNo: list.length + 1,
          nameEn: nameEn || nameAr,
          nameAr,
          designationEn: designationEnIn || 'Staff',
          designationAr: designationArIn,
          iqamaNo,
          mobile: mobileIn,
          dateOfBirth: dobIn,
          joiningDate: joiningIn,
          branch: branchIn || 'Jeddah',
          basicSalary: basicIn ?? 0,
          allowances: allowIn ?? 0,
          deductions: deductIn ?? 0,
          notes: notesIn,
        };
        const net = Math.max(0, created.basicSalary + created.allowances - created.deductions);
        list.push(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.nameEn,
          summary: `Net ${net} SAR · ${created.branch}`,
          record: created,
        });
      }
    }
    working.employees = applyExactReplace(
      list,
      (e) => e.nameEn || e.nameAr || '—',
      (e) => `${e.designationEn} · ${e.branch}`
    );
  } else if (target === 'attendance') {
    const monthKey = options.attendanceMonthKey || new Date().toISOString().slice(0, 7);
    const list = working.attendance.map((s) => ({ ...s, records: { ...s.records } }));
    let sheetIdx = list.findIndex((s) => s.monthKey === monthKey);
    if (sheetIdx < 0) {
      list.push({ id: monthKey, monthKey, records: {} });
      sheetIdx = list.length - 1;
    }
    const sheet = list[sheetIdx];

    for (const { rowNum, data } of tableRows) {
      const m = buildRowMap(data);
      const empName = pickStr(m, ['Employee', 'Employee Name', 'Name', 'اسم الموظف', 'الموظف']);
      const iqama = pickStr(m, ['Iqama', 'Iqama No', 'رقم الإقامة']);
      const emp = findMatchingEmployee(working.employees, empName, iqama);
      if (!emp) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: empName || iqama || '—',
          summary: monthKey,
          reason: 'Employee not found in software',
        });
        continue;
      }

      const prevDays = sheet.records[emp.id] ?? {};
      const nextDays: Record<string, AttendanceCode> = { ...prevDays };
      const changes: FieldChange[] = [];

      for (const [k, v] of Object.entries(data)) {
        const cleanDay = k.trim();
        if (!/^(?:[1-9]|[12]\d|3[01])$/.test(cleanDay)) continue;
        const code = parseAttendanceCode(v);
        if (!code) continue; // never erase existing attendance with blank cell
        const dayKey = String(Number(cleanDay));
        const prevCode = prevDays[dayKey] ?? '';
        if (prevCode === code) continue;
        if (mode === 'new-only') continue;
        if (mode === 'fill-missing' && prevCode !== '') continue;
        nextDays[dayKey] = code;
        changes.push({ field: `D${dayKey}`, from: prevCode || '—', to: code });
      }

      if (changes.length > 0) {
        sheet.records[emp.id] = nextDays;
        track('update');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'update',
          label: emp.nameEn,
          summary: `${monthKey} · ${formatChangesText(changes.slice(0, 6))}${changes.length > 6 ? ` (+${changes.length - 6} more)` : ''}`,
          changes,
        });
      } else {
        track('unchanged');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'unchanged',
          label: emp.nameEn,
          summary: monthKey,
          reason: mode === 'new-only' ? 'Skipped (new-only mode)' : 'Already up to date',
        });
      }
    }
    working.attendance = list;
  } else if (target === 'trips') {
    const list = [...working.trips];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const driverName = pickStr(m, DRIVER_NAME_ALIASES, override?.nameColumn);
      const iqamaNo = pickStr(m, ['Iqama', 'Iqama No', 'رقم الإقامة']);
      const plateNo = pickStr(m, PLATE_ALIASES, override?.plateColumn) || (autoPlateCol ? normStr(data[autoPlateCol]) : '');
      const origin = pickStr(m, ['Origin', 'From', 'من']);
      const destination = pickStr(m, ['Destination', 'To', 'إلى', 'الى']);
      const tripNo = pickStr(m, ['Trip No', 'Trip #', 'No', 'رقم الرحلة']);
      const departureDate = pickDate(m, ['Departure Date', 'Departure', 'Date', 'تاريخ المغادرة', 'التاريخ']);
      const deliveryDate = pickDate(m, ['Delivery Date', 'Delivery', 'تاريخ التسليم']);
      const cargoIn = pickStr(m, ['Cargo', 'Load', 'الحمولة']);
      const notesIn = pickStr(m, ['Notes', 'Remarks', 'ملاحظات']);
      const statusParsed = parseTripStatus(pickRaw(m, ['Status', 'الحالة']).value);

      const driversBefore = working.drivers.length;
      const matchedDriver = ensureDriverForRow(driverName, iqamaNo, plateNo);
      const driverWasAutoAdded = working.drivers.length > driversBefore;
      if (!driverName && !matchedDriver) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: '—',
          summary: `${origin || '—'} → ${destination || '—'}`,
          reason: 'Missing driver name, Iqama, and plate',
        });
        continue;
      }

      const matchIdx = list.findIndex(
        (t) =>
          (tripNo && normCompare(t.tripNo) === normCompare(tripNo)) ||
          ((matchedDriver ? t.driverId === matchedDriver.id : normCompare(t.driverName) === normCompare(driverName)) &&
            departureDate &&
            t.departureDate === departureDate &&
            (!origin || normCompare(t.origin) === normCompare(origin)) &&
            (!destination || normCompare(t.destination) === normCompare(destination)))
      );

      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const updated: Trip = {
          ...existing,
          tripNo: mergeFieldStr(existing, 'tripNo', tripNo, 'Trip No', mode, changes),
          driverId: matchedDriver?.id ?? existing.driverId,
          driverName: matchedDriver?.nameEn ?? existing.driverName,
          departureDate: mergeFieldStr(existing, 'departureDate', departureDate, 'Departure', mode, changes),
          deliveryDate: mergeFieldStr(existing, 'deliveryDate', deliveryDate, 'Delivery', mode, changes),
          origin: mergeFieldStr(existing, 'origin', origin, 'From', mode, changes),
          destination: mergeFieldStr(existing, 'destination', destination, 'To', mode, changes),
          cargo: mergeFieldStr(existing, 'cargo', cargoIn, 'Cargo', mode, changes),
          status:
            statusParsed && statusParsed !== existing.status && canOverwrite
              ? (changes.push({ field: 'Status', from: existing.status, to: statusParsed }), statusParsed)
              : existing.status,
          notes: mergeFieldStr(existing, 'notes', notesIn, 'Notes', mode, changes),
        };
        matchedIds.add(existing.id);
        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.driverName,
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.driverName,
            summary: `${existing.origin} → ${existing.destination} · ${existing.status}`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        if (!matchedDriver) {
          track('skip');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'skip',
            label: driverName,
            summary: `${origin || '—'} → ${destination || '—'}`,
            reason: 'Driver not found in Drivers list',
          });
          continue;
        }
        const created: Trip = {
          id: makeSafeId('trp'),
          tripNo: tripNo || `TRP-${String(list.length + 1).padStart(3, '0')}`,
          driverId: matchedDriver.id,
          driverName: matchedDriver.nameEn,
          departureDate,
          deliveryDate,
          origin: origin || 'Jeddah',
          destination: destination || 'Riyadh',
          cargo: cargoIn,
          status: statusParsed ?? 'Completed',
          notes: notesIn,
        };
        list.unshift(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.driverName,
          summary: `${created.origin} → ${created.destination} · ${created.status}${driverWasAutoAdded ? ' (+ auto-added driver)' : ''}`,
          record: created,
        });
      }
    }
    working.trips = applyExactReplace(
      list,
      (t) => `${t.tripNo} · ${t.driverName}`,
      (t) => `${t.origin} → ${t.destination} · ${t.departureDate || '—'}`
    );
  } else if (target === 'vouchers') {
    const list = [...working.vouchers];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const voucherNo = pickStr(m, ['Voucher No', 'Voucher #', 'Ref', 'No', 'رقم السند', 'رقم الأمر']);
      const paidToEnRaw = pickStr(m, ['Paid To', 'Beneficiary', 'Paid To En', 'Payee', 'يصرف لـ', 'المستفيد']);
      const paidToArIn = pickStr(m, ['Paid To Ar', 'Arabic Name', 'المستفيد بالعربية']);
      const paidToEn = paidToEnRaw || paidToArIn;
      const amountIn = pickNum(m, ['Amount', 'Total', 'SAR', 'المبلغ']);
      const dateIn = pickDate(m, ['Date', 'التاريخ']);
      if (!paidToEn || amountIn === null || amountIn <= 0) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: paidToEn || voucherNo || '—',
          summary: amountIn !== null ? `${amountIn} SAR` : '',
          reason: !paidToEn ? 'Missing payee name' : 'Missing or zero amount',
        });
        continue;
      }

      const matchIdx = list.findIndex(
        (v) =>
          (voucherNo && normCompare(v.voucherNo) === normCompare(voucherNo)) ||
          (dateIn && v.date === dateIn && v.amount === amountIn && normCompare(v.paidToEn) === normCompare(paidToEn))
      );

      const descEnIn = pickStr(m, ['Description', 'Details', 'Reason', 'البيان', 'الوصف']);
      const descArIn = pickStr(m, ['Description Ar', 'البيان بالعربية']);
      const invoiceNoIn = pickStr(m, ['Invoice No', 'Invoice', 'رقم الفاتورة']);
      const methodParsed = parsePaymentMethod(pickRaw(m, ['Payment Method', 'Method', 'طريقة الدفع']).value);
      const preparedByIn = pickStr(m, ['Prepared By', 'إعداد']);
      const sourceParsed = parseVoucherSource(pickRaw(m, ['Source', 'Type', 'المصدر']).value);
      const notesIn = pickStr(m, ['Notes', 'Remarks', 'ملاحظات']);

      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const nextDate = mergeFieldStr(existing, 'date', dateIn, 'Date', mode, changes);
        const updated: Voucher = {
          ...existing,
          voucherNo: mergeFieldStr(existing, 'voucherNo', voucherNo, 'Voucher No', mode, changes),
          date: nextDate,
          monthKey: /^\d{4}-\d{2}/.test(nextDate) ? nextDate.slice(0, 7) : existing.monthKey,
          paidToEn: mergeFieldStr(existing, 'paidToEn', paidToEn, 'Paid To', mode, changes),
          paidToAr: mergeFieldStr(existing, 'paidToAr', paidToArIn, 'Paid To Ar', mode, changes),
          descriptionEn: mergeFieldStr(existing, 'descriptionEn', descEnIn, 'Description', mode, changes),
          descriptionAr: mergeFieldStr(existing, 'descriptionAr', descArIn, 'Description Ar', mode, changes),
          invoiceNo: mergeFieldStr(existing, 'invoiceNo', invoiceNoIn, 'Invoice No', mode, changes),
          paymentMethod:
            methodParsed && methodParsed !== existing.paymentMethod && canOverwrite
              ? (changes.push({ field: 'Method', from: existing.paymentMethod, to: methodParsed }), methodParsed)
              : existing.paymentMethod,
          amount: mergeFieldNum(existing, 'amount', amountIn, 'Amount', mode, changes, true),
          preparedBy: mergeFieldStr(existing, 'preparedBy', preparedByIn, 'Prepared By', mode, changes),
          source:
            sourceParsed && sourceParsed !== existing.source && canOverwrite
              ? (changes.push({ field: 'Source', from: existing.source, to: sourceParsed }), sourceParsed)
              : existing.source,
          notes: mergeFieldStr(existing, 'notes', notesIn, 'Notes', mode, changes),
        };
        matchedIds.add(existing.id);
        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.voucherNo,
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.voucherNo,
            summary: `${existing.paidToEn} · ${existing.amount} SAR`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        const finalDate = dateIn || new Date().toISOString().slice(0, 10);
        const created: Voucher = {
          id: makeSafeId('vch'),
          voucherNo: voucherNo || `EO-${String(list.length + 1).padStart(3, '0')}`,
          date: finalDate,
          monthKey: /^\d{4}-\d{2}/.test(finalDate) ? finalDate.slice(0, 7) : new Date().toISOString().slice(0, 7),
          paidToEn,
          paidToAr: paidToArIn,
          descriptionEn: descEnIn || 'Imported voucher',
          descriptionAr: descArIn,
          invoiceNo: invoiceNoIn,
          paymentMethod: methodParsed ?? 'Cash',
          amount: amountIn,
          preparedBy: preparedByIn,
          source: sourceParsed ?? 'Exchange Order',
          notes: notesIn,
        };
        list.unshift(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.voucherNo,
          summary: `${created.paidToEn} · ${created.amount} SAR`,
          record: created,
        });
      }
    }
    working.vouchers = applyExactReplace(
      list,
      (v) => v.voucherNo || v.paidToEn || '—',
      (v) => `${v.paidToEn} · ${v.amount} SAR · ${v.date}`
    );
  } else if (target === 'driver-penalties') {
    const list = [...working.driverPenalties];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const driverName = pickStr(m, DRIVER_NAME_ALIASES, override?.nameColumn);
      const iqamaNo = pickStr(m, ['Iqama', 'Iqama No', 'رقم الإقامة']);
      const plateNo = pickStr(m, PLATE_ALIASES, override?.plateColumn) || (autoPlateCol ? normStr(data[autoPlateCol]) : '');
      const amountIn = pickNum(m, ['Amount', 'Penalty Amount', 'Fine', 'المبلغ', 'الغرامة']);
      if (amountIn === null || amountIn <= 0) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: driverName || iqamaNo || plateNo || '—',
          summary: '',
          reason: 'Missing or zero amount',
        });
        continue;
      }
      const driversBefore = working.drivers.length;
      const matchedDriver = ensureDriverForRow(driverName, iqamaNo, plateNo);
      const driverWasAutoAdded = working.drivers.length > driversBefore;
      if (!matchedDriver) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: driverName || iqamaNo || plateNo || '—',
          summary: `${amountIn} SAR`,
          reason: autoCreateDrivers ? 'Missing driver name, Iqama, and plate' : 'Driver not found in software',
        });
        continue;
      }

      const dateIn = pickDate(m, ['Date', 'التاريخ']);
      const timeIn = pickStr(m, ['Time', 'الوقت']);
      const penaltyType = pickStr(m, ['Penalty Type', 'Type', 'نوع المخالفة']) || 'Other';
      const remarksIn = pickStr(m, ['Remarks', 'Notes', 'ملاحظات']);
      const statusParsed = parseDriverPenaltyStatus(pickRaw(m, ['Status', 'الحالة']).value);

      const matchIdx = list.findIndex(
        (p) =>
          p.driverId === matchedDriver.id &&
          (!dateIn || p.date === dateIn) &&
          (!timeIn || !p.time || normCompare(p.time) === normCompare(timeIn)) &&
          p.amount === amountIn &&
          normCompare(p.penaltyType) === normCompare(penaltyType)
      );

      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const updated: DriverPenalty = {
          ...existing,
          time: mergeFieldStr(existing, 'time', timeIn, 'Time', mode, changes),
          remarks: mergeFieldStr(existing, 'remarks', remarksIn, 'Remarks', mode, changes),
          status:
            statusParsed && statusParsed !== existing.status && canOverwrite
              ? (changes.push({ field: 'Status', from: existing.status, to: statusParsed }), statusParsed)
              : existing.status,
        };
        matchedIds.add(existing.id);
        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.driverName,
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.driverName,
            summary: `${existing.penaltyType} · ${existing.amount} SAR`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        const created: DriverPenalty = {
          id: makeSafeId('dpen'),
          driverId: matchedDriver.id,
          driverName: matchedDriver.nameEn,
          date: dateIn || new Date().toISOString().slice(0, 10),
          time: timeIn,
          penaltyType,
          remarks: remarksIn,
          amount: amountIn,
          status: statusParsed ?? 'Outstanding',
        };
        list.unshift(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.driverName,
          summary: `${created.penaltyType} · ${created.amount} SAR${driverWasAutoAdded ? ' (+ auto-added driver)' : ''}`,
          record: created,
        });
      }
    }
    working.driverPenalties = applyExactReplace(
      list,
      (p) => p.driverName || '—',
      (p) => `${p.penaltyType} · ${p.amount} SAR · ${p.date}`
    );
  } else if (target === 'car-penalties') {
    const list = [...working.carPenalties];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const plateNoRaw =
        pickStr(m, PLATE_ALIASES, override?.plateColumn) || (autoPlateCol ? normStr(data[autoPlateCol]) : '');
      const violationNo = pickStr(m, ['Violation No', 'Violation #', 'Ticket No', 'رقم المخالفة']);
      const amountIn = pickNum(m, ['Amount', 'Fine', 'المبلغ', 'الغرامة']);
      const plateNo = isRealPlateValue(plateNoRaw) ? plateNoRaw : '';
      if (!plateNo || amountIn === null || amountIn <= 0) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: plateNoRaw || violationNo || '—',
          summary: amountIn !== null ? `${amountIn} SAR` : '',
          reason: !plateNo ? 'Missing or invalid plate number' : 'Missing or zero amount',
        });
        continue;
      }

      const dateIn = pickDate(m, ['Date', 'التاريخ']);
      const batchDateIn = pickDate(m, ['Batch Date', 'Report Date', 'تاريخ الكشف']);
      const markIn = pickStr(m, ['Mark', 'Car Type', 'Vehicle', 'النوع', 'العلامة']);
      const timeIn = pickStr(m, ['Time', 'الوقت']);
      const cityIn = pickStr(m, ['City', 'المدينة']);
      const remarksIn = pickStr(m, ['Remarks', 'Notes', 'ملاحظات']);
      const statusParsed = parseCarPenaltyStatus(pickRaw(m, ['Status', 'الحالة']).value);

      const matchIdx = list.findIndex((c) => {
        if (violationNo && c.violationNo && normCompare(c.violationNo) === normCompare(violationNo)) return true;
        if (normPlate(c.plateNo) !== normPlate(plateNo)) return false;
        if (!dateIn || c.date !== dateIn || c.amount !== amountIn) return false;
        // Two identical-amount fines on the same day at different times or cities are distinct violations
        if (timeIn && c.time && normCompare(c.time) !== normCompare(timeIn)) return false;
        if (cityIn && c.city && normCompare(c.city) !== normCompare(cityIn)) return false;
        return true;
      });

      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const updated: CarPenalty = {
          ...existing,
          batchDate: mergeFieldStr(existing, 'batchDate', batchDateIn, 'Batch Date', mode, changes),
          mark: mergeFieldStr(existing, 'mark', markIn, 'Mark', mode, changes),
          plateNo: mergeFieldStr(existing, 'plateNo', plateNo, 'Plate', mode, changes),
          amount: mergeFieldNum(existing, 'amount', amountIn, 'Amount', mode, changes, true),
          date: mergeFieldStr(existing, 'date', dateIn, 'Date', mode, changes),
          time: mergeFieldStr(existing, 'time', timeIn, 'Time', mode, changes),
          city: mergeFieldStr(existing, 'city', cityIn, 'City', mode, changes),
          violationNo: mergeFieldStr(existing, 'violationNo', violationNo, 'Violation No', mode, changes),
          remarks: mergeFieldStr(existing, 'remarks', remarksIn, 'Remarks', mode, changes),
          status:
            statusParsed && statusParsed !== existing.status && canOverwrite
              ? (changes.push({ field: 'Status', from: existing.status, to: statusParsed }), statusParsed)
              : existing.status,
        };
        matchedIds.add(existing.id);
        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.plateNo,
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.plateNo,
            summary: `${existing.amount} SAR · ${existing.status}`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        const created: CarPenalty = {
          id: makeSafeId('cpen'),
          batchDate: batchDateIn || dateIn || new Date().toISOString().slice(0, 10),
          serialNo: list.length + 1,
          mark: markIn,
          plateNo,
          amount: amountIn,
          date: dateIn,
          time: timeIn,
          city: cityIn,
          violationNo,
          remarks: remarksIn,
          status: statusParsed ?? 'Unpaid',
        };
        list.unshift(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.plateNo,
          summary: `${created.amount} SAR · ${created.status}`,
          record: created,
        });
      }
    }
    working.carPenalties = applyExactReplace(
      list,
      (c) => c.plateNo || '—',
      (c) => `${c.amount} SAR · ${c.date || c.batchDate || '—'}`
    );
  } else if (target === 'fleet-issues') {
    const list = [...working.fleetIssues];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const plateNo =
        pickStr(m, PLATE_ALIASES, override?.plateColumn) || (autoPlateCol ? normStr(data[autoPlateCol]) : '');
      const issue = pickStr(m, ['Issue', 'Problem', 'Description', 'العطل', 'المشكلة']);
      if (!plateNo || !issue) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: plateNo || '—',
          summary: issue,
          reason: 'Missing plate or issue',
        });
        continue;
      }

      const dateIn = pickDate(m, ['Date', 'التاريخ']);
      const companyIn = pickStr(m, ['Company', 'Client', 'Customer', 'الشركة', 'العميل']);
      const carTypeIn = pickStr(m, ['Car Type', 'Vehicle Type', 'نوع المركبة']);
      const penaltyIn = pickNum(m, ['Penalty Amount', 'Penalty', 'Amount', 'الغرامة', 'المبلغ']);
      const statusParsed = parseFleetIssueStatus(pickRaw(m, ['Status', 'الحالة']).value);

      const matchIdx = list.findIndex(
        (f) =>
          normPlate(f.plateNo) === normPlate(plateNo) &&
          (!dateIn || f.date === dateIn) &&
          normCompare(f.issue) === normCompare(issue)
      );

      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const updated: FleetIssue = {
          ...existing,
          company: mergeFieldStr(existing, 'company', companyIn, 'Company', mode, changes),
          carType: mergeFieldStr(existing, 'carType', carTypeIn, 'Car Type', mode, changes),
          penaltyAmount: mergeFieldNum(existing, 'penaltyAmount', penaltyIn, 'Penalty', mode, changes, false),
          status:
            statusParsed && statusParsed !== existing.status && canOverwrite
              ? (changes.push({ field: 'Status', from: existing.status, to: statusParsed }), statusParsed)
              : existing.status,
        };
        matchedIds.add(existing.id);
        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.plateNo,
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.plateNo,
            summary: `${existing.issue} · ${existing.status}`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        const created: FleetIssue = {
          id: makeSafeId('iss'),
          date: dateIn || new Date().toISOString().slice(0, 10),
          company: companyIn || 'DAYIM',
          carType: carTypeIn,
          plateNo,
          issue,
          penaltyAmount: penaltyIn ?? 0,
          status: statusParsed ?? 'Open',
        };
        list.unshift(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.plateNo,
          summary: `${created.issue} · ${created.status}`,
          record: created,
        });
      }
    }
    working.fleetIssues = applyExactReplace(
      list,
      (f) => f.plateNo || '—',
      (f) => `${f.issue} · ${f.date}`
    );
  } else if (target === 'customer-cars') {
    const list = [...working.customerCars];
    for (const { rowNum, data } of tableRows) {
      if (isSummaryRow(data)) {
        skipSummaryRow(rowNum, data);
        continue;
      }
      const m = buildRowMap(data);
      const plateNoRaw =
        pickStr(m, PLATE_ALIASES, override?.plateColumn) ||
        (autoPlateCol ? normStr(data[autoPlateCol]) : '');
      const rawMakeIn = pickStr(m, MAKE_ALIASES);
      const isGenericMake = /^(car|cars|vehicle|vehicles|سيارة|سيارات)$/i.test(rawMakeIn);
      const makeIn = isGenericMake ? '' : rawMakeIn;
      const listDateIn = pickDate(m, ['List Date', 'Date', 'تاريخ القائمة', 'التاريخ']);
      const vehicleTypeIn = pickStr(m, ['Vehicle Type', 'Type', 'نوع المركبة']);
      const originIn = pickStr(m, ['Origin', 'From', 'من']);
      const destIn = pickStr(m, ['Destination', 'To', 'إلى', 'الى']);
      const receivedIn = pickDate(m, ['Date Received', 'Received', 'تاريخ الاستلام']);
      const deliveredIn = pickDate(m, ['Date Delivered', 'Delivered', 'تاريخ التسليم']);
      const rawNotesIn = pickStr(m, ['Notes', 'Remarks', 'ملاحظات']);
      const statusParsed = parseCustomerCarStatus(pickRaw(m, ['Status', 'الحالة']).value);
      const incomingStatus = statusParsed?.status ?? null;
      const notesIn =
        statusParsed?.isReturned && !rawNotesIn.toLowerCase().includes('return') && !rawNotesIn.includes('مرتجع')
          ? rawNotesIn
            ? `${rawNotesIn} · Returned`
            : 'Returned'
          : rawNotesIn;

      if (!isRealPlateValue(plateNoRaw)) {
        track('skip');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'skip',
          label: plateNoRaw || makeIn || '—',
          summary: '',
          reason: plateNoRaw
            ? `Not a real vehicle plate ("${plateNoRaw}")`
            : 'Missing real plate number',
        });
        continue;
      }
      const plateNo = plateNoRaw;

      const matchIdx = list.findIndex((c) => {
        if (normPlate(c.plateNo) !== normPlate(plateNo)) return false;
        if (!allowMultiPlate) return true;
        // Keep distinct movements of the same vehicle when list/received dates or route clearly differ
        if (listDateIn && c.listDate && c.listDate !== listDateIn) return false;
        if (receivedIn && c.dateReceived && c.dateReceived !== receivedIn) return false;
        if (destIn && c.destination && normCompare(c.destination) !== normCompare(destIn)) return false;
        if (originIn && c.origin && normCompare(c.origin) !== normCompare(originIn)) return false;
        return true;
      });
      if (matchIdx >= 0) {
        const existing = list[matchIdx];
        const changes: FieldChange[] = [];
        const updated: CustomerCar = {
          ...existing,
          plateNo: mergeFieldStr(existing, 'plateNo', plateNo, 'Plate', mode, changes),
          listDate: mergeFieldStr(existing, 'listDate', listDateIn, 'List Date', mode, changes),
          vehicleType: mergeFieldStr(existing, 'vehicleType', vehicleTypeIn, 'Type', mode, changes),
          make: mergeFieldStr(existing, 'make', makeIn, 'Make', mode, changes),
          origin: mergeFieldStr(existing, 'origin', originIn, 'From', mode, changes),
          destination: mergeFieldStr(existing, 'destination', destIn, 'To', mode, changes),
          dateReceived: mergeFieldStr(existing, 'dateReceived', receivedIn, 'Received', mode, changes),
          dateDelivered: mergeFieldStr(existing, 'dateDelivered', deliveredIn, 'Delivered', mode, changes),
          notes: mergeFieldStr(existing, 'notes', notesIn, 'Notes', mode, changes),
          status:
            incomingStatus && incomingStatus !== existing.status && canOverwrite
              ? (changes.push({ field: 'Status', from: existing.status, to: incomingStatus }), incomingStatus)
              : existing.status,
        };
        matchedIds.add(existing.id);
        if (changes.length > 0) {
          list[matchIdx] = updated;
          track('update');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'update',
            label: updated.plateNo,
            summary: formatChangesText(changes),
            changes,
            record: updated,
          });
        } else {
          track('unchanged');
          rows.push({
            rowNum,
            sheetName,
            target,
            action: 'unchanged',
            label: existing.plateNo,
            summary: `${existing.make} · ${existing.status}`,
            reason: mode === 'new-only' ? 'Already exists (kept)' : 'Already up to date',
          });
        }
      } else {
        const created: CustomerCar = {
          id: makeSafeId('ccar'),
          serialNo: list.length + 1,
          listDate: listDateIn || new Date().toISOString().slice(0, 10),
          vehicleType: vehicleTypeIn,
          make: makeIn || rawMakeIn || vehicleTypeIn || 'Vehicle',
          plateNo,
          origin: originIn,
          destination: destIn,
          status: incomingStatus ?? 'Present Here',
          dateReceived: receivedIn,
          dateDelivered: deliveredIn,
          notes: notesIn,
        };
        list.push(created);
        matchedIds.add(created.id);
        track('new');
        rows.push({
          rowNum,
          sheetName,
          target,
          action: 'new',
          label: created.plateNo,
          summary: `${created.make} · ${statusParsed?.isReturned ? 'Returned (Present Here)' : created.status}${created.destination ? ` · ${created.destination}` : ''}`,
          record: created,
        });
      }
    }
    working.customerCars = applyExactReplace(
      list,
      (c) => `${c.make} · ${c.plateNo}`,
      (c) => `${c.origin || '—'} → ${c.destination || '—'} · ${c.status}`
    );
  }

  return {
    rows,
    counts,
    removedIds,
    headerRowNum,
    headers: displayHeaders.length ? displayHeaders : headers,
    maxHeaderScan,
    autoCreatedDriversCount,
    dataRowsInFile: tableRows.length,
    footerStoppedAtRow,
  };
}

function targetToSnapshotKey(target: ExcelImportTarget): keyof WorkspaceSnapshotData {
  switch (target) {
    case 'drivers':
      return 'drivers';
    case 'trips':
      return 'trips';
    case 'employees':
      return 'employees';
    case 'attendance':
      return 'attendance';
    case 'vouchers':
      return 'vouchers';
    case 'driver-penalties':
      return 'driverPenalties';
    case 'car-penalties':
      return 'carPenalties';
    case 'fleet-issues':
      return 'fleetIssues';
    case 'customer-cars':
      return 'customerCars';
  }
}

const TARGET_PRIORITY: Record<ExcelImportTarget, number> = {
  drivers: 1,
  employees: 2,
  trips: 3,
  attendance: 4,
  vouchers: 5,
  'driver-penalties': 6,
  'car-penalties': 7,
  'fleet-issues': 8,
  'customer-cars': 9,
};

export function buildImportPlan(
  target: ExcelImportTarget,
  workbook: XLSX.WorkBook,
  sheetName: string,
  current: WorkspaceSnapshotData,
  options: ImportOptions
): ImportPlan {
  const working: WorkspaceSnapshotData = {
    drivers: [...current.drivers],
    trips: [...current.trips],
    employees: [...current.employees],
    attendance: current.attendance.map((s) => ({ ...s, records: { ...s.records } })),
    vouchers: [...current.vouchers],
    driverPenalties: [...current.driverPenalties],
    carPenalties: [...current.carPenalties],
    fleetIssues: [...current.fleetIssues],
    customerCars: [...current.customerCars],
  };

  const {
    rows,
    counts,
    removedIds: sheetRemovedIds,
    headerRowNum,
    headers,
    maxHeaderScan,
    autoCreatedDriversCount,
    dataRowsInFile,
    footerStoppedAtRow,
  } = processSheetIntoState(target, workbook, sheetName, working, options);
  const nextData: Partial<WorkspaceSnapshotData> = {};
  const removedIds: RemovedIdsMap = {};
  const key = targetToSnapshotKey(target);
  if (counts.newCount > 0 || counts.updateCount > 0 || counts.removeCount > 0) {
    // Assign typed slice safely
    (nextData as Record<string, unknown>)[key] = working[key];
  }
  if (sheetRemovedIds.length > 0) {
    removedIds[key] = sheetRemovedIds;
  }
  if (autoCreatedDriversCount > 0) {
    nextData.drivers = working.drivers;
  }

  return {
    target,
    rows,
    counts,
    nextData,
    removedIds,
    headerRowNum,
    headers,
    maxHeaderScan,
    autoCreatedDriversCount,
    dataRowsInFile,
    footerStoppedAtRow,
  };
}

/**
 * Smart multi-sheet sync across an entire Excel workbook.
 * Automatically checks every sheet, runs Drivers & Employees first so linked rows
 * (Trips, Driver Penalties, Attendance) match immediately, and returns exact diffs.
 */
export function buildWorkbookSyncPlan(
  workbook: XLSX.WorkBook,
  sheetTargets: Record<string, ExcelImportTarget | 'ignore'>,
  current: WorkspaceSnapshotData,
  options: ImportOptions
): WorkbookSyncPlan {
  const working: WorkspaceSnapshotData = {
    drivers: [...current.drivers],
    trips: [...current.trips],
    employees: [...current.employees],
    attendance: current.attendance.map((s) => ({ ...s, records: { ...s.records } })),
    vouchers: [...current.vouchers],
    driverPenalties: [...current.driverPenalties],
    carPenalties: [...current.carPenalties],
    fleetIssues: [...current.fleetIssues],
    customerCars: [...current.customerCars],
  };

  const orderedNames = [...workbook.SheetNames].sort((a, b) => {
    const ta = sheetTargets[a] ?? 'ignore';
    const tb = sheetTargets[b] ?? 'ignore';
    const pa = ta === 'ignore' ? 99 : TARGET_PRIORITY[ta];
    const pb = tb === 'ignore' ? 99 : TARGET_PRIORITY[tb];
    return pa - pb;
  });

  const resultMap = new Map<string, SheetSyncResult>();
  const allRows: ImportPreviewRow[] = [];
  const totals = emptyCounts();
  const changedSet = new Set<ExcelImportTarget>();
  const removedIds: RemovedIdsMap = {};
  let totalAutoCreatedDrivers = 0;
  let totalDataRowsInFile = 0;

  for (const name of orderedNames) {
    const target = sheetTargets[name] ?? 'ignore';
    if (target === 'ignore') {
      resultMap.set(name, {
        sheetName: name,
        target: 'ignore',
        rows: [],
        counts: emptyCounts(),
        headerRowNum: 1,
        headers: [],
        maxHeaderScan: 1,
        dataRowsInFile: 0,
      });
      continue;
    }
    const {
      rows,
      counts,
      removedIds: sheetRemovedIds,
      headerRowNum,
      headers,
      maxHeaderScan,
      autoCreatedDriversCount,
      dataRowsInFile,
      footerStoppedAtRow,
    } = processSheetIntoState(target, workbook, name, working, options);
    resultMap.set(name, {
      sheetName: name,
      target,
      rows,
      counts,
      headerRowNum,
      headers,
      maxHeaderScan,
      dataRowsInFile,
      footerStoppedAtRow,
    });
    allRows.push(...rows);
    totals.newCount += counts.newCount;
    totals.updateCount += counts.updateCount;
    totals.unchangedCount += counts.unchangedCount;
    totals.skipCount += counts.skipCount;
    totals.removeCount += counts.removeCount;
    totalAutoCreatedDrivers += autoCreatedDriversCount;
    totalDataRowsInFile += dataRowsInFile;
    if (counts.newCount > 0 || counts.updateCount > 0 || counts.removeCount > 0) {
      changedSet.add(target);
    }
    if (sheetRemovedIds.length > 0) {
      const key = targetToSnapshotKey(target);
      const prev = removedIds[key] ?? [];
      removedIds[key] = Array.from(new Set([...prev, ...sheetRemovedIds]));
    }
  }
  if (totalAutoCreatedDrivers > 0) {
    changedSet.add('drivers');
  }

  const nextData: Partial<WorkspaceSnapshotData> = {};
  for (const target of changedSet) {
    const key = targetToSnapshotKey(target);
    (nextData as Record<string, unknown>)[key] = working[key];
  }

  return {
    sheets: workbook.SheetNames.map(
      (name) =>
        resultMap.get(name) ?? {
          sheetName: name,
          target: 'ignore',
          rows: [],
          counts: emptyCounts(),
          headerRowNum: 1,
          headers: [],
          maxHeaderScan: 1,
          dataRowsInFile: 0,
        }
    ),
    rows: allRows,
    counts: totals,
    nextData,
    removedIds,
    changedTargets: Array.from(changedSet),
    autoCreatedDriversCount: totalAutoCreatedDrivers,
    dataRowsInFile: totalDataRowsInFile,
  };
}

/**
 * Generates and downloads a pre-filled multi-sheet Month-End Closing Excel template (.xlsx)
 * matching all import headers so re-uploading produces zero skipped rows.
 */
export function downloadClosingExcelTemplate(
  snapshot: Pick<WorkspaceSnapshotData, 'employees' | 'drivers' | 'driverPenalties' | 'carPenalties' | 'attendance'>,
  monthKey: string
): void {
  const wb = XLSX.utils.book_new();

  // 1. Employees Payroll sheet
  const empRows = snapshot.employees.map((e) => ({
    'Employee Name': e.nameEn,
    'Arabic Name': e.nameAr ?? '',
    'Iqama No': e.iqamaNo ?? '',
    'Designation': e.designationEn,
    'Branch': e.branch,
    'Mobile': e.mobile ?? '',
    'Basic Salary': e.basicSalary ?? 0,
    'Allowances': e.allowances ?? 0,
    'Deductions': e.deductions ?? 0,
    'Notes': e.notes ?? '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(empRows.length ? empRows : [
    { 'Employee Name': '', 'Arabic Name': '', 'Iqama No': '', 'Designation': '', 'Branch': 'Jeddah', 'Mobile': '', 'Basic Salary': 0, 'Allowances': 0, 'Deductions': 0, 'Notes': '' },
  ]), 'Employees');

  // 2. Drivers Payroll sheet
  const drvRows = snapshot.drivers.map((d) => ({
    'Driver Name': d.nameEn,
    'Arabic Name': d.nameAr ?? '',
    'Iqama No': d.iqamaNo ?? '',
    'Plate No': d.plateNo ?? '',
    'Car Type': d.carType ?? '',
    'Branch': d.branch,
    'Mobile': d.mobile ?? '',
    'Status': d.status,
    'Basic Salary': d.basicSalary ?? 0,
    'Allowances': d.allowances ?? 0,
    'Trip Bonus': d.tripBonus ?? 0,
    'Advance': d.advance ?? 0,
    'Deductions': d.deductions ?? 0,
    'Notes': d.notes ?? '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(drvRows.length ? drvRows : [
    { 'Driver Name': '', 'Arabic Name': '', 'Iqama No': '', 'Plate No': '', 'Car Type': 'Trailer', 'Branch': 'Jeddah', 'Mobile': '', 'Status': 'Current', 'Basic Salary': 0, 'Allowances': 0, 'Trip Bonus': 0, 'Advance': 0, 'Deductions': 0, 'Notes': '' },
  ]), 'Drivers');

  // 3. Driver Penalties sheet (only Outstanding by default so user adds new or reviews open ones)
  const dpRows = snapshot.driverPenalties
    .filter((p) => p.status === 'Outstanding' || (p.date ?? '').startsWith(monthKey))
    .map((p) => ({
      'Driver Name': p.driverName,
      'Date': p.date,
      'Time': p.time ?? '',
      'Penalty Type': p.penaltyType,
      'Amount': p.amount,
      'Status': p.status,
      'Remarks': p.remarks ?? '',
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dpRows.length ? dpRows : [
    { 'Driver Name': '', 'Date': `${monthKey}-01`, 'Time': '', 'Penalty Type': 'Extra Diesel', 'Amount': 0, 'Status': 'Outstanding', 'Remarks': '' },
  ]), 'Driver Penalties');

  // 4. Car Fines / Traffic Violations sheet (auto-linked to drivers by Plate No)
  const cpRows = snapshot.carPenalties
    .filter((c) => c.status === 'Unpaid' || (c.date ?? '').startsWith(monthKey) || (c.batchDate ?? '').startsWith(monthKey))
    .map((c) => ({
      'Plate No': c.plateNo,
      'Mark': c.mark ?? '',
      'Amount': c.amount,
      'Date': c.date ?? '',
      'Batch Date': c.batchDate ?? '',
      'City': c.city ?? '',
      'Violation No': c.violationNo ?? '',
      'Status': c.status,
      'Remarks': c.remarks ?? '',
    }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cpRows.length ? cpRows : [
    { 'Plate No': '', 'Mark': '', 'Amount': 0, 'Date': `${monthKey}-01`, 'Batch Date': `${monthKey}-01`, 'City': 'Jeddah', 'Violation No': '', 'Status': 'Unpaid', 'Remarks': '' },
  ]), 'Traffic Violations');

  // 5. Attendance sheet for selected month
  const [yr, mo] = monthKey.split('-').map(Number);
  const daysInMonth = yr && mo ? new Date(yr, mo, 0).getDate() : 30;
  const attSheet = snapshot.attendance.find((a) => a.monthKey === monthKey);
  const attRows = snapshot.employees.map((e) => {
    const rec: Record<string, string> = {
      'Employee Name': e.nameEn,
      'Iqama No': e.iqamaNo ?? '',
    };
    const empDays = attSheet?.records[e.id] ?? {};
    for (let d = 1; d <= daysInMonth; d++) {
      rec[String(d)] = empDays[String(d)] ?? '';
    }
    return rec;
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(attRows), 'Attendance');

  XLSX.writeFile(wb, `Al-Esnad-Month-End-Closing-${monthKey}.xlsx`);
}

