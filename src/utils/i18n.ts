const CITY_AR: Record<string, string> = {
  Jeddah: 'جدة',
  Riyadh: 'الرياض',
  Dammam: 'الدمام',
  Jubail: 'الجبيل',
  Madina: 'المدينة المنورة',
  Madinah: 'المدينة المنورة',
  Taif: 'الطائف',
  Makkah: 'مكة المكرمة',
  'Al Qaseem': 'القصيم',
  'Al qaseem': 'القصيم',
  Qassim: 'القصيم',
  'Al Qassim': 'القصيم',
  'Not given': 'غير محدد',
  TBD: 'يُحدد لاحقاً',
};

const CAR_TYPE_AR: Record<string, string> = {
  'Car Carrier': 'ناقلة سيارات',
  Trailer: 'تريلا',
  Traila: 'تريلا',
  Lowbed: 'لوبد',
  Pickup: 'بيك أب',
  Car: 'سيارة',
  Dyna: 'دينا',
};

const DRIVER_PENALTY_TYPE_AR: Record<string, string> = {
  'Extra Diesel': 'ديزل إضافي',
  'Vehicle Damage': 'ضرر مركبة',
  Late: 'تأخير',
  Misconduct: 'سوء سلوك',
  Other: 'أخرى',
};

const ISSUE_AR: Record<string, string> = {
  Offline: 'غير متصل (أوفلاين)',
  'Tyre Issue': 'مشكلة إطارات',
  Breakdown: 'عطل فني',
};

export function trCity(city: string | undefined, isAr: boolean): string {
  if (!city) return isAr ? 'غير محدد' : 'Not given';
  if (!isAr) return city;
  return CITY_AR[city] ?? CITY_AR[city.trim()] ?? city;
}

export function trBranch(branch: string | undefined, isAr: boolean): string {
  return trCity(branch, isAr);
}

export function trCarType(carType: string | undefined, isAr: boolean): string {
  if (!carType) return isAr ? 'غير مخصص' : 'Unassigned';
  if (!isAr) return carType;
  return CAR_TYPE_AR[carType] ?? CAR_TYPE_AR[carType.trim()] ?? carType;
}

export function trDriverStatus(status: string, isAr: boolean): string {
  if (!isAr) return status;
  if (status === 'Current') return 'حالي';
  if (status === 'Left') return 'مغادر';
  if (status === 'Fired') return 'مفصول';
  return status;
}

export function trTripStatus(status: string, isAr: boolean): string {
  if (!isAr) return status;
  if (status === 'Scheduled') return 'مجدولة';
  if (status === 'In Transit') return 'قيد النقل';
  if (status === 'Completed') return 'مكتملة';
  if (status === 'Cancelled') return 'ملغاة';
  return status;
}

export function trCustomerCarStatus(status: string, isAr: boolean): string {
  if (!isAr) return status;
  if (status === 'Delivered') return 'تم التسليم';
  if (status === 'Present Here') return 'موجودة هنا';
  return status;
}

export function trIssueStatus(status: string, isAr: boolean): string {
  if (!isAr) return status;
  if (status === 'Open') return 'مفتوحة';
  if (status === 'Resolved') return 'تم الحل';
  return status;
}

export function trIssueText(text: string | undefined, isAr: boolean): string {
  if (!text) return '—';
  if (!isAr) return text;
  return ISSUE_AR[text.trim()] ?? text;
}

export function trDriverPenaltyStatus(status: string, isAr: boolean): string {
  if (!isAr) return status;
  if (status === 'Outstanding') return 'مستحقة';
  if (status === 'Deducted') return 'مخصومة';
  if (status === 'Waived') return 'معفى';
  return status;
}

export function trPenaltyType(type: string | undefined, isAr: boolean): string {
  if (!type) return '—';
  if (!isAr) return type;
  return DRIVER_PENALTY_TYPE_AR[type.trim()] ?? type;
}

export function trCarPenaltyStatus(status: string, isAr: boolean): string {
  if (!isAr) return status;
  if (status === 'Unpaid') return 'غير مدفوعة';
  if (status === 'Paid') return 'مدفوعة';
  if (status === 'Disputed') return 'معترض عليها';
  return status;
}

export function trInvoiceStatus(status: string, isAr: boolean): string {
  if (!isAr) return status;
  if (status === 'Draft') return 'مسودة';
  if (status === 'Sent') return 'مرسلة';
  if (status === 'Paid') return 'مدفوعة';
  if (status === 'Overdue') return 'متأخرة';
  return status;
}

export function trPaymentMethod(method: string | undefined, isAr: boolean): string {
  if (!method) return '—';
  if (!isAr) return method;
  if (method === 'Cash') return 'نقداً';
  if (method === 'Bank Transfer') return 'تحويل بنكي';
  if (method === 'Cheque') return 'شيك';
  return method;
}

export function trVoucherSource(source: string, isAr: boolean): string {
  if (!isAr) return source;
  if (source === 'Exchange Order') return 'أمر صرف';
  if (source === 'Monthly Cash') return 'كشف النقد الشهري';
  return source;
}

export function trCurrency(isAr: boolean): string {
  return isAr ? 'ر.س' : 'SAR';
}
