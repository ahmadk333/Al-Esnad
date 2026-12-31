import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Car,
  Cloud,
  CloudUpload,
  FileSpreadsheet,
  FileText,
  FileWarning,
  FolderOpen,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Printer,
  Receipt,
  Route,
  Save,
  Settings,
  ShieldAlert,
  Truck,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { AttendanceView } from './components/AttendanceView';
import { AuthGate } from './components/AuthGate';
import { BrandLogo } from './components/BrandLogo';
import { CarPenaltiesView } from './components/CarPenaltiesView';
import { CustomerCarsView } from './components/CustomerCarsView';
import { DesktopUpdateBanner } from './components/DesktopUpdateBanner';
import { DocumentsView } from './components/DocumentsView';
import { DriverPenaltiesView } from './components/DriverPenaltiesView';
import { DriversView } from './components/DriversView';
import { EmployeesView } from './components/EmployeesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExcelImportModal } from './components/ExcelImportModal';
import { FinanceView } from './components/FinanceView';
import { FleetIssuesView } from './components/FleetIssuesView';
import { GlobalSearch } from './components/GlobalSearch';
import { InvoicesView } from './components/InvoicesView';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { OverviewView } from './components/OverviewView';
import { PrintDocHeader } from './components/PrintDocHeader';
import { PrintPreviewModal } from './components/PrintPreviewModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuotationsView } from './components/QuotationsView';
import { SalaryClosingView } from './components/SalaryClosingView';
import { SettingsView } from './components/SettingsView';
import { TripsView } from './components/TripsView';
import { UpdateBell } from './components/UpdateBell';
import { DesktopUpdateProvider } from './context/DesktopUpdateContext';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { useWorkspace, WorkspaceProvider } from './context/WorkspaceContext';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type { NavSection } from './types/domain';
import { applyAppearanceSettings } from './utils/branding';
import { openPrintPreview, PRINT_PREVIEW_EVENT } from './utils/printPreview';

interface NavItem {
  id: NavSection;
  labelEn: string;
  labelAr: string;
  groupId: NavGroupId;
  icon: React.ComponentType<{ className?: string }>;
}

type NavGroupId = 'workspace' | 'operations' | 'hr-finance' | 'compliance' | 'commercial' | 'system';

const NAV_GROUPS: Array<{ id: NavGroupId; labelEn: string; labelAr: string }> = [
  { id: 'workspace', labelEn: 'Workspace', labelAr: 'مساحة العمل' },
  { id: 'operations', labelEn: 'Operations', labelAr: 'العمليات' },
  { id: 'hr-finance', labelEn: 'HR & Finance', labelAr: 'الموارد والمالية' },
  { id: 'compliance', labelEn: 'Compliance', labelAr: 'المخالفات والالتزام' },
  { id: 'commercial', labelEn: 'Commercial', labelAr: 'التجاري' },
  { id: 'system', labelEn: 'System', labelAr: 'النظام' },
];

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', labelEn: 'Overview', labelAr: 'نظرة عامة', groupId: 'workspace', icon: LayoutDashboard },
  { id: 'drivers', labelEn: 'Drivers & Fleet', labelAr: 'السائقون والأسطول', groupId: 'operations', icon: Truck },
  { id: 'trips', labelEn: 'Trips Log', labelAr: 'سجل الرحلات', groupId: 'operations', icon: Route },
  { id: 'fleet-issues', labelEn: 'Fleet Issues', labelAr: 'أعطال الأسطول', groupId: 'operations', icon: AlertTriangle },
  { id: 'customer-cars', labelEn: 'Customer Cars', labelAr: 'سيارات العملاء', groupId: 'operations', icon: Car },
  { id: 'employees', labelEn: 'Employees & Payroll', labelAr: 'الموظفون والرواتب', groupId: 'hr-finance', icon: Users },
  { id: 'closing', labelEn: 'Month-End Closing', labelAr: 'إغلاق الشهر والرواتب', groupId: 'hr-finance', icon: Wallet },
  { id: 'attendance', labelEn: 'Office Attendance', labelAr: 'حضور الموظفين', groupId: 'hr-finance', icon: CalendarCheck },
  { id: 'finance', labelEn: 'Cash & Vouchers', labelAr: 'النقد وأوامر الصرف', groupId: 'hr-finance', icon: Receipt },
  { id: 'invoices', labelEn: 'Invoices', labelAr: 'الفواتير', groupId: 'hr-finance', icon: FileText },
  { id: 'driver-penalties', labelEn: 'Driver Penalties', labelAr: 'مخالفات السائقين', groupId: 'compliance', icon: ShieldAlert },
  { id: 'car-penalties', labelEn: 'Traffic Violations', labelAr: 'المخالفات المرورية', groupId: 'compliance', icon: FileWarning },
  { id: 'quotations', labelEn: 'Quotations', labelAr: 'عروض الأسعار', groupId: 'commercial', icon: FileSpreadsheet },
  { id: 'documents', labelEn: 'Documents', labelAr: 'المستندات', groupId: 'system', icon: FolderOpen },
  { id: 'settings', labelEn: 'Settings', labelAr: 'الإعدادات', groupId: 'system', icon: Settings },
];

function Shell() {
  const {
    user,
    authReady,
    settings,
    cloudSynced,
    loadingCloud,
    syncing,
    syncMessage,
    logout,
    syncPdfToCloud,
    saveAllNow,
    toast,
    dismissToast,
  } = useWorkspace();
  const { isAr, t } = useLanguage();
  const isOnline = useOnlineStatus();
  const [section, setSection] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);

  const activeNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];
  const activeGroup = NAV_GROUPS.find((g) => g.id === activeNav.groupId) ?? NAV_GROUPS[0];
  const activeNavLabel = isAr ? activeNav.labelAr : activeNav.labelEn;
  const activeGroupLabel = isAr ? activeGroup.labelAr : activeGroup.labelEn;

  useEffect(() => {
    applyAppearanceSettings(settings);
  }, [settings]);

  // Intercept Ctrl+P / Electron menu Print Page so printing always opens Print Preview first
  useEffect(() => {
    const handleOpenPreview = () => {
      if (!user) return;
      setPrintPreviewOpen(true);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        if (!user) return;
        e.preventDefault();
        setPrintPreviewOpen(true);
      }
    };

    window.addEventListener(PRINT_PREVIEW_EVENT, handleOpenPreview);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener(PRINT_PREVIEW_EVENT, handleOpenPreview);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [user]);

  const handleSelect = (id: NavSection) => {
    setSection(id);
    setMobileMenuOpen(false);
  };

  const handleLogout = async () => {
    setSection('overview');
    setMobileMenuOpen(false);
    await logout();
  };

  const toastNode = toast && (
    <div
      className={`fixed bottom-5 ${isAr ? 'left-5' : 'right-5'} z-50 px-4 py-2.5 rounded-lg border text-xs font-medium shadow-sm flex items-center gap-3 no-print ${
        toast.type === 'error'
          ? 'bg-red-50 border-red-200 text-red-800'
          : toast.type === 'info'
            ? 'bg-white border-slate-200 text-slate-800'
            : 'bg-slate-900 border-slate-800 text-white'
      }`}
    >
      <span>{toast.message}</span>
      <button
        type="button"
        onClick={dismissToast}
        className="opacity-70 hover:opacity-100 cursor-pointer"
        aria-label={t('Dismiss notification', 'إغلاق الإشعار')}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  // Never flash company data while checking the user's session
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F4] flex flex-col items-center justify-center gap-4 px-4">
        <BrandLogo logoUrl={settings.logoUrl} className="h-14 w-auto object-contain" />
        <Loader2 className="w-5 h-5 text-[#A17A28] animate-spin" />
      </div>
    );
  }

  // Require registration and sign-in before showing any dashboard or records
  if (!user) {
    return (
      <>
        <AuthGate />
        {toastNode}
      </>
    );
  }

  return (
    <div className="min-h-screen app-canvas-bg flex app-shell">
      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 ${isAr ? 'right-0' : 'left-0'} z-40 w-[252px] app-sidebar-bg text-slate-200 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 no-print ${
          mobileMenuOpen ? 'translate-x-0' : isAr ? 'translate-x-full' : '-translate-x-full'
        }`}
      >
        {/* Official Al Esnad Logo Header */}
        <div className="px-4 py-3.5 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('overview')}
            className="flex-1 bg-[#FAF8F4] rounded-lg px-3 py-2 flex items-center justify-center cursor-pointer hover:bg-white transition-colors"
            title={t('Al Esnad Transportation', 'الإسناد للنقليات')}
          >
            <BrandLogo logoUrl={settings.logoUrl} className="h-9 w-auto max-w-full object-contain" />
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-400 hover:text-white cursor-pointer"
            aria-label={t('Close menu', 'إغلاق القائمة')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.id}>
              <div className="px-3 mb-1.5 text-[11px] font-medium text-slate-400 tracking-wide">
                {isAr ? group.labelAr : group.labelEn}
              </div>
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((item) => item.groupId === group.id).map((item) => {
                  const Icon = item.icon;
                  const active = section === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-[13px] rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white/10 text-white font-medium'
                          : 'text-slate-300 hover:text-white hover:bg-white/5'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D7B35F]' : 'text-slate-400'}`} />
                      <span className="truncate">{isAr ? item.labelAr : item.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom account section */}
        <div className="p-3 border-t border-white/10 shrink-0 space-y-2">
          <div className="px-2">
            <div className="text-xs font-medium text-white truncate">{user.displayName || user.email}</div>
            <div className="text-[11px] text-slate-400 truncate font-mono">
              {settings.userIdCode ? `${t('ID', 'الرقم')}: ${settings.userIdCode} · ` : ''}
              {cloudSynced
                ? t('Synced', 'متزامن')
                : user.emailVerified
                  ? t('Offline copy', 'نسخة محلية')
                  : t('Verify email', 'تأكيد البريد')}
            </div>
          </div>
          {!cloudSynced && user.emailVerified && isOnline && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void syncPdfToCloud()}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium bg-[#A17A28] hover:bg-[#B88E34] text-white rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              {syncing ? syncMessage || t('Syncing...', 'جارٍ المزامنة...') : t('Sync to Cloud', 'مزامنة للسحابة')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs text-slate-300 hover:text-white hover:bg-white/5 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t('Sign out', 'تسجيل الخروج')}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col app-main-col">
        {/* Top bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 sm:gap-3 shrink-0 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
              aria-label={t('Open menu', 'فتح القائمة')}
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="hidden md:flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 whitespace-nowrap">{activeGroupLabel}</span>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-900 truncate whitespace-nowrap">{activeNavLabel}</span>
            </div>
          </div>

          <GlobalSearch onNavigate={handleSelect} />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <LanguageSwitcher variant="light" />
            <button
              type="button"
              disabled={syncing}
              onClick={() => void saveAllNow()}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium text-white app-accent-bg hover:opacity-90 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
              title={t('Save data offline & online now', 'حفظ البيانات محلياً وسحابياً الآن')}
            >
              {syncing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{t('Save', 'حفظ')}</span>
            </button>
            <button
              type="button"
              onClick={openPrintPreview}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              title={t('Preview & print current page', 'معاينة وطباعة الصفحة الحالية')}
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('Print', 'طباعة')}</span>
            </button>
            <PWAInstallButton variant="compact" />
            <UpdateBell onOpenSettings={() => handleSelect('settings')} />
            {cloudSynced && isOnline && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-emerald-700 whitespace-nowrap">
                <Cloud className="w-3.5 h-3.5" />
                {t('Synced', 'متزامن')}
              </span>
            )}
          </div>
        </header>

        {/* Unverified email banner */}
        {user && !user.emailVerified && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900 flex items-center justify-between gap-3 no-print">
            <span>
              {t(
                `Please verify your email (${user.email}) to turn on cloud sync. You can keep working offline in the meantime.`,
                `يرجى تأكيد بريدك الإلكتروني (${user.email}) لتفعيل المزامنة السحابية. يمكنك مواصلة العمل بدون إنترنت.`
              )}
            </span>
            <button
              type="button"
              onClick={() => handleSelect('settings')}
              className="font-semibold underline whitespace-nowrap cursor-pointer"
            >
              {t('Open Settings', 'فتح الإعدادات')}
            </button>
          </div>
        )}

        {/* Sync progress banner if loading or syncing */}
        {(loadingCloud || syncing) && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2 text-xs text-amber-900 flex items-center justify-between no-print">
            <span>
              {loadingCloud
                ? t('Loading cloud records...', 'جارٍ تحميل السجلات من السحابة...')
                : syncMessage || t('Syncing records to Firestore...', 'جارٍ مزامنة السجلات...')}
            </span>
          </div>
        )}

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <PrintDocHeader title={activeNavLabel} />
          {section === 'overview' && <OverviewView onNavigate={handleSelect} />}
          {section === 'drivers' && <DriversView />}
          {section === 'trips' && <TripsView />}
          {section === 'employees' && <EmployeesView />}
          {section === 'closing' && <SalaryClosingView />}
          {section === 'attendance' && <AttendanceView />}
          {section === 'finance' && <FinanceView />}
          {section === 'invoices' && <InvoicesView />}
          {section === 'driver-penalties' && <DriverPenaltiesView />}
          {section === 'car-penalties' && <CarPenaltiesView />}
          {section === 'fleet-issues' && <FleetIssuesView />}
          {section === 'customer-cars' && <CustomerCarsView />}
          {section === 'quotations' && <QuotationsView />}
          {section === 'documents' && <DocumentsView />}
          {section === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Offline indicator */}
      {!isOnline && (
        <div
          className={`fixed bottom-5 ${isAr ? 'right-5' : 'left-5'} z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg no-print`}
        >
          <WifiOff className="w-3.5 h-3.5" />
          {t('Offline Mode — changes saved on this device', 'وضع بدون إنترنت — يتم حفظ التغييرات على هذا الجهاز')}
        </div>
      )}

      {/* Print Preview Modal */}
      <PrintPreviewModal
        open={printPreviewOpen}
        title={activeNavLabel}
        onClose={() => setPrintPreviewOpen(false)}
      />

      {/* Excel / Word / PDF Smart Import Modal */}
      <ExcelImportModal />

      {/* Active update download/restart indicator (signed-in only) */}
      <DesktopUpdateBanner />

      {/* Toast notification */}
      {toastNode}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <DesktopUpdateProvider>
          <WorkspaceProvider>
            <Shell />
          </WorkspaceProvider>
        </DesktopUpdateProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
