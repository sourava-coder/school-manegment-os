import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Clock,
  Printer,
  RefreshCw,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatInr } from '../../lib/schoolLogic';
import type { NotificationItem } from '../../types/school';
import { AnimatedModal, InlineSpinner } from './MotionAndLoaders';

export function RefreshDataButton({
  refreshing,
  onClick,
}: {
  refreshing: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={refreshing}
      aria-label="Refresh data"
      title="Refresh data"
      className="clay-btn clay-btn-soft min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 dark:text-slate-300 disabled:opacity-60"
    >
      <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
    </button>
  );
}

export function Avatar({
  src,
  name,
  size = 'md',
}: {
  src?: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const [failed, setFailed] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const sizeClasses =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-12 h-12 text-sm'
        : size === 'xl'
          ? 'w-16 h-16 text-base'
          : 'w-10 h-10 text-xs';

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClasses} rounded-full object-cover shrink-0 ring-2 ring-white/90 dark:ring-slate-700 shadow-md`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeClasses} rounded-full shrink-0 flex items-center justify-center font-bold bg-gradient-to-br from-indigo-100 to-violet-200 dark:from-indigo-900 dark:to-violet-900 text-indigo-800 dark:text-indigo-100 ring-2 ring-white/90 dark:ring-slate-700 shadow-sm`}
    >
      {initials || 'OA'}
    </div>
  );
}

// Clean unboxed semantic status text (no pill enclosures, icon + label)
export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  if (['present', 'paid', 'approved', 'active', 'published', 'verified'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="capitalize">{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }
  if (['absent', 'overdue', 'rejected', 'suspended', 'withdrawn', 'f'].includes(s)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="capitalize">{s.replace(/_/g, ' ')}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="capitalize">{s.replace(/_/g, ' ')}</span>
    </span>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="clay-rose flex items-center justify-between gap-4 p-4 text-rose-900 dark:text-rose-100 text-sm"
    >
      <div className="flex items-center gap-2.5">
        <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-300" />
        <span className="font-medium">{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="clay-btn clay-btn-rose px-3.5 py-1.5 text-xs whitespace-nowrap shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading content">
      <div className="flex items-center gap-2.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 px-1">
        <InlineSpinner className="w-4 h-4" />
        <span>Loading live records...</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[0, 1, 2].map((card) => (
          <div key={card} className="clay-card p-5 space-y-2.5 animate-pulse">
            <div className="h-3 w-24 rounded-full bg-indigo-100 dark:bg-slate-700" />
            <div className="h-7 w-20 rounded-xl bg-slate-200/80 dark:bg-slate-700/80" />
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {Array.from({ length: Math.max(2, rows - 2) }).map((_, i) => (
          <div
            key={i}
            className="clay-card h-16 px-5 flex items-center justify-between animate-pulse"
          >
            <div className="space-y-2">
              <div className="h-3.5 w-44 rounded-full bg-slate-200/80 dark:bg-slate-700" />
              <div className="h-2.5 w-28 rounded-full bg-indigo-100/80 dark:bg-slate-800" />
            </div>
            <div className="h-7 w-16 rounded-xl bg-slate-200/70 dark:bg-slate-700" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="clay-card text-center py-12 px-6">
      <p className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</p>
      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 clay-btn clay-btn-indigo px-5 py-2.5 text-sm"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function InAppNotificationDrawer({
  open,
  notifications,
  unreadCount,
  accentClass = 'clay-btn-indigo',
  onMarkRead,
  onReadAll,
  onClose,
}: {
  open: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  accentClass?: string;
  onMarkRead: (id: number) => void;
  onReadAll: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="In-App Notification Center"
      className="clay-modal-backdrop fixed inset-0 z-50 flex justify-end bg-slate-950/50"
    >
      <div className="w-full max-w-md h-full overflow-y-auto clay-canvas p-5 border-l border-white/60 dark:border-slate-700/60 shadow-2xl flex flex-col">
        <div className="flex items-center justify-between pb-4 border-b border-indigo-200/50 dark:border-slate-700/60">
          <div className="flex items-center gap-2.5">
            <div className={`w-9 h-9 clay-icon-well flex items-center justify-center text-white ${accentClass}`}>
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">In-App Notifications</h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Delivered strictly inside this application · {unreadCount} unread
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="clay-btn clay-btn-soft min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {unreadCount > 0 && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={onReadAll}
              className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
            >
              Mark all as read
            </button>
          </div>
        )}

        <div className="mt-3 space-y-3 flex-1">
          {notifications.length === 0 ? (
            <div className="clay-card p-6 text-center text-xs text-slate-500">
              No in-app notifications yet.
            </div>
          ) : (
            notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 transition-colors duration-150 ${
                  !n.isRead
                    ? n.type.includes('pending_approval') || n.type.includes('overdue')
                      ? 'clay-amber'
                      : 'clay-indigo'
                    : 'clay-card opacity-90'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                    {n.title}
                  </p>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => onMarkRead(n.id)}
                      className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline shrink-0"
                    >
                      Mark read
                    </button>
                  )}
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {n.body}
                </p>
                <p className="mt-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  In-App Alert · {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AnimatedModal open={open} onClose={onCancel} ariaLabel={title}>
      <h3 id="confirm-modal-title" className="text-lg font-extrabold font-display text-slate-900 dark:text-slate-100">
        {title}
      </h3>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="clay-btn clay-btn-soft px-4 py-2 text-sm text-slate-700 dark:text-slate-200"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`clay-btn px-4 py-2 text-sm ${destructive ? 'clay-btn-rose' : 'clay-btn-indigo'}`}
        >
          {confirmLabel}
        </button>
      </div>
    </AnimatedModal>
  );
}

export function ReceiptModal({
  receiptNumber,
  onClose,
}: {
  receiptNumber: string | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    receipt: { receiptNumber: string; amount: string; issuedAt: string };
    payment: {
      paymentMethod: string;
      transactionRef: string;
      upiApp?: string | null;
      upiIdUsed?: string | null;
      proofScreenshotUrl?: string | null;
      approvedByName?: string | null;
      approvedByRole?: string | null;
      approvedAt?: string | null;
      paidAt: string;
      notes: string | null;
    };
    invoice: { invoiceNumber: string; title: string; totalAmount: string; pendingAmount: string };
    student: { fullName: string; studentCode: string; admissionNumber: string };
    school: { name: string; address: string; phone: string; email: string; upiId?: string };
  } | null>(null);

  useEffect(() => {
    if (!receiptNumber) return;
    setLoading(true);
    setError(null);
    apiFetch<typeof data>(`/api/payments/receipts/${encodeURIComponent(receiptNumber)}`)
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load receipt'))
      .finally(() => setLoading(false));
  }, [receiptNumber]);

  if (!receiptNumber) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Official Payment Receipt"
      className="clay-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55"
    >
      <div className="clay-modal-panel w-full max-w-lg clay-card p-6">
        <div className="flex items-center justify-between border-b border-indigo-100 dark:border-slate-700/70 pb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Official Payment Receipt
            </h3>
            <p className="text-xs font-mono text-indigo-700 dark:text-indigo-300 font-semibold">{receiptNumber}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="clay-btn clay-btn-soft min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5">
          {loading && <LoadingSkeleton rows={3} />}
          {error && <ErrorBanner message={error} />}
          {data && (
            <div className="space-y-5 text-sm">
              <div className="clay-emerald p-4 flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">{data.school.name}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{data.school.address}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{data.school.phone}</p>
                </div>
                <StatusText status="verified" />
              </div>

              <div className="grid grid-cols-2 gap-3 py-4 border-y border-indigo-100 dark:border-slate-700/70">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Student</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{data.student.fullName}</p>
                  <p className="text-xs font-mono text-slate-500">{data.student.studentCode}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Invoice</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{data.invoice.title}</p>
                  <p className="text-xs font-mono text-slate-500">{data.invoice.invoiceNumber}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Payment Channel</p>
                  <p className="font-semibold capitalize text-slate-900 dark:text-slate-100">
                    {data.payment.upiApp
                      ? `${data.payment.upiApp} (${data.payment.paymentMethod.toUpperCase()})`
                      : data.payment.paymentMethod.replace('_', ' ')}
                  </p>
                  {data.payment.upiIdUsed && (
                    <p className="text-[11px] font-mono text-indigo-700 dark:text-indigo-300">
                      UPI: {data.payment.upiIdUsed}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Transaction / UTR Ref</p>
                  <p className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {data.payment.transactionRef}
                  </p>
                </div>
                {data.payment.approvedByName && (
                  <div className="col-span-2 clay-sky p-3 flex items-center gap-2.5 text-xs">
                    <ShieldCheck className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0" />
                    <span className="text-slate-800 dark:text-slate-100">
                      Verified &amp; Approved by <strong>{data.payment.approvedByName}</strong> (
                      {data.payment.approvedByRole === 'faculty' ? 'Class Teacher / Faculty' : 'School Admin'})
                    </span>
                  </div>
                )}
                {data.payment.proofScreenshotUrl && (
                  <div className="col-span-2 rounded-2xl border border-indigo-100 dark:border-slate-700 p-2.5 flex items-center gap-3 bg-slate-50/70 dark:bg-slate-800/50">
                    <img
                      src={data.payment.proofScreenshotUrl}
                      alt="Verified payment screenshot"
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                    <div className="text-xs">
                      <p className="font-bold text-slate-900 dark:text-white">Verified Payment Proof Attached</p>
                      <p className="text-slate-500 font-mono text-[11px]">UTR: {data.payment.transactionRef}</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Amount Paid</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                    {formatInr(data.receipt.amount)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500 dark:text-slate-400">Remaining Invoice Balance</p>
                  <p className="text-base font-bold font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatInr(data.invoice.pendingAmount)}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2 no-print">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="clay-btn clay-btn-indigo inline-flex items-center gap-2 px-5 py-2.5 text-sm"
                >
                  <Printer className="w-4 h-4" />
                  Print / Save PDF
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ImageLightboxModal({
  imageUrl,
  title,
  subtitle,
  onClose,
}: {
  imageUrl: string | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}) {
  if (!imageUrl) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Payment Proof Screenshot'}
      className="clay-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70"
      onClick={onClose}
    >
      <div
        className="clay-modal-panel w-full max-w-2xl clay-card p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
              {title || 'Payment Proof Screenshot'}
            </h3>
            {subtitle && (
              <p className="text-xs font-mono text-indigo-700 dark:text-indigo-300 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close screenshot preview"
            className="clay-btn clay-btn-soft min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-600 dark:text-slate-200 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="rounded-2xl overflow-hidden bg-slate-900/5 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700 flex items-center justify-center max-h-[72vh]">
          <img
            src={imageUrl}
            alt={title || 'Uploaded payment screenshot'}
            className="max-w-full max-h-[70vh] object-contain"
          />
        </div>
      </div>
    </div>
  );
}

export function StudentProfileDrawer({
  studentId,
  onClose,
}: {
  studentId: number | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<{
    student: {
      fullName: string;
      studentCode: string;
      admissionNumber: string;
      dateOfBirth: string;
      gender: string;
      bloodGroup: string | null;
      photoUrl: string | null;
      address: string;
      status: string;
      className: string;
      sectionName: string;
      rollNumber: number;
    };
    parents: Array<{ fullName: string; mobile: string; email: string; occupation: string | null }>;
    attendanceSummary: { total: number; present: number; absent: number; leave: number; percentage: number };
    invoices: Array<{ invoiceNumber: string; title: string; totalAmount: string; pendingAmount: string; status: string; dueDate: string }>;
    reportCards: Array<{
      examinationName: string;
      percentage: string;
      overallGrade: string;
      gpa: string;
      subjects: Array<{ subjectName: string; marksObtained: number; maxMarks: number; grade: string }>;
    }>;
  } | null>(null);

  useEffect(() => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    apiFetch<typeof profile>(`/api/students/${studentId}`)
      .then((res) => setProfile(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load student profile'))
      .finally(() => setLoading(false));
  }, [studentId]);

  if (!studentId) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Student Profile"
      className="clay-modal-backdrop fixed inset-0 z-50 flex justify-end bg-slate-950/50"
    >
      <div className="w-full max-w-xl h-full overflow-y-auto clay-canvas border-l border-white/60 dark:border-slate-700/60 p-6">
        <div className="flex items-center justify-between pb-4 border-b border-indigo-200/50 dark:border-slate-700/70">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">Student Profile</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close student profile"
            className="clay-btn clay-btn-soft min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {loading && <LoadingSkeleton rows={5} />}
          {error && <ErrorBanner message={error} />}
          {profile && (
            <>
              <div className="clay-indigo p-5 flex items-center gap-4">
                <Avatar src={profile.student.photoUrl} name={profile.student.fullName} size="xl" />
                <div>
                  <h4 className="text-xl font-bold text-slate-900 dark:text-white">
                    {profile.student.fullName}
                  </h4>
                  <p className="text-xs font-medium text-indigo-800 dark:text-indigo-200 mt-0.5">
                    {profile.student.className} · Section {profile.student.sectionName} · Roll #{profile.student.rollNumber}
                  </p>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-1">
                    {profile.student.studentCode} · {profile.student.admissionNumber}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-sm">
                <div className="clay-emerald p-4">
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 font-medium">Attendance</p>
                  <p className="text-xl font-bold font-mono tabular-nums text-emerald-950 dark:text-white mt-1">
                    {profile.attendanceSummary.percentage}%
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    {profile.attendanceSummary.present}P / {profile.attendanceSummary.absent}A / {profile.attendanceSummary.leave}L
                  </p>
                </div>
                <div className="clay-sky p-4">
                  <p className="text-xs text-sky-800 dark:text-sky-200 font-medium">Date of Birth</p>
                  <p className="font-bold text-slate-900 dark:text-white mt-1">{profile.student.dateOfBirth}</p>
                  <p className="text-[11px] text-sky-700 dark:text-sky-300">{profile.student.gender} · {profile.student.bloodGroup || 'N/A'}</p>
                </div>
                <div className="clay-violet p-4">
                  <p className="text-xs text-violet-800 dark:text-violet-200 font-medium">Status</p>
                  <div className="mt-2">
                    <StatusText status={profile.student.status} />
                  </div>
                </div>
              </div>

              <div className="clay-card p-5">
                <h5 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">
                  Parent & Guardian Details
                </h5>
                {profile.parents.map((p, idx) => (
                  <div key={idx} className="text-sm text-slate-700 dark:text-slate-300 space-y-0.5">
                    <p className="font-semibold">{p.fullName}</p>
                    <p className="text-xs text-slate-500">
                      {p.mobile} · {p.email}
                    </p>
                  </div>
                ))}
                <p className="text-xs text-slate-500 mt-2">{profile.student.address}</p>
              </div>

              <div className="clay-card p-5">
                <h5 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
                  Fee Records
                </h5>
                {profile.invoices.length === 0 ? (
                  <p className="text-xs text-slate-500">No invoices generated yet.</p>
                ) : (
                  <div className="space-y-2.5">
                    {profile.invoices.map((inv) => (
                      <div key={inv.invoiceNumber} className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{inv.title}</p>
                          <p className="text-slate-500 font-mono">
                            {inv.invoiceNumber} · Due {inv.dueDate}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatInr(inv.pendingAmount)} due
                          </p>
                          <StatusText status={inv.status} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="clay-card p-5">
                <h5 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
                  Examination Results
                </h5>
                {profile.reportCards.length === 0 ? (
                  <p className="text-xs text-slate-500">No published examination results yet.</p>
                ) : (
                  <div className="space-y-3">
                    {profile.reportCards.map((rc, idx) => (
                      <div key={idx} className="clay-violet p-4">
                        <div className="flex items-center justify-between mb-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {rc.examinationName}
                          </p>
                          <p className="text-xs font-mono font-bold text-violet-800 dark:text-violet-200">
                            {rc.percentage}% · Grade {rc.overallGrade} · GPA {rc.gpa}
                          </p>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          {rc.subjects.map((sub, sIdx) => (
                            <div key={sIdx} className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                              <span>{sub.subjectName}</span>
                              <span className="font-mono tabular-nums font-semibold">
                                {sub.marksObtained}/{sub.maxMarks} ({sub.grade})
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
