export type ExcelImportTarget =
  | 'drivers'
  | 'trips'
  | 'employees'
  | 'attendance'
  | 'vouchers'
  | 'driver-penalties'
  | 'car-penalties'
  | 'fleet-issues'
  | 'customer-cars';

export const EXCEL_IMPORT_EVENT = 'al-esnad-open-excel-import';

export function openExcelImport(target?: ExcelImportTarget): void {
  window.dispatchEvent(new CustomEvent<ExcelImportTarget | undefined>(EXCEL_IMPORT_EVENT, { detail: target }));
}
