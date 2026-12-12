import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  CreditCard,
  GraduationCap,
  IdCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  Settings,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PWAInstallButton } from '../shared/PwaControls';
import type {
  AnnouncementItem,
  AcademicSession,
  AuditLogItem,
  AuthUser,
  ClassItem,
  ExaminationItem,
  FacultyRow,
  FeeInvoiceRow,
  LeaveItem,
  NotificationItem,
  PendingPaymentApproval,
  ProfileChangeRequestItem,
  SchoolConfig,
  StudentRow,
} from '../../types/school';
import {
  Avatar,
  EmptyState,
  ErrorBanner,
  InAppNotificationDrawer,
  LoadingSkeleton,
  ReceiptModal,
  RefreshDataButton,
  StatusText,
  StudentProfileDrawer,
} from '../shared/UiPrimitives';
import { TabTransition } from '../shared/MotionAndLoaders';
import { AdminDashboard, type AdminDashboardData } from './AdminDashboard';
import { AdminClassesSection, AdminExaminationsSection } from './AdminAcademics';
import { AdminFacultySection, AdminStudentsSection } from './AdminPeople';
import { AdminCommunicationAndReports, AdminFeesSection } from './AdminOperations';
import { AdminProfileApprovals } from './AdminProfileApprovals';
import { AdminIdCardStudio } from './AdminIdCardStudio';

type AdminTab =
  | 'dashboard'
  | 'classes'
  | 'students'
  | 'id-card'
  | 'faculty'
  | 'profileApprovals'
  | 'attendance'
  | 'fees'
  | 'exams'
  | 'communication'
  | 'reports'
  | 'settings';

export function AdminApp({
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
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [initialDetailsLoaded, setInitialDetailsLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; isError?: boolean } | null>(null);

  const [dashboard, setDashboard] = useState<AdminDashboardData | null>(null);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [faculty, setFaculty] = useState<FacultyRow[]>([]);
  const [invoices, setInvoices] = useState<FeeInvoiceRow[]>([]);
  const [pendingPayments, setPendingPayments] = useState<PendingPaymentApproval[]>([]);
  const [reminders, setReminders] = useState<Array<any>>([]);
  const [examinations, setExaminations] = useState<ExaminationItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [leaves, setLeaves] = useState<LeaveItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [schoolState, setSchoolState] = useState<SchoolConfig | null>(school);
  const [academicSessions, setAcademicSessions] = useState<AcademicSession[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<Array<any>>([]);
  const [facultyAttRecords, setFacultyAttRecords] = useState<Array<any>>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const [profileRequests, setProfileRequests] = useState<ProfileChangeRequestItem[]>([]);

  const [profileStudentId, setProfileStudentId] = useState<number | null>(null);
  const [receiptNo, setReceiptNo] = useState<string | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    setFeedback({ text, isError });
  }, []);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const dashboardRequest = apiFetch<AdminDashboardData>('/api/admin/dashboard');
      const detailsRequest = Promise.all([
        apiFetch<{ classes: ClassItem[] }>('/api/classes'),
        apiFetch<{ students: StudentRow[] }>('/api/students'),
        apiFetch<{ faculty: FacultyRow[] }>('/api/faculty'),
        apiFetch<{ invoices: FeeInvoiceRow[] }>('/api/fees/invoices'),
        apiFetch<{ pendingPayments: PendingPaymentApproval[] }>('/api/payments/pending'),
        apiFetch<{ reminders: Array<any> }>('/api/fees/reminders'),
        apiFetch<{ examinations: ExaminationItem[] }>('/api/examinations'),
        apiFetch<{ announcements: AnnouncementItem[] }>('/api/announcements'),
        apiFetch<{ leaves: LeaveItem[] }>('/api/academics/leaves'),
        apiFetch<{ logs: AuditLogItem[] }>('/api/admin/audit-logs'),
        apiFetch<{ school: SchoolConfig; sessions: AcademicSession[] }>('/api/admin/school'),
        apiFetch<{ history: Array<any> }>('/api/attendance/students'),
        apiFetch<{ records: Array<any> }>('/api/attendance/faculty'),
        apiFetch<{ notifications: NotificationItem[]; unreadCount: number }>('/api/notifications'),
        apiFetch<{ requests: ProfileChangeRequestItem[] }>('/api/profile-requests'),
      ]).then(
        (data) => ({ ok: true as const, data }),
        (error: unknown) => ({ ok: false as const, error }),
      );
      const dash = await dashboardRequest;
      setDashboard(dash);
      setLoading(false);

      const details = await detailsRequest;
      if (!details.ok) throw details.error;
      const [cls, stu, fac, inv, pendPay, rem, ex, ann, lv, aud, sch, att, facAtt, notif, profReqs] = details.data;
      setClasses(cls.classes);
      setStudents(stu.students);
      setFaculty(fac.faculty);
      setInvoices(inv.invoices);
      setPendingPayments(pendPay.pendingPayments);
      setReminders(rem.reminders);
      setExaminations(ex.examinations);
      setAnnouncements(ann.announcements);
      setLeaves(lv.leaves);
      setAuditLogs(aud.logs);
      setSchoolState(sch.school);
      setAcademicSessions(sch.sessions);
      setAttendanceRecords(att.history);
      setFacultyAttRecords(facAtt.records);
      setNotifications(notif.notifications);
      setUnreadCount(notif.unreadCount);
      setProfileRequests(profReqs.requests);
      setInitialDetailsLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load school administration data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function refreshData() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadAll();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleMarkRead(id: number) {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
    await loadAll();
  }

  async function handleReadAll() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    await loadAll();
  }

  const pendingProfileCount = profileRequests.filter((r) => r.status === 'pending').length;

  const navItems: Array<{ id: AdminTab; label: string; badge?: number; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'classes', label: 'Classes & Sections', icon: BookOpen },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'faculty', label: 'Faculty', icon: GraduationCap },
    { id: 'id-card', label: 'ID Cards & Templates', icon: IdCard },
    { id: 'profileApprovals', label: 'Profile Approvals', badge: pendingProfileCount || undefined, icon: UserCheck },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck2 },
    { id: 'fees', label: 'Fees & UPI', badge: pendingPayments.length || undefined, icon: CreditCard },
    { id: 'exams', label: 'Examinations', icon: ClipboardCheck },
    { id: 'communication', label: 'Notices & Leaves', icon: Megaphone },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'School Settings', icon: Settings },
  ];

  const mobileTabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'students', label: 'Students', icon: Users },
    { id: 'id-card', label: 'ID Card', icon: IdCard },
    { id: 'attendance', label: 'Attend', icon: CalendarCheck2 },
    { id: 'fees', label: 'Fees/UPI', icon: CreditCard },
    { id: 'settings', label: 'More', icon: Settings },
  ];

  return (
    <div className="min-h-screen clay-canvas text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Clay Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 clay-sidebar no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-indigo-100/70 dark:border-slate-700/60">
          <img
            src="/icon.svg"
            alt="School OS"
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-2xl object-cover ring-2 ring-white/90 dark:ring-slate-700 shadow-sm"
          />
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate font-display text-indigo-800 dark:text-indigo-300">
              Admin App
            </p>
            <p className="text-[11px] text-slate-500 truncate">{schoolState?.name || 'School OS'}</p>
          </div>
        </div>

        <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full min-h-[42px] px-3.5 rounded-2xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors duration-150 ${
                  active
                    ? 'clay-btn clay-btn-indigo'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/75 dark:hover:bg-slate-800/70 hover:text-indigo-800 dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="px-1.5 py-0.5 rounded-lg text-[10px] font-bold bg-amber-500 text-white font-mono">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Account Footer */}
        <div className="p-3 border-t border-indigo-100/70 dark:border-slate-700/60">
          <div className="clay-card p-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{user.fullName}</p>
                <p className="text-[11px] font-mono text-slate-500 truncate">{user.loginCode || 'ADMIN'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="clay-btn clay-btn-soft min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-rose-600"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-20 lg:pb-8">
        <header className="sticky top-0 z-30 h-14 clay-header px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold truncate font-display text-slate-900 dark:text-white">
              {navItems.find((i) => i.id === tab)?.label || 'Admin Dashboard'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton target="admin" label="Install" compact />
            <RefreshDataButton refreshing={refreshing} onClick={refreshData} />
            <button
              type="button"
              onClick={() => setNotifDrawerOpen(true)}
              aria-label="Open in-app notifications"
              className="clay-btn clay-btn-soft relative min-h-[40px] min-w-[40px] px-2.5 flex items-center justify-center gap-1.5 text-indigo-700 dark:text-indigo-300"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="text-[11px] font-bold font-mono text-orange-600 dark:text-amber-300">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="clay-btn clay-btn-soft min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 dark:text-slate-300"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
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

        {/* Secondary mobile module switcher */}
        <div className="lg:hidden overflow-x-auto px-4 pt-3 flex items-center gap-2 no-print">
          {navItems.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setTab(n.id)}
              className={`min-h-[36px] px-3.5 text-xs whitespace-nowrap shrink-0 ${
                tab === n.id
                  ? 'clay-btn clay-btn-indigo'
                  : 'clay-btn clay-btn-soft text-slate-600 dark:text-slate-300'
              }`}
            >
              {n.label}
              {n.badge ? ` (${n.badge})` : ''}
            </button>
          ))}
        </div>

        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {feedback && (
            <div
              role="status"
              className={`flex items-center justify-between gap-4 px-4 py-3.5 text-xs font-semibold ${
                feedback.isError
                  ? 'clay-rose text-rose-900 dark:text-rose-100'
                  : 'clay-emerald text-emerald-900 dark:text-emerald-100'
              }`}
            >
              <span>{feedback.text}</span>
              <button type="button" onClick={() => setFeedback(null)} className="text-xs underline">
                Dismiss
              </button>
            </div>
          )}

          {error && <ErrorBanner message={error} onRetry={loadAll} />}
          {loading || (tab !== 'dashboard' && !initialDetailsLoaded) ? (
            <LoadingSkeleton rows={6} />
          ) : (
            <TabTransition tabKey={tab}>
              {dashboard && tab === 'dashboard' && (
                <AdminDashboard data={dashboard} onNavigate={(next) => setTab(next as AdminTab)} />
              )}

              {tab === 'classes' && (
                <AdminClassesSection
                  classes={classes}
                  faculty={faculty}
                  onRefresh={loadAll}
                  onFeedback={notify}
                />
              )}

              {tab === 'students' && (
                <AdminStudentsSection
                  students={students}
                  classes={classes}
                  school={schoolState}
                  activeAcademicYear={academicSessions.find((session) => session.isCurrent)?.name ?? null}
                  onOpenProfile={setProfileStudentId}
                  onRefresh={loadAll}
                  onFeedback={notify}
                />
              )}

              {tab === 'faculty' && (
                <AdminFacultySection
                  faculty={faculty}
                  classes={classes}
                  onRefresh={loadAll}
                  onFeedback={notify}
                />
              )}

              {tab === 'profileApprovals' && (
                <AdminProfileApprovals
                  requests={profileRequests}
                  onRefresh={loadAll}
                  onFeedback={notify}
                />
              )}

              {tab === 'attendance' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <div className="lg:col-span-7 clay-card p-6">
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white mb-4">
                      Student Attendance History
                    </h2>
                    {attendanceRecords.length === 0 ? (
                      <EmptyState
                        title="No student attendance records"
                        description="Attendance marked by faculty will appear here."
                      />
                    ) : (
                      <div className="divide-y divide-indigo-100/60 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                        {attendanceRecords.slice(0, 40).map((r) => (
                          <div key={r.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white">
                                {r.studentName} · {r.className}-{r.sectionName}
                              </p>
                              <p className="text-slate-500 font-mono">
                                {r.attendanceDate} · Marked by {r.markedBy}
                              </p>
                            </div>
                            <StatusText status={r.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lg:col-span-5 clay-card p-6">
                    <h2 className="text-base font-extrabold text-slate-900 dark:text-white mb-4">
                      Faculty Daily Check-In & Check-Out
                    </h2>
                    {facultyAttRecords.length === 0 ? (
                      <EmptyState
                        title="No faculty attendance logs"
                        description="Daily faculty check-ins will appear here."
                      />
                    ) : (
                      <div className="divide-y divide-indigo-100/60 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                        {facultyAttRecords.slice(0, 25).map((r) => (
                          <div key={r.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                            <div>
                              <p className="font-bold text-slate-900 dark:text-white">{r.facultyName}</p>
                              <p className="text-slate-500 font-mono">
                                {r.attendanceDate} · In {r.checkInTime || '--'} · Out {r.checkOutTime || '--'}
                              </p>
                            </div>
                            <StatusText status={r.status} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {tab === 'fees' && (
                <AdminFeesSection
                  invoices={invoices}
                  students={students}
                  reminders={reminders}
                  pendingPayments={pendingPayments}
                  school={schoolState}
                  onOpenReceipt={setReceiptNo}
                  onRefresh={loadAll}
                  onFeedback={notify}
                />
              )}

              {tab === 'exams' && (
                <AdminExaminationsSection
                  examinations={examinations}
                  classes={classes}
                  students={students}
                  onRefresh={loadAll}
                  onFeedback={notify}
                />
              )}

              {tab === 'id-card' && (
                <AdminIdCardStudio onFeedback={notify} />
              )}

              {(tab === 'communication' || tab === 'reports' || tab === 'settings') && (
                <AdminCommunicationAndReports
                  mode={tab}
                  announcements={announcements}
                  leaves={leaves}
                  classes={classes}
                  students={students}
                  school={schoolState}
                  auditLogs={auditLogs}
                  academicSessions={academicSessions}
                  onRefresh={loadAll}
                  onFeedback={notify}
                />
              )}
            </TabTransition>
          )}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation */}
      <nav
        aria-label="Admin mobile tabs"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 clay-bottom-nav grid grid-cols-6 no-print"
      >
        {mobileTabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                active ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <InAppNotificationDrawer
        open={notifDrawerOpen}
        notifications={notifications}
        unreadCount={unreadCount}
        accentClass="clay-btn-indigo"
        onMarkRead={handleMarkRead}
        onReadAll={handleReadAll}
        onClose={() => setNotifDrawerOpen(false)}
      />
      <StudentProfileDrawer studentId={profileStudentId} onClose={() => setProfileStudentId(null)} />
      <ReceiptModal receiptNumber={receiptNo} onClose={() => setReceiptNo(null)} />
    </div>
  );
}
