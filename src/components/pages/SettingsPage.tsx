import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from 'react';
import { Database, Save, Trash2 } from 'lucide-react';
import { apiRequest, compressImageToDataUrl } from '../../lib/api.ts';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import { type AuthUser, type InstitutionSettings, type UserRole } from '../../types/index.ts';

const ALL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function SettingsPage({
  settings,
  currentUserRole,
  onSettingsUpdated,
}: {
  settings: InstitutionSettings;
  currentUserRole: UserRole;
  onSettingsUpdated: (s: InstitutionSettings) => void;
}) {
  const { showToast } = useToast();
  const [form, setForm] = useState<InstitutionSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [clearDemoOpen, setClearDemoOpen] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      const res = await apiRequest<{ users: AuthUser[] }>('/api/admin/users');
      setUsers(res.users);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    setForm(settings);
    void loadUsers();
  }, [settings, loadUsers]);

  const toggleDay = (day: string) => {
    setForm((prev) => {
      const exists = prev.workingDays.includes(day);
      const next = exists ? prev.workingDays.filter((d) => d !== day) : [...prev.workingDays, day];
      return { ...prev, workingDays: next.length ? next : [day] };
    });
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await compressImageToDataUrl(file, 256, 0.88);
      setForm((prev) => ({ ...prev, institutionLogo: url }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to process logo.', 'error');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ settings: InstitutionSettings; message: string }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onSettingsUpdated(res.settings);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRoleChange = async (userId: number, role: UserRole) => {
    try {
      await apiRequest(`/api/admin/users/${userId}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      showToast('User role updated.', 'success');
      await loadUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to change role.', 'error');
    }
  };

  const handleSeedDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/admin/seed-demo', { method: 'POST' });
      showToast(res.message, 'success');
      await loadUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to seed demo data.', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/admin/clear-demo', { method: 'DELETE' });
      showToast(res.message, 'info');
      setClearDemoOpen(false);
      await loadUsers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to clear demo data.', 'error');
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Institution Settings Form */}
      <form onSubmit={handleSave} className="rounded-2xl glass-panel p-6 space-y-5">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h2 className="font-display text-lg font-semibold">Institution Configuration</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Branding, academic year, attendance thresholds, and rules.</p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white whitespace-nowrap disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Institution Name</label>
            <input required value={form.institutionName} onChange={(e) => setForm({ ...form, institutionName: e.target.value })} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Academic Year</label>
            <input required value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Institution Logo</label>
            <div className="flex items-center gap-3">
              {form.institutionLogo && (
                <img src={form.institutionLogo} alt="Institution logo preview" className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700" />
              )}
              <label className="px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                Upload Logo
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              </label>
              {form.institutionLogo && (
                <button type="button" onClick={() => setForm({ ...form, institutionLogo: null })} className="text-xs text-rose-500 hover:underline">
                  Reset
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Minimum Attendance Threshold (%)</label>
            <input type="number" min={30} max={100} value={form.minAttendancePct} onChange={(e) => setForm({ ...form, minAttendancePct: Number(e.target.value) })} className="w-full px-3.5 py-2 rounded-xl text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Class Start Time</label>
            <input type="time" value={form.classStartTime} onChange={(e) => setForm({ ...form, classStartTime: e.target.value })} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Class End Time</label>
            <input type="time" value={form.classEndTime} onChange={(e) => setForm({ ...form, classEndTime: e.target.value })} className="w-full px-3.5 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Late Grace Window (Minutes)</label>
            <input type="number" min={0} max={120} value={form.lateGraceMinutes} onChange={(e) => setForm({ ...form, lateGraceMinutes: Number(e.target.value) })} className="w-full px-3.5 py-2 rounded-xl text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Working Days</label>
            <div className="flex flex-wrap gap-1.5">
              {ALL_DAYS.map((day) => {
                const active = form.workingDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-blue-600 text-white border-blue-500'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 text-sm">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.allowQrAttendance} onChange={(e) => setForm({ ...form, allowQrAttendance: e.target.checked })} className="rounded" />
            <span>Enable teacher-authenticated QR attendance sessions</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={form.allowCorrectionRequests} onChange={(e) => setForm({ ...form, allowCorrectionRequests: e.target.checked })} className="rounded" />
            <span>Allow students to submit correction requests</span>
          </label>
        </div>
      </form>

      {/* Role Management */}
      <div className="rounded-2xl glass-panel overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold">User Role Management</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Assign permissions across Super Admin, Institution Admin, Faculty, and Student accounts.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                <th className="py-2.5 pl-6 pr-3 font-medium">User</th>
                <th className="py-2.5 px-3 font-medium">Email</th>
                <th className="py-2.5 px-3 font-medium">Department</th>
                <th className="py-2.5 px-3 pr-6 font-medium text-right">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 pl-6 pr-3 font-medium">{u.fullName}</td>
                  <td className="py-2.5 px-3 text-xs text-slate-500">{u.email}</td>
                  <td className="py-2.5 px-3 text-xs text-slate-500">{u.department || '—'}</td>
                  <td className="py-2.5 px-3 pr-6 text-right">
                    <select
                      value={u.role}
                      disabled={u.role === 'super_admin' && currentUserRole !== 'super_admin'}
                      onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                      className="px-2.5 py-1 rounded-lg text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      {currentUserRole === 'super_admin' && <option value="super_admin">Super Admin</option>}
                      <option value="admin">Institution Admin</option>
                      <option value="teacher">Faculty</option>
                      <option value="student">Student</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Clearly Labeled Demo Environment Controls */}
      <div className="rounded-2xl glass-panel p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold">Sample Demo Environment</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl">
            Load clearly tagged sample classes, teachers, students, and 15 days of attendance into PostgreSQL for testing, or remove all sample demo records cleanly without affecting real institutional data.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={demoBusy}
            onClick={handleSeedDemo}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-blue-500/35 text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 disabled:opacity-50 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            Load Demo Data
          </button>
          <button
            type="button"
            disabled={demoBusy}
            onClick={() => setClearDemoOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold border border-rose-500/35 text-rose-600 dark:text-rose-400 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-50 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Demo Data
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={clearDemoOpen}
        title="Remove all sample demo data?"
        message="This removes only records tagged as sample demo data. Your real institutional users, classes, and attendance remain intact."
        confirmLabel="Remove Demo Data"
        destructive
        loading={demoBusy}
        onConfirm={handleClearDemo}
        onCancel={() => setClearDemoOpen(false)}
      />
    </div>
  );
}
