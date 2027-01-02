import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Layers, Loader2, ShieldCheck, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  buildImportPlan,
  buildWorkbookSyncPlan,
  detectSheetTarget,
  findBestSheetForTarget,
  type ImportPreviewRow,
  type ImportUpdateMode,
  type ParsedWorkbook,
  type SheetColumnOverride,
} from '../utils/excelImport';
import { IMPORT_ACCEPT, readDocumentAsWorkbook } from '../utils/documentImport';
import { EXCEL_IMPORT_EVENT, type ExcelImportTarget } from '../utils/excelImportEvent';
import { Modal } from './Modal';

type ImportMode = 'auto' | 'single';
type PreviewFilter = 'changes' | 'new' | 'update' | 'remove' | 'unchanged' | 'skip';

const TARGET_OPTIONS: Array<{
  id: ExcelImportTarget;
  labelEn: string;
  labelAr: string;
  hintEn: string;
  hintAr: string;
}> = [
  {
    id: 'drivers',
    labelEn: 'Drivers & Fleet',
    labelAr: 'السائقون والأسطول',
    hintEn: 'Driver Name, Arabic Name, Iqama No, Mobile, Car Type, Plate No, Branch, Status (Current / Left / Fired), Basic Salary, Allowances, Trip Bonus, Advance, Deductions',
    hintAr: 'اسم السائق، الاسم بالعربية، الإقامة، الجوال، المركبة، اللوحة، الفرع، الحالة، الراتب الأساسي، البدلات، مكافأة الرحلات، السلفة، الخصومات',
  },
  {
    id: 'trips',
    labelEn: 'Trips Log',
    labelAr: 'سجل الرحلات',
    hintEn: 'Trip No, Driver (or Iqama / Plate), Departure Date, Delivery Date, Origin, Destination, Cargo, Status',
    hintAr: 'رقم الرحلة، السائق (أو الإقامة / اللوحة)، تاريخ المغادرة، تاريخ التسليم، من، إلى، الحمولة، الحالة',
  },
  {
    id: 'employees',
    labelEn: 'Employees & Payroll',
    labelAr: 'الموظفون والرواتب',
    hintEn: 'Employee Name, Arabic Name, Designation, Iqama No, Mobile, Branch, Basic Salary, Allowances, Deductions',
    hintAr: 'اسم الموظف، المسمى الوظيفي، الإقامة، الجوال، الفرع، الراتب الأساسي، البدلات، الخصومات',
  },
  {
    id: 'attendance',
    labelEn: 'Office Attendance',
    labelAr: 'حضور الموظفين',
    hintEn: 'Employee Name (or Iqama) plus day columns 1..31 with codes P / A / L / S / H / W',
    hintAr: 'اسم الموظف (أو الإقامة) وأعمدة الأيام 1 إلى 31 بالرموز P / A / L / S / H / W',
  },
  {
    id: 'vouchers',
    labelEn: 'Cash & Vouchers',
    labelAr: 'النقد وأوامر الصرف',
    hintEn: 'Voucher No, Date, Paid To, Description, Invoice No, Payment Method, Amount, Source',
    hintAr: 'رقم السند، التاريخ، المستفيد، البيان، رقم الفاتورة، طريقة الدفع، المبلغ، المصدر',
  },
  {
    id: 'driver-penalties',
    labelEn: 'Driver Penalties',
    labelAr: 'مخالفات السائقين',
    hintEn: 'Driver (or Iqama / Plate), Date, Penalty Type, Amount, Status, Remarks',
    hintAr: 'السائق (أو الإقامة / اللوحة)، التاريخ، نوع المخالفة، المبلغ، الحالة، ملاحظات',
  },
  {
    id: 'car-penalties',
    labelEn: 'Traffic Violations',
    labelAr: 'المخالفات المرورية',
    hintEn: 'Plate No, Amount, Date, Violation No, City, Mark, Status, Remarks',
    hintAr: 'رقم اللوحة، المبلغ، التاريخ، رقم المخالفة، المدينة، النوع، الحالة',
  },
  {
    id: 'fleet-issues',
    labelEn: 'Fleet Issues',
    labelAr: 'أعطال الأسطول',
    hintEn: 'Date, Company, Car Type, Plate No, Issue, Penalty Amount, Status',
    hintAr: 'التاريخ، الشركة، نوع المركبة، رقم اللوحة، العطل، الغرامة، الحالة',
  },
  {
    id: 'customer-cars',
    labelEn: 'Customer Cars',
    labelAr: 'سيارات العملاء',
    hintEn: 'Plate No, Make, Vehicle Type, Origin, Destination, List Date, Date Received, Date Delivered, Status',
    hintAr: 'رقم اللوحة، الماركة، نوع المركبة، من، إلى، تاريخ الاستلام، تاريخ التسليم، الحالة',
  },
];

const TARGET_MAP = new Map(TARGET_OPTIONS.map((o) => [o.id, o]));

export function ExcelImportModal() {
  const {
    drivers,
    trips,
    employees,
    attendance,
    vouchers,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
    applyBulkImport,
    showToast,
  } = useWorkspace();
  const { isAr, t } = useLanguage();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ImportMode>('auto');
  const [target, setTarget] = useState<ExcelImportTarget>('drivers');
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null);
  const [fileName, setFileName] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [sheetTargets, setSheetTargets] = useState<Record<string, ExcelImportTarget | 'ignore'>>({});
  const [sheetOverrides, setSheetOverrides] = useState<Record<string, SheetColumnOverride>>({});
  const [updateMode, setUpdateMode] = useState<ImportUpdateMode>('update-and-fill');
  const [autoCreateMissingDrivers, setAutoCreateMissingDrivers] = useState(false);
  const [allowMultiplePerPlate, setAllowMultiplePerPlate] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [attendanceMonth, setAttendanceMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('changes');
  const [busy, setBusy] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<ExcelImportTarget | undefined>;
      if (custom.detail) {
        setTarget(custom.detail);
        setMode('single');
      } else {
        setMode('auto');
      }
      setParsed(null);
      setFileName('');
      setSheetName('');
      setSheetTargets({});
      setSheetOverrides({});
      setPreviewFilter('changes');
      setShowAllRows(false);
      setOpen(true);
    };
    window.addEventListener(EXCEL_IMPORT_EVENT, handler);
    return () => window.removeEventListener(EXCEL_IMPORT_EVENT, handler);
  }, []);

  const targetMeta = TARGET_MAP.get(target) ?? TARGET_OPTIONS[0];

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReadingFile(true);
    try {
      const wb = await readDocumentAsWorkbook(file);
      if (!wb.sheetNames.length) {
        showToast(
          t('No readable tables or data found in this file.', 'لم يتم العثور على جداول أو بيانات قابلة للقراءة في هذا الملف.'),
          'error'
        );
        return;
      }
      const detected: Record<string, ExcelImportTarget | 'ignore'> = {};
      for (const name of wb.sheetNames) {
        detected[name] = detectSheetTarget(wb.workbook, name);
      }
      setParsed(wb);
      setFileName(file.name);
      setSheetTargets(detected);
      setSheetOverrides({});
      setSheetName(findBestSheetForTarget(wb.workbook, target));
      setPreviewFilter('changes');
      setShowAllRows(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      showToast(
        msg ||
          t(
            'Could not read file. Supported: Excel (.xlsx/.xls/.csv), Word (.docx), and PDF (.pdf).',
            'تعذر قراءة الملف. الصيغ المدعومة: إكسل وCSV ووورد (.docx) وPDF.'
          ),
        'error'
      );
    } finally {
      setReadingFile(false);
    }
  };

  const snapshot = useMemo(
    () => ({
      drivers,
      trips,
      employees,
      attendance,
      vouchers,
      driverPenalties,
      carPenalties,
      fleetIssues,
      customerCars,
    }),
    [drivers, trips, employees, attendance, vouchers, driverPenalties, carPenalties, fleetIssues, customerCars]
  );

  const singlePlan = useMemo(() => {
    if (!parsed || mode !== 'single' || !sheetName) return null;
    return buildImportPlan(target, parsed.workbook, sheetName, snapshot, {
      updateMode,
      attendanceMonthKey: attendanceMonth,
      sheetOverrides,
      autoCreateMissingDrivers,
      allowMultiplePerPlate,
    });
  }, [parsed, mode, sheetName, target, snapshot, updateMode, attendanceMonth, sheetOverrides, autoCreateMissingDrivers, allowMultiplePerPlate]);

  const workbookPlan = useMemo(() => {
    if (!parsed || mode !== 'auto') return null;
    return buildWorkbookSyncPlan(parsed.workbook, sheetTargets, snapshot, {
      updateMode,
      attendanceMonthKey: attendanceMonth,
      sheetOverrides,
      autoCreateMissingDrivers,
      allowMultiplePerPlate,
    });
  }, [parsed, mode, sheetTargets, snapshot, updateMode, attendanceMonth, sheetOverrides, autoCreateMissingDrivers, allowMultiplePerPlate]);

  const updateOverride = (name: string, patch: Partial<SheetColumnOverride>) => {
    setSheetOverrides((prev) => ({
      ...prev,
      [name]: {
        ...prev[name],
        ...patch,
      },
    }));
  };

  const activePlan = mode === 'auto' ? workbookPlan : singlePlan;

  const hasAttendanceInActive = useMemo(() => {
    if (mode === 'single') return target === 'attendance';
    return Object.values(sheetTargets).includes('attendance');
  }, [mode, target, sheetTargets]);

  const detectedSingleTarget = useMemo(() => {
    if (!parsed || mode !== 'single' || !sheetName) return null;
    return detectSheetTarget(parsed.workbook, sheetName);
  }, [parsed, mode, sheetName]);

  const singleSectionMismatch =
    mode === 'single' &&
    detectedSingleTarget !== null &&
    detectedSingleTarget !== 'ignore' &&
    detectedSingleTarget !== target
      ? detectedSingleTarget
      : null;

  const filteredRows: ImportPreviewRow[] = useMemo(() => {
    if (!activePlan) return [];
    if (previewFilter === 'changes') {
      const changes = activePlan.rows.filter(
        (r) => r.action === 'new' || r.action === 'update' || r.action === 'remove'
      );
      return changes.length > 0 ? changes : activePlan.rows;
    }
    return activePlan.rows.filter((r) => r.action === previewFilter);
  }, [activePlan, previewFilter]);

  const totalActionable = activePlan
    ? activePlan.counts.newCount + activePlan.counts.updateCount + activePlan.counts.removeCount
    : 0;

  const handleConfirm = async () => {
    if (!activePlan || totalActionable === 0) {
      showToast(
        t('Everything in this file is already up to date.', 'جميع البيانات في هذا الملف محدّثة بالفعل.'),
        'info'
      );
      return;
    }
    setBusy(true);
    try {
      const sectionLabel =
        mode === 'auto'
          ? isAr
            ? 'مزامنة ملف الإكسل'
            : 'Excel sync'
          : isAr
            ? targetMeta.labelAr
            : targetMeta.labelEn;
      const rmPartEn =
        activePlan.counts.removeCount > 0 ? `, ${activePlan.counts.removeCount} removed` : '';
      const rmPartAr =
        activePlan.counts.removeCount > 0 ? `، ${activePlan.counts.removeCount} محذوف` : '';
      const summary = isAr
        ? `${sectionLabel}: ${activePlan.counts.newCount} جديد، ${activePlan.counts.updateCount} محدث${rmPartAr}`
        : `${sectionLabel}: ${activePlan.counts.newCount} added, ${activePlan.counts.updateCount} updated${rmPartEn}`;
      await applyBulkImport(activePlan.nextData, summary, activePlan.removedIds);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && setOpen(false)}
      title={t('Smart File Import (Excel, Word & PDF)', 'استيراد ذكي للملفات (إكسل، وورد، PDF)')}
      subtitle={t(
        'Upload Excel (.xlsx/.xls/.csv), Word (.docx), or PDF files to extract data, match existing records, and insert updates automatically.',
        'ارفع ملفات إكسل أو CSV أو وورد (.docx) أو PDF لاستخراج البيانات ومطابقة السجلات وإدخال التحديثات تلقائياً.'
      )}
      maxWidth="3xl"
    >
      <div className="space-y-4">
        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('auto')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'auto' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              {t('All Matching Sheets (Auto)', 'جميع الأوراق المطابقة (تلقائي)')}
            </button>
            <button
              type="button"
              onClick={() => setMode('single')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t('Single Section', 'قسم واحد')}
            </button>
          </div>

          {updateMode === 'replace-exact' ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-rose-700 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" />
              {t('Extra rows not in file will be removed', 'سيتم حذف الصفوف الزائدة غير الموجودة بالملف')}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
              <ShieldCheck className="w-3.5 h-3.5" />
              {t('Existing data is never deleted', 'لا يتم حذف أي بيانات حالية')}
            </span>
          )}
        </div>

        {/* Options Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {mode === 'single' && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Target Section', 'القسم المستهدف')}</span>
              <select
                value={target}
                onChange={(e) => {
                  const next = e.target.value as ExcelImportTarget;
                  setTarget(next);
                  if (parsed) setSheetName(findBestSheetForTarget(parsed.workbook, next));
                }}
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
              >
                {TARGET_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {isAr ? opt.labelAr : opt.labelEn}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className={`block ${mode === 'auto' && !hasAttendanceInActive ? 'sm:col-span-2' : ''}`}>
            <span className="text-xs font-medium text-slate-700">{t('When a record already exists', 'عند وجود السجل مسبقاً')}</span>
            <select
              value={updateMode}
              onChange={(e) => setUpdateMode(e.target.value as ImportUpdateMode)}
              className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
            >
              <option value="update-and-fill">
                {t(
                  'Add new + update changed & fill missing fields (Recommended)',
                  'إضافة الجديد + تحديث التغييرات وإكمال الحقول الناقصة (موصى به)'
                )}
              </option>
              <option value="replace-exact">
                {t(
                  'Match file exactly (Add new + update + remove extra rows not in file)',
                  'مطابقة الملف تماماً (إضافة + تحديث + حذف الصفوف الزائدة)'
                )}
              </option>
              <option value="fill-missing">
                {t(
                  'Add new + fill missing/blank fields only',
                  'إضافة الجديد + إكمال الحقول الفارغة فقط'
                )}
              </option>
              <option value="new-only">
                {t('Add new rows only (keep existing unchanged)', 'إضافة السجلات الجديدة فقط دون تعديل الحالي')}
              </option>
            </select>
          </label>

          {mode === 'single' && parsed && parsed.sheetNames.length > 1 && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Excel Sheet / Tab', 'ورقة العمل')}</span>
              <select
                value={sheetName}
                onChange={(e) => setSheetName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
              >
                {parsed.sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {hasAttendanceInActive && (
            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Attendance Month', 'شهر الحضور')}</span>
              <input
                type="month"
                value={attendanceMonth}
                onChange={(e) => setAttendanceMonth(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
              />
            </label>
          )}
        </div>

        {/* Full-data capture toggles */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoCreateMissingDrivers}
              onChange={(e) => setAutoCreateMissingDrivers(e.target.checked)}
              className="rounded border-slate-300 text-slate-900"
            />
            <span>
              {t(
                'Auto-add missing drivers from Trips & Penalties',
                'إضافة السائقين المفقودين تلقائياً من الرحلات والمخالفات'
              )}
            </span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={allowMultiplePerPlate}
              onChange={(e) => setAllowMultiplePerPlate(e.target.checked)}
              className="rounded border-slate-300 text-slate-900"
            />
            <span>
              {t(
                'Keep multiple car rows per plate when dates or routes differ',
                'الاحتفاظ بجميع حركات السيارة لنفس اللوحة عند اختلاف التاريخ أو المسار'
              )}
            </span>
          </label>
        </div>

        {/* Expected columns hint in single mode */}
        {mode === 'single' && (
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            {isAr ? targetMeta.hintAr : targetMeta.hintEn}
          </div>
        )}

        {/* Mismatch warning in single mode */}
        {singleSectionMismatch && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                {t(
                  `This sheet looks like "${TARGET_MAP.get(singleSectionMismatch)?.labelEn ?? singleSectionMismatch}", not "${targetMeta.labelEn}".`,
                  `هذه الورقة تبدو أنها "${TARGET_MAP.get(singleSectionMismatch)?.labelAr ?? singleSectionMismatch}" وليست "${targetMeta.labelAr}".`
                )}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTarget(singleSectionMismatch)}
              className="px-2.5 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer"
            >
              {t(
                `Switch to ${TARGET_MAP.get(singleSectionMismatch)?.labelEn ?? singleSectionMismatch}`,
                `تحويل إلى ${TARGET_MAP.get(singleSectionMismatch)?.labelAr ?? singleSectionMismatch}`
              )}
            </button>
          </div>
        )}

        {/* Dropzone / File Picker */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileRef.current?.click()}
          className="border-2 border-dashed border-slate-300 hover:border-[#A17A28] hover:bg-amber-50/40 rounded-xl p-5 text-center cursor-pointer transition-colors"
        >
          <input
            ref={fileRef}
            type="file"
            accept={IMPORT_ACCEPT}
            className="hidden"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {readingFile ? (
            <Loader2 className="w-7 h-7 text-[#A17A28] animate-spin mx-auto" />
          ) : (
            <FileSpreadsheet className="w-8 h-8 text-[#A17A28] mx-auto" />
          )}
          <div className="text-xs font-semibold text-slate-900 mt-2">
            {fileName
              ? fileName
              : t(
                  'Click to choose or drag Excel, CSV, Word (.docx), or PDF here',
                  'اضغط لاختيار ملف إكسل أو CSV أو وورد (.docx) أو PDF أو اسحبه إلى هنا'
                )}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {t(
              'Extracts tables and text offline, reads Arabic & English headers, and keeps existing data safe.',
              'يستخرج الجداول والنصوص بدون إنترنت، ويدعم العربية والإنجليزية، ويحافظ على البيانات الحالية.'
            )}
          </div>
        </div>

        {/* Auto-detected Sheet Mapping */}
        {mode === 'auto' && workbookPlan && (
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-700 border-b border-slate-200">
              {t(
                `Detected Sheets (${workbookPlan.sheets.length})`,
                `الأوراق المكتشفة (${workbookPlan.sheets.length})`
              )}
            </div>
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {workbookPlan.sheets.map((s) => {
                const ov = sheetOverrides[s.sheetName];
                const needsMapping =
                  s.target !== 'ignore' &&
                  (s.counts.skipCount > 0 || Boolean(ov?.headerRow || ov?.plateColumn || ov?.nameColumn));
                const usesPlate =
                  s.target === 'customer-cars' ||
                  s.target === 'car-penalties' ||
                  s.target === 'fleet-issues' ||
                  s.target === 'drivers';
                const usesName =
                  s.target === 'drivers' ||
                  s.target === 'employees' ||
                  s.target === 'trips' ||
                  s.target === 'driver-penalties';
                return (
                  <div key={s.sheetName} className="px-3 py-2 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-medium text-slate-900 truncate max-w-[180px]" title={s.sheetName}>
                        {s.sheetName}
                      </div>
                      <select
                        value={sheetTargets[s.sheetName] ?? 'ignore'}
                        onChange={(e) =>
                          setSheetTargets((prev) => ({
                            ...prev,
                            [s.sheetName]: e.target.value as ExcelImportTarget | 'ignore',
                          }))
                        }
                        className="px-2 py-1 text-[11px] bg-white border border-slate-200 rounded-md"
                      >
                        <option value="ignore">{t('Ignore this sheet', 'تجاهل هذه الورقة')}</option>
                        {TARGET_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {isAr ? opt.labelAr : opt.labelEn}
                          </option>
                        ))}
                      </select>
                      {s.target !== 'ignore' ? (
                        <div className="flex items-center gap-1.5 text-[11px] font-mono">
                          <span className="text-emerald-700">+{s.counts.newCount}</span>
                          <span className="text-amber-700">~{s.counts.updateCount}</span>
                          {s.counts.removeCount > 0 && (
                            <span className="text-rose-700 font-semibold">-{s.counts.removeCount}</span>
                          )}
                          <span className="text-slate-400">={s.counts.unchangedCount}</span>
                          {s.counts.skipCount > 0 && <span className="text-rose-600">!{s.counts.skipCount}</span>}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">{t('Ignored', 'متجاهلة')}</span>
                      )}
                    </div>

                    {needsMapping && (
                      <div className="bg-amber-50/70 border border-amber-200 rounded-md p-2 space-y-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1 text-slate-700">
                            <span>{t('Header row:', 'صف العناوين:')}</span>
                            <select
                              value={ov?.headerRow ?? ''}
                              onChange={(e) =>
                                updateOverride(s.sheetName, {
                                  headerRow: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className="px-1.5 py-0.5 bg-white border border-amber-300 rounded text-[11px]"
                            >
                              <option value="">
                                {t(`Auto (Row ${s.headerRowNum})`, `تلقائي (صف ${s.headerRowNum})`)}
                              </option>
                              {Array.from({ length: Math.min(35, Math.max(s.maxHeaderScan, s.headerRowNum)) }, (_, i) => i + 1).map((rn) => (
                                <option key={rn} value={rn}>
                                  {t(`Row ${rn}`, `صف ${rn}`)}
                                </option>
                              ))}
                            </select>
                          </label>

                          {usesPlate && s.headers.length > 0 && (
                            <label className="inline-flex items-center gap-1 text-slate-700">
                              <span>{t('Plate column:', 'عمود اللوحة:')}</span>
                              <select
                                value={ov?.plateColumn ?? ''}
                                onChange={(e) =>
                                  updateOverride(s.sheetName, { plateColumn: e.target.value || undefined })
                                }
                                className="px-1.5 py-0.5 bg-white border border-amber-300 rounded text-[11px] max-w-[160px]"
                              >
                                <option value="">{t('Auto-detect', 'كشف تلقائي')}</option>
                                {s.headers.map((h) => (
                                  <option key={h} value={h}>
                                    {h}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}

                          {usesName && s.headers.length > 0 && (
                            <label className="inline-flex items-center gap-1 text-slate-700">
                              <span>{t('Name column:', 'عمود الاسم:')}</span>
                              <select
                                value={ov?.nameColumn ?? ''}
                                onChange={(e) =>
                                  updateOverride(s.sheetName, { nameColumn: e.target.value || undefined })
                                }
                                className="px-1.5 py-0.5 bg-white border border-amber-300 rounded text-[11px] max-w-[160px]"
                              >
                                <option value="">{t('Auto-detect', 'كشف تلقائي')}</option>
                                {s.headers.map((h) => (
                                  <option key={h} value={h}>
                                    {h}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                        {s.headers.length > 0 && (
                          <div className="text-[10px] text-amber-900/80 truncate" title={s.headers.join(' | ')}>
                            {t('Detected columns:', 'الأعمدة المكتشفة:')} {s.headers.slice(0, 12).join(' · ')}
                            {s.headers.length > 12 ? ` (+${s.headers.length - 12})` : ''}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Single-section Header Row & Column Mapping helper when rows are skipped */}
        {mode === 'single' &&
          singlePlan &&
          (singlePlan.counts.skipCount > 0 ||
            Boolean(
              sheetOverrides[sheetName]?.headerRow ||
                sheetOverrides[sheetName]?.plateColumn ||
                sheetOverrides[sheetName]?.nameColumn
            )) && (
          <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2.5 space-y-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1 text-slate-700">
                <span>{t('Header row:', 'صف العناوين:')}</span>
                <select
                  value={sheetOverrides[sheetName]?.headerRow ?? ''}
                  onChange={(e) =>
                    updateOverride(sheetName, {
                      headerRow: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="px-1.5 py-0.5 bg-white border border-amber-300 rounded text-[11px]"
                >
                  <option value="">
                    {t(`Auto (Row ${singlePlan.headerRowNum})`, `تلقائي (صف ${singlePlan.headerRowNum})`)}
                  </option>
                  {Array.from(
                    { length: Math.min(35, Math.max(singlePlan.maxHeaderScan, singlePlan.headerRowNum)) },
                    (_, i) => i + 1
                  ).map((rn) => (
                    <option key={rn} value={rn}>
                      {t(`Row ${rn}`, `صف ${rn}`)}
                    </option>
                  ))}
                </select>
              </label>

              {(target === 'customer-cars' ||
                target === 'car-penalties' ||
                target === 'fleet-issues' ||
                target === 'drivers') &&
                singlePlan.headers.length > 0 && (
                  <label className="inline-flex items-center gap-1 text-slate-700">
                    <span>{t('Plate column:', 'عمود اللوحة:')}</span>
                    <select
                      value={sheetOverrides[sheetName]?.plateColumn ?? ''}
                      onChange={(e) => updateOverride(sheetName, { plateColumn: e.target.value || undefined })}
                      className="px-1.5 py-0.5 bg-white border border-amber-300 rounded text-[11px] max-w-[160px]"
                    >
                      <option value="">{t('Auto-detect', 'كشف تلقائي')}</option>
                      {singlePlan.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

              {(target === 'drivers' ||
                target === 'employees' ||
                target === 'trips' ||
                target === 'driver-penalties') &&
                singlePlan.headers.length > 0 && (
                  <label className="inline-flex items-center gap-1 text-slate-700">
                    <span>{t('Name column:', 'عمود الاسم:')}</span>
                    <select
                      value={sheetOverrides[sheetName]?.nameColumn ?? ''}
                      onChange={(e) => updateOverride(sheetName, { nameColumn: e.target.value || undefined })}
                      className="px-1.5 py-0.5 bg-white border border-amber-300 rounded text-[11px] max-w-[160px]"
                    >
                      <option value="">{t('Auto-detect', 'كشف تلقائي')}</option>
                      {singlePlan.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
            </div>
            {singlePlan.headers.length > 0 && (
              <div className="text-[10px] text-amber-900/80 truncate" title={singlePlan.headers.join(' | ')}>
                {t('Detected columns:', 'الأعمدة المكتشفة:')} {singlePlan.headers.slice(0, 12).join(' · ')}
                {singlePlan.headers.length > 12 ? ` (+${singlePlan.headers.length - 12})` : ''}
              </div>
            )}
          </div>
        )}

        {/* Footer stop notice */}
        {mode === 'single' && singlePlan?.footerStoppedAtRow && (
          <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
            {t(
              `Stopped at row ${singlePlan.footerStoppedAtRow} (TOTAL / notes footer) — summary and notes rows below it were excluded.`,
              `تم التوقف عند الصف ${singlePlan.footerStoppedAtRow} (صف الإجمالي / الملاحظات) — تم استبعاد الإجمالي والملاحظات تلقائياً.`
            )}
          </div>
        )}

        {/* Diff Summary & Preview */}
        {activePlan && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                {t(`New: ${activePlan.counts.newCount}`, `جديد: ${activePlan.counts.newCount}`)}
              </span>
              <span className="px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800">
                {t(`Updated: ${activePlan.counts.updateCount}`, `محدث: ${activePlan.counts.updateCount}`)}
              </span>
              {activePlan.counts.removeCount > 0 && (
                <span className="px-2.5 py-1 rounded bg-rose-50 border border-rose-300 text-rose-800 font-semibold">
                  {t(`Remove: ${activePlan.counts.removeCount}`, `حذف: ${activePlan.counts.removeCount}`)}
                </span>
              )}
              <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200 text-slate-600">
                {t(`Up to date: ${activePlan.counts.unchangedCount}`, `محدّث مسبقاً: ${activePlan.counts.unchangedCount}`)}
              </span>
              {activePlan.counts.skipCount > 0 && (
                <span className="px-2.5 py-1 rounded bg-rose-50 border border-rose-200 text-rose-700">
                  {t(`Skipped: ${activePlan.counts.skipCount}`, `تم التخطي: ${activePlan.counts.skipCount}`)}
                </span>
              )}
              {activePlan.autoCreatedDriversCount > 0 && (
                <span className="px-2.5 py-1 rounded bg-blue-50 border border-blue-200 text-blue-800">
                  {t(
                    `+${activePlan.autoCreatedDriversCount} driver(s) auto-added`,
                    `+${activePlan.autoCreatedDriversCount} سائق مضاف تلقائياً`
                  )}
                </span>
              )}
              <span className="text-[11px] text-slate-500 ms-auto font-mono">
                {t(
                  `File rows: ${activePlan.dataRowsInFile} (accounted: ${activePlan.rows.length})`,
                  `صفوف الملف: ${activePlan.dataRowsInFile} (المفحوص: ${activePlan.rows.length})`
                )}
              </span>
            </div>

            {/* Filter tabs */}
            <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 pb-2">
              {(
                [
                  { id: 'changes', labelEn: `Changes (${totalActionable})`, labelAr: `التغييرات (${totalActionable})` },
                  { id: 'new', labelEn: `New (${activePlan.counts.newCount})`, labelAr: `جديد (${activePlan.counts.newCount})` },
                  { id: 'update', labelEn: `Updated (${activePlan.counts.updateCount})`, labelAr: `محدث (${activePlan.counts.updateCount})` },
                  ...(activePlan.counts.removeCount > 0
                    ? [
                        {
                          id: 'remove' as const,
                          labelEn: `Removed (${activePlan.counts.removeCount})`,
                          labelAr: `محذوف (${activePlan.counts.removeCount})`,
                        },
                      ]
                    : []),
                  {
                    id: 'unchanged',
                    labelEn: `Up to date (${activePlan.counts.unchangedCount})`,
                    labelAr: `مطابق (${activePlan.counts.unchangedCount})`,
                  },
                  { id: 'skip', labelEn: `Skipped (${activePlan.counts.skipCount})`, labelAr: `متخطى (${activePlan.counts.skipCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPreviewFilter(tab.id)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer transition-colors ${
                    previewFilter === tab.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {isAr ? tab.labelAr : tab.labelEn}
                </button>
              ))}
            </div>

            <div className="max-h-60 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-medium">#</th>
                    {mode === 'auto' && <th className="py-2 px-3 font-medium">{t('Section', 'القسم')}</th>}
                    <th className="py-2 px-3 font-medium">{t('Action', 'الحالة')}</th>
                    <th className="py-2 px-3 font-medium">{t('Record', 'السجل')}</th>
                    <th className="py-2 px-3 font-medium">{t('Changes / Details', 'التغييرات / التفاصيل')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(showAllRows ? filteredRows : filteredRows.slice(0, 120)).map((row, idx) => {
                    const secMeta = TARGET_MAP.get(row.target);
                    return (
                      <tr key={`${row.sheetName ?? ''}-${row.rowNum}-${idx}`}>
                        <td className="py-1.5 px-3 font-mono text-slate-400">
                          {row.rowNum > 0 ? row.rowNum : '—'}
                        </td>
                        {mode === 'auto' && (
                          <td className="py-1.5 px-3 text-slate-600 whitespace-nowrap">
                            {secMeta ? (isAr ? secMeta.labelAr : secMeta.labelEn) : row.target}
                          </td>
                        )}
                        <td className="py-1.5 px-3 font-medium whitespace-nowrap">
                          {row.action === 'new' && (
                            <span className="text-emerald-700">{t('New', 'جديد')}</span>
                          )}
                          {row.action === 'update' && (
                            <span className="text-amber-700">{t('Update', 'تحديث')}</span>
                          )}
                          {row.action === 'remove' && (
                            <span className="text-rose-700 font-semibold">{t('Remove', 'حذف')}</span>
                          )}
                          {row.action === 'unchanged' && (
                            <span className="text-slate-400">{t('Same', 'مطابق')}</span>
                          )}
                          {row.action === 'skip' && (
                            <span className="text-rose-600">{t('Skip', 'تخطي')}</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 font-medium text-slate-900">{row.label}</td>
                        <td className="py-1.5 px-3 text-slate-600">
                          {row.action === 'skip' && row.reason ? (
                            <span className="text-rose-600">{row.reason}</span>
                          ) : row.action === 'remove' && row.reason ? (
                            <span className="text-rose-700">
                              {row.summary ? `${row.summary} — ` : ''}
                              {t('Not in file (will be removed)', 'غير موجود بالملف (سيُحذف)')}
                            </span>
                          ) : (
                            row.summary
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRows.length === 0 && (
                    <tr>
                      <td colSpan={mode === 'auto' ? 5 : 4} className="py-6 text-center text-slate-500">
                        {t('No matching rows in this filter.', 'لا توجد صفوف في هذا التصنيف.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {filteredRows.length > 120 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>
                  {showAllRows
                    ? t(
                        `Showing all ${filteredRows.length} rows.`,
                        `يتم عرض جميع الصفوف (${filteredRows.length}).`
                      )
                    : t(
                        `Showing first 120 of ${filteredRows.length} rows. All new and updated rows will be saved.`,
                        `يتم عرض أول 120 من أصل ${filteredRows.length} صف. سيتم حفظ جميع السجلات الجديدة والمحدّثة.`
                      )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllRows((prev) => !prev)}
                  className="text-xs font-medium text-slate-800 underline hover:text-slate-950 cursor-pointer"
                >
                  {showAllRows
                    ? t('Show first 120', 'عرض أول 120 فقط')
                    : t(`Show all ${filteredRows.length} rows`, `عرض الكل (${filteredRows.length})`)}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Footer actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpen(false)}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            {t('Cancel', 'إلغاء')}
          </button>
          <button
            type="button"
            disabled={!activePlan || busy || totalActionable === 0}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : activePlan ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <Upload className="w-3.5 h-3.5" />
            )}
            {activePlan && totalActionable > 0
              ? activePlan.counts.removeCount > 0
                ? t(
                    `Sync & Replace (${activePlan.counts.newCount} new, ${activePlan.counts.updateCount} updated, ${activePlan.counts.removeCount} removed)`,
                    `مزامنة واستبدال (${activePlan.counts.newCount} جديد، ${activePlan.counts.updateCount} محدث، ${activePlan.counts.removeCount} محذوف)`
                  )
                : t(
                    `Sync & Save (${activePlan.counts.newCount} new, ${activePlan.counts.updateCount} updated)`,
                    `مزامنة وحفظ (${activePlan.counts.newCount} جديد، ${activePlan.counts.updateCount} محدث)`
                  )
              : t('Sync & Save', 'مزامنة وحفظ')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
