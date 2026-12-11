import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Pencil,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { PROFILE_FIELD_LABELS } from '../../lib/schoolLogic';
import type { ProfileChangeRequestItem } from '../../types/school';
import { StatusText } from './UiPrimitives';

interface ParentProfileSnapshot {
  studentId: number;
  studentCode: string;
  admissionNumber: string;
  className: string;
  sectionName: string;
  rollNumber: number;
  studentFullName: string;
  dateOfBirth: string;
  gender: string;
  bloodGroup: string;
  address: string;
  emergencyContact: string;
  parentFullName: string;
  parentMobile: string;
  parentEmail: string;
  parentOccupation: string;
}

interface FacultyProfileSnapshot {
  facultyProfileId: number;
  facultyCode: string;
  fullName: string;
  phone: string;
  email: string;
  department: string;
  qualification: string;
  designation: string;
  address: string;
}

export function ProfileEditRequestPanel({
  role,
  accent,
  onFeedback,
  onProfileRefreshed,
}: {
  role: 'parent' | 'faculty';
  accent: 'amber' | 'teal';
  onFeedback: (text: string, isError?: boolean) => void;
  onProfileRefreshed?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);

  const [parentSnap, setParentSnap] = useState<ParentProfileSnapshot | null>(null);
  const [facultySnap, setFacultySnap] = useState<FacultyProfileSnapshot | null>(null);
  const [requests, setRequests] = useState<ProfileChangeRequestItem[]>([]);

  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [snapRes, reqRes] = await Promise.all([
        apiFetch<{ targetType: string; profile: ParentProfileSnapshot | FacultyProfileSnapshot }>(
          '/api/profile-requests/my-profile',
        ),
        apiFetch<{ requests: ProfileChangeRequestItem[] }>('/api/profile-requests'),
      ]);
      if (role === 'parent') {
        setParentSnap(snapRes.profile as ParentProfileSnapshot);
      } else {
        setFacultySnap(snapRes.profile as FacultyProfileSnapshot);
      }
      setRequests(reqRes.requests);
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to load editable profile details.', true);
    } finally {
      setLoading(false);
    }
  }, [onFeedback, role]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pendingRequest = requests.find((r) => r.status === 'pending') || null;

  function openEditForm() {
    if (role === 'parent' && parentSnap) {
      setFormValues({
        studentFullName: parentSnap.studentFullName,
        dateOfBirth: parentSnap.dateOfBirth,
        gender: parentSnap.gender,
        bloodGroup: parentSnap.bloodGroup || '',
        address: parentSnap.address,
        emergencyContact: parentSnap.emergencyContact || '',
        parentFullName: parentSnap.parentFullName,
        parentMobile: parentSnap.parentMobile,
        parentEmail: parentSnap.parentEmail,
        parentOccupation: parentSnap.parentOccupation || '',
      });
    } else if (role === 'faculty' && facultySnap) {
      setFormValues({
        fullName: facultySnap.fullName,
        phone: facultySnap.phone,
        email: facultySnap.email,
        department: facultySnap.department,
        qualification: facultySnap.qualification,
        designation: facultySnap.designation,
        address: facultySnap.address || '',
      });
    }
    setReason('');
    setEditing(true);
  }

  async function handleSubmitEditRequest(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/profile-requests', {
        method: 'POST',
        body: {
          requestedChanges: formValues,
          reason: reason.trim() || undefined,
        },
      });
      setEditing(false);
      onFeedback(res.message);
      await loadData();
      onProfileRefreshed?.();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to submit profile edit request.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelPending(requestId: number) {
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/profile-requests/${requestId}`, {
        method: 'DELETE',
      });
      onFeedback(res.message);
      await loadData();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not cancel request.', true);
    } finally {
      setBusy(false);
    }
  }

  const btnPrimaryClass = accent === 'amber' ? 'clay-btn-amber' : 'clay-btn-teal';

  return (
    <div className="space-y-5">
      {/* Editable Details Card */}
      <div className="clay-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-indigo-100/70 dark:border-slate-700/70">
          <div>
            <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
              {role === 'parent' ? 'Student & Parent Profile Details' : 'My Faculty Profile Details'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Found a mistake in your details? Submit a correction request — once School Admin approves, your profile updates automatically.
            </p>
          </div>
          {!editing && !pendingRequest && (
            <button
              type="button"
              disabled={loading}
              onClick={openEditForm}
              className={`clay-btn ${btnPrimaryClass} min-h-[40px] px-4 text-xs inline-flex items-center gap-1.5 shrink-0`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
          )}
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-4">Loading profile details...</p>
        ) : editing ? (
          <form onSubmit={handleSubmitEditRequest} className="space-y-4">
            <div className="clay-sky p-3.5 flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-100">
              <ShieldCheck className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
              <span>
                Only the fields you change will be sent to the <strong>School Admin</strong> for verification and approval. Your profile ID updates immediately upon approval.
              </span>
            </div>

            {role === 'parent' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="edit-student-name" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Student Full Name
                  </label>
                  <input
                    id="edit-student-name"
                    type="text"
                    required
                    minLength={2}
                    value={formValues.studentFullName ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, studentFullName: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-student-dob" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Date of Birth
                  </label>
                  <input
                    id="edit-student-dob"
                    type="date"
                    required
                    value={formValues.dateOfBirth ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, dateOfBirth: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="edit-student-gender" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Gender
                  </label>
                  <select
                    id="edit-student-gender"
                    value={formValues.gender ?? 'Female'}
                    onChange={(e) => setFormValues({ ...formValues, gender: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-student-blood" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Blood Group
                  </label>
                  <input
                    id="edit-student-blood"
                    type="text"
                    placeholder="e.g. O+, B+"
                    value={formValues.bloodGroup ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, bloodGroup: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="edit-student-address" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Residential Address
                  </label>
                  <input
                    id="edit-student-address"
                    type="text"
                    required
                    minLength={4}
                    value={formValues.address ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, address: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-emergency" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Emergency Contact
                  </label>
                  <input
                    id="edit-emergency"
                    type="text"
                    placeholder="Emergency phone number"
                    value={formValues.emergencyContact ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, emergencyContact: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="edit-parent-name" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Parent / Guardian Name
                  </label>
                  <input
                    id="edit-parent-name"
                    type="text"
                    required
                    minLength={2}
                    value={formValues.parentFullName ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, parentFullName: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-parent-mobile" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Parent Mobile Number
                  </label>
                  <input
                    id="edit-parent-mobile"
                    type="text"
                    required
                    minLength={7}
                    value={formValues.parentMobile ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, parentMobile: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="edit-parent-email" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Parent Email
                  </label>
                  <input
                    id="edit-parent-email"
                    type="email"
                    required
                    value={formValues.parentEmail ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, parentEmail: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="edit-parent-occupation" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Parent Occupation
                  </label>
                  <input
                    id="edit-parent-occupation"
                    type="text"
                    placeholder="Optional"
                    value={formValues.parentOccupation ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, parentOccupation: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="edit-fac-name" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Faculty Full Name
                  </label>
                  <input
                    id="edit-fac-name"
                    type="text"
                    required
                    minLength={2}
                    value={formValues.fullName ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, fullName: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fac-phone" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Mobile / Phone Number
                  </label>
                  <input
                    id="edit-fac-phone"
                    type="text"
                    required
                    minLength={7}
                    value={formValues.phone ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, phone: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fac-email" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Email Address
                  </label>
                  <input
                    id="edit-fac-email"
                    type="email"
                    required
                    value={formValues.email ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, email: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fac-dept" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Department
                  </label>
                  <input
                    id="edit-fac-dept"
                    type="text"
                    required
                    minLength={2}
                    value={formValues.department ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, department: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fac-qual" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Qualification
                  </label>
                  <input
                    id="edit-fac-qual"
                    type="text"
                    required
                    minLength={2}
                    value={formValues.qualification ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, qualification: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-fac-desig" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Designation
                  </label>
                  <input
                    id="edit-fac-desig"
                    type="text"
                    required
                    minLength={2}
                    value={formValues.designation ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, designation: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="edit-fac-address" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                    Residential Address
                  </label>
                  <input
                    id="edit-fac-address"
                    type="text"
                    placeholder="Residential address"
                    value={formValues.address ?? ''}
                    onChange={(e) => setFormValues({ ...formValues, address: e.target.value })}
                    className="clay-input w-full min-h-[42px] px-3.5 text-sm"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="edit-reason-note" className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                Reason for Correction (Optional)
              </label>
              <input
                id="edit-reason-note"
                type="text"
                maxLength={280}
                placeholder="e.g. Spelling correction in name, updated address or mobile number..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="clay-input w-full min-h-[42px] px-3.5 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="clay-btn clay-btn-soft min-h-[40px] px-4 text-xs inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200"
              >
                <X className="w-3.5 h-3.5" />
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className={`clay-btn ${btnPrimaryClass} min-h-[40px] px-5 text-xs inline-flex items-center gap-1.5`}
              >
                <Send className="w-3.5 h-3.5" />
                {busy ? 'Sending...' : 'Send for Admin Approval'}
              </button>
            </div>
          </form>
        ) : role === 'parent' && parentSnap ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Student Name &amp; ID</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {parentSnap.studentFullName}{' '}
                <span className="font-mono text-indigo-700 dark:text-indigo-300">({parentSnap.studentCode})</span>
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">DOB · Gender · Blood Group</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5 font-mono">
                {parentSnap.dateOfBirth} · {parentSnap.gender} · {parentSnap.bloodGroup || 'Not set'}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Parent / Guardian</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {parentSnap.parentFullName}
                {parentSnap.parentOccupation ? ` (${parentSnap.parentOccupation})` : ''}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Parent Mobile &amp; Email</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5 font-mono truncate">
                {parentSnap.parentMobile} · {parentSnap.parentEmail}
              </p>
            </div>
            <div className="sm:col-span-2 p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Residential Address &amp; Emergency Contact</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {parentSnap.address}
                {parentSnap.emergencyContact ? ` · Emergency: ${parentSnap.emergencyContact}` : ''}
              </p>
            </div>
          </div>
        ) : role === 'faculty' && facultySnap ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Full Name &amp; Faculty ID</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {facultySnap.fullName}{' '}
                <span className="font-mono text-teal-700 dark:text-teal-300">({facultySnap.facultyCode})</span>
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Designation &amp; Department</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {facultySnap.designation} · {facultySnap.department}
              </p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Qualification</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">{facultySnap.qualification}</p>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Mobile &amp; Email</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5 font-mono truncate">
                {facultySnap.phone} · {facultySnap.email}
              </p>
            </div>
            <div className="sm:col-span-2 p-3 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60">
              <p className="text-[11px] text-slate-500">Residential Address</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {facultySnap.address || 'Not provided yet'}
              </p>
            </div>
          </div>
        ) : null}

        {/* Active Pending Request Banner */}
        {pendingRequest && (
          <div className="clay-amber p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-100">
                <Clock className="w-4 h-4 text-amber-700 dark:text-amber-300" />
                <span>Profile Edit Request Pending School Admin Approval</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleCancelPending(pendingRequest.id)}
                className="clay-btn clay-btn-soft px-3 py-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300"
              >
                Cancel Request
              </button>
            </div>
            <div className="space-y-1.5 text-xs">
              {Object.entries(pendingRequest.requestedChanges).map(([key, nextVal]) => (
                <div
                  key={key}
                  className="flex flex-wrap items-center gap-2 bg-white/80 dark:bg-slate-900/60 px-3 py-2 rounded-xl"
                >
                  <span className="font-bold text-slate-700 dark:text-slate-200">
                    {PROFILE_FIELD_LABELS[key] || key}:
                  </span>
                  <span className="line-through text-slate-400">
                    {pendingRequest.currentValues[key] || '(empty)'}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="font-extrabold text-indigo-700 dark:text-indigo-300">{nextVal || '(empty)'}</span>
                </div>
              ))}
            </div>
            {pendingRequest.reason && (
              <p className="text-[11px] text-slate-700 dark:text-slate-300">
                <strong>Your Note:</strong> {pendingRequest.reason}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Past Request History (Approved / Rejected) */}
      {requests.filter((r) => r.status !== 'pending').length > 0 && (
        <div className="clay-card p-5 space-y-3">
          <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Previous Profile Correction Requests
          </h4>
          <div className="space-y-2.5">
            {requests
              .filter((r) => r.status !== 'pending')
              .slice(0, 5)
              .map((reqItem) => (
                <div
                  key={reqItem.id}
                  className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/60 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1.5">
                      {reqItem.status === 'approved' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600" />
                      )}
                      {Object.keys(reqItem.requestedChanges)
                        .map((k) => PROFILE_FIELD_LABELS[k] || k)
                        .join(', ')}
                    </span>
                    <StatusText status={reqItem.status} />
                  </div>
                  {reqItem.reviewNote && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      <strong>Admin Note:</strong> {reqItem.reviewNote}
                    </p>
                  )}
                  <p className="text-[11px] font-mono text-slate-400">
                    {new Date(reqItem.createdAt).toLocaleString()}
                    {reqItem.reviewedByName ? ` · Reviewed by ${reqItem.reviewedByName}` : ''}
                  </p>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}
