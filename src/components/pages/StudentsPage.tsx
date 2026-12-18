import { type ChangeEvent, type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  Download,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, compressImageToDataUrl } from '../../lib/api.ts';
import { exportToCsv, parseCsvLine } from '../../lib/exportUtils.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { Modal } from '../ui/Modal.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import type { ClassItem, StudentItem, UserRole } from '../../types/index.ts';

interface StudentsPageProps {
  role: UserRole;
  minAttendancePct: number;
}

export function StudentsPage({ role, minAttendancePct }: StudentsPageProps) {
  const { showToast } = useToast();
  const isAdmin = role === 'super_admin' || role === 'admin';

  const [students, setStudents] = useState<StudentItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');

  // Add/edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StudentItem | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [phone, setPhone] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [password, setPassword] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Profile / QR modal
  const [profileStudent, setProfileStudent] = useState<StudentItem | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');

  // CSV Import modal
  const [importOpen, setImportOpen] = useState(false);
  const [importClassId, setImportClassId] = useState('');
  const [importSectionId, setImportSectionId] = useState('');
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState<StudentItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [stRes, clsRes] = await Promise.all([
        apiRequest<{ students: StudentItem[] }>('/api/students'),
        apiRequest<{ classes: ClassItem[] }>('/api/classes'),
      ]);
      setStudents(stRes.students);
      setClasses(clsRes.classes);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load students.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (classFilter !== 'ALL' && String(s.classId) !== classFilter) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.studentCode.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [students, search, classFilter]);

  const selectedFormClass = classes.find((c) => String(c.id) === classId);
  const selectedImportClass = classes.find((c) => String(c.id) === importClassId);

  const openAdd = () => {
    setEditing(null);
    setFullName('');
    setEmail('');
    setStudentCode('');
    setRollNumber('');
    const first = classes[0];
    setClassId(first ? String(first.id) : '');
    setSectionId(first?.sections[0] ? String(first.sections[0].id) : '');
    setDepartment(first?.department || 'Computer Science');
    setAcademicYear(first?.academicYear || '2026-2027');
    setPhone('');
    setGuardianName('');
    setGuardianPhone('');
    setPassword('');
    setAvatarUrl(null);
    setModalOpen(true);
  };

  const openEdit = (st: StudentItem) => {
    setEditing(st);
    setFullName(st.fullName);
    setEmail(st.email);
    setStudentCode(st.studentCode);
    setRollNumber(st.rollNumber);
    setClassId(st.classId ? String(st.classId) : '');
    setSectionId(st.sectionId ? String(st.sectionId) : '');
    setDepartment(st.department);
    setAcademicYear(st.academicYear);
    setPhone(st.phone || '');
    setGuardianName(st.guardianName || '');
    setGuardianPhone(st.guardianPhone || '');
    setPassword('');
    setAvatarUrl(st.avatarUrl);
    setModalOpen(true);
  };

  const openProfile = async (st: StudentItem) => {
    setProfileStudent(st);
    const url = await QRCode.toDataURL(
      JSON.stringify({ qrSecret: st.qrSecret, code: st.studentCode }),
      { width: 220, margin: 2 },
    );
    setQrDataUrl(url);
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to read photo.', 'error');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        fullName,
        email,
        studentCode,
        rollNumber,
        classId: classId ? Number(classId) : null,
        sectionId: sectionId ? Number(sectionId) : null,
        department,
        academicYear,
        phone: phone || null,
        guardianName: guardianName || null,
        guardianPhone: guardianPhone || null,
        password: password || undefined,
        avatarUrl,
      };
      if (editing) {
        await apiRequest(`/api/students/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Student updated.', 'success');
      } else {
        await apiRequest('/api/students', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Student enrolled.', 'success');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save student.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Student record deleted.', 'info');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete student.', 'error');
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      'attendx_students.csv',
      ['Student ID', 'Roll No', 'Full Name', 'Email', 'Class', 'Section', 'Department', 'Academic Year', 'Phone', 'Attendance %'],
      filtered.map((s) => [
        s.studentCode,
        s.rollNumber,
        s.fullName,
        s.email,
        s.className || '',
        s.sectionName || '',
        s.department,
        s.academicYear,
        s.phone || '',
        s.attendancePct !== null ? s.attendancePct.toFixed(1) : 'N/A',
      ]),
    );
  };

  const handleCsvFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setImportText(String(reader.result || ''));
    reader.readAsText(file);
  };

  const handleImportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const lines = importText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      showToast('Paste CSV lines or upload a CSV file first.', 'error');
      return;
    }
    const startIdx = lines[0].toLowerCase().includes('email') ? 1 : 0;
    const rows = lines.slice(startIdx).map((line) => {
      const cols = parseCsvLine(line);
      return {
        fullName: cols[0] || '',
        email: cols[1] || '',
        studentCode: cols[2] || '',
        rollNumber: cols[3] || '',
        department: cols[4] || selectedImportClass?.department || 'General',
        academicYear: cols[5] || selectedImportClass?.academicYear || '2026-2027',
        phone: cols[6] || null,
        classId: importClassId ? Number(importClassId) : null,
        sectionId: importSectionId ? Number(importSectionId) : null,
      };
    });

    setImporting(true);
    try {
      const res = await apiRequest<{ message: string; errors: string[] }>('/api/students/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      showToast(res.message, 'success');
      if (res.errors.length > 0) {
        showToast(`${res.errors.length} row(s) skipped (duplicate/invalid).`, 'info');
      }
      setImportOpen(false);
      setImportText('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'CSV import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, roll..."
              className="w-full pl-9 pr-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          >
            <option value="ALL">All Classes</option>
            {classes.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import CSV
              </button>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:from-blue-500 hover:to-violet-500 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Student
              </button>
            </>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl glass-panel overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading students...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500">No students match your search.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                  <th className="py-3 pl-5 pr-3 font-medium">Student</th>
                  <th className="py-3 px-3 font-medium">Roll</th>
                  <th className="py-3 px-3 font-medium">Class & Section</th>
                  <th className="py-3 px-3 font-medium">Department</th>
                  <th className="py-3 px-3 font-medium text-right">Attendance</th>
                  <th className="py-3 px-3 pr-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() => openProfile(s)}
                        className="flex items-center gap-3 text-left group"
                      >
                        <Avatar src={s.avatarUrl} name={s.fullName} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate">
                            {s.fullName}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {s.studentCode} · {s.email}
                          </div>
                        </div>
                      </button>
                    </td>
                    <td className="py-3 px-3 font-mono text-xs tabular-nums">{s.rollNumber}</td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                      {s.className ? `${s.className} · Sec ${s.sectionName || '-'}` : 'Unassigned'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400">{s.department}</td>
                    <td className="py-3 px-3 text-right font-mono text-xs font-semibold tabular-nums">
                      {s.attendancePct === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span className={s.attendancePct < minAttendancePct ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}>
                          {s.attendancePct.toFixed(1)}%
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openProfile(s)}
                        aria-label="View student QR pass"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-violet-600 hover:bg-violet-500/10"
                      >
                        <QrCode className="w-4 h-4" />
                      </button>
                      {isAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(s)}
                            aria-label="Edit student"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-500/10 ml-1"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(s)}
                            aria-label="Delete student"
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 ml-1"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Student Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Student Record' : 'Add New Student'}
        onClose={() => setModalOpen(false)}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4 pb-2">
            <Avatar src={avatarUrl} name={fullName || 'Student'} size="lg" />
            <div>
              <label className="inline-flex items-center px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                Upload Profile Photo
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </label>
              <p className="text-[11px] text-slate-400 mt-1">Automatically compressed for secure storage</p>
            </div>
          </div>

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
              <label className="block text-xs font-medium mb-1">Student ID</label>
              <input required value={studentCode} onChange={(e) => setStudentCode(e.target.value)} placeholder="CS26-001" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Roll Number</label>
              <input required value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} placeholder="01" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Class</label>
              <select
                value={classId}
                onChange={(e) => {
                  const v = e.target.value;
                  setClassId(v);
                  const cls = classes.find((c) => String(c.id) === v);
                  setSectionId(cls?.sections[0] ? String(cls.sections[0].id) : '');
                  if (cls) setDepartment(cls.department);
                }}
                className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="">Unassigned</option>
                {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Section</label>
              <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <option value="">Unassigned</option>
                {(selectedFormClass?.sections || []).map((s) => <option key={s.id} value={String(s.id)}>Section {s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Department</label>
              <input required value={department} onChange={(e) => setDepartment(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Academic Year</label>
              <input required value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Guardian Name</label>
              <input value={guardianName} onChange={(e) => setGuardianName(e.target.value)} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
            </div>
            {!editing && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Initial Login Password (optional, min 8 chars)</label>
                <input type="password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Leave blank if student uses Google Sign-In" className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Profile + QR Modal */}
      <Modal
        open={Boolean(profileStudent)}
        title={profileStudent?.fullName || 'Student Profile'}
        subtitle={profileStudent ? `${profileStudent.studentCode} · Roll ${profileStudent.rollNumber}` : undefined}
        onClose={() => setProfileStudent(null)}
        size="sm"
      >
        {profileStudent && (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar src={profileStudent.avatarUrl} name={profileStudent.fullName} size="lg" />
              <div className="text-xs space-y-1 text-slate-600 dark:text-slate-300">
                <div>{profileStudent.email}</div>
                <div>{profileStudent.className || 'Unassigned'} · Section {profileStudent.sectionName || '-'}</div>
                <div>{profileStudent.department} · {profileStudent.academicYear}</div>
              </div>
            </div>
            <div className="flex flex-col items-center p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
              {qrDataUrl && <img src={qrDataUrl} alt="Student QR Code" className="w-44 h-44 rounded-lg bg-white p-1.5" />}
              <div className="font-mono text-xs text-slate-500 mt-2 select-all">{profileStudent.qrSecret}</div>
            </div>
          </div>
        )}
      </Modal>

      {/* CSV Import Modal */}
      <Modal open={importOpen} title="Import Students via CSV" subtitle="Format: fullName,email,studentCode,rollNumber,department,academicYear,phone" onClose={() => setImportOpen(false)} size="md">
        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Target Class</label>
              <select
                value={importClassId}
                onChange={(e) => {
                  const v = e.target.value;
                  setImportClassId(v);
                  const cls = classes.find((c) => String(c.id) === v);
                  setImportSectionId(cls?.sections[0] ? String(cls.sections[0].id) : '');
                }}
                className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="">Unassigned</option>
                {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Section</label>
              <select value={importSectionId} onChange={(e) => setImportSectionId(e.target.value)} className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                <option value="">Unassigned</option>
                {(selectedImportClass?.sections || []).map((s) => <option key={s.id} value={String(s.id)}>Section {s.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer mb-2">
              <Upload className="w-3.5 h-3.5" />
              Choose CSV File
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="hidden" />
            </label>
            <textarea
              rows={6}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={'fullName,email,studentCode,rollNumber,department,academicYear,phone\nAarav Sharma,aarav@college.edu,CS26-011,11,Computer Science,2026-2027,+91 98100 00001'}
              className="w-full px-3.5 py-2.5 rounded-xl text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">Cancel</button>
            <button type="submit" disabled={importing} className="px-5 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">
              {importing ? 'Importing...' : 'Import Students'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete student record?"
        message={`This permanently removes ${deleteTarget?.fullName || 'this student'} and their attendance history from the database.`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
