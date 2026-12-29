import { useMemo, useState } from 'react';
import { Download, Printer, Upload } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import type { AttendanceCode } from '../types/domain';
import { openExcelImport } from '../utils/excelImportEvent';
import { exportToCsv } from '../utils/formatters';
import { openPrintPreview } from '../utils/printPreview';

const CYCLE: AttendanceCode[] = ['P', 'A', 'L', 'S', 'H', 'W', ''];

const CODE_STYLE: Record<AttendanceCode, string> = {
  P: 'bg-emerald-50 text-emerald-800 font-semibold',
  A: 'bg-red-50 text-red-700 font-semibold',
  L: 'bg-sky-50 text-sky-800 font-semibold',
  S: 'bg-amber-50 text-amber-800 font-semibold',
  H: 'bg-indigo-50 text-indigo-800 font-semibold',
  W: 'bg-slate-100 text-slate-400',
  '': 'bg-white text-slate-300 hover:bg-slate-50',
};

const DAY_NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_NAMES_AR = ['أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];

function getDaysMeta(monthKey: string, isAr: boolean) {
  const [y, m] = monthKey.split('-').map(Number);
  const count = new Date(y, m, 0).getDate();
  const names = isAr ? DAY_NAMES_AR : DAY_NAMES_EN;
  return Array.from({ length: count }, (_, idx) => {
    const day = idx + 1;
    const dow = new Date(y, m - 1, day).getDay();
    return { day, label: names[dow], isFriday: dow === 5 };
  });
}

export function AttendanceView() {
  const { employees, attendance, setAttendanceCell } = useWorkspace();
  const { isAr, t } = useLanguage();
  const [monthKey, setMonthKey] = useState('2026-12');

  const days = useMemo(() => getDaysMeta(monthKey, isAr), [monthKey, isAr]);
  const workingDays = days.filter((d) => !d.isFriday).length;

  const sheet = useMemo(() => attendance.find((s) => s.monthKey === monthKey), [attendance, monthKey]);
  const jeddahStaff = useMemo(() => employees.filter((e) => e.branch === 'Jeddah'), [employees]);

  const monthOptions = [
    { key: '2026-11', label: isAr ? 'نوفمبر 2026' : 'November 2026 · نوفمبر 2026' },
    { key: '2026-12', label: isAr ? 'ديسمبر 2026' : 'December 2026 · ديسمبر 2026' },
    { key: '2027-01', label: isAr ? 'يناير 2027' : 'January 2027 · يناير 2027' },
  ];

  const handleCycle = (empId: string, day: number, isFriday: boolean) => {
    const cur = (sheet?.records[empId]?.[String(day)] ?? (isFriday ? 'W' : '')) as AttendanceCode;
    const nextIdx = (CYCLE.indexOf(cur) + 1) % CYCLE.length;
    void setAttendanceCell(monthKey, empId, String(day), CYCLE[nextIdx]);
  };

  const getEmpSummary = (empId: string) => {
    const rec = sheet?.records[empId] ?? {};
    let p = 0;
    let a = 0;
    let l = 0;
    let s = 0;
    for (const d of days) {
      const code = rec[String(d.day)] ?? '';
      if (code === 'P') p++;
      else if (code === 'A') a++;
      else if (code === 'L') l++;
      else if (code === 'S') s++;
    }
    const recorded = p + a + l + s;
    const pct = recorded > 0 ? Math.round((p / workingDays) * 100) : 0;
    return { p, a, l, s, pct };
  };

  const handleExport = () => {
    exportToCsv(
      `al-esnad-attendance-${monthKey}`,
      ['Employee', 'Designation', 'Iqama No', ...days.map((d) => String(d.day)), 'Present', 'Absent', 'Leave', 'Sick', 'Attendance %'],
      jeddahStaff.map((e) => {
        const rec = sheet?.records[e.id] ?? {};
        const sum = getEmpSummary(e.id);
        return [
          e.nameEn,
          e.designationEn,
          e.iqamaNo,
          ...days.map((d) => rec[String(d.day)] ?? (d.isFriday ? 'W' : '')),
          sum.p,
          sum.a,
          sum.l,
          sum.s,
          `${sum.pct}%`,
        ];
      })
    );
  };

  const presentPerDay = days.map((d) =>
    jeddahStaff.reduce((acc, emp) => acc + ((sheet?.records[emp.id]?.[String(d.day)] ?? '') === 'P' ? 1 : 0), 0)
  );
  const grandPresent = presentPerDay.reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Office Attendance', 'حضور الموظفين')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr ? (
              <>
                اضغط على أي خلية لتبديل الحالة (P / A / L / S / H / W) · أيام العمل:{' '}
                <strong className="font-mono text-slate-900">{workingDays}</strong>
              </>
            ) : (
              <>
                <span className="font-arabic">سجل حضور الموظفين</span> · Click any day cell to cycle P / A / L / S / H / W · Working days:{' '}
                <strong className="font-mono text-slate-900">{workingDays}</strong>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
          <select
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          >
            {monthOptions.map((m) => (
              <option key={m.key} value={m.key}>{m.label}</option>
            ))}
          </select>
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
            onClick={() => openExcelImport('attendance')}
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
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
        <span><strong className="text-emerald-700 font-mono">P</strong> {isAr ? 'حاضر' : 'Present / حاضر'}</span>
        <span><strong className="text-red-700 font-mono">A</strong> {isAr ? 'غائب' : 'Absent / غائب'}</span>
        <span><strong className="text-sky-700 font-mono">L</strong> {isAr ? 'إجازة' : 'Leave / إجازة'}</span>
        <span><strong className="text-amber-700 font-mono">S</strong> {isAr ? 'مرضي' : 'Sick / مرضي'}</span>
        <span><strong className="text-indigo-700 font-mono">H</strong> {isAr ? 'عطلة رسمية' : 'Holiday / عطلة'}</span>
        <span><strong className="text-slate-500 font-mono">W</strong> {isAr ? 'إجازة أسبوعية (الجمعة)' : 'Weekly off (Friday)'}</span>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-900 text-white">
              <tr>
                <th
                  className={`py-2.5 px-3 font-medium sticky bg-slate-900 z-10 min-w-[190px] border-slate-700 ${
                    isAr ? 'right-0 border-l' : 'left-0 border-r'
                  }`}
                >
                  {isAr ? 'الموظف' : (<>Employee / <span className="font-arabic">الموظف</span></>)}
                </th>
                {days.map((d) => (
                  <th
                    key={d.day}
                    className={`py-1.5 px-1 text-center font-mono min-w-[30px] border-r border-slate-700/60 ${
                      d.isFriday ? 'bg-slate-800 text-amber-300' : ''
                    }`}
                  >
                    <div>{d.day}</div>
                    <div className="text-[9px] font-sans font-normal opacity-80">{d.label}</div>
                  </th>
                ))}
                <th className="py-2 px-2 text-center font-medium bg-slate-800">P</th>
                <th className="py-2 px-2 text-center font-medium bg-slate-800">A</th>
                <th className="py-2 px-2 text-center font-medium bg-slate-800">L</th>
                <th className="py-2 px-2 text-center font-medium bg-slate-800">S</th>
                <th className="py-2 px-2.5 text-center font-medium bg-slate-800">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {jeddahStaff.map((emp) => {
                const rec = sheet?.records[emp.id] ?? {};
                const sum = getEmpSummary(emp.id);
                return (
                  <tr key={emp.id} className="hover:bg-slate-50/40">
                    <td
                      className={`py-2 px-3 sticky bg-white z-10 border-slate-200 ${
                        isAr ? 'right-0 border-l' : 'left-0 border-r'
                      }`}
                    >
                      <div className="font-medium text-slate-900 truncate max-w-[180px]">
                        {isAr && emp.nameAr ? emp.nameAr : emp.nameEn}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {isAr && emp.designationAr ? emp.designationAr : emp.designationEn}
                      </div>
                    </td>
                    {days.map((d) => {
                      const val = (rec[String(d.day)] ?? (d.isFriday ? 'W' : '')) as AttendanceCode;
                      return (
                        <td key={d.day} className="p-0 border-r border-slate-100 text-center">
                          <button
                            type="button"
                            onClick={() => handleCycle(emp.id, d.day, d.isFriday)}
                            className={`w-full h-9 text-[11px] font-mono transition-colors cursor-pointer ${CODE_STYLE[val]}`}
                            title={
                              isAr
                                ? `${emp.nameAr || emp.nameEn} — يوم ${d.day} (${d.label}): اضغط للتغيير`
                                : `${emp.nameEn} — Day ${d.day} (${d.label}): click to change`
                            }
                          >
                            {val || '·'}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2 px-2 text-center font-mono font-semibold text-emerald-700 bg-slate-50">{sum.p}</td>
                    <td className="py-2 px-2 text-center font-mono text-red-700 bg-slate-50">{sum.a}</td>
                    <td className="py-2 px-2 text-center font-mono text-sky-700 bg-slate-50">{sum.l}</td>
                    <td className="py-2 px-2 text-center font-mono text-amber-700 bg-slate-50">{sum.s}</td>
                    <td className="py-2 px-2.5 text-center font-mono font-semibold text-slate-900 bg-slate-50">{sum.pct}%</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-100 border-t border-slate-200 font-mono font-semibold text-slate-800">
              <tr>
                <td
                  className={`py-2 px-3 font-sans sticky bg-slate-100 z-10 border-slate-200 ${
                    isAr ? 'right-0 border-l' : 'left-0 border-r'
                  }`}
                >
                  {t('Present per day', 'الحاضرون يومياً')}
                </td>
                {presentPerDay.map((cnt, i) => (
                  <td key={i} className="py-2 px-1 text-center text-[11px] border-r border-slate-200/70">
                    {cnt}
                  </td>
                ))}
                <td className="py-2 px-2 text-center text-emerald-800">{grandPresent}</td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
