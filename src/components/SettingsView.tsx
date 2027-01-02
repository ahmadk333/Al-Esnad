import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ImagePlus,
  KeyRound,
  Loader2,
  Mail,
  Palette,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { useDesktopUpdate } from '../context/DesktopUpdateContext';
import { useLanguage } from '../context/LanguageContext';
import {
  matchesDateFilter,
  useWorkspace,
  type DataCleanupTarget,
  type DataFilterMode,
} from '../context/WorkspaceContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import type {
  CompanySettings,
  FontFamilyOption,
  FontSizeOption,
  PaperSizeOption,
  TableDensityOption,
} from '../types/domain';
import {
  ACCENT_PRESETS,
  applyAppearanceSettings,
  DEFAULT_COMPANY_SETTINGS,
  DEFAULT_LOGO_URL,
  PAGE_BG_PRESETS,
  resolveLogoUrl,
  SIDEBAR_PRESETS,
} from '../utils/branding';
import { openExcelImport } from '../utils/excelImportEvent';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

export function SettingsView() {
  const {
    user,
    settings,
    trips,
    vouchers,
    invoices,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
    attendance,
    saveSettings,
    updateUserProfileName,
    changePassword,
    changeEmail,
    sendPasswordReset,
    resendVerification,
    refreshUser,
    openAuthModal,
    exportBackupJson,
    importBackupJson,
    deleteDataByFilter,
    resetToSeedDefaults,
    showToast,
  } = useWorkspace();

  const {
    isDesktopApp,
    installedVersion,
    payload: updatePayload,
    startingDownload,
    checking: checkingUpdates,
    checkForUpdates,
    downloadAndInstallUpdate,
    installUpdate,
  } = useDesktopUpdate();

  const { isAr, t } = useLanguage();
  const isOnline = useOnlineStatus();
  const [form, setForm] = useState<CompanySettings>(settings);
  const [appearanceSaved, setAppearanceSaved] = useState(false);
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Email change state
  const [emailPassword, setEmailPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailMsg, setEmailMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Data cleanup by date / month / year state
  const [cleanupMode, setCleanupMode] = useState<DataFilterMode>('month');
  const [cleanupValue, setCleanupValue] = useState(() => new Date().toISOString().slice(0, 7));
  const [cleanupTargets, setCleanupTargets] = useState<Record<DataCleanupTarget, boolean>>({
    trips: true,
    vouchers: true,
    invoices: false,
    driverPenalties: true,
    carPenalties: true,
    fleetIssues: true,
    customerCars: false,
    attendance: true,
  });
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);

  const [confirmReset, setConfirmReset] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  useEffect(() => {
    setDisplayName(user?.displayName ?? '');
  }, [user]);

  const handleCleanupModeChange = (nextMode: DataFilterMode) => {
    setCleanupMode(nextMode);
    setConfirmCleanup(false);
    const today = new Date().toISOString();
    if (nextMode === 'date') setCleanupValue(today.slice(0, 10));
    else if (nextMode === 'month') setCleanupValue(today.slice(0, 7));
    else setCleanupValue(today.slice(0, 4));
  };

  const cleanupCounts = useMemo(() => {
    const val = cleanupValue.trim();
    const counts: Record<DataCleanupTarget, number> = {
      trips: trips.filter((x) => matchesDateFilter(x.departureDate || x.deliveryDate, cleanupMode, val)).length,
      vouchers: vouchers.filter((x) => matchesDateFilter(x.date || x.monthKey, cleanupMode, val)).length,
      invoices: invoices.filter((x) => matchesDateFilter(x.issueDate, cleanupMode, val)).length,
      driverPenalties: driverPenalties.filter((x) => matchesDateFilter(x.date, cleanupMode, val)).length,
      carPenalties: carPenalties.filter((x) => matchesDateFilter(x.date || x.batchDate, cleanupMode, val)).length,
      fleetIssues: fleetIssues.filter((x) => matchesDateFilter(x.date, cleanupMode, val)).length,
      customerCars: customerCars.filter((x) =>
        matchesDateFilter(x.listDate || x.dateReceived || x.dateDelivered, cleanupMode, val)
      ).length,
      attendance: attendance.reduce((acc, sheet) => {
        if (cleanupMode === 'date') {
          if (sheet.monthKey !== val.slice(0, 7)) return acc;
          const dayKey = String(Number(val.slice(8, 10)));
          const dayCount = Object.values(sheet.records).filter((rec) => rec && dayKey in rec).length;
          return acc + dayCount;
        }
        return acc + (matchesDateFilter(sheet.monthKey, cleanupMode, val) ? 1 : 0);
      }, 0),
    };
    const totalSelected = (Object.keys(counts) as DataCleanupTarget[]).reduce(
      (sum, k) => sum + (cleanupTargets[k] ? counts[k] : 0),
      0
    );
    return { counts, totalSelected };
  }, [
    cleanupMode,
    cleanupValue,
    cleanupTargets,
    trips,
    vouchers,
    invoices,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
    attendance,
  ]);

  const previewAppearance = <K extends keyof CompanySettings>(key: K, value: CompanySettings[K]) => {
    const next = { ...form, [key]: value };
    setForm(next);
    setAppearanceSaved(false);
    applyAppearanceSettings(next);
  };

  const updateAppearance = <K extends keyof CompanySettings>(key: K, value: CompanySettings[K]) => {
    const next = { ...form, [key]: value };
    setForm(next);
    setAppearanceSaved(false);
    applyAppearanceSettings(next);
    void saveSettings(next, { silent: true });
  };

  const handleSaveAppearance = async () => {
    applyAppearanceSettings(form);
    await saveSettings(form, { silent: true });
    setAppearanceSaved(true);
    showToast(t('Appearance, colors & font settings saved.', 'تم حفظ إعدادات المظهر والألوان والخط.'));
    setTimeout(() => setAppearanceSaved(false), 3000);
  };

  const resetAppearance = () => {
    const next: CompanySettings = {
      ...form,
      themeAccent: DEFAULT_COMPANY_SETTINGS.themeAccent,
      pageBgColor: DEFAULT_COMPANY_SETTINGS.pageBgColor,
      sidebarColor: DEFAULT_COMPANY_SETTINGS.sidebarColor,
      fontSize: DEFAULT_COMPANY_SETTINGS.fontSize,
      fontFamily: DEFAULT_COMPANY_SETTINGS.fontFamily,
      tableDensity: DEFAULT_COMPANY_SETTINGS.tableDensity,
      paperSize: DEFAULT_COMPANY_SETTINGS.paperSize,
    };
    setForm(next);
    setAppearanceSaved(false);
    applyAppearanceSettings(next);
    void saveSettings(next);
  };

  const isPasswordProvider = Boolean(
    user?.providerData?.some((p) => p.providerId === 'password')
  );

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      showToast(t('Please select a PNG, JPG, or WEBP logo image.', 'يرجى اختيار صورة شعار بصيغة PNG أو JPG أو WEBP.'), 'error');
      return;
    }
    if (file.size > 250 * 1024) {
      showToast(t('Please choose an image smaller than 250 KB.', 'يرجى اختيار صورة أصغر من 250 كيلوبايت.'), 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.startsWith('data:image/')) {
        setForm((prev) => ({ ...prev, logoUrl: result }));
        showToast(
          t('Logo ready — click Save Company Settings to apply everywhere.', 'الشعار جاهز — اضغط حفظ إعدادات الشركة لتطبيقه في كل مكان.'),
          'info'
        );
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCompanySave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings(form);
    if (user && displayName.trim() && displayName.trim() !== (user.displayName ?? '')) {
      await updateUserProfileName(displayName);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (newPassword.length < 6) {
      setPwMsg({ type: 'err', text: t('New password must be at least 6 characters.', 'يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.') });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMsg({ type: 'err', text: t('New passwords do not match.', 'كلمتا المرور الجديدتان غير متطابقتين.') });
      return;
    }
    setPwBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwMsg({ type: 'ok', text: t('Password changed securely.', 'تم تغيير كلمة المرور بأمان.') });
    } catch (err) {
      setPwMsg({ type: 'err', text: err instanceof Error ? err.message : t('Could not change password.', 'تعذر تغيير كلمة المرور.') });
    } finally {
      setPwBusy(false);
    }
  };

  const handleEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailMsg(null);
    const trimmed = newEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setEmailMsg({ type: 'err', text: t('Please enter a valid email address.', 'يرجى إدخال بريد إلكتروني صحيح.') });
      return;
    }
    setEmailBusy(true);
    try {
      await changeEmail(emailPassword, trimmed);
      setEmailPassword('');
      setNewEmail('');
      setEmailMsg({
        type: 'ok',
        text: t(
          `Confirmation link sent to ${trimmed}. Click it to finalize the email change.`,
          `تم إرسال رابط التأكيد إلى ${trimmed}. اضغط عليه لإتمام تغيير البريد الإلكتروني.`
        ),
      });
    } catch (err) {
      setEmailMsg({ type: 'err', text: err instanceof Error ? err.message : t('Could not change email.', 'تعذر تغيير البريد الإلكتروني.') });
    } finally {
      setEmailBusy(false);
    }
  };

  const handleRunCleanup = async () => {
    const selectedTargets = (Object.keys(cleanupTargets) as DataCleanupTarget[]).filter((k) => cleanupTargets[k]);
    if (selectedTargets.length === 0) return;
    setCleanupBusy(true);
    try {
      await deleteDataByFilter({
        mode: cleanupMode,
        value: cleanupValue,
        targets: selectedTargets,
      });
      setConfirmCleanup(false);
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleBackupImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      importBackupJson(text);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-4 border-b border-slate-200">
        <h1 className="text-xl font-semibold text-slate-900">{t('Settings', 'الإعدادات')}</h1>
        <p className="text-sm text-slate-500 mt-1">
          {isAr
            ? 'شعار الشركة، الهوية، رقم المستخدم، كلمة المرور، والنسخ الاحتياطي للعمل دون إنترنت'
            : <>
                <span className="font-arabic">الإعدادات</span> · Company logo, identity, profile ID, password, and offline software backup
              </>}
        </p>
      </div>

      {/* Company Logo & Identity */}
      <form onSubmit={handleCompanySave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t('Company Logo & Profile', 'شعار الشركة والملف التعريفي')}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t(
                'Appears in the sidebar, login dialog, invoices, exchange orders, payslips, and quotations.',
                'يظهر في القائمة الجانبية، شاشة تسجيل الدخول، الفواتير، أوامر الصرف، قسائم الرواتب، وعروض الأسعار.'
              )}
            </p>
          </div>
        </div>

        {/* Logo uploader + live preview */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 bg-slate-50 border border-slate-200 rounded-lg p-4">
          <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex items-center justify-center min-w-[160px] h-20">
            <BrandLogo logoUrl={form.logoUrl} className="max-h-14 w-auto object-contain" />
          </div>
          <div className="space-y-2.5 flex-1">
            <div className="text-xs text-slate-600">
              {t(
                'Upload a transparent PNG, JPG, or WEBP logo (max 250 KB) to customize your software branding.',
                'ارفع شعاراً بخلفية شفافة بصيغة PNG أو JPG أو WEBP (بحد أقصى 250 كيلوبايت) لتخصيص هوية البرنامج.'
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                {t('Upload Custom Logo', 'رفع شعار مخصص')}
              </button>
              {resolveLogoUrl(form.logoUrl) !== DEFAULT_LOGO_URL && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, logoUrl: DEFAULT_LOGO_URL }))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('Restore Al Esnad Logo', 'استعادة شعار الإسناد')}
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Company Name (English)', 'اسم الشركة (بالإنجليزية)')}</span>
            <input
              dir="ltr"
              required
              value={form.companyNameEn}
              onChange={(e) => setForm({ ...form, companyNameEn: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Company Name (Arabic)', 'اسم الشركة (بالعربية)')}</span>
            <input
              dir="rtl"
              required
              value={form.companyNameAr}
              onChange={(e) => setForm({ ...form, companyNameAr: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm font-arabic border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Your Name', 'اسمك')}</span>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t('Ahmad Khan', 'أحمد خان')}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('User / Staff ID', 'رقم المستخدم / الموظف')}</span>
            <input
              dir="ltr"
              value={form.userIdCode}
              onChange={(e) => setForm({ ...form, userIdCode: e.target.value })}
              placeholder="EMP-001"
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Head Office Branch', 'فرع المقر الرئيسي')}</span>
            <input
              value={form.headOffice}
              onChange={(e) => setForm({ ...form, headOffice: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Company Phone', 'هاتف الشركة')}</span>
            <input
              dir="ltr"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="0551554154"
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Commercial Reg. (CR No)', 'رقم السجل التجاري')}</span>
            <input
              dir="ltr"
              value={form.crNo}
              onChange={(e) => setForm({ ...form, crNo: e.target.value })}
              placeholder={t('Optional — shown on invoices', 'اختياري — يظهر في الفواتير')}
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('VAT Number', 'الرقم الضريبي')}</span>
            <input
              dir="ltr"
              value={form.vatNo}
              onChange={(e) => setForm({ ...form, vatNo: e.target.value })}
              placeholder={t('15-digit VAT No', 'الرقم الضريبي المكون من 15 رقماً')}
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block sm:col-span-2">
            <span className="text-xs font-medium text-slate-700">{t('Address', 'العنوان')}</span>
            <input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('Bank Name (for Invoices)', 'اسم البنك (للفواتير)')}</span>
            <input
              value={form.bankName}
              onChange={(e) => setForm({ ...form, bankName: e.target.value })}
              placeholder={t('Al Rajhi Bank / SNB', 'مصرف الراجحي / البنك الأهلي')}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">{t('IBAN', 'رقم الآيبان')}</span>
            <input
              dir="ltr"
              value={form.iban}
              onChange={(e) => setForm({ ...form, iban: e.target.value })}
              placeholder="SA00 0000 0000 0000 0000 0000"
              className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </label>
        </div>

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="submit"
            className="px-5 py-2 text-xs font-semibold text-white bg-[#1E2430] hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            {t('Save Company Settings', 'حفظ إعدادات الشركة')}
          </button>
        </div>
      </form>

      {/* Appearance, Colors, Font Size & Print Layout */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 app-accent-text" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                {t('Appearance, Colors & Font Size', 'المظهر والألوان وحجم الخط')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'Customize page colors, sidebar theme, font size, table spacing, and document print paper size. Changes apply instantly.',
                  'تخصيص ألوان الصفحة، لون القائمة الجانبية، حجم الخط، تباعد الجداول، وحجم ورق الطباعة. يتم تطبيق التغييرات فوراً.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAppearance}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t('Reset Look', 'إعادة ضبط المظهر')}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Accent Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">{t('Accent Color', 'اللون المميز')}</span>
              <input
                type="color"
                aria-label={t('Custom accent color', 'لون مميز مخصص')}
                value={form.themeAccent || '#A17A28'}
                onChange={(e) => previewAppearance('themeAccent', e.target.value)}
                onBlur={(e) => updateAppearance('themeAccent', e.target.value)}
                className="w-7 h-6 rounded border border-slate-200 cursor-pointer bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {ACCENT_PRESETS.map((p) => {
                const active = (form.themeAccent || '#A17A28').toLowerCase() === p.value.toLowerCase();
                return (
                  <button
                    key={p.value}
                    type="button"
                    title={p.label}
                    onClick={() => updateAppearance('themeAccent', p.value)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      active ? 'border-slate-900 scale-110' : 'border-white ring-1 ring-slate-200'
                    }`}
                    style={{ backgroundColor: p.value }}
                  />
                );
              })}
            </div>
          </div>

          {/* Page Background Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">{t('Page Background', 'خلفية الصفحة')}</span>
              <input
                type="color"
                aria-label={t('Custom page background color', 'لون خلفية الصفحة المخصص')}
                value={form.pageBgColor || '#F8FAFC'}
                onChange={(e) => previewAppearance('pageBgColor', e.target.value)}
                onBlur={(e) => updateAppearance('pageBgColor', e.target.value)}
                className="w-7 h-6 rounded border border-slate-200 cursor-pointer bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {PAGE_BG_PRESETS.map((p) => {
                const active = (form.pageBgColor || '#F8FAFC').toLowerCase() === p.value.toLowerCase();
                return (
                  <button
                    key={p.value}
                    type="button"
                    title={p.label}
                    onClick={() => updateAppearance('pageBgColor', p.value)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      active ? 'border-slate-900 scale-110' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: p.value }}
                  />
                );
              })}
            </div>
          </div>

          {/* Sidebar Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-700">{t('Sidebar Color', 'لون القائمة الجانبية')}</span>
              <input
                type="color"
                aria-label={t('Custom sidebar color', 'لون القائمة الجانبية المخصص')}
                value={form.sidebarColor || '#1E2430'}
                onChange={(e) => previewAppearance('sidebarColor', e.target.value)}
                onBlur={(e) => updateAppearance('sidebarColor', e.target.value)}
                className="w-7 h-6 rounded border border-slate-200 cursor-pointer bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {SIDEBAR_PRESETS.map((p) => {
                const active = (form.sidebarColor || '#1E2430').toLowerCase() === p.value.toLowerCase();
                return (
                  <button
                    key={p.value}
                    type="button"
                    title={p.label}
                    onClick={() => updateAppearance('sidebarColor', p.value)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      active ? 'border-[#A17A28] scale-110' : 'border-white ring-1 ring-slate-200'
                    }`}
                    style={{ backgroundColor: p.value }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-slate-100">
          {/* Font Size */}
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Type className="w-3.5 h-3.5 text-slate-400" />
              {t('Font Size', 'حجم الخط')}
            </span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'sm', label: t('Small', 'صغير') },
                { id: 'md', label: t('Normal', 'عادي') },
                { id: 'lg', label: t('Large', 'كبير') },
                { id: 'xl', label: t('XL', 'كبير جداً') },
              ] as Array<{ id: FontSizeOption; label: string }>).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateAppearance('fontSize', opt.id)}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    (form.fontSize || 'md') === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Font Style */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-700 block">{t('Font Style', 'نمط الخط')}</span>
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'default', label: t('Modern', 'عصري') },
                { id: 'arabic', label: t('Arabic+', 'عربي+') },
                { id: 'system', label: t('System', 'النظام') },
                { id: 'serif', label: t('Classic', 'كلاسيكي') },
              ] as Array<{ id: FontFamilyOption; label: string }>).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateAppearance('fontFamily', opt.id)}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    (form.fontFamily || 'default') === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Table Density */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-700 block">{t('Table Row Spacing', 'تباعد صفوف الجدول')}</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'comfortable', label: t('Comfortable', 'مريح') },
                { id: 'compact', label: t('Compact (More Rows)', 'مدمج (صفوف أكثر)') },
              ] as Array<{ id: TableDensityOption; label: string }>).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateAppearance('tableDensity', opt.id)}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    (form.tableDensity || 'comfortable') === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Print Paper Size */}
          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Printer className="w-3.5 h-3.5 text-slate-400" />
              {t('Print Paper Size', 'حجم ورق الطباعة')}
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              {([
                { id: 'A4', label: t('A4 (Standard)', 'A4 (قياسي)') },
                { id: 'Letter', label: t('US Letter', 'Letter أمريكي') },
              ] as Array<{ id: PaperSizeOption; label: string }>).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateAppearance('paperSize', opt.id)}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
                    (form.paperSize || 'A4') === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
          <span className="text-xs text-slate-500">
            {appearanceSaved ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {t('Appearance settings saved', 'تم حفظ إعدادات المظهر')}
              </span>
            ) : (
              t('Preview updates live. Click Save to confirm.', 'يظهر التغيير مباشرة، اضغط حفظ لتأكيده.')
            )}
          </span>
          <button
            type="button"
            onClick={() => void handleSaveAppearance()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white app-accent-bg hover:opacity-90 rounded-lg cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            {t('Save Appearance Settings', 'حفظ إعدادات المظهر')}
          </button>
        </div>
      </div>

      {/* Account & Password Security */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <KeyRound className="w-4 h-4 text-[#A17A28]" />
          <h2 className="text-sm font-semibold text-slate-900">{t('Account & Password', 'الحساب وكلمة المرور')}</h2>
        </div>

        {!user ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div>
              <p className="text-xs font-medium text-slate-900">
                {t('You are currently working offline as a guest.', 'أنت تعمل حالياً دون إنترنت كضيف.')}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {t(
                  'Sign in or create an account to enable cloud sync and password management.',
                  'سجّل الدخول أو أنشئ حساباً لتفعيل المزامنة السحابية وإدارة كلمة المرور.'
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                {t('Sign In', 'تسجيل الدخول')}
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                {t('Register', 'إنشاء حساب')}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-4">
              <div>
                <span className="text-slate-500">{t('Account Email', 'البريد الإلكتروني للحساب')}</span>
                <div dir="ltr" className="font-mono font-medium text-slate-900 mt-0.5 text-left">{user.email}</div>
              </div>
              <div>
                <span className="text-slate-500">{t('Account UID', 'معرف الحساب')}</span>
                <div dir="ltr" className="font-mono text-slate-700 mt-0.5 truncate text-left">{user.uid}</div>
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                <div className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className={`w-4 h-4 ${user.emailVerified ? 'text-emerald-600' : 'text-amber-500'}`} />
                  <span className={user.emailVerified ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                    {user.emailVerified
                      ? t('Email verified — cloud sync enabled', 'تم توثيق البريد — المزامنة السحابية مفعّلة')
                      : t('Email verification required for cloud sync', 'يجب توثيق البريد الإلكتروني لتفعيل المزامنة السحابية')}
                  </span>
                </div>
                {!user.emailVerified && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void resendVerification()}
                      className="text-xs font-medium text-[#A17A28] hover:underline cursor-pointer"
                    >
                      {t('Resend link', 'إعادة إرسال الرابط')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void refreshUser()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      {t('Refresh', 'تحديث')}
                    </button>
                  </div>
                )}
              </div>
            </div>

            {isPasswordProvider ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2">
                <form onSubmit={handlePasswordChange} className="space-y-3 border border-slate-200 rounded-lg p-4">
                  <h3 className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-[#A17A28]" />
                    {t('Change Password', 'تغيير كلمة المرور')}
                  </h3>
                  {pwMsg && (
                    <div
                      className={`px-3 py-2 text-xs rounded-lg border ${
                        pwMsg.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {pwMsg.text}
                    </div>
                  )}
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={t('Current password', 'كلمة المرور الحالية')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('New password (min 6 characters)', 'كلمة المرور الجديدة (6 أحرف على الأقل)')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('Confirm new password', 'تأكيد كلمة المرور الجديدة')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={pwBusy}
                      className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {pwBusy ? t('Updating...', 'جارٍ التحديث...') : t('Update Password', 'تحديث كلمة المرور')}
                    </button>
                    {user.email && (
                      <button
                        type="button"
                        onClick={() => void sendPasswordReset(user.email as string)}
                        className="text-xs text-[#A17A28] hover:underline cursor-pointer"
                      >
                        {t('Send reset email', 'إرسال رابط إعادة تعيين')}
                      </button>
                    )}
                  </div>
                </form>

                <form onSubmit={handleEmailChange} className="space-y-3 border border-slate-200 rounded-lg p-4">
                  <h3 className="text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#A17A28]" />
                    {t('Change Sign-In Email', 'تغيير البريد الإلكتروني')}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {t(
                      'For security, confirm your current password. A verification link will be sent to your new email.',
                      'لأمان الحساب، أدخل كلمة المرور الحالية. سيتم إرسال رابط تأكيد للبريد الجديد.'
                    )}
                  </p>
                  {emailMsg && (
                    <div
                      className={`px-3 py-2 text-xs rounded-lg border ${
                        emailMsg.type === 'ok'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-red-50 border-red-200 text-red-700'
                      }`}
                    >
                      {emailMsg.text}
                    </div>
                  )}
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={emailPassword}
                    onChange={(e) => setEmailPassword(e.target.value)}
                    placeholder={t('Current password', 'كلمة المرور الحالية')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    required
                    dir="ltr"
                    type="email"
                    autoComplete="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder={t('New email address', 'البريد الإلكتروني الجديد')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg text-left"
                  />
                  <div className="pt-1">
                    <button
                      type="submit"
                      disabled={emailBusy}
                      className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      {emailBusy ? t('Sending link...', 'جارٍ إرسال الرابط...') : t('Update Email', 'تحديث البريد الإلكتروني')}
                    </button>
                  </div>
                </form>
              </div>
            ) : (
              <div className="text-xs text-slate-600 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
                {t(
                  'Signed in with Google. Manage your email and password directly in your Google Account settings.',
                  'تم تسجيل الدخول عبر Google. يمكنك إدارة البريد الإلكتروني وكلمة المرور مباشرة من إعدادات حساب Google.'
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Offline Software & Backup */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">{t('Software & Offline Backup', 'البرنامج والنسخ الاحتياطي')}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t('Connection:', 'الاتصال:')}{' '}
              <strong className={isOnline ? 'text-emerald-700' : 'text-amber-700'}>
                {isOnline ? t('Online', 'متصل') : t('Offline Mode', 'وضع عدم الاتصال')}
              </strong>{' '}
              · {t('All changes are automatically saved on this device.', 'يتم حفظ جميع التغييرات تلقائياً على هذا الجهاز.')}
            </p>
          </div>
          <PWAInstallButton variant="full" />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={exportBackupJson}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {t('Export Offline Backup (.json)', 'تصدير نسخة احتياطية (.json)')}
          </button>

          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleBackupImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('Restore Backup (.json)', 'استعادة نسخة احتياطية (.json)')}
          </button>

          <button
            type="button"
            onClick={() => openExcelImport()}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#A17A28] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            {t('Import Excel / Word / PDF', 'استيراد إكسل / وورد / PDF')}
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer ms-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t('Reset Local Copy', 'إعادة ضبط النسخة المحلية')}
            </button>
          ) : (
            <div className="flex items-center gap-2 ms-auto">
              <span className="text-xs text-red-700">{t('Reset to PDF defaults?', 'إعادة الضبط للبيانات الافتراضية؟')}</span>
              <button
                type="button"
                onClick={() => {
                  resetToSeedDefaults();
                  setConfirmReset(false);
                }}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg cursor-pointer"
              >
                {t('Confirm', 'تأكيد')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                {t('Cancel', 'إلغاء')}
              </button>
            </div>
          )}
        </div>

        {/* Remove Data by Date / Month / Year */}
        <div className="pt-5 border-t border-slate-100 space-y-3">
          <div className="flex items-start gap-2">
            <Trash2 className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                {t('Remove Data by Date, Month or Year', 'حذف البيانات حسب التاريخ أو الشهر أو السنة')}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {t(
                  'Clean up old records for a specific day, month, or year. Download a backup first if you want to keep a copy.',
                  'احذف السجلات القديمة ليوم أو شهر أو سنة محددة. يُنصح بتنزيل نسخة احتياطية أولاً.'
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5">
            <div>
              <span className="text-[11px] font-medium text-slate-600 block mb-1">{t('Remove By', 'الحذف حسب')}</span>
              <div className="inline-flex p-0.5 bg-white border border-slate-200 rounded-lg">
                {(
                  [
                    { id: 'date', label: t('Date', 'تاريخ') },
                    { id: 'month', label: t('Month', 'شهر') },
                    { id: 'year', label: t('Year', 'سنة') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleCleanupModeChange(opt.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      cleanupMode === opt.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-600 block mb-1">
                {cleanupMode === 'date'
                  ? t('Select Date', 'اختر التاريخ')
                  : cleanupMode === 'month'
                    ? t('Select Month', 'اختر الشهر')
                    : t('Enter Year', 'أدخل السنة')}
              </span>
              {cleanupMode === 'date' ? (
                <input
                  type="date"
                  value={cleanupValue}
                  onChange={(e) => {
                    setCleanupValue(e.target.value);
                    setConfirmCleanup(false);
                  }}
                  className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                />
              ) : cleanupMode === 'month' ? (
                <input
                  type="month"
                  value={cleanupValue}
                  onChange={(e) => {
                    setCleanupValue(e.target.value);
                    setConfirmCleanup(false);
                  }}
                  className="px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                />
              ) : (
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={cleanupValue}
                  onChange={(e) => {
                    setCleanupValue(e.target.value.slice(0, 4));
                    setConfirmCleanup(false);
                  }}
                  className="w-28 px-3 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                />
              )}
            </label>

            <div className="text-xs text-slate-600 ms-auto">
              {t('Matching records:', 'السجلات المطابقة:')}{' '}
              <strong className={`font-mono ${cleanupCounts.totalSelected > 0 ? 'text-red-700' : 'text-slate-900'}`}>
                {cleanupCounts.totalSelected}
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {(
              [
                { id: 'trips', label: t('Trips Log', 'الرحلات') },
                { id: 'vouchers', label: t('Vouchers / Cash', 'أوامر الصرف') },
                { id: 'invoices', label: t('Invoices', 'الفواتير') },
                { id: 'driverPenalties', label: t('Driver Penalties', 'مخالفات السائقين') },
                { id: 'carPenalties', label: t('Car Fines', 'المخالفات المرورية') },
                { id: 'fleetIssues', label: t('Fleet Issues', 'أعطال الأسطول') },
                { id: 'customerCars', label: t('Customer Cars', 'سيارات العملاء') },
                { id: 'attendance', label: t('Attendance', 'الحضور') },
              ] as Array<{ id: DataCleanupTarget; label: string }>
            ).map((item) => (
              <label
                key={item.id}
                className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={cleanupTargets[item.id]}
                    onChange={(e) => {
                      setCleanupTargets((prev) => ({ ...prev, [item.id]: e.target.checked }));
                      setConfirmCleanup(false);
                    }}
                    className="rounded border-slate-300 text-slate-900"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">{cleanupCounts.counts[item.id]}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={exportBackupJson}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {t('Backup First (.json)', 'نسخ احتياطي أولاً (.json)')}
            </button>

            {!confirmCleanup ? (
              <button
                type="button"
                disabled={cleanupCounts.totalSelected === 0}
                onClick={() => setConfirmCleanup(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer disabled:opacity-40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t(
                  `Remove ${cleanupCounts.totalSelected} Record(s)`,
                  `حذف ${cleanupCounts.totalSelected} سجل`
                )}
              </button>
            ) : (
              <div className="inline-flex flex-wrap items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5 text-xs">
                <span className="text-red-800 font-medium">
                  {t(
                    `Delete ${cleanupCounts.totalSelected} record(s) for ${cleanupValue}?`,
                    `تأكيد حذف ${cleanupCounts.totalSelected} سجل للفترة ${cleanupValue}؟`
                  )}
                </span>
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={() => void handleRunCleanup()}
                  className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md cursor-pointer disabled:opacity-60"
                >
                  {cleanupBusy ? t('Deleting...', 'جارٍ الحذف...') : t('Confirm Delete', 'تأكيد الحذف')}
                </button>
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={() => setConfirmCleanup(false)}
                  className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md cursor-pointer"
                >
                  {t('Cancel', 'إلغاء')}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Desktop Software Updates */}
        <div className="pt-5 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-900">
                {t('Desktop Software Updates', 'تحديثات برنامج الكمبيوتر')}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {isDesktopApp
                  ? installedVersion
                    ? t(`Installed version: v${installedVersion}`, `الإصدار المثبّت: v${installedVersion}`)
                    : t(
                        'Checks online for newer versions and restarts silently in place without reinstalling.',
                        'يتحقق من التحديثات ويعيد التشغيل بصمت وتطبيق التحديث مباشرة دون إعادة تثبيت.'
                      )
                  : t(
                      'Web version is always up to date. In the Windows desktop app, updates download and restart automatically here.',
                      'نسخة الويب محدّثة دائماً. في برنامج ويندوز يتم تنزيل التحديثات وإعادة التشغيل تلقائياً من هنا.'
                    )}
              </div>
            </div>

            {isDesktopApp && (
              <div className="flex flex-wrap items-center gap-2">
                {updatePayload?.status === 'available' && (
                  <button
                    type="button"
                    disabled={startingDownload}
                    onClick={() => void downloadAndInstallUpdate()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#A17A28] hover:bg-[#B88E34] rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {startingDownload ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {t(
                      `Update & Restart${updatePayload.version ? ` (v${updatePayload.version})` : ''}`,
                      `تحديث وإعادة التشغيل${updatePayload.version ? ` (v${updatePayload.version})` : ''}`
                    )}
                  </button>
                )}
                {updatePayload?.status === 'downloaded' && (
                  <button
                    type="button"
                    onClick={() => void installUpdate()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {t('Restart & Apply', 'إعادة التشغيل والتطبيق')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={checkingUpdates || updatePayload?.status === 'downloading' || updatePayload?.status === 'installing'}
                  onClick={() => void checkForUpdates()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdates ? 'animate-spin' : ''}`} />
                  {checkingUpdates
                    ? t('Checking...', 'جارٍ التحقق...')
                    : t('Check for Updates', 'التحقق من التحديثات')}
                </button>
              </div>
            )}
          </div>

          {isDesktopApp && updatePayload && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs space-y-2">
              {updatePayload.status === 'checking' && (
                <div className="flex items-center gap-2 text-slate-700">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#A17A28]" />
                  {t('Checking GitHub Releases for a newer version...', 'جارٍ البحث عن إصدار جديد...')}
                </div>
              )}
              {updatePayload.status === 'available' && (
                <div className="text-amber-800 font-medium">
                  {t(
                    `New version v${updatePayload.version || ''} is available. Click Update & Restart — it reloads right inside this window without closing and keeps you signed in.`,
                    `يتوفر إصدار جديد v${updatePayload.version || ''}. اضغط تحديث وإعادة التشغيل ليتم التطبيق مباشرة داخل نفس النافذة دون إغلاقها ودون تسجيل خروج.`
                  )}
                </div>
              )}
              {updatePayload.status === 'downloading' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-slate-800 font-medium">
                    <span>{t('Downloading update...', 'جارٍ تنزيل التحديث...')}</span>
                    <span className="font-mono">{updatePayload.percent ?? 0}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#A17A28] transition-all duration-200"
                      style={{ width: `${Math.min(100, Math.max(2, updatePayload.percent ?? 0))}%` }}
                    />
                  </div>
                </div>
              )}
              {updatePayload.status === 'installing' && (
                <div className="flex items-center gap-2 text-emerald-700 font-medium">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {t('Applying update inside this window...', 'جارٍ تطبيق التحديث داخل هذه النافذة...')}
                </div>
              )}
              {updatePayload.status === 'downloaded' && (
                <div className="text-emerald-700 font-medium">
                  {t(
                    `Update v${updatePayload.version || ''} downloaded and ready. Click Restart & Apply.`,
                    `تم تنزيل التحديث v${updatePayload.version || ''}. اضغط إعادة التشغيل والتطبيق.`
                  )}
                </div>
              )}
              {updatePayload.status === 'not-available' && (
                <div className="flex items-center gap-2 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t('You are running the latest version.', 'أنت تستخدم أحدث إصدار حالياً.')}
                </div>
              )}
              {updatePayload.status === 'error' && (
                <div className="text-red-700">
                  {updatePayload.message || t('Update check failed.', 'تعذر التحقق من التحديثات.')}
                </div>
              )}
              {updatePayload.status === 'unconfigured' && (
                <div className="text-slate-600">
                  {t('Auto-update feed is not configured in this build.', 'مصدر التحديث غير مضبوط في هذه النسخة.')}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
