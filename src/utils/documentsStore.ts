export type DocumentCategory =
  | 'iqama'
  | 'vehicle'
  | 'insurance'
  | 'contracts'
  | 'fines'
  | 'payroll'
  | 'other';

export interface StoredDocument {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: DocumentCategory;
  relatedTo: string;
  monthKey: string;
  notes: string;
  uploadedAt: string;
  blob: Blob;
}

export const DOCUMENT_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.csv,.png,.jpg,.jpeg,.webp,.txt';

export const MAX_DOCUMENT_BYTES = 15 * 1024 * 1024; // 15 MB per file

const ALLOWED_EXTENSIONS = new Set([
  'pdf',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'csv',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'txt',
]);

const DB_NAME = 'al-esnad-documents-v1';
const DB_VERSION = 1;
const STORE_NAME = 'documents';

function openDocsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('category', 'category', { unique: false });
        store.createIndex('uploadedAt', 'uploadedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open document storage.'));
  });
}

export function validateDocumentFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return 'Unsupported file type. Allowed: PDF, Word, Excel, CSV, PNG, JPG, WEBP, TXT.';
  }
  if (file.size === 0) {
    return 'Selected file is empty.';
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return 'File is too large (maximum 15 MB per document).';
  }
  return null;
}

export function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'pdf':
      return 'application/pdf';
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'txt':
      return 'text/plain';
    case 'csv':
      return 'text/csv';
    case 'xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'xls':
      return 'application/vnd.ms-excel';
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'doc':
      return 'application/msword';
    default:
      return 'application/octet-stream';
  }
}

export async function listStoredDocuments(): Promise<StoredDocument[]> {
  const db = await openDocsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = Array.isArray(req.result) ? (req.result as StoredDocument[]) : [];
      items.sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
      resolve(items);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to load documents.'));
    tx.oncomplete = () => db.close();
  });
}

export async function saveStoredDocument(doc: StoredDocument): Promise<void> {
  const db = await openDocsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(doc);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save document.'));
    };
  });
}

export async function deleteStoredDocument(id: string): Promise<void> {
  const db = await openDocsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete document.'));
    };
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
