import React, { useEffect, useMemo, useState } from 'react';
import { Download, Edit2, FileSpreadsheet, Plus, Printer, Search, Trash2 } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { openPrintPreview } from '../utils/printPreview';
import type { Invoice, InvoiceItem, InvoiceStatus, PaymentMethod, Quotation } from '../types/domain';
import {
  amountToArabicWords,
  amountToEnglishWords,
  exportToCsv,
  formatDateDisplay,
  formatSAR,
  makeSafeId,
} from '../utils/formatters';
import { trBranch, trCurrency, trInvoiceStatus, trPaymentMethod } from '../utils/i18n';
import { BrandLogo } from './BrandLogo';
import { Modal } from './Modal';

function computeTotals(inv: Invoice) {
  const subtotal = inv.items.reduce((acc, it) => acc + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0);
  const discount = Math.min(subtotal, Math.max(0, Number(inv.discount) || 0));
  const taxable = Math.max(0, subtotal - discount);
  const vatAmount = inv.vatEnabled ? taxable * ((Number(inv.vatRate) || 15) / 100) : 0;
  const total = taxable + vatAmount;
  return { subtotal, discount, taxable, vatAmount, total };
}

const STATUS_STYLE: Record<InvoiceStatus, string> = {
  Draft: 'bg-slate-100 text-slate-700',
  Sent: 'bg-blue-50 text-blue-700',
  Paid: 'bg-emerald-50 text-emerald-700',
  Overdue: 'bg-red-50 text-red-700',
};

export function InvoicesView() {
  const { isAr, t } = useLanguage();
  const { invoices, quotations, settings, saveInvoice, deleteInvoice } = useWorkspace();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | InvoiceStatus>('All');
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [preview, setPreview] = useState<Invoice | null>(null);

  useEffect(() => {
    if (!preview) return;
    document.body.classList.add('printing-modal');
    return () => {
      document.body.classList.remove('printing-modal');
    };
  }, [preview]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== 'All' && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.poRef ?? '').toLowerCase().includes(q) ||
        inv.items.some((it) => it.description.toLowerCase().includes(q) || (it.plateOrRoute ?? '').toLowerCase().includes(q))
      );
    });
  }, [invoices, search, statusFilter]);

  const summary = useMemo(() => {
    let billed = 0;
    let paid = 0;
    let unpaid = 0;
    for (const inv of invoices) {
      const { total } = computeTotals(inv);
      billed += total;
      if (inv.status === 'Paid') paid += total;
      else if (inv.status !== 'Draft') unpaid += total;
    }
    return { billed, paid, unpaid };
  }, [invoices]);

  const nextInvoiceNo = () => `INV-2026-${String(invoices.length + 1).padStart(3, '0')}`;

  const openAdd = () => {
    const today = new Date().toISOString().slice(0, 10);
    setIsNew(true);
    setEditing({
      id: makeSafeId('inv'),
      invoiceNo: nextInvoiceNo(),
      issueDate: today,
      dueDate: today,
      customerName: '',
      customerVatNo: '',
      customerAddress: '',
      poRef: '',
      branch: settings.headOffice || 'Jeddah',
      vatEnabled: true,
      vatRate: 15,
      discount: 0,
      status: 'Draft',
      paymentMethod: 'Bank Transfer',
      notes: '',
      items: [
        {
          id: makeSafeId('li'),
          description: 'Vehicle Transportation Service',
          plateOrRoute: 'Jeddah → Riyadh',
          quantity: 1,
          unitPrice: 0,
        },
      ],
    });
  };

  const openFromQuotation = (quote: Quotation) => {
    const today = new Date().toISOString().slice(0, 10);
    setIsNew(true);
    setEditing({
      id: makeSafeId('inv'),
      invoiceNo: nextInvoiceNo(),
      issueDate: today,
      dueDate: today,
      customerName: quote.customerName,
      customerVatNo: '',
      customerAddress: quote.addressedTo || '',
      poRef: quote.refNo || '',
      branch: quote.branch || 'Jeddah',
      vatEnabled: true,
      vatRate: 15,
      discount: 0,
      status: 'Draft',
      paymentMethod: 'Bank Transfer',
      notes: `Generated from quotation ${quote.refNo || quote.customerName}`,
      items: quote.items.map((it) => ({
        id: makeSafeId('li'),
        description: `${it.make} ${it.vehicleType} Transport`,
        plateOrRoute: `${it.plateNo} · ${it.origin || 'Jeddah'} → ${it.destination || 'TBD'}`,
        quantity: 1,
        unitPrice: it.rate || quote.unitRate || 0,
      })),
    });
  };

  const updateItem = (itemId: string, patch: Partial<InvoiceItem>) => {
    if (!editing) return;
    setEditing({
      ...editing,
      items: editing.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
    });
  };

  const addItemRow = () => {
    if (!editing) return;
    setEditing({
      ...editing,
      items: [
        ...editing.items,
        { id: makeSafeId('li'), description: '', plateOrRoute: '', quantity: 1, unitPrice: 0 },
      ],
    });
  };

  const removeItemRow = (itemId: string) => {
    if (!editing || editing.items.length <= 1) return;
    setEditing({ ...editing, items: editing.items.filter((it) => it.id !== itemId) });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.customerName.trim() || !editing.invoiceNo.trim()) return;
    await saveInvoice(editing, isNew);
    setEditing(null);
  };

  const handleExport = () => {
    exportToCsv(
      'al-esnad-invoices',
      ['Invoice No', 'Issue Date', 'Due Date', 'Customer', 'Branch', 'Subtotal (SAR)', 'Discount', 'VAT (SAR)', 'Total (SAR)', 'Status'],
      filtered.map((inv) => {
        const t = computeTotals(inv);
        return [
          inv.invoiceNo,
          inv.issueDate,
          inv.dueDate,
          inv.customerName,
          inv.branch,
          t.subtotal.toFixed(2),
          t.discount.toFixed(2),
          t.vatAmount.toFixed(2),
          t.total.toFixed(2),
          inv.status,
        ];
      })
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 pb-4 border-b border-slate-200 no-print">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">{t('Invoices', 'الفواتير الضريبية')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAr
              ? 'فواتير ضريبية ثنائية اللغة بشعار الشركة وبيانات البنك والطباعة المباشرة'
              : (
                <>
                  <span className="font-arabic">الفواتير الضريبية</span> · Bilingual VAT invoices with your logo, bank details &amp; PDF print view
                </>
              )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openPrintPreview}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            {t('Print', 'طباعة')}
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {t('Export CSV', 'تصدير CSV')}
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {t('New Invoice', 'فاتورة جديدة')}
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 hide-when-modal-print">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Total Billed (SAR)', `إجمالي المفوتر (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-slate-900 mt-1">{formatSAR(summary.billed)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Collected / Paid (SAR)', `المحصل / المدفوع (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-emerald-700 mt-1">{formatSAR(summary.paid)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">{t('Outstanding Sent/Overdue (SAR)', `المتبقي المرسل/المتأخر (${trCurrency(isAr)})`)}</p>
          <p className="text-xl font-semibold font-mono text-[#A17A28] mt-1">{formatSAR(summary.unpaid)}</p>
        </div>
      </div>

      {/* Filters + quick convert from quotation */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className={`w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 pointer-events-none ${
                isAr ? 'right-3' : 'left-3'
              }`}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('Search invoice # or customer...', 'ابحث برقم الفاتورة أو العميل...')}
              className={`py-1.5 text-xs bg-white border border-slate-200 rounded-lg w-56 focus:outline-none focus:border-slate-400 ${
                isAr ? 'pr-8 pl-3' : 'pl-8 pr-3'
              }`}
            />
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['All', 'Draft', 'Sent', 'Paid', 'Overdue'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  statusFilter === s ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s === 'All' ? t('All', 'الكل') : trInvoiceStatus(s, isAr)}
              </button>
            ))}
          </div>
        </div>

        {quotations.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-slate-500">{t('Create from quotation:', 'تحويل من عرض سعر:')}</span>
            {quotations.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => openFromQuotation(q)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-3 h-3 text-[#A17A28]" />
                {q.customerName} ({q.items.length})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden hide-when-modal-print">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">{t('No invoices yet', 'لا توجد فواتير بعد')}</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {t(
                `Create a new VAT tax invoice from scratch or convert one of your existing quotations (${quotations.map((q) => q.customerName).join(', ')}) in one click.`,
                `أنشئ فاتورة ضريبية جديدة أو حوّل أحد عروض الأسعار (${quotations.map((q) => q.customerName).join('، ')}) بنقرة واحدة.`
              )}
            </p>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              {t('Create First Invoice', 'إنشاء أول فاتورة')}
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">{t('Invoice No', 'رقم الفاتورة')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Issue Date', 'تاريخ الإصدار')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Customer', 'العميل')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Branch', 'الفرع')}</th>
                  <th className="py-2.5 px-4 font-medium">{t('Status', 'الحالة')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Subtotal', 'المجموع الفرعي')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('VAT', 'الضريبة')}</th>
                  <th className="py-2.5 px-4 font-medium text-right">{t('Total (SAR)', `الإجمالي (${trCurrency(isAr)})`)}</th>
                  <th className="py-2.5 px-4 font-medium text-right no-print">{t('Actions', 'إجراءات')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => {
                  const totals = computeTotals(inv);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-slate-900">{inv.invoiceNo}</td>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{formatDateDisplay(inv.issueDate)}</td>
                      <td className="py-2.5 px-4">
                        <div className="text-xs font-medium text-slate-900">{inv.customerName}</div>
                        <div className="text-[11px] text-slate-500">
                          {t(`${inv.items.length} line item(s)`, `${inv.items.length} بند`)}
                          {inv.poRef ? ` · ${t('Ref', 'مرجع')} ${inv.poRef}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">{trBranch(inv.branch, isAr)}</td>
                      <td className="py-2.5 px-4">
                        <span className={`inline-block px-2 py-0.5 text-[11px] font-medium rounded ${STATUS_STYLE[inv.status]}`}>
                          {trInvoiceStatus(inv.status, isAr)}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600">{formatSAR(totals.taxable)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-600">{formatSAR(totals.vatAmount)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs font-semibold text-slate-900">{formatSAR(totals.total)}</td>
                      <td className="py-2.5 px-4 text-right no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreview(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            {t('Print', 'طباعة')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsNew(false);
                              setEditing({ ...inv, items: inv.items.map((it) => ({ ...it })) });
                            }}
                            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                            title={t('Edit invoice', 'تعديل الفاتورة')}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteInvoice(inv.id)}
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                            title={t('Delete invoice', 'حذف الفاتورة')}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Invoice Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={isNew ? t('Create Tax Invoice', 'إنشاء فاتورة ضريبية') : t(`Edit Invoice — ${editing?.invoiceNo ?? ''}`, `تعديل الفاتورة — ${editing?.invoiceNo ?? ''}`)}
        subtitle={t('VAT, subtotal, and total in SAR update automatically.', 'يتم احتساب الضريبة والمجموع الفرعي والإجمالي تلقائياً.')}
        maxWidth="3xl"
      >
        {editing && (() => {
          const totals = computeTotals(editing);
          return (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('Invoice No *', 'رقم الفاتورة *')}</span>
                  <input
                    required
                    value={editing.invoiceNo}
                    onChange={(e) => setEditing({ ...editing, invoiceNo: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('Issue Date *', 'تاريخ الإصدار *')}</span>
                  <input
                    required
                    type="date"
                    value={editing.issueDate}
                    onChange={(e) => setEditing({ ...editing, issueDate: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('Status', 'الحالة')}</span>
                  <select
                    value={editing.status}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value as InvoiceStatus })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Draft">{trInvoiceStatus('Draft', isAr)}</option>
                    <option value="Sent">{trInvoiceStatus('Sent', isAr)}</option>
                    <option value="Paid">{trInvoiceStatus('Paid', isAr)}</option>
                    <option value="Overdue">{trInvoiceStatus('Overdue', isAr)}</option>
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-slate-700">{t('Customer Name *', 'اسم العميل *')}</span>
                  <input
                    required
                    value={editing.customerName}
                    onChange={(e) => setEditing({ ...editing, customerName: e.target.value })}
                    placeholder="Samarh / SixT / DAYIM"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('Customer VAT No', 'الرقم الضريبي للعميل')}</span>
                  <input
                    value={editing.customerVatNo ?? ''}
                    onChange={(e) => setEditing({ ...editing, customerVatNo: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('PO / Reference', 'رقم أمر الشراء / المرجع')}</span>
                  <input
                    value={editing.poRef ?? ''}
                    onChange={(e) => setEditing({ ...editing, poRef: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('Branch', 'الفرع')}</span>
                  <select
                    value={editing.branch}
                    onChange={(e) => setEditing({ ...editing, branch: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Jeddah">{trBranch('Jeddah', isAr)}</option>
                    <option value="Riyadh">{trBranch('Riyadh', isAr)}</option>
                    <option value="Dammam">{trBranch('Dammam', isAr)}</option>
                  </select>
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700">{t('Payment Method', 'طريقة الدفع')}</span>
                  <select
                    value={editing.paymentMethod ?? 'Bank Transfer'}
                    onChange={(e) => setEditing({ ...editing, paymentMethod: e.target.value as PaymentMethod })}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Bank Transfer">{trPaymentMethod('Bank Transfer', isAr)}</option>
                    <option value="Cash">{trPaymentMethod('Cash', isAr)}</option>
                    <option value="Cheque">{trPaymentMethod('Cheque', isAr)}</option>
                  </select>
                </label>
              </div>

              {/* Line items */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800">
                    {t(`Line Items (${editing.items.length})`, `البنود (${editing.items.length})`)}
                  </span>
                  <button
                    type="button"
                    onClick={addItemRow}
                    className="text-xs font-medium text-[#A17A28] hover:underline cursor-pointer"
                  >
                    {t('+ Add Line', '+ إضافة بند')}
                  </button>
                </div>
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3 text-left font-medium">{t('Description', 'الوصف')}</th>
                        <th className="py-2 px-3 text-left font-medium">{t('Plate / Route', 'اللوحة / المسار')}</th>
                        <th className="py-2 px-3 text-right font-medium w-20">{t('Qty', 'الكمية')}</th>
                        <th className="py-2 px-3 text-right font-medium w-28">{t('Unit SAR', `سعر الوحدة (${trCurrency(isAr)})`)}</th>
                        <th className="py-2 px-3 text-right font-medium w-28">{t('Total', 'الإجمالي')}</th>
                        <th className="w-9" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {editing.items.map((item) => (
                        <tr key={item.id}>
                          <td className="p-1.5">
                            <input
                              required
                              value={item.description}
                              onChange={(e) => updateItem(item.id, { description: e.target.value })}
                              placeholder={t('Service description', 'وصف الخدمة')}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              value={item.plateOrRoute ?? ''}
                              onChange={(e) => updateItem(item.id, { plateOrRoute: e.target.value })}
                              placeholder="KXA-4324 / RUH"
                              className="w-full px-2 py-1.5 border border-slate-200 rounded"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              step="1"
                              value={item.quantity}
                              onChange={(e) => updateItem(item.id, { quantity: Number(e.target.value) || 0 })}
                              className="w-full px-2 py-1.5 font-mono text-right border border-slate-200 rounded"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={item.unitPrice}
                              onChange={(e) => updateItem(item.id, { unitPrice: Number(e.target.value) || 0 })}
                              className="w-full px-2 py-1.5 font-mono text-right border border-slate-200 rounded"
                            />
                          </td>
                          <td className="px-3 text-right font-mono font-medium text-slate-900">
                            {formatSAR(item.quantity * item.unitPrice)}
                          </td>
                          <td className="p-1 text-center">
                            <button
                              type="button"
                              onClick={() => removeItemRow(item.id)}
                              disabled={editing.items.length <= 1}
                              className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editing.vatEnabled}
                      onChange={(e) => setEditing({ ...editing, vatEnabled: e.target.checked })}
                      className="rounded border-slate-300"
                    />
                    {t(`Include VAT (${editing.vatRate}%)`, `شامل ضريبة القيمة المضافة (${editing.vatRate}%)`)}
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">{t('Discount (SAR)', `الخصم (${trCurrency(isAr)})`)}</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={editing.discount}
                      onChange={(e) => setEditing({ ...editing, discount: Number(e.target.value) || 0 })}
                      className="mt-1 w-40 px-3 py-1.5 text-sm font-mono border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-slate-700">{t('Notes', 'ملاحظات')}</span>
                    <input
                      value={editing.notes ?? ''}
                      onChange={(e) => setEditing({ ...editing, notes: e.target.value })}
                      className="mt-1 w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                    />
                  </label>
                </div>

                <div className="bg-[#FAF8F4] border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>{t('Subtotal', 'المجموع الفرعي')}</span>
                    <span className="font-mono">{formatSAR(totals.subtotal)} {trCurrency(isAr)}</span>
                  </div>
                  {totals.discount > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>{t('Discount', 'الخصم')}</span>
                      <span className="font-mono">-{formatSAR(totals.discount)} {trCurrency(isAr)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {t('VAT', 'ضريبة القيمة المضافة')} ({editing.vatEnabled ? `${editing.vatRate}%` : t('Exempt', 'معفى')})
                    </span>
                    <span className="font-mono">{formatSAR(totals.vatAmount)} {trCurrency(isAr)}</span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-300 text-sm font-bold text-slate-900">
                    <span>{t('Total Payable', 'الإجمالي المستحق')}</span>
                    <span className="font-mono">{formatSAR(totals.total)} {trCurrency(isAr)}</span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                >
                  {t('Cancel', 'إلغاء')}
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  {isNew ? t('Save Invoice', 'حفظ الفاتورة') : t('Update Invoice', 'تحديث الفاتورة')}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Printable Bilingual Tax Invoice Modal */}
      {preview && (() => {
        const totals = computeTotals(preview);
        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print-modal-root"
            onClick={() => setPreview(null)}
          >
            <div
              className="bg-white w-full max-w-4xl rounded-xl border border-slate-200 overflow-hidden max-h-[92vh] overflow-y-auto print-sheet"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-3 bg-slate-50 border-b border-slate-200 no-print">
                <span className="text-xs font-medium text-slate-600">
                  {t(`Tax Invoice · ${preview.invoiceNo}`, `فاتورة ضريبية · ${preview.invoiceNo}`)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    {t('Print / Save PDF', 'طباعة / حفظ PDF')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg cursor-pointer"
                  >
                    {t('Close', 'إغلاق')}
                  </button>
                </div>
              </div>

              <div className="p-8 space-y-6">
                {/* Header */}
                <div className="flex items-start justify-between gap-4 border-b-2 app-accent-border pb-5">
                  <div className="space-y-1.5">
                    <BrandLogo logoUrl={settings.logoUrl} className="h-12 w-auto object-contain" />
                    <div className="text-xs font-semibold app-accent-text">{settings.companyNameEn}</div>
                    <div className="text-xs text-slate-500 font-arabic">{settings.companyNameAr}</div>
                    <div className="text-[11px] text-slate-500">
                      {settings.address}
                      {settings.crNo ? ` · CR: ${settings.crNo}` : ''}
                      {settings.vatNo ? ` · VAT: ${settings.vatNo}` : ''}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <div className="text-xl font-bold text-slate-900 font-arabic">فاتورة ضريبية</div>
                    <div className="text-base font-semibold text-slate-900">TAX INVOICE</div>
                    <div className="text-xs font-mono font-semibold text-[#A17A28] mt-1">{preview.invoiceNo}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {t('Date', 'التاريخ')}: {formatDateDisplay(preview.issueDate)}
                    </div>
                    {preview.poRef && (
                      <div className="text-[11px] text-slate-500 font-mono">
                        {t('PO / Ref', 'مرجع')}: {preview.poRef}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bill To */}
                <div className="grid grid-cols-2 gap-4 bg-[#FAF8F4] border border-slate-200 rounded-lg p-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-500 mb-1">Bill To / <span className="font-arabic">العميل</span></div>
                    <div className="text-sm font-semibold text-slate-900">{preview.customerName}</div>
                    {preview.customerAddress && <div className="text-slate-600 mt-0.5">{preview.customerAddress}</div>}
                    {preview.customerVatNo && <div className="font-mono text-slate-600 mt-0.5">VAT: {preview.customerVatNo}</div>}
                  </div>
                  <div className="text-right space-y-0.5">
                    <div className="font-semibold text-slate-500 mb-1">{t('Invoice Status', 'حالة الفاتورة')}</div>
                    <div className="text-sm font-semibold text-slate-900">{trInvoiceStatus(preview.status, isAr)}</div>
                    <div className="text-slate-600">{t('Branch', 'الفرع')}: {trBranch(preview.branch, isAr)}</div>
                    <div className="text-slate-600">{t('Method', 'طريقة الدفع')}: {trPaymentMethod(preview.paymentMethod || 'Bank Transfer', isAr)}</div>
                  </div>
                </div>

                {/* Items */}
                <table className="w-full text-xs border border-slate-300 border-collapse">
                  <thead className="bg-[#1E2430] text-white">
                    <tr>
                      <th className="py-2.5 px-3 text-left border-r border-slate-600 w-10">#</th>
                      <th className="py-2.5 px-3 text-left border-r border-slate-600">Description / <span className="font-arabic">الوصف</span></th>
                      <th className="py-2.5 px-3 text-left border-r border-slate-600">{t('Plate / Route', 'اللوحة / المسار')}</th>
                      <th className="py-2.5 px-3 text-right border-r border-slate-600 w-16">{t('Qty', 'الكمية')}</th>
                      <th className="py-2.5 px-3 text-right border-r border-slate-600 w-24">{t('Unit (SAR)', `السعر (${trCurrency(isAr)})`)}</th>
                      <th className="py-2.5 px-3 text-right w-28">{t('Total (SAR)', `الإجمالي (${trCurrency(isAr)})`)}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {preview.items.map((it, idx) => (
                      <tr key={it.id}>
                        <td className="py-2 px-3 font-mono text-slate-500 border-r border-slate-200">{idx + 1}</td>
                        <td className="py-2 px-3 text-slate-900 border-r border-slate-200">{it.description}</td>
                        <td className="py-2 px-3 font-mono text-slate-600 border-r border-slate-200">{it.plateOrRoute || '—'}</td>
                        <td className="py-2 px-3 text-right font-mono border-r border-slate-200">{it.quantity}</td>
                        <td className="py-2 px-3 text-right font-mono border-r border-slate-200">{formatSAR(it.unitPrice)}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold">{formatSAR(it.quantity * it.unitPrice)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Totals + Words */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start">
                  <div className="space-y-2 text-xs">
                    <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                      <div className="font-arabic font-semibold text-slate-900">{amountToArabicWords(totals.total)}</div>
                      <div className="text-slate-600 mt-0.5">{amountToEnglishWords(totals.total)}</div>
                    </div>
                    {(settings.bankName || settings.iban) && (
                      <div className="text-[11px] text-slate-600 space-y-0.5 pt-1">
                        <div className="font-semibold text-slate-800">{t('Bank Details', 'البيانات البنكية')}</div>
                        {settings.bankName && <div>{t('Bank', 'البنك')}: {settings.bankName}</div>}
                        {settings.iban && <div className="font-mono">IBAN: {settings.iban}</div>}
                      </div>
                    )}
                    {preview.notes && <div className="text-[11px] text-slate-500">{t('Notes', 'ملاحظات')}: {preview.notes}</div>}
                  </div>

                  <div className="border border-slate-300 rounded-lg overflow-hidden text-xs">
                    <div className="flex justify-between px-4 py-2 border-b border-slate-200">
                      <span className="text-slate-600">Subtotal / <span className="font-arabic">المجموع</span></span>
                      <span className="font-mono font-medium">{formatSAR(totals.subtotal)}</span>
                    </div>
                    {totals.discount > 0 && (
                      <div className="flex justify-between px-4 py-2 border-b border-slate-200">
                        <span className="text-slate-600">Discount / <span className="font-arabic">الخصم</span></span>
                        <span className="font-mono">-{formatSAR(totals.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between px-4 py-2 border-b border-slate-200">
                      <span className="text-slate-600">VAT ({preview.vatEnabled ? `${preview.vatRate}%` : '0%'}) / <span className="font-arabic">الضريبة</span></span>
                      <span className="font-mono font-medium">{formatSAR(totals.vatAmount)}</span>
                    </div>
                    <div className="flex justify-between px-4 py-3 bg-[#F7F2E7] font-bold text-slate-900 text-sm">
                      <span>{t('Total (SAR)', `الإجمالي (${trCurrency(isAr)})`)}</span>
                      <span className="font-mono">{formatSAR(totals.total)}</span>
                    </div>
                  </div>
                </div>

                {/* Signatures */}
                <div className="grid grid-cols-2 gap-12 pt-10 text-center text-xs text-slate-600">
                  <div className="border-t border-slate-400 pt-2">
                    <div className="font-arabic font-semibold">توقيع المستلم</div>
                    <div>Received By</div>
                  </div>
                  <div className="border-t border-slate-400 pt-2">
                    <div className="font-arabic font-semibold">المعتمد / {settings.companyNameAr}</div>
                    <div>Authorized Signature</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
