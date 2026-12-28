export const PRINT_PREVIEW_EVENT = 'al-esnad-open-print-preview';

export function openPrintPreview(): void {
  window.dispatchEvent(new CustomEvent(PRINT_PREVIEW_EVENT));
}
