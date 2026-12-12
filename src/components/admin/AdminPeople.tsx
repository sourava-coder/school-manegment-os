import React, { useState } from 'react';
import { Pencil, Search, Trash2, UserPlus } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { formatInr } from '../../lib/schoolLogic';
import type { ClassItem, FacultyRow, StudentRow } from '../../types/school';
import type { SchoolConfig } from '../../types/school';
import { Avatar, ConfirmModal, EmptyState, StatusText } from '../shared/UiPrimitives';
import { StudentIdCard } from '../shared/StudentIdCard';
import { AnimatedModal, InlineSpinner } from '../shared/MotionAndLoaders';
import { StudentPhotoUploader } from '../shared/StudentPhotoUploader';

export function AdminStudentsSection({
  students,
  classes,
  school,
  activeAcademicYear,
  onOpenProfile,
  onRefresh,
  onFeedback,
}: {
  students: StudentRow[];
  classes: ClassItem[];
  school: SchoolConfig | null;
  activeAcademicYear: string | null;
  onOpenProfile: (studentId: number) => void;
  onRefresh: () => void;
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [query, setQuery] = useState('');
  const [classFilter, setClassFilter] = useState<string>('');
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);

  // Edit & Delete student state
  const [editTarget, setEditTarget] = useState<StudentRow | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: 'Female' as 'Male' | 'Female' | 'Other',
    address: '',
    classId: 0,
    sectionId: 0,
    parentName: '',
    parentMobile: '',
    parentPassword: '',
    photoUrl: '' as string | null,
    bloodGroup: '',
    status: 'active' as 'active' | 'graduated' | 'suspended' | 'withdrawn',
  });
  const [deleteTarget, setDeleteTarget] = useState<StudentRow | null>(null);
  const [idCardTarget, setIdCardTarget] = useState<StudentRow | null>(null);

  const defaultClass = classes.find((c) => c.gradeLevel === 10) || classes[0];
  const [form, setForm] = useState({
    fullName: '',
    studentCode: '',
    rollNumber: '',
    photoUrl: '',
    dateOfBirth: '',
    gender: 'Other' as 'Male' | 'Female' | 'Other',
    bloodGroup: '',
    address: '',
    classId: defaultClass?.id || 0,
    sectionId: defaultClass?.sections[0]?.id || 0,
    parentName: '',
    parentMobile: '',
    parentEmail: '',
    parentPassword: '',
    relationship: 'Guardian',
  });

  const selectedFormClass = classes.find((c) => c.id === form.classId) || defaultClass;
  const selectedEditClass = classes.find((c) => c.id === editForm.classId) || defaultClass;

  const filtered = students.filter((st) => {
    if (classFilter && String(st.classId) !== classFilter) return false;
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      st.fullName.toLowerCase().includes(q) ||
      st.studentCode.toLowerCase().includes(q) ||
      st.parentName.toLowerCase().includes(q)
    );
  });

  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    const targetSection = form.sectionId || selectedFormClass?.sections[0]?.id;
    if (!selectedFormClass?.id) {
      onFeedback('Create a class before enrolling a student.', true);
      return;
    }
    if (!targetSection) {
      onFeedback('Create or select a section for this class before enrolling a student.', true);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        student: { fullName: string; studentCode: string };
        parentLogin?: { mobile: string; loginCode: string | null; isNewParent: boolean };
      }>('/api/students', {
        method: 'POST',
        body: {
          ...form,
          photoUrl: form.photoUrl || null,
          rollNumber: form.rollNumber ? Number(form.rollNumber) : undefined,
          classId: selectedFormClass.id,
          sectionId: targetSection,
        },
      });
      const loginHint = res.parentLogin
        ? ` Parent Login Mobile: ${res.parentLogin.mobile}${res.parentLogin.loginCode ? ` (ID: ${res.parentLogin.loginCode})` : ''}.`
        : '';
      onFeedback(`Enrolled ${res.student.fullName} (${res.student.studentCode}).${loginHint}`);
      setShowCreate(false);
      setForm((prev) => ({
        ...prev,
        fullName: '',
        studentCode: '',
        rollNumber: '',
        photoUrl: '',
        dateOfBirth: '',
        gender: 'Other',
        bloodGroup: '',
        address: '',
        parentName: '',
        parentMobile: '',
        parentEmail: '',
        parentPassword: '',
        classId: defaultClass?.id || 0,
        sectionId: defaultClass?.sections[0]?.id || 0,
      }));
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to create student.', true);
    } finally {
      setBusy(false);
    }
  }

  function openEditStudent(st: StudentRow) {
    const cls = classes.find((c) => c.id === st.classId) || defaultClass;
    setEditTarget(st);
    setEditForm({
      fullName: st.fullName,
      dateOfBirth: st.dateOfBirth,
      gender: (st.gender as 'Male' | 'Female' | 'Other') || 'Female',
      address: st.address,
      classId: st.classId || cls?.id || 0,
      sectionId: st.sectionId || cls?.sections[0]?.id || 0,
      parentName: st.parentName,
      parentMobile: st.parentMobile,
      parentPassword: '',
      photoUrl: st.photoUrl,
      bloodGroup: st.bloodGroup || '',
      status: (st.status as 'active' | 'graduated' | 'suspended' | 'withdrawn') || 'active',
    });
  }

  async function handleUpdateStudent(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/students/${editTarget.id}`, {
        method: 'PUT',
        body: {
          fullName: editForm.fullName.trim(),
          dateOfBirth: editForm.dateOfBirth,
          gender: editForm.gender,
          address: editForm.address.trim(),
          classId: editForm.classId || undefined,
          sectionId: editForm.sectionId || undefined,
          parentName: editForm.parentName.trim() || undefined,
          parentMobile: editForm.parentMobile.trim() || undefined,
          parentPassword: editForm.parentPassword.trim() || undefined,
          photoUrl: editForm.photoUrl,
          bloodGroup: editForm.bloodGroup || null,
          status: editForm.status,
        },
      });
      setEditTarget(null);
      onFeedback(
        editForm.parentPassword.trim()
          ? `Updated ${editForm.fullName.trim()} and set new Parent login password.`
          : `Updated student record for ${editForm.fullName.trim()}.`,
      );
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update student.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeleteStudent() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      onFeedback(`Deleted student ${deleteTarget.fullName} and associated records.`);
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      setDeleteTarget(null);
      onFeedback(err instanceof Error ? err.message : 'Could not delete student.', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search student name, ID, or parent..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="clay-input w-full min-h-[42px] pl-10 pr-3 text-sm"
            />
          </div>
          <select
            aria-label="Filter students by class"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="clay-input min-h-[42px] px-3 text-xs"
          >
            <option value="">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="clay-btn clay-btn-indigo min-h-[42px] px-4 text-xs inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>{showCreate ? 'Close Admission Form' : 'New Student Admission'}</span>
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateStudent} className="clay-card p-6 space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Create Student Account & Link Parent
          </h3>
          {!activeAcademicYear && (
            <p role="alert" className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
              First create and set a current academic year in Admin → School Settings → Academic Years.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="st-name" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Student Full Name
              </label>
              <input
                id="st-name"
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="e.g. Kabir Nair"
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-code" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Student ID (Login ID)
              </label>
              <input
                id="st-code"
                type="text"
                value={form.studentCode}
                onChange={(e) => setForm({ ...form, studentCode: e.target.value })}
                placeholder="Enter student ID or leave blank to generate"
                minLength={2}
                maxLength={50}
                autoComplete="off"
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="st-dob" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Date of Birth
              </label>
              <input
                id="st-dob"
                type="date"
                required
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="st-roll" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Roll Number (optional)
              </label>
              <input
                id="st-roll"
                type="number"
                min={1}
                step={1}
                value={form.rollNumber}
                onChange={(e) => setForm({ ...form, rollNumber: e.target.value })}
                placeholder="Auto-assign if blank"
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="st-photo" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Student Photo (optional)
              </label>
              <StudentPhotoUploader
                photoUrl={form.photoUrl || null}
                fullName={form.fullName || 'Student'}
                accent="indigo"
                compact
                onChange={(photoUrl) => setForm((current) => ({ ...current, photoUrl: photoUrl || '' }))}
              />
            </div>
            <div>
              <label htmlFor="st-gender" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Gender
              </label>
              <select
                id="st-gender"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as 'Male' | 'Female' | 'Other' })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-class" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Class
              </label>
              <select
                id="st-class"
                required
                value={selectedFormClass?.id || ''}
                onChange={(e) => {
                  const cid = Number(e.target.value);
                  const cls = classes.find((c) => c.id === cid);
                  setForm({ ...form, classId: cid, sectionId: cls?.sections[0]?.id || 0 });
                }}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="st-section" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Section
              </label>
              <select
                id="st-section"
                required
                value={form.sectionId || selectedFormClass?.sections[0]?.id || ''}
                onChange={(e) => setForm({ ...form, sectionId: Number(e.target.value) })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                {selectedFormClass?.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    Section {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="st-parent" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Parent / Guardian Name
              </label>
              <input
                id="st-parent"
                type="text"
                required
                value={form.parentName}
                onChange={(e) => setForm({ ...form, parentName: e.target.value })}
                placeholder="Enter parent or guardian name"
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-mobile" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Parent Mobile Number (Login ID)
              </label>
              <input
                id="st-mobile"
                type="tel"
                required
                value={form.parentMobile}
                onChange={(e) => setForm({ ...form, parentMobile: e.target.value })}
                placeholder="Enter mobile number"
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="st-parent-pw" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Parent Login Password
              </label>
              <input
                id="st-parent-pw"
                type="password"
                required
                minLength={6}
                value={form.parentPassword}
                onChange={(e) => setForm({ ...form, parentPassword: e.target.value })}
                placeholder="Min 6 characters"
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="st-addr" className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Residential Address
              </label>
              <input
                id="st-addr"
                type="text"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || classes.length === 0 || !activeAcademicYear}
              className="clay-btn clay-btn-indigo px-5 py-2 text-xs inline-flex items-center gap-2"
            >
              {busy && <InlineSpinner className="w-3.5 h-3.5" />}
              {busy ? 'Enrolling...' : 'Create Student & Generate ID'}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No matching students"
          description="Try clearing your search or admit a new student to this class."
        />
      ) : (
        <div className="clay-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-indigo-50/70 dark:bg-slate-800/70 border-b border-indigo-100/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Class & Roll</th>
                  <th className="py-3 px-4">Parent / Contact</th>
                  <th className="py-3 px-4 text-right">Attendance</th>
                  <th className="py-3 px-4 text-right">Pending Fee</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((st) => (
                  <tr key={st.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <Avatar src={st.photoUrl} name={st.fullName} size="sm" />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{st.fullName}</p>
                          <p className="text-xs font-mono text-slate-500">{st.studentCode}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                      {st.className} · Sec {st.sectionName} · #{st.rollNumber}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{st.parentName}</p>
                      <p className="font-mono text-slate-500">{st.parentMobile}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                      {st.attendancePercentage}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {formatInr(st.pendingFee)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={st.status} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProfile(st.id)}
                          className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                        >
                          Profile
                        </button>
                        <button
                          type="button"
                          onClick={() => setIdCardTarget(st)}
                          className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline"
                        >
                          ID Card
                        </button>
                        <button
                          type="button"
                          aria-label={`Edit ${st.fullName}`}
                          onClick={() => openEditStudent(st)}
                          className="clay-btn clay-btn-soft min-h-[32px] min-w-[32px] flex items-center justify-center text-indigo-600 dark:text-indigo-300"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${st.fullName}`}
                          onClick={() => setDeleteTarget(st)}
                          className="clay-btn clay-btn-soft min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-500 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Student Modal */}
      <AnimatedModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        ariaLabel="Edit Student Record"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleUpdateStudent} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Edit Student — {editTarget?.studentCode}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Date of Birth
              </label>
              <input
                type="date"
                required
                value={editForm.dateOfBirth}
                onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Gender
              </label>
              <select
                value={editForm.gender}
                onChange={(e) =>
                  setEditForm({ ...editForm, gender: e.target.value as 'Male' | 'Female' | 'Other' })
                }
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={editForm.status}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    status: e.target.value as 'active' | 'graduated' | 'suspended' | 'withdrawn',
                  })
                }
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="graduated">Graduated</option>
                <option value="withdrawn">Withdrawn</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Class
              </label>
              <select
                value={editForm.classId}
                onChange={(e) => {
                  const cid = Number(e.target.value);
                  const cls = classes.find((c) => c.id === cid);
                  setEditForm({ ...editForm, classId: cid, sectionId: cls?.sections[0]?.id || 0 });
                }}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Section
              </label>
              <select
                value={editForm.sectionId}
                onChange={(e) => setEditForm({ ...editForm, sectionId: Number(e.target.value) })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                {selectedEditClass?.sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    Section {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Parent Name
              </label>
              <input
                type="text"
                value={editForm.parentName}
                onChange={(e) => setEditForm({ ...editForm, parentName: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Parent Mobile (Login ID)
              </label>
              <input
                type="tel"
                value={editForm.parentMobile}
                onChange={(e) => setEditForm({ ...editForm, parentMobile: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Set / Reset Parent Login Password (optional)
              </label>
              <input
                type="password"
                minLength={6}
                placeholder="Leave blank to keep existing password (min 6 chars)"
                value={editForm.parentPassword}
                onChange={(e) => setEditForm({ ...editForm, parentPassword: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Address
              </label>
              <input
                type="text"
                required
                value={editForm.address}
                onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">Blood Group</label>
              <input value={editForm.bloodGroup} onChange={(e) => setEditForm({ ...editForm, bloodGroup: e.target.value })} className="clay-input w-full min-h-[42px] px-3 text-sm" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">Student ID Photo</label>
              <StudentPhotoUploader photoUrl={editForm.photoUrl} fullName={editForm.fullName || editTarget?.fullName || 'Student'} accent="indigo" compact onChange={(photoUrl) => setEditForm((current) => ({ ...current, photoUrl }))} />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="clay-btn clay-btn-indigo px-5 py-2 text-xs inline-flex items-center gap-2"
            >
              {busy && <InlineSpinner className="w-3.5 h-3.5" />}
              Save Changes
            </button>
          </div>
        </form>
      </AnimatedModal>

      <AnimatedModal
        open={Boolean(idCardTarget)}
        onClose={() => setIdCardTarget(null)}
        ariaLabel="Digital Student ID Card"
        maxWidth="max-w-2xl"
      >
        {idCardTarget && (
          <div className="space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Digital ID Card — {idCardTarget.fullName}
            </h3>
            <StudentIdCard
              student={idCardTarget}
              schoolName={school?.name || 'School OS'}
              schoolPhone={school?.phone}
              schoolEmail={school?.email}
              templateUrl={school?.idCardTemplateUrl}
              textOverrides={school?.idCardTextOverrides}
            />
          </div>
        )}
      </AnimatedModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Student Record?"
        description={`Permanently delete ${deleteTarget?.fullName || ''} (${deleteTarget?.studentCode || ''}) along with their attendance, fee invoices, and marks?`}
        confirmLabel="Delete Student"
        destructive
        onConfirm={handleConfirmDeleteStudent}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function AdminFacultySection({
  faculty,
  classes,
  onRefresh,
  onFeedback,
}: {
  faculty: FacultyRow[];
  classes: ClassItem[];
  onRefresh: () => void;
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const defaultClass = classes.find((c) => c.gradeLevel === 10) || classes[0];

  const [form, setForm] = useState({
    fullName: '',
    facultyCode: '',
    email: '',
    phone: '',
    password: '',
    department: 'Sciences',
    qualification: 'M.Sc. Education',
    designation: 'Faculty Teacher',
    photoUrl: '' as string | null,
    isHeadFaculty: false,
    classId: defaultClass?.id || 0,
    sectionId: defaultClass?.sections[0]?.id || 0,
  });

  // Edit / Delete faculty state
  const [editTarget, setEditTarget] = useState<FacultyRow | null>(null);
  const [editForm, setEditForm] = useState({
    fullName: '',
    facultyCode: '',
    email: '',
    phone: '',
    department: '',
    qualification: '',
    designation: '',
    photoUrl: '' as string | null,
    isHeadFaculty: false,
    status: 'active' as 'active' | 'on_leave' | 'inactive',
    newPassword: '',
  });
  const [deleteTarget, setDeleteTarget] = useState<FacultyRow | null>(null);

  const selectedCls = classes.find((c) => c.id === form.classId) || defaultClass;

  async function handleCreateFaculty(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ faculty: { fullName: string; facultyCode: string; email: string } }>('/api/faculty', {
        method: 'POST',
        body: {
          ...form,
          photoUrl: form.photoUrl || null,
          classId: selectedCls?.id,
          sectionId: form.sectionId || selectedCls?.sections[0]?.id,
        },
      });
      onFeedback(
        `Created faculty account ${res.faculty.fullName} — Login ID: ${res.faculty.facultyCode} (${res.faculty.email}).`,
      );
      setShowCreate(false);
      setForm((p) => ({ ...p, fullName: '', facultyCode: '', email: '', phone: '', password: '', photoUrl: null }));
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Unable to add faculty.', true);
    } finally {
      setBusy(false);
    }
  }

  function openEditFaculty(fac: FacultyRow) {
    setEditTarget(fac);
    setEditForm({
      fullName: fac.fullName,
      facultyCode: fac.facultyCode,
      email: fac.email,
      phone: fac.phone,
      department: fac.department,
      qualification: fac.qualification,
      designation: fac.designation,
      photoUrl: fac.photoUrl ?? fac.avatarUrl ?? null,
      isHeadFaculty: fac.isHeadFaculty,
      status: (fac.status as 'active' | 'on_leave' | 'inactive') || 'active',
      newPassword: '',
    });
  }

  async function handleUpdateFaculty(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/faculty/${editTarget.id}`, {
        method: 'PUT',
        body: {
          fullName: editForm.fullName.trim(),
          facultyCode: editForm.facultyCode.trim(),
          email: editForm.email.trim(),
          phone: editForm.phone.trim(),
          department: editForm.department.trim(),
          qualification: editForm.qualification.trim(),
          designation: editForm.designation.trim(),
          photoUrl: editForm.photoUrl,
          isHeadFaculty: editForm.isHeadFaculty,
          status: editForm.status,
          newPassword: editForm.newPassword.trim() || undefined,
        },
      });
      setEditTarget(null);
      onFeedback(
        editForm.newPassword.trim()
          ? `Updated ${editForm.fullName.trim()} and updated Faculty login password.`
          : `Updated faculty member ${editForm.fullName.trim()}.`,
      );
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update faculty.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeleteFaculty() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/faculty/${deleteTarget.id}`, { method: 'DELETE' });
      onFeedback(`Deleted faculty member ${deleteTarget.fullName}.`);
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      setDeleteTarget(null);
      onFeedback(err instanceof Error ? err.message : 'Could not delete faculty.', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold font-display text-slate-900 dark:text-white">
            Faculty Directory
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage teachers, section assignments, and Head Faculty authority
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="clay-btn clay-btn-indigo min-h-[42px] px-4 text-xs inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <UserPlus className="w-4 h-4" />
          <span>{showCreate ? 'Close Form' : 'Add Faculty Member'}</span>
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateFaculty} className="clay-card p-6 space-y-4">
          <div className="clay-emerald p-4">
            <p className="mb-3 text-xs font-extrabold">Faculty ID Card Photo</p>
            <StudentPhotoUploader
              photoUrl={form.photoUrl}
              fullName={form.fullName || 'Faculty Member'}
              accent="indigo"
              compact
              onChange={(photoUrl) => setForm((current) => ({ ...current, photoUrl }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <input
              type="text"
              required
              placeholder="Full Name"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className="clay-input min-h-[42px] px-3 text-sm"
            />
            <input
              type="text"
              placeholder="Faculty ID (login ID; blank to generate)"
              value={form.facultyCode}
              onChange={(e) => setForm({ ...form, facultyCode: e.target.value })}
              aria-label="Faculty ID (login ID)"
              minLength={2}
              maxLength={50}
              autoComplete="off"
              className="clay-input min-h-[42px] px-3 text-sm font-mono"
            />
            <input
              type="email"
              required
              placeholder="Official Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="clay-input min-h-[42px] px-3 text-sm"
            />
            <input
              type="tel"
              required
              placeholder="Phone Number"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="clay-input min-h-[42px] px-3 text-sm font-mono"
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Login Password (min 6 chars)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="clay-input min-h-[42px] px-3 text-sm"
            />
            <input
              type="text"
              required
              placeholder="Department"
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              className="clay-input min-h-[42px] px-3 text-sm"
            />
            <select
              value={selectedCls?.id || ''}
              onChange={(e) => {
                const cid = Number(e.target.value);
                const cls = classes.find((c) => c.id === cid);
                setForm({ ...form, classId: cid, sectionId: cls?.sections[0]?.id || 0 });
              }}
              className="clay-input min-h-[42px] px-3 text-sm"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  Assign {c.name}
                </option>
              ))}
            </select>
            <select
              value={form.sectionId || selectedCls?.sections[0]?.id || ''}
              onChange={(e) => setForm({ ...form, sectionId: Number(e.target.value) })}
              className="clay-input min-h-[42px] px-3 text-sm"
            >
              {selectedCls?.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  Section {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.isHeadFaculty}
                onChange={(e) => setForm({ ...form, isHeadFaculty: e.target.checked })}
              />
              Designate as Head Faculty for assigned section
            </label>
            <button
              type="submit"
              disabled={busy}
              className="clay-btn clay-btn-indigo px-5 py-2.5 text-xs inline-flex items-center gap-2"
            >
              {busy && <InlineSpinner className="w-3.5 h-3.5" />}
              Create Faculty Account
            </button>
          </div>
        </form>
      )}

      {faculty.length === 0 ? (
        <EmptyState
          title="No faculty members yet"
          description="Add a faculty member to assign classes, sections, and classroom attendance."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {faculty.map((fac) => (
            <div key={fac.id} className="clay-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={fac.avatarUrl} name={fac.fullName} size="lg" />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                      {fac.fullName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {fac.designation} · {fac.department}
                    </p>
                    <p className="text-xs font-mono text-slate-500 mt-0.5 truncate">
                      {fac.facultyCode} · {fac.email}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Edit ${fac.fullName}`}
                    onClick={() => openEditFaculty(fac)}
                    className="clay-btn clay-btn-soft min-h-[34px] min-w-[34px] flex items-center justify-center text-indigo-600 dark:text-indigo-300"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${fac.fullName}`}
                    onClick={() => setDeleteTarget(fac)}
                    className="clay-btn clay-btn-soft min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-500 hover:text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <p className="text-slate-500">Attendance</p>
                  <p className="font-mono font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {fac.attendanceRate}%
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Status</p>
                  <div className="mt-0.5">
                    <StatusText status={fac.status} />
                  </div>
                </div>
                <div>
                  <p className="text-slate-500">Authority</p>
                  <p className="font-medium text-slate-900 dark:text-white mt-0.5">
                    {fac.isHeadFaculty ? 'Head Faculty' : 'Subject Faculty'}
                  </p>
                </div>
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-400">
                <span className="font-medium text-slate-800 dark:text-slate-200">Assigned Scope: </span>
                {fac.assignments.length === 0
                  ? 'Unassigned'
                  : fac.assignments
                      .map((a) => `${a.className}-${a.sectionName} (${a.subjectName})`)
                      .join(' · ')}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Faculty Modal */}
      <AnimatedModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        ariaLabel="Edit Faculty Member"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleUpdateFaculty} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Edit Faculty — {editTarget?.facultyCode}
          </h3>
          <div className="clay-emerald p-4">
            <p className="mb-3 text-xs font-extrabold">Faculty ID Card Photo</p>
            <StudentPhotoUploader
              photoUrl={editForm.photoUrl}
              fullName={editForm.fullName || editTarget?.fullName || 'Faculty Member'}
              accent="indigo"
              compact
              onChange={(photoUrl) => setEditForm((current) => ({ ...current, photoUrl }))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Full Name
              </label>
              <input
                type="text"
                required
                value={editForm.fullName}
                onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={editForm.email}
                onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Faculty ID (Login ID)
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={50}
                autoComplete="off"
                value={editForm.facultyCode}
                onChange={(e) => setEditForm({ ...editForm, facultyCode: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Phone
              </label>
              <input
                type="tel"
                required
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Department
              </label>
              <input
                type="text"
                required
                value={editForm.department}
                onChange={(e) => setEditForm({ ...editForm, department: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Designation
              </label>
              <input
                type="text"
                required
                value={editForm.designation}
                onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Qualification
              </label>
              <input
                type="text"
                required
                value={editForm.qualification}
                onChange={(e) => setEditForm({ ...editForm, qualification: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={editForm.status}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    status: e.target.value as 'active' | 'on_leave' | 'inactive',
                  })
                }
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              >
                <option value="active">Active</option>
                <option value="on_leave">On Leave</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={editForm.isHeadFaculty}
                  onChange={(e) => setEditForm({ ...editForm, isHeadFaculty: e.target.checked })}
                />
                Head Faculty
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Set / Reset Login Password (optional)
              </label>
              <input
                type="password"
                minLength={6}
                placeholder="Leave blank to keep existing password (min 6 chars)"
                value={editForm.newPassword}
                onChange={(e) => setEditForm({ ...editForm, newPassword: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="clay-btn clay-btn-indigo px-5 py-2 text-xs inline-flex items-center gap-2"
            >
              {busy && <InlineSpinner className="w-3.5 h-3.5" />}
              Save Changes
            </button>
          </div>
        </form>
      </AnimatedModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete Faculty Member?"
        description={`Permanently delete ${deleteTarget?.fullName || ''} (${deleteTarget?.facultyCode || ''}) and remove their section assignments?`}
        confirmLabel="Delete Faculty"
        destructive
        onConfirm={handleConfirmDeleteFaculty}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
