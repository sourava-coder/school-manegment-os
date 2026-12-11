import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import type {
  ClassItem,
  ClassSectionItem,
  ClassSubjectItem,
  ExaminationItem,
  FacultyRow,
  StudentRow,
} from '../../types/school';
import { ConfirmModal, EmptyState, StatusText } from '../shared/UiPrimitives';
import { AnimatedModal, InlineSpinner } from '../shared/MotionAndLoaders';

export function AdminClassesSection({
  classes,
  faculty,
  onRefresh,
  onFeedback,
}: {
  classes: ClassItem[];
  faculty: FacultyRow[];
  onRefresh: () => void;
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [selectedClassId, setSelectedClassId] = useState<number>(
    classes.find((c) => c.gradeLevel === 10)?.id || classes[0]?.id || 0,
  );
  const [newSectionName, setNewSectionName] = useState('');
  const [newRoom, setNewRoom] = useState('');
  const [headFacultyId, setHeadFacultyId] = useState('');
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectCode, setNewSubjectCode] = useState('');
  const [busy, setBusy] = useState(false);

  // Add/Edit Class state
  const [showAddClass, setShowAddClass] = useState(false);
  const [addClassForm, setAddClassForm] = useState({ name: '', gradeLevel: '1', description: '' });
  const [editClassTarget, setEditClassTarget] = useState<ClassItem | null>(null);
  const [editClassForm, setEditClassForm] = useState({ name: '', description: '' });

  // Edit Section state
  const [editSectionTarget, setEditSectionTarget] = useState<ClassSectionItem | null>(null);
  const [editSectionForm, setEditSectionForm] = useState({
    name: '',
    roomNumber: '',
    capacity: '35',
    headFacultyId: '',
  });

  // Edit Subject state
  const [editSubjectTarget, setEditSubjectTarget] = useState<ClassSubjectItem | null>(null);
  const [editSubjectForm, setEditSubjectForm] = useState({ name: '', code: '', credits: '3' });

  // Unified Confirm Delete target
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'class' | 'section' | 'subject';
    id: number;
    classId?: number;
    label: string;
  } | null>(null);

  const activeClass = classes.find((c) => c.id === selectedClassId) || classes[0];

  async function handleAddClass(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiFetch<{ class: { id: number; name: string } }>('/api/classes', {
        method: 'POST',
        body: {
          name: addClassForm.name.trim(),
          gradeLevel: Number(addClassForm.gradeLevel),
          description: addClassForm.description.trim() || undefined,
        },
      });
      setShowAddClass(false);
      setAddClassForm({ name: '', gradeLevel: '1', description: '' });
      setSelectedClassId(res.class.id);
      onFeedback(`Created ${res.class.name}.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to create class.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateClass(e: React.FormEvent) {
    e.preventDefault();
    if (!editClassTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/classes/${editClassTarget.id}`, {
        method: 'PUT',
        body: {
          name: editClassForm.name.trim(),
          description: editClassForm.description.trim() || null,
        },
      });
      setEditClassTarget(null);
      onFeedback('Class details updated.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update class.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSection(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClass || !newSectionName.trim()) return;
    setBusy(true);
    try {
      await apiFetch('/api/sections', {
        method: 'POST',
        body: {
          classId: activeClass.id,
          name: newSectionName.trim(),
          roomNumber: newRoom.trim() || undefined,
          headFacultyId: headFacultyId ? Number(headFacultyId) : null,
        },
      });
      setNewSectionName('');
      setNewRoom('');
      setHeadFacultyId('');
      onFeedback(`Added Section ${newSectionName.toUpperCase()} to ${activeClass.name}.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to create section.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateSection(e: React.FormEvent) {
    e.preventDefault();
    if (!editSectionTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/sections/${editSectionTarget.id}`, {
        method: 'PUT',
        body: {
          name: editSectionForm.name.trim().toUpperCase(),
          roomNumber: editSectionForm.roomNumber.trim() || null,
          capacity: Number(editSectionForm.capacity) || 35,
          headFacultyId: editSectionForm.headFacultyId ? Number(editSectionForm.headFacultyId) : null,
        },
      });
      setEditSectionTarget(null);
      onFeedback('Section updated.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update section.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignHead(sectionId: number, facultyIdStr: string) {
    try {
      await apiFetch(`/api/sections/${sectionId}`, {
        method: 'PUT',
        body: { headFacultyId: facultyIdStr ? Number(facultyIdStr) : null },
      });
      onFeedback('Head Faculty assignment updated.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not assign Head Faculty.', true);
    }
  }

  async function handleAddSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!activeClass || !newSubjectName.trim() || !newSubjectCode.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/api/classes/${activeClass.id}/subjects`, {
        method: 'POST',
        body: { name: newSubjectName.trim(), code: newSubjectCode.trim(), credits: 3 },
      });
      setNewSubjectName('');
      setNewSubjectCode('');
      onFeedback(`Added subject ${newSubjectName} to ${activeClass.name}.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to add subject.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!editSubjectTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/classes/${editSubjectTarget.classId}/subjects/${editSubjectTarget.id}`, {
        method: 'PUT',
        body: {
          name: editSubjectForm.name.trim(),
          code: editSubjectForm.code.trim().toUpperCase(),
          credits: Number(editSubjectForm.credits) || 3,
        },
      });
      setEditSubjectTarget(null);
      onFeedback('Subject updated.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update subject.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      if (deleteTarget.kind === 'class') {
        await apiFetch(`/api/classes/${deleteTarget.id}`, { method: 'DELETE' });
        onFeedback(`Deleted ${deleteTarget.label}.`);
      } else if (deleteTarget.kind === 'section') {
        await apiFetch(`/api/sections/${deleteTarget.id}`, { method: 'DELETE' });
        onFeedback(`Deleted Section ${deleteTarget.label}.`);
      } else if (deleteTarget.kind === 'subject' && deleteTarget.classId) {
        await apiFetch(`/api/classes/${deleteTarget.classId}/subjects/${deleteTarget.id}`, {
          method: 'DELETE',
        });
        onFeedback(`Deleted subject ${deleteTarget.label}.`);
      }
      setDeleteTarget(null);
      onRefresh();
    } catch (err) {
      setDeleteTarget(null);
      onFeedback(err instanceof Error ? err.message : 'Delete failed.', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Class Selector Bar + Add Class */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {classes.map((cls) => (
            <button
              key={cls.id}
              type="button"
              onClick={() => setSelectedClassId(cls.id)}
              className={`clay-btn min-h-[40px] px-3.5 text-xs font-bold whitespace-nowrap shrink-0 ${
                activeClass?.id === cls.id
                  ? 'clay-btn-indigo text-white'
                  : 'clay-btn-soft text-slate-700 dark:text-slate-200'
              }`}
            >
              {cls.name} ({cls.sections.length})
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            const nextLevel = Math.min(12, Math.max(1, (classes[classes.length - 1]?.gradeLevel || 0) + 1));
            setAddClassForm({ name: `Class ${nextLevel}`, gradeLevel: String(nextLevel), description: '' });
            setShowAddClass(true);
          }}
          className="clay-btn clay-btn-indigo min-h-[40px] px-4 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Class
        </button>
      </div>

      {!activeClass ? (
        <EmptyState
          title="No classes configured yet"
          description="Create your first class (Classes 1 to 12) to start adding sections, subjects, and students."
          actionLabel="Add First Class"
          onAction={() => {
            setAddClassForm({ name: 'Class 1', gradeLevel: '1', description: 'Primary Division' });
            setShowAddClass(true);
          }}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Sections Table + Add Section */}
          <div className="lg:col-span-7 space-y-6">
            <div className="clay-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-indigo-100/80 dark:border-slate-700/60">
                <div>
                  <h2 className="text-lg font-extrabold font-display text-slate-900 dark:text-white">
                    {activeClass.name} — Sections & Head Faculty
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeClass.description || `Grade Level ${activeClass.gradeLevel}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Edit ${activeClass.name}`}
                    onClick={() => {
                      setEditClassTarget(activeClass);
                      setEditClassForm({
                        name: activeClass.name,
                        description: activeClass.description || '',
                      });
                    }}
                    className="clay-btn clay-btn-soft min-h-[36px] px-3 text-xs font-bold text-indigo-700 dark:text-indigo-300 inline-flex items-center gap-1.5"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Class
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${activeClass.name}`}
                    onClick={() =>
                      setDeleteTarget({
                        kind: 'class',
                        id: activeClass.id,
                        label: activeClass.name,
                      })
                    }
                    className="clay-btn clay-btn-soft min-h-[36px] px-3 text-xs font-bold text-rose-600 dark:text-rose-300 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 mt-4">
                {activeClass.sections.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No sections yet. Add Section A below.</p>
                ) : (
                  activeClass.sections.map((sec) => (
                    <div
                      key={sec.id}
                      className="p-3.5 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          Section {sec.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          Room {sec.roomNumber || 'TBA'} · {sec.studentCount}/{sec.capacity} students
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Head Faculty for ${activeClass.name} Section ${sec.name}`}
                          value={sec.headFacultyId ?? ''}
                          onChange={(e) => handleAssignHead(sec.id, e.target.value)}
                          className="clay-input min-h-[38px] px-3 text-xs text-slate-800 dark:text-slate-200"
                        >
                          <option value="">Assign Head Faculty...</option>
                          {faculty.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.fullName} ({f.facultyCode})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          aria-label={`Edit Section ${sec.name}`}
                          onClick={() => {
                            setEditSectionTarget(sec);
                            setEditSectionForm({
                              name: sec.name,
                              roomNumber: sec.roomNumber || '',
                              capacity: String(sec.capacity || 35),
                              headFacultyId: sec.headFacultyId ? String(sec.headFacultyId) : '',
                            });
                          }}
                          className="clay-btn clay-btn-soft min-h-[38px] min-w-[38px] flex items-center justify-center text-indigo-600 dark:text-indigo-300"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete Section ${sec.name}`}
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'section',
                              id: sec.id,
                              label: `${activeClass.name} - ${sec.name}`,
                            })
                          }
                          className="clay-btn clay-btn-soft min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleAddSection}
                className="mt-5 pt-5 border-t border-indigo-100/80 dark:border-slate-700/60 grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="Section (e.g. D)"
                  value={newSectionName}
                  onChange={(e) => setNewSectionName(e.target.value)}
                  className="clay-input min-h-[42px] px-3 text-xs"
                />
                <input
                  type="text"
                  placeholder="Room (e.g. 1004)"
                  value={newRoom}
                  onChange={(e) => setNewRoom(e.target.value)}
                  className="clay-input min-h-[42px] px-3 text-xs"
                />
                <select
                  value={headFacultyId}
                  onChange={(e) => setHeadFacultyId(e.target.value)}
                  className="clay-input min-h-[42px] px-3 text-xs"
                >
                  <option value="">Head Faculty (optional)</option>
                  {faculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fullName}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="clay-btn clay-btn-indigo min-h-[42px] px-4 text-xs inline-flex items-center justify-center gap-1.5"
                >
                  {busy ? <InlineSpinner className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  Add Section
                </button>
              </form>
            </div>
          </div>

          {/* Class Subjects Panel */}
          <div className="lg:col-span-5">
            <div className="clay-violet p-6">
              <div className="flex items-center gap-2 pb-4 border-b border-violet-200/70 dark:border-slate-700/60">
                <BookOpen className="w-4 h-4 text-violet-700 dark:text-violet-300" />
                <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
                  {activeClass.name} Subjects
                </h3>
              </div>

              {activeClass.subjects.length === 0 ? (
                <p className="py-6 text-xs text-slate-500">No subjects assigned yet.</p>
              ) : (
                <div className="space-y-2 mt-4">
                  {activeClass.subjects.map((sub) => (
                    <div
                      key={sub.id}
                      className="clay-card px-4 py-2.5 flex items-center justify-between gap-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {sub.name}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {sub.code} · {sub.credits} cr
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          aria-label={`Edit subject ${sub.name}`}
                          onClick={() => {
                            setEditSubjectTarget(sub);
                            setEditSubjectForm({
                              name: sub.name,
                              code: sub.code,
                              credits: String(sub.credits),
                            });
                          }}
                          className="clay-btn clay-btn-soft min-h-[32px] min-w-[32px] flex items-center justify-center text-indigo-600 dark:text-indigo-300"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete subject ${sub.name}`}
                          onClick={() =>
                            setDeleteTarget({
                              kind: 'subject',
                              id: sub.id,
                              classId: activeClass.id,
                              label: sub.name,
                            })
                          }
                          className="clay-btn clay-btn-soft min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-500 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleAddSubject}
                className="mt-5 pt-4 border-t border-violet-200/70 dark:border-slate-700/60 space-y-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Subject Name"
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    className="clay-input min-h-[42px] px-3 text-xs"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Code (e.g. BIO-10)"
                    value={newSubjectCode}
                    onChange={(e) => setNewSubjectCode(e.target.value)}
                    className="clay-input min-h-[42px] px-3 text-xs font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="clay-btn clay-btn-indigo w-full min-h-[42px] text-xs inline-flex items-center justify-center gap-2"
                >
                  {busy && <InlineSpinner className="w-3.5 h-3.5" />}
                  Assign Subject to {activeClass.name}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Add Class Modal */}
      <AnimatedModal open={showAddClass} onClose={() => setShowAddClass(false)} ariaLabel="Add New Class">
        <form onSubmit={handleAddClass} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Add New Class
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Class Name
              </label>
              <input
                type="text"
                required
                value={addClassForm.name}
                onChange={(e) => setAddClassForm({ ...addClassForm, name: e.target.value })}
                placeholder="e.g. Class 10"
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Grade Level (1–12)
              </label>
              <input
                type="number"
                required
                min={1}
                max={12}
                value={addClassForm.gradeLevel}
                onChange={(e) => setAddClassForm({ ...addClassForm, gradeLevel: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Description (optional)
              </label>
              <input
                type="text"
                value={addClassForm.description}
                onChange={(e) => setAddClassForm({ ...addClassForm, description: e.target.value })}
                placeholder="e.g. Secondary Division"
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddClass(false)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2 text-xs">
              Create Class
            </button>
          </div>
        </form>
      </AnimatedModal>

      {/* Edit Class Modal */}
      <AnimatedModal
        open={Boolean(editClassTarget)}
        onClose={() => setEditClassTarget(null)}
        ariaLabel="Edit Class"
      >
        <form onSubmit={handleUpdateClass} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Edit Class
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Class Name
              </label>
              <input
                type="text"
                required
                value={editClassForm.name}
                onChange={(e) => setEditClassForm({ ...editClassForm, name: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Description
              </label>
              <input
                type="text"
                value={editClassForm.description}
                onChange={(e) => setEditClassForm({ ...editClassForm, description: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditClassTarget(null)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2 text-xs">
              Save Changes
            </button>
          </div>
        </form>
      </AnimatedModal>

      {/* Edit Section Modal */}
      <AnimatedModal
        open={Boolean(editSectionTarget)}
        onClose={() => setEditSectionTarget(null)}
        ariaLabel="Edit Section"
      >
        <form onSubmit={handleUpdateSection} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Edit Section
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Section Name
              </label>
              <input
                type="text"
                required
                maxLength={6}
                value={editSectionForm.name}
                onChange={(e) => setEditSectionForm({ ...editSectionForm, name: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Room Number
              </label>
              <input
                type="text"
                value={editSectionForm.roomNumber}
                onChange={(e) => setEditSectionForm({ ...editSectionForm, roomNumber: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Capacity
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={editSectionForm.capacity}
                onChange={(e) => setEditSectionForm({ ...editSectionForm, capacity: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Head Faculty
              </label>
              <select
                value={editSectionForm.headFacultyId}
                onChange={(e) => setEditSectionForm({ ...editSectionForm, headFacultyId: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-xs"
              >
                <option value="">Unassigned</option>
                {faculty.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditSectionTarget(null)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2 text-xs">
              Save Section
            </button>
          </div>
        </form>
      </AnimatedModal>

      {/* Edit Subject Modal */}
      <AnimatedModal
        open={Boolean(editSubjectTarget)}
        onClose={() => setEditSubjectTarget(null)}
        ariaLabel="Edit Subject"
      >
        <form onSubmit={handleUpdateSubject} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Edit Subject
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Subject Name
              </label>
              <input
                type="text"
                required
                value={editSubjectForm.name}
                onChange={(e) => setEditSubjectForm({ ...editSubjectForm, name: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Code
                </label>
                <input
                  type="text"
                  required
                  value={editSubjectForm.code}
                  onChange={(e) => setEditSubjectForm({ ...editSubjectForm, code: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Credits
                </label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={editSubjectForm.credits}
                  onChange={(e) => setEditSubjectForm({ ...editSubjectForm, credits: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3 text-sm font-mono"
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditSubjectTarget(null)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2 text-xs">
              Save Subject
            </button>
          </div>
        </form>
      </AnimatedModal>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.kind === 'class' ? 'Class' : deleteTarget?.kind === 'section' ? 'Section' : 'Subject'}?`}
        description={`Are you sure you want to permanently delete "${deleteTarget?.label || ''}"?`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function AdminExaminationsSection({
  examinations,
  classes,
  students,
  onRefresh,
  onFeedback,
}: {
  examinations: ExaminationItem[];
  classes: ClassItem[];
  students: StudentRow[];
  onRefresh: () => void;
  onFeedback: (msg: string, isError?: boolean) => void;
}) {
  const [name, setName] = useState('');
  const [term, setTerm] = useState('Term 2');
  const [classId, setClassId] = useState<number>(
    classes.find((c) => c.gradeLevel === 10)?.id || classes[0]?.id || 0,
  );
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedExamId, setSelectedExamId] = useState<number>(examinations[0]?.id || 0);
  const [selectedSubjectId, setSelectedSubjectId] = useState<number>(0);
  const [marksDraft, setMarksDraft] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);

  // Edit / Delete Exam state
  const [editExamTarget, setEditExamTarget] = useState<ExaminationItem | null>(null);
  const [editExamForm, setEditExamForm] = useState({ name: '', term: '', startDate: '', endDate: '' });
  const [deleteExamTarget, setDeleteExamTarget] = useState<ExaminationItem | null>(null);

  const selectedClass = classes.find((c) => c.id === classId) || classes[0];
  const activeExam = examinations.find((e) => e.id === selectedExamId) || examinations[0];
  const examClassStudents = activeExam
    ? students.filter((s) => s.classId === activeExam.classId)
    : [];

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClass || selectedClass.subjects.length === 0) {
      onFeedback('Add at least one subject to the selected class first.', true);
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/api/examinations', {
        method: 'POST',
        body: {
          classId: selectedClass.id,
          name: name.trim(),
          term,
          startDate,
          endDate,
          subjectIds: selectedClass.subjects.map((s) => s.id),
          maxMarks: 100,
        },
      });
      setName('');
      onFeedback(`Created examination "${name}".`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to create exam.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateExam(e: React.FormEvent) {
    e.preventDefault();
    if (!editExamTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/examinations/${editExamTarget.id}`, {
        method: 'PUT',
        body: {
          name: editExamForm.name.trim(),
          term: editExamForm.term.trim(),
          startDate: editExamForm.startDate,
          endDate: editExamForm.endDate,
        },
      });
      setEditExamTarget(null);
      onFeedback('Examination updated.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to update exam.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDeleteExam() {
    if (!deleteExamTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/examinations/${deleteExamTarget.id}`, { method: 'DELETE' });
      onFeedback(`Deleted examination "${deleteExamTarget.name}".`);
      setDeleteExamTarget(null);
      onRefresh();
    } catch (err) {
      setDeleteExamTarget(null);
      onFeedback(err instanceof Error ? err.message : 'Could not delete examination.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveMarks(e: React.FormEvent) {
    e.preventDefault();
    if (!activeExam) return;
    const subjId = selectedSubjectId || activeExam.subjects[0]?.subjectId;
    if (!subjId) return;

    const entries = examClassStudents
      .filter((st) => marksDraft[st.id] !== undefined && marksDraft[st.id] !== '')
      .map((st) => ({ studentId: st.id, marksObtained: Number(marksDraft[st.id]) }));

    if (entries.length === 0) {
      onFeedback('Enter marks for at least one student.', true);
      return;
    }

    setBusy(true);
    try {
      await apiFetch(`/api/examinations/${activeExam.id}/marks`, {
        method: 'POST',
        body: { subjectId: subjId, entries },
      });
      onFeedback('Marks saved and student report cards recalculated.');
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Could not save marks.', true);
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishExam(examId: number) {
    setBusy(true);
    try {
      const res = await apiFetch<{ notifiedStudents: number }>(`/api/examinations/${examId}/publish`, {
        method: 'POST',
      });
      onFeedback(`Results published! ${res.notifiedStudents} parent report card alerts dispatched.`);
      onRefresh();
    } catch (err) {
      onFeedback(err instanceof Error ? err.message : 'Failed to publish exam.', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Create Examination Form */}
      <form onSubmit={handleCreateExam} className="clay-card p-6 space-y-4">
        <h2 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
          Create Examination
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            required
            placeholder="Exam Title (e.g. Final Assessment)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="clay-input min-h-[42px] px-3.5 text-xs lg:col-span-2"
          />
          <select
            value={selectedClass?.id || ''}
            onChange={(e) => setClassId(Number(e.target.value))}
            className="clay-input min-h-[42px] px-3 text-xs"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.subjects.length} subjects)
              </option>
            ))}
          </select>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="clay-input min-h-[42px] px-3 text-xs font-mono"
          />
          <button
            type="submit"
            disabled={busy || classes.length === 0}
            className="clay-btn clay-btn-indigo min-h-[42px] px-4 text-xs inline-flex items-center justify-center gap-1.5"
          >
            {busy && <InlineSpinner className="w-3.5 h-3.5" />}
            Create Exam
          </button>
        </div>
      </form>

      {/* Examinations List & Marks Entry */}
      {examinations.length === 0 ? (
        <EmptyState title="No examinations yet" description="Create an examination above to start grading." />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            {examinations.map((ex) => (
              <div
                key={ex.id}
                className={`p-5 transition-colors duration-150 ${activeExam?.id === ex.id ? 'clay-indigo' : 'clay-card'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExamId(ex.id);
                      setSelectedSubjectId(ex.subjects[0]?.subjectId || 0);
                    }}
                    className="text-left min-w-0"
                  >
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">{ex.name}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {ex.className} · {ex.term} · {ex.startDate} to {ex.endDate}
                    </p>
                  </button>
                  <StatusText status={ex.isPublished ? 'published' : 'pending'} />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {ex.reportCards.length} report cards
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={`Edit ${ex.name}`}
                      onClick={() => {
                        setEditExamTarget(ex);
                        setEditExamForm({
                          name: ex.name,
                          term: ex.term,
                          startDate: ex.startDate,
                          endDate: ex.endDate,
                        });
                      }}
                      className="clay-btn clay-btn-soft min-h-[34px] min-w-[34px] flex items-center justify-center text-indigo-600 dark:text-indigo-300"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${ex.name}`}
                      onClick={() => setDeleteExamTarget(ex)}
                      className="clay-btn clay-btn-soft min-h-[34px] min-w-[34px] flex items-center justify-center text-slate-500 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    {!ex.isPublished && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handlePublishExam(ex.id)}
                        className="clay-btn clay-btn-emerald px-3 py-1.5 text-xs inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Publish
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {activeExam && (
            <div className="lg:col-span-7 space-y-6">
              <form onSubmit={handleSaveMarks} className="clay-card p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
                      Enter Marks — {activeExam.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Auto-computes grades, GPA, and section rank
                    </p>
                  </div>
                  <select
                    value={selectedSubjectId || activeExam.subjects[0]?.subjectId || 0}
                    onChange={(e) => setSelectedSubjectId(Number(e.target.value))}
                    className="clay-input min-h-[40px] px-3 text-xs"
                  >
                    {activeExam.subjects.map((sub) => (
                      <option key={sub.subjectId} value={sub.subjectId}>
                        {sub.subjectName} (Max {sub.maxMarks})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  {examClassStudents.map((st) => (
                    <div
                      key={st.id}
                      className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/60 flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{st.fullName}</p>
                        <p className="text-xs font-mono text-slate-500">
                          {st.studentCode} · Sec {st.sectionName}
                        </p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        placeholder="0–100"
                        value={marksDraft[st.id] ?? ''}
                        onChange={(e) => setMarksDraft((prev) => ({ ...prev, [st.id]: e.target.value }))}
                        className="clay-input w-24 min-h-[40px] px-3 text-sm font-mono tabular-nums text-right"
                      />
                    </div>
                  ))}
                </div>

                <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2.5 text-xs">
                  Save Marks & Recalculate
                </button>
              </form>

              {activeExam.reportCards.length > 0 && (
                <div className="clay-card p-6">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white mb-3">
                    Computed Report Cards
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <tr>
                          <th className="py-2 pr-4">Rank</th>
                          <th className="py-2 pr-4">Student</th>
                          <th className="py-2 pr-4 text-right">Score</th>
                          <th className="py-2 pr-4 text-right">Percent</th>
                          <th className="py-2 text-right">Grade / GPA</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeExam.reportCards.map((rc) => (
                          <tr key={rc.id}>
                            <td className="py-2.5 pr-4 font-mono tabular-nums font-semibold">
                              #{rc.rankInSection ?? '-'}
                            </td>
                            <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">
                              {rc.studentName}
                            </td>
                            <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                              {Number(rc.totalObtained)}/{rc.totalMax}
                            </td>
                            <td className="py-2.5 pr-4 text-right font-mono tabular-nums">
                              {rc.percentage}%
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums font-semibold">
                              {rc.overallGrade} · {rc.gpa}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Edit Exam Modal */}
      <AnimatedModal
        open={Boolean(editExamTarget)}
        onClose={() => setEditExamTarget(null)}
        ariaLabel="Edit Examination"
      >
        <form onSubmit={handleUpdateExam} className="space-y-4">
          <h3 className="text-base font-extrabold font-display text-slate-900 dark:text-white">
            Edit Examination
          </h3>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Examination Name
              </label>
              <input
                type="text"
                required
                value={editExamForm.name}
                onChange={(e) => setEditExamForm({ ...editExamForm, name: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                Term
              </label>
              <input
                type="text"
                required
                value={editExamForm.term}
                onChange={(e) => setEditExamForm({ ...editExamForm, term: e.target.value })}
                className="clay-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  value={editExamForm.startDate}
                  onChange={(e) => setEditExamForm({ ...editExamForm, startDate: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                  End Date
                </label>
                <input
                  type="date"
                  required
                  value={editExamForm.endDate}
                  onChange={(e) => setEditExamForm({ ...editExamForm, endDate: e.target.value })}
                  className="clay-input w-full min-h-[42px] px-3 text-xs font-mono"
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditExamTarget(null)}
              className="clay-btn clay-btn-soft px-4 py-2 text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="clay-btn clay-btn-indigo px-5 py-2 text-xs">
              Save Examination
            </button>
          </div>
        </form>
      </AnimatedModal>

      <ConfirmModal
        open={Boolean(deleteExamTarget)}
        title="Delete Examination?"
        description={`Delete "${deleteExamTarget?.name || ''}" along with its marks and report cards?`}
        confirmLabel="Delete Examination"
        destructive
        onConfirm={handleConfirmDeleteExam}
        onCancel={() => setDeleteExamTarget(null)}
      />
    </div>
  );
}
