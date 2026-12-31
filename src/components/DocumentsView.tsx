import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  File,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  deleteStoredDocument,
  DOCUMENT_ACCEPT,
  formatFileSize,
  inferMimeType,
  listStoredDocuments,
  saveStoredDocument,
  validateDocumentFile,
  type DocumentCategory,
  type StoredDocument,
} from '../utils/documentsStore';
import { formatDateDisplay, makeSafeId } from '../utils/formatters';
import { Modal } from './Modal';

const CATEGORIES: Array<{ id: DocumentCategory | 'all'; labelEn: string; labelAr: string }> = [
  { id: 'all', labelEn: 'All Documents', labelAr: 'جميع المستندات' },
  { id: 'iqama', labelEn: 'Iqama & IDs', labelAr: 'الإقامات والهويات' },
  { id: 'vehicle', labelEn: 'Vehicle / Istimara', labelAr: 'المركبات والاستمارات' },
  { id: 'insurance', labelEn: 'Insurance', labelAr: 'التأمين' },
  { id: 'contracts', labelEn: 'Contracts', labelAr: 'العقود' },
  { id: 'fines', labelEn: 'Traffic Fines', labelAr: 'المخالفات المرورية' },
  { id: 'payroll', labelEn: 'Payroll & Receipts', labelAr: 'الرواتب والإيصالات' },
  { id: 'other', labelEn: 'Other', labelAr: 'أخرى' },
];

const CATEGORY_MAP = new Map(CATEGORIES.map((c) => [c.id, c]));

function renderFileIcon(mimeType: string) {
  if (mimeType.startsWith('image/')) return <FileImage className="w-5 h-5 text-emerald-600 shrink-0" />;
  if (mimeType === 'application/pdf') return <FileText className="w-5 h-5 text-red-600 shrink-0" />;
  if (mimeType.includes('sheet') || mimeType.includes('excel') || mimeType.includes('csv')) {
    return <FileSpreadsheet className="w-5 h-5 text-emerald-700 shrink-0" />;
  }
  if (mimeType.includes('word') || mimeType.includes('document')) {
    return <FileText className="w-5 h-5 text-blue-700 shrink-0" />;
  }
  return <File className="w-5 h-5 text-slate-500 shrink-0" />;
}

export function DocumentsView() {
  const { showToast } = useWorkspace();
  const { isAr, t } = useLanguage();

  const [docs, setDocs] = useState<StoredDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('iqama');
  const [relatedTo, setRelatedTo] = useState('');
  const [monthKey, setMonthKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<StoredDocument | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void listStoredDocuments()
      .then((items) => {
        if (active) setDocs(items);
      })
      .catch(() => {
        if (active) showToast(t('Could not load saved documents.', 'تعذر تحميل المستندات المحفوظة.'), 'error');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast, t]);

  // Manage object URL lifecycle safely for document previews
  useEffect(() => {
    if (!previewDoc) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(previewDoc.blob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [previewDoc]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q) ||
        d.relatedTo.toLowerCase().includes(q) ||
        d.monthKey.toLowerCase().includes(q) ||
        d.notes.toLowerCase().includes(q)
      );
    });
  }, [docs, categoryFilter, search]);

  const totalBytes = useMemo(() => docs.reduce((s, d) => s + (d.sizeBytes || 0), 0), [docs]);

  const openUploadWithFile = (file?: File) => {
    if (file) {
      const err = validateDocumentFile(file);
      if (err) {
        showToast(err, 'error');
        return;
      }
      setSelectedFile(file);
      const baseName = file.name.replace(/\.[^.]+$/, '');
      setTitle((prev) => prev || baseName);
    } else {
      setSelectedFile(null);
      setTitle('');
    }
    setRelatedTo('');
    setNotes('');
    setMonthKey(new Date().toISOString().slice(0, 7));
    setUploadOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      showToast(t('Please select a file to save.', 'يرجى اختيار ملف لحفظه.'), 'error');
      return;
    }
    const err = validateDocumentFile(selectedFile);
    if (err) {
      showToast(err, 'error');
      return;
    }
    setSaving(true);
    try {
      const doc: StoredDocument = {
        id: makeSafeId('doc'),
        title: title.trim() || selectedFile.name,
        fileName: selectedFile.name,
        mimeType: inferMimeType(selectedFile),
        sizeBytes: selectedFile.size,
        category,
        relatedTo: relatedTo.trim(),
        monthKey: monthKey.trim(),
        notes: notes.trim(),
        uploadedAt: new Date().toISOString(),
        blob: selectedFile,
      };
      await saveStoredDocument(doc);
      setDocs((prev) => [doc, ...prev]);
      setUploadOpen(false);
      setSelectedFile(null);
      setTitle('');
      setRelatedTo('');
      setNotes('');
      showToast(t('Document saved safely on this device.', 'تم حفظ المستند بأمان على هذا الجهاز.'));
    } catch {
      showToast(t('Failed to save document.', 'فشل حفظ المستند.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = (doc: StoredDocument) => {
    const url = URL.createObjectURL(doc.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteStoredDocument(id);
      setDocs((prev) => prev.filter((d) => d.id !== id));
      setConfirmDeleteId(null);
      showToast(t('Document removed.', 'تم حذف المستند.'), 'info');
    } catch {
      showToast(t('Could not delete document.', 'تعذر حذف المستند.'), 'error');
    }
  };

  const canPreview = (doc: StoredDocument) =>
    doc.mimeType.startsWith('image/') || doc.mimeType === 'application/pdf';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {t('Documents Vault', 'أرشيف المستندات')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {t(
              'Keep Iqamas, vehicle Istimaras, insurance policies, contracts, fine notices, and salary receipts safely stored offline on this device.',
              'احفظ الإقامات والاستمارات ووثائق التأمين والعقود وإشعارات المخالفات وإيصالات الرواتب بأمان على هذا الجهاز.'
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openUploadWithFile()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer whitespace-nowrap self-start sm:self-auto no-print"
        >
          <Plus className="w-3.5 h-3.5" />
          {t('Keep New Document', 'حفظ مستند جديد')}
        </button>
      </div>

      {/* Summary strip + Dropzone */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 no-print">
        <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
            <HardDrive className="w-5 h-5 text-[#A17A28]" />
          </div>
          <div>
            <div className="text-xs text-slate-500">{t('Saved Documents', 'المستندات المحفوظة')}</div>
            <div className="text-lg font-semibold font-mono text-slate-900">
              {docs.length}{' '}
              <span className="text-xs font-normal text-slate-500">({formatFileSize(totalBytes)})</span>
            </div>
            <div className="text-[11px] text-slate-500">
              {t('Stored offline in local vault', 'محفوظة محلياً وتعمل بدون إنترنت')}
            </div>
          </div>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) openUploadWithFile(f);
          }}
          onClick={() => openUploadWithFile()}
          className="lg:col-span-2 border-2 border-dashed border-slate-300 hover:border-[#A17A28] hover:bg-amber-50/40 rounded-lg p-4 flex items-center justify-center gap-3 cursor-pointer transition-colors"
        >
          <Upload className="w-5 h-5 text-[#A17A28] shrink-0" />
          <div className="text-xs">
            <span className="font-semibold text-slate-900">
              {t('Drag & drop or click to keep a document', 'اسحب وأفلت أو اضغط لحفظ مستند')}
            </span>
            <span className="text-slate-500 block mt-0.5">
              {t('Supports PDF, Word, Excel, CSV, PNG, JPG, WEBP, TXT (max 15 MB)', 'يدعم PDF وWord وExcel وCSV والصور (بحد أقصى 15 ميجابايت)')}
            </span>
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isAr ? cat.labelAr : cat.labelEn}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64 shrink-0">
          <Search
            className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
              isAr ? 'right-3' : 'left-3'
            }`}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search title, plate, driver...', 'ابحث بالعنوان أو اللوحة أو السائق...')}
            className={`w-full py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 ${
              isAr ? 'pr-9 pl-3' : 'pl-9 pr-3'
            }`}
          />
        </div>
      </div>

      {/* Documents List */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-500">
            {t('Loading documents...', 'جارٍ تحميل المستندات...')}
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-14 text-center px-4">
            <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <div className="text-sm font-medium text-slate-700">
              {docs.length === 0
                ? t('No documents saved yet', 'لا توجد مستندات محفوظة بعد')
                : t('No documents match your filter', 'لا توجد مستندات مطابقة للبحث')}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {t(
                'Upload scanned Iqamas, vehicle Istimaras, contracts, traffic fine notices, or monthly receipts to keep them organized.',
                'ارفع الإقامات والاستمارات والعقود وإشعارات المخالفات أو الإيصالات الشهرية لحفظها وتنظيمها هنا.'
              )}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">{t('Document', 'المستند')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Category', 'التصنيف')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Linked To', 'مرتبط بـ')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Month', 'الشهر')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Size', 'الحجم')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Saved', 'تاريخ الحفظ')}</th>
                  <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.map((doc) => {
                  const catMeta = CATEGORY_MAP.get(doc.category);
                  const isConfirming = confirmDeleteId === doc.id;
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="flex items-start gap-2.5">
                          {renderFileIcon(doc.mimeType)}
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate max-w-[260px]">{doc.title}</div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[260px] font-mono">
                              {doc.fileName}
                            </div>
                            {doc.notes && (
                              <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">{doc.notes}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {catMeta ? (isAr ? catMeta.labelAr : catMeta.labelEn) : doc.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {doc.relatedTo || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {doc.monthKey || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {formatFileSize(doc.sizeBytes)}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {formatDateDisplay(doc.uploadedAt.slice(0, 10))}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                        {isConfirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDelete(doc.id)}
                              className="px-2 py-1 text-[11px] font-semibold text-white bg-red-600 rounded cursor-pointer"
                            >
                              {t('Delete', 'حذف')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 rounded cursor-pointer"
                            >
                              {t('Cancel', 'إلغاء')}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            {canPreview(doc) && (
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                                title={t('Preview', 'معاينة')}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDownload(doc)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title={t('Download', 'تنزيل')}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(doc.id)}
                              className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                              title={t('Delete', 'حذف')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Upload Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => !saving && setUploadOpen(false)}
        title={t('Keep New Document', 'حفظ مستند جديد')}
        subtitle={t('Files are stored securely on this device for offline access.', 'تُحفظ الملفات بأمان على هذا الجهاز للوصول إليها دون إنترنت.')}
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 hover:border-[#A17A28] rounded-xl p-4 text-center cursor-pointer transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={DOCUMENT_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const err = validateDocumentFile(file);
                if (err) {
                  showToast(err, 'error');
                  return;
                }
                setSelectedFile(file);
                if (!title.trim()) {
                  setTitle(file.name.replace(/\.[^.]+$/, ''));
                }
                e.target.value = '';
              }}
            />
            <Upload className="w-6 h-6 text-[#A17A28] mx-auto" />
            <div className="text-xs font-semibold text-slate-900 mt-1.5">
              {selectedFile
                ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                : t('Click to choose file (PDF, Word, Excel, Image)', 'اضغط لاختيار ملف (PDF، Word، Excel، صورة)')}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">{t('Document Title', 'عنوان المستند')}</span>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t('e.g. Driver Iqama — Ahmad Ali', 'مثال: إقامة سائق — أحمد علي')}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Category', 'التصنيف')}</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="mt-1 w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {CATEGORIES.filter((c) => c.id !== 'all').map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {isAr ? cat.labelAr : cat.labelEn}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs font-medium text-slate-700">{t('Month', 'الشهر')}</span>
              <input
                type="month"
                value={monthKey}
                onChange={(e) => setMonthKey(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">
                {t('Linked Driver, Employee, or Plate No (optional)', 'مرتبط بسائق أو موظف أو رقم لوحة (اختياري)')}
              </span>
              <input
                value={relatedTo}
                onChange={(e) => setRelatedTo(e.target.value)}
                placeholder={t('e.g. ABC 1234 / EMP-001 / DAYIM', 'مثال: ABC 1234 / EMP-001 / DAYIM')}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-slate-700">{t('Notes (optional)', 'ملاحظات (اختياري)')}</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              disabled={saving}
              onClick={() => setUploadOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
            >
              {t('Cancel', 'إلغاء')}
            </button>
            <button
              type="submit"
              disabled={saving || !selectedFile}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {saving ? t('Saving...', 'جارٍ الحفظ...') : t('Save Document', 'حفظ المستند')}
            </button>
          </div>
        </form>
      </Modal>

      {/* Safe Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title ?? ''}
        subtitle={previewDoc ? `${previewDoc.fileName} · ${formatFileSize(previewDoc.sizeBytes)}` : ''}
        maxWidth="3xl"
      >
        {previewDoc && previewUrl && (
          <div className="space-y-3">
            {previewDoc.mimeType.startsWith('image/') ? (
              <div className="bg-slate-100 rounded-lg p-3 flex items-center justify-center max-h-[65vh] overflow-auto">
                <img
                  src={previewUrl}
                  alt={previewDoc.title}
                  className="max-h-[60vh] w-auto object-contain rounded"
                />
              </div>
            ) : (
              <iframe
                src={previewUrl}
                title={previewDoc.title}
                className="w-full h-[65vh] rounded-lg border border-slate-200 bg-slate-50"
              />
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => handleDownload(previewDoc)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                {t('Download File', 'تنزيل الملف')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
