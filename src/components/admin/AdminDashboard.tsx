import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowUpRight,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  GraduationCap,
  IndianRupee,
  UserCheck,
  Users,
} from 'lucide-react';
import type { AuditLogItem } from '../../types/school';
import { formatInr } from '../../lib/schoolLogic';

export interface AdminDashboardData {
  metrics: {
    totalStudents: number;
    totalFaculty: number;
    totalClasses: number;
    totalSections: number;
    todayPresentStudents: number;
    todayAbsentStudents: number;
    todayLeaveStudents: number;
    facultyPresentToday: number;
    totalFeeCollected: number;
    pendingFees: number;
    overdueInvoices: number;
    pendingLeaveRequests: number;
    pendingPaymentApprovals?: number;
    pendingPaymentApprovalAmount?: number;
    pendingProfileRequests?: number;
  };
  attendanceTrend: Array<{ date: string; present: number; absent: number; leave: number }>;
  feeBreakdown: Array<{ category: string; collected: number; pending: number }>;
  recentActivities: AuditLogItem[];
}

export function AdminDashboard({
  data,
  onNavigate,
}: {
  data: AdminDashboardData;
  onNavigate: (tab: string) => void;
}) {
  const { metrics } = data;
  const totalTodayMarked =
    metrics.todayPresentStudents + metrics.todayAbsentStudents + metrics.todayLeaveStudents;
  const todayRate =
    totalTodayMarked > 0 ? Math.round((metrics.todayPresentStudents / totalTodayMarked) * 100) : 0;
  const pendingApprovals = metrics.pendingPaymentApprovals ?? 0;
  const pendingApprovalAmt = metrics.pendingPaymentApprovalAmount ?? 0;
  const pendingProfileReqs = metrics.pendingProfileRequests ?? 0;

  return (
    <div className="space-y-6">
      {/* HIGHLIGHTED ACTION SPOTLIGHT: Pending UPI Approvals / Profile Edits / Overdue Fees */}
      {(pendingApprovals > 0 || pendingProfileReqs > 0 || metrics.overdueInvoices > 0) && (
        <section aria-label="Priority attention items" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {pendingProfileReqs > 0 && (
            <div className="clay-violet p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 clay-icon-well bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-violet-800 dark:text-violet-200">
                    Action Required · Profile Correction
                  </p>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {pendingProfileReqs} Profile Edit Request{pendingProfileReqs > 1 ? 's' : ''} Pending Approval
                  </h2>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                    Review Student/Parent or Faculty profile corrections before updating their live school ID
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('profileApprovals')}
                className="clay-btn clay-btn-indigo min-h-[42px] px-4 text-xs whitespace-nowrap shrink-0"
              >
                Review &amp; Approve
              </button>
            </div>
          )}
          {pendingApprovals > 0 && (
            <div className="clay-amber p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 clay-icon-well bg-gradient-to-br from-orange-500 to-amber-600 text-white flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-200">
                    Action Required · UPI Verification
                  </p>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {pendingApprovals} Parent UPI Payment{pendingApprovals > 1 ? 's' : ''} Pending Approval
                  </h2>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
                    Total awaiting verification: <strong>{formatInr(pendingApprovalAmt)}</strong> · Approve to issue official receipt
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('fees')}
                className="clay-btn clay-btn-amber min-h-[42px] px-4 text-xs whitespace-nowrap shrink-0"
              >
                Review & Approve
              </button>
            </div>
          )}

          {metrics.overdueInvoices > 0 && (
            <div className="clay-rose p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 clay-icon-well bg-gradient-to-br from-rose-500 to-pink-600 text-white flex items-center justify-center shrink-0">
                  <IndianRupee className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-rose-800 dark:text-rose-200">
                    Priority Billing Alert
                  </p>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {metrics.overdueInvoices} Overdue Fee Invoice{metrics.overdueInvoices > 1 ? 's' : ''}
                  </h2>
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-0.5 tabular-nums">
                    {formatInr(metrics.pendingFees, 0)} outstanding · Send in-app reminders to linked parents
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('fees')}
                className="clay-btn clay-btn-rose min-h-[42px] px-4 text-xs whitespace-nowrap shrink-0"
              >
                Manage Overdue
              </button>
            </div>
          )}
        </section>
      )}

      {/* COLOURFUL CLAYMORPHISM KPI GRID */}
      <section aria-label="School performance summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('students')}
          className="clay-indigo text-left p-5 transition-transform hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-indigo-800 dark:text-indigo-200">Active Students</p>
            <div className="w-9 h-9 clay-icon-well bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
            {metrics.totalStudents}
          </p>
          <p className="mt-1.5 text-xs font-medium text-indigo-700/90 dark:text-indigo-200/80">
            Across {metrics.totalClasses} classes · {metrics.totalSections} sections
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="clay-emerald text-left p-5 transition-transform hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-emerald-800 dark:text-emerald-200">Today&apos;s Attendance</p>
            <div className="w-9 h-9 clay-icon-well bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center">
              <CalendarCheck2 className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-3xl font-extrabold font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
            {todayRate}%
          </p>
          <p className="mt-1.5 text-xs font-medium text-emerald-800/85 dark:text-emerald-200/80 tabular-nums">
            {metrics.todayPresentStudents} present · {metrics.todayAbsentStudents} absent · {metrics.todayLeaveStudents} leave
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('fees')}
          className="clay-amber text-left p-5 transition-transform hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-amber-900 dark:text-amber-200">Verified Collection</p>
            <div className="w-9 h-9 clay-icon-well bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
            {formatInr(metrics.totalFeeCollected, 0)}
          </p>
          <p className="mt-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
            {formatInr(metrics.pendingFees, 0)} pending · {pendingApprovals} to approve
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('faculty')}
          className="clay-sky text-left p-5 transition-transform hover:-translate-y-0.5"
        >
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-sky-900 dark:text-sky-200">Faculty On Duty</p>
            <div className="w-9 h-9 clay-icon-well bg-gradient-to-br from-sky-500 to-cyan-600 text-white flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
          </div>
          <p className="mt-3 text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
            {metrics.facultyPresentToday}/{metrics.totalFaculty}
          </p>
          <p className="mt-1.5 text-xs font-medium text-sky-800/85 dark:text-sky-200/80 tabular-nums">
            {metrics.pendingLeaveRequests} pending leave requests
          </p>
        </button>
      </section>

      {/* Interactive Analytics Clay Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="clay-card p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                7-Day Student Attendance Trend
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily present vs. absent headcount across all active sections
              </p>
              <div className="mt-2 flex items-center gap-4 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#10B981]" />
                  Present
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F43F5E]" />
                  Absent
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="clay-btn clay-btn-soft px-3 py-1.5 text-xs text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 shrink-0"
            >
              <span>Registers</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.attendanceTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="present"
                  name="Present"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.22}
                  strokeWidth={2.5}
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="absent"
                  name="Absent"
                  stroke="#F43F5E"
                  fill="#F43F5E"
                  fillOpacity={0.18}
                  strokeWidth={2.5}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="clay-card p-6">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Fee Collection vs. Outstanding by Category
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live billing breakdown synchronized with verified receipts
              </p>
              <div className="mt-2 flex items-center gap-4 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#4F46E5]" />
                  Collected (₹)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-[#F97316]" />
                  Pending (₹)
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('fees')}
              className="clay-btn clay-btn-soft px-3 py-1.5 text-xs text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1 shrink-0"
            >
              <span>Manage Fees</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.feeBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.22} />
                <XAxis dataKey="category" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} tickFormatter={(v) => formatInr(Number(v), 0)} />
                <Tooltip formatter={(value) => formatInr(Number(value))} />
                <Bar dataKey="collected" name="Collected (₹)" fill="#4F46E5" radius={[10, 10, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="pending" name="Pending (₹)" fill="#F97316" radius={[10, 10, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Recent Institutional Audit Feed */}
      <section className="clay-card p-6">
        <div className="flex items-center justify-between pb-4 border-b border-indigo-100 dark:border-slate-700/70">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              Recent School Activity & Audit Trail
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Verified actions recorded live across Admin, Faculty, and Parents apps
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="clay-btn clay-btn-soft px-3.5 py-1.5 text-xs text-indigo-700 dark:text-indigo-300"
          >
            Full Audit Logs
          </button>
        </div>

        <div className="divide-y divide-indigo-100/70 dark:divide-slate-800">
          {data.recentActivities.length === 0 ? (
            <p className="py-6 text-xs text-slate-500 text-center">No recent activity recorded yet.</p>
          ) : (
            data.recentActivities.map((act) => (
              <div key={act.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{act.summary}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    <span className="capitalize font-semibold text-indigo-700 dark:text-indigo-300">{act.actorRole}</span>
                    {' · '}
                    <span>{act.action.replace(/_/g, ' ').toLowerCase()}</span>
                  </p>
                </div>
                <time className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                  {new Date(act.createdAt).toLocaleString()}
                </time>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
