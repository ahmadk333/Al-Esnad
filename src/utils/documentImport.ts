import * as XLSX from 'xlsx';
import { readExcelFile, type ParsedWorkbook } from './excelImport';

export const IMPORT_ACCEPT = '.xlsx,.xls,.csv,.docx,.pdf';
export const MAX_IMPORT_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

const SAUDI_PLATE_INLINE_RE =
  /\b([A-Za-z]{2,4}\s*[-–—/]?\s*\d{1,4}|\d{1,4}\s*[-–—/]?\s*[A-Za-z]{2,4})\b/;
const AR_PLATE_INLINE_RE =
  /([\u0621-\u064A](?:\s+[\u0621-\u064A]){1,3}\s*[-–—/]?\s*\d{1,4}|\d{1,4}\s*[-–—/]?\s*[\u0621-\u064A](?:\s+[\u0621-\u064A]){1,3})/;
const DATE_INLINE_RE =
  /\b(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/;
const AMOUNT_INLINE_RE =
  /(?:SAR|SR|ر\.?\s*س\.?)?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(?:SAR|SR|ر\.?\s*س\.?)?/gi;

export type ImportFileKind = 'excel' | 'word' | 'pdf';

export function detectImportFileKind(file: File): ImportFileKind | null {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
    return 'excel';
  }
  if (lower.endsWith('.docx')) {
    return 'word';
  }
  if (lower.endsWith('.pdf')) {
    return 'pdf';
  }
  return null;
}

function makeUniqueSheetName(base: string, existing: Set<string>): string {
  const cleaned = base.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Sheet';
  let name = cleaned;
  let i = 2;
  while (existing.has(name)) {
    const suffix = ` ${i}`;
    name = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    i += 1;
  }
  existing.add(name);
  return name;
}

function normalizeGrid(rows: string[][]): string[][] {
  const cleaned = rows
    .map((r) => r.map((c) => c.replace(/\s+/g, ' ').trim()))
    .filter((r) => r.some(Boolean));
  if (!cleaned.length) return [];
  const maxCols = cleaned.reduce((m, r) => Math.max(m, r.length), 0);
  return cleaned.map((r) => (r.length < maxCols ? [...r, ...Array(maxCols - r.length).fill('')] : r));
}

function parseTextLinesToGrid(lines: string[]): string[][] {
  const rows: string[][] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    let cells: string[];
    if (line.includes('\t')) {
      cells = line.split('\t');
    } else if (line.includes('|')) {
      cells = line.split('|').filter((c, idx, arr) => !((idx === 0 || idx === arr.length - 1) && !c.trim()));
    } else if (/\s{2,}/.test(line)) {
      cells = line.split(/\s{2,}/);
    } else if (line.includes(',')) {
      cells = line.split(',');
    } else {
      cells = [line];
    }
    const trimmed = cells.map((c) => c.trim());
    if (trimmed.some(Boolean)) rows.push(trimmed);
  }
  return normalizeGrid(rows);
}

/**
 * Fallback detector for unstructured PDF / Word text lines containing Saudi plates,
 * dates, and monetary amounts (e.g. traffic fine notices or penalty memos).
 */
function extractViolationRowsFromLines(lines: string[]): string[][] {
  const results: string[][] = [];
  for (const line of lines) {
    const trimmed = line.replace(/\s+/g, ' ').trim();
    if (!trimmed) continue;
    const plateMatch = trimmed.match(SAUDI_PLATE_INLINE_RE) || trimmed.match(AR_PLATE_INLINE_RE);
    if (!plateMatch) continue;
    const plateNo = plateMatch[1].replace(/\s+/g, ' ').trim();

    const dateMatch = trimmed.match(DATE_INLINE_RE);
    const dateStr = dateMatch ? dateMatch[1] : '';

    // Find a plausible SAR amount (excluding the plate digits or year/date numbers)
    let amountStr = '';
    const amountMatches = Array.from(trimmed.matchAll(AMOUNT_INLINE_RE));
    for (const m of amountMatches) {
      const full = m[0];
      const numRaw = m[1].replace(/,/g, '');
      const n = Number(numRaw);
      if (!Number.isFinite(n) || n <= 0 || n > 100000) continue;
      if (plateNo.includes(numRaw)) continue;
      if (dateStr && dateStr.includes(numRaw)) continue;
      // Prefer numbers tagged with SAR/ر.س or >= 50
      if (/sar|sr|ر\.?\s*س/i.test(full) || n >= 50) {
        amountStr = numRaw;
        if (/sar|sr|ر\.?\s*س/i.test(full)) break;
      }
    }

    if (!amountStr) continue;
    const violationMatch = trimmed.match(/\b(\d{8,14})\b/);
    const violationNo = violationMatch ? violationMatch[1] : '';
    results.push([plateNo, amountStr, dateStr, violationNo, trimmed.slice(0, 140), 'Unpaid']);
  }

  if (results.length === 0) return [];
  return [['Plate No', 'Amount', 'Date', 'Violation No', 'Remarks', 'Status'], ...results];
}

function appendGridAsSheet(
  wb: XLSX.WorkBook,
  existingNames: Set<string>,
  preferredName: string,
  grid: string[][]
): void {
  if (!grid.length) return;
  const sheetName = makeUniqueSheetName(preferredName, existingNames);
  const ws = XLSX.utils.aoa_to_sheet(grid);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
}

/**
 * Safely parses Word (.docx) files completely client-side.
 * HTML output from mammoth is parsed strictly inside a detached DOMParser document
 * and converted into plain text cell arrays — never injected into the live DOM.
 */
async function readWordAsWorkbook(file: File): Promise<ParsedWorkbook> {
  const mammothMod = await import('mammoth');
  const mammoth = mammothMod.default ?? mammothMod;
  const arrayBuffer = await file.arrayBuffer();

  const htmlResult = await mammoth.convertToHtml({ arrayBuffer });
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlResult.value || '', 'text/html');

  const wb = XLSX.utils.book_new();
  const existingNames = new Set<string>();

  const tables = Array.from(doc.querySelectorAll('table'));
  tables.forEach((table, idx) => {
    const trList = Array.from(table.querySelectorAll('tr'));
    const rawRows: string[][] = [];
    for (const tr of trList) {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((cell) =>
        (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
      );
      if (cells.some(Boolean)) rawRows.push(cells);
    }
    const grid = normalizeGrid(rawRows);
    if (grid.length > 0) {
      appendGridAsSheet(wb, existingNames, `Word Table ${idx + 1}`, grid);
    }
  });

  // Also grab non-table text lines for unstructured documents or fallback extraction
  const rawTextRes = await mammoth.extractRawText({ arrayBuffer });
  const textLines = (rawTextRes.value || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (tables.length === 0 && textLines.length > 0) {
    const lineGrid = parseTextLinesToGrid(textLines);
    const hasMultiCol = lineGrid.some((r) => r.length >= 2);
    if (hasMultiCol) {
      appendGridAsSheet(wb, existingNames, 'Word Content', lineGrid);
    }
    const violationGrid = extractViolationRowsFromLines(textLines);
    if (violationGrid.length > 1) {
      appendGridAsSheet(wb, existingNames, 'Car Penalties', violationGrid);
    } else if (!hasMultiCol) {
      appendGridAsSheet(wb, existingNames, 'Word Content', lineGrid);
    }
  }

  return {
    sheetNames: wb.SheetNames,
    workbook: wb,
  };
}

interface PdfTextToken {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Parses PDF (.pdf) files completely client-side and offline using a Vite-bundled worker.
 * Reconstructs table rows by grouping text items along shared Y-coordinates
 * and splitting columns across horizontal X gaps.
 */
async function readPdfAsWorkbook(file: File): Promise<ParsedWorkbook> {
  const [pdfjsLib, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const allGridRows: string[][] = [];
  const allPlainLines: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    const tokens: PdfTextToken[] = [];
    for (const item of content.items) {
      if (!('str' in item)) continue;
      const text = (item.str || '').trim();
      if (!text) continue;
      const tx = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
      tokens.push({
        str: text,
        x: Number(tx[4]) || 0,
        y: Number(tx[5]) || 0,
        width: Number(item.width) || 0,
        height: Number(item.height) || 8,
      });
    }

    // Group tokens into lines using a Y tolerance
    tokens.sort((a, b) => {
      if (Math.abs(b.y - a.y) > 4.5) return b.y - a.y;
      return a.x - b.x;
    });

    const lines: PdfTextToken[][] = [];
    for (const tok of tokens) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last[0].y - tok.y) <= 4.5) {
        last.push(tok);
      } else {
        lines.push([tok]);
      }
    }

    for (const lineTokens of lines) {
      lineTokens.sort((a, b) => a.x - b.x);

      // Build plain line string for unstructured regex fallback
      const plainLine = lineTokens.map((t) => t.str).join(' ').replace(/\s+/g, ' ').trim();
      if (plainLine) allPlainLines.push(plainLine);

      // Merge close tokens into the same cell; start a new cell on horizontal gaps
      const cells: string[] = [];
      let currentCell = '';
      let prevEndX = -Infinity;

      for (const tok of lineTokens) {
        const gap = tok.x - prevEndX;
        const splitThreshold = Math.max(10, (tok.height || 8) * 1.15);
        if (currentCell && gap > splitThreshold) {
          cells.push(currentCell.trim());
          currentCell = tok.str;
        } else {
          currentCell = currentCell ? `${currentCell} ${tok.str}` : tok.str;
        }
        prevEndX = Math.max(prevEndX, tok.x + Math.max(tok.width, tok.str.length * 3.5));
      }
      if (currentCell.trim()) cells.push(currentCell.trim());

      if (cells.some(Boolean)) {
        allGridRows.push(cells);
      }
    }
  }

  const wb = XLSX.utils.book_new();
  const existingNames = new Set<string>();

  const grid = normalizeGrid(allGridRows);
  if (grid.length > 0) {
    appendGridAsSheet(wb, existingNames, 'PDF Data', grid);
  }

  const violationGrid = extractViolationRowsFromLines(allPlainLines);
  if (violationGrid.length > 1) {
    appendGridAsSheet(wb, existingNames, 'Car Penalties', violationGrid);
  }

  return {
    sheetNames: wb.SheetNames,
    workbook: wb,
  };
}

/**
 * Unified offline-safe file reader for Excel (.xlsx/.xls/.csv), Word (.docx), and PDF (.pdf).
 */
export async function readDocumentAsWorkbook(file: File): Promise<ParsedWorkbook> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('File is too large (maximum 25 MB).');
  }
  const kind = detectImportFileKind(file);
  if (!kind) {
    throw new Error('Unsupported file type. Please choose Excel, CSV, Word (.docx), or PDF.');
  }
  if (kind === 'excel') {
    return readExcelFile(file);
  }
  if (kind === 'word') {
    return readWordAsWorkbook(file);
  }
  return readPdfAsWorkbook(file);
}
