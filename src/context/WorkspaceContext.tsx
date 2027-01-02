import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import { SEED_CAR_PENALTIES } from '../data/seedCarPenalties';
import {
  SEED_ATTENDANCE,
  SEED_CUSTOMER_CARS,
  SEED_DRIVER_PENALTIES,
  SEED_DRIVERS,
  SEED_EMPLOYEES,
  SEED_FLEET_ISSUES,
  SEED_QUOTATIONS,
  SEED_TRIPS,
  SEED_VOUCHERS,
} from '../data/seedCore';
import { auth, authPersistenceReady, googleProvider, testConnection } from '../firebase/config';
import {
  carPenaltyPayload,
  customerCarPayload,
  deleteEntitiesByIds,
  driverPayload,
  driverPenaltyPayload,
  employeePayload,
  fleetIssuePayload,
  importSeedToFirestore,
  invoicePayload,
  loadAllWorkspaceData,
  removeEntity,
  tripPayload,
  upsertAttendanceSheet,
  upsertCompanySettings,
  upsertEntity,
  upsertQuotationWithItems,
  voucherPayload,
} from '../firebase/repository';
import type {
  AttendanceCode,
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
  Trip,
  Voucher,
} from '../types/domain';
import { DEFAULT_COMPANY_SETTINGS, isSafeLogoUrl } from '../utils/branding';
import type { RemovedIdsMap, WorkspaceSnapshotData } from '../utils/excelImport';

const STORAGE_KEY = 'al-esnad-offline-v1';

interface LocalSnapshot {
  version: number;
  updatedAt: string;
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
  settings: CompanySettings;
}

function loadLocalSnapshot(): Partial<LocalSnapshot> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalSnapshot>;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export type DataFilterMode = 'date' | 'month' | 'year';
export type DataCleanupTarget =
  | 'trips'
  | 'vouchers'
  | 'invoices'
  | 'driverPenalties'
  | 'carPenalties'
  | 'fleetIssues'
  | 'customerCars'
  | 'attendance';

export interface DataFilterRequest {
  mode: DataFilterMode;
  value: string; // YYYY-MM-DD | YYYY-MM | YYYY
  targets: DataCleanupTarget[];
}

export function matchesDateFilter(rawDate: string | undefined, mode: DataFilterMode, value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  const d = (rawDate ?? '').trim();
  if (!d) return false;
  if (mode === 'date') return d.slice(0, 10) === v.slice(0, 10);
  if (mode === 'month') return d.slice(0, 7) === v.slice(0, 7);
  return d.slice(0, 4) === v.slice(0, 4);
}

function saveLocalSnapshot(snap: LocalSnapshot): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snap));
  } catch {
    // Quota exceeded or storage unavailable
  }
}

interface WorkspaceContextValue {
  user: User | null;
  authReady: boolean;
  cloudSynced: boolean;
  syncing: boolean;
  syncMessage: string;
  loadingCloud: boolean;
  authModalOpen: boolean;
  authModalTab: 'login' | 'register';
  openAuthModal: (tab?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  toast: { message: string; type: 'success' | 'error' | 'info' } | null;
  dismissToast: () => void;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;

  signIn: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string, userIdCode?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateUserProfileName: (name: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  changeEmail: (currentPassword: string, newEmail: string) => Promise<void>;
  logout: () => Promise<void>;
  syncPdfToCloud: () => Promise<void>;
  saveAllNow: () => Promise<void>;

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
  settings: CompanySettings;

  saveDriver: (driver: Driver, isNew: boolean) => Promise<void>;
  deleteDriver: (id: string) => Promise<void>;

  saveTrip: (trip: Trip, isNew: boolean) => Promise<void>;
  deleteTrip: (id: string) => Promise<void>;

  saveEmployee: (employee: Employee, isNew: boolean) => Promise<void>;
  deleteEmployee: (id: string) => Promise<void>;

  setAttendanceCell: (monthKey: string, employeeId: string, day: string, code: AttendanceCode) => Promise<void>;

  saveVoucher: (voucher: Voucher, isNew: boolean) => Promise<void>;
  deleteVoucher: (id: string) => Promise<void>;

  saveDriverPenalty: (penalty: DriverPenalty, isNew: boolean) => Promise<void>;
  deleteDriverPenalty: (id: string) => Promise<void>;

  saveCarPenalty: (penalty: CarPenalty, isNew: boolean) => Promise<void>;
  deleteCarPenalty: (id: string) => Promise<void>;

  saveFleetIssue: (issue: FleetIssue, isNew: boolean) => Promise<void>;
  deleteFleetIssue: (id: string) => Promise<void>;

  saveCustomerCar: (car: CustomerCar, isNew: boolean) => Promise<void>;
  deleteCustomerCar: (id: string) => Promise<void>;

  saveQuotation: (quote: Quotation, isNew: boolean) => Promise<void>;
  deleteQuotation: (id: string) => Promise<void>;

  saveInvoice: (invoice: Invoice, isNew: boolean) => Promise<void>;
  deleteInvoice: (id: string) => Promise<void>;

  saveSettings: (next: CompanySettings, opts?: { silent?: boolean }) => Promise<void>;

  exportBackupJson: () => void;
  importBackupJson: (jsonText: string) => boolean;
  applyBulkImport: (
    nextData: Partial<WorkspaceSnapshotData>,
    summary: string,
    removedIds?: RemovedIdsMap
  ) => Promise<void>;
  markClosingDeductionsSettled: (driverPenaltyIds: string[], carPenaltyIds: string[]) => Promise<void>;
  deleteDataByFilter: (req: DataFilterRequest) => Promise<number>;
  resetToSeedDefaults: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function resolveWorkspaceId(user: User): string {
  if (user.emailVerified && user.email === 'ahmadkhan.official333@gmail.com') {
    return 'al-esnad-main';
  }
  return `ws-${user.uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 24)}`;
}

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'You appear to be offline. You can continue working locally.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in cancelled.';
    case 'auth/requires-recent-login':
      return 'For security, please sign out and sign in again before changing your password.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const initialLocal = useMemo(() => loadLocalSnapshot(), []);

  const [user, setUser] = useState<User | null>(null);
  const [userRevision, setUserRevision] = useState(0);
  const [authReady, setAuthReady] = useState(false);
  const registeringRef = useRef(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register'>('login');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [drivers, setDrivers] = useState<Driver[]>(
    Array.isArray(initialLocal?.drivers) && initialLocal.drivers.length > 0 ? initialLocal.drivers : SEED_DRIVERS
  );
  const [trips, setTrips] = useState<Trip[]>(
    Array.isArray(initialLocal?.trips) && initialLocal.trips.length > 0 ? initialLocal.trips : SEED_TRIPS
  );
  const [employees, setEmployees] = useState<Employee[]>(
    Array.isArray(initialLocal?.employees) && initialLocal.employees.length > 0
      ? initialLocal.employees
      : SEED_EMPLOYEES
  );
  const [attendance, setAttendance] = useState<AttendanceSheet[]>(
    Array.isArray(initialLocal?.attendance) && initialLocal.attendance.length > 0
      ? initialLocal.attendance
      : SEED_ATTENDANCE
  );
  const [vouchers, setVouchers] = useState<Voucher[]>(
    Array.isArray(initialLocal?.vouchers) && initialLocal.vouchers.length > 0 ? initialLocal.vouchers : SEED_VOUCHERS
  );
  const [driverPenalties, setDriverPenalties] = useState<DriverPenalty[]>(
    Array.isArray(initialLocal?.driverPenalties) && initialLocal.driverPenalties.length > 0
      ? initialLocal.driverPenalties
      : SEED_DRIVER_PENALTIES
  );
  const [carPenalties, setCarPenalties] = useState<CarPenalty[]>(
    Array.isArray(initialLocal?.carPenalties) && initialLocal.carPenalties.length > 0
      ? initialLocal.carPenalties
      : SEED_CAR_PENALTIES
  );
  const [fleetIssues, setFleetIssues] = useState<FleetIssue[]>(
    Array.isArray(initialLocal?.fleetIssues) && initialLocal.fleetIssues.length > 0
      ? initialLocal.fleetIssues
      : SEED_FLEET_ISSUES
  );
  const [customerCars, setCustomerCars] = useState<CustomerCar[]>(
    Array.isArray(initialLocal?.customerCars) && initialLocal.customerCars.length > 0
      ? initialLocal.customerCars
      : SEED_CUSTOMER_CARS
  );
  const [quotations, setQuotations] = useState<Quotation[]>(
    Array.isArray(initialLocal?.quotations) && initialLocal.quotations.length > 0
      ? initialLocal.quotations
      : SEED_QUOTATIONS
  );
  const [invoices, setInvoices] = useState<Invoice[]>(
    Array.isArray(initialLocal?.invoices) ? initialLocal.invoices : []
  );
  const [settings, setSettings] = useState<CompanySettings>(() => {
    const saved = initialLocal?.settings;
    if (!saved || typeof saved !== 'object') return DEFAULT_COMPANY_SETTINGS;
    return {
      ...DEFAULT_COMPANY_SETTINGS,
      ...saved,
      logoUrl: isSafeLogoUrl(saved.logoUrl) ? saved.logoUrl : DEFAULT_COMPANY_SETTINGS.logoUrl,
    };
  });

  // Automatically persist every state change locally for offline software use while signed in
  useEffect(() => {
    if (!user) return;
    saveLocalSnapshot({
      version: 1,
      updatedAt: new Date().toISOString(),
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
    });
  }, [
    user,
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
  ]);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const openAuthModal = useCallback((tab: 'login' | 'register' = 'login') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Run connection check once on startup
  useEffect(() => {
    void testConnection();
  }, []);

  const loadCloudWorkspace = useCallback(async (nextUser: User) => {
    if (!nextUser.emailVerified) {
      setCloudSynced(false);
      return;
    }
    setLoadingCloud(true);
    try {
      const wsId = resolveWorkspaceId(nextUser);
      const snap = await loadAllWorkspaceData(wsId, nextUser.uid);
      if (snap && snap.workspace.seededFromPdf) {
        setDrivers(snap.drivers.sort((a, b) => a.nameEn.localeCompare(b.nameEn)));
        setTrips(snap.trips);
        setEmployees(snap.employees.sort((a, b) => (a.serialNo ?? 99) - (b.serialNo ?? 99)));
        setAttendance(snap.attendance.sort((a, b) => a.monthKey.localeCompare(b.monthKey)));
        setVouchers(snap.vouchers.sort((a, b) => b.date.localeCompare(a.date)));
        setDriverPenalties(snap.driverPenalties.sort((a, b) => b.date.localeCompare(a.date)));
        setCarPenalties(snap.carPenalties.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')));
        setFleetIssues(snap.fleetIssues.sort((a, b) => b.date.localeCompare(a.date)));
        setCustomerCars(snap.customerCars.sort((a, b) => (a.serialNo ?? 999) - (b.serialNo ?? 999)));
        setQuotations(snap.quotations);
        setInvoices(snap.invoices.sort((a, b) => b.issueDate.localeCompare(a.issueDate)));
        if (snap.settings) {
          setSettings(snap.settings);
        }
        setCloudSynced(true);
      } else {
        setCloudSynced(false);
      }
    } catch (err) {
      console.error('Failed to load workspace from Firestore:', err);
      setCloudSynced(false);
    } finally {
      setLoadingCloud(false);
    }
  }, []);

  // Auth listener & cloud workspace loader
  useEffect(() => {
    let active = true;
    let unsub: (() => void) | undefined;

    void authPersistenceReady.then(() => {
      if (!active) return;
      unsub = onAuthStateChanged(auth, async (nextUser) => {
        if (registeringRef.current) {
          return;
        }
        setUser(nextUser);
        setAuthReady(true);
        if (!nextUser) {
          setCloudSynced(false);
          return;
        }
        try {
          const pendingStaffId = localStorage.getItem('al-esnad-pending-staff-id');
          if (pendingStaffId) {
            setSettings((prev) => ({ ...prev, userIdCode: prev.userIdCode || pendingStaffId }));
            localStorage.removeItem('al-esnad-pending-staff-id');
          }
        } catch {
          // Ignore storage errors
        }
        await loadCloudWorkspace(nextUser);
      });
    });

    return () => {
      active = false;
      unsub?.();
    };
  }, [loadCloudWorkspace]);

  const signIn = useCallback(async () => {
    try {
      await authPersistenceReady;
      await signInWithPopup(auth, googleProvider);
      setAuthModalOpen(false);
      showToast('Signed in with Google.');
    } catch (err) {
      showToast(mapAuthError(err), 'error');
    }
  }, [showToast]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      try {
        await authPersistenceReady;
        await signInWithEmailAndPassword(auth, email.trim(), password);
        setAuthModalOpen(false);
        showToast('Signed in successfully.');
      } catch (err) {
        const msg = mapAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string, userIdCode?: string) => {
      registeringRef.current = true;
      try {
        await authPersistenceReady;
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
        }
        if (userIdCode?.trim()) {
          setSettings((prev) => ({ ...prev, userIdCode: userIdCode.trim() }));
          try {
            localStorage.setItem('al-esnad-pending-staff-id', userIdCode.trim());
          } catch {
            // Ignore storage errors
          }
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Non-fatal if offline or rate-limited
        }
        // Explicitly sign out so the user follows: Register -> Login -> Dashboard
        await signOut(auth);
        setUser(null);
        setCloudSynced(false);
        setUserRevision((v) => v + 1);
        showToast('Account created! Please sign in to open the dashboard.', 'info');
      } catch (err) {
        const msg = mapAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      } finally {
        registeringRef.current = false;
      }
    },
    [showToast]
  );

  const sendPasswordReset = useCallback(
    async (email: string) => {
      try {
        await sendPasswordResetEmail(auth, email.trim());
        showToast('Password reset email sent. Check your inbox.', 'info');
      } catch (err) {
        const msg = mapAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      showToast('Verification link sent to your email.', 'info');
    } catch (err) {
      showToast(mapAuthError(err), 'error');
    }
  }, [showToast]);

  const refreshUser = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      await auth.currentUser.reload();
      const reloaded = auth.currentUser;
      setUser(reloaded);
      setUserRevision((v) => v + 1);
      if (reloaded.emailVerified) {
        showToast('Email verified! Loading cloud workspace.');
        await loadCloudWorkspace(reloaded);
      } else {
        showToast('Email is not verified yet. Please click the link in your inbox.', 'info');
      }
    } catch (err) {
      showToast(mapAuthError(err), 'error');
    }
  }, [loadCloudWorkspace, showToast]);

  const updateUserProfileName = useCallback(
    async (name: string) => {
      if (!auth.currentUser) {
        showToast('Name saved locally. Sign in to update your cloud account.', 'info');
        return;
      }
      try {
        await updateProfile(auth.currentUser, { displayName: name.trim() });
        setUser(auth.currentUser);
        setUserRevision((v) => v + 1);
        showToast('Profile name updated.');
      } catch (err) {
        showToast(mapAuthError(err), 'error');
        throw err;
      }
    },
    [showToast]
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const current = auth.currentUser;
      if (!current || !current.email) {
        throw new Error('Please sign in with an email & password account first.');
      }
      try {
        const cred = EmailAuthProvider.credential(current.email, currentPassword);
        await reauthenticateWithCredential(current, cred);
        await updatePassword(current, newPassword);
        showToast('Password updated securely.');
      } catch (err) {
        const msg = mapAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const changeEmail = useCallback(
    async (currentPassword: string, newEmail: string) => {
      const current = auth.currentUser;
      if (!current || !current.email) {
        throw new Error('Please sign in with an email & password account first.');
      }
      const trimmed = newEmail.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
        throw new Error('Please enter a valid email address.');
      }
      if (trimmed.toLowerCase() === current.email.toLowerCase()) {
        throw new Error('New email must be different from your current email.');
      }
      try {
        const cred = EmailAuthProvider.credential(current.email, currentPassword);
        await reauthenticateWithCredential(current, cred);
        await verifyBeforeUpdateEmail(current, trimmed);
        setUserRevision((v) => v + 1);
        showToast(
          `Confirmation link sent to ${trimmed}. Click it to complete your email change.`,
          'info'
        );
      } catch (err) {
        const msg = mapAuthError(err);
        showToast(msg, 'error');
        throw new Error(msg);
      }
    },
    [showToast]
  );

  const logout = useCallback(async () => {
    try {
      await signOut(auth);
      setCloudSynced(false);
      showToast('Signed out. Local offline copy remains on this device.', 'info');
    } catch (err) {
      showToast(mapAuthError(err), 'error');
    }
  }, [showToast]);

  const syncPdfToCloud = useCallback(async () => {
    if (!user) {
      openAuthModal('login');
      showToast('Please sign in or register first to sync records to the cloud.', 'info');
      return;
    }
    if (!user.emailVerified) {
      showToast('Please verify your email address first (check Settings or your inbox).', 'info');
      return;
    }
    setSyncing(true);
    setSyncMessage('Preparing workspace...');
    try {
      const wsId = resolveWorkspaceId(user);
      await importSeedToFirestore(
        wsId,
        user.uid,
        {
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
        },
        (label) => setSyncMessage(`Syncing ${label}...`)
      );
      setCloudSynced(true);
      showToast('All Al Esnad records saved to cloud database.');
    } catch (err) {
      showToast(err instanceof Error ? 'Cloud sync failed. Offline copy is safe.' : 'Sync failed.', 'error');
      throw err;
    } finally {
      setSyncing(false);
      setSyncMessage('');
    }
  }, [
    user,
    openAuthModal,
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
    showToast,
  ]);

  const saveAllNow = useCallback(async () => {
    saveLocalSnapshot({
      version: 1,
      updatedAt: new Date().toISOString(),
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
    });

    if (!user) {
      showToast('Saved offline on this device. Sign in to also save online.', 'info');
      return;
    }

    if (!user.emailVerified) {
      showToast('Saved offline on this device. Verify your email to also save online.', 'info');
      return;
    }

    if (!navigator.onLine) {
      showToast('Saved offline on this device. Will sync online when connected.', 'info');
      return;
    }

    setSyncing(true);
    setSyncMessage('Saving offline & online...');
    try {
      const wsId = resolveWorkspaceId(user);
      await importSeedToFirestore(
        wsId,
        user.uid,
        {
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
        },
        (label) => setSyncMessage(`Saving ${label}...`)
      );
      setCloudSynced(true);
      showToast('Saved offline & online.');
    } catch (err) {
      console.error('Online save failed, offline copy preserved:', err);
      showToast('Saved offline on this device. Online sync failed — try again when connected.', 'error');
    } finally {
      setSyncing(false);
      setSyncMessage('');
    }
  }, [
    user,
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
    showToast,
  ]);

  const persistIfSynced = useCallback(
    async (fn: (wsId: string, ownerId: string) => Promise<void>) => {
      if (user && user.emailVerified && cloudSynced && navigator.onLine) {
        try {
          await fn(resolveWorkspaceId(user), user.uid);
        } catch (err) {
          console.error('Cloud write queued/failed offline:', err);
          showToast('Saved offline on this device. Will sync when online.', 'info');
        }
      }
    },
    [user, cloudSynced, showToast]
  );

  // === Drivers ===
  const saveDriver = useCallback(
    async (driver: Driver, isNew: boolean) => {
      setDrivers((prev) => (isNew ? [driver, ...prev] : prev.map((d) => (d.id === driver.id ? driver : d))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'drivers', driver.id, driverPayload(driver, ownerId, isNew), isNew)
      );
      showToast(isNew ? `Added driver ${driver.nameEn}.` : `Updated driver ${driver.nameEn}.`);
    },
    [persistIfSynced, showToast]
  );

  const deleteDriver = useCallback(
    async (id: string) => {
      setDrivers((prev) => prev.filter((d) => d.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'drivers', id));
      showToast('Driver removed.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Trips ===
  const saveTrip = useCallback(
    async (trip: Trip, isNew: boolean) => {
      setTrips((prev) => (isNew ? [trip, ...prev] : prev.map((t) => (t.id === trip.id ? trip : t))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'trips', trip.id, tripPayload(trip, ownerId, isNew), isNew)
      );
      showToast(isNew ? 'Trip logged.' : 'Trip updated.');
    },
    [persistIfSynced, showToast]
  );

  const deleteTrip = useCallback(
    async (id: string) => {
      setTrips((prev) => prev.filter((t) => t.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'trips', id));
      showToast('Trip deleted.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Employees ===
  const saveEmployee = useCallback(
    async (employee: Employee, isNew: boolean) => {
      setEmployees((prev) => (isNew ? [...prev, employee] : prev.map((e) => (e.id === employee.id ? employee : e))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'employees', employee.id, employeePayload(employee, ownerId, isNew), isNew)
      );
      showToast(isNew ? `Added employee ${employee.nameEn}.` : `Updated ${employee.nameEn}.`);
    },
    [persistIfSynced, showToast]
  );

  const deleteEmployee = useCallback(
    async (id: string) => {
      setEmployees((prev) => prev.filter((e) => e.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'employees', id));
      showToast('Employee removed.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Attendance ===
  const setAttendanceCell = useCallback(
    async (monthKey: string, employeeId: string, day: string, code: AttendanceCode) => {
      let updatedSheet: AttendanceSheet | null = null;
      let existed = false;
      setAttendance((prev) => {
        const idx = prev.findIndex((s) => s.monthKey === monthKey);
        if (idx >= 0) {
          existed = true;
          const sheet = prev[idx];
          const nextEmp = { ...(sheet.records[employeeId] ?? {}), [day]: code };
          updatedSheet = { ...sheet, records: { ...sheet.records, [employeeId]: nextEmp } };
          const copy = [...prev];
          copy[idx] = updatedSheet;
          return copy;
        }
        updatedSheet = {
          id: monthKey,
          monthKey,
          records: { [employeeId]: { [day]: code } },
        };
        return [...prev, updatedSheet];
      });

      if (updatedSheet) {
        const sheetToSave = updatedSheet;
        await persistIfSynced((wsId, ownerId) => upsertAttendanceSheet(wsId, ownerId, sheetToSave, existed));
      }
    },
    [persistIfSynced]
  );

  // === Vouchers ===
  const saveVoucher = useCallback(
    async (voucher: Voucher, isNew: boolean) => {
      setVouchers((prev) => (isNew ? [voucher, ...prev] : prev.map((v) => (v.id === voucher.id ? voucher : v))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'vouchers', voucher.id, voucherPayload(voucher, ownerId, isNew), isNew)
      );
      showToast(isNew ? `Exchange Order ${voucher.voucherNo} saved.` : `Voucher ${voucher.voucherNo} updated.`);
    },
    [persistIfSynced, showToast]
  );

  const deleteVoucher = useCallback(
    async (id: string) => {
      setVouchers((prev) => prev.filter((v) => v.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'vouchers', id));
      showToast('Voucher deleted.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Driver Penalties ===
  const saveDriverPenalty = useCallback(
    async (penalty: DriverPenalty, isNew: boolean) => {
      setDriverPenalties((prev) =>
        isNew ? [penalty, ...prev] : prev.map((p) => (p.id === penalty.id ? penalty : p))
      );
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'driverPenalties', penalty.id, driverPenaltyPayload(penalty, ownerId, isNew), isNew)
      );
      showToast(isNew ? 'Driver penalty recorded.' : 'Penalty updated.');
    },
    [persistIfSynced, showToast]
  );

  const deleteDriverPenalty = useCallback(
    async (id: string) => {
      setDriverPenalties((prev) => prev.filter((p) => p.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'driverPenalties', id));
      showToast('Penalty removed.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Car Traffic Violations ===
  const saveCarPenalty = useCallback(
    async (penalty: CarPenalty, isNew: boolean) => {
      setCarPenalties((prev) => (isNew ? [penalty, ...prev] : prev.map((c) => (c.id === penalty.id ? penalty : c))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'carPenalties', penalty.id, carPenaltyPayload(penalty, ownerId, isNew), isNew)
      );
      showToast(isNew ? 'Traffic violation recorded.' : 'Violation updated.');
    },
    [persistIfSynced, showToast]
  );

  const deleteCarPenalty = useCallback(
    async (id: string) => {
      setCarPenalties((prev) => prev.filter((c) => c.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'carPenalties', id));
      showToast('Violation deleted.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Fleet Issues ===
  const saveFleetIssue = useCallback(
    async (issue: FleetIssue, isNew: boolean) => {
      setFleetIssues((prev) => (isNew ? [issue, ...prev] : prev.map((f) => (f.id === issue.id ? issue : f))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'fleetIssues', issue.id, fleetIssuePayload(issue, ownerId, isNew), isNew)
      );
      showToast(isNew ? 'Fleet issue logged.' : 'Issue status updated.');
    },
    [persistIfSynced, showToast]
  );

  const deleteFleetIssue = useCallback(
    async (id: string) => {
      setFleetIssues((prev) => prev.filter((f) => f.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'fleetIssues', id));
      showToast('Issue deleted.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Customer Cars ===
  const saveCustomerCar = useCallback(
    async (car: CustomerCar, isNew: boolean) => {
      setCustomerCars((prev) => (isNew ? [car, ...prev] : prev.map((c) => (c.id === car.id ? car : c))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'customerCars', car.id, customerCarPayload(car, ownerId, isNew), isNew)
      );
      showToast(isNew ? 'Customer car added.' : 'Car status updated.');
    },
    [persistIfSynced, showToast]
  );

  const deleteCustomerCar = useCallback(
    async (id: string) => {
      setCustomerCars((prev) => prev.filter((c) => c.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'customerCars', id));
      showToast('Customer car removed.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Quotations ===
  const saveQuotation = useCallback(
    async (quote: Quotation, isNew: boolean) => {
      setQuotations((prev) => (isNew ? [quote, ...prev] : prev.map((q) => (q.id === quote.id ? quote : q))));
      await persistIfSynced((wsId, ownerId) => upsertQuotationWithItems(wsId, ownerId, quote, isNew));
      showToast(isNew ? `Quotation for ${quote.customerName} created.` : `Quotation updated.`);
    },
    [persistIfSynced, showToast]
  );

  const deleteQuotation = useCallback(
    async (id: string) => {
      setQuotations((prev) => prev.filter((q) => q.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'quotations', id));
      showToast('Quotation deleted.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Invoices ===
  const saveInvoice = useCallback(
    async (invoice: Invoice, isNew: boolean) => {
      setInvoices((prev) => (isNew ? [invoice, ...prev] : prev.map((inv) => (inv.id === invoice.id ? invoice : inv))));
      await persistIfSynced((wsId, ownerId) =>
        upsertEntity(wsId, 'invoices', invoice.id, invoicePayload(invoice, ownerId, isNew), isNew)
      );
      showToast(isNew ? `Invoice ${invoice.invoiceNo} created.` : `Invoice ${invoice.invoiceNo} updated.`);
    },
    [persistIfSynced, showToast]
  );

  const deleteInvoice = useCallback(
    async (id: string) => {
      setInvoices((prev) => prev.filter((inv) => inv.id !== id));
      await persistIfSynced((wsId) => removeEntity(wsId, 'invoices', id));
      showToast('Invoice deleted.', 'info');
    },
    [persistIfSynced, showToast]
  );

  // === Company Settings & Logo ===
  const saveSettings = useCallback(
    async (next: CompanySettings, opts?: { silent?: boolean }) => {
      const safe: CompanySettings = {
        ...next,
        logoUrl: isSafeLogoUrl(next.logoUrl) ? next.logoUrl : DEFAULT_COMPANY_SETTINGS.logoUrl,
      };
      setSettings(safe);
      await persistIfSynced((wsId, ownerId) => upsertCompanySettings(wsId, ownerId, safe));
      if (!opts?.silent) {
        showToast('Company settings saved.');
      }
    },
    [persistIfSynced, showToast]
  );

  // === Full Offline Backup Export / Import / Reset ===
  const exportBackupJson = useCallback(() => {
    const snap: LocalSnapshot = {
      version: 1,
      updatedAt: new Date().toISOString(),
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
    const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `al-esnad-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Offline backup downloaded.');
  }, [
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
    showToast,
  ]);

  const importBackupJson = useCallback(
    (jsonText: string): boolean => {
      try {
        const parsed = JSON.parse(jsonText) as Partial<LocalSnapshot>;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.drivers)) {
          showToast('Invalid backup file format.', 'error');
          return false;
        }
        setDrivers(parsed.drivers);
        if (Array.isArray(parsed.trips)) setTrips(parsed.trips);
        if (Array.isArray(parsed.employees)) setEmployees(parsed.employees);
        if (Array.isArray(parsed.attendance)) setAttendance(parsed.attendance);
        if (Array.isArray(parsed.vouchers)) setVouchers(parsed.vouchers);
        if (Array.isArray(parsed.driverPenalties)) setDriverPenalties(parsed.driverPenalties);
        if (Array.isArray(parsed.carPenalties)) setCarPenalties(parsed.carPenalties);
        if (Array.isArray(parsed.fleetIssues)) setFleetIssues(parsed.fleetIssues);
        if (Array.isArray(parsed.customerCars)) setCustomerCars(parsed.customerCars);
        if (Array.isArray(parsed.quotations)) setQuotations(parsed.quotations);
        if (Array.isArray(parsed.invoices)) setInvoices(parsed.invoices);
        if (parsed.settings && typeof parsed.settings === 'object') {
          setSettings({
            ...DEFAULT_COMPANY_SETTINGS,
            ...parsed.settings,
            logoUrl: isSafeLogoUrl(parsed.settings.logoUrl)
              ? parsed.settings.logoUrl
              : DEFAULT_COMPANY_SETTINGS.logoUrl,
          });
        }
        showToast('Backup restored successfully.');
        return true;
      } catch {
        showToast('Could not read backup JSON file.', 'error');
        return false;
      }
    },
    [showToast]
  );

  const applyBulkImport = useCallback(
    async (
      nextData: Partial<WorkspaceSnapshotData>,
      summary: string,
      removedIds?: RemovedIdsMap
    ) => {
      const mergedDrivers = nextData.drivers ?? drivers;
      const mergedTrips = nextData.trips ?? trips;
      const mergedEmployees = nextData.employees ?? employees;
      const mergedAttendance = nextData.attendance ?? attendance;
      const mergedVouchers = nextData.vouchers ?? vouchers;
      const mergedDriverPenalties = nextData.driverPenalties ?? driverPenalties;
      const mergedCarPenalties = nextData.carPenalties ?? carPenalties;
      const mergedFleetIssues = nextData.fleetIssues ?? fleetIssues;
      const mergedCustomerCars = nextData.customerCars ?? customerCars;

      if (nextData.drivers) setDrivers(mergedDrivers);
      if (nextData.trips) setTrips(mergedTrips);
      if (nextData.employees) setEmployees(mergedEmployees);
      if (nextData.attendance) setAttendance(mergedAttendance);
      if (nextData.vouchers) setVouchers(mergedVouchers);
      if (nextData.driverPenalties) setDriverPenalties(mergedDriverPenalties);
      if (nextData.carPenalties) setCarPenalties(mergedCarPenalties);
      if (nextData.fleetIssues) setFleetIssues(mergedFleetIssues);
      if (nextData.customerCars) setCustomerCars(mergedCustomerCars);

      saveLocalSnapshot({
        version: 1,
        updatedAt: new Date().toISOString(),
        drivers: mergedDrivers,
        trips: mergedTrips,
        employees: mergedEmployees,
        attendance: mergedAttendance,
        vouchers: mergedVouchers,
        driverPenalties: mergedDriverPenalties,
        carPenalties: mergedCarPenalties,
        fleetIssues: mergedFleetIssues,
        customerCars: mergedCustomerCars,
        quotations,
        invoices,
        settings,
      });

      if (user && user.emailVerified && navigator.onLine) {
        setSyncing(true);
        setSyncMessage('Syncing imported Excel data...');
        try {
          const wsId = resolveWorkspaceId(user);
          await importSeedToFirestore(
            wsId,
            user.uid,
            {
              drivers: mergedDrivers,
              trips: mergedTrips,
              employees: mergedEmployees,
              attendance: mergedAttendance,
              vouchers: mergedVouchers,
              driverPenalties: mergedDriverPenalties,
              carPenalties: mergedCarPenalties,
              fleetIssues: mergedFleetIssues,
              customerCars: mergedCustomerCars,
              quotations,
              invoices,
              settings,
            },
            (label) => setSyncMessage(`Syncing ${label}...`)
          );
          if (removedIds) {
            const subEntries = Object.entries(removedIds) as Array<[keyof WorkspaceSnapshotData, string[] | undefined]>;
            for (const [sub, ids] of subEntries) {
              if (ids && ids.length > 0) {
                await deleteEntitiesByIds(wsId, sub, ids, (msg) => setSyncMessage(msg));
              }
            }
          }
          setCloudSynced(true);
          showToast(`${summary} — saved offline & online.`);
        } catch (err) {
          console.error('Excel import cloud sync failed:', err);
          showToast(`${summary} — saved offline. Click Save when online to sync.`, 'info');
        } finally {
          setSyncing(false);
          setSyncMessage('');
        }
      } else {
        showToast(`${summary} — saved offline on this device.`);
      }
    },
    [
      user,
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
      showToast,
    ]
  );

  const markClosingDeductionsSettled = useCallback(
    async (driverPenaltyIds: string[], carPenaltyIds: string[]) => {
      const dpSet = new Set(driverPenaltyIds);
      const cpSet = new Set(carPenaltyIds);
      if (dpSet.size === 0 && cpSet.size === 0) return;

      const updatedDpList: DriverPenalty[] = [];
      const updatedCpList: CarPenalty[] = [];

      const nextDriverPenalties = driverPenalties.map((p) => {
        if (dpSet.has(p.id) && p.status !== 'Deducted') {
          const next: DriverPenalty = { ...p, status: 'Deducted' };
          updatedDpList.push(next);
          return next;
        }
        return p;
      });

      const nextCarPenalties = carPenalties.map((c) => {
        if (cpSet.has(c.id) && c.status !== 'Paid') {
          const next: CarPenalty = { ...c, status: 'Paid' };
          updatedCpList.push(next);
          return next;
        }
        return c;
      });

      setDriverPenalties(nextDriverPenalties);
      setCarPenalties(nextCarPenalties);

      await persistIfSynced(async (wsId, ownerId) => {
        await Promise.all([
          ...updatedDpList.map((p) =>
            upsertEntity(wsId, 'driverPenalties', p.id, driverPenaltyPayload(p, ownerId, false), false)
          ),
          ...updatedCpList.map((c) =>
            upsertEntity(wsId, 'carPenalties', c.id, carPenaltyPayload(c, ownerId, false), false)
          ),
        ]);
      });

      showToast(
        `Closing finalized: ${updatedDpList.length} driver penalties marked Deducted, ${updatedCpList.length} car fines marked Paid.`
      );
    },
    [driverPenalties, carPenalties, persistIfSynced, showToast]
  );

  const deleteDataByFilter = useCallback(
    async (req: DataFilterRequest): Promise<number> => {
      const { mode, value, targets } = req;
      const targetSet = new Set(targets);
      const val = value.trim();
      if (!val || targetSet.size === 0) return 0;

      const tripDeleteIds: string[] = [];
      const voucherDeleteIds: string[] = [];
      const invoiceDeleteIds: string[] = [];
      const dpDeleteIds: string[] = [];
      const cpDeleteIds: string[] = [];
      const fiDeleteIds: string[] = [];
      const ccDeleteIds: string[] = [];
      const attDeleteIds: string[] = [];
      const attUpdatedSheets: AttendanceSheet[] = [];

      const nextTrips = targetSet.has('trips')
        ? trips.filter((t) => {
            const match = matchesDateFilter(t.departureDate || t.deliveryDate, mode, val);
            if (match) tripDeleteIds.push(t.id);
            return !match;
          })
        : trips;

      const nextVouchers = targetSet.has('vouchers')
        ? vouchers.filter((v) => {
            const match = matchesDateFilter(v.date || v.monthKey, mode, val);
            if (match) voucherDeleteIds.push(v.id);
            return !match;
          })
        : vouchers;

      const nextInvoices = targetSet.has('invoices')
        ? invoices.filter((inv) => {
            const match = matchesDateFilter(inv.issueDate, mode, val);
            if (match) invoiceDeleteIds.push(inv.id);
            return !match;
          })
        : invoices;

      const nextDp = targetSet.has('driverPenalties')
        ? driverPenalties.filter((p) => {
            const match = matchesDateFilter(p.date, mode, val);
            if (match) dpDeleteIds.push(p.id);
            return !match;
          })
        : driverPenalties;

      const nextCp = targetSet.has('carPenalties')
        ? carPenalties.filter((c) => {
            const match = matchesDateFilter(c.date || c.batchDate, mode, val);
            if (match) cpDeleteIds.push(c.id);
            return !match;
          })
        : carPenalties;

      const nextFi = targetSet.has('fleetIssues')
        ? fleetIssues.filter((f) => {
            const match = matchesDateFilter(f.date, mode, val);
            if (match) fiDeleteIds.push(f.id);
            return !match;
          })
        : fleetIssues;

      const nextCc = targetSet.has('customerCars')
        ? customerCars.filter((c) => {
            const match = matchesDateFilter(c.listDate || c.dateReceived || c.dateDelivered, mode, val);
            if (match) ccDeleteIds.push(c.id);
            return !match;
          })
        : customerCars;

      let attRemovedEntries = 0;
      const nextAttendance = targetSet.has('attendance')
        ? attendance.filter((sheet) => {
            if (mode === 'date') {
              const targetMonth = val.slice(0, 7);
              const dayKey = String(Number(val.slice(8, 10)));
              if (sheet.monthKey !== targetMonth) return true;
              let touched = false;
              const nextRecords: AttendanceSheet['records'] = {};
              for (const [empId, rec] of Object.entries(sheet.records)) {
                if (rec && dayKey in rec) {
                  touched = true;
                  attRemovedEntries += 1;
                  const copy = { ...rec };
                  delete copy[dayKey];
                  nextRecords[empId] = copy;
                } else {
                  nextRecords[empId] = rec;
                }
              }
              if (touched) {
                const updated: AttendanceSheet = { ...sheet, records: nextRecords };
                attUpdatedSheets.push(updated);
              }
              return true;
            }
            const match = matchesDateFilter(sheet.monthKey, mode, val);
            if (match) {
              attDeleteIds.push(sheet.id);
              attRemovedEntries += 1;
            }
            return !match;
          })
        : attendance;

      const totalRemoved =
        tripDeleteIds.length +
        voucherDeleteIds.length +
        invoiceDeleteIds.length +
        dpDeleteIds.length +
        cpDeleteIds.length +
        fiDeleteIds.length +
        ccDeleteIds.length +
        attRemovedEntries;

      if (totalRemoved === 0) {
        showToast('No matching records found for the selected period.', 'info');
        return 0;
      }

      if (targetSet.has('trips')) setTrips(nextTrips);
      if (targetSet.has('vouchers')) setVouchers(nextVouchers);
      if (targetSet.has('invoices')) setInvoices(nextInvoices);
      if (targetSet.has('driverPenalties')) setDriverPenalties(nextDp);
      if (targetSet.has('carPenalties')) setCarPenalties(nextCp);
      if (targetSet.has('fleetIssues')) setFleetIssues(nextFi);
      if (targetSet.has('customerCars')) setCustomerCars(nextCc);
      if (targetSet.has('attendance')) {
        setAttendance(
          nextAttendance.map((sheet) => {
            const updated = attUpdatedSheets.find((u) => u.id === sheet.id);
            return updated ?? sheet;
          })
        );
      }

      await persistIfSynced(async (wsId, ownerId) => {
        const tasks: Array<Promise<void>> = [
          ...tripDeleteIds.map((id) => removeEntity(wsId, 'trips', id)),
          ...voucherDeleteIds.map((id) => removeEntity(wsId, 'vouchers', id)),
          ...invoiceDeleteIds.map((id) => removeEntity(wsId, 'invoices', id)),
          ...dpDeleteIds.map((id) => removeEntity(wsId, 'driverPenalties', id)),
          ...cpDeleteIds.map((id) => removeEntity(wsId, 'carPenalties', id)),
          ...fiDeleteIds.map((id) => removeEntity(wsId, 'fleetIssues', id)),
          ...ccDeleteIds.map((id) => removeEntity(wsId, 'customerCars', id)),
          ...attDeleteIds.map((id) => removeEntity(wsId, 'attendance', id)),
          ...attUpdatedSheets.map((s) => upsertAttendanceSheet(wsId, ownerId, s, true)),
        ];
        // Run in chunks of 25 to avoid saturating Firestore writes
        for (let i = 0; i < tasks.length; i += 25) {
          await Promise.all(tasks.slice(i, i + 25));
        }
      });

      showToast(`Removed ${totalRemoved} record(s) for ${val}.`, 'info');
      return totalRemoved;
    },
    [
      trips,
      vouchers,
      invoices,
      driverPenalties,
      carPenalties,
      fleetIssues,
      customerCars,
      attendance,
      persistIfSynced,
      showToast,
    ]
  );

  const resetToSeedDefaults = useCallback(() => {
    setDrivers(SEED_DRIVERS);
    setTrips(SEED_TRIPS);
    setEmployees(SEED_EMPLOYEES);
    setAttendance(SEED_ATTENDANCE);
    setVouchers(SEED_VOUCHERS);
    setDriverPenalties(SEED_DRIVER_PENALTIES);
    setCarPenalties(SEED_CAR_PENALTIES);
    setFleetIssues(SEED_FLEET_ISSUES);
    setCustomerCars(SEED_CUSTOMER_CARS);
    setQuotations(SEED_QUOTATIONS);
    setInvoices([]);
    setSettings(DEFAULT_COMPANY_SETTINGS);
    showToast('Local data reset to original PDF records.', 'info');
  }, [showToast]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      user,
      authReady,
      cloudSynced,
      syncing,
      syncMessage,
      loadingCloud,
      authModalOpen,
      authModalTab,
      openAuthModal,
      closeAuthModal,
      toast,
      dismissToast,
      showToast,
      signIn,
      loginWithEmail,
      registerWithEmail,
      sendPasswordReset,
      resendVerification,
      refreshUser,
      updateUserProfileName,
      changePassword,
      changeEmail,
      logout,
      syncPdfToCloud,
      saveAllNow,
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
      saveDriver,
      deleteDriver,
      saveTrip,
      deleteTrip,
      saveEmployee,
      deleteEmployee,
      setAttendanceCell,
      saveVoucher,
      deleteVoucher,
      saveDriverPenalty,
      deleteDriverPenalty,
      saveCarPenalty,
      deleteCarPenalty,
      saveFleetIssue,
      deleteFleetIssue,
      saveCustomerCar,
      deleteCustomerCar,
      saveQuotation,
      deleteQuotation,
      saveInvoice,
      deleteInvoice,
      saveSettings,
      exportBackupJson,
      importBackupJson,
      applyBulkImport,
      markClosingDeductionsSettled,
      deleteDataByFilter,
      resetToSeedDefaults,
    }),
    [
      user,
      userRevision,
      authReady,
      cloudSynced,
      syncing,
      syncMessage,
      loadingCloud,
      authModalOpen,
      authModalTab,
      openAuthModal,
      closeAuthModal,
      toast,
      dismissToast,
      showToast,
      signIn,
      loginWithEmail,
      registerWithEmail,
      sendPasswordReset,
      resendVerification,
      refreshUser,
      updateUserProfileName,
      changePassword,
      changeEmail,
      logout,
      syncPdfToCloud,
      saveAllNow,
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
      saveDriver,
      deleteDriver,
      saveTrip,
      deleteTrip,
      saveEmployee,
      deleteEmployee,
      setAttendanceCell,
      saveVoucher,
      deleteVoucher,
      saveDriverPenalty,
      deleteDriverPenalty,
      saveCarPenalty,
      deleteCarPenalty,
      saveFleetIssue,
      deleteFleetIssue,
      saveCustomerCar,
      deleteCustomerCar,
      saveQuotation,
      deleteQuotation,
      saveInvoice,
      deleteInvoice,
      saveSettings,
      exportBackupJson,
      importBackupJson,
      applyBulkImport,
      markClosingDeductionsSettled,
      deleteDataByFilter,
      resetToSeedDefaults,
    ]
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
