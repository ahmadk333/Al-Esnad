import { useEffect, useRef, useState } from 'react';
import { FileDown, Loader2, Minus, Plus, Printer, RotateCw, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { applyAppearanceSettings } from '../utils/branding';

type PaperOption = 'A4' | 'Letter';
type OrientationOption = 'portrait' | 'landscape';

const MM_TO_PX = 3.7795275591;

const PAPER_DIMS_MM: Record<PaperOption, { width: number; height: number }> = {
  A4: { width: 210, height: 297 },
  Letter: { width: 215.9, height: 279.4 },
};

const ZOOM_STEPS = [50, 65, 75, 90, 100, 115, 125, 150];

interface PrintPreviewModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
}

function updatePrintPageRule(paper: PaperOption, orientation: OrientationOption): void {
  const sizeToken = paper === 'Letter' ? 'letter' : 'A4';
  let styleEl = document.getElementById('esnad-print-page-size') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'esnad-print-page-size';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: ${sizeToken} ${orientation}; margin: 10mm 12mm; } }`;
}

export function PrintPreviewModal({ open, title, onClose }: PrintPreviewModalProps) {
  const { settings, showToast } = useWorkspace();
  const { t, isAr } = useLanguage();
  const [paper, setPaper] = useState<PaperOption>(settings.paperSize === 'Letter' ? 'Letter' : 'A4');
  const [orientation, setOrientation] = useState<OrientationOption>('portrait');
  const [zoom, setZoom] = useState<number>(85);
  const [savingPdf, setSavingPdf] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [sheetHeightPx, setSheetHeightPx] = useState<number>(0);

  // Sync default paper size from Settings whenever preview opens
  useEffect(() => {
    if (!open) return;
    setPaper(settings.paperSize === 'Letter' ? 'Letter' : 'A4');
  }, [open, settings.paperSize]);

  // Apply chosen page size & orientation to the browser @page rule while preview is open
  useEffect(() => {
    if (!open) return;
    updatePrintPageRule(paper, orientation);
    return () => {
      applyAppearanceSettings(settings);
    };
  }, [open, paper, orientation, settings]);

  // Clone either the open document modal (payslip/voucher/invoice) or the active page <main>
  useEffect(() => {
    if (!open || !contentRef.current) return;
    const modalSheet = document.body.classList.contains('printing-modal')
      ? document.querySelector<HTMLElement>('.print-modal-root .print-sheet')
      : null;
    const sourceEl = modalSheet ?? document.querySelector<HTMLElement>('main');
    if (!sourceEl) return;

    const clone = sourceEl.cloneNode(true) as HTMLElement;
    clone.className = 'w-full max-w-none p-0 m-0 bg-white text-slate-900';
    clone.style.padding = '0';
    clone.style.margin = '0';
    clone.style.maxWidth = '100%';
    clone.style.maxHeight = 'none';
    clone.style.width = '100%';
    clone.style.overflow = 'visible';
    clone.style.border = 'none';
    clone.style.boxShadow = 'none';
    clone.style.background = '#ffffff';

    clone.querySelectorAll('script').forEach((el) => el.remove());
    clone.querySelectorAll('.no-print').forEach((el) => el.remove());
    if (!modalSheet) {
      // Keep only the active document when previewing a normal page
      clone.querySelectorAll('.print-modal-root').forEach((el) => el.remove());
    }

    clone.querySelectorAll<HTMLElement>('.print-only').forEach((el) => {
      el.style.display = 'block';
    });

    clone.querySelectorAll<HTMLElement>('.overflow-x-auto, .overflow-y-auto, .overflow-hidden').forEach((el) => {
      el.style.overflow = 'visible';
      el.style.maxHeight = 'none';
    });

    clone.querySelectorAll<HTMLElement>('table').forEach((tbl) => {
      tbl.style.width = '100%';
      tbl.style.borderCollapse = 'collapse';
      tbl.style.fontSize = '11px';
    });

    clone.querySelectorAll<HTMLElement>('input, select, textarea, button').forEach((ctrl) => {
      ctrl.setAttribute('tabindex', '-1');
      ctrl.style.pointerEvents = 'none';
    });

    contentRef.current.replaceChildren(clone);

    const measure = () => {
      if (sheetRef.current) {
        setSheetHeightPx(sheetRef.current.scrollHeight);
      }
    };
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [open, paper, orientation]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const baseDims = PAPER_DIMS_MM[paper];
  const widthMm = orientation === 'landscape' ? baseDims.height : baseDims.width;
  const heightMm = orientation === 'landscape' ? baseDims.width : baseDims.height;
  const widthPx = Math.round(widthMm * MM_TO_PX);
  const minHeightPx = Math.round(heightMm * MM_TO_PX);
  const scale = zoom / 100;
  const effectiveHeightPx = Math.max(sheetHeightPx, minHeightPx);
  const canNativeSavePdf = Boolean(window.alEsnadDesktop?.isDesktopApp && window.alEsnadDesktop.savePdf);

  const handleZoomOut = () => {
    const prev = [...ZOOM_STEPS].reverse().find((z) => z < zoom);
    setZoom(prev ?? Math.max(50, zoom - 10));
  };

  const handleZoomIn = () => {
    const next = ZOOM_STEPS.find((z) => z > zoom);
    setZoom(next ?? Math.min(150, zoom + 10));
  };

  const handlePrintNow = () => {
    updatePrintPageRule(paper, orientation);
    window.focus();
    window.print();
  };

  const handleSavePdf = async () => {
    if (!window.alEsnadDesktop?.savePdf) {
      handlePrintNow();
      return;
    }
    setSavingPdf(true);
    updatePrintPageRule(paper, orientation);
    try {
      const result = await window.alEsnadDesktop.savePdf({
        title,
        paperSize: paper,
        landscape: orientation === 'landscape',
      });
      if (result.ok) {
        showToast(t('PDF saved with full colors.', 'تم حفظ ملف PDF بجميع الألوان.'));
      } else if (!result.cancelled) {
        showToast(result.error || t('Could not save PDF.', 'تعذر حفظ ملف PDF.'), 'error');
      }
    } finally {
      setSavingPdf(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-slate-900/75 backdrop-blur-[1px] flex flex-col no-print"
      role="dialog"
      aria-modal="true"
      aria-label={t('Print Preview', 'معاينة الطباعة')}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Preview Toolbar */}
      <div className="bg-[#1E2430] text-white border-b border-white/10 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Printer className="w-4 h-4 text-[#D7B35F] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold truncate">
              {t('Print Preview', 'معاينة الطباعة')} — {title}
            </div>
            <div className="text-[11px] text-slate-400 hidden sm:block">
              {t(
                'Colors are preserved automatically when printing or saving as PDF',
                'يتم الحفاظ على الألوان تلقائياً عند الطباعة أو الحفظ كملف PDF'
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Paper size */}
          <select
            value={paper}
            onChange={(e) => setPaper(e.target.value as PaperOption)}
            aria-label={t('Paper size', 'حجم الورق')}
            className="px-2 py-1.5 text-xs bg-slate-800 border border-white/15 rounded-lg text-white focus:outline-none focus:border-[#D7B35F] cursor-pointer"
          >
            <option value="A4">A4</option>
            <option value="Letter">Letter</option>
          </select>

          {/* Orientation */}
          <button
            type="button"
            onClick={() => setOrientation((prev) => (prev === 'portrait' ? 'landscape' : 'portrait'))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-lg text-white cursor-pointer whitespace-nowrap"
            title={t('Switch orientation', 'تبديل الاتجاه')}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>
              {orientation === 'portrait'
                ? t('Portrait', 'عمودي')
                : t('Landscape', 'أفقي')}
            </span>
          </button>

          {/* Zoom */}
          <div className="inline-flex items-center bg-slate-800 border border-white/15 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={handleZoomOut}
              disabled={zoom <= 50}
              className="px-2 py-1.5 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              aria-label={t('Zoom out', 'تصغير')}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums min-w-[44px] text-center">{zoom}%</span>
            <button
              type="button"
              onClick={handleZoomIn}
              disabled={zoom >= 150}
              className="px-2 py-1.5 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
              aria-label={t('Zoom in', 'تكبير')}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Native Save PDF (full color guaranteed in Windows EXE) */}
          {canNativeSavePdf && (
            <button
              type="button"
              disabled={savingPdf}
              onClick={() => void handleSavePdf()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              {savingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
              {t('Save PDF', 'حفظ PDF')}
            </button>
          )}

          {/* Print Now */}
          <button
            type="button"
            onClick={handlePrintNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#A17A28] hover:bg-[#B88E34] text-white rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('Print Now', 'طباعة الآن')}
          </button>

          {/* Close */}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-200 hover:text-white bg-white/10 hover:bg-white/15 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('Close', 'إغلاق')}</span>
          </button>
        </div>
      </div>

      {/* Scrollable paper stage */}
      <div
        className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          style={{
            width: `${Math.round(widthPx * scale)}px`,
            height: `${Math.round(effectiveHeightPx * scale)}px`,
          }}
          className="shrink-0 relative"
        >
          <div
            ref={sheetRef}
            dir={isAr ? 'rtl' : 'ltr'}
            style={{
              width: `${widthPx}px`,
              minHeight: `${minHeightPx}px`,
              padding: '10mm 12mm',
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              printColorAdjust: 'exact',
              WebkitPrintColorAdjust: 'exact',
            }}
            className="bg-white text-slate-900 shadow-2xl rounded-xs border border-slate-200 overflow-hidden"
          >
            <div ref={contentRef} />
          </div>
        </div>
      </div>
    </div>
  );
}
