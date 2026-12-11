import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  IdCard,
  Pencil,
  Printer,
  QrCode,
  Send,
  Trash2,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { apiFetch, downloadCsvReport } from '../../lib/api';
import { compressImageFile } from '../../lib/imageUpload';
import { formatInr, isValidDeleteAllConfirmation } from '../../lib/schoolLogic';
import {
  DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL,
  DEFAULT_STUDENT_ID_CARD_TEXT,
  StudentIdCard,
} from '../shared/StudentIdCard';
import type {
  AnnouncementItem,
  AcademicSession,
  AuditLogItem,
  ClassItem,
  FeeInvoiceRow,
  LeaveItem,
  PendingPaymentApproval,
  SchoolConfig,
  StudentIdCardTextOverrides,
  StudentRow,
} from '../../types/school';
import { ConfirmModal, EmptyState, ImageLightboxModal, StatusText } from '../shared/UiPrimitives';
import { ActionLoadingOverlay, AnimatedModal, InlineSpinner } from '../shared/MotionAndLoaders';

const STUDENT_ID_CARD_TEXT_FIELDS: Array<{
  key: keyof StudentIdCardTextOverrides;
  label: string;
  placeholder?: string;
}> = [
  { key: 'schoolName', label: 'Card organization name', placeholder: 'Use organization name from settings' },
  { key: 'affiliation', label: 'Affiliation / subtitle' },
  { key: 'cardHeading', label: 'Card heading' },
  { key: 'sessionText', label: 'Session text' },
  { key: 'nameLabel', label: 'Name label' },
  { key: 'classSectionLabel', label: 'Class and section label' },
  { key: 'rollNumberLabel', label: 'Roll number label' },
  { key: 'admissionNumberLabel', label: 'Admission number label' },
  { key: 'dateOfBirthLabel', label: 'Date of birth label' },
  { key: 'bloodGroupLabel', label: 'Blood group label' },
  { key: 'guardianNameLabel', label: 'Parent / guardian label' },
  { key: 'addressLabel', label: 'Address label' },
  { key: 'phoneLabel', label: 'Phone label' },
  { key: 'signatureLabel', label: 'Signature caption' },
  { key: 'footerPhone', label: 'Footer phone (blank uses organization phone)' },
  { key: 'footerEmail', label: 'Footer email (blank uses organization email)' },
];
const STUDENT_ID_CARD_TEXT_MAX_LENGTH: Record<keyof StudentIdCardTextOverrides, number> = {
  schoolName: 120,
  affiliation: 180,
  cardHeading: 80,
  sessionText: 60,
  nameLabel: 40,
  classSectionLabel: 40,
  rollNumberLabel: 40,
  admissionNumberLabel: 40,
  dateOfBirthLabel: 40,
  bloodGroupLabel: 40,
  guardianNameLabel: 40,
  addressLabel: 40,
  phoneLabel: 40,
  signatureLabel: 60,
  footerPhone: 50,
  footerEmail: 100,
};

export function AdminFeesSection({
  invoices,
  students,
  reminders,
  pendingPayments,
  school,
  onOpenReceipt,
  onRefresh,
  onFeedback,
}: {
  invoices: FeeInvoiceRow[];
  students: StudentRow[];
  reminders: Array<{
    id: number;
    invoiceNumber: string;
    studentName: string;
    parentName: string;
    reminderType: string;
    outstandingAmount: string;
    dueDate: string;
    sentAt: string;
  }>;
  pendingPayments: PendingPaymentApproval[];
  school: SchoolConfig | null;
  onOpenReceipt: (receiptNo: string) => void;
  onRefresh: () => void;
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [proofPreview, setProofPreview] = useState<{ url: string; title: string; subtitle: string } | null>(null);
  const [payInvoice, setPayInvoice] = useState<FeeInvoiceRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'card' | 'upi' | 'bank_transfer' | 'cheque'>('upi');
  const [showCreateInvoice, setShowCreateInvoice] = useState(false);
  const [editingBank, setEditingBank] = useState(false);
  const [editInvoiceTarget, setEditInvoiceTarget] = useState<FeeInvoiceRow | null>(null);
  const [editInvoiceForm, setEditInvoiceForm] = useState({
    title: '',
    category: 'monthly' as 'monthly' | 'admission' | 'examination' | 'transport' | 'other' | 'custom',
    baseAmount: '',
    discountAmount: '0',
    lateFeeAmount: '0',
    dueDate: '',
  });
  const [deleteInvoiceTarget, setDeleteInvoiceTarget] = useState<FeeInvoiceRow | null>(null);
  const [bankForm, setBankForm] = useState({
    upiId: school?.upiId || '',
    upiPayeeName: school?.upiPayeeName || '',
    bankName: school?.bankName || '',
    bankAccountHolder: school?.bankAccountHolder || '',
    bankAccountNumber: school?.bankAccountNumber || '',
    bankIfscCode: school?.bankIfscCode || '',
    bankBranch: school?.bankBranch || '',
  });

  useEffect(() => {
    if (school) {
      setBankForm({
        upiId: school.upiId || '',
        upiPayeeName: school.upiPayeeName || '',
        bankName: school.bankName || '',
        bankAccountHolder: school.bankAccountHolder || '',
        bankAccountNumber: school.bankAccountNumber || '',
        bankIfscCode: school.bankIfscCode || '',
        bankBranch: school.bankBranch || '',
      });
    }
  }, [school]);

  const [invForm, setInvForm] = useState({
    studentId: students[0]?.id || 0,
    title: '',
    category: 'monthly' as 'monthly' | 'admission' | 'examination' | 'transport' | 'other' | 'custom',
    baseAmount: '',
    discountAmount: '0',
    lateFeeAmount: '0',
    dueDate: '',
  });

  async function handleSaveBankDetails(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/fees/payment-config', {
        method: 'PUT',
        body: bankForm,
      });
      setEditingBank(false);
      onFeedback('School UPI ID and Bank Account details updated live for all Parents.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update UPI & bank details.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveUpiPayment(paymentId: number) {
    setBusy(true);
    try {
      const res = await apiFetch<{ receipt: { receiptNumber: string }; message: string }>(
        `/api/payments/${paymentId}/approve`,
        { method: 'POST' },
      );
      onFeedback(res.message);
      onRefresh();
      if (res.receipt?.receiptNumber) {
        onOpenReceipt(res.receipt.receiptNumber);
      }
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Approval failed.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleRejectUpiPayment(paymentId: number) {
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/payments/${paymentId}/reject`, {
        method: 'POST',
        body: { reason: 'UPI / UTR reference could not be verified in school bank statement.' },
      });
      onFeedback(res.message);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not reject payment.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleRunReminders() {
    setBusy(true);
    try {
      const res = await apiFetch<{ dispatched: number; skippedDuplicates: number; message: string }>(
        '/api/fees/reminders/run',
        { method: 'POST' },
      );
      onFeedback(res.message);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to run fee reminder engine.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/fees/invoices', {
        method: 'POST',
        body: {
          studentId: invForm.studentId || students[0]?.id,
          title: invForm.title,
          category: invForm.category,
          baseAmount: Number(invForm.baseAmount),
          discountAmount: Number(invForm.discountAmount || 0),
          lateFeeAmount: Number(invForm.lateFeeAmount || 0),
          dueDate: invForm.dueDate,
        },
      });
      setShowCreateInvoice(false);
      onFeedback('Generated student fee invoice.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not create invoice.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ receipt: { receiptNumber: string } }>('/api/payments', {
        method: 'POST',
        body: {
          invoiceId: payInvoice.id,
          amount: Number(payAmount),
          paymentMethod: payMethod,
        },
      });
      setPayInvoice(null);
      onFeedback(`Payment verified. Official receipt ${res.receipt.receiptNumber} issued.`);
      onRefresh();
      onOpenReceipt(res.receipt.receiptNumber);
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Payment recording failed.', true);
    } finally {
      setBusy(false);
    }
  }

  function openEditInvoice(inv: FeeInvoiceRow) {
    setEditInvoiceTarget(inv);
    setEditInvoiceForm({
      title: inv.title,
      category: (inv.category as typeof editInvoiceForm.category) || 'monthly',
      baseAmount: String(Number(inv.baseAmount)),
      discountAmount: String(Number(inv.discountAmount)),
      lateFeeAmount: String(Number(inv.lateFeeAmount)),
      dueDate: inv.dueDate,
    });
  }

  async function handleUpdateInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!editInvoiceTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/fees/invoices/${editInvoiceTarget.id}`, {
        method: 'PUT',
        body: {
          title: editInvoiceForm.title.trim(),
          category: editInvoiceForm.category,
          baseAmount: Number(editInvoiceForm.baseAmount),
          discountAmount: Number(editInvoiceForm.discountAmount || 0),
          lateFeeAmount: Number(editInvoiceForm.lateFeeAmount || 0),
          dueDate: editInvoiceForm.dueDate,
        },
      });
      setEditInvoiceTarget(null);
      onFeedback(`Updated invoice ${editInvoiceTarget.invoiceNumber}.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update invoice.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeleteInvoice() {
    if (!deleteInvoiceTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/fees/invoices/${deleteInvoiceTarget.id}`, { method: 'DELETE' });
      onFeedback(`Deleted invoice ${deleteInvoiceTarget.invoiceNumber}.`);
      setDeleteInvoiceTarget(null);
      onRefresh();
    } catch (err) {
      setDeleteInvoiceTarget(null);
      onFeedback(err instanceof Error ? err.message : 'Could not delete invoice.', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            UPI Setup, Payment Approvals & Fee Billing
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Configure school UPI & bank details, approve parent UPI payments, and dispatch in-app reminders
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={handleRunReminders}
            className="clay-btn clay-btn-amber min-h-[42px] px-4 text-xs inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <BellRing className="w-4 h-4" />
            <span>Send In-App Fee Reminders</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateInvoice((v) => !v)}
            className="clay-btn clay-btn-indigo min-h-[42px] px-4 text-xs whitespace-nowrap shrink-0"
          >
            Issue Fee Invoice
          </button>
        </div>
      </div>

      {/* HIGHLIGHTED PENDING UPI PAYMENT APPROVAL QUEUE */}
      <section className={pendingPayments.length > 0 ? 'clay-amber p-6' : 'clay-card p-6'}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-amber-200/70 dark:border-slate-700/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 clay-icon-well bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Pending Parent UPI Payment Approvals ({pendingPayments.length})
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Approve by Admin or Class Teacher to update the student ledger, generate receipt, and alert the parent in-app
              </p>
            </div>
          </div>
        </div>

        {pendingPayments.length === 0 ? (
          <p className="pt-4 text-xs font-medium text-slate-500 dark:text-slate-400">
            No pending parent UPI payments right now. When a parent pays via 1-Click UPI, it appears here and in the Class Teacher&apos;s app immediately.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {pendingPayments.map((p) => (
              <div
                key={p.id}
                className="clay-card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  {p.proofScreenshotUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setProofPreview({
                          url: p.proofScreenshotUrl!,
                          title: `Payment Proof — ${p.studentName}`,
                          subtitle: `${formatInr(p.amount)} · UTR ${p.transactionRef}`,
                        })
                      }
                      className="relative group shrink-0 rounded-xl overflow-hidden border-2 border-white dark:border-slate-700 shadow-sm"
                      aria-label={`View payment screenshot for ${p.studentName}`}
                    >
                      <img
                        src={p.proofScreenshotUrl}
                        alt={`Payment proof from ${p.submittedByName}`}
                        className="w-16 h-16 object-cover"
                      />
                      <span className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                        <ZoomIn className="w-4 h-4" />
                      </span>
                    </button>
                  )}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {p.studentName}
                      </p>
                      <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                        {p.className} · Sec {p.sectionName}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{p.invoiceNumber}</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {p.invoiceTitle} · Paid via <strong>{p.upiApp || p.paymentMethod.toUpperCase()}</strong> to{' '}
                      <span className="font-mono text-indigo-700 dark:text-indigo-300">{p.upiIdUsed || bankForm.upiId}</span>
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      UTR/Ref: <strong>{p.transactionRef}</strong> · Submitted by {p.submittedByName} · {new Date(p.paidAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <p className="text-xl font-extrabold font-mono tabular-nums text-amber-800 dark:text-amber-300 mr-1">
                    {formatInr(p.amount)}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleApproveUpiPayment(p.id)}
                    className="clay-btn clay-btn-emerald min-h-[40px] px-4 text-xs inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Verify &amp; Issue Receipt</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRejectUpiPayment(p.id)}
                    className="clay-btn clay-btn-soft min-h-[40px] px-3.5 text-xs text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ImageLightboxModal
        imageUrl={proofPreview?.url ?? null}
        title={proofPreview?.title}
        subtitle={proofPreview?.subtitle}
        onClose={() => setProofPreview(null)}
      />

      {/* SCHOOL UPI ID & BANK ACCOUNT DETAILS CARD (ADMIN CONFIGURABLE) */}
      <section className="clay-sky p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-sky-200/70 dark:border-slate-700/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 clay-icon-well bg-gradient-to-br from-sky-500 to-indigo-600 text-white flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                School UPI ID & Bank Transfer Account
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Displayed live to parents for 1-click UPI and direct bank fee payments
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditingBank((v) => !v)}
            className="clay-btn clay-btn-indigo min-h-[38px] px-4 text-xs"
          >
            {editingBank ? 'Close Editor' : 'Edit UPI & Bank Details'}
          </button>
        </div>

        {!editingBank ? (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="clay-card p-4 space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Official School UPI ID
              </p>
              <p className="text-lg font-extrabold font-mono text-slate-900 dark:text-white break-all">
                {bankForm.upiId}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Payee Name: <strong>{bankForm.upiPayeeName}</strong>
              </p>
            </div>

            <div className="clay-card p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                <Building2 className="w-3.5 h-3.5" />
                <span>Bank Account Details</span>
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {bankForm.bankName} · {bankForm.bankBranch}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Holder: <strong>{bankForm.bankAccountHolder}</strong>
              </p>
              <p className="text-xs font-mono text-slate-700 dark:text-slate-200">
                A/C: <strong>{bankForm.bankAccountNumber}</strong> · IFSC: <strong>{bankForm.bankIfscCode}</strong>
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveBankDetails} className="mt-4 clay-card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">School UPI ID</label>
              <input
                type="text"
                required
                value={bankForm.upiId}
                onChange={(e) => setBankForm({ ...bankForm, upiId: e.target.value })}
                placeholder="schoolname@upi"
                className="clay-input w-full min-h-[42px] px-3 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">UPI Payee Name</label>
              <input
                type="text"
                required
                value={bankForm.upiPayeeName}
                onChange={(e) => setBankForm({ ...bankForm, upiPayeeName: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Bank Name</label>
              <input
                type="text"
                required
                value={bankForm.bankName}
                onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Account Holder Name</label>
              <input
                type="text"
                required
                value={bankForm.bankAccountHolder}
                onChange={(e) => setBankForm({ ...bankForm, bankAccountHolder: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Bank Account Number</label>
              <input
                type="text"
                required
                value={bankForm.bankAccountNumber}
                onChange={(e) => setBankForm({ ...bankForm, bankAccountNumber: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">IFSC Code</label>
              <input
                type="text"
                required
                value={bankForm.bankIfscCode}
                onChange={(e) => setBankForm({ ...bankForm, bankIfscCode: e.target.value.toUpperCase() })}
                className="clay-input w-full min-h-[42px] px-3 text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Bank Branch</label>
              <input
                type="text"
                required
                value={bankForm.bankBranch}
                onChange={(e) => setBankForm({ ...bankForm, bankBranch: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-xs"
              />
            </div>
            <div className="flex items-end justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBank(false)}
                className="clay-btn clay-btn-soft min-h-[42px] px-4 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="clay-btn clay-btn-emerald min-h-[42px] px-5 text-xs"
              >
                Save UPI & Bank Details
              </button>
            </div>
          </form>
        )}
      </section>

      {showCreateInvoice && (
        <form
          onSubmit={handleCreateInvoice}
          className="clay-card p-6 grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          <select
            value={invForm.studentId || students[0]?.id || ''}
            onChange={(e) => setInvForm({ ...invForm, studentId: Number(e.target.value) })}
            className="clay-input min-h-[42px] px-3 text-xs"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} ({s.className}-{s.sectionName})
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            placeholder="Invoice Title"
            value={invForm.title}
            onChange={(e) => setInvForm({ ...invForm, title: e.target.value })}
            className="clay-input min-h-[42px] px-3 text-xs"
          />
          <select
            value={invForm.category}
            onChange={(e) =>
              setInvForm({
                ...invForm,
                category: e.target.value as typeof invForm.category,
              })
            }
            className="clay-input min-h-[42px] px-3 text-xs"
          >
            <option value="monthly">Monthly Tuition</option>
            <option value="admission">Admission Fee</option>
            <option value="examination">Examination Fee</option>
            <option value="transport">Transport Fee</option>
            <option value="custom">Custom Charge</option>
          </select>
          <input
            type="number"
            required
            min={1}
            placeholder="Base Amount (₹)"
            value={invForm.baseAmount}
            onChange={(e) => setInvForm({ ...invForm, baseAmount: e.target.value })}
            className="clay-input min-h-[42px] px-3 text-xs font-mono"
          />
          <input
            type="number"
            min={0}
            placeholder="Discount (₹)"
            value={invForm.discountAmount}
            onChange={(e) => setInvForm({ ...invForm, discountAmount: e.target.value })}
            className="clay-input min-h-[42px] px-3 text-xs font-mono"
          />
          <div className="flex gap-2">
            <input
              type="date"
              required
              value={invForm.dueDate}
              onChange={(e) => setInvForm({ ...invForm, dueDate: e.target.value })}
              className="clay-input flex-1 min-h-[42px] px-3 text-xs font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="clay-btn clay-btn-indigo px-4 text-xs"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {/* Invoices Table */}
      {invoices.length === 0 ? (
        <EmptyState
          title="No fee invoices yet"
          description="Click Issue Fee Invoice above to bill a student."
        />
      ) : (
        <div className="clay-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-indigo-50/80 dark:bg-slate-900/70 border-b border-indigo-100 dark:border-slate-700/70 text-indigo-900 dark:text-indigo-200">
                <tr>
                  <th className="py-3.5 px-4 font-bold">Invoice & Student</th>
                  <th className="py-3.5 px-4 font-bold">Title</th>
                  <th className="py-3.5 px-4 text-right font-bold">Total</th>
                  <th className="py-3.5 px-4 text-right font-bold">Paid</th>
                  <th className="py-3.5 px-4 text-right font-bold">Pending</th>
                  <th className="py-3.5 px-4 font-bold">Due Date</th>
                  <th className="py-3.5 px-4 font-bold">Status</th>
                  <th className="py-3.5 px-4 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-indigo-100/60 dark:divide-slate-800">
                {invoices.map((inv) => {
                  const verifiedReceipt = inv.payments.find((p) => p.receiptNumber)?.receiptNumber;
                  const hasPendingUpi = inv.payments.some((p) => p.gatewayStatus === 'pending_approval');
                  return (
                    <tr key={inv.id} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-4">
                        <p className="font-bold text-slate-900 dark:text-white">{inv.studentName}</p>
                        <p className="font-mono text-slate-500">{inv.invoiceNumber}</p>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300">
                        {inv.title}
                        <span className="block text-slate-400 capitalize">{inv.category}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">{formatInr(inv.totalAmount)}</td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatInr(inv.paidAmount)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-bold">
                        {formatInr(inv.pendingAmount)}
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {inv.dueDate}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <StatusText status={inv.status} />
                          {hasPendingUpi && (
                            <span className="block text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              UPI awaiting approval
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {Number(inv.pendingAmount) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayInvoice(inv);
                                setPayAmount(Number(inv.pendingAmount).toFixed(2));
                              }}
                              className="text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:underline"
                            >
                              Record Direct
                            </button>
                          )}
                          {verifiedReceipt && (
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(verifiedReceipt)}
                              className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
                            >
                              Receipt
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Edit invoice ${inv.invoiceNumber}`}
                            onClick={() => openEditInvoice(inv)}
                            className="clay-btn clay-btn-soft min-h-[30px] min-w-[30px] flex items-center justify-center text-indigo-600 dark:text-indigo-300"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete invoice ${inv.invoiceNumber}`}
                            onClick={() => setDeleteInvoiceTarget(inv)}
                            className="clay-btn clay-btn-soft min-h-[30px] min-w-[30px] flex items-center justify-center text-slate-500 hover:text-rose-600"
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
        </div>
      )}

      {/* Automatic In-App Reminder Log */}
      <div className="clay-card p-6">
        <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-3">
          Dispatched In-App Fee Reminders (Deduplication Audit)
        </h3>
        {reminders.length === 0 ? (
          <p className="text-xs text-slate-500">No reminders dispatched yet.</p>
        ) : (
          <div className="divide-y divide-indigo-100/60 dark:divide-slate-800">
            {reminders.map((r) => (
              <div key={r.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{r.parentName}</span>
                  {' · '}
                  <span className="text-slate-600 dark:text-slate-400">
                    {r.studentName} ({r.invoiceNumber})
                  </span>
                </div>
                <div className="font-mono tabular-nums text-slate-500">
                  {formatInr(r.outstandingAmount)} · {r.reminderType.replace('_', ' ')} · In-App · Due {r.dueDate}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Record Direct Payment Modal */}
      {payInvoice && (
        <div role="dialog" aria-modal="true" className="clay-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55">
          <form
            onSubmit={handleRecordPayment}
            className="clay-modal-panel w-full max-w-md clay-card p-6 space-y-4"
          >
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Record Direct Payment — {payInvoice.invoiceNumber}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {payInvoice.studentName} · Pending balance: {formatInr(payInvoice.pendingAmount)}
            </p>
            <div>
              <label className="block text-xs font-bold mb-1">Amount (₹)</label>
              <input
                type="number"
                step="0.01"
                min="1"
                max={Number(payInvoice.pendingAmount)}
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Payment Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                <option value="upi">UPI Direct</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash Counter</option>
                <option value="card">Debit / Credit Card</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="clay-btn clay-btn-soft px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="clay-btn clay-btn-emerald px-4 py-2 text-xs"
              >
                Verify & Issue Receipt
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Edit Fee Invoice Modal */}
      <AnimatedModal
        open={Boolean(editInvoiceTarget)}
        onClose={() => setEditInvoiceTarget(null)}
        ariaLabel="Edit Fee Invoice"
      >
        <form onSubmit={handleUpdateInvoice} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Edit Invoice — {editInvoiceTarget?.invoiceNumber}
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Title</label>
              <input
                type="text"
                required
                value={editInvoiceForm.title}
                onChange={(e) => setEditInvoiceForm({ ...editInvoiceForm, title: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Category</label>
                <select
                  value={editInvoiceForm.category}
                  onChange={(e) =>
                    setEditInvoiceForm({
                      ...editInvoiceForm,
                      category: e.target.value as typeof editInvoiceForm.category,
                    })
                  }
                  className="clay-input w-full min-h-[42px] px-3 text-xs"
                >
                  <option value="monthly">Monthly Tuition</option>
                  <option value="admission">Admission Fee</option>
                  <option value="examination">Examination Fee</option>
                  <option value="transport">Transport Fee</option>
                  <option value="other">Other</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Due Date</label>
                <input
                  type="date"
                  required
                  value={editInvoiceForm.dueDate}
                  onChange={(e) => setEditInvoiceForm({ ...editInvoiceForm, dueDate: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Base Amount (₹)</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={editInvoiceForm.baseAmount}
                  onChange={(e) => setEditInvoiceForm({ ...editInvoiceForm, baseAmount: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Discount (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editInvoiceForm.discountAmount}
                  onChange={(e) => setEditInvoiceForm({ ...editInvoiceForm, discountAmount: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditInvoiceTarget(null)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2 text-xs">
              Save Invoice
            </button>
          </div>
        </form>
      </AnimatedModal>

      <ConfirmModal
        open={Boolean(deleteInvoiceTarget)}
        title="Delete Fee Invoice?"
        description={`Permanently delete invoice ${deleteInvoiceTarget?.invoiceNumber || ''} for ${deleteInvoiceTarget?.studentName || ''}?`}
        confirmLabel="Delete Invoice"
        destructive
        onConfirm={handleConfirmDeleteInvoice}
        onCancel={() => setDeleteInvoiceTarget(null)}
      />

      <ActionLoadingOverlay visible={busy} label="Updating fee ledger..." />
    </div>
  );
}

export function AdminCommunicationAndReports({
  announcements,
  leaves,
  classes,
  students,
  school,
  auditLogs,
  academicSessions,
  onRefresh,
  onFeedback,
  mode,
}: {
  announcements: AnnouncementItem[];
  leaves: LeaveItem[];
  classes: ClassItem[];
  school: SchoolConfig | null;
  auditLogs: AuditLogItem[];
  academicSessions: AcademicSession[];
  students: StudentRow[];
  onRefresh: () => void;
  onFeedback: (msg: string, isError?: boolean) => void;
  mode: 'communication' | 'reports' | 'settings' | 'id-card';
}) {
  const [noticeForm, setNoticeForm] = useState({
    title: '',
    body: '',
    scope: 'all_school' as 'all_school' | 'class' | 'section' | 'faculty_only',
    targetClassId: classes[0]?.id || 0,
    priority: 'normal' as 'normal' | 'important' | 'urgent',
  });
  const [schoolDraft, setSchoolDraft] = useState(
    school
      ? {
          name: school.name,
          address: school.address,
          phone: school.phone,
          email: school.email,
          timings: school.timings,
          facultyCheckInCutoff: school.facultyCheckInCutoff,
          facultyAttendanceMethod: school.facultyAttendanceMethod,
          upiId: school.upiId,
          upiPayeeName: school.upiPayeeName,
          bankName: school.bankName,
          bankAccountHolder: school.bankAccountHolder,
          bankAccountNumber: school.bankAccountNumber,
          bankIfscCode: school.bankIfscCode,
          bankBranch: school.bankBranch,
          idCardTemplateUrl:
            !school.idCardTemplateUrl || school.idCardTemplateUrl === '/student-id-card-template.jpg'
              ? DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL
              : school.idCardTemplateUrl,
          idCardTextOverrides: {
            ...DEFAULT_STUDENT_ID_CARD_TEXT,
            ...school.idCardTextOverrides,
          },
        }
      : null,
  );
  const currentYear = new Date().getFullYear();
  const [sessionDraft, setSessionDraft] = useState({
    name: `${currentYear}-${currentYear + 1}`,
    startDate: `${currentYear}-04-01`,
    endDate: `${currentYear + 1}-03-31`,
    isCurrent: true,
  });
  const [previewReport, setPreviewReport] = useState<{
    type: string;
    title: string;
    headers: string[];
    rows: Array<Array<unknown>>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [previewStudentId, setPreviewStudentId] = useState<number | null>(null);
  const [editNoticeTarget, setEditNoticeTarget] = useState<AnnouncementItem | null>(null);
  const [editNoticeForm, setEditNoticeForm] = useState({
    title: '',
    body: '',
    priority: 'normal' as 'normal' | 'important' | 'urgent',
  });
  const [deleteNoticeTarget, setDeleteNoticeTarget] = useState<AnnouncementItem | null>(null);

  // Settings -> Delete All Data Danger Zone state
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteAllConfirmText, setDeleteAllConfirmText] = useState('');
  const [wipingAll, setWipingAll] = useState(false);

  async function handlePublishNotice(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ notifiedCount: number }>('/api/announcements', {
        method: 'POST',
        body: {
          title: noticeForm.title,
          body: noticeForm.body,
          scope: noticeForm.scope,
          targetClassId: noticeForm.scope === 'class' ? noticeForm.targetClassId : null,
          priority: noticeForm.priority,
        },
      });
      setNoticeForm((p) => ({ ...p, title: '', body: '' }));
      onFeedback(`In-app announcement delivered to ${res.notifiedCount} recipients.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to send announcement.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleLeaveDecision(id: number, status: 'approved' | 'rejected') {
    try {
      await apiFetch(`/api/academics/leaves/${id}`, { method: 'PATCH', body: { status } });
      onFeedback(`Leave request ${status} and notified in-app.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to update leave.', true);
    }
  }

  async function handlePreviewReport(type: string) {
    setBusy(true);
    try {
      const res = await apiFetch<{ title: string; headers: string[]; rows: Array<Array<unknown>> }>(
        `/api/reports/${type}`,
      );
      setPreviewReport({ type, ...res });
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Report generation failed.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSchool(e: React.FormEvent) {
    e.preventDefault();
    if (!schoolDraft || !school) return;
    setBusy(true);
    try {
      await apiFetch('/api/admin/school', {
        method: 'PUT',
        body: {
          name: schoolDraft.name,
          address: schoolDraft.address,
          phone: schoolDraft.phone,
          email: schoolDraft.email,
          timings: schoolDraft.timings,
          facultyCheckInCutoff: schoolDraft.facultyCheckInCutoff,
          facultyAttendanceMethod: schoolDraft.facultyAttendanceMethod,
          upiId: schoolDraft.upiId,
          upiPayeeName: schoolDraft.upiPayeeName,
          bankName: schoolDraft.bankName,
          bankAccountHolder: schoolDraft.bankAccountHolder,
          bankAccountNumber: schoolDraft.bankAccountNumber,
          bankIfscCode: schoolDraft.bankIfscCode,
          bankBranch: schoolDraft.bankBranch,
          workingDays: school.workingDays,
          holidays: school.holidays,
        },
      });
      onFeedback('Organization settings and ID card template saved.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to save settings.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveIdCard(e: React.FormEvent) {
    e.preventDefault();
    if (!schoolDraft || !school) return;
    setBusy(true);
    try {
      await apiFetch('/api/admin/school/id-card', {
        method: 'PUT',
        body: {
          idCardTemplateUrl: schoolDraft.idCardTemplateUrl,
          idCardTextOverrides: schoolDraft.idCardTextOverrides,
        },
      });
      await onRefresh();
      onFeedback('Digital ID card template and text saved.');
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to save digital ID card settings.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAcademicSession(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/admin/academic-sessions', {
        method: 'POST',
        body: sessionDraft,
      });
      onFeedback(`Academic year ${sessionDraft.name} created.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not create academic year.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSetCurrentAcademicSession(session: AcademicSession) {
    setBusy(true);
    try {
      await apiFetch(`/api/admin/academic-sessions/${session.id}/current`, { method: 'PATCH' });
      onFeedback(`${session.name} is now the current academic year.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not change the academic year.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateNotice(e: React.FormEvent) {
    e.preventDefault();
    if (!editNoticeTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/announcements/${editNoticeTarget.id}`, {
        method: 'PUT',
        body: {
          title: editNoticeForm.title.trim(),
          body: editNoticeForm.body.trim(),
          priority: editNoticeForm.priority,
        },
      });
      setEditNoticeTarget(null);
      onFeedback('Announcement updated.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not update notice.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeleteNotice() {
    if (!deleteNoticeTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/announcements/${deleteNoticeTarget.id}`, { method: 'DELETE' });
      onFeedback(`Deleted notice "${deleteNoticeTarget.title}".`);
      setDeleteNoticeTarget(null);
      onRefresh();
    } catch (err) {
      setDeleteNoticeTarget(null);
      onFeedback(err instanceof Error ? err.message : 'Could not delete notice.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAllData(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidDeleteAllConfirmation(deleteAllConfirmText)) return;
    setWipingAll(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/admin/delete-all-data', {
        method: 'POST',
        body: { confirmText: deleteAllConfirmText.trim() },
      });
      setDeleteAllOpen(false);
      setDeleteAllConfirmText('');
      onFeedback(res.message || 'All school data permanently deleted.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to delete all data.', true);
    } finally {
      setWipingAll(false);
    }
  }

  if (mode === 'id-card') {
    const previewStudent = students.find((student) => student.id === previewStudentId) ?? students[0];
    return (
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <form onSubmit={handleSaveIdCard} className="clay-card space-y-5 p-5 sm:p-6">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Digital ID Card Template</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Replace the shared artwork and edit its labels and organization text. Save here to apply changes to all student cards.
            </p>
          </div>

          {schoolDraft && (
            <>
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                  Upload card artwork
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const idCardTemplateUrl = await compressImageFile(file, {
                          maxDimension: 1800,
                          quality: 0.86,
                          maxDataUrlLength: 3_500_000,
                        });
                        setSchoolDraft((current) =>
                          current ? { ...current, idCardTemplateUrl } : current,
                        );
                        onFeedback('New card artwork loaded. Save ID card settings to apply it.');
                      } catch (err) {
                        onFeedback(err instanceof Error ? err.message : 'Unable to process the ID card image.', true);
                      } finally {
                        e.target.value = '';
                      }
                    }}
                    className="clay-input mt-2 w-full min-h-[42px] px-3 py-2 text-xs"
                  />
                </label>
                <p className="text-[11px] text-slate-500">
                  PNG, JPG, or WebP under 10 MB. The image is compressed before it is saved.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setSchoolDraft((current) =>
                      current
                        ? { ...current, idCardTemplateUrl: DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL }
                        : current,
                    )
                  }
                  className="text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-300"
                >
                  Restore the supplied blank template
                </button>
              </div>

              <div className="border-t border-indigo-100 pt-4 dark:border-slate-700">
                <h3 className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  Edit card text
                </h3>
                <p className="mb-3 mt-1 text-[11px] text-slate-500">
                  These labels and organization details are shared across cards. Student-specific information comes from each student record.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {STUDENT_ID_CARD_TEXT_FIELDS.map(({ key, label, placeholder }) => (
                    <div key={key}>
                      <label
                        htmlFor={`id-card-${key}`}
                        className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-300"
                      >
                        {label}
                      </label>
                      <input
                        id={`id-card-${key}`}
                        type="text"
                        maxLength={STUDENT_ID_CARD_TEXT_MAX_LENGTH[key]}
                        value={schoolDraft.idCardTextOverrides[key]}
                        placeholder={placeholder}
                        onChange={(e) =>
                          setSchoolDraft((current) =>
                            current
                              ? {
                                  ...current,
                                  idCardTextOverrides: {
                                    ...current.idCardTextOverrides,
                                    [key]: e.target.value,
                                  },
                                }
                              : current,
                          )
                        }
                        className="clay-input w-full min-h-[40px] px-3 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="clay-btn clay-btn-indigo inline-flex min-h-[42px] w-full items-center justify-center gap-2 px-5 text-xs font-bold disabled:opacity-60"
              >
                {busy ? <InlineSpinner className="h-4 w-4" /> : <IdCard className="h-4 w-4" />}
                {busy ? 'Saving ID card settings…' : 'Save Digital ID Card'}
              </button>
            </>
          )}
        </form>

        <section className="clay-card space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Live Card Preview</h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Preview uses the current student record and your unsaved text changes.
            </p>
          </div>
          {students.length > 1 && (
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
              Preview student
              <select
                value={previewStudent?.id ?? ''}
                onChange={(e) => setPreviewStudentId(Number(e.target.value))}
                className="clay-input mt-1 w-full min-h-[40px] px-3 text-xs"
              >
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.fullName} · {student.admissionNumber}
                  </option>
                ))}
              </select>
            </label>
          )}
          {schoolDraft && previewStudent ? (
            <StudentIdCard
              student={previewStudent}
              schoolName={schoolDraft.name}
              schoolPhone={schoolDraft.phone}
              schoolEmail={schoolDraft.email}
              templateUrl={schoolDraft.idCardTemplateUrl}
              textOverrides={schoolDraft.idCardTextOverrides}
            />
          ) : schoolDraft ? (
            <div className="flex justify-center rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
              <img
                src={schoolDraft.idCardTemplateUrl || DEFAULT_STUDENT_ID_CARD_TEMPLATE_URL}
                alt="Current student ID card artwork"
                className="max-h-[560px] w-full max-w-[420px] rounded-lg border border-slate-200 object-contain dark:border-slate-700"
              />
            </div>
          ) : (
            <EmptyState
              title="Organization settings unavailable"
              description="Refresh the admin panel and try again."
            />
          )}
          {students.length === 0 && (
            <p className="text-center text-xs text-slate-500">
              Add a student to preview personalized card details.
            </p>
          )}
        </section>
        <ActionLoadingOverlay visible={busy} label="Saving digital ID card settings..." />
      </div>
    );
  }

  if (mode === 'communication') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          <form onSubmit={handlePublishNotice} className="clay-indigo p-6 space-y-4">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Broadcast In-App School Announcement
              </h2>
              <p className="text-xs text-indigo-800/80 dark:text-indigo-200/80">
                All notices are delivered strictly inside the Admin, Faculty, and Parents apps
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Notice Title"
                value={noticeForm.title}
                onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                className="clay-input min-h-[42px] px-3 text-sm"
              />
              <select
                value={noticeForm.scope}
                onChange={(e) => setNoticeForm({ ...noticeForm, scope: e.target.value as typeof noticeForm.scope })}
                className="clay-input min-h-[42px] px-3 text-sm"
              >
                <option value="all_school">All School (Parents & Faculty)</option>
                <option value="class">Class-Wise Notice</option>
                <option value="faculty_only">Faculty Only</option>
              </select>
            </div>
            {noticeForm.scope === 'class' && (
              <select
                value={noticeForm.targetClassId}
                onChange={(e) => setNoticeForm({ ...noticeForm, targetClassId: Number(e.target.value) })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            <textarea
              required
              rows={3}
              placeholder="Write official school notice..."
              value={noticeForm.body}
              onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })}
              className="clay-input w-full p-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="clay-btn clay-btn-indigo min-h-[42px] px-5 text-xs inline-flex items-center gap-2"
            >
              <Send className="w-3.5 h-3.5" />
              Publish In-App Notice
            </button>
          </form>

          <div className="clay-card p-6">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-4">Recent In-App Notices</h3>
            {announcements.length === 0 ? (
              <p className="text-xs text-slate-500">No announcements published yet.</p>
            ) : (
              <div className="divide-y divide-indigo-100/60 dark:divide-slate-800">
                {announcements.map((a) => (
                  <div key={a.id} className="py-3.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">{a.title}</p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{a.body}</p>
                      <p className="text-xs text-slate-400 mt-1.5">
                        {a.targetLabel} · {a.authorName} · {new Date(a.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit notice ${a.title}`}
                        onClick={() => {
                          setEditNoticeTarget(a);
                          setEditNoticeForm({
                            title: a.title,
                            body: a.body,
                            priority: (a.priority as 'normal' | 'important' | 'urgent') || 'normal',
                          });
                        }}
                        className="clay-btn clay-btn-soft min-h-[32px] min-w-[32px] flex items-center justify-center text-indigo-600 dark:text-indigo-300"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete notice ${a.title}`}
                        onClick={() => setDeleteNoticeTarget(a)}
                        className="clay-btn clay-btn-soft min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-500 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="clay-card p-6">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white mb-4">
              Pending & Recent Leave Requests
            </h3>
            {leaves.length === 0 ? (
              <p className="text-xs text-slate-500">No leave requests submitted.</p>
            ) : (
              <div className="space-y-3">
                {leaves.map((lv) => (
                  <div key={lv.id} className={`p-4 space-y-2 ${lv.status === 'pending' ? 'clay-amber' : 'clay-card'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {lv.subjectName}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                          Requested by {lv.requesterName} ({lv.requesterRole}) · {lv.startDate} to {lv.endDate}
                        </p>
                      </div>
                      <StatusText status={lv.status} />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{lv.reason}</p>
                    {lv.status === 'pending' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleLeaveDecision(lv.id, 'approved')}
                          className="clay-btn clay-btn-emerald px-3.5 py-1.5 text-xs"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLeaveDecision(lv.id, 'rejected')}
                          className="clay-btn clay-btn-soft px-3.5 py-1.5 text-rose-700 dark:text-rose-300 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Edit Announcement Modal */}
        <AnimatedModal
          open={Boolean(editNoticeTarget)}
          onClose={() => setEditNoticeTarget(null)}
          ariaLabel="Edit Notice"
        >
          <form onSubmit={handleUpdateNotice} className="space-y-4">
            <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
              Edit Announcement
            </h3>
            <div className="space-y-3">
              <input
                type="text"
                required
                value={editNoticeForm.title}
                onChange={(e) => setEditNoticeForm({ ...editNoticeForm, title: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
                placeholder="Notice Title"
              />
              <select
                value={editNoticeForm.priority}
                onChange={(e) =>
                  setEditNoticeForm({
                    ...editNoticeForm,
                    priority: e.target.value as 'normal' | 'important' | 'urgent',
                  })
                }
                className="clay-input w-full min-h-[42px] px-3 text-xs"
              >
                <option value="normal">Normal Priority</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
              <textarea
                required
                rows={4}
                value={editNoticeForm.body}
                onChange={(e) => setEditNoticeForm({ ...editNoticeForm, body: e.target.value })}
                className="clay-input w-full p-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditNoticeTarget(null)}
                className="clay-btn clay-btn-soft px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2 text-xs">
                Save Notice
              </button>
            </div>
          </form>
        </AnimatedModal>

        <ConfirmModal
          open={Boolean(deleteNoticeTarget)}
          title="Delete Announcement?"
          description={`Permanently delete "${deleteNoticeTarget?.title || ''}"?`}
          confirmLabel="Delete Notice"
          destructive
          onConfirm={handleConfirmDeleteNotice}
          onCancel={() => setDeleteNoticeTarget(null)}
        />
      </div>
    );
  }

  if (mode === 'reports') {
    const reportTypes = [
      { id: 'student-attendance', title: 'Student Attendance Report', desc: 'Complete percentage & present/absent totals per student', clay: 'clay-emerald' },
      { id: 'faculty-attendance', title: 'Faculty Attendance Report', desc: 'Daily check-in, check-out, and punctuality records', clay: 'clay-sky' },
      { id: 'fee-collection', title: 'Monthly Fee Collection Report', desc: 'Full institutional billing, collected, and due ledger', clay: 'clay-indigo' },
      { id: 'pending-fees', title: 'Pending & Overdue Fee Report', desc: 'Actionable list of all unpaid balances for follow-up', clay: 'clay-amber' },
      { id: 'class-summary', title: 'Class & Section Enrollment Report', desc: 'Room capacities and active enrollment across Classes 1–12', clay: 'clay-violet' },
      { id: 'exam-performance', title: 'Examination Performance Report', desc: 'Student grades, GPA, percentages, and section rankings', clay: 'clay-rose' },
    ];

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {reportTypes.map((r) => (
            <div key={r.id} className={`${r.clay} p-5 flex flex-col justify-between`}>
              <div>
                <FileText className="w-5 h-5 text-indigo-700 dark:text-indigo-200" />
                <h3 className="mt-3 text-sm font-extrabold text-slate-900 dark:text-white">{r.title}</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{r.desc}</p>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePreviewReport(r.id)}
                  className="clay-btn clay-btn-indigo flex-1 min-h-[38px] px-3 text-xs"
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => downloadCsvReport(r.id).catch((e) => onFeedback(e.message, true))}
                  className="clay-btn clay-btn-soft min-h-[38px] px-3 text-xs inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              </div>
            </div>
          ))}
        </div>

        {previewReport && (
          <div className="clay-card p-6">
            <div className="flex items-center justify-between pb-4 border-b border-indigo-100 dark:border-slate-700">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">{previewReport.title}</h3>
              <div className="flex items-center gap-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="clay-btn clay-btn-soft px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadCsvReport(previewReport.type)}
                  className="clay-btn clay-btn-indigo px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Excel CSV
                </button>
              </div>
            </div>
            <div className="overflow-x-auto mt-4">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-indigo-100 dark:border-slate-700 text-slate-500">
                  <tr>
                    {previewReport.headers.map((h) => (
                      <th key={h} className="py-2 pr-4 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-indigo-100/60 dark:divide-slate-800">
                  {previewReport.rows.map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="py-2 pr-4 font-mono tabular-nums whitespace-nowrap">
                          {String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Settings & Audit Logs
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-6">
        <section className="clay-card mb-6 p-6 space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">Academic Years</h2>
            <p className="mt-1 text-xs text-slate-500">
              Create or activate the year used for new student enrollments and attendance.
            </p>
          </div>
          <form onSubmit={handleCreateAcademicSession} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              required
              type="text"
              minLength={4}
              maxLength={20}
              aria-label="Academic year name"
              placeholder="2026-2027"
              value={sessionDraft.name}
              onChange={(e) => setSessionDraft({ ...sessionDraft, name: e.target.value })}
              className="clay-input min-h-[42px] px-3 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={sessionDraft.isCurrent}
                onChange={(e) => setSessionDraft({ ...sessionDraft, isCurrent: e.target.checked })}
              />
              Set as current academic year
            </label>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">Start Date</label>
              <input
                required
                type="date"
                value={sessionDraft.startDate}
                onChange={(e) => setSessionDraft({ ...sessionDraft, startDate: e.target.value })}
                className="clay-input min-h-[42px] w-full px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300">End Date</label>
              <input
                required
                type="date"
                value={sessionDraft.endDate}
                onChange={(e) => setSessionDraft({ ...sessionDraft, endDate: e.target.value })}
                className="clay-input min-h-[42px] w-full px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="clay-btn clay-btn-indigo min-h-[42px] px-4 text-xs inline-flex items-center justify-center gap-2 sm:col-span-2"
            >
              <CalendarPlus className="h-4 w-4" />
              Create Academic Year
            </button>
          </form>
          {academicSessions.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {academicSessions.map((session) => (
                <div key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {session.name} {session.isCurrent && <span className="text-emerald-600">(Current)</span>}
                    </p>
                    <p className="text-slate-500">{session.startDate} – {session.endDate}</p>
                  </div>
                  {!session.isCurrent && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSetCurrentAcademicSession(session)}
                      className="clay-btn clay-btn-soft px-3 py-2 font-semibold text-indigo-700 dark:text-indigo-300"
                    >
                      Set Current
                    </button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
              No academic year exists yet. Create one before admitting students.
            </p>
          )}
        </section>

        {schoolDraft && (
          <form onSubmit={handleSaveSchool} className="clay-card p-6 space-y-4">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Organization Profile, UPI & Bank Configuration
            </h2>
            <div className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Organization Name</label>
                <input
                  type="text"
                  required
                  value={schoolDraft.name}
                  onChange={(e) => setSchoolDraft({ ...schoolDraft, name: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Organization Address</label>
                <input
                  type="text"
                  value={schoolDraft.address}
                  onChange={(e) => setSchoolDraft({ ...schoolDraft, address: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Contact Phone</label>
                  <input
                    type="text"
                    value={schoolDraft.phone}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, phone: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Official Email</label>
                  <input
                    type="email"
                    value={schoolDraft.email}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, email: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Operating Hours</label>
                  <input
                    type="text"
                    value={schoolDraft.timings}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, timings: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                    Faculty Check-In Cutoff
                  </label>
                  <input
                    type="time"
                    required
                    value={schoolDraft.facultyCheckInCutoff}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, facultyCheckInCutoff: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3 font-mono text-xs"
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-indigo-100 dark:border-slate-700 grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-1">UPI ID</label>
                  <input
                    type="text"
                    value={schoolDraft.upiId}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, upiId: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-300 mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={schoolDraft.bankName}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, bankName: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Account Number</label>
                  <input
                    type="text"
                    value={schoolDraft.bankAccountNumber}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, bankAccountNumber: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">IFSC Code</label>
                  <input
                    type="text"
                    value={schoolDraft.bankIfscCode}
                    onChange={(e) => setSchoolDraft({ ...schoolDraft, bankIfscCode: e.target.value.toUpperCase() })}
                    className="clay-input w-full min-h-[42px] px-3 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="clay-btn clay-btn-indigo px-5 py-2.5 text-xs inline-flex items-center gap-2"
            >
              {busy && <InlineSpinner className="w-3.5 h-3.5" />}
              Save School Configuration
            </button>
          </form>
        )}

        {/* DANGER ZONE: DELETE ALL DATA */}
        <div className="mt-6 clay-rose p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 clay-icon-well clay-btn-rose flex items-center justify-center text-white shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold font-display text-rose-950 dark:text-rose-100">
                Danger Zone — Delete All Data
              </h3>
              <p className="text-xs text-rose-900/80 dark:text-rose-200/80 mt-1 leading-relaxed">
                Permanently erase all classes, sections, subjects, students, faculty, parents, attendance logs, fee invoices, receipts, examinations, and announcements. Your active Admin account remains signed in.
              </p>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setDeleteAllConfirmText('');
                setDeleteAllOpen(true);
              }}
              className="clay-btn clay-btn-rose min-h-[42px] px-5 text-xs inline-flex items-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              Delete All Data
            </button>
          </div>
        </div>
      </div>

      <div className="lg:col-span-6">
        <div className="clay-card p-6">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white mb-4">
            Security & Institutional Audit Logs
          </h2>
          <div className="divide-y divide-indigo-100/60 dark:divide-slate-800 max-h-[620px] overflow-y-auto">
            {auditLogs.map((log) => (
              <div key={log.id} className="py-3 text-xs">
                <p className="font-semibold text-slate-900 dark:text-slate-100">{log.summary}</p>
                <p className="text-slate-500 mt-0.5 font-mono">
                  {log.actorRole} · {log.action} · {new Date(log.createdAt).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Delete All Data Confirmation Modal */}
      <AnimatedModal
        open={deleteAllOpen}
        onClose={() => !wipingAll && setDeleteAllOpen(false)}
        ariaLabel="Confirm Delete All School Data"
      >
        <form onSubmit={handleDeleteAllData} className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 clay-icon-well clay-btn-rose flex items-center justify-center text-white shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
                Delete All School Data?
              </h3>
              <p className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
                This action is permanent and cannot be undone.
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Every student, faculty member, parent link, class, section, subject, attendance record, fee invoice, payment receipt, exam, and notice will be permanently removed from the database.
          </p>

          <div>
            <label
              htmlFor="delete-all-confirm"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
            >
              Type <span className="font-mono text-rose-600 dark:text-rose-300">DELETE ALL</span> to confirm
            </label>
            <input
              id="delete-all-confirm"
              type="text"
              autoComplete="off"
              value={deleteAllConfirmText}
              onChange={(e) => setDeleteAllConfirmText(e.target.value)}
              placeholder="DELETE ALL"
              className="clay-input w-full min-h-[44px] px-3.5 text-sm font-mono font-bold tracking-wider"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={wipingAll}
              onClick={() => setDeleteAllOpen(false)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValidDeleteAllConfirmation(deleteAllConfirmText) || wipingAll}
              className="clay-btn clay-btn-rose px-5 py-2 text-xs inline-flex items-center gap-2 disabled:opacity-45"
            >
              {wipingAll && <InlineSpinner className="w-3.5 h-3.5" />}
              Permanently Delete All Data
            </button>
          </div>
        </form>
      </AnimatedModal>

      <ActionLoadingOverlay visible={wipingAll} label="Deleting all school data..." />
    </div>
  );
}
