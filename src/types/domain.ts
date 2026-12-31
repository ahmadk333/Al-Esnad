export type DriverStatus = 'Current' | 'Left' | 'Fired';
export type TripStatus = 'Scheduled' | 'In Transit' | 'Completed' | 'Cancelled';
export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'Cheque';
export type VoucherSource = 'Exchange Order' | 'Monthly Cash';
export type DriverPenaltyStatus = 'Outstanding' | 'Deducted' | 'Waived';
export type CarPenaltyStatus = 'Unpaid' | 'Paid' | 'Disputed';
export type FleetIssueStatus = 'Open' | 'Resolved';
export type CustomerCarStatus = 'Present Here' | 'Delivered';
export type AttendanceCode = '' | 'P' | 'A' | 'L' | 'S' | 'H' | 'W';

export type InvoiceStatus = 'Draft' | 'Sent' | 'Paid' | 'Overdue';

export type NavSection =
  | 'overview'
  | 'drivers'
  | 'trips'
  | 'employees'
  | 'closing'
  | 'attendance'
  | 'finance'
  | 'invoices'
  | 'driver-penalties'
  | 'car-penalties'
  | 'fleet-issues'
  | 'customer-cars'
  | 'quotations'
  | 'documents'
  | 'settings';

export interface WorkspaceDoc {
  id: string;
  ownerId: string;
  companyNameEn: string;
  companyNameAr: string;
  headOffice: string;
  seededFromPdf: boolean;
}

export interface Driver {
  id: string;
  driverNo?: string;
  nameEn: string;
  nameAr?: string;
  iqamaNo?: string;
  mobile?: string;
  carType?: string;
  plateNo?: string;
  plateAr?: string;
  branch: string;
  joiningDate?: string;
  leftDate?: string;
  status: DriverStatus;
  basicSalary?: number;
  allowances?: number;
  tripBonus?: number;
  advance?: number;
  deductions?: number;
  notes?: string;
}

export interface Trip {
  id: string;
  tripNo?: string;
  driverId: string;
  driverName: string;
  departureDate?: string;
  deliveryDate?: string;
  origin: string;
  destination: string;
  cargo?: string;
  status: TripStatus;
  notes?: string;
}

export interface Employee {
  id: string;
  serialNo?: number;
  nameEn: string;
  nameAr?: string;
  designationEn: string;
  designationAr?: string;
  iqamaNo?: string;
  mobile?: string;
  dateOfBirth?: string;
  joiningDate?: string;
  branch: string;
  basicSalary: number;
  allowances: number;
  deductions: number;
  notes?: string;
}

export interface AttendanceSheet {
  id: string;
  monthKey: string; // YYYY-MM
  records: Record<string, Record<string, AttendanceCode>>; // employeeId -> { "1": "P", ... }
}

export interface Voucher {
  id: string;
  voucherNo: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  paidToEn: string;
  paidToAr?: string;
  descriptionEn: string;
  descriptionAr?: string;
  invoiceNo?: string;
  paymentMethod: PaymentMethod;
  amount: number;
  preparedBy?: string;
  source: VoucherSource;
  notes?: string;
}

export interface DriverPenalty {
  id: string;
  driverId: string;
  driverName: string;
  date: string;
  time?: string;
  penaltyType: string;
  remarks?: string;
  amount: number;
  status: DriverPenaltyStatus;
}

export interface CarPenalty {
  id: string;
  batchDate: string; // e.g. 2026-11-26 or 2026-12-10
  serialNo?: number;
  mark?: string; // رأس / راس تريلا / وانيت بيك
  plateNo: string;
  amount: number;
  date?: string;
  time?: string;
  city?: string;
  violationNo?: string;
  remarks?: string;
  status: CarPenaltyStatus;
}

export interface FleetIssue {
  id: string;
  date: string;
  company: string;
  carType?: string;
  plateNo: string;
  issue: string;
  penaltyAmount: number;
  status: FleetIssueStatus;
}

export interface CustomerCar {
  id: string;
  serialNo?: number;
  listDate?: string;
  vehicleType?: string;
  make: string;
  plateNo: string;
  origin?: string;
  destination?: string;
  status: CustomerCarStatus;
  dateReceived?: string;
  dateDelivered?: string;
  notes?: string;
}

export interface QuotationItem {
  id: string;
  serialNo: number;
  vehicleType: string;
  make: string;
  plateNo: string;
  origin?: string;
  destination?: string;
  rate: number;
}

export interface Quotation {
  id: string;
  quoteDate: string;
  refNo?: string;
  customerName: string;
  addressedTo?: string;
  branch: string;
  unitRate: number;
  notes?: string;
  items: QuotationItem[];
}

export interface InvoiceItem {
  id: string;
  description: string;
  plateOrRoute?: string;
  quantity: number;
  unitPrice: number;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  issueDate: string;
  dueDate?: string;
  customerName: string;
  customerVatNo?: string;
  customerAddress?: string;
  poRef?: string;
  branch: string;
  vatEnabled: boolean;
  vatRate: number; // e.g. 15
  discount: number;
  status: InvoiceStatus;
  paymentMethod?: PaymentMethod;
  notes?: string;
  items: InvoiceItem[];
}

export type FontSizeOption = 'sm' | 'md' | 'lg' | 'xl';
export type FontFamilyOption = 'default' | 'arabic' | 'system' | 'serif';
export type TableDensityOption = 'comfortable' | 'compact';
export type PaperSizeOption = 'A4' | 'Letter';

export interface CompanySettings {
  companyNameEn: string;
  companyNameAr: string;
  headOffice: string;
  crNo: string;
  vatNo: string;
  address: string;
  phone: string;
  email: string;
  bankName: string;
  iban: string;
  logoUrl: string;
  userIdCode: string;
  themeAccent?: string;
  pageBgColor?: string;
  sidebarColor?: string;
  fontSize?: FontSizeOption;
  fontFamily?: FontFamilyOption;
  tableDensity?: TableDensityOption;
  paperSize?: PaperSizeOption;
}

