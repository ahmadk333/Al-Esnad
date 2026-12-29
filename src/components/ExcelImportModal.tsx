import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { buildImportPlan, readExcelFile, type ParsedWorkbook } from '../utils/excelImport';
import { EXCEL_IMPORT_EVENT, type ExcelImportTarget } from '../utils/excelImportEvent';
import { Modal } from './Modal';

const TARGET_OPTIONS: Array<{ id: ExcelImportTarget; labelEn: string; labelAr: string; hintEn: string; hintAr: string }> = [
  {
    id: 'drivers',
    labelEn: 'Drivers & Fleet',
    labelAr: 'السائقون والأسطول',
    hintEn: 'Columns: Driver Name, Arabic Name, Iqama No, Mobile, Car Type, Plate No, Branch, Joining Date, Left Date, Status (Current / Left / Fired)',
    hintAr: 'الأعمدة: اسم السائق، الاسم بالعربية، رقم الإقامة، الجوال، نوع المركبة، رقم اللوحة، الفرع، الحالة (Current / Left / Fired)',
  },
  {
    id: 'trips',
    labelEn: 'Trips Log',
    labelAr: 'سجل الرحلات',
    hintEn: 'Columns: Trip No, Driver, Departure Date, Delivery Date, Origin, Destination, Cargo, Status',
    hintAr: 'الأعمدة: رقم الرحلة، السائق، تاريخ المغادرة، تاريخ التسليم، من، إلى، الحمولة، الحالة',
  },
  {
    id: 'employees',
    labelEn: 'Employees & Payroll',
    labelAr: 'الموظفون والرواتب',
    hintEn: 'Columns: Employee Name, Arabic Name, Designation, Iqama No, Mobile, Branch, Basic Salary, Allowances, Deductions',
    hintAr: 'الأعمدة: اسم الموظف، المسمى الوظيفي، الإقامة، الجوال، الفرع، الراتب الأساسي، البدلات، الخصومات',
  },
  {
    id: 'attendance',
    labelEn: 'Office Attendance',
    labelAr: 'حضور الموظفين',
    hintEn: 'Columns: Employee Name (or Iqama) plus day columns 1, 2, 3 ... 31 with codes P / A / L / S / H / W',
    hintAr: 'الأعمدة: اسم الموظف (أو الإقامة) وأعمدة الأيام 1 إلى 31 بالرموز P / A / L / S / H / W',
  },
  {
    id: 'vouchers',
    labelEn: 'Cash & Vouchers',
    labelAr: 'النقد وأوامر الصرف',
    hintEn: 'Columns: Voucher No, Date, Paid To, Description, Invoice No, Payment Method, Amount, Source',
    hintAr: 'الأعمدة: رقم السند، التاريخ، المستفيد، البيان، رقم الفاتورة، طريقة الدفع، المبلغ، المصدر',
  },
  {
    id: 'driver-penalties',
    labelEn: 'Driver Penalties',
    labelAr: 'مخالفات السائقين',
    hintEn: 'Columns: Driver, Date, Penalty Type, Amount, Status, Remarks',
    hintAr: 'الأعمدة: السائق، التاريخ، نوع المخالفة، المبلغ، الحالة، ملاحظات',
  },
  {
    id: 'car-penalties',
    labelEn: 'Traffic Violations',
    labelAr: 'المخالفات المرورية',
    hintEn: 'Columns: Plate No, Amount, Date, Violation No, City, Mark, Status, Remarks',
    hintAr: 'الأعمدة: رقم اللوحة، المبلغ، التاريخ، رقم المخالفة، المدينة، النوع، الحالة',
  },
  {
    id: 'fleet-issues',
    labelEn: 'Fleet Issues',
    labelAr: 'أعطال الأسطول',
    hintEn: 'Columns: Date, Company, Car Type, Plate No, Issue, Penalty Amount, Status',
    hintAr: 'الأعمدة: التاريخ، الشركة، نوع المركبة، رقم اللوحة، العطل، الغرامة، الحالة',
  },
  {
    id: 'customer-cars',
    labelEn: 'Customer Cars',
    labelAr: 'سيارات العملاء',
    hintEn: 'Columns: Plate No, Make, Vehicle Type, Origin, Destination, List Date, Date Received, Date Delivered, Status',
    hintAr: 'الأعمدة: رقم اللوحة، الماركة، نوع المركبة، من، إلى، تاريخ الاستلام، تاريخ التسليم، الحالة',
  },
];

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
  const [target, setTarget] = useState<ExcelImportTarget>('drivers');
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null);
  const [fileName, setFileName] = useState('');
  const [sheetName, setSheetName] = useState('');
  const [updateExisting, setUpdateExisting] = useState(true);
  const [attendanceMonth, setAttendanceMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<ExcelImportTarget | undefined>;
      if (custom.detail) setTarget(custom.detail);
      setParsed(null);
      setFileName('');
      setSheetName('');
      setOpen(true);
    };
    window.addEventListener(EXCEL_IMPORT_EVENT, handler);
    return () => window.removeEventListener(EXCEL_IMPORT_EVENT, handler);
  }, []);

  const targetMeta = TARGET_OPTIONS.find((opt) => opt.id === target) ?? TARGET_OPTIONS[0];

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReadingFile(true);
    try {
      const wb = await readExcelFile(file);
      if (!wb.sheetNames.length) {
        showToast(t('This Excel file has no sheets.', 'ملف الإكسل لا يحتوي على أي أوراق عمل.'), 'error');
        return;
      }
      setParsed(wb);
      setFileName(file.name);
      setSheetName(wb.sheetNames[0]);
    } catch {
      showToast(t('Could not read Excel/CSV file.', 'تعذر قراءة ملف الإكسل أو CSV.'), 'error');
    } finally {
      setReadingFile(false);
    }
  };

  const plan = useMemo(() => {
    if (!parsed || !sheetName) return null;
    return buildImportPlan(
      target,
      parsed.workbook,
      sheetName,
      {
        drivers,
        trips,
        employees,
        attendance,
        vouchers,
        driverPenalties,
        carPenalties,
        fleetIssues,
        customerCars,
      },
      { updateExisting, attendanceMonthKey: attendanceMonth }
    );
  }, [
    parsed,
    sheetName,
    target,
    updateExisting,
    attendanceMonth,
    drivers,
    trips,
    employees,
    attendance,
    vouchers,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
  ]);

  const handleConfirm = async () => {
    if (!plan) return;
    const totalChanges = plan.counts.newCount + plan.counts.updateCount;
    if (totalChanges === 0) {
      showToast(t('No new or updated rows to import.', 'لا توجد صفوف جديدة أو محدثة للاستيراد.'), 'info');
      return;
    }
    setBusy(true);
    try {
      const sectionLabel = isAr ? targetMeta.labelAr : targetMeta.labelEn;
      const summary = isAr
        ? `تم استيراد ${sectionLabel}: ${plan.counts.newCount} جديد، ${plan.counts.updateCount} محدث`
        : `${sectionLabel} imported: ${plan.counts.newCount} added, ${plan.counts.updateCount} updated`;
      await applyBulkImport(plan.nextData, summary);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => !busy && setOpen(false)}
      title={t('Import Daily Updates from Excel / CSV', 'استيراد التحديثات اليومية من إكسل / CSV')}
      subtitle={t(
        'Upload .xlsx, .xls, or .csv files, preview every row, then save offline & online in one click.',
        'ارفع ملف .xlsx أو .xls أو .csv، راجع الصفوف قبل الحفظ، ثم احفظها محلياً وسحابياً بضغطة واحدة.'
      )}
      maxWidth="3xl"
    >
      <div className="space-y-4">
        {/* Section & options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Target Section', 'القسم المستهدف')}</span>
            <select
              value={target}
              onChange={(e) => setTarget(e.target.value as ExcelImportTarget)}
              className="mt-1 w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
            >
              {TARGET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {isAr ? opt.labelAr : opt.labelEn}
                </option>
              ))}
            </select>
          </label>

          {target === 'attendance' ? (
            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Attendance Month', 'شهر الحضور')}</span>
              <input
                type="month"
                value={attendanceMonth}
                onChange={(e) => setAttendanceMonth(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
              />
            </label>
          ) : parsed && parsed.sheetNames.length > 1 ? (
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
          ) : (
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={updateExisting}
                  onChange={(e) => setUpdateExisting(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>{t('Update existing matching rows (no duplicates)', 'تحديث السجلات المطابقة بدلاً من التكرار')}</span>
              </label>
            </div>
          )}
        </div>

        {/* If multiple sheets shown on non-attendance, also show update toggle below */}
        {target !== 'attendance' && parsed && parsed.sheetNames.length > 1 && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={updateExisting}
              onChange={(e) => setUpdateExisting(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>{t('Update existing matching rows (no duplicates)', 'تحديث السجلات المطابقة بدلاً من التكرار')}</span>
          </label>
        )}

        {/* Hint */}
        <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
          {isAr ? targetMeta.hintAr : targetMeta.hintEn}
        </div>

        {/* Dropzone / File Picker */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileRef.current?.click()}
          className="border-2 border-dashed border-slate-300 hover:border-[#A17A28] hover:bg-amber-50/40 rounded-xl p-6 text-center cursor-pointer transition-colors"
        >
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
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
              : t('Click to choose or drag an Excel / CSV file here', 'اضغط لاختيار ملف إكسل / CSV أو اسحبه إلى هنا')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {t('Supports .xlsx, .xls, and UTF-8 .csv (English & Arabic)', 'يدعم .xlsx و .xls و .csv بالعربية والإنجليزية')}
          </div>
        </div>

        {/* Preview */}
        {plan && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-800">
                {t(`New: ${plan.counts.newCount}`, `جديد: ${plan.counts.newCount}`)}
              </span>
              <span className="px-2.5 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800">
                {t(`Update: ${plan.counts.updateCount}`, `تحديث: ${plan.counts.updateCount}`)}
              </span>
              <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200 text-slate-600">
                {t(`Skip: ${plan.counts.skipCount}`, `تخطي: ${plan.counts.skipCount}`)}
              </span>
              <span className="text-[11px] text-slate-400 ms-auto">
                {t(`Total rows: ${plan.rows.length}`, `إجمالي الصفوف: ${plan.rows.length}`)}
              </span>
            </div>

            <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-medium">#</th>
                    <th className="py-2 px-3 font-medium">{t('Action', 'الإجراء')}</th>
                    <th className="py-2 px-3 font-medium">{t('Record', 'السجل')}</th>
                    <th className="py-2 px-3 font-medium">{t('Details', 'التفاصيل')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {plan.rows.slice(0, 100).map((row, idx) => (
                    <tr key={`${row.rowNum}-${idx}`}>
                      <td className="py-1.5 px-3 font-mono text-slate-400">{row.rowNum}</td>
                      <td className="py-1.5 px-3 font-medium">
                        {row.action === 'new' && (
                          <span className="text-emerald-700">{t('New', 'جديد')}</span>
                        )}
                        {row.action === 'update' && (
                          <span className="text-amber-700">{t('Update', 'تحديث')}</span>
                        )}
                        {row.action === 'skip' && (
                          <span className="text-slate-400">{t('Skip', 'تخطي')}</span>
                        )}
                      </td>
                      <td className="py-1.5 px-3 font-medium text-slate-900">{row.label}</td>
                      <td className="py-1.5 px-3 text-slate-600">
                        {row.action === 'skip' && row.reason ? (
                          <span className="text-rose-600">{row.reason}</span>
                        ) : (
                          row.summary
                        )}
                      </td>
                    </tr>
                  ))}
                  {plan.rows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-500">
                        {t('No data rows found in this sheet.', 'لا توجد صفوف بيانات في هذه الورقة.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {plan.rows.length > 100 && (
              <div className="text-[11px] text-slate-500">
                {t(
                  `Showing first 100 of ${plan.rows.length} rows. All valid rows will be imported.`,
                  `يتم عرض أول 100 من أصل ${plan.rows.length} صف. سيتم استيراد جميع الصفوف الصالحة.`
                )}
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
            disabled={!plan || busy || plan.counts.newCount + plan.counts.updateCount === 0}
            onClick={() => void handleConfirm()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : plan ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
            {t('Import & Save', 'استيراد وحفظ')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
