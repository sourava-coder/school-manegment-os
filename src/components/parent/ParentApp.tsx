import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Image as ImageIcon,
  IdCard,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  Moon,
  Printer,
  ReceiptIndianRupee,
  Send,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  User,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PWAInstallButton } from '../shared/PwaControls';
import { buildUpiDeepLink, extractReceiptNumber, formatInr, getTodayIsoDate } from '../../lib/schoolLogic';
import type {
  AnnouncementItem,
  AuthUser,
  ExaminationItem,
  FeeInvoiceRow,
  LeaveItem,
  NotificationItem,
  SchoolConfig,
} from '../../types/school';
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  ImageLightboxModal,
  LoadingSkeleton,
  ReceiptModal,
  RefreshDataButton,
  StatusText,
} from '../shared/UiPrimitives';
import { ActionLoadingOverlay, TabTransition } from '../shared/MotionAndLoaders';
import { ProfileEditRequestPanel } from '../shared/ProfileEditRequestPanel';
import { StudentIdCard } from '../shared/StudentIdCard';

type ParentTab = 'dashboard' | 'id-card' | 'attendance' | 'fees' | 'academics' | 'alerts' | 'profile';

interface LinkedChildSummary {
  id: number;
  studentCode: string;
  admissionNumber: string;
  fullName: string;
  photoUrl: string | null;
  dateOfBirth: string;
  bloodGroup: string | null;
  address: string;
  classId: number | null;
  className: string;
  sectionId: number | null;
  sectionName: string;
  rollNumber: number;
  todayAttendance: string;
  attendanceSummary: { total: number; present: number; absent: number; leave: number; percentage: number };
  pendingFees: number;
  nextDueDate: string | null;
  latestReport: {
    examinationName: string;
    percentage: string;
    overallGrade: string;
    gpa: string;
    rankInSection: number | null;
  } | null;
}

interface PaymentConfig {
  upiId: string;
  upiPayeeName: string;
  bankName: string;
  bankAccountHolder: string;
  bankAccountNumber: string;
  bankIfscCode: string;
  bankBranch: string;
}

const UPI_APPS = [
  { id: 'Google Pay', method: 'upi' as const, label: 'Google Pay' },
  { id: 'PhonePe', method: 'upi' as const, label: 'PhonePe' },
  { id: 'Paytm', method: 'upi' as const, label: 'Paytm' },
  { id: 'BHIM UPI', method: 'upi' as const, label: 'BHIM UPI' },
  { id: 'Bank Transfer', method: 'bank_transfer' as const, label: 'Bank / NEFT' },
];

const ALLOWED_PROOF_MIME = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);

async function compressPaymentProofFile(file: File): Promise<string> {
  if (!ALLOWED_PROOF_MIME.has(file.type.toLowerCase())) {
    throw new Error('Please upload a PNG, JPG, or WebP screenshot image.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Screenshot image is too large (max 10 MB).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  // Keep small images directly without losing sharpness
  if (rawDataUrl.length <= 280_000) {
    return rawDataUrl;
  }

  // Compress larger mobile screenshots cleanly via canvas
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1080;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const compressed = canvas.toDataURL('image/jpeg', 0.82);
      resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export function ParentApp({
  user,
  school,
  darkMode,
  onToggleDark,
  onLogout,
}: {
  user: AuthUser;
  school: SchoolConfig | null;
  darkMode: boolean;
  onToggleDark: () => void;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<ParentTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const [children, setChildren] = useState<LinkedChildSummary[]>([]);
  const [activeChildId, setActiveChildId] = useState<number>(user.linkedStudentIds[0] || 0);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig>({
    upiId: school?.upiId || '',
    upiPayeeName: school?.upiPayeeName || '',
    bankName: school?.bankName || '',
    bankAccountHolder: school?.bankAccountHolder || '',
    bankAccountNumber: school?.bankAccountNumber || '',
    bankIfscCode: school?.bankIfscCode || '',
    bankBranch: school?.bankBranch || '',
  });
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [childAttendance, setChildAttendance] = useState<{
    overallSummary: { total: number; present: number; absent: number; leave: number; percentage: number };
    history: Array<{ id: number; attendanceDate: string; status: string; remarks: string | null; markedByName: string }>;
  } | null>(null);
  const [invoices, setInvoices] = useState<FeeInvoiceRow[]>([]);
  const [feeSummary, setFeeSummary] = useState({ totalBilled: 0, totalPaid: 0, totalPending: 0, overdueCount: 0 });
  const [examinations, setExaminations] = useState<ExaminationItem[]>([]);
  const [timetable, setTimetable] = useState<Array<any>>([]);
  const [homeworkList, setHomeworkList] = useState<Array<any>>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);

  // 1-Click UPI Payment Modal & Forms
  const [payInvoice, setPayInvoice] = useState<FeeInvoiceRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [selectedUpiApp, setSelectedUpiApp] = useState<string>('Google Pay');
  const [payMethod, setPayMethod] = useState<'upi' | 'bank_transfer'>('upi');
  const [utrRef, setUtrRef] = useState('');
  const [proofScreenshotUrl, setProofScreenshotUrl] = useState<string | null>(null);
  const [proofFileName, setProofFileName] = useState<string>('');
  const [proofError, setProofError] = useState<string | null>(null);
  const [previewProof, setPreviewProof] = useState<{ url: string; subtitle: string } | null>(null);
  const [receiptNo, setReceiptNo] = useState<string | null>(null);
  const [leaveForm, setLeaveForm] = useState({ startDate: getTodayIsoDate(), endDate: getTodayIsoDate(), reason: '' });
  const [contactForm, setContactForm] = useState({ title: '', body: '' });
  const [prefs, setPrefs] = useState({ attendance: true, fees: true, exams: true, announcements: true });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  const loadChildrenAndCommon = useCallback(async () => {
    setError(null);
    try {
      const [childRes, annRes, notifRes, lvRes, cfgRes] = await Promise.all([
        apiFetch<{ children: LinkedChildSummary[] }>('/api/parents/children'),
        apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements'),
        apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications'),
        apiFetch<{ leaves: LeaveItem[] }>('/api/academics/leaves'),
        apiFetch<{ paymentConfig: PaymentConfig }>('/api/fees/payment-config'),
      ]);
      setChildren(childRes.children);
      setAnnouncements(annRes.announcements);
      setNotifications(notifRes.notifications);
      setUnreadCount(notifRes.unreadCount);
      setLeaves(lvRes.leaves);
      if (cfgRes.paymentConfig) {
        setPaymentConfig(cfgRes.paymentConfig);
      }

      const nextChildId = activeChildId || childRes.children[0]?.id || 0;
      if (nextChildId && nextChildId !== activeChildId) {
        setActiveChildId(nextChildId);
      }

      if (nextChildId) {
        const [attRes, feeRes, examRes, ttRes, hwRes] = await Promise.all([
          apiFetch<typeof childAttendance>(`/api/attendance/students?studentId=${nextChildId}`),
          apiFetch<{ invoices: FeeInvoiceRow[]; summary: typeof feeSummary }>(
            `/api/fees/invoices?studentId=${nextChildId}`,
          ),
          apiFetch<{ examinations: ExaminationItem[] }>(`/api/examinations?studentId=${nextChildId}`),
          apiFetch<{ timetable: Array<any> }>(`/api/academics/timetable?studentId=${nextChildId}`),
          apiFetch<{ homework: Array<any> }>(`/api/academics/homework?studentId=${nextChildId}`),
        ]);
        setChildAttendance(attRes);
        setInvoices(feeRes.invoices);
        setFeeSummary(feeRes.summary);
        setExaminations(examRes.examinations);
        setTimetable(ttRes.timetable);
        setHomeworkList(hwRes.homework);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load parent portal data.');
    } finally {
      setLoading(false);
    }
  }, [activeChildId]);

  useEffect(() => {
    loadChildrenAndCommon();
  }, [loadChildrenAndCommon]);

  async function refreshData() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadChildrenAndCommon();
    } finally {
      setRefreshing(false);
    }
  }

  // Strictly single-student session: always display ONLY the logged-in student
  const activeChild = children[0];
  const firstUnpaidInvoice = invoices.find((inv) => Number(inv.pendingAmount) > 0) || null;

  function openOneClickUpi(inv: FeeInvoiceRow) {
    setPayInvoice(inv);
    setPayAmount(Number(inv.pendingAmount).toFixed(2));
    setSelectedUpiApp('Google Pay');
    setPayMethod('upi');
    setUtrRef('');
    setProofScreenshotUrl(null);
    setProofFileName('');
    setProofError(null);
  }

  async function handleProofFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProofError(null);
    try {
      const dataUrl = await compressPaymentProofFile(file);
      setProofScreenshotUrl(dataUrl);
      setProofFileName(file.name);
    } catch (err) {
      setProofScreenshotUrl(null);
      setProofFileName('');
      setProofError(err instanceof Error ? err.message : 'Unable to load payment screenshot.');
    }
  }

  async function handleCopyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      setFeedback({ text: `${label}: ${value}` });
    }
  }

  async function handleOneClickPaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    if (payMethod === 'upi' && !paymentConfig.upiId.trim()) {
      setProofError('UPI payment details have not been configured by the administrator yet.');
      return;
    }
    if (
      payMethod === 'bank_transfer' &&
      (!paymentConfig.bankName.trim() ||
        !paymentConfig.bankAccountNumber.trim() ||
        !paymentConfig.bankIfscCode.trim())
    ) {
      setProofError('Bank transfer details have not been configured by the administrator yet.');
      return;
    }
    const cleanedUtr = utrRef.trim();
    if (cleanedUtr.length < 6) {
      setProofError('Please enter a valid UTR / Transaction Reference Number (at least 6 characters).');
      return;
    }
    if (!proofScreenshotUrl) {
      setProofError('Please upload your payment screenshot before submitting for faculty verification.');
      return;
    }
    setProofError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{
        awaitingApproval?: boolean;
        message?: string;
        receipt: { receiptNumber: string } | null;
      }>('/api/payments', {
        method: 'POST',
        body: {
          invoiceId: payInvoice.id,
          amount: Number(payAmount),
          paymentMethod: payMethod,
          upiApp: selectedUpiApp,
          transactionRef: cleanedUtr,
          proofScreenshotUrl,
        },
      });
      setPayInvoice(null);
      setUtrRef('');
      setProofScreenshotUrl(null);
      setProofFileName('');
      if (res.awaitingApproval) {
        setFeedback({
          text:
            res.message ||
            'Payment screenshot & UTR submitted! Sent to your Class Teacher for verification. Your receipt will arrive once verified.',
        });
      } else if (res.receipt?.receiptNumber) {
        setFeedback({ text: `Payment verified! Receipt ${res.receipt.receiptNumber} generated.` });
        setReceiptNo(res.receipt.receiptNumber);
      }
      await loadChildrenAndCommon();
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Payment submission failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitStudentLeave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeChild) return;
    setBusy(true);
    try {
      await apiFetch('/api/academics/leaves', {
        method: 'POST',
        body: {
          studentId: activeChild.id,
          ...leaveForm,
        },
      });
      setLeaveForm({ startDate: getTodayIsoDate(), endDate: getTodayIsoDate(), reason: '' });
      setFeedback({ text: `Leave request submitted for ${activeChild.fullName}.` });
      await loadChildrenAndCommon();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not submit leave request.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleContactSchool(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/announcements', {
        method: 'POST',
        body: {
          title: contactForm.title,
          body: contactForm.body,
          scope: 'individual_parent',
        },
      });
      setContactForm({ title: '', body: '' });
      setFeedback({ text: 'In-app message sent to school administration and class faculty.' });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not send message.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkRead(id: number) {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await loadChildrenAndCommon();
  }

  async function handleReadAll() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadChildrenAndCommon();
  }

  async function handleSavePrefs(next: typeof prefs) {
    setPrefs(next);
    try {
      await apiFetch('/api/parents/preferences', { method: 'PUT', body: next });
      setFeedback({ text: 'In-app notification preferences saved.' });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not save preferences.', isError: true });
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/auth/change-password', { method: 'POST', body: pwForm });
      setPwForm({ currentPassword: '', newPassword: '' });
      setFeedback({ text: 'Password updated securely.' });
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Password update failed.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  const navItems: Array<{
    id: ParentTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'id-card', label: 'ID Card', icon: IdCard },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck2 },
    { id: 'fees', label: 'Fees & UPI', icon: CreditCard, badge: feeSummary.overdueCount },
    { id: 'academics', label: 'Academics', icon: BookOpen },
    { id: 'alerts', label: 'In-App Alerts', icon: Bell, badge: unreadCount },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const publishedReports = examinations.flatMap((ex) =>
    ex.reportCards.map((rc) => ({ ...rc, examName: ex.name, term: ex.term })),
  );

  const pendingApprovalPaymentsCount = invoices.reduce(
    (sum, inv) => sum + inv.payments.filter((p) => p.gatewayStatus === 'pending_approval').length,
    0,
  );

  const liveUpiLink = payInvoice
    ? buildUpiDeepLink({
        upiId: paymentConfig.upiId,
        payeeName: paymentConfig.upiPayeeName,
        amount: Number(payAmount) || Number(payInvoice.pendingAmount),
        note: `${payInvoice.invoiceNumber} ${payInvoice.studentName}`,
      })
    : '';

  return (
    <div className="min-h-screen clay-canvas text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar — Warm Amber Claymorphism Parent Identity */}
      <aside className="hidden lg:flex lg:w-68 lg:flex-col lg:fixed lg:inset-y-0 clay-sidebar no-print">
        <div className="h-18 px-5 flex items-center gap-3 border-b border-amber-100/80 dark:border-slate-700/60">
          <img
            src="/icon.svg"
            alt="School OS"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-2xl object-cover ring-2 ring-white shadow-md"
          />
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate font-display text-amber-800 dark:text-amber-300">
              Parents App
            </p>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {school?.name || 'School OS'}
            </p>
          </div>
        </div>

        <nav aria-label="Parent navigation" className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-2xl text-xs font-bold flex items-center justify-between gap-2 transition-colors duration-150 ${
                  active
                    ? 'clay-btn clay-btn-amber text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-amber-50/90 dark:hover:bg-slate-800/80'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-extrabold ${
                      active ? 'bg-white/25 text-white' : 'bg-rose-500 text-white shadow-xs'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-amber-100/80 dark:border-slate-700/60">
          <div className="clay-card p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{user.fullName}</p>
                <p className="text-[11px] font-mono text-slate-500 truncate">{user.mobile || user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="clay-btn clay-btn-soft min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-600 hover:text-rose-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 lg:pl-68 flex flex-col min-w-0 pb-24 lg:pb-10">
        <header className="sticky top-0 z-30 h-16 clay-header px-3.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 no-print">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold truncate font-display text-slate-900 dark:text-white">
              {navItems.find((i) => i.id === tab)?.label}
            </h1>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton target="parent" label="Install" compact />
            <RefreshDataButton refreshing={refreshing} onClick={refreshData} />
            <button
              type="button"
              onClick={() => setTab('alerts')}
              aria-label={`Open in-app alerts (${unreadCount} unread)`}
              className="relative clay-btn clay-btn-soft min-h-[40px] min-w-[40px] flex items-center justify-center text-amber-700 dark:text-amber-300"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center shadow-sm">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTab('profile')}
              aria-label="Open parent profile"
              className={`lg:hidden clay-btn min-h-[40px] min-w-[40px] flex items-center justify-center ${
                tab === 'profile' ? 'clay-btn-amber text-white' : 'clay-btn-soft text-slate-600 dark:text-slate-300'
              }`}
            >
              <User className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="clay-btn clay-btn-soft min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-700 dark:text-amber-300"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="clay-btn clay-btn-soft min-h-[40px] px-2.5 sm:px-3.5 flex items-center justify-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-300"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {feedback && (
            <div
              role="status"
              className={`flex items-center justify-between gap-4 px-5 py-3.5 text-xs font-semibold ${
                feedback.isError
                  ? 'clay-rose text-rose-900 dark:text-rose-100'
                  : 'clay-emerald text-emerald-900 dark:text-emerald-100'
              }`}
            >
              <span>{feedback.text}</span>
              <button type="button" onClick={() => setFeedback(null)} className="underline font-bold">
                Dismiss
              </button>
            </div>
          )}

          {error && <ErrorBanner message={error} onRetry={loadChildrenAndCommon} />}
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : !activeChild ? (
            <EmptyState
              title="No linked children found"
              description="Ask your school administrator to link your student account to your registered mobile number."
            />
          ) : (
            <TabTransition tabKey={`${tab}-${activeChild.id}`}>
              {/* PARENT DASHBOARD */}
              {tab === 'dashboard' && (
                <div className="space-y-6">
                  {/* Highlighted Child Hero & 1-Click UPI CTA */}
                  <div className="clay-amber p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <Avatar src={activeChild.photoUrl} name={activeChild.fullName} size="xl" />
                      <div>
                        <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                          {activeChild.className} · Section {activeChild.sectionName} · Roll #{activeChild.rollNumber}
                        </p>
                        <h2 className="text-2xl font-extrabold font-display text-slate-900 dark:text-white mt-0.5">
                          {activeChild.fullName}
                        </h2>
                        <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                          Student ID: {activeChild.studentCode} · School UPI: {paymentConfig.upiId}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      {firstUnpaidInvoice ? (
                        <button
                          type="button"
                          onClick={() => openOneClickUpi(firstUnpaidInvoice)}
                          className="clay-btn clay-btn-amber min-h-[46px] px-5 text-xs inline-flex items-center gap-2"
                        >
                          <Zap className="w-4 h-4" />
                          1-Click Pay {formatInr(activeChild.pendingFees)} via UPI
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setTab('fees')}
                          className="clay-btn clay-btn-emerald min-h-[46px] px-5 text-xs inline-flex items-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          All Fees Settled · Receipts
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Pending Approval Banner if Parent already submitted UPI */}
                  {pendingApprovalPaymentsCount > 0 && (
                    <div className="clay-sky p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 text-xs">
                        <Clock className="w-5 h-5 text-sky-700 dark:text-sky-300 shrink-0" />
                        <p className="text-slate-800 dark:text-slate-100 font-semibold">
                          You have <strong>{pendingApprovalPaymentsCount}</strong> UPI payment waiting for School Admin or Class Teacher approval. Once approved, your ledger & official receipt update automatically!
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('fees')}
                        className="clay-btn clay-btn-soft px-4 py-2 text-xs font-bold text-sky-800 dark:text-sky-200 shrink-0"
                      >
                        Track Status
                      </button>
                    </div>
                  )}

                  {/* Colourful Clay KPI Grid */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="clay-emerald p-5">
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">
                        Today&apos;s Attendance
                      </p>
                      <div className="mt-2.5">
                        <StatusText status={activeChild.todayAttendance} />
                      </div>
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Live classroom status</p>
                    </div>

                    <div className="clay-sky p-5">
                      <p className="text-xs font-bold text-sky-800 dark:text-sky-200">Monthly Attendance</p>
                      <p className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                        {activeChild.attendanceSummary.percentage}%
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        {activeChild.attendanceSummary.present}P · {activeChild.attendanceSummary.absent}A · {activeChild.attendanceSummary.leave}L
                      </p>
                    </div>

                    <div className={activeChild.pendingFees > 0 ? 'clay-rose p-5' : 'clay-emerald p-5'}>
                      <p className="text-xs font-bold text-slate-700 dark:text-slate-200">Pending Fees</p>
                      <p className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatInr(activeChild.pendingFees)}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 font-mono">
                        {activeChild.nextDueDate ? `Due ${activeChild.nextDueDate}` : 'All settled'}
                      </p>
                    </div>

                    <div className="clay-violet p-5">
                      <p className="text-xs font-bold text-violet-800 dark:text-violet-200">Latest Result</p>
                      <p className="mt-1.5 text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                        {activeChild.latestReport ? `${activeChild.latestReport.percentage}%` : 'Pending'}
                      </p>
                      <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                        {activeChild.latestReport
                          ? `Grade ${activeChild.latestReport.overallGrade} · Rank #${activeChild.latestReport.rankInSection}`
                          : 'Awaiting publish'}
                      </p>
                    </div>
                  </div>

                  {/* Recent In-App Alerts & School Announcements */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="clay-card p-6">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-base font-extrabold font-display">
                          Recent In-App Parent Alerts
                        </h3>
                        <button
                          type="button"
                          onClick={() => setTab('alerts')}
                          className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline"
                        >
                          View All ({unreadCount} unread)
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {notifications.slice(0, 4).map((n) => {
                          const linkedRcpt = extractReceiptNumber(`${n.title} ${n.body}`);
                          return (
                            <div
                              key={n.id}
                              className={`p-3.5 text-xs ${
                                !n.isRead
                                  ? n.type === 'payment_success'
                                    ? 'clay-emerald'
                                    : 'clay-amber'
                                  : 'rounded-2xl bg-slate-50/80 dark:bg-slate-800/60'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
                                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                                </div>
                                {linkedRcpt && (
                                  <button
                                    type="button"
                                    onClick={() => setReceiptNo(linkedRcpt)}
                                    className="clay-btn clay-btn-emerald px-3 py-1.5 text-[11px] inline-flex items-center gap-1 shrink-0"
                                  >
                                    <ReceiptIndianRupee className="w-3.5 h-3.5" />
                                    Receipt
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    <div className="clay-card p-6">
                      <h3 className="text-base font-extrabold font-display mb-3">
                        Latest School Announcements
                      </h3>
                      <div className="space-y-2.5">
                        {announcements.slice(0, 4).map((a) => (
                          <div key={a.id} className="clay-indigo p-3.5 text-xs">
                            <p className="font-bold text-slate-900 dark:text-white">{a.title}</p>
                            <p className="text-slate-600 dark:text-slate-300 mt-0.5">{a.body}</p>
                            <p className="text-indigo-700 dark:text-indigo-300 mt-1 font-medium">
                              {a.targetLabel} · {a.authorName}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === 'id-card' && (
                <section className="mx-auto max-w-3xl space-y-4">
                  <div className="clay-card p-5 sm:p-6">
                    <h2 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
                      Digital ID Card — {activeChild.fullName}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                      This card is generated for your linked student. Print it or save a PDF copy.
                    </p>
                  </div>
                  <StudentIdCard
                    student={{
                      ...activeChild,
                      parentName: user.fullName,
                      parentMobile: user.mobile || '',
                    }}
                    schoolName={school?.name || 'School OS'}
                    schoolPhone={school?.phone}
                    schoolEmail={school?.email}
                    templateUrl={school?.idCardTemplateUrl}
                    textOverrides={school?.idCardTextOverrides}
                  />
                </section>
              )}

              {/* STUDENT ATTENDANCE */}
              {tab === 'attendance' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="clay-indigo p-5">
                      <p className="text-xs font-bold text-indigo-800 dark:text-indigo-200">Attendance Rate</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums mt-1">
                        {childAttendance?.overallSummary.percentage ?? 0}%
                      </p>
                    </div>
                    <div className="clay-emerald p-5">
                      <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">Present Days</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
                        {childAttendance?.overallSummary.present ?? 0}
                      </p>
                    </div>
                    <div className="clay-rose p-5">
                      <p className="text-xs font-bold text-rose-800 dark:text-rose-200">Absent Days</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-1">
                        {childAttendance?.overallSummary.absent ?? 0}
                      </p>
                    </div>
                    <div className="clay-amber p-5">
                      <p className="text-xs font-bold text-amber-800 dark:text-amber-200">Approved Leave</p>
                      <p className="text-2xl font-extrabold font-mono tabular-nums text-amber-700 dark:text-amber-300 mt-1">
                        {childAttendance?.overallSummary.leave ?? 0}
                      </p>
                    </div>
                  </div>

                  <div className="clay-card p-6">
                    <h2 className="text-base font-extrabold font-display mb-4">
                      Attendance History — {activeChild.fullName}
                    </h2>
                    <div className="space-y-2.5">
                      {(childAttendance?.history || []).map((rec) => (
                        <div
                          key={rec.id}
                          className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 flex items-center justify-between text-xs"
                        >
                          <div>
                            <p className="font-mono font-bold text-slate-900 dark:text-white">
                              {rec.attendanceDate}
                            </p>
                            <p className="text-slate-500">
                              Marked by {rec.markedByName}
                              {rec.remarks ? ` · ${rec.remarks}` : ''}
                            </p>
                          </div>
                          <StatusText status={rec.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* FEES, SCHOOL UPI & BANK DETAILS + 1-CLICK PAYMENT */}
              {tab === 'fees' && (
                <div className="space-y-6">
                  {/* School Verified UPI & Bank Account Highlight Card (Set by Admin) */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-6 clay-indigo p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 shrink-0 clay-icon-well clay-btn-indigo flex items-center justify-center text-white">
                            <Smartphone className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-800 dark:text-indigo-200">
                              Official School UPI ID
                            </p>
                            <p className="text-sm sm:text-base font-extrabold font-mono text-slate-900 dark:text-white break-all">
                              {paymentConfig.upiId}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText('UPI ID', paymentConfig.upiId)}
                          className="clay-btn clay-btn-soft px-3.5 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedField === 'UPI ID' ? 'Copied!' : 'Copy UPI'}
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                        Payee Name: <strong>{paymentConfig.upiPayeeName}</strong> · Tap &ldquo;1-Click Pay via UPI&rdquo; on any invoice below, and Admin or your child&apos;s Class Teacher will approve &amp; issue your official receipt.
                      </p>
                    </div>

                    <div className="lg:col-span-6 clay-sky p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 shrink-0 clay-icon-well clay-btn-teal flex items-center justify-center text-white">
                            <Building2 className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-sky-800 dark:text-sky-200">
                              School Bank Transfer Account
                            </p>
                            <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {paymentConfig.bankName} ({paymentConfig.bankBranch})
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              'Bank A/C',
                              `${paymentConfig.bankAccountNumber} / IFSC ${paymentConfig.bankIfscCode}`,
                            )
                          }
                          className="clay-btn clay-btn-soft px-3.5 py-2 text-xs font-bold text-sky-800 dark:text-sky-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {copiedField === 'Bank A/C' ? 'Copied!' : 'Copy A/C'}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-slate-700 dark:text-slate-200 pt-1">
                        <span>A/C: <strong>{paymentConfig.bankAccountNumber}</strong></span>
                        <span>IFSC: <strong>{paymentConfig.bankIfscCode}</strong></span>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Account Holder: <strong>{paymentConfig.bankAccountHolder}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Fee Summary Tiles */}
                  <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                    <div className="clay-card p-3.5 sm:p-5">
                      <p className="text-[11px] sm:text-xs font-semibold text-slate-500">Total Billed</p>
                      <p className="text-sm sm:text-xl font-extrabold font-mono tabular-nums mt-1 truncate">
                        {formatInr(feeSummary.totalBilled)}
                      </p>
                    </div>
                    <div className="clay-emerald p-3.5 sm:p-5">
                      <p className="text-[11px] sm:text-xs font-bold text-emerald-800 dark:text-emerald-200">
                        Verified Paid
                      </p>
                      <p className="text-sm sm:text-xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-1 truncate">
                        {formatInr(feeSummary.totalPaid)}
                      </p>
                    </div>
                    <div className={`${feeSummary.totalPending > 0 ? 'clay-amber' : 'clay-emerald'} p-3.5 sm:p-5`}>
                      <p className="text-[11px] sm:text-xs font-bold text-slate-700 dark:text-slate-200">
                        Pending
                      </p>
                      <p className="text-sm sm:text-xl font-extrabold font-mono tabular-nums text-amber-800 dark:text-amber-200 mt-1 truncate">
                        {formatInr(feeSummary.totalPending)}
                      </p>
                    </div>
                  </div>

                  {/* Invoices List */}
                  <div className="space-y-4">
                    {invoices.map((inv) => {
                      const pendingSub = inv.payments.filter((p) => p.gatewayStatus === 'pending_approval');
                      const rejectedSub = inv.payments.filter((p) => p.gatewayStatus === 'rejected');
                      const verifiedSub = inv.payments.filter((p) => p.gatewayStatus === 'verified');

                      return (
                        <div key={inv.id} className="clay-card p-5 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                                {inv.title}
                              </h3>
                              <p className="text-xs font-mono text-slate-500 mt-0.5">
                                {inv.invoiceNumber} · Due {inv.dueDate}
                                {Number(inv.lateFeeAmount) > 0
                                  ? ` · Late fee ${formatInr(inv.lateFeeAmount)}`
                                  : ''}
                              </p>
                            </div>
                            <StatusText status={inv.status} />
                          </div>

                          {/* Highlight Pending Approval Payments */}
                          {pendingSub.map((p) => (
                            <div
                              key={p.id}
                              className="clay-amber p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-2.5 text-amber-950 dark:text-amber-100">
                                <Clock className="w-4 h-4 shrink-0 text-amber-700 dark:text-amber-300" />
                                <span>
                                  <strong>{formatInr(p.amount)}</strong> via {p.upiApp || 'UPI'} ·{' '}
                                  <strong>Sent to Class Teacher for Screenshot &amp; UTR Verification</strong>
                                </span>
                              </div>
                              <div className="flex items-center gap-2.5">
                                <span className="font-mono text-[11px] font-bold text-amber-800 dark:text-amber-200">
                                  UTR: {p.transactionRef}
                                </span>
                                {p.proofScreenshotUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewProof({
                                        url: p.proofScreenshotUrl!,
                                        subtitle: `${inv.invoiceNumber} · UTR ${p.transactionRef}`,
                                      })
                                    }
                                    className="clay-btn clay-btn-soft px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:text-indigo-200 inline-flex items-center gap-1"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" />
                                    Proof
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}

                          {/* Highlight Rejected Payments */}
                          {rejectedSub.map((p) => (
                            <div key={p.id} className="clay-rose p-3.5 text-xs text-rose-900 dark:text-rose-100">
                              <strong>Not Approved ({formatInr(p.amount)} · {p.transactionRef}):</strong>{' '}
                              {p.rejectionReason || 'Verification failed. Please re-submit with valid UTR.'}
                            </div>
                          ))}

                          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-700/60 text-xs">
                            <div className="font-mono tabular-nums flex flex-wrap gap-4">
                              <span>Total: <strong>{formatInr(inv.totalAmount)}</strong></span>
                              <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                                Paid: {formatInr(inv.paidAmount)}
                              </span>
                              <span className="text-amber-800 dark:text-amber-300 font-extrabold">
                                Pending: {formatInr(inv.pendingAmount)}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {Number(inv.pendingAmount) > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openOneClickUpi(inv)}
                                  className="clay-btn clay-btn-amber min-h-[42px] px-4 text-xs inline-flex items-center gap-1.5"
                                >
                                  <Zap className="w-4 h-4" />
                                  1-Click Pay via UPI
                                </button>
                              )}
                              {verifiedSub.map((p) =>
                                p.receiptNumber ? (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => setReceiptNo(p.receiptNumber!)}
                                    className="clay-btn clay-btn-emerald min-h-[42px] px-4 text-xs inline-flex items-center gap-1.5"
                                  >
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    Receipt {p.receiptNumber}
                                  </button>
                                ) : null,
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ACADEMICS: REPORT CARDS, HOMEWORK & TIMETABLE */}
              {tab === 'academics' && (
                <div className="space-y-6">
                  <div className="clay-card p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-extrabold font-display">
                        Published Examination Report Cards — {activeChild.fullName}
                      </h2>
                      {publishedReports.length > 0 && (
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="no-print clay-btn clay-btn-soft px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Print Report Card
                        </button>
                      )}
                    </div>

                    {publishedReports.length === 0 ? (
                      <p className="text-xs text-slate-500">No examination results published yet for this child.</p>
                    ) : (
                      publishedReports.map((rc) => (
                        <div key={rc.id} className="clay-violet p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-violet-200/70 dark:border-violet-800/50">
                            <div>
                              <h3 className="text-sm font-extrabold">{rc.examName}</h3>
                              <p className="text-xs text-slate-600 dark:text-slate-300">
                                {rc.term} · {rc.teacherRemarks}
                              </p>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                                {rc.percentage}% · Grade {rc.overallGrade}
                              </p>
                              <p className="text-xs text-violet-800 dark:text-violet-200">
                                GPA {rc.gpa} · Section Rank #{rc.rankInSection ?? '-'}
                              </p>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                            {rc.subjectMarks.map((sm) => (
                              <div key={sm.subjectId} className="clay-card px-3.5 py-2 flex items-center justify-between">
                                <span className="font-semibold text-slate-700 dark:text-slate-200">
                                  {sm.subjectName}
                                </span>
                                <span className="font-mono tabular-nums font-bold">
                                  {sm.marksObtained}/{sm.maxMarks} ({sm.grade})
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="clay-card p-6">
                      <h3 className="text-sm font-extrabold mb-3">Homework Assignments</h3>
                      <div className="space-y-2.5">
                        {homeworkList.length === 0 ? (
                          <p className="text-xs text-slate-500">No homework assigned right now.</p>
                        ) : (
                          homeworkList.map((h) => (
                            <div key={h.id} className="clay-sky p-3.5 text-xs">
                              <p className="font-bold text-slate-900 dark:text-white">{h.title}</p>
                              <p className="text-slate-600 dark:text-slate-300 mt-0.5">{h.description}</p>
                              <p className="text-sky-800 dark:text-sky-200 mt-1 font-mono font-semibold">
                                {h.subjectName} · Due {h.dueDate}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="clay-card p-6">
                      <h3 className="text-sm font-extrabold mb-3">Class Timetable</h3>
                      <div className="space-y-2">
                        {timetable.slice(0, 10).map((t) => (
                          <div
                            key={t.id}
                            className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 flex items-center justify-between text-xs"
                          >
                            <div>
                              <span className="font-bold">{t.subjectName}</span>
                              <span className="text-slate-500"> · {t.dayOfWeek} P{t.periodNumber}</span>
                            </div>
                            <span className="font-mono text-slate-500">
                              {t.startTime} · {t.facultyName}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* IN-APP ALERTS, LEAVE REQUESTS & SCHOOL COMMUNICATION */}
              {tab === 'alerts' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 clay-card p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-extrabold font-display">
                          In-App Notification Center ({unreadCount} unread)
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          All fee reminders, UPI receipts, attendance marks & notices stay strictly inside this app.
                        </p>
                      </div>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleReadAll}
                          className="text-xs font-bold text-amber-700 dark:text-amber-300 hover:underline"
                        >
                          Mark All Read
                        </button>
                      )}
                    </div>
                    <div className="space-y-3">
                      {notifications.map((n) => {
                        const linkedRcpt = extractReceiptNumber(`${n.title} ${n.body}`);
                        return (
                          <div
                            key={n.id}
                            className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                              !n.isRead
                                ? n.type === 'payment_success'
                                  ? 'clay-emerald'
                                  : 'clay-amber'
                                : 'rounded-2xl bg-slate-50/80 dark:bg-slate-800/60'
                            }`}
                          >
                            <div className="text-xs">
                              <p className="font-bold text-slate-900 dark:text-white">{n.title}</p>
                              <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{n.body}</p>
                              <p className="text-slate-500 mt-1.5 font-mono text-[10px]">
                                In-App Notification · {new Date(n.createdAt).toLocaleString()}
                              </p>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              {linkedRcpt && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptNo(linkedRcpt)}
                                  className="clay-btn clay-btn-emerald px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
                                >
                                  <ReceiptIndianRupee className="w-3.5 h-3.5" />
                                  Open Receipt {linkedRcpt}
                                </button>
                              )}
                              {!n.isRead && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkRead(n.id)}
                                  className="text-xs font-bold text-amber-800 dark:text-amber-200 hover:underline"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="lg:col-span-5 space-y-6">
                    <form onSubmit={handleSubmitStudentLeave} className="clay-card p-6 space-y-3">
                      <h3 className="text-sm font-extrabold">Submit Leave Request for {activeChild.fullName}</h3>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="date"
                          required
                          value={leaveForm.startDate}
                          onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                          className="clay-input min-h-[40px] px-3 text-xs font-mono"
                        />
                        <input
                          type="date"
                          required
                          value={leaveForm.endDate}
                          onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                          className="clay-input min-h-[40px] px-3 text-xs font-mono"
                        />
                      </div>
                      <textarea
                        required
                        rows={2}
                        placeholder="Reason for student absence..."
                        value={leaveForm.reason}
                        onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                        className="clay-input w-full p-3 text-xs"
                      />
                      <button type="submit" disabled={busy} className="clay-btn clay-btn-amber w-full min-h-[42px] text-xs">
                        Submit Student Leave
                      </button>

                      {leaves.length > 0 && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-700/60 space-y-2">
                          {leaves.slice(0, 3).map((lv) => (
                            <div key={lv.id} className="flex items-center justify-between text-xs">
                              <span className="truncate pr-2 font-medium">
                                {lv.subjectName} ({lv.startDate})
                              </span>
                              <StatusText status={lv.status} />
                            </div>
                          ))}
                        </div>
                      )}
                    </form>

                    <form onSubmit={handleContactSchool} className="clay-card p-6 space-y-3">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                        <h3 className="text-sm font-extrabold">Contact School Office (In-App)</h3>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="Subject"
                        value={contactForm.title}
                        onChange={(e) => setContactForm({ ...contactForm, title: e.target.value })}
                        className="clay-input w-full min-h-[40px] px-3 text-xs"
                      />
                      <textarea
                        required
                        rows={2}
                        placeholder="Write message to principal or class teacher..."
                        value={contactForm.body}
                        onChange={(e) => setContactForm({ ...contactForm, body: e.target.value })}
                        className="clay-input w-full p-3 text-xs"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="clay-btn clay-btn-indigo w-full min-h-[42px] text-xs inline-flex items-center justify-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send In-App Message
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* PARENT PROFILE, EDIT REQUESTS & IN-APP PREFERENCES */}
              {tab === 'profile' && (
                <div className="space-y-6">
                  <ProfileEditRequestPanel
                    role="parent"
                    accent="amber"
                    onFeedback={(text, isError) => setFeedback({ text, isError })}
                    onProfileRefreshed={() => loadChildrenAndCommon()}
                  />

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="clay-amber p-6 space-y-5">
                      <div className="flex items-center gap-4">
                        <Avatar src={user.avatarUrl} name={user.fullName} size="xl" />
                        <div>
                          <h2 className="text-lg font-extrabold">{user.fullName}</h2>
                          <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                            {user.mobile} · {user.email}
                          </p>
                          <p className="text-xs font-bold text-amber-800 dark:text-amber-200 mt-0.5">
                            Student: {activeChild.fullName} ({activeChild.studentCode}) · {activeChild.className} - Sec {activeChild.sectionName}
                          </p>
                        </div>
                      </div>

                      <div className="clay-card p-4 space-y-3">
                        <div>
                          <h3 className="text-sm font-extrabold">In-App Notification Preferences</h3>
                          <p className="text-[11px] text-slate-500">
                            Choose which alerts appear in your in-app inbox.
                          </p>
                        </div>
                        {(['attendance', 'fees', 'exams', 'announcements'] as const).map((key) => (
                          <label key={key} className="flex items-center justify-between text-xs py-1 font-medium">
                            <span className="capitalize">{key} in-app alerts</span>
                            <input
                              type="checkbox"
                              checked={prefs[key]}
                              onChange={(e) => handleSavePrefs({ ...prefs, [key]: e.target.checked })}
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <form onSubmit={handleChangePassword} className="clay-card p-6 space-y-4">
                      <h3 className="text-base font-extrabold font-display">Security & Change Password</h3>
                      <input
                        type="password"
                        required
                        placeholder="Current Password"
                        value={pwForm.currentPassword}
                        onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                        className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                      />
                      <input
                        type="password"
                        required
                        minLength={6}
                        placeholder="New Password"
                        value={pwForm.newPassword}
                        onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                        className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                      />
                      <div className="flex items-center gap-3">
                        <button type="submit" disabled={busy} className="clay-btn clay-btn-amber min-h-[42px] px-5 text-xs">
                          Update Password
                        </button>
                        <button
                          type="button"
                          onClick={onLogout}
                          className="clay-btn clay-btn-soft min-h-[42px] px-4 text-xs text-slate-700 dark:text-slate-200"
                        >
                          Sign Out
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </TabTransition>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Clay Navigation */}
      <nav
        aria-label="Mobile Parent Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-18 clay-bottom-nav grid grid-cols-6 items-center px-1.5 no-print"
      >
        {navItems.slice(0, 6).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative min-h-[48px] mx-0.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 ${
                active
                  ? 'clay-btn-amber text-white font-bold shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] tracking-tight">{item.label.split(' ')[0]}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute top-1 right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 1-CLICK UPI & BANK PAYMENT CLAYMORPHISM MODAL */}
      {payInvoice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="1-Click UPI Fee Payment"
          className="clay-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 overflow-y-auto"
        >
          <form onSubmit={handleOneClickPaymentSubmit} className="clay-modal-panel w-full max-w-lg clay-card p-6 space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-extrabold font-display text-slate-900 dark:text-white">
                  1-Click UPI Fee Payment
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {payInvoice.studentName} · {payInvoice.title} ({payInvoice.invoiceNumber})
                </p>
              </div>
              <span className="text-sm font-mono font-extrabold text-amber-700 dark:text-amber-300">
                Due {formatInr(payInvoice.pendingAmount)}
              </span>
            </div>

            {/* Verified School UPI & Bank Details Box */}
            <div className="clay-indigo p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
                    Pay to School UPI ID
                  </p>
                  <p className="text-sm font-extrabold font-mono text-slate-900 dark:text-white">
                    {paymentConfig.upiId}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyText('Modal UPI', paymentConfig.upiId)}
                  className="clay-btn clay-btn-soft px-3 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-200 inline-flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  {copiedField === 'Modal UPI' ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="text-[11px] text-slate-700 dark:text-slate-200">
                Bank: <strong>{paymentConfig.bankName}</strong> · A/C{' '}
                <span className="font-mono">{paymentConfig.bankAccountNumber}</span> · IFSC{' '}
                <span className="font-mono">{paymentConfig.bankIfscCode}</span>
              </p>
            </div>

            {/* UPI App Quick Selector */}
            <div>
              <p className="text-xs font-bold text-slate-700 dark:text-slate-200 mb-2">
                Select UPI App or Bank Transfer
              </p>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {UPI_APPS.map((app) => {
                  const active = selectedUpiApp === app.id;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => {
                        setSelectedUpiApp(app.id);
                        setPayMethod(app.method);
                      }}
                      className={`clay-btn min-h-[40px] px-2 text-[11px] font-bold ${
                        active ? 'clay-btn-amber text-white' : 'clay-btn-soft text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {app.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="parent-pay-amount" className="block text-xs font-bold mb-1">
                  Payment Amount (₹)
                </label>
                <input
                  id="parent-pay-amount"
                  type="number"
                  step="0.01"
                  min="1"
                  max={Number(payInvoice.pendingAmount)}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="clay-input w-full min-h-[44px] px-3.5 text-sm font-mono font-bold"
                />
              </div>
              <div>
                <label htmlFor="parent-pay-utr" className="block text-xs font-bold mb-1">
                  UTR / Transaction Ref No. <span className="text-rose-600">*</span>
                </label>
                <input
                  id="parent-pay-utr"
                  type="text"
                  required
                  minLength={6}
                  placeholder="e.g. 428910384712"
                  value={utrRef}
                  onChange={(e) => {
                    setUtrRef(e.target.value);
                    if (proofError) setProofError(null);
                  }}
                  className="clay-input w-full min-h-[44px] px-3.5 text-xs font-mono font-semibold"
                />
              </div>
            </div>

            {payMethod === 'upi' && liveUpiLink && (
              <a
                href={liveUpiLink}
                className="clay-emerald p-3 flex items-center justify-between text-xs font-bold text-emerald-900 dark:text-emerald-100 hover:opacity-95"
              >
                <span className="inline-flex items-center gap-2">
                  <Smartphone className="w-4 h-4" />
                  Open {selectedUpiApp} App Directly (upi://pay)
                </span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            {/* REQUIRED PAYMENT SCREENSHOT UPLOAD */}
            <div className="space-y-2">
              <label htmlFor="parent-pay-screenshot" className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                Upload Payment Screenshot <span className="text-rose-600">*</span>
              </label>

              {proofScreenshotUrl ? (
                <div className="clay-emerald p-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={proofScreenshotUrl}
                      alt="Uploaded payment screenshot preview"
                      className="w-16 h-16 rounded-xl object-cover border-2 border-white shadow-sm shrink-0 cursor-pointer"
                      onClick={() =>
                        setPreviewProof({
                          url: proofScreenshotUrl,
                          subtitle: proofFileName || 'Payment Screenshot Preview',
                        })
                      }
                    />
                    <div className="min-w-0 text-xs">
                      <p className="font-bold text-emerald-900 dark:text-emerald-100 truncate">
                        Screenshot Ready for Verification
                      </p>
                      <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 truncate">
                        {proofFileName || 'payment-proof.jpg'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProofScreenshotUrl(null);
                      setProofFileName('');
                    }}
                    aria-label="Remove payment screenshot"
                    className="clay-btn clay-btn-soft min-h-[36px] min-w-[36px] flex items-center justify-center text-rose-600 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <label
                  htmlFor="parent-pay-screenshot"
                  className="flex flex-col items-center justify-center gap-1.5 p-4 rounded-2xl border-2 border-dashed border-amber-300 dark:border-slate-600 bg-amber-50/50 dark:bg-slate-800/50 cursor-pointer hover:bg-amber-50/90 dark:hover:bg-slate-800/80 transition-colors"
                >
                  <Upload className="w-5 h-5 text-amber-600 dark:text-amber-300" />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Tap to upload UPI / Bank Payment Screenshot
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    PNG, JPG or WebP showing UTR / Transaction Reference Number
                  </span>
                </label>
              )}

              <input
                id="parent-pay-screenshot"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleProofFileChange}
                className="sr-only"
              />
            </div>

            {proofError && (
              <div role="alert" className="clay-rose p-3 text-xs font-semibold text-rose-900 dark:text-rose-100">
                {proofError}
              </div>
            )}

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              After uploading your payment screenshot and UTR number, it goes directly to your Class Teacher for verification. Once verified and submitted, your official receipt arrives immediately in your app.
            </p>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="clay-btn clay-btn-soft px-4 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !proofScreenshotUrl || utrRef.trim().length < 6}
                className="clay-btn clay-btn-amber px-5 py-2.5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                {busy
                  ? 'Sending Proof...'
                  : `Submit ${formatInr(Number(payAmount || 0))} Proof for Verification`}
              </button>
            </div>
          </form>
        </div>
      )}

      <ImageLightboxModal
        imageUrl={previewProof?.url ?? null}
        title="Uploaded Payment Proof"
        subtitle={previewProof?.subtitle}
        onClose={() => setPreviewProof(null)}
      />
      <ReceiptModal receiptNumber={receiptNo} onClose={() => setReceiptNo(null)} />
      <ActionLoadingOverlay visible={busy} label="Processing request..." />
    </div>
  );
}
