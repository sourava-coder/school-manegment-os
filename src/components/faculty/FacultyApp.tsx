import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarCheck2,
  CheckCheck,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  IdCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  ReceiptIndianRupee,
  Send,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  Wallet,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PWAInstallButton } from '../shared/PwaControls';
import { formatInr, getTodayIsoDate, type AttendanceStatus } from '../../lib/schoolLogic';
import type {
  AnnouncementItem,
  AuthUser,
  ClassItem,
  ExaminationItem,
  FacultyRow,
  LeaveItem,
  NotificationItem,
  PendingPaymentApproval,
  SchoolConfig,
  StudentRow,
} from '../../types/school';
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  ImageLightboxModal,
  InAppNotificationDrawer,
  LoadingSkeleton,
  ReceiptModal,
  RefreshDataButton,
  StatusText,
  StudentProfileDrawer,
} from '../shared/UiPrimitives';
import { ActionLoadingOverlay, TabTransition } from '../shared/MotionAndLoaders';
import { ProfileEditRequestPanel } from '../shared/ProfileEditRequestPanel';
import { PersonalDigitalIdPanel } from '../shared/PersonalDigitalIdPanel';

type FacultyTab =
  | 'dashboard'
  | 'attendance'
  | 'approvals'
  | 'students'
  | 'academics'
  | 'communication'
  | 'id-card'
  | 'profile';

export function FacultyApp({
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
  const [tab, setTab] = useState<FacultyTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const [facultyProfile, setFacultyProfile] = useState<FacultyRow | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<number>(user.assignedSectionIds[0] || 0);
  const [attendanceDate, setAttendanceDate] = useState<string>(getTodayIsoDate());
  const [roster, setRoster] = useState<
    Array<{
      studentId: number;
      studentCode: string;
      fullName: string;
      photoUrl: string | null;
      rollNumber: number;
      status: AttendanceStatus;
      remarks: string;
      alreadyMarked: boolean;
    }>
  >([]);
  const [attSummary, setAttSummary] = useState({ total: 0, present: 0, absent: 0, leave: 0, percentage: 0 });
  const [ownAttendance, setOwnAttendance] = useState<{
    cutoffTime: string;
    method: string;
    todayOwn: { status: string; checkInTime: string | null; checkOutTime: string | null } | null;
    records: Array<{ id: number; attendanceDate: string; status: string; checkInTime: string | null; checkOutTime: string | null }>;
  } | null>(null);

  const [pendingPayments, setPendingPayments] = useState<PendingPaymentApproval[]>([]);
  const [recentPayments, setRecentPayments] = useState<PendingPaymentApproval[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const [receiptNo, setReceiptNo] = useState<string | null>(null);
  const [rejectDrafts, setRejectDrafts] = useState<Record<number, string>>({});
  const [verifiedChecks, setVerifiedChecks] = useState<Record<number, boolean>>({});
  const [proofPreview, setProofPreview] = useState<{ url: string; title: string; subtitle: string } | null>(null);

  const [timetable, setTimetable] = useState<Array<any>>([]);
  const [homeworkList, setHomeworkList] = useState<Array<any>>([]);
  const [examinations, setExaminations] = useState<ExaminationItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [profileStudentId, setProfileStudentId] = useState<number | null>(null);

  // Forms
  const [hwForm, setHwForm] = useState({ subjectId: 0, title: '', description: '', dueDate: getTodayIsoDate() });
  const [examMarksExamId, setExamMarksExamId] = useState<number>(0);
  const [examMarksSubjId, setExamMarksSubjId] = useState<number>(0);
  const [marksDraft, setMarksDraft] = useState<Record<number, string>>({});
  const [msgForm, setMsgForm] = useState({ title: '', body: '' });
  const [leaveForm, setLeaveForm] = useState({ startDate: getTodayIsoDate(), endDate: getTodayIsoDate(), reason: '' });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '' });

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [facRes, clsRes, stuRes, ownAttRes] = await Promise.all([
        apiFetch<{ faculty: FacultyRow[] }>('/api/faculty'),
        apiFetch<{ classes: ClassItem[] }>('/api/classes'),
        apiFetch<{ students: StudentRow[] }>('/api/students'),
        apiFetch<typeof ownAttendance>('/api/attendance/faculty'),
      ]);

      const me = facRes.faculty[0] || null;
      setFacultyProfile(me);
      setClasses(clsRes.classes);
      setStudents(stuRes.students);
      setOwnAttendance(ownAttRes);

      const firstSecId = selectedSectionId || me?.assignments[0]?.sectionId || 0;
      if (firstSecId && firstSecId !== selectedSectionId) {
        setSelectedSectionId(firstSecId);
      }
      setLoading(false);

      const [ttRes, hwRes, exRes, annRes, lvRes, payRes, notifRes] = await Promise.all([
        apiFetch<{ timetable: Array<any> }>('/api/academics/timetable'),
        apiFetch<{ homework: Array<any> }>('/api/academics/homework'),
        apiFetch<{ examinations: ExaminationItem[] }>('/api/examinations'),
        apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements'),
        apiFetch<{ leaves: LeaveItem[] }>('/api/academics/leaves'),
        apiFetch<{ pendingPayments: PendingPaymentApproval[]; recentPayments: PendingPaymentApproval[] }>(
          '/api/payments/pending',
        ),
        apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications'),
      ]);

      setTimetable(ttRes.timetable);
      setHomeworkList(hwRes.homework);
      setExaminations(exRes.examinations);
      setAnnouncements(annRes.announcements);
      setLeaves(lvRes.leaves);
      setPendingPayments(payRes.pendingPayments);
      setRecentPayments(payRes.recentPayments);
      setNotifications(notifRes.notifications);
      setUnreadCount(notifRes.unreadCount);

      if (firstSecId) {
        const attRes = await apiFetch<{
          roster: typeof roster;
          summary: typeof attSummary;
        }>(`/api/attendance/students?sectionId=${firstSecId}&date=${attendanceDate}`);
        setRoster(attRes.roster);
        setAttSummary(attRes.summary);
      }

    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load faculty workspace.');
    } finally {
      setLoading(false);
    }
  }, [attendanceDate, selectedSectionId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const subjectId = classes[0]?.subjects[0]?.id;
    if (subjectId) {
      setHwForm((current) => current.subjectId ? current : { ...current, subjectId });
    }
  }, [classes]);

  useEffect(() => {
    if (examMarksExamId || examinations.length === 0) return;
    const defaultExam = examinations.find((exam) => !exam.isPublished) || examinations[0];
    setExamMarksExamId(defaultExam.id);
    setExamMarksSubjId(defaultExam.subjects[0]?.subjectId || 0);
  }, [examMarksExamId, examinations]);

  async function refreshData() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadData();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleApprovePayment(paymentId: number) {
    setBusy(true);
    try {
      const res = await apiFetch<{ receipt: { receiptNumber: string }; message: string }>(
        `/api/payments/${paymentId}/approve`,
        { method: 'POST' },
      );
      setFeedback({ text: res.message });
      await loadData();
      if (res.receipt?.receiptNumber) {
        setReceiptNo(res.receipt.receiptNumber);
      }
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not approve payment.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleRejectPayment(paymentId: number) {
    setBusy(true);
    try {
      const reason = rejectDrafts[paymentId]?.trim();
      const res = await apiFetch<{ message: string }>(`/api/payments/${paymentId}/reject`, {
        method: 'POST',
        body: reason ? { reason } : {},
      });
      setFeedback({ text: res.message });
      setRejectDrafts((prev) => {
        const next = { ...prev };
        delete next[paymentId];
        return next;
      });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not reject payment.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkNotifRead(id: number) {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await loadData();
  }

  async function handleReadAllNotifs() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadData();
  }

  async function handleMarkAllPresent() {
    setRoster((prev) => prev.map((r) => ({ ...r, status: 'present' })));
  }

  async function handleSubmitAttendance() {
    if (!selectedSectionId || roster.length === 0) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/attendance/students/bulk', {
        method: 'POST',
        body: {
          sectionId: selectedSectionId,
          date: attendanceDate,
          entries: roster.map((r) => ({
            studentId: r.studentId,
            status: r.status,
            remarks: r.remarks || undefined,
          })),
        },
      });
      setFeedback({ text: res.message });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Attendance save failed.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckIn() {
    setBusy(true);
    try {
      const res = await apiFetch<{ record: { checkInTime: string; status: string } }>(
        '/api/attendance/faculty/check-in',
        { method: 'POST' },
      );
      setFeedback({ text: `Checked in at ${res.record.checkInTime} (${res.record.status}).` });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Check-in failed.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckOut() {
    setBusy(true);
    try {
      const res = await apiFetch<{ record: { checkOutTime: string } }>(
        '/api/attendance/faculty/check-out',
        { method: 'POST' },
      );
      setFeedback({ text: `Checked out at ${res.record.checkOutTime}.` });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Check-out failed.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateHomework(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSectionId) return;
    setBusy(true);
    try {
      await apiFetch('/api/academics/homework', {
        method: 'POST',
        body: {
          sectionId: selectedSectionId,
          subjectId: hwForm.subjectId || classes[0]?.subjects[0]?.id,
          title: hwForm.title,
          description: hwForm.description,
          dueDate: hwForm.dueDate,
        },
      });
      setHwForm((p) => ({ ...p, title: '', description: '' }));
      setFeedback({ text: 'Homework published to assigned section.' });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not publish homework.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMarks(e: React.FormEvent) {
    e.preventDefault();
    const exam = examinations.find((ex) => ex.id === examMarksExamId) || examinations[0];
    if (!exam) return;
    const subjId = examMarksSubjId || exam.subjects[0]?.subjectId;
    const entries = students
      .filter((s) => marksDraft[s.id] !== undefined && marksDraft[s.id] !== '')
      .map((s) => ({ studentId: s.id, marksObtained: Number(marksDraft[s.id]) }));
    if (entries.length === 0) {
      setFeedback({ text: 'Enter at least one student mark.', isError: true });
      return;
    }
    setBusy(true);
    try {
      await apiFetch(`/api/examinations/${exam.id}/marks`, {
        method: 'POST',
        body: { subjectId: subjId, entries },
      });
      setFeedback({ text: 'Examination marks saved and grades updated.' });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Failed to enter marks.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleSendParentNotice(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSectionId) return;
    setBusy(true);
    try {
      const assignedClassId = facultyProfile?.assignments[0]?.classId || classes[0]?.id;
      await apiFetch('/api/announcements', {
        method: 'POST',
        body: {
          title: msgForm.title,
          body: msgForm.body,
          scope: 'section',
          targetClassId: assignedClassId,
          targetSectionId: selectedSectionId,
          priority: 'normal',
        },
      });
      setMsgForm({ title: '', body: '' });
      setFeedback({ text: 'In-app section notice delivered to linked parents.' });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not send notice.', isError: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitFacultyLeave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/academics/leaves', {
        method: 'POST',
        body: leaveForm,
      });
      setLeaveForm({ startDate: getTodayIsoDate(), endDate: getTodayIsoDate(), reason: '' });
      setFeedback({ text: 'Faculty leave request submitted to Principal.' });
      await loadData();
    } catch (err) {
      setFeedback({ text: err instanceof Error ? err.message : 'Could not submit leave request.', isError: true });
    } finally {
      setBusy(false);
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
    id: FacultyTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'id-card', label: 'My Digital ID', icon: IdCard },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck2 },
    { id: 'approvals', label: 'Fee Approvals', icon: Wallet, badge: pendingPayments.length },
    { id: 'students', label: 'My Students', icon: Users },
    { id: 'academics', label: 'Academics', icon: BookOpen },
    { id: 'communication', label: 'In-App Notices', icon: Megaphone },
    { id: 'profile', label: 'My Profile', icon: UserCheck },
  ];

  const activeExam = examinations.find((e) => e.id === examMarksExamId) || examinations[0];
  const pendingApprovalSum = pendingPayments.reduce((sum, p) => sum + Number(p.amount), 0);

  return (
    <div className="min-h-screen clay-canvas text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar — Teal Claymorphism Identity */}
      <aside className="hidden lg:flex lg:w-68 lg:flex-col lg:fixed lg:inset-y-0 clay-sidebar no-print">
        <div className="h-18 px-5 flex items-center gap-3 border-b border-teal-100/80 dark:border-slate-700/60">
          <img
            src="/icon.svg"
            alt="School OS"
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-2xl object-cover ring-2 ring-white shadow-md"
          />
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate font-display text-teal-800 dark:text-teal-300">
              Faculty App
            </p>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {school?.name || 'School OS'}
            </p>
          </div>
        </div>

        <nav aria-label="Faculty navigation" className="flex-1 p-3.5 space-y-1.5 overflow-y-auto">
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
                    ? 'clay-btn clay-btn-teal text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-teal-50/90 dark:hover:bg-slate-800/80'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-extrabold ${
                      active ? 'bg-white/25 text-white' : 'bg-amber-500 text-white shadow-xs'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-teal-100/80 dark:border-slate-700/60">
          <div className="clay-card p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{user.fullName}</p>
                <p className="text-[11px] font-mono text-slate-500 truncate">{user.loginCode}</p>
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
            <p className="hidden sm:block text-[11px] font-medium text-teal-700 dark:text-teal-300 truncate">
              {facultyProfile?.assignments[0]
                ? `Class Teacher · ${facultyProfile.assignments[0].className} Section ${facultyProfile.assignments[0].sectionName}`
                : 'Section Faculty Workspace'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton target="faculty" label="Install" compact />
            <RefreshDataButton refreshing={refreshing} onClick={refreshData} />
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={`Open in-app notifications (${unreadCount} unread)`}
              className="relative clay-btn clay-btn-soft min-h-[40px] min-w-[40px] flex items-center justify-center text-teal-700 dark:text-teal-300"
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
              aria-label="Open faculty profile"
              className={`lg:hidden clay-btn min-h-[40px] min-w-[40px] flex items-center justify-center ${
                tab === 'profile' ? 'clay-btn-teal text-white' : 'clay-btn-soft text-slate-600 dark:text-slate-300'
              }`}
            >
              <UserCheck className="w-4 h-4" />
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

          {error && <ErrorBanner message={error} onRetry={loadData} />}
          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : (
            <TabTransition tabKey={tab}>
              {/* FACULTY DASHBOARD */}
              {tab === 'dashboard' && (
                <div className="space-y-6">
                  {/* HIGHLIGHTED UPI APPROVAL SPOTLIGHT BANNER */}
                  {pendingPayments.length > 0 && (
                    <div className="clay-amber p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-12 h-12 clay-icon-well clay-btn-amber flex items-center justify-center text-white shrink-0">
                          <Wallet className="w-5 h-5" />
                        </div>
                        <div>
                          <p className="text-xs font-extrabold uppercase tracking-wide text-amber-800 dark:text-amber-200">
                            Action Required · Class Teacher Fee Approval
                          </p>
                          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                            {pendingPayments.length} Parent UPI Payment{pendingPayments.length > 1 ? 's' : ''} Pending ({formatInr(pendingApprovalSum)})
                          </h2>
                          <p className="text-xs text-slate-700 dark:text-slate-200 mt-1">
                            Verify parent UPI payments for your assigned section to immediately update the fee ledger and issue official receipts.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setTab('approvals')}
                        className="clay-btn clay-btn-amber px-5 py-3 text-xs whitespace-nowrap shrink-0"
                      >
                        Review & Approve Now
                      </button>
                    </div>
                  )}

                  {/* Top Assigned Scope & Own Check-In */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <div className="lg:col-span-8 clay-emerald p-6 flex flex-col justify-between">
                      <div>
                        <p className="text-xs font-bold text-teal-800 dark:text-teal-200">
                          {facultyProfile?.designation} · {facultyProfile?.facultyCode}
                        </p>
                        <h2 className="mt-1.5 text-2xl font-extrabold font-display text-slate-900 dark:text-white">
                          Welcome, {user.fullName}
                        </h2>
                        <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200">
                          Assigned Sections:{' '}
                          <strong className="text-slate-900 dark:text-white">
                            {facultyProfile?.assignments.length
                              ? Array.from(
                                  new Set(
                                    facultyProfile.assignments.map((a) => `${a.className} - Section ${a.sectionName}`),
                                  ),
                                ).join(', ')
                              : 'None'}
                          </strong>
                          {' · '}Subjects:{' '}
                          {facultyProfile?.assignments.map((a) => a.subjectName).join(', ')}
                        </p>
                      </div>

                      <div className="mt-6 grid grid-cols-3 gap-3">
                        <div className="clay-card p-3.5">
                          <p className="text-[11px] font-semibold text-slate-500">Assigned Students</p>
                          <p className="text-2xl font-extrabold font-mono tabular-nums text-indigo-700 dark:text-indigo-300 mt-0.5">
                            {students.length}
                          </p>
                        </div>
                        <div className="clay-card p-3.5">
                          <p className="text-[11px] font-semibold text-slate-500">Present Today</p>
                          <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 mt-0.5">
                            {attSummary.present}
                          </p>
                        </div>
                        <div className="clay-card p-3.5">
                          <p className="text-[11px] font-semibold text-slate-500">Absent / Leave</p>
                          <p className="text-2xl font-extrabold font-mono tabular-nums text-rose-700 dark:text-rose-300 mt-0.5">
                            {attSummary.absent + attSummary.leave}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Faculty Own Daily Check-In / Check-Out */}
                    <div className="lg:col-span-4 clay-sky p-6 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            My Daily Attendance
                          </h3>
                          <div className="w-9 h-9 clay-icon-well clay-btn-teal flex items-center justify-center text-white">
                            <Clock className="w-4 h-4" />
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                          School cutoff: <strong className="font-mono">{ownAttendance?.cutoffTime || '08:15'}</strong>
                        </p>
                        <div className="mt-4 clay-card p-3.5 text-xs space-y-1">
                          {ownAttendance?.todayOwn ? (
                            <>
                              <StatusText status={ownAttendance.todayOwn.status} />
                              <p className="font-mono text-slate-700 dark:text-slate-200 mt-1">
                                In: {ownAttendance.todayOwn.checkInTime || '--'} · Out:{' '}
                                {ownAttendance.todayOwn.checkOutTime || 'Active'}
                              </p>
                            </>
                          ) : (
                            <p className="text-amber-700 dark:text-amber-300 font-bold">
                              Not checked in yet today
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-5">
                        {!ownAttendance?.todayOwn ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleCheckIn}
                            className="w-full clay-btn clay-btn-teal min-h-[44px] text-xs"
                          >
                            Mark Faculty Check-In
                          </button>
                        ) : !ownAttendance.todayOwn.checkOutTime ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleCheckOut}
                            className="w-full clay-btn clay-btn-indigo min-h-[44px] text-xs"
                          >
                            Mark Check-Out
                          </button>
                        ) : (
                          <p className="text-xs text-emerald-700 dark:text-emerald-300 font-bold text-center">
                            Day completed and logged.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick Classroom Actions & Recent In-App Notices */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="clay-card p-6 space-y-4">
                      <h3 className="text-base font-extrabold font-display">Quick Classroom Actions</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <button
                          type="button"
                          onClick={() => setTab('attendance')}
                          className="clay-btn clay-btn-teal p-4 text-left text-xs"
                        >
                          <span className="block font-extrabold">Take Attendance</span>
                          <span className="block font-normal text-teal-100 mt-1">Today&apos;s register</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab('approvals')}
                          className="clay-btn clay-btn-amber p-4 text-left text-xs"
                        >
                          <span className="block font-extrabold">
                            Fee Approvals ({pendingPayments.length})
                          </span>
                          <span className="block font-normal text-amber-100 mt-1">Approve UPI & issue receipt</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab('academics')}
                          className="clay-btn clay-btn-indigo p-4 text-left text-xs"
                        >
                          <span className="block font-extrabold">Marks & Homework</span>
                          <span className="block font-normal text-indigo-100 mt-1">Grades & assignments</span>
                        </button>
                      </div>
                    </div>

                    <div className="clay-card p-6">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-base font-extrabold font-display">Recent In-App Notices</h3>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(true)}
                          className="text-xs font-bold text-teal-700 dark:text-teal-300 hover:underline"
                        >
                          Inbox ({unreadCount})
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {announcements.slice(0, 3).map((a) => (
                          <div key={a.id} className="clay-violet p-3.5">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{a.title}</p>
                            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">{a.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* CLASS TEACHER UPI PAYMENT APPROVALS & RECEIPTS */}
              {tab === 'approvals' && (
                <div className="space-y-6">
                  <div className="clay-amber p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 clay-icon-well clay-btn-amber flex items-center justify-center text-white">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div>
                          <h2 className="text-lg font-extrabold font-display text-slate-900 dark:text-white">
                            Pending UPI Fee Approvals — My Assigned Section
                          </h2>
                          <p className="text-xs text-slate-700 dark:text-slate-200">
                            Approving a parent&apos;s UPI payment updates their fee invoice immediately, generates an official receipt, and sends an in-app notification to the parent and School Admin.
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-[11px] font-bold text-amber-900 dark:text-amber-200">Pending Queue</p>
                        <p className="text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                          {pendingPayments.length} · {formatInr(pendingApprovalSum)}
                        </p>
                      </div>
                    </div>

                    {pendingPayments.length === 0 ? (
                      <div className="clay-card p-6 text-center">
                        <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto mb-2" />
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          All UPI fee payments for your section are reviewed!
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          New parent 1-click UPI submissions will appear here and trigger an instant in-app notification.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {pendingPayments.map((p) => {
                          const isVerifiedChecked = Boolean(verifiedChecks[p.id]);
                          return (
                            <div key={p.id} className="clay-card p-5 space-y-4">
                              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                                <div className="space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                                      {p.studentName}
                                    </h3>
                                    <span className="text-xs font-mono font-bold text-teal-700 dark:text-teal-300">
                                      {p.className} - Sec {p.sectionName} · {p.studentCode}
                                    </span>
                                  </div>
                                  <p className="text-xs text-slate-600 dark:text-slate-300">
                                    {p.invoiceTitle} ({p.invoiceNumber}) · Paid via{' '}
                                    <strong className="text-slate-900 dark:text-white">
                                      {p.upiApp || p.paymentMethod.toUpperCase()}
                                    </strong>{' '}
                                    by {p.submittedByName}
                                  </p>
                                  <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/60">
                                    <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                                      UTR / Ref No:
                                    </span>
                                    <span className="text-xs font-mono font-extrabold text-slate-900 dark:text-white select-all">
                                      {p.transactionRef}
                                    </span>
                                  </div>
                                </div>

                                <div className="text-left md:text-right shrink-0">
                                  <p className="text-2xl font-extrabold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                                    {formatInr(p.amount)}
                                  </p>
                                  <StatusText status={p.gatewayStatus} />
                                </div>
                              </div>

                              {/* UPLOADED PAYMENT SCREENSHOT INSPECTION PANEL */}
                              <div className="clay-sky p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="flex items-center gap-3.5 min-w-0">
                                  {p.proofScreenshotUrl ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setProofPreview({
                                          url: p.proofScreenshotUrl!,
                                          title: `Payment Proof — ${p.studentName}`,
                                          subtitle: `Amount: ${formatInr(p.amount)} · UTR: ${p.transactionRef}`,
                                        })
                                      }
                                      className="relative group shrink-0 rounded-2xl overflow-hidden border-2 border-white dark:border-slate-700 shadow-sm"
                                      aria-label={`Zoom payment screenshot for ${p.studentName}`}
                                    >
                                      <img
                                        src={p.proofScreenshotUrl}
                                        alt={`Payment screenshot from ${p.submittedByName}`}
                                        className="w-20 h-20 object-cover"
                                      />
                                      <span className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                        <ZoomIn className="w-5 h-5" />
                                      </span>
                                    </button>
                                  ) : (
                                    <div className="w-20 h-20 rounded-2xl bg-slate-200/70 dark:bg-slate-800 flex items-center justify-center text-slate-500 shrink-0">
                                      <ImageIcon className="w-6 h-6" />
                                    </div>
                                  )}

                                  <div className="min-w-0 space-y-1 text-xs">
                                    <p className="font-extrabold text-slate-900 dark:text-white">
                                      {p.proofScreenshotUrl
                                        ? 'Payment Screenshot Uploaded by Parent'
                                        : 'No Screenshot Attached'}
                                    </p>
                                    <p className="text-slate-600 dark:text-slate-300">
                                      Inspect the uploaded payment image and confirm it matches UTR{' '}
                                      <strong className="font-mono text-indigo-700 dark:text-indigo-300">
                                        {p.transactionRef}
                                      </strong>{' '}
                                      and amount <strong>{formatInr(p.amount)}</strong>.
                                    </p>
                                    {p.proofScreenshotUrl && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setProofPreview({
                                            url: p.proofScreenshotUrl!,
                                            title: `Payment Proof — ${p.studentName}`,
                                            subtitle: `Amount: ${formatInr(p.amount)} · UTR: ${p.transactionRef}`,
                                          })
                                        }
                                        className="clay-btn clay-btn-soft px-3 py-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-200 inline-flex items-center gap-1.5 mt-1"
                                      >
                                        <ZoomIn className="w-3.5 h-3.5" />
                                        View Full Screenshot
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* MANDATORY VERIFICATION CONFIRMATION CHECKBOX */}
                              <label className="flex items-center gap-2.5 text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={isVerifiedChecked}
                                  onChange={(e) =>
                                    setVerifiedChecks((prev) => ({
                                      ...prev,
                                      [p.id]: e.target.checked,
                                    }))
                                  }
                                  className="w-4 h-4 rounded accent-emerald-600"
                                />
                                <span>
                                  I have verified the payment screenshot image and UTR number ({p.transactionRef})
                                </span>
                              </label>

                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-700/60">
                                <input
                                  type="text"
                                  placeholder="Optional rejection note (if screenshot or UTR does not match)..."
                                  value={rejectDrafts[p.id] ?? ''}
                                  onChange={(e) =>
                                    setRejectDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                                  }
                                  className="clay-input flex-1 min-h-[40px] px-3.5 text-xs"
                                />
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleRejectPayment(p.id)}
                                    className="clay-btn clay-btn-rose min-h-[42px] px-4 text-xs inline-flex items-center gap-1.5"
                                  >
                                    <XCircle className="w-4 h-4" />
                                    Reject
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy || !isVerifiedChecked}
                                    onClick={() => handleApprovePayment(p.id)}
                                    className="clay-btn clay-btn-emerald min-h-[42px] px-5 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                    Verify &amp; Submit Receipt
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Recently Approved / Processed Payments for Section */}
                  <div className="clay-card p-6 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <ReceiptIndianRupee className="w-4 h-4 text-teal-700 dark:text-teal-300" />
                      <h3 className="text-base font-extrabold font-display">
                        Recent Section Payment History & Receipts
                      </h3>
                    </div>
                    {recentPayments.filter((p) => p.gatewayStatus !== 'pending_approval').length === 0 ? (
                      <p className="text-xs text-slate-500">No processed section payments yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {recentPayments
                          .filter((p) => p.gatewayStatus !== 'pending_approval')
                          .map((p) => (
                            <div
                              key={p.id}
                              className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="text-xs space-y-0.5">
                                <p className="font-bold text-slate-900 dark:text-white">
                                  {p.studentName} · {p.invoiceTitle} ({formatInr(p.amount)})
                                </p>
                                <p className="font-mono text-slate-500">
                                  Ref: {p.transactionRef} · {p.upiApp || p.paymentMethod.toUpperCase()}
                                  {p.approvedByName ? ` · Verified by ${p.approvedByName}` : ''}
                                </p>
                              </div>
                              <div className="flex items-center gap-3 shrink-0">
                                <StatusText status={p.gatewayStatus} />
                                {p.receiptNumber && (
                                  <button
                                    type="button"
                                    onClick={() => setReceiptNo(p.receiptNumber!)}
                                    className="clay-btn clay-btn-soft px-3.5 py-2 text-xs font-bold text-indigo-700 dark:text-indigo-300"
                                  >
                                    View Receipt {p.receiptNumber}
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TOUCH-FIRST STUDENT ATTENDANCE REGISTER */}
              {tab === 'attendance' && (
                <div className="space-y-6">
                  <div className="clay-card p-6 space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <h2 className="text-lg font-extrabold font-display text-slate-900 dark:text-white">
                          Section Student Attendance Register
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Duplicate-safe per student & date · Automatically sends in-app alerts to parents
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          aria-label="Attendance Date"
                          value={attendanceDate}
                          onChange={(e) => setAttendanceDate(e.target.value)}
                          className="clay-input min-h-[42px] px-3.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleMarkAllPresent}
                          className="clay-btn clay-btn-soft min-h-[42px] px-4 text-xs font-bold text-teal-800 dark:text-teal-300 inline-flex items-center gap-1.5"
                        >
                          <CheckCheck className="w-4 h-4" />
                          Mark All Present
                        </button>
                      </div>
                    </div>

                    {roster.length === 0 ? (
                      <EmptyState
                        title="No students in assigned section"
                        description="Contact school administration to verify your section assignments."
                      />
                    ) : (
                      <div className="space-y-3">
                        {roster.map((st) => (
                          <div
                            key={st.studentId}
                            className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3">
                              <Avatar src={st.photoUrl} name={st.fullName} size="md" />
                              <div>
                                <p className="text-sm font-bold text-slate-900 dark:text-white">
                                  {st.fullName}
                                </p>
                                <p className="text-xs font-mono text-slate-500">
                                  Roll #{st.rollNumber} · {st.studentCode}
                                </p>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-2 sm:w-68">
                              {(['present', 'absent', 'leave'] as AttendanceStatus[]).map((statusOption) => {
                                const active = st.status === statusOption;
                                const activeClass =
                                  statusOption === 'present'
                                    ? 'clay-btn-emerald text-white'
                                    : statusOption === 'absent'
                                      ? 'clay-btn-rose text-white'
                                      : 'clay-btn-amber text-white';
                                return (
                                  <button
                                    key={statusOption}
                                    type="button"
                                    aria-label={`Mark ${st.fullName} ${statusOption}`}
                                    onClick={() =>
                                      setRoster((prev) =>
                                        prev.map((item) =>
                                          item.studentId === st.studentId
                                            ? { ...item, status: statusOption }
                                            : item,
                                        ),
                                      )
                                    }
                                    className={`clay-btn min-h-[42px] text-xs capitalize ${
                                      active ? activeClass : 'clay-btn-soft text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {statusOption}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="pt-4 border-t border-slate-200/70 dark:border-slate-700/60 flex flex-wrap items-center justify-between gap-3">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        Present: <strong className="text-emerald-700 dark:text-emerald-300">{roster.filter((r) => r.status === 'present').length}</strong> · Absent:{' '}
                        <strong className="text-rose-700 dark:text-rose-300">{roster.filter((r) => r.status === 'absent').length}</strong> · Leave:{' '}
                        <strong className="text-amber-700 dark:text-amber-300">{roster.filter((r) => r.status === 'leave').length}</strong>
                      </p>
                      <button
                        type="button"
                        disabled={busy || roster.length === 0}
                        onClick={handleSubmitAttendance}
                        className="clay-btn clay-btn-teal min-h-[44px] px-6 text-xs"
                      >
                        {busy ? 'Submitting...' : 'Submit Attendance'}
                      </button>
                    </div>
                  </div>

                  {/* Faculty Own Attendance History */}
                  <div className="clay-card p-6">
                    <h3 className="text-sm font-extrabold mb-3">My Attendance History</h3>
                    <div className="space-y-2">
                      {(ownAttendance?.records || []).slice(0, 10).map((rec) => (
                        <div
                          key={rec.id}
                          className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between text-xs"
                        >
                          <span className="font-mono font-semibold tabular-nums">{rec.attendanceDate}</span>
                          <span className="font-mono text-slate-500">
                            In {rec.checkInTime || '--'} · Out {rec.checkOutTime || '--'}
                          </span>
                          <StatusText status={rec.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ASSIGNED STUDENTS DIRECTORY */}
              {tab === 'students' && (
                <div className="clay-card p-6">
                  <h2 className="text-base font-extrabold font-display mb-4">Assigned Section Students</h2>
                  <div className="space-y-3">
                    {students.map((st) => (
                      <div
                        key={st.id}
                        className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <Avatar src={st.photoUrl} name={st.fullName} size="md" />
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{st.fullName}</p>
                            <p className="text-xs text-slate-500 font-mono">
                              Roll #{st.rollNumber} · {st.studentCode} · {st.className}-{st.sectionName}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <span className="text-xs font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                            {st.attendancePercentage}% att.
                          </span>
                          <button
                            type="button"
                            onClick={() => setProfileStudentId(st.id)}
                            className="clay-btn clay-btn-soft min-h-[38px] px-3.5 text-xs font-bold text-teal-700 dark:text-teal-300"
                          >
                            View Profile
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ACADEMICS: TIMETABLE, HOMEWORK & EXAM MARKS */}
              {tab === 'academics' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-6 space-y-6">
                    <form onSubmit={handleCreateHomework} className="clay-card p-6 space-y-4">
                      <h2 className="text-base font-extrabold font-display">Assign Section Homework</h2>
                      <div className="grid grid-cols-2 gap-3">
                        <select
                          value={hwForm.subjectId}
                          onChange={(e) => setHwForm({ ...hwForm, subjectId: Number(e.target.value) })}
                          className="clay-input min-h-[42px] px-3 text-xs"
                        >
                          {(classes[0]?.subjects || []).map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          value={hwForm.dueDate}
                          onChange={(e) => setHwForm({ ...hwForm, dueDate: e.target.value })}
                          className="clay-input min-h-[42px] px-3 text-xs font-mono"
                        />
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="Assignment Title"
                        value={hwForm.title}
                        onChange={(e) => setHwForm({ ...hwForm, title: e.target.value })}
                        className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                      />
                      <textarea
                        required
                        rows={2}
                        placeholder="Instructions for students and parents..."
                        value={hwForm.description}
                        onChange={(e) => setHwForm({ ...hwForm, description: e.target.value })}
                        className="clay-input w-full p-3.5 text-sm"
                      />
                      <button type="submit" disabled={busy} className="clay-btn clay-btn-teal min-h-[42px] px-5 text-xs">
                        Publish Homework
                      </button>
                    </form>

                    <div className="clay-card p-6">
                      <h3 className="text-sm font-extrabold mb-3">Weekly Class Timetable</h3>
                      <div className="space-y-2">
                        {timetable.slice(0, 10).map((t) => (
                          <div
                            key={t.id}
                            className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between text-xs"
                          >
                            <div>
                              <span className="font-bold text-slate-900 dark:text-white">{t.subjectName}</span>
                              <span className="text-slate-500"> · {t.dayOfWeek} · Period {t.periodNumber}</span>
                            </div>
                            <span className="font-mono text-slate-500">
                              {t.startTime} · Rm {t.room}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-6 space-y-6">
                    {activeExam && (
                      <form onSubmit={handleSaveMarks} className="clay-card p-6 space-y-4">
                        <h2 className="text-base font-extrabold font-display">Enter Examination Marks</h2>
                        <div className="grid grid-cols-2 gap-3">
                          <select
                            value={activeExam.id}
                            onChange={(e) => setExamMarksExamId(Number(e.target.value))}
                            className="clay-input min-h-[42px] px-3 text-xs"
                          >
                            {examinations.map((ex) => (
                              <option key={ex.id} value={ex.id}>
                                {ex.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={examMarksSubjId || activeExam.subjects[0]?.subjectId || 0}
                            onChange={(e) => setExamMarksSubjId(Number(e.target.value))}
                            className="clay-input min-h-[42px] px-3 text-xs"
                          >
                            {activeExam.subjects.map((sub) => (
                              <option key={sub.subjectId} value={sub.subjectId}>
                                {sub.subjectName}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-2">
                          {students.map((st) => (
                            <div
                              key={st.id}
                              className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between"
                            >
                              <span className="text-sm font-semibold">{st.fullName}</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                placeholder="0-100"
                                value={marksDraft[st.id] ?? ''}
                                onChange={(e) => setMarksDraft((p) => ({ ...p, [st.id]: e.target.value }))}
                                className="clay-input w-24 min-h-[38px] px-3 text-xs font-mono text-right"
                              />
                            </div>
                          ))}
                        </div>
                        <button type="submit" disabled={busy} className="clay-btn clay-btn-teal min-h-[42px] px-5 text-xs">
                          Save Subject Marks
                        </button>
                      </form>
                    )}

                    <div className="clay-card p-6">
                      <h3 className="text-sm font-extrabold mb-3">Active Homework ({homeworkList.length})</h3>
                      <div className="space-y-2.5">
                        {homeworkList.map((h) => (
                          <div key={h.id} className="clay-sky p-3.5 text-xs">
                            <p className="font-bold text-slate-900 dark:text-white">{h.title}</p>
                            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                              {h.subjectName} · Due {h.dueDate}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* COMMUNICATION & LEAVES */}
              {tab === 'communication' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <form onSubmit={handleSendParentNotice} className="clay-card p-6 space-y-4">
                    <div>
                      <h2 className="text-base font-extrabold font-display">Send In-App Section Parent Notice</h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Delivered directly inside the Parents App notification inbox.
                      </p>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Notice Subject"
                      value={msgForm.title}
                      onChange={(e) => setMsgForm({ ...msgForm, title: e.target.value })}
                      className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                    />
                    <textarea
                      required
                      rows={3}
                      placeholder="Message to parents in your assigned section..."
                      value={msgForm.body}
                      onChange={(e) => setMsgForm({ ...msgForm, body: e.target.value })}
                      className="clay-input w-full p-3.5 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="clay-btn clay-btn-teal min-h-[42px] px-5 text-xs inline-flex items-center gap-2"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send In-App Notice
                    </button>
                  </form>

                  <form onSubmit={handleSubmitFacultyLeave} className="clay-card p-6 space-y-4">
                    <h2 className="text-base font-extrabold font-display">Submit Faculty Leave Request</h2>
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="date"
                        required
                        value={leaveForm.startDate}
                        onChange={(e) => setLeaveForm({ ...leaveForm, startDate: e.target.value })}
                        className="clay-input min-h-[42px] px-3 text-xs font-mono"
                      />
                      <input
                        type="date"
                        required
                        value={leaveForm.endDate}
                        onChange={(e) => setLeaveForm({ ...leaveForm, endDate: e.target.value })}
                        className="clay-input min-h-[42px] px-3 text-xs font-mono"
                      />
                    </div>
                    <textarea
                      required
                      rows={3}
                      placeholder="Reason for leave..."
                      value={leaveForm.reason}
                      onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                      className="clay-input w-full p-3.5 text-sm"
                    />
                    <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo min-h-[42px] px-5 text-xs">
                      Submit Leave Request
                    </button>
                  </form>

                  <div className="lg:col-span-2 clay-card p-6">
                    <h3 className="text-sm font-extrabold mb-3">Leave Requests ({leaves.length})</h3>
                    <div className="space-y-2.5">
                      {leaves.map((l) => (
                        <div
                          key={l.id}
                          className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 flex items-center justify-between text-xs"
                        >
                          <div>
                            <p className="font-bold text-slate-900 dark:text-white">{l.subjectName}</p>
                            <p className="text-slate-500">
                              {l.startDate} to {l.endDate} · {l.reason}
                            </p>
                          </div>
                          <StatusText status={l.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'id-card' && <PersonalDigitalIdPanel kind="faculty" />}

              {/* FACULTY PROFILE, EDIT REQUESTS & CHANGE PASSWORD */}
              {tab === 'profile' && (
                <div className="space-y-6">
                  <ProfileEditRequestPanel
                    role="faculty"
                    accent="teal"
                    onFeedback={(text, isError) => setFeedback({ text, isError })}
                    onProfileRefreshed={() => loadData()}
                  />

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="clay-emerald p-6 space-y-4">
                      <div className="flex items-center gap-4">
                        <Avatar src={user.avatarUrl} name={facultyProfile?.fullName || user.fullName} size="xl" />
                        <div>
                          <h2 className="text-lg font-extrabold">{facultyProfile?.fullName || user.fullName}</h2>
                          <p className="text-xs font-semibold text-teal-800 dark:text-teal-200">
                            {facultyProfile?.designation}
                          </p>
                          <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                            {facultyProfile?.facultyCode}
                          </p>
                        </div>
                      </div>
                      <div className="clay-card p-4 space-y-2 text-xs">
                        <p>
                          <span className="text-slate-500">Department:</span>{' '}
                          <strong>{facultyProfile?.department}</strong>
                        </p>
                        <p>
                          <span className="text-slate-500">Qualification:</span>{' '}
                          <strong>{facultyProfile?.qualification}</strong>
                        </p>
                        <p>
                          <span className="text-slate-500">Email:</span>{' '}
                          <strong>{facultyProfile?.email || user.email}</strong>
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleChangePassword} className="clay-card p-6 space-y-4">
                      <h3 className="text-base font-extrabold font-display">Change Account Password</h3>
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
                        placeholder="New Password (min 6 characters)"
                        value={pwForm.newPassword}
                        onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                        className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                      />
                      <div className="flex items-center gap-3">
                        <button type="submit" disabled={busy} className="clay-btn clay-btn-teal min-h-[42px] px-5 text-xs">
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

      {/* Mobile Fixed Bottom Clay Tab Bar */}
      <nav
        aria-label="Mobile Faculty Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-18 clay-bottom-nav grid grid-cols-5 items-center px-1.5 no-print"
      >
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`relative min-h-[48px] mx-0.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 ${
                active
                  ? 'clay-btn-teal text-white font-bold shadow-sm'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] tracking-tight">{item.label.split(' ')[0]}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute top-1 right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <InAppNotificationDrawer
        open={notifOpen}
        notifications={notifications}
        unreadCount={unreadCount}
        accentClass="clay-btn-teal"
        onMarkRead={handleMarkNotifRead}
        onReadAll={handleReadAllNotifs}
        onClose={() => setNotifOpen(false)}
      />

      <ImageLightboxModal
        imageUrl={proofPreview?.url ?? null}
        title={proofPreview?.title}
        subtitle={proofPreview?.subtitle}
        onClose={() => setProofPreview(null)}
      />
      <StudentProfileDrawer studentId={profileStudentId} onClose={() => setProfileStudentId(null)} />
      <ReceiptModal receiptNumber={receiptNo} onClose={() => setReceiptNo(null)} />
      <ActionLoadingOverlay visible={busy} label="Saving changes..." />
    </div>
  );
}
