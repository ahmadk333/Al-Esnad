import type { CompanySettings, FontFamilyOption, FontSizeOption } from '../types/domain';

const LEGACY_DEFAULT_LOGO_URL = '/assets/aistudio/Al_Esnad_logo_HD_transparent_95c5add3.png';
export const DEFAULT_LOGO_URL = '/assets/al-esnad-logo.png';

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyNameEn: 'AL ESNAD FOR TRANSPORTATION CO. LTD',
  companyNameAr: 'شركة الإسناد للنقليات المحدودة',
  headOffice: 'Jeddah',
  crNo: '',
  vatNo: '',
  address: 'Jeddah, Kingdom of Saudi Arabia',
  phone: '',
  email: 'ahmadkhan.official333@gmail.com',
  bankName: '',
  iban: '',
  logoUrl: DEFAULT_LOGO_URL,
  userIdCode: 'EMP-001',
  themeAccent: '#A17A28',
  pageBgColor: '#F8FAFC',
  sidebarColor: '#1E2430',
  fontSize: 'md',
  fontFamily: 'default',
  tableDensity: 'comfortable',
  paperSize: 'A4',
};

export const ACCENT_PRESETS = [
  { label: 'Antique Gold', value: '#A17A28' },
  { label: 'Executive Navy', value: '#1E3A5F' },
  { label: 'Emerald', value: '#0F766E' },
  { label: 'Burgundy', value: '#7F1D1D' },
  { label: 'Royal Slate', value: '#334155' },
  { label: 'Bronze', value: '#854D0E' },
];

export const PAGE_BG_PRESETS = [
  { label: 'Soft Slate', value: '#F8FAFC' },
  { label: 'Warm Ivory', value: '#FAF8F4' },
  { label: 'Crisp White', value: '#FFFFFF' },
  { label: 'Cool Mist', value: '#F1F5F9' },
  { label: 'Sand Tint', value: '#F7F3EB' },
];

export const SIDEBAR_PRESETS = [
  { label: 'Charcoal', value: '#1E2430' },
  { label: 'Deep Navy', value: '#0F1F38' },
  { label: 'Forest', value: '#142B24' },
  { label: 'Espresso', value: '#2C221E' },
  { label: 'Obsidian', value: '#111827' },
];

export const FONT_SIZE_PX: Record<FontSizeOption, string> = {
  sm: '14px',
  md: '16px',
  lg: '17.5px',
  xl: '19px',
};

export const FONT_FAMILY_CSS: Record<FontFamilyOption, string> = {
  default: '"Plus Jakarta Sans", "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif',
  arabic: '"IBM Plex Sans Arabic", "Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
  system: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  serif: 'Georgia, Cambria, "Times New Roman", "IBM Plex Sans Arabic", serif',
};

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isSafeHexColor(val: string | undefined | null): val is string {
  return Boolean(val && HEX_COLOR_RE.test(val.trim()));
}

export function isSafeLogoUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed === DEFAULT_LOGO_URL) return true;
  if (trimmed.startsWith('/assets/') && !trimmed.includes('..')) return true;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return true;
  if (trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
  return false;
}

export function resolveLogoUrl(url: string | undefined | null): string {
  if (!isSafeLogoUrl(url)) return DEFAULT_LOGO_URL;
  const trimmed = (url as string).trim();
  return trimmed === LEGACY_DEFAULT_LOGO_URL ? DEFAULT_LOGO_URL : trimmed;
}

export function applyAppearanceSettings(settings: CompanySettings): void {
  const root = document.documentElement;
  const accent = isSafeHexColor(settings.themeAccent) ? settings.themeAccent : DEFAULT_COMPANY_SETTINGS.themeAccent!;
  const bg = isSafeHexColor(settings.pageBgColor) ? settings.pageBgColor : DEFAULT_COMPANY_SETTINGS.pageBgColor!;
  const sidebar = isSafeHexColor(settings.sidebarColor) ? settings.sidebarColor : DEFAULT_COMPANY_SETTINGS.sidebarColor!;
  const fontSize: FontSizeOption = settings.fontSize && settings.fontSize in FONT_SIZE_PX ? settings.fontSize : 'md';
  const fontFamily: FontFamilyOption = settings.fontFamily && settings.fontFamily in FONT_FAMILY_CSS ? settings.fontFamily : 'default';
  const density = settings.tableDensity === 'compact' ? 'compact' : 'comfortable';
  const paper = settings.paperSize === 'Letter' ? 'letter' : 'A4';

  root.style.setProperty('--app-accent', accent);
  root.style.setProperty('--app-bg', bg);
  root.style.setProperty('--app-sidebar', sidebar);
  root.style.setProperty('--app-font-family', FONT_FAMILY_CSS[fontFamily]);
  root.style.fontSize = FONT_SIZE_PX[fontSize];
  root.dataset.density = density;

  // Dynamic @page size rule for print dialogs
  let styleEl = document.getElementById('esnad-print-page-size') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'esnad-print-page-size';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: ${paper}; margin: 10mm 12mm; } }`;
}
