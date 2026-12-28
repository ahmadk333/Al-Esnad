import { Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

interface LanguageSwitcherProps {
  variant?: 'light' | 'dark';
}

export function LanguageSwitcher({ variant = 'light' }: LanguageSwitcherProps) {
  const { isAr, setLang } = useLanguage();

  const wrapperClass =
    variant === 'dark'
      ? 'inline-flex items-center p-0.5 rounded-lg bg-white/10 border border-white/15 shrink-0 no-print'
      : 'inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 shrink-0 no-print';

  const activeClass =
    variant === 'dark'
      ? 'bg-white text-slate-900 shadow-xs'
      : 'bg-white text-slate-900 shadow-xs';

  const inactiveClass =
    variant === 'dark'
      ? 'text-slate-200 hover:text-white'
      : 'text-slate-600 hover:text-slate-900';

  return (
    <div className={wrapperClass} role="group" aria-label="Language switcher">
      <Globe
        className={`w-3.5 h-3.5 mx-1.5 hidden sm:block ${variant === 'dark' ? 'text-[#D7B35F]' : 'text-slate-400'}`}
      />
      <button
        type="button"
        onClick={() => setLang('en')}
        aria-pressed={!isAr}
        className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          !isAr ? activeClass : inactiveClass
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang('ar')}
        aria-pressed={isAr}
        className={`px-2 py-1 text-[11px] font-semibold font-arabic rounded-md transition-colors cursor-pointer whitespace-nowrap ${
          isAr ? activeClass : inactiveClass
        }`}
      >
        العربية
      </button>
    </div>
  );
}
