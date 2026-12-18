import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { BookOpen, Layers, Plus, Trash2, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { Modal } from '../ui/Modal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import type { ClassItem, SubjectItem, UserRole } from '../../types/index.ts';

export function AcademicsPage({
  mode,
  role,
}: {
  mode: 'classes' | 'subjects';
  role: UserRole;
}) {
  const { showToast } = useToast();
  const isAdmin = role === 'super_admin' || role === 'admin';

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Class modal
  const [clsOpen, setClsOpen] = useState(false);
  const [clsName, setClsName] = useState('');
  const [clsCode, setClsCode] = useState('');
  const [clsDept, setClsDept] = useState('Computer Science');
  const [clsYear, setClsYear] = useState('2026-2027');
  const [clsDesc, setClsDesc] = useState('');

  // Section modal
  const [secClass, setSecClass] = useState<ClassItem | null>(null);
  const [secName, setSecName] = useState('');
  const [secRoom, setSecRoom] = useState('');
  const [secCap, setSecCap] = useState(40);

  // Subject modal
  const [subOpen, setSubOpen] = useState(false);
  const [subClassId, setSubClassId] = useState('');
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subDept, setSubDept] = useState('Computer Science');
  const [subCredits, setSubCredits] = useState(3);

  const [deleteClass, setDeleteClass] = useState<ClassItem | null>(null);
  const [deleteSubject, setDeleteSubject] = useState<SubjectItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        apiRequest<{ classes: ClassItem[] }>('/api/classes'),
        apiRequest<{ subjects: SubjectItem[] }>('/api/subjects'),
      ]);
      setClasses(cRes.classes);
      setSubjects(sRes.subjects);
      if (cRes.classes[0] && !subClassId) setSubClassId(String(cRes.classes[0].id));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load academic structure.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast, subClassId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreateClass = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: clsName,
          code: clsCode,
          department: clsDept,
          academicYear: clsYear,
          description: clsDesc,
        }),
      });
      showToast('Class created.', 'success');
      setClsOpen(false);
      setClsName('');
      setClsCode('');
      setClsDesc('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create class.', 'error');
    }
  };

  const handleCreateSection = async (e: FormEvent) => {
    e.preventDefault();
    if (!secClass) return;
    try {
      await apiRequest('/api/sections', {
        method: 'POST',
        body: JSON.stringify({
          classId: secClass.id,
          name: secName,
          roomNumber: secRoom,
          capacity: secCap,
        }),
      });
      showToast('Section added.', 'success');
      setSecClass(null);
      setSecName('');
      setSecRoom('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add section.', 'error');
    }
  };

  const handleDeleteSection = async (id: number) => {
    try {
      await apiRequest(`/api/sections/${id}`, { method: 'DELETE' });
      showToast('Section removed.', 'info');
      await load();
    } catch {
      showToast('Unable to delete section.', 'error');
    }
  };

  const handleCreateSubject = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          classId: Number(subClassId),
          name: subName,
          code: subCode,
          department: subDept,
          credits: subCredits,
        }),
      });
      showToast('Subject created.', 'success');
      setSubOpen(false);
      setSubName('');
      setSubCode('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create subject.', 'error');
    }
  };

  const confirmDeleteClass = async () => {
    if (!deleteClass) return;
    try {
      await apiRequest(`/api/classes/${deleteClass.id}`, { method: 'DELETE' });
      showToast('Class deleted.', 'info');
      setDeleteClass(null);
      await load();
    } catch {
      showToast('Unable to delete class.', 'error');
    }
  };

  const confirmDeleteSubject = async () => {
    if (!deleteSubject) return;
    try {
      await apiRequest(`/api/subjects/${deleteSubject.id}`, { method: 'DELETE' });
      showToast('Subject deleted.', 'info');
      setDeleteSubject(null);
      await load();
    } catch {
      showToast('Unable to delete subject.', 'error');
    }
  };

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-400">Loading academic data...</div>;
  }

  if (mode === 'classes') {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Organize cohorts, rooms, and section capacities.
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setClsOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add Class
            </button>
          )}
        </div>

        {classes.length === 0 ? (
          <div className="rounded-2xl glass-panel p-12 text-center text-sm text-slate-500">
            No classes created yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {classes.map((cls) => (
              <div key={cls.id} className="rounded-2xl glass-panel card-3d p-5 flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <Layers className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-semibold text-slate-900 dark:text-white truncate">{cls.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {cls.code} · {cls.department} · {cls.academicYear}
                      </div>
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeleteClass(cls)}
                      aria-label="Delete class"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Sections ({cls.sections.length}) · {cls.studentCount ?? 0} students</span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setSecClass(cls)}
                        className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        + Add Section
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {cls.sections.map((s) => (
                      <div key={s.id} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-900/70">
                        <span className="font-medium">Sec {s.name}</span>
                        {s.roomNumber && <span className="text-slate-400">{s.roomNumber}</span>}
                        <span className="font-mono text-slate-500 tabular-nums">{s.studentCount ?? 0}/{s.capacity}</span>
                        {isAdmin && (
                          <button type="button" onClick={() => handleDeleteSection(s.id)} className="text-slate-400 hover:text-rose-500">
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <Modal open={clsOpen} title="Create New Class" onClose={() => setClsOpen(false)} size="sm">
          <form onSubmit={handleCreateClass} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium mb-1">Class Name</label>
              <input required value={clsName} onChange={(e) => setClsName(e.target.value)} placeholder="B.Tech Computer Science - Sem 4" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Code</label>
                <input required value={clsCode} onChange={(e) => setClsCode(e.target.value)} placeholder="CS4" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Academic Year</label>
                <input required value={clsYear} onChange={(e) => setClsYear(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input required value={clsDept} onChange={(e) => setClsDept(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Description</label>
              <textarea rows={2} value={clsDesc} onChange={(e) => setClsDesc(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setClsOpen(false)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Create Class</button>
            </div>
          </form>
        </Modal>

        <Modal open={Boolean(secClass)} title="Add Section" subtitle={secClass?.name} onClose={() => setSecClass(null)} size="sm">
          <form onSubmit={handleCreateSection} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium mb-1">Section Name</label>
              <input required value={secName} onChange={(e) => setSecName(e.target.value)} placeholder="A" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Room Number</label>
                <input value={secRoom} onChange={(e) => setSecRoom(e.target.value)} placeholder="LH-201" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Capacity</label>
                <input type="number" min={1} max={500} value={secCap} onChange={(e) => setSecCap(Number(e.target.value))} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setSecClass(null)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Add Section</button>
            </div>
          </form>
        </Modal>

        <ConfirmDialog
          open={Boolean(deleteClass)}
          title="Delete class?"
          message={`Deleting ${deleteClass?.name || 'this class'} will remove its sections, subjects, and linked attendance records.`}
          confirmLabel="Delete"
          destructive
          onConfirm={confirmDeleteClass}
          onCancel={() => setDeleteClass(null)}
        />
      </div>
    );
  }

  // Subjects view
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Subjects mapped to classes for registers and subject-wise reporting.
        </p>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setSubOpen(true)}
            disabled={classes.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Add Subject
          </button>
        )}
      </div>

      <div className="rounded-2xl glass-panel overflow-hidden">
        {subjects.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">No subjects configured yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                  <th className="py-3 pl-5 pr-3 font-medium">Subject</th>
                  <th className="py-3 px-3 font-medium">Code</th>
                  <th className="py-3 px-3 font-medium">Class</th>
                  <th className="py-3 px-3 font-medium">Department</th>
                  <th className="py-3 px-3 font-medium text-right">Credits</th>
                  {isAdmin && <th className="py-3 px-3 pr-5 font-medium text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                    <td className="py-3 pl-5 pr-3 font-medium flex items-center gap-2.5">
                      <BookOpen className="w-4 h-4 text-violet-500 shrink-0" />
                      <span>{sub.name}</span>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs">{sub.code}</td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">{sub.className}</td>
                    <td className="py-3 px-3 text-xs text-slate-500">{sub.department}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{sub.credits}</td>
                    {isAdmin && (
                      <td className="py-3 px-3 pr-5 text-right">
                        <button type="button" onClick={() => setDeleteSubject(sub)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={subOpen} title="Add New Subject" onClose={() => setSubOpen(false)} size="sm">
        <form onSubmit={handleCreateSubject} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Class</label>
            <select required value={subClassId} onChange={(e) => setSubClassId(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Subject Name</label>
            <input required value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Computer Networks" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Code</label>
              <input required value={subCode} onChange={(e) => setSubCode(e.target.value)} placeholder="CS404" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Credits</label>
              <input type="number" min={1} max={12} value={subCredits} onChange={(e) => setSubCredits(Number(e.target.value))} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Department</label>
            <input required value={subDept} onChange={(e) => setSubDept(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSubOpen(false)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700">Add Subject</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteSubject)}
        title="Delete subject?"
        message={`Deleting ${deleteSubject?.name || 'this subject'} will remove associated attendance entries.`}
        confirmLabel="Delete"
        destructive
        onConfirm={confirmDeleteSubject}
        onCancel={() => setDeleteSubject(null)}
      />
    </div>
  );
}
