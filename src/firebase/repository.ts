import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AttendanceSheet,
  CarPenalty,
  CompanySettings,
  CustomerCar,
  Driver,
  DriverPenalty,
  Employee,
  FleetIssue,
  Invoice,
  Quotation,
  QuotationItem,
  Trip,
  Voucher,
  WorkspaceDoc,
} from '../types/domain';
import { DEFAULT_COMPANY_SETTINGS, isSafeLogoUrl } from '../utils/branding';
import { sanitizeAmount, sanitizeString } from '../utils/formatters';
import { db, handleFirestoreError, OperationType } from './config';

export interface WorkspaceSnapshot {
  workspace: WorkspaceDoc;
  drivers: Driver[];
  trips: Trip[];
  employees: Employee[];
  attendance: AttendanceSheet[];
  vouchers: Voucher[];
  driverPenalties: DriverPenalty[];
  carPenalties: CarPenalty[];
  fleetIssues: FleetIssue[];
  customerCars: CustomerCar[];
  quotations: Quotation[];
  invoices: Invoice[];
  settings: CompanySettings | null;
}

function wsPath(workspaceId: string, sub?: string): string {
  return sub ? `workspaces/${workspaceId}/${sub}` : `workspaces/${workspaceId}`;
}

export async function fetchWorkspaceMeta(workspaceId: string): Promise<WorkspaceDoc | null> {
  const path = wsPath(workspaceId);
  try {
    const snap = await getDoc(doc(db, 'workspaces', workspaceId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: snap.id,
      ownerId: String(d.ownerId ?? ''),
      companyNameEn: String(d.companyNameEn ?? 'AL ESNAD FOR TRANSPORTATION CO. LTD'),
      companyNameAr: String(d.companyNameAr ?? 'شركة الإسناد للنقليات المحدودة'),
      headOffice: String(d.headOffice ?? 'Jeddah'),
      seededFromPdf: Boolean(d.seededFromPdf),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureWorkspace(workspaceId: string, ownerId: string): Promise<WorkspaceDoc> {
  const path = wsPath(workspaceId);
  try {
    const existing = await fetchWorkspaceMeta(workspaceId);
    if (existing) return existing;
    const payload = {
      ownerId,
      companyNameEn: 'AL ESNAD FOR TRANSPORTATION CO. LTD',
      companyNameAr: 'شركة الإسناد للنقليات المحدودة',
      headOffice: 'Jeddah',
      seededFromPdf: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'workspaces', workspaceId), payload);
    return {
      id: workspaceId,
      ownerId,
      companyNameEn: payload.companyNameEn,
      companyNameAr: payload.companyNameAr,
      headOffice: payload.headOffice,
      seededFromPdf: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function listOwned<T>(workspaceId: string, sub: string, ownerId: string, maxDocs: number): Promise<T[]> {
  const path = wsPath(workspaceId, sub);
  try {
    const q = query(collection(db, 'workspaces', workspaceId, sub), where('ownerId', '==', ownerId), limit(maxDocs));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as Omit<T, 'id'>), id: d.id }) as T);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadAllWorkspaceData(workspaceId: string, ownerId: string): Promise<WorkspaceSnapshot | null> {
  const workspace = await fetchWorkspaceMeta(workspaceId);
  if (!workspace) return null;

  const [
    drivers,
    trips,
    employees,
    attendance,
    vouchers,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
    rawQuotes,
    invoices,
    settingsSnap,
  ] = await Promise.all([
    listOwned<Driver>(workspaceId, 'drivers', ownerId, 2000),
    listOwned<Trip>(workspaceId, 'trips', ownerId, 5000),
    listOwned<Employee>(workspaceId, 'employees', ownerId, 1000),
    listOwned<AttendanceSheet>(workspaceId, 'attendance', ownerId, 240),
    listOwned<Voucher>(workspaceId, 'vouchers', ownerId, 5000),
    listOwned<DriverPenalty>(workspaceId, 'driverPenalties', ownerId, 5000),
    listOwned<CarPenalty>(workspaceId, 'carPenalties', ownerId, 5000),
    listOwned<FleetIssue>(workspaceId, 'fleetIssues', ownerId, 2000),
    listOwned<CustomerCar>(workspaceId, 'customerCars', ownerId, 5000),
    listOwned<Omit<Quotation, 'items'>>(workspaceId, 'quotations', ownerId, 500),
    listOwned<Invoice>(workspaceId, 'invoices', ownerId, 5000),
    getDoc(doc(db, 'workspaces', workspaceId, 'settings', 'company')).catch(() => null),
  ]);

  let settings: CompanySettings | null = null;
  if (settingsSnap && settingsSnap.exists()) {
    const s = settingsSnap.data();
    settings = {
      ...DEFAULT_COMPANY_SETTINGS,
      companyNameEn: String(s.companyNameEn ?? DEFAULT_COMPANY_SETTINGS.companyNameEn),
      companyNameAr: String(s.companyNameAr ?? DEFAULT_COMPANY_SETTINGS.companyNameAr),
      headOffice: String(s.headOffice ?? DEFAULT_COMPANY_SETTINGS.headOffice),
      crNo: String(s.crNo ?? ''),
      vatNo: String(s.vatNo ?? ''),
      address: String(s.address ?? DEFAULT_COMPANY_SETTINGS.address),
      phone: String(s.phone ?? ''),
      email: String(s.email ?? ''),
      bankName: String(s.bankName ?? ''),
      iban: String(s.iban ?? ''),
      logoUrl: isSafeLogoUrl(String(s.logoUrl ?? '')) ? String(s.logoUrl) : DEFAULT_COMPANY_SETTINGS.logoUrl,
      userIdCode: String(s.userIdCode ?? DEFAULT_COMPANY_SETTINGS.userIdCode),
      themeAccent:
        typeof s.themeAccent === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.themeAccent)
          ? s.themeAccent
          : DEFAULT_COMPANY_SETTINGS.themeAccent,
      pageBgColor:
        typeof s.pageBgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.pageBgColor)
          ? s.pageBgColor
          : DEFAULT_COMPANY_SETTINGS.pageBgColor,
      sidebarColor:
        typeof s.sidebarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(s.sidebarColor)
          ? s.sidebarColor
          : DEFAULT_COMPANY_SETTINGS.sidebarColor,
      fontSize:
        s.fontSize === 'sm' || s.fontSize === 'md' || s.fontSize === 'lg' || s.fontSize === 'xl'
          ? s.fontSize
          : DEFAULT_COMPANY_SETTINGS.fontSize,
      fontFamily:
        s.fontFamily === 'default' || s.fontFamily === 'arabic' || s.fontFamily === 'system' || s.fontFamily === 'serif'
          ? s.fontFamily
          : DEFAULT_COMPANY_SETTINGS.fontFamily,
      tableDensity: s.tableDensity === 'compact' ? 'compact' : 'comfortable',
      paperSize: s.paperSize === 'Letter' ? 'Letter' : 'A4',
    };
  }

  const quotations: Quotation[] = await Promise.all(
    rawQuotes.map(async (qDoc) => {
      const itemsPath = `${wsPath(workspaceId, 'quotations')}/${qDoc.id}/items`;
      try {
        const iq = query(
          collection(db, 'workspaces', workspaceId, 'quotations', qDoc.id, 'items'),
          where('ownerId', '==', ownerId),
          limit(1000)
        );
        const snap = await getDocs(iq);
        const items: QuotationItem[] = snap.docs
          .map((d) => ({ ...(d.data() as Omit<QuotationItem, 'id'>), id: d.id }))
          .sort((a, b) => a.serialNo - b.serialNo);
        return { ...qDoc, items };
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, itemsPath);
      }
    })
  );

  return {
    workspace,
    drivers,
    trips,
    employees,
    attendance,
    vouchers,
    driverPenalties,
    carPenalties,
    fleetIssues,
    customerCars,
    quotations,
    invoices,
    settings,
  };
}

// === Payload Sanitizers matching firebase-blueprint.json & firestore.rules ===
export function driverPayload(d: Driver, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    driverNo: sanitizeString(d.driverNo, 24),
    nameEn: sanitizeString(d.nameEn, 120),
    nameAr: sanitizeString(d.nameAr, 120),
    iqamaNo: sanitizeString(d.iqamaNo, 32),
    mobile: sanitizeString(d.mobile, 32),
    carType: sanitizeString(d.carType, 64),
    plateNo: sanitizeString(d.plateNo, 48),
    plateAr: sanitizeString(d.plateAr, 48),
    branch: sanitizeString(d.branch || 'Jeddah', 48),
    joiningDate: sanitizeString(d.joiningDate, 24),
    leftDate: sanitizeString(d.leftDate, 24),
    status: d.status,
    basicSalary: sanitizeAmount(d.basicSalary ?? 0, 500000),
    allowances: sanitizeAmount(d.allowances ?? 0, 500000),
    tripBonus: sanitizeAmount(d.tripBonus ?? 0, 500000),
    advance: sanitizeAmount(d.advance ?? 0, 500000),
    deductions: sanitizeAmount(d.deductions ?? 0, 500000),
    notes: sanitizeString(d.notes, 500),
    updatedAt: serverTimestamp(),
  };
}

export function tripPayload(t: Trip, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    tripNo: sanitizeString(t.tripNo, 24),
    driverId: t.driverId,
    driverName: sanitizeString(t.driverName, 120),
    departureDate: sanitizeString(t.departureDate, 24),
    deliveryDate: sanitizeString(t.deliveryDate, 24),
    origin: sanitizeString(t.origin, 64),
    destination: sanitizeString(t.destination, 64),
    cargo: sanitizeString(t.cargo, 120),
    status: t.status,
    notes: sanitizeString(t.notes, 500),
    updatedAt: serverTimestamp(),
  };
}

export function employeePayload(e: Employee, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    serialNo: Math.max(0, Math.min(10000, Math.round(e.serialNo ?? 0))),
    nameEn: sanitizeString(e.nameEn, 140),
    nameAr: sanitizeString(e.nameAr, 140),
    designationEn: sanitizeString(e.designationEn, 80),
    designationAr: sanitizeString(e.designationAr, 80),
    iqamaNo: sanitizeString(e.iqamaNo, 32),
    mobile: sanitizeString(e.mobile, 32),
    dateOfBirth: sanitizeString(e.dateOfBirth, 24),
    joiningDate: sanitizeString(e.joiningDate, 24),
    branch: sanitizeString(e.branch || 'Jeddah', 48),
    basicSalary: sanitizeAmount(e.basicSalary, 500000),
    allowances: sanitizeAmount(e.allowances, 500000),
    deductions: sanitizeAmount(e.deductions, 500000),
    notes: sanitizeString(e.notes, 500),
    updatedAt: serverTimestamp(),
  };
}

export function voucherPayload(v: Voucher, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    voucherNo: sanitizeString(v.voucherNo, 32),
    date: sanitizeString(v.date, 24),
    monthKey: /^\d{4}-\d{2}$/.test(v.monthKey) ? v.monthKey : '2026-12',
    paidToEn: sanitizeString(v.paidToEn, 140),
    paidToAr: sanitizeString(v.paidToAr, 140),
    descriptionEn: sanitizeString(v.descriptionEn, 240),
    descriptionAr: sanitizeString(v.descriptionAr, 240),
    invoiceNo: sanitizeString(v.invoiceNo, 48),
    paymentMethod: v.paymentMethod,
    amount: sanitizeAmount(v.amount, 10000000),
    preparedBy: sanitizeString(v.preparedBy || 'General Manager - المدير العام', 120),
    source: v.source,
    notes: sanitizeString(v.notes, 500),
    updatedAt: serverTimestamp(),
  };
}

export function driverPenaltyPayload(p: DriverPenalty, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, driverId: p.driverId, driverName: sanitizeString(p.driverName, 120), createdAt: serverTimestamp() } : {}),
    date: sanitizeString(p.date, 24),
    time: sanitizeString(p.time, 16),
    penaltyType: sanitizeString(p.penaltyType, 80),
    remarks: sanitizeString(p.remarks, 500),
    amount: sanitizeAmount(p.amount, 1000000),
    status: p.status,
    updatedAt: serverTimestamp(),
  };
}

export function carPenaltyPayload(c: CarPenalty, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    batchDate: sanitizeString(c.batchDate, 24),
    serialNo: Math.max(0, Math.min(100000, Math.round(c.serialNo ?? 0))),
    mark: sanitizeString(c.mark, 64),
    plateNo: sanitizeString(c.plateNo, 48),
    amount: sanitizeAmount(c.amount, 1000000),
    date: sanitizeString(c.date, 24),
    time: sanitizeString(c.time, 16),
    city: sanitizeString(c.city, 80),
    violationNo: sanitizeString(c.violationNo, 48),
    remarks: sanitizeString(c.remarks, 300),
    status: c.status,
    updatedAt: serverTimestamp(),
  };
}

export function fleetIssuePayload(f: FleetIssue, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    date: sanitizeString(f.date, 24),
    company: sanitizeString(f.company, 80),
    carType: sanitizeString(f.carType, 64),
    plateNo: sanitizeString(f.plateNo, 48),
    issue: sanitizeString(f.issue, 240),
    penaltyAmount: sanitizeAmount(f.penaltyAmount, 1000000),
    status: f.status,
    updatedAt: serverTimestamp(),
  };
}

export function customerCarPayload(c: CustomerCar, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    serialNo: Math.max(0, Math.min(100000, Math.round(c.serialNo ?? 0))),
    listDate: sanitizeString(c.listDate, 24),
    vehicleType: sanitizeString(c.vehicleType, 48),
    make: sanitizeString(c.make, 80),
    plateNo: sanitizeString(c.plateNo, 48),
    origin: sanitizeString(c.origin, 64),
    destination: sanitizeString(c.destination, 64),
    status: c.status,
    dateReceived: sanitizeString(c.dateReceived, 24),
    dateDelivered: sanitizeString(c.dateDelivered, 24),
    notes: sanitizeString(c.notes, 500),
    updatedAt: serverTimestamp(),
  };
}

export function quotationPayload(q: Quotation, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    quoteDate: sanitizeString(q.quoteDate, 24),
    refNo: sanitizeString(q.refNo, 48),
    customerName: sanitizeString(q.customerName, 120),
    addressedTo: sanitizeString(q.addressedTo, 120),
    branch: sanitizeString(q.branch || 'Jeddah', 48),
    unitRate: sanitizeAmount(q.unitRate, 1000000),
    notes: sanitizeString(q.notes, 500),
    updatedAt: serverTimestamp(),
  };
}

export function quotationItemPayload(item: QuotationItem, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    serialNo: Math.max(1, Math.min(10000, Math.round(item.serialNo))),
    vehicleType: sanitizeString(item.vehicleType, 48),
    make: sanitizeString(item.make, 80),
    plateNo: sanitizeString(item.plateNo, 48),
    origin: sanitizeString(item.origin, 64),
    destination: sanitizeString(item.destination, 64),
    rate: sanitizeAmount(item.rate, 1000000),
    updatedAt: serverTimestamp(),
  };
}

export function invoicePayload(inv: Invoice, ownerId: string, isCreate: boolean) {
  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    invoiceNo: sanitizeString(inv.invoiceNo, 48),
    issueDate: sanitizeString(inv.issueDate, 24),
    dueDate: sanitizeString(inv.dueDate, 24),
    customerName: sanitizeString(inv.customerName, 160),
    customerVatNo: sanitizeString(inv.customerVatNo, 32),
    customerAddress: sanitizeString(inv.customerAddress, 240),
    poRef: sanitizeString(inv.poRef, 64),
    branch: sanitizeString(inv.branch || 'Jeddah', 48),
    vatEnabled: Boolean(inv.vatEnabled),
    vatRate: sanitizeAmount(inv.vatRate, 100),
    discount: sanitizeAmount(inv.discount, 10000000),
    status: inv.status,
    paymentMethod: inv.paymentMethod || 'Bank Transfer',
    notes: sanitizeString(inv.notes, 1000),
    items: (inv.items || []).slice(0, 100).map((it) => ({
      id: sanitizeString(it.id, 64),
      description: sanitizeString(it.description, 240),
      plateOrRoute: sanitizeString(it.plateOrRoute, 120),
      quantity: Math.max(0, Math.min(100000, Number(it.quantity) || 0)),
      unitPrice: sanitizeAmount(it.unitPrice, 10000000),
    })),
    updatedAt: serverTimestamp(),
  };
}

export function settingsPayload(s: CompanySettings, ownerId: string, isCreate: boolean) {
  const validHex = (val: string | undefined, fallback: string) =>
    val && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim() : fallback;
  const fontSize = s.fontSize && ['sm', 'md', 'lg', 'xl'].includes(s.fontSize) ? s.fontSize : 'md';
  const fontFamily = s.fontFamily && ['default', 'arabic', 'system', 'serif'].includes(s.fontFamily) ? s.fontFamily : 'default';
  const tableDensity = s.tableDensity === 'compact' ? 'compact' : 'comfortable';
  const paperSize = s.paperSize === 'Letter' ? 'Letter' : 'A4';

  return {
    ...(isCreate ? { ownerId, createdAt: serverTimestamp() } : {}),
    companyNameEn: sanitizeString(s.companyNameEn || DEFAULT_COMPANY_SETTINGS.companyNameEn, 160),
    companyNameAr: sanitizeString(s.companyNameAr || DEFAULT_COMPANY_SETTINGS.companyNameAr, 160),
    headOffice: sanitizeString(s.headOffice || 'Jeddah', 120),
    crNo: sanitizeString(s.crNo, 48),
    vatNo: sanitizeString(s.vatNo, 48),
    address: sanitizeString(s.address, 240),
    phone: sanitizeString(s.phone, 48),
    email: sanitizeString(s.email, 160),
    bankName: sanitizeString(s.bankName, 120),
    iban: sanitizeString(s.iban, 64),
    logoUrl: isSafeLogoUrl(s.logoUrl) && s.logoUrl.length <= 380000 ? s.logoUrl : DEFAULT_COMPANY_SETTINGS.logoUrl,
    userIdCode: sanitizeString(s.userIdCode, 64),
    themeAccent: validHex(s.themeAccent, DEFAULT_COMPANY_SETTINGS.themeAccent!),
    pageBgColor: validHex(s.pageBgColor, DEFAULT_COMPANY_SETTINGS.pageBgColor!),
    sidebarColor: validHex(s.sidebarColor, DEFAULT_COMPANY_SETTINGS.sidebarColor!),
    fontSize,
    fontFamily,
    tableDensity,
    paperSize,
    updatedAt: serverTimestamp(),
  };
}

export async function upsertCompanySettings(
  workspaceId: string,
  ownerId: string,
  settings: CompanySettings
): Promise<void> {
  const path = `${wsPath(workspaceId, 'settings')}/company`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, 'settings', 'company');
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, settingsPayload(settings, ownerId, true));
    } else {
      await updateDoc(ref, settingsPayload(settings, ownerId, false));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Generic CRUD helpers
export async function upsertEntity(
  workspaceId: string,
  sub: string,
  id: string,
  data: Record<string, unknown>,
  isCreate: boolean
): Promise<void> {
  const path = `${wsPath(workspaceId, sub)}/${id}`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, sub, id);
    if (isCreate) {
      await setDoc(ref, data);
    } else {
      await updateDoc(ref, data);
    }
  } catch (error) {
    handleFirestoreError(error, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function removeEntity(workspaceId: string, sub: string, id: string): Promise<void> {
  const path = `${wsPath(workspaceId, sub)}/${id}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, sub, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteEntitiesByIds(
  workspaceId: string,
  sub: string,
  ids: string[],
  onProgress?: (label: string) => void
): Promise<void> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  if (uniqueIds.length === 0) return;
  const chunkSize = 200;
  for (let i = 0; i < uniqueIds.length; i += chunkSize) {
    const chunk = uniqueIds.slice(i, i + chunkSize);
    onProgress?.(`Removing extra ${sub} (${Math.min(i + chunkSize, uniqueIds.length)}/${uniqueIds.length})`);
    const batch = writeBatch(db);
    for (const id of chunk) {
      batch.delete(doc(db, 'workspaces', workspaceId, sub, id));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, wsPath(workspaceId, sub));
    }
  }
}

export async function upsertAttendanceSheet(
  workspaceId: string,
  ownerId: string,
  sheet: AttendanceSheet,
  existsInCloud: boolean
): Promise<void> {
  const path = `${wsPath(workspaceId, 'attendance')}/${sheet.id}`;
  try {
    const ref = doc(db, 'workspaces', workspaceId, 'attendance', sheet.id);
    if (!existsInCloud) {
      await setDoc(ref, {
        ownerId,
        monthKey: sheet.monthKey,
        records: sheet.records,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        records: sheet.records,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existsInCloud ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function upsertQuotationWithItems(
  workspaceId: string,
  ownerId: string,
  quote: Quotation,
  isCreate: boolean
): Promise<void> {
  const path = `${wsPath(workspaceId, 'quotations')}/${quote.id}`;
  try {
    const qRef = doc(db, 'workspaces', workspaceId, 'quotations', quote.id);
    if (isCreate) {
      await setDoc(qRef, quotationPayload(quote, ownerId, true));
    } else {
      await updateDoc(qRef, quotationPayload(quote, ownerId, false));
    }
    const chunkSize = 200;
    for (let i = 0; i < quote.items.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const item of quote.items.slice(i, i + chunkSize)) {
        const iRef = doc(db, 'workspaces', workspaceId, 'quotations', quote.id, 'items', item.id);
        batch.set(iRef, quotationItemPayload(item, ownerId, true));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, isCreate ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

// Explicit one-click PDF import into Firestore (never runs automatically on mount)
export async function importSeedToFirestore(
  workspaceId: string,
  ownerId: string,
  data: Omit<WorkspaceSnapshot, 'workspace'>,
  onProgress?: (label: string) => void
): Promise<void> {
  await ensureWorkspace(workspaceId, ownerId);

  const commitChunks = async (
    items: { sub: string; id: string; payload: Record<string, unknown> }[],
    label: string
  ) => {
    const chunkSize = 200;
    for (let i = 0; i < items.length; i += chunkSize) {
      onProgress?.(`${label} (${Math.min(i + chunkSize, items.length)}/${items.length})`);
      const batch = writeBatch(db);
      for (const entry of items.slice(i, i + chunkSize)) {
        batch.set(doc(db, 'workspaces', workspaceId, entry.sub, entry.id), entry.payload);
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, wsPath(workspaceId, label));
      }
    }
  };

  // Drivers MUST commit before trips/driverPenalties so exists() checks pass!
  await commitChunks(
    data.drivers.map((d) => ({ sub: 'drivers', id: d.id, payload: driverPayload(d, ownerId, true) })),
    'Drivers'
  );

  await commitChunks(
    [
      ...data.trips.map((t) => ({ sub: 'trips', id: t.id, payload: tripPayload(t, ownerId, true) })),
      ...data.employees.map((e) => ({ sub: 'employees', id: e.id, payload: employeePayload(e, ownerId, true) })),
      ...data.vouchers.map((v) => ({ sub: 'vouchers', id: v.id, payload: voucherPayload(v, ownerId, true) })),
      ...data.driverPenalties.map((p) => ({
        sub: 'driverPenalties',
        id: p.id,
        payload: driverPenaltyPayload(p, ownerId, true),
      })),
      ...data.fleetIssues.map((f) => ({
        sub: 'fleetIssues',
        id: f.id,
        payload: fleetIssuePayload(f, ownerId, true),
      })),
      ...data.customerCars.map((c) => ({
        sub: 'customerCars',
        id: c.id,
        payload: customerCarPayload(c, ownerId, true),
      })),
    ],
    'Operations & HR'
  );

  await commitChunks(
    data.attendance.map((a) => ({
      sub: 'attendance',
      id: a.id,
      payload: {
        ownerId,
        monthKey: a.monthKey,
        records: a.records,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    })),
    'Attendance'
  );

  await commitChunks(
    data.carPenalties.map((c) => ({
      sub: 'carPenalties',
      id: c.id,
      payload: carPenaltyPayload(c, ownerId, true),
    })),
    'Traffic Violations'
  );

  // Quotations first, then items
  await commitChunks(
    data.quotations.map((q) => ({ sub: 'quotations', id: q.id, payload: quotationPayload(q, ownerId, true) })),
    'Quotations'
  );

  const allQuoteItems: Array<{ qId: string; item: QuotationItem }> = [];
  for (const q of data.quotations) {
    for (const item of q.items) {
      allQuoteItems.push({ qId: q.id, item });
    }
  }
  const qChunkSize = 200;
  for (let i = 0; i < allQuoteItems.length; i += qChunkSize) {
    onProgress?.(`Quotation Items (${Math.min(i + qChunkSize, allQuoteItems.length)}/${allQuoteItems.length})`);
    const qItemBatch = writeBatch(db);
    for (const { qId, item } of allQuoteItems.slice(i, i + qChunkSize)) {
      qItemBatch.set(
        doc(db, 'workspaces', workspaceId, 'quotations', qId, 'items', item.id),
        quotationItemPayload(item, ownerId, true)
      );
    }
    try {
      await qItemBatch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, wsPath(workspaceId, 'quotations/items'));
    }
  }

  if (data.invoices.length > 0) {
    await commitChunks(
      data.invoices.map((inv) => ({
        sub: 'invoices',
        id: inv.id,
        payload: invoicePayload(inv, ownerId, true),
      })),
      'Invoices'
    );
  }

  if (data.settings) {
    try {
      await setDoc(
        doc(db, 'workspaces', workspaceId, 'settings', 'company'),
        settingsPayload(data.settings, ownerId, true)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, wsPath(workspaceId, 'settings/company'));
    }
  }

  try {
    await updateDoc(doc(db, 'workspaces', workspaceId), {
      seededFromPdf: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, wsPath(workspaceId));
  }
}
