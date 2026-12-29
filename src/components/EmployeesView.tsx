import React, { useEffect, useMemo, useState } from 'react';
import { Download, Edit2, Plus, Printer, Receipt, Trash2, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { openExcelImport } from '../utils/excelImportEvent';
import { openPrintPreview } from '../utils/printPreview';
import type { Employee } from '../types/domain';
import {
  amountToArabicWords,
  amountToEnglishWords,
  exportToCsv,
  formatDateDisplay,
  formatSAR,
  makeSafeId,
} from '../utils/formatters';
import { trBranch, trCurrency } from '../utils/i18n';
import { BrandLogo } from './BrandLogo';
import { Modal } from './Modal';

export function EmployeesView() {
  const { employees, settings, vouchers, saveEmployee, deleteEmployee, saveVoucher } = useWorkspace();
  const { isAr, t } = useLanguage();
  const sar = trCurrency(isAr);
  const [branchFilter, setBranchFilter] = useState<'All' | 'Jeddah' | 'Riyadh' | 'Dammam'>('All');
  const [editing, setEditing] = useState<Employee | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [payslipEmp, setPayslipEmp] = useState<Employee | null>(null);
  const [salaryMonth, setSalaryMonth] = useState('2026-12');

  useEffect(() => {
    if (!payslipEmp) return;
    document.body.classList.add('printing-modal');
    return () => {
      document.body.classList.remove('printing-modal');
    };
  }, [payslipEmp]);

  const filtered = useMemo(
    () => (branchFilter === 'All' ? employees : employees.filter((e) => e.branch === branchFilter)),
    [employees, branchFilter]
  );

  const totals = useMemo(() => {
    let basic = 0;
    let allowances = 0;
    let deductions = 0;
    for (const e of filtered) {
      basic += e.basicSalary;
      allowances += e.allowances;
      deductions += e.deductions;
    }
    const gross = basic + allowances;
    return { basic, allowances, gross, deductions, net: gross - deductions };
  }, [filtered]);

  const openAdd = () => {
    setIsNew(true);
    setEditing({
      id: makeSafeId('emp'),
      serialNo: employees.length + 1,
      nameEn: '',
      nameAr: '',
      designationEn: '',
      designationAr: '',
      iqamaNo: '',
      mobile: '',
      dateOfBirth: '',
      joiningDate: new Date().toISOString().slice(0, 10),
      branch: 'Jeddah',
      basicSalary: 0,
      allowances: 0,
      deductions: 0,
      notes: '',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.nameEn.trim()) return;
    await saveEmployee(editing, isNew);
    setEditing(null);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-employees-payroll',
      ['No', 'Employee Name', 'Arabic Name', 'Designation', 'Iqama No', 'Mobile', 'DOB', 'Joining Date', 'Branch', 'Basic (SAR)', 'Allowances (SAR)', 'Gross (SAR)', 'Deductions (SAR)', 'Net (SAR)', 'Notes'],
      filtered.map((e, i) => {
        const gross = e.basicSalary + e.allowances;
        const net = gross - e.deductions;
        return [i + 1, e.nameEn, e.nameAr, e.designationEn, e.iqamaNo, e.mobile, e.dateOfBirth, e.joiningDate, e.branch, e.basicSalary, e.allowances, gross, e.deductions, net, e.notes];
      })
    );
  };

  const handleIssueSalaryVoucher = async (emp: Employee) => {
    const net = Math.max(0, emp.basicSalary + emp.allowances - emp.deductions);
    const nextNum = String(452 + vouchers.length).padStart(5, '0');
    await saveVoucher(
      {
        id: makeSafeId('vch'),
        voucherNo: nextNum,
        date: new Date().toISOString().slice(0, 10),
        monthKey: salaryMonth,
        paidToEn: emp.nameEn,
        paidToAr: emp.nameAr ?? '',
        descriptionEn: `Salary (${salaryMonth})`,
        descriptionAr: `راتب (${salaryMonth})`,
        invoiceNo: '',
        paymentMethod: 'Cash',
        amount: net,
        preparedBy: 'General Manager - المدير العام',
        source: 'Exchange Order',
        notes: `Basic: ${emp.basicSalary}, Allowances: ${emp.allowances}, Deductions: ${emp.deductions}`,
      },
      true
    );
    setPayslipEmp(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Employees & Payroll', 'الموظفون والرواتب')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr ? (
              `${employees.length} موظف في جدة والدمام والرياض · حساب فوري لإجمالي وصافي الرواتب`
            ) : (
              <>
                <span className="font-arabic">بيانات الموظفين</span> · {employees.length} staff across Jeddah, Dammam &amp; Riyadh · Live Gross &amp; Net salary calculation
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openPrintPreview}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('Print', 'طباعة')}
          </button>
          <button
            type="button"
            onClick={() => openExcelImport('employees')}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#A17A28] bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('Import Excel', 'استيراد إكسل')}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t('Export CSV', 'تصدير CSV')}
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('Add Employee', 'إضافة موظف')}
          </button>
        </div>
      </div>

      {/* Branch filter tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['All', 'Jeddah', 'Dammam', 'Riyadh'] as const).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBranchFilter(b)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                branchFilter === b ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {b === 'All' ? t('All', 'الكل') : trBranch(b, isAr)}
            </button>
          ))}
        </div>
        <div className="text-xs text-slate-500">
          {t('Net Payroll', 'صافي الرواتب')}: <strong className="text-slate-900 font-mono">{formatSAR(totals.net)} {sar}</strong>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden hide-when-modal-print">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">#</th>
                <th className="py-2.5 px-4 font-medium">
                  {isAr ? 'الموظف' : (<>Employee / <span className="font-arabic">الموظف</span></>)}
                </th>
                <th className="py-2.5 px-4 font-medium">{t('Designation', 'المسمى الوظيفي')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Branch', 'الفرع')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Iqama / Mobile', 'الإقامة / الجوال')}</th>
                <th className="py-2.5 px-4 font-medium">{t('Joined', 'تاريخ الالتحاق')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Basic', 'الأساسي')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Allowances', 'البدلات')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Gross', 'الإجمالي')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{t('Deductions', 'الخصومات')}</th>
                <th className="py-2.5 px-4 font-medium text-right">{`${t('Net', 'الصافي')} (${sar})`}</th>
                <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((emp, i) => {
                const gross = emp.basicSalary + emp.allowances;
                const net = gross - emp.deductions;
                return (
                  <tr key={emp.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-400">{i + 1}</td>
                    <td className="py-2.5 px-4 min-w-[200px]">
                      <div className="font-medium text-slate-900">{isAr && emp.nameAr ? emp.nameAr : emp.nameEn}</div>
                      {isAr ? (
                        <div className="text-xs text-slate-500">{emp.nameEn}</div>
                      ) : emp.nameAr ? (
                        <div className="text-xs text-slate-500 font-arabic" dir="rtl">{emp.nameAr}</div>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="text-xs text-slate-800">{isAr && emp.designationAr ? emp.designationAr : emp.designationEn}</div>
                      {!isAr && emp.designationAr && <div className="text-[11px] text-slate-400 font-arabic">{emp.designationAr}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">{trBranch(emp.branch, isAr)}</td>
                    <td className="py-2.5 px-4 font-mono text-xs">
                      <div>{emp.iqamaNo || <span className="text-rose-600 font-sans">{t('Iqama missing', 'الإقامة ناقصة')}</span>}</div>
                      <div className="text-slate-500">{emp.mobile || <span className="text-rose-600 font-sans">{t('Mobile missing', 'الجوال ناقص')}</span>}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      {emp.joiningDate ? formatDateDisplay(emp.joiningDate) : <span className="text-rose-600 font-sans">{t('Missing', 'ناقص')}</span>}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700">{formatSAR(emp.basicSalary)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700">{formatSAR(emp.allowances)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-900 font-medium">{formatSAR(gross)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-red-700">{formatSAR(emp.deductions)}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900">{formatSAR(net)}</td>
                    <td className="py-2.5 px-4 text-right no-print">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setPayslipEmp(emp)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          title={t('View & print salary slip', 'عرض وطباعة كشف الراتب')}
                        >
                          <Printer className="w-3 h-3" />
                          {t('Slip', 'كشف راتب')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsNew(false);
                            setEditing({ ...emp });
                          }}
                          className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                          title={t('Edit employee & salary', 'تعديل الموظف والراتب')}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteEmployee(emp.id)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          title={t('Delete employee', 'حذف الموظف')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-amber-50/50 border-t border-slate-200 font-mono text-xs font-semibold text-slate-900">
              <tr>
                <td colSpan={6} className="py-2.5 px-4 font-sans">
                  {isAr ? `الإجمالي (${filtered.length} موظف)` : `Total (${filtered.length} staff)`}
                </td>
                <td className="py-2.5 px-4 text-right">{formatSAR(totals.basic)}</td>
                <td className="py-2.5 px-4 text-right">{formatSAR(totals.allowances)}</td>
                <td className="py-2.5 px-4 text-right">{formatSAR(totals.gross)}</td>
                <td className="py-2.5 px-4 text-right text-red-700">{formatSAR(totals.deductions)}</td>
                <td className="py-2.5 px-4 text-right">{formatSAR(totals.net)}</td>
                <td className="no-print" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={isNew ? t('Add Employee', 'إضافة موظف') : `${t('Edit Employee', 'تعديل الموظف')} — ${isAr && editing?.nameAr ? editing.nameAr : editing?.nameEn ?? ''}`}
        subtitle={t('Gross and Net salaries are computed automatically in SAR.', 'يُحسب إجمالي وصافي الراتب تلقائياً بالريال السعودي.')}
        maxWidth="2xl"
      >
        {editing && (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Employee Name (English) *', 'اسم الموظف (بالإنجليزية) *')}</span>
                <input
                  required
                  value={editing.nameEn}
                  onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Name in Arabic', 'الاسم بالعربية')}</span>
                <input
                  dir="rtl"
                  value={editing.nameAr ?? ''}
                  onChange={(e) => setEditing({ ...editing, nameAr: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Designation (English) *', 'المسمى الوظيفي (بالإنجليزية) *')}</span>
                <input
                  required
                  value={editing.designationEn}
                  onChange={(e) => setEditing({ ...editing, designationEn: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Designation (Arabic)', 'المسمى الوظيفي (بالعربية)')}</span>
                <input
                  dir="rtl"
                  value={editing.designationAr ?? ''}
                  onChange={(e) => setEditing({ ...editing, designationAr: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Iqama No', 'رقم الإقامة')}</span>
                <input
                  value={editing.iqamaNo ?? ''}
                  onChange={(e) => setEditing({ ...editing, iqamaNo: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Mobile No', 'رقم الجوال')}</span>
                <input
                  value={editing.mobile ?? ''}
                  onChange={(e) => setEditing({ ...editing, mobile: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Branch', 'الفرع')}</span>
                <select
                  value={editing.branch}
                  onChange={(e) => setEditing({ ...editing, branch: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="Jeddah">{trBranch('Jeddah', isAr)}</option>
                  <option value="Riyadh">{trBranch('Riyadh', isAr)}</option>
                  <option value="Dammam">{trBranch('Dammam', isAr)}</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{t('Joining Date', 'تاريخ الالتحاق')}</span>
                <input
                  type="date"
                  value={editing.joiningDate ?? ''}
                  onChange={(e) => setEditing({ ...editing, joiningDate: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Basic Salary', 'الراتب الأساسي')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.basicSalary}
                  onChange={(e) => setEditing({ ...editing, basicSalary: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Allowances', 'البدلات')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.allowances}
                  onChange={(e) => setEditing({ ...editing, allowances: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">{`${t('Deductions', 'الخصومات')} (${sar})`}</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editing.deductions}
                  onChange={(e) => setEditing({ ...editing, deductions: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </label>
              <div className="flex flex-col justify-end pb-1.5">
                <p className="text-xs text-slate-500">
                  {t('Net Salary', 'صافي الراتب')}: <strong className="font-mono text-sm text-slate-900">{formatSAR(editing.basicSalary + editing.allowances - editing.deductions)} {sar}</strong>
                </p>
              </div>
              <label className="block sm:col-span-2">
                <span className="text-xs font-medium text-slate-700">{t('Notes', 'ملاحظات')}</span>
                <input
                  value={editing.notes ?? ''}
                  onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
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
                {isNew ? t('Create Employee', 'إضافة الموظف') : t('Save Changes', 'حفظ التغييرات')}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Printable Bilingual Salary Slip (Payslip) Modal */}
      {payslipEmp && (() => {
        const gross = payslipEmp.basicSalary + payslipEmp.allowances;
        const net = Math.max(0, gross - payslipEmp.deductions);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print-modal-root"
            onClick={() => setPayslipEmp(null)}
          >
            <div
              className="bg-white w-full max-w-3xl rounded-xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto print-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 bg-slate-50 border-b border-slate-200 no-print">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>{t('Salary Month:', 'شهر الراتب:')}</span>
                  <input
                    type="month"
                    value={salaryMonth}
                    onChange={(e) => setSalaryMonth(e.target.value)}
                    className="px-2 py-1 text-xs font-mono bg-white border border-slate-200 rounded"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleIssueSalaryVoucher(payslipEmp)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#A17A28] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    {t('Issue Voucher', 'إصدار أمر صرف')}
                  </button>
                  <button
                    type="button"
                    onClick={openPrintPreview}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {t('Print Payslip', 'طباعة كشف الراتب')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayslipEmp(null)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {t('Close', 'إغلاق')}
                  </button>
                </div>
              </div>

              <div className="p-8 space-y-6">
                <div className="flex items-start justify-between border-b-2 app-accent-border pb-4 gap-4">
                  <div className="space-y-1">
                    <BrandLogo logoUrl={settings.logoUrl} className="h-11 w-auto object-contain" />
                    <div className="text-xs font-semibold app-accent-text">{settings.companyNameEn}</div>
                    <div className="text-xs text-slate-500 font-arabic">{settings.companyNameAr}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xl font-bold text-slate-900 font-arabic">كشف راتب</div>
                    <div className="text-base font-semibold text-slate-900">SALARY SLIP</div>
                    <div className="text-xs font-mono text-slate-600 mt-1">Period: {salaryMonth}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 bg-[#FAF8F4] border border-slate-200 rounded-lg p-4 text-xs">
                  <div>
                    <div className="text-slate-500">Employee Name</div>
                    <div className="font-semibold text-slate-900 mt-0.5">{payslipEmp.nameEn}</div>
                    {payslipEmp.nameAr && <div className="font-arabic text-slate-600">{payslipEmp.nameAr}</div>}
                  </div>
                  <div>
                    <div className="text-slate-500">Designation</div>
                    <div className="font-medium text-slate-900 mt-0.5">{payslipEmp.designationEn}</div>
                    {payslipEmp.designationAr && <div className="font-arabic text-slate-600">{payslipEmp.designationAr}</div>}
                  </div>
                  <div>
                    <div className="text-slate-500">Branch</div>
                    <div className="font-medium text-slate-900 mt-0.5">{payslipEmp.branch}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Iqama No</div>
                    <div className="font-mono font-medium text-slate-900 mt-0.5">{payslipEmp.iqamaNo || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Mobile</div>
                    <div className="font-mono text-slate-900 mt-0.5">{payslipEmp.mobile || '—'}</div>
                  </div>
                  <div>
                    <div className="text-slate-500">Joining Date</div>
                    <div className="font-mono text-slate-900 mt-0.5">
                      {payslipEmp.joiningDate ? formatDateDisplay(payslipEmp.joiningDate) : '—'}
                    </div>
                  </div>
                </div>

                <table className="w-full text-xs border border-slate-300 border-collapse">
                  <thead className="bg-[#1E2430] text-white">
                    <tr>
                      <th className="py-2.5 px-4 text-left border-r border-slate-600">Earnings / <span className="font-arabic">الاستحقاقات</span></th>
                      <th className="py-2.5 px-4 text-right border-r border-slate-600 w-32">Amount (SAR)</th>
                      <th className="py-2.5 px-4 text-left border-r border-slate-600">Deductions / <span className="font-arabic">الاستقطاعات</span></th>
                      <th className="py-2.5 px-4 text-right w-32">Amount (SAR)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 px-4 border-r border-slate-200">Basic Salary / <span className="font-arabic">الراتب الأساسي</span></td>
                      <td className="py-2.5 px-4 text-right font-mono border-r border-slate-200">{formatSAR(payslipEmp.basicSalary)}</td>
                      <td className="py-2.5 px-4 border-r border-slate-200">Deductions &amp; Advances / <span className="font-arabic">الخصومات</span></td>
                      <td className="py-2.5 px-4 text-right font-mono text-red-700">{formatSAR(payslipEmp.deductions)}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 px-4 border-r border-slate-200">Allowances / <span className="font-arabic">البدلات</span></td>
                      <td className="py-2.5 px-4 text-right font-mono border-r border-slate-200">{formatSAR(payslipEmp.allowances)}</td>
                      <td className="py-2.5 px-4 border-r border-slate-200 text-slate-400">—</td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-400">0.00</td>
                    </tr>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="py-2.5 px-4 border-r border-slate-200">Gross Salary / <span className="font-arabic">الإجمالي</span></td>
                      <td className="py-2.5 px-4 text-right font-mono border-r border-slate-200">{formatSAR(gross)}</td>
                      <td className="py-2.5 px-4 border-r border-slate-200">Total Deductions</td>
                      <td className="py-2.5 px-4 text-right font-mono text-red-700">{formatSAR(payslipEmp.deductions)}</td>
                    </tr>
                  </tbody>
                </table>

                <div className="bg-[#F7F2E7] border border-slate-300 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-600">Net Payable Salary / <span className="font-arabic">صافي الراتب</span></div>
                    <div className="text-xs font-arabic text-slate-800 mt-0.5">{amountToArabicWords(net)}</div>
                    <div className="text-[11px] text-slate-600">{amountToEnglishWords(net)}</div>
                  </div>
                  <div className="text-2xl font-bold font-mono text-slate-900">{formatSAR(net)} SAR</div>
                </div>

                {payslipEmp.notes && <div className="text-xs text-slate-500">Notes: {payslipEmp.notes}</div>}

                <div className="grid grid-cols-3 gap-8 pt-10 text-center text-xs text-slate-700">
                  <div className="border-t border-slate-400 pt-2">
                    <div className="font-arabic font-semibold">المحاسب</div>
                    <div>Accountant</div>
                  </div>
                  <div className="border-t border-slate-400 pt-2">
                    <div className="font-arabic font-semibold">الموظف</div>
                    <div>Employee</div>
                  </div>
                  <div className="border-t border-slate-400 pt-2">
                    <div className="font-arabic font-semibold">المدير العام</div>
                    <div>General Manager</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
