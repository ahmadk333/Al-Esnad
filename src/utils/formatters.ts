export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const MONTH_KEY_PATTERN = /^[0-9]{4}-[0-9]{2}$/;

export function formatSAR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-SA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatSARInt(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-SA', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatDateDisplay(iso?: string): string {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function sanitizeString(value: string | undefined, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

export function sanitizeAmount(value: number, max = 1000000): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.round(value * 100) / 100, max);
}

export function daysBetween(startIso?: string, endIso?: string): number | null {
  if (!startIso) return null;
  const start = new Date(`${startIso}T00:00:00`);
  if (Number.isNaN(start.getTime())) return null;
  const end = endIso ? new Date(`${endIso}T00:00:00`) : new Date();
  if (Number.isNaN(end.getTime())) return null;
  return Math.max(0, Math.floor((end.getTime() - start.getTime()) / 86400000));
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number | undefined | null)[][]): void {
  const escapeCell = (cell: string | number | undefined | null): string => {
    const str = cell === undefined || cell === null ? '' : String(cell);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  // Add UTF-8 BOM so Microsoft Excel opens Arabic text cleanly
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// Convert numeric amount to English words for official Exchange Orders
export function amountToEnglishWords(rawAmount: number): string {
  const n = Math.floor(Math.max(0, Number.isFinite(rawAmount) ? rawAmount : 0));
  const halalas = Math.round((rawAmount - n) * 100);
  if (n === 0 && halalas === 0) return 'Zero Saudi Riyals Only';

  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const below1000 = (num: number): string => {
    let str = '';
    if (num >= 100) {
      str += `${ones[Math.floor(num / 100)]} Hundred`;
      num %= 100;
      if (num > 0) str += ' ';
    }
    if (num >= 20) {
      str += tens[Math.floor(num / 10)];
      num %= 10;
      if (num > 0) str += `-${ones[num]}`;
    } else if (num > 0) {
      str += ones[num];
    }
    return str;
  };

  let rem = n;
  const parts: string[] = [];
  if (rem >= 1_000_000) {
    parts.push(`${below1000(Math.floor(rem / 1_000_000))} Million`);
    rem %= 1_000_000;
  }
  if (rem >= 1000) {
    parts.push(`${below1000(Math.floor(rem / 1000))} Thousand`);
    rem %= 1000;
  }
  if (rem > 0) {
    parts.push(below1000(rem));
  }

  let result = `${parts.join(' ')} Saudi Riyal${n === 1 ? '' : 's'}`;
  if (halalas > 0) {
    result += ` and ${below1000(halalas)} Halala${halalas === 1 ? '' : 's'}`;
  }
  return `${result} Only`;
}

// Convert numeric amount to Arabic words for official Al Esnad Exchange Orders (أمر صرف)
export function amountToArabicWords(rawAmount: number): string {
  const n = Math.floor(Math.max(0, Number.isFinite(rawAmount) ? rawAmount : 0));
  if (n === 0) return 'صفر ريال سعودي فقط لا غير';
  if (n === 1000) return 'ألف ريال سعودي فقط لا غير';
  if (n === 500) return 'خمسمائة ريال سعودي فقط لا غير';
  if (n === 1200) return 'ألف ومائتان ريال سعودي فقط لا غير';
  if (n === 2000) return 'ألفان ريال سعودي فقط لا غير';

  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة',
    'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];

  const below1000 = (num: number): string => {
    const out: string[] = [];
    const h = Math.floor(num / 100);
    const r = num % 100;
    if (h > 0) out.push(hundreds[h]);
    if (r > 0) {
      if (r < 20) {
        out.push(ones[r]);
      } else {
        const o = r % 10;
        const t = Math.floor(r / 10);
        if (o > 0) out.push(`${ones[o]} و${tens[t]}`);
        else out.push(tens[t]);
      }
    }
    return out.join(' و');
  };

  const parts: string[] = [];
  let rem = n;
  if (rem >= 1_000_000) {
    const m = Math.floor(rem / 1_000_000);
    parts.push(m === 1 ? 'مليون' : m === 2 ? 'مليونان' : `${below1000(m)} ملايين`);
    rem %= 1_000_000;
  }
  if (rem >= 1000) {
    const th = Math.floor(rem / 1000);
    parts.push(th === 1 ? 'ألف' : th === 2 ? 'ألفان' : th <= 10 ? `${below1000(th)} آلاف` : `${below1000(th)} ألف`);
    rem %= 1000;
  }
  if (rem > 0) parts.push(below1000(rem));

  return `${parts.join(' و')} ريال سعودي فقط لا غير`;
}
