import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Clock,
  Loader2,
  Printer,
  QrCode,
  Save,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { Avatar } from '../ui/Avatar.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import {
  type AttendanceStatus,
  type ClassItem,
  type QrSession,
  type RegisterEntry,
  STATUS_META,
} from '../../types/index.ts';

const STATUS_LIST: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'EXCUSED'];

export function AttendanceRegister({ allowQr = true }: { allowQr?: boolean }) {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [classId, setClassId] = useState<string>('');
  const [sectionId, setSectionId] = useState<string>('');
  const [subjectId, setSubjectId] = useState<string>('');

  const [entries, setEntries] = useState<RegisterEntry[]>([]);
  const [alreadyMarkedCount, setAlreadyMarkedCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveConfirm, setSaveConfirm] = useState<string | null>(null);

  // QR Session state
  const [activeSession, setActiveSession] = useState<QrSession | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [scanInput, setScanInput] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [scanLog, setScanLog] = useState<{ msg: string; ok: boolean }[]>([]);

  useEffect(() => {
    apiRequest<{ classes: ClassItem[] }>('/api/classes')
      .then((res) => {
        setClasses(res.classes);
        if (res.classes.length > 0) {
          const first = res.classes[0];
          setClassId(String(first.id));
          if (first.sections.length > 0) setSectionId(String(first.sections[0].id));
          if (first.subjects.length > 0) setSubjectId(String(first.subjects[0].id));
        }
      })
      .catch(() => {});
  }, []);

  const selectedClass = useMemo(
    () => classes.find((c) => String(c.id) === classId) || null,
    [classes, classId],
  );

  const handleClassChange = (val: string) => {
    setClassId(val);
    const cls = classes.find((c) => String(c.id) === val);
    setSectionId(cls?.sections[0] ? String(cls.sections[0].id) : '');
    setSubjectId(cls?.subjects[0] ? String(cls.subjects[0].id) : '');
    setEntries([]);
    setSaveConfirm(null);
  };

  const loadRegister = useCallback(async () => {
    if (!classId || !sectionId || !subjectId || !date) return;
    setLoading(true);
    setSaveConfirm(null);
    try {
      const params = new URLSearchParams({ classId, sectionId, subjectId, date });
      const res = await apiRequest<{
        entries: RegisterEntry[];
        alreadyMarkedCount: number;
        activeSession: QrSession | null;
      }>(`/api/attendance/register?${params.toString()}`);
      setEntries(res.entries);
      setAlreadyMarkedCount(res.alreadyMarkedCount);
      setActiveSession(res.activeSession);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load register.', 'error');
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [classId, sectionId, subjectId, date, showToast]);

  useEffect(() => {
    if (classId && sectionId && subjectId && date) {
      void loadRegister();
    }
  }, [classId, sectionId, subjectId, date, loadRegister]);

  const setStudentStatus = (studentId: number, status: AttendanceStatus) => {
    setEntries((prev) => prev.map((e) => (e.studentId === studentId ? { ...e, status } : e)));
    setSaveConfirm(null);
  };

  const setStudentRemarks = (studentId: number, remarks: string) => {
    setEntries((prev) => prev.map((e) => (e.studentId === studentId ? { ...e, remarks } : e)));
  };

  const markAll = (status: AttendanceStatus) => {
    setEntries((prev) => prev.map((e) => ({ ...e, status })));
    setSaveConfirm(null);
  };

  const stats = useMemo(() => {
    const total = entries.length;
    const present = entries.filter((e) => e.status === 'PRESENT').length;
    const absent = entries.filter((e) => e.status === 'ABSENT').length;
    const late = entries.filter((e) => e.status === 'LATE').length;
    const halfDay = entries.filter((e) => e.status === 'HALF_DAY').length;
    const excused = entries.filter((e) => e.status === 'EXCUSED').length;
    const marked = present + absent + late + halfDay + excused;
    const weighted = present + excused + late * 0.9 + halfDay * 0.5;
    const pct = marked > 0 ? Math.round((weighted / marked) * 1000) / 10 : 0;
    return { total, present, absent, late, halfDay, excused, marked, pct };
  }, [entries]);

  const handleSave = async () => {
    const unmarked = entries.filter((e) => !e.status);
    if (entries.length === 0) return;
    if (unmarked.length > 0) {
      showToast(`Please mark status for all students (${unmarked.length} remaining).`, 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        classId: Number(classId),
        sectionId: Number(sectionId),
        subjectId: Number(subjectId),
        date,
        entries: entries.map((e) => ({
          studentId: e.studentId,
          status: e.status!,
          remarks: e.remarks,
        })),
      };
      const res = await apiRequest<{ saved: number; message: string }>('/api/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSaveConfirm(`Saved ${res.saved} attendance record(s) for ${date} at ${new Date().toLocaleTimeString()}.`);
      setAlreadyMarkedCount(res.saved);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save attendance.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStartQrSession = async () => {
    if (!classId || !sectionId || !subjectId) return;
    try {
      const res = await apiRequest<{ session: QrSession; message: string }>('/api/qr/sessions', {
        method: 'POST',
        body: JSON.stringify({
          classId: Number(classId),
          sectionId: Number(sectionId),
          subjectId: Number(subjectId),
          date,
          durationMinutes: 45,
        }),
      });
      setActiveSession(res.session);
      setScanLog([]);
      setQrModalOpen(true);
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start QR session.', 'error');
    }
  };

  const handleCloseQrSession = async () => {
    if (!activeSession) return;
    try {
      await apiRequest(`/api/qr/sessions/${activeSession.id}/close`, { method: 'POST' });
      setActiveSession(null);
      setQrModalOpen(false);
      showToast('QR session closed.', 'info');
      await loadRegister();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to close session.', 'error');
    }
  };

  const handleQrScan = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSession || !scanInput.trim()) return;
    setScanBusy(true);
    try {
      const res = await apiRequest<{ message: string; student: { id: number } }>('/api/qr/scan', {
        method: 'POST',
        body: JSON.stringify({
          sessionToken: activeSession.sessionToken,
          studentQrCode: scanInput.trim(),
        }),
      });
      setScanLog((prev) => [{ msg: res.message, ok: true }, ...prev.slice(0, 7)]);
      setEntries((prev) =>
        prev.map((row) =>
          row.studentId === res.student.id ? { ...row, status: 'PRESENT', source: 'QR' } : row,
        ),
      );
      setScanInput('');
      showToast(res.message, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scan rejected.';
      setScanLog((prev) => [{ msg, ok: false }, ...prev.slice(0, 7)]);
      showToast(msg, 'error');
    } finally {
      setScanBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Selector Bar */}
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-end justify-between gap-4 no-print">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1 min-w-[260px]">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Date</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Class</label>
            <select
              value={classId}
              onChange={(e) => handleClassChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {classes.length === 0 && <option value="">No classes</option>}
              {classes.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Section</label>
            <select
              value={sectionId}
              onChange={(e) => setSectionId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {(selectedClass?.sections || []).map((s) => (
                <option key={s.id} value={String(s.id)}>Section {s.name} {s.roomNumber ? `(${s.roomNumber})` : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">Subject</label>
            <select
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {(selectedClass?.subjects || []).map((sub) => (
                <option key={sub.id} value={String(sub.id)}>{sub.code} — {sub.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {allowQr && (
            <button
              type="button"
              onClick={() => (activeSession ? setQrModalOpen(true) : handleStartQrSession())}
              disabled={!classId || !sectionId || !subjectId}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border border-violet-500/35 text-violet-700 dark:text-violet-300 bg-violet-500/10 hover:bg-violet-500/20 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              <QrCode className="w-4 h-4" />
              {activeSession ? 'QR Session Active' : 'Start QR Session'}
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>
        </div>
      </div>

      {/* Live Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl glass-panel px-4 py-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Attendance Rate</div>
          <div className="font-display text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
            {stats.pct.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl glass-panel px-4 py-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Present</div>
          <div className="font-display text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
            {stats.present}
          </div>
        </div>
        <div className="rounded-xl glass-panel px-4 py-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Absent</div>
          <div className="font-display text-xl font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5">
            {stats.absent}
          </div>
        </div>
        <div className="rounded-xl glass-panel px-4 py-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Late</div>
          <div className="font-display text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
            {stats.late}
          </div>
        </div>
        <div className="rounded-xl glass-panel px-4 py-3">
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Excused / Half Day</div>
          <div className="font-display text-xl font-bold text-violet-600 dark:text-violet-400 tabular-nums mt-0.5">
            {stats.excused + stats.halfDay}
          </div>
        </div>
      </div>

      {/* Confirmation or Duplicate notice */}
      {saveConfirm && (
        <div className="rounded-xl px-4 py-3 bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{saveConfirm}</span>
        </div>
      )}
      {alreadyMarkedCount > 0 && !saveConfirm && (
        <div className="rounded-xl px-4 py-2.5 bg-blue-500/10 border border-blue-500/25 text-xs text-blue-700 dark:text-blue-300 flex items-center gap-2 no-print">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>
            {alreadyMarkedCount} record(s) already exist for this date & subject. Saving updates existing rows safely without creating duplicates.
          </span>
        </div>
      )}

      {/* Bulk actions & Table */}
      <div className="rounded-2xl glass-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => markAll('PRESENT')}
              disabled={entries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40 whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Mark All Present
            </button>
            <button
              type="button"
              onClick={() => markAll('ABSENT')}
              disabled={entries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 disabled:opacity-40 whitespace-nowrap"
            >
              <XCircle className="w-3.5 h-3.5" />
              Mark All Absent
            </button>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || entries.length === 0}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 hover:from-blue-500 hover:to-violet-500 text-white shadow-md transition-all disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving...' : 'Save Attendance'}</span>
          </button>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-400">Loading student roster...</div>
        ) : entries.length === 0 ? (
          <div className="p-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No students enrolled in this class & section yet. Add students in the Students module first.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                  <th className="py-3 pl-5 pr-3 font-medium w-20">Roll</th>
                  <th className="py-3 px-3 font-medium">Student</th>
                  <th className="py-3 px-3 font-medium">Status</th>
                  <th className="py-3 px-3 pr-5 font-medium w-56">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {entries.map((row) => (
                  <tr key={row.studentId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 pl-5 pr-3 font-mono font-semibold text-xs tabular-nums">
                      {row.rollNumber}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-3">
                        <Avatar src={row.avatarUrl} name={row.fullName} size="sm" />
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-white truncate">{row.fullName}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {row.studentCode} {row.source ? `· ${row.source}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {STATUS_LIST.map((st) => {
                          const meta = STATUS_META[st];
                          const selected = row.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStudentStatus(row.studentId, st)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap ${
                                selected
                                  ? meta.activeBg
                                  : `bg-transparent text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400`
                              }`}
                            >
                              <span className="hidden sm:inline">{meta.label}</span>
                              <span className="sm:hidden">{meta.short}</span>
                            </button>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-3 pr-5">
                      <input
                        type="text"
                        value={row.remarks}
                        onChange={(e) => setStudentRemarks(row.studentId, e.target.value)}
                        placeholder="Optional note..."
                        className="w-full px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Authenticated QR Session Scanner Modal */}
      <Modal
        open={qrModalOpen}
        title="Authenticated QR Attendance Session"
        subtitle={activeSession ? `Session expires ${new Date(activeSession.expiresAt).toLocaleTimeString()}` : undefined}
        onClose={() => setQrModalOpen(false)}
        size="md"
      >
        {activeSession && (
          <div className="space-y-4">
            <div className="rounded-xl p-4 bg-violet-500/10 border border-violet-500/25 flex items-start gap-3 text-xs text-violet-800 dark:text-violet-200">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">Teacher-Verified Session Active</div>
                <p className="mt-0.5 opacity-90">
                  Every scan is checked against your authenticated faculty role, session expiry, class enrollment, and duplicate-scan prevention before saving.
                </p>
              </div>
            </div>

            <form onSubmit={handleQrScan} className="flex gap-2">
              <input
                type="text"
                autoFocus
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan or paste student QR token (AXQ-...) or JSON"
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono"
              />
              <button
                type="submit"
                disabled={scanBusy || !scanInput.trim()}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
              >
                {scanBusy ? 'Verifying...' : 'Verify & Mark'}
              </button>
            </form>

            {scanLog.length > 0 && (
              <div className="space-y-2 max-h-48 overflow-y-auto pt-1">
                {scanLog.map((item, idx) => (
                  <div
                    key={idx}
                    className={`px-3 py-2 rounded-lg text-xs font-medium ${
                      item.ok
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {item.msg}
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
              <span className="text-xs font-mono text-slate-400">Token: {activeSession.sessionToken.slice(0, 14)}…</span>
              <button
                type="button"
                onClick={handleCloseQrSession}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 text-white hover:bg-rose-700"
              >
                End Session
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
