import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  GraduationCap,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PROFILE_FIELD_LABELS } from '../../lib/schoolLogic';
import type { ProfileChangeRequestItem } from '../../types/school';
import { EmptyState, StatusText } from '../shared/UiPrimitives';

export function AdminProfileApprovals({
  requests,
  onRefresh,
  onFeedback,
}: {
  requests: ProfileChangeRequestItem[];
  onRefresh: () => void;
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const pending = requests.filter((r) => r.status === 'pending');
  const reviewed = requests.filter((r) => r.status !== 'pending');

  async function handleApprove(reqItem: ProfileChangeRequestItem) {
    setBusyId(reqItem.id);
    try {
      const res = await apiFetch<{ message: string }>(`/api/profile-requests/${reqItem.id}/approve`, {
        method: 'POST',
        body: { reviewNote: notes[reqItem.id]?.trim() || undefined },
      });
      onFeedback(res.message);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to approve profile update.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function handleReject(reqItem: ProfileChangeRequestItem) {
    setBusyId(reqItem.id);
    try {
      const res = await apiFetch<{ message: string }>(`/api/profile-requests/${reqItem.id}/reject`, {
        method: 'POST',
        body: { reviewNote: notes[reqItem.id]?.trim() || undefined },
      });
      onFeedback(res.message);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to reject profile update.', true);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className={pending.length > 0 ? 'clay-violet p-6 space-y-5' : 'clay-card p-6 space-y-4'}>
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-violet-200/70 dark:border-slate-700/70">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 clay-icon-well bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold font-display text-slate-900 dark:text-white">
                Pending Profile Edit Approvals ({pending.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Review Student/Parent and Faculty profile correction requests. Approving immediately updates their official school profile &amp; notifies them in-app.
              </p>
            </div>
          </div>
        </div>

        {pending.length === 0 ? (
          <EmptyState
            title="No pending profile edit requests"
            description="When a Parent/Student or Faculty member requests a profile correction, their before-and-after changes will appear here for your approval."
          />
        ) : (
          <div className="space-y-4">
            {pending.map((item) => {
              const isBusy = busyId === item.id;
              const isFaculty = item.targetType === 'faculty';
              return (
                <div key={item.id} className="clay-card p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 clay-icon-well flex items-center justify-center text-white shrink-0 ${
                          isFaculty
                            ? 'bg-gradient-to-br from-teal-500 to-emerald-600'
                            : 'bg-gradient-to-br from-amber-500 to-orange-600'
                        }`}
                      >
                        {isFaculty ? <GraduationCap className="w-5 h-5" /> : <Users className="w-5 h-5" />}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                            {item.targetLabel}
                          </h3>
                          {item.targetCode && (
                            <span className="text-xs font-mono font-bold text-indigo-700 dark:text-indigo-300">
                              {item.targetCode}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {isFaculty ? 'Faculty Profile Edit' : 'Student & Parent Profile Edit'} · Submitted by{' '}
                          <strong>{item.requesterName}</strong> ·{' '}
                          <span className="font-mono text-[11px]">{new Date(item.createdAt).toLocaleString()}</span>
                        </p>
                        {item.reason && (
                          <p className="text-xs text-violet-800 dark:text-violet-200 mt-1">
                            <strong>Reason:</strong> {item.reason}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0">
                      <Clock className="w-4 h-4" />
                      Awaiting Approval
                    </div>
                  </div>

                  {/* Side-by-side Before -> After Diff */}
                  <div className="rounded-2xl border border-indigo-100 dark:border-slate-700/70 bg-slate-50/70 dark:bg-slate-900/40 divide-y divide-indigo-100/70 dark:divide-slate-800">
                    {Object.entries(item.requestedChanges).map(([fieldKey, newVal]) => (
                      <div
                        key={fieldKey}
                        className="px-4 py-3 grid grid-cols-1 sm:grid-cols-12 items-center gap-2 text-xs"
                      >
                        <div className="sm:col-span-3 font-bold text-slate-700 dark:text-slate-200">
                          {PROFILE_FIELD_LABELS[fieldKey] || fieldKey}
                        </div>
                        <div className="sm:col-span-4 text-slate-500 line-through break-words">
                          {item.currentValues[fieldKey] || '(empty)'}
                        </div>
                        <div className="hidden sm:flex sm:col-span-1 justify-center text-indigo-500">
                          <ArrowRight className="w-4 h-4" />
                        </div>
                        <div className="sm:col-span-4 font-extrabold text-emerald-700 dark:text-emerald-300 break-words">
                          {newVal || '(empty)'}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Admin Review Note + Action Buttons */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-1">
                    <input
                      type="text"
                      placeholder="Optional admin note or rejection reason..."
                      value={notes[item.id] ?? ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      className="clay-input flex-1 min-h-[40px] px-3.5 text-xs"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleReject(item)}
                        className="clay-btn clay-btn-rose min-h-[40px] px-4 text-xs inline-flex items-center gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprove(item)}
                        className="clay-btn clay-btn-emerald min-h-[40px] px-5 text-xs inline-flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {isBusy ? 'Updating...' : 'Approve & Update Profile'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reviewed Request History */}
      <div className="clay-card p-6 space-y-4">
        <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
          Reviewed Profile Correction History ({reviewed.length})
        </h3>
        {reviewed.length === 0 ? (
          <p className="text-xs text-slate-500">No reviewed profile change requests yet.</p>
        ) : (
          <div className="divide-y divide-indigo-100/60 dark:divide-slate-800">
            {reviewed.slice(0, 20).map((r) => (
              <div key={r.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {r.targetLabel}{' '}
                    <span className="font-mono text-indigo-700 dark:text-indigo-300">{r.targetCode}</span>
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                    Fields:{' '}
                    {Object.keys(r.requestedChanges)
                      .map((k) => PROFILE_FIELD_LABELS[k] || k)
                      .join(', ')}
                    {r.reviewNote ? ` · Note: ${r.reviewNote}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <StatusText status={r.status} />
                  <span className="font-mono text-[11px] text-slate-400">
                    {r.reviewedAt ? new Date(r.reviewedAt).toLocaleDateString() : ''}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
