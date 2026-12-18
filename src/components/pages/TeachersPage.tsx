import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { KeyRound, Link2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { Modal } from '../ui/Modal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import type { ClassItem, TeacherItem } from '../../types/index.ts';

export function TeachersPage() {
  const { showToast } = useToast();
  const [teachers, setTeachers] = useState<TeacherItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TeacherItem | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [designation, setDesignation] = useState('Assistant Professor');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);

  // Assignment modal
  const [assignTeacher, setAssignTeacher] = useState<TeacherItem | null>(null);
  const [aClassId, setAClassId] = useState('');
  const [aSectionId, setASectionId] = useState('');
  const [aSubjectId, setASubjectId] = useState('');
  const [aCanMark, setACanMark] = useState(true);

  // Password reset modal
  const [resetTarget, setResetTarget] = useState<TeacherItem | null>(null);
  const [newPassword, setNewPassword] = useState('');

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<TeacherItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tRes, cRes] = await Promise.all([
        apiRequest<{ teachers: TeacherItem[] }>('/api/teachers'),
        apiRequest<{ classes: ClassItem[] }>('/api/classes'),
      ]);
      setTeachers(tRes.teachers);
      setClasses(cRes.classes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load teachers.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setFullName('');
    setEmail('');
    setEmployeeId('');
    setDepartment('Computer Science');
    setDesignation('Assistant Professor');
    setPhone('');
    setPassword('');
    setModalOpen(true);
  };

  const openEdit = (t: TeacherItem) => {
    setEditing(t);
    setFullName(t.fullName);
    setEmail(t.email);
    setEmployeeId(t.employeeId);
    setDepartment(t.department);
    setDesignation(t.designation);
    setPhone(t.phone || '');
    setPassword('');
    setModalOpen(true);
  };

  const openAssign = (t: TeacherItem) => {
    setAssignTeacher(t);
    const first = classes[0];
    setAClassId(first ? String(first.id) : '');
    setASectionId(first?.sections[0] ? String(first.sections[0].id) : '');
    setASubjectId(first?.subjects[0] ? String(first.subjects[0].id) : '');
    setACanMark(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiRequest(`/api/teachers/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify({ fullName, employeeId, department, designation, phone }),
        });
        showToast('Teacher updated.', 'success');
      } else {
        await apiRequest('/api/teachers', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, employeeId, department, designation, phone, password: password || undefined }),
        });
        showToast('Teacher created.', 'success');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save teacher.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAssignment = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignTeacher || !aClassId || !aSectionId || !aSubjectId) return;
    try {
      await apiRequest('/api/assignments', {
        method: 'POST',
        body: JSON.stringify({
          teacherId: assignTeacher.id,
          classId: Number(aClassId),
          sectionId: Number(aSectionId),
          subjectId: Number(aSubjectId),
          canMarkAttendance: aCanMark,
        }),
      });
      showToast('Class & subject assigned.', 'success');
      setAssignTeacher(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to assign.', 'error');
    }
  };

  const handleRemoveAssignment = async (id: number) => {
    try {
      await apiRequest(`/api/assignments/${id}`, { method: 'DELETE' });
      showToast('Assignment removed.', 'info');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove assignment.', 'error');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/users/${resetTarget.userId}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      showToast(res.message, 'success');
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Password reset failed.', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/teachers/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Teacher removed.', 'info');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete teacher.', 'error');
    }
  };

  const selectedAssignClass = classes.find((c) => String(c.id) === aClassId);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Manage faculty accounts, class assignments, and attendance permissions.
        </p>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:from-blue-500 hover:to-violet-500 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Teacher
        </button>
      </div>

      {loading ? (
        <div className="p-10 text-center text-sm text-slate-400">Loading teachers...</div>
      ) : teachers.length === 0 ? (
        <div className="rounded-2xl glass-panel p-12 text-center text-sm text-slate-500">
          No faculty members added yet. Click &ldquo;Add Teacher&rdquo; to create one.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {teachers.map((t) => (
            <div key={t.id} className="rounded-2xl glass-panel card-3d p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={t.avatarUrl} name={t.fullName} size="md" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{t.fullName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {t.employeeId} · {t.designation}
                    </div>
                    <div className="text-xs text-slate-400 truncate">{t.email}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button type="button" onClick={() => openAssign(t)} title="Assign Class & Subject" className="p-1.5 rounded-lg text-slate-500 hover:text-violet-600 hover:bg-violet-500/10">
                    <Link2 className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => setResetTarget(t)} title="Reset Password" className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-500/10">
                    <KeyRound className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => openEdit(t)} title="Edit" className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-500/10">
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button type="button" onClick={() => setDeleteTarget(t)} title="Delete" className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/10">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                <span>Department: {t.department}</span>
                <span className="font-mono tabular-nums">{t.attendanceMarkedCount} records marked</span>
              </div>

              <div className="space-y-1.5">
                {t.assignments.length === 0 ? (
                  <p className="text-xs text-slate-400">No class assignments yet.</p>
                ) : (
                  t.assignments.map((a) => (
                    <div key={a.id} className="flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg bg-slate-100/80 dark:bg-slate-900/60">
                      <span className="truncate">
                        {a.subjectCode} · {a.className} (Sec {a.sectionName})
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAssignment(a.id)}
                        aria-label="Remove assignment"
                        className="text-slate-400 hover:text-rose-500 shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add/Edit Teacher Modal */}
      <Modal open={modalOpen} title={editing ? 'Edit Teacher' : 'Add New Teacher'} onClose={() => setModalOpen(false)} size="md">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium mb-1">Full Name</label>
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <input type="email" required disabled={Boolean(editing)} value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 disabled:opacity-60" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Employee ID</label>
              <input required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} placeholder="FAC-104" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input required value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Designation</label>
              <input required value={designation} onChange={(e) => setDesignation(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            {!editing && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Initial Login Password (optional, min 8 chars)</label>
                <input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank if faculty signs in with Google" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
              </div>
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Teacher'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Assign Class Modal */}
      <Modal open={Boolean(assignTeacher)} title="Assign Class & Subject" subtitle={assignTeacher?.fullName} onClose={() => setAssignTeacher(null)} size="sm">
        <form onSubmit={handleAddAssignment} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Class</label>
            <select
              value={aClassId}
              onChange={(e) => {
                const v = e.target.value;
                setAClassId(v);
                const cls = classes.find((c) => String(c.id) === v);
                setASectionId(cls?.sections[0] ? String(cls.sections[0].id) : '');
                setASubjectId(cls?.subjects[0] ? String(cls.subjects[0].id) : '');
              }}
              className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Section</label>
            <select value={aSectionId} onChange={(e) => setASectionId(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              {(selectedAssignClass?.sections || []).map((s) => <option key={s.id} value={String(s.id)}>Section {s.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Subject</label>
            <select value={aSubjectId} onChange={(e) => setASubjectId(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              {(selectedAssignClass?.subjects || []).map((s) => <option key={s.id} value={String(s.id)}>{s.code} — {s.name}</option>)}
            </select>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={aCanMark} onChange={(e) => setACanMark(e.target.checked)} className="rounded" />
            Allow attendance marking & QR scanning
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignTeacher(null)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Assign</button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal open={Boolean(resetTarget)} title="Reset Faculty Password" subtitle={resetTarget?.email} onClose={() => setResetTarget(null)} size="sm">
        <form onSubmit={handleResetPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">New Password (min 8 chars)</label>
            <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResetTarget(null)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl text-sm font-semibold bg-amber-600 text-white hover:bg-amber-700">Reset Password</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete teacher profile?"
        message={`This deletes ${deleteTarget?.fullName || 'this teacher'} and removes their class assignments.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
