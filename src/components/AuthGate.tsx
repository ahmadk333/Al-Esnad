import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
  WifiOff,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { BrandLogo } from './BrandLogo';
import { LanguageSwitcher } from './LanguageSwitcher';
import { PWAInstallButton } from './PWAInstallButton';

export function AuthGate() {
  const { loginWithEmail, registerWithEmail, sendPasswordReset, signIn, settings } = useWorkspace();
  const { isAr, t } = useLanguage();
  const isOnline = useOnlineStatus();

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [userIdCode, setUserIdCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [registeredNotice, setRegisteredNotice] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const switchMode = (next: 'login' | 'register' | 'reset') => {
    setMode(next);
    setError('');
    setResetSent(false);
    if (next !== 'login') {
      setRegisteredNotice(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
        setPassword('');
      } else if (mode === 'register') {
        if (!name.trim()) {
          setError(t('Please enter your full name.', 'يرجى إدخال الاسم الكامل.'));
          return;
        }
        if (password.length < 6) {
          setError(t('Password must be at least 6 characters.', 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.'));
          return;
        }
        if (password !== confirmPassword) {
          setError(t('Passwords do not match.', 'كلمتا المرور غير متطابقتين.'));
          return;
        }
        await registerWithEmail(name, email, password, userIdCode);
        setPassword('');
        setConfirmPassword('');
        setRegisteredNotice(true);
        setMode('login');
      } else {
        await sendPasswordReset(email);
        setResetSent(true);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('Something went wrong. Please try again.', 'حدث خطأ ما. يرجى المحاولة مرة أخرى.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F5F6F8] flex flex-col lg:flex-row">
      {/* Brand Panel (compact top header on mobile, full side panel on desktop) */}
      <aside className="lg:w-[44%] xl:w-[42%] app-sidebar-bg text-slate-100 px-5 py-4 lg:px-14 lg:py-14 flex flex-row lg:flex-col items-center lg:items-start justify-between shrink-0 border-b lg:border-b-0 lg:border-e border-white/10">
        <div className="flex items-center gap-3 lg:block min-w-0">
          <div className="inline-flex items-center bg-[#FAF8F4] rounded-lg lg:rounded-xl px-3 py-1.5 lg:px-5 lg:py-3 shadow-xs shrink-0">
            <BrandLogo logoUrl={settings.logoUrl} className="h-7 lg:h-11 w-auto max-w-[140px] lg:max-w-[220px] object-contain" />
          </div>

          <div className="lg:hidden min-w-0">
            <h1 className="text-sm font-semibold tracking-tight text-white leading-tight truncate">
              {t('Al Esnad Transportation', 'الإسناد للنقليات')}
            </h1>
            <p className="text-xs text-[#D7B35F] leading-tight truncate font-arabic">
              {isAr ? settings.companyNameEn : settings.companyNameAr}
            </p>
          </div>

          <div className="hidden lg:block mt-14 max-w-md">
            <div className="h-0.5 w-12 bg-[#C4962E] mb-6" />
            <h1 className="text-[28px] font-semibold tracking-tight text-white leading-snug">
              {t('Al Esnad Transportation', 'الإسناد للنقليات')}
            </h1>
            <p className="text-base text-[#D7B35F] mt-1 font-medium font-arabic">
              {isAr ? settings.companyNameEn : settings.companyNameAr}
            </p>
            <p className="mt-5 text-sm text-slate-300 leading-relaxed">
              {t(
                'Private operations portal for fleet dispatch, staff payroll, vouchers, invoices, and compliance records. Sign in with an authorized account to access the workspace.',
                'بوابة تشغيلية خاصة لإدارة الأسطول والرحلات والرواتب وأوامر الصرف والفواتير والمخالفات. يرجى تسجيل الدخول بحساب معتمد للوصول إلى النظام.'
              )}
            </p>
          </div>
        </div>

        <div className="lg:hidden shrink-0">
          <LanguageSwitcher variant="dark" />
        </div>

        <div className="hidden lg:block mt-12 pt-8 border-t border-white/10 space-y-3 max-w-md">
          <div className="flex items-start gap-3 text-xs text-slate-300">
            <ShieldCheck className="w-4 h-4 text-[#D7B35F] shrink-0 mt-0.5" />
            <span>
              {t(
                'Company records remain locked until you register and sign in.',
                'تبقى بيانات الشركة محمية حتى تقوم بالتسجيل وتسجيل الدخول.'
              )}
            </span>
          </div>
          <div className="flex items-start gap-3 text-xs text-slate-300">
            <Lock className="w-4 h-4 text-[#D7B35F] shrink-0 mt-0.5" />
            <span>
              {t(
                'Cloud-synced records are scoped to verified account owners.',
                'السجلات المتزامنة سحابياً مخصصة فقط لأصحاب الحسابات المؤكدة.'
              )}
            </span>
          </div>
          <div className="flex items-center gap-3 pt-2">
            <PWAInstallButton variant="compact" />
          </div>
        </div>
      </aside>

      {/* Right Authentication Form Panel */}
      <main className="flex-1 flex flex-col justify-start lg:justify-center items-center px-4 py-5 sm:px-8 sm:py-8 lg:px-14 lg:py-10 relative">
        <div className={`hidden lg:block absolute top-6 ${isAr ? 'left-8' : 'right-8'}`}>
          <LanguageSwitcher variant="light" />
        </div>

        <div className="w-full max-w-[440px]">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-6 pt-6 pb-5 border-b border-slate-100">
              <h2 className="text-lg font-semibold text-slate-900">
                {mode === 'login'
                  ? t('Sign in to workspace', 'تسجيل الدخول إلى النظام')
                  : mode === 'register'
                    ? t('Create staff account', 'إنشاء حساب موظف')
                    : t('Reset password', 'إعادة تعيين كلمة المرور')}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {mode === 'login'
                  ? t(
                      'Enter your email and password to open the Al Esnad dashboard.',
                      'أدخل بريدك الإلكتروني وكلمة المرور لفتح لوحة تحكم الإسناد.'
                    )
                  : mode === 'register'
                    ? t(
                        'Register first, then sign in on the next step to access the dashboard.',
                        'سجّل حسابك أولاً ثم قم بتسجيل الدخول للوصول إلى لوحة التحكم.'
                      )
                    : t(
                        'Enter your email address to receive a secure password reset link.',
                        'أدخل بريدك الإلكتروني لاستلام رابط إعادة تعيين كلمة المرور.'
                      )}
              </p>
            </div>

            <div className="p-6 space-y-4">
              {/* Tabs */}
              {mode !== 'reset' && (
                <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className={`py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('Sign In', 'تسجيل الدخول')}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('register')}
                    className={`py-2 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                      mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('Register', 'تسجيل حساب')}
                  </button>
                </div>
              )}

              {/* Offline warning */}
              {!isOnline && (
                <div className="flex items-start gap-2.5 px-3 py-2.5 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg">
                  <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {t(
                      'You appear to be offline. Connect to the internet to register or sign in for the first time.',
                      'يبدو أنك غير متصل بالإنترنت. اتصل بالإنترنت للتسجيل أو تسجيل الدخول لأول مرة.'
                    )}
                  </span>
                </div>
              )}

              {/* Post-registration confirmation banner */}
              {registeredNotice && mode === 'login' && (
                <div className="flex items-start gap-2.5 px-3 py-2.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    {t(
                      'Account registered successfully. Please sign in with your email and password below to open the dashboard. A verification link has also been sent to your inbox for cloud sync.',
                      'تم تسجيل الحساب بنجاح. يرجى تسجيل الدخول أدناه لفتح لوحة التحكم. كما تم إرسال رابط تأكيد إلى بريدك الإلكتروني للمزامنة السحابية.'
                    )}
                  </span>
                </div>
              )}

              {/* Error banner */}
              {error && (
                <div className="px-3 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {error}
                </div>
              )}

              {/* Reset sent banner */}
              {resetSent && mode === 'reset' && (
                <div className="px-3 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                  {t(
                    'Reset link sent. Check your inbox and spam folder.',
                    'تم إرسال رابط إعادة التعيين. تحقق من بريدك الوارد ومجلد الرسائل غير المرغوب فيها.'
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-medium text-slate-700">{t('Full Name *', 'الاسم الكامل *')}</span>
                      <div className="relative mt-1">
                        <UserIcon className={`w-3.5 h-3.5 text-slate-400 absolute ${isAr ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2`} />
                        <input
                          required
                          type="text"
                          autoComplete="name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder={t('Full name', 'الاسم الكامل')}
                          className={`w-full ${isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'} py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500`}
                        />
                      </div>
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-slate-700">{t('Staff ID', 'الرقم الوظيفي')}</span>
                      <input
                        type="text"
                        value={userIdCode}
                        onChange={(e) => setUserIdCode(e.target.value)}
                        placeholder="ID-001"
                        className="mt-1 w-full px-3 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                      />
                    </label>
                  </div>
                )}

                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('Email Address *', 'البريد الإلكتروني *')}</span>
                  <div className="relative mt-1">
                    <Mail className={`w-3.5 h-3.5 text-slate-400 absolute ${isAr ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2`} />
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className={`w-full ${isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'} py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500`}
                    />
                  </div>
                </label>

                {mode !== 'reset' && (
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">{t('Password *', 'كلمة المرور *')}</span>
                    <div className="relative mt-1">
                      <Lock className={`w-3.5 h-3.5 text-slate-400 absolute ${isAr ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2`} />
                      <input
                        required
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={
                          mode === 'register'
                            ? t('Minimum 6 characters', '6 أحرف على الأقل')
                            : t('Enter password', 'أدخل كلمة المرور')
                        }
                        className="w-full pl-9 pr-9 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className={`p-1 text-slate-400 hover:text-slate-700 absolute ${isAr ? 'left-2' : 'right-2'} top-1/2 -translate-y-1/2 cursor-pointer`}
                        aria-label={t('Toggle password visibility', 'إظهار أو إخفاء كلمة المرور')}
                      >
                        {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </label>
                )}

                {mode === 'register' && (
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">{t('Confirm Password *', 'تأكيد كلمة المرور *')}</span>
                    <div className="relative mt-1">
                      <KeyRound className={`w-3.5 h-3.5 text-slate-400 absolute ${isAr ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2`} />
                      <input
                        required
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder={t('Re-enter password', 'أعد إدخال كلمة المرور')}
                        className={`w-full ${isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'} py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-slate-500`}
                      />
                    </div>
                  </label>
                )}

                {mode === 'login' && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      className="text-xs app-accent-text hover:underline cursor-pointer"
                    >
                      {t('Forgot password?', 'هل نسيت كلمة المرور؟')}
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#1E2430] hover:bg-slate-800 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                >
                  {busy
                    ? t('Please wait...', 'يرجى الانتظار...')
                    : mode === 'login'
                      ? t('Sign In', 'تسجيل الدخول')
                      : mode === 'register'
                        ? t('Register Account', 'تسجيل الحساب')
                        : t('Send Reset Link', 'إرسال رابط الاستعادة')}
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {t('Back to Sign In', 'العودة لتسجيل الدخول')}
                  </button>
                )}
              </form>

              {mode !== 'reset' && (
                <>
                  <div className="relative flex items-center py-1">
                    <div className="flex-1 border-t border-slate-200" />
                    <span className="px-3 text-[11px] text-slate-400">{t('or', 'أو')}</span>
                    <div className="flex-1 border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    onClick={() => void signIn()}
                    className="w-full py-2.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    {t('Continue with Google', 'المتابعة باستخدام Google')}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center lg:hidden">
            <PWAInstallButton variant="compact" />
          </div>

          <p className="mt-5 text-[11px] text-center text-slate-400">
            {t('Protected portal', 'بوابة محمية')} &middot; {isAr ? settings.companyNameAr : settings.companyNameEn}
          </p>
        </div>
      </main>
    </div>
  );
}
