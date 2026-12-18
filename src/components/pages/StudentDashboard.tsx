import { type FormEvent, useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  QrCode,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { AttendanceRing3D } from '../three/AttendanceRing3D.tsx';
import { Avatar } from '../ui/Avatar.tsx';
import { StatCard } from '../ui/StatCard.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import { type AttendanceStatus, STATUS_META } from '../../types/index.ts';

interface StudentDashData {
  linked: boolean;
  student: {
    id: number;
    fullName: string;
    email: string;
    avatarUrl: string | null;
    studentCode: string;
    rollNumber: string;
    className: string;
    sectionName: string;
    department: string;
    academicYear: string;
    qrSecret: string;
  } | null;
  minAttendancePct: number;
  allowCorrectionRequests: boolean;
  summary: {
    totalDays: number;
    presentDays: number;
    absentDays: number;
    lateDays: number;
    halfDays: number;
    excusedDays: number;
    percentage: number;
  };
  subjects: { subjectId: number; name: string; code: string; total: number; absent: number; percentage: number }[];
  history: {
    id: number;
    date: string;
    status: AttendanceStatus;
    source: string;
    remarks: string | null;
    subjectName: string;
    subjectCode: string;
  }[];
  calendar: { date: string; status: AttendanceStatus }[];
}

export function StudentDashboard() {
  const { showToast } = useToast();
  const [data, setData] = useState<StudentDashData | null>(null);
  const [loading, setLoading] = useState(true);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrModalOpen, setQrModalOpen] = useState(false);

  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Correction modal
  const [correctionTarget, setCorrectionTarget] = useState<{ id: number; date: string; subjectName: string; status: AttendanceStatus } | null>(null);
  const [reqStatus, setReqStatus] = useState<AttendanceStatus>('EXCUSED');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<StudentDashData>('/api/dashboard/student');
      setData(res);
      if (res.student?.qrSecret) {
        const url = await QRCode.toDataURL(
          JSON.stringify({ qrSecret: res.student.qrSecret, code: res.student.studentCode }),
          { width: 260, margin: 2, color: { dark: '#0b1222', light: '#ffffff' } },
        );
        setQrDataUrl(url);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmitCorrection = async (e: FormEvent) => {
    e.preventDefault();
    if (!correctionTarget) return;
    setSubmitting(true);
    try {
      await apiRequest('/api/corrections', {
        method: 'POST',
        body: JSON.stringify({
          attendanceId: correctionTarget.id,
          requestedStatus: reqStatus,
          reason,
        }),
      });
      showToast('Correction request sent to your teacher.', 'success');
      setCorrectionTarget(null);
      setReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit request.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-80 rounded-2xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />;
  }

  if (!data || !data.linked || !data.student) {
    return (
      <div className="rounded-2xl glass-panel p-10 text-center max-w-lg mx-auto">
        <h2 className="font-display text-xl font-bold">Student Profile Pending Enrollment</h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
          Your account is signed in, but an administrator has not linked your student roll number and class yet.
        </p>
      </div>
    );
  }

  const calMap = new Map(data.calendar.map((c) => [c.date, c.status]));
  const daysInMonth = new Date(monthCursor.year, monthCursor.month + 1, 0).getDate();
  const firstWeekday = new Date(monthCursor.year, monthCursor.month, 1).getDay();
  const monthLabel = new Date(monthCursor.year, monthCursor.month, 1).toLocaleString('default', {
    month: 'long',
    year: 'numeric',
  });
  const isBelowThreshold = data.summary.totalDays > 0 && data.summary.percentage < data.minAttendancePct;

  return (
    <div className="space-y-6">
      {isBelowThreshold && (
        <div className="rounded-2xl px-5 py-4 bg-rose-500/10 border border-rose-500/30 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
          <div className="text-sm">
            <div className="font-semibold text-rose-700 dark:text-rose-300">Low Attendance Warning</div>
            <p className="text-rose-600/90 dark:text-rose-300/90 mt-0.5">
              Your attendance ({data.summary.percentage.toFixed(1)}%) is below the required {data.minAttendancePct}% threshold. Please attend upcoming sessions regularly or submit correction requests for excused absences.
            </p>
          </div>
        </div>
      )}

      {/* Top Split: Profile + 3D Circular Progress Indicator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 rounded-2xl glass-panel p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-4">
            <Avatar src={data.student.avatarUrl} name={data.student.fullName} size="xl" />
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white truncate">
                {data.student.fullName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {data.student.studentCode} · Roll {data.student.rollNumber}
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                {data.student.className} · Section {data.student.sectionName}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {data.student.department} · {data.student.academicYear}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Unique verified pass for QR check-in
            </div>
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              View QR Pass
            </button>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl glass-panel p-6 flex flex-col sm:flex-row items-center gap-6">
          <div className="shrink-0">
            <AttendanceRing3D percentage={data.summary.percentage} threshold={data.minAttendancePct} />
          </div>
          <div className="flex-1 w-full grid grid-cols-2 gap-3">
            <StatCard label="Working Days" value={data.summary.totalDays} icon={Calendar} tone="blue" />
            <StatCard label="Present Days" value={data.summary.presentDays + data.summary.excusedDays} helper={`Excused: ${data.summary.excusedDays}`} icon={UserCheck} tone="emerald" />
            <StatCard label="Absent Days" value={data.summary.absentDays} icon={UserX} tone="rose" />
            <StatCard label="Late / Half Day" value={data.summary.lateDays + data.summary.halfDays} helper={`Late: ${data.summary.lateDays}`} icon={Clock} tone="amber" />
          </div>
        </div>
      </div>

      {/* Subject-wise & Calendar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-2xl glass-panel p-5">
          <h3 className="font-display text-base font-semibold mb-4">Subject-Wise Attendance</h3>
          {data.subjects.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No subject records recorded yet.</p>
          ) : (
            <div className="space-y-4">
              {data.subjects.map((s) => (
                <div key={s.subjectId}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate pr-2">
                      {s.code} · {s.name}
                    </span>
                    <span className={`font-mono font-semibold tabular-nums shrink-0 ${s.percentage < data.minAttendancePct ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                      {s.percentage.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${s.percentage < data.minAttendancePct ? 'bg-rose-500' : 'bg-gradient-to-r from-blue-500 to-emerald-500'}`}
                      style={{ width: `${Math.min(100, Math.max(2, s.percentage))}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {s.total} sessions · {s.absent} absent
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Monthly Attendance Calendar */}
        <div className="lg:col-span-6 rounded-2xl glass-panel p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-base font-semibold">{monthLabel}</h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() =>
                  setMonthCursor((m) =>
                    m.month === 0 ? { year: m.year - 1, month: 11 } : { year: m.year, month: m.month - 1 },
                  )
                }
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next month"
                onClick={() =>
                  setMonthCursor((m) =>
                    m.month === 11 ? { year: m.year + 1, month: 0 } : { year: m.year, month: m.month + 1 },
                  )
                }
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-slate-400 mb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: firstWeekday }).map((_, i) => (
              <div key={`pad-${i}`} className="h-9" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const day = idx + 1;
              const dateKey = `${monthCursor.year}-${String(monthCursor.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const st = calMap.get(dateKey);
              const colorClass = st === 'PRESENT'
                ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                : st === 'ABSENT'
                  ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/30'
                  : st === 'LATE'
                    ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/30'
                    : st === 'HALF_DAY'
                      ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-500/30'
                      : st === 'EXCUSED'
                        ? 'bg-violet-500/20 text-violet-700 dark:text-violet-300 border-violet-500/30'
                        : 'bg-slate-100/70 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400 border-transparent';

              return (
                <div
                  key={dateKey}
                  title={st ? `${dateKey}: ${STATUS_META[st].label}` : dateKey}
                  className={`h-9 rounded-lg border flex flex-col items-center justify-center text-xs font-mono tabular-nums ${colorClass}`}
                >
                  <span>{day}</span>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="text-emerald-600 dark:text-emerald-400">Present</span>
            <span className="text-rose-600 dark:text-rose-400">Absent</span>
            <span className="text-amber-600 dark:text-amber-400">Late</span>
            <span className="text-sky-600 dark:text-sky-400">Half Day</span>
            <span className="text-violet-600 dark:text-violet-400">Excused</span>
          </div>
        </div>
      </div>

      {/* Attendance History */}
      <div className="rounded-2xl glass-panel p-5">
        <h3 className="font-display text-base font-semibold mb-4">Attendance History</h3>
        {data.history.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">No attendance history available yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 pr-4 font-medium">Date</th>
                  <th className="py-2.5 pr-4 font-medium">Subject</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium">Source</th>
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {data.history.slice(0, 40).map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-4 tabular-nums text-xs text-slate-500">{row.date}</td>
                    <td className="py-2.5 pr-4">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{row.subjectName}</div>
                      <div className="text-xs text-slate-400">{row.subjectCode}</div>
                    </td>
                    <td className={`py-2.5 pr-4 text-xs font-semibold ${STATUS_META[row.status]?.textClass || ''}`}>
                      {STATUS_META[row.status]?.label || row.status}
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">{row.source}</td>
                    <td className="py-2.5 text-right">
                      {data.allowCorrectionRequests && row.status !== 'PRESENT' ? (
                        <button
                          type="button"
                          onClick={() =>
                            setCorrectionTarget({
                              id: row.id,
                              date: row.date,
                              subjectName: row.subjectName,
                              status: row.status,
                            })
                          }
                          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                        >
                          Request Correction
                        </button>
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500/70 inline" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* QR Pass Modal */}
      <Modal
        open={qrModalOpen}
        title="Student QR Attendance Pass"
        subtitle={`${data.student.fullName} · ${data.student.studentCode}`}
        onClose={() => setQrModalOpen(false)}
        size="sm"
      >
        <div className="flex flex-col items-center text-center py-2">
          {qrDataUrl && (
            <img src={qrDataUrl} alt="Unique student QR code" className="w-56 h-56 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white p-2" />
          )}
          <div className="mt-4 font-mono text-xs text-slate-500 dark:text-slate-400 select-all">
            {data.student.qrSecret}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 max-w-xs">
            Present this code to your authenticated teacher during an active attendance session. Duplicate scans are automatically rejected.
          </p>
        </div>
      </Modal>

      {/* Correction Request Modal */}
      <Modal
        open={Boolean(correctionTarget)}
        title="Submit Attendance Correction"
        subtitle={correctionTarget ? `${correctionTarget.subjectName} · ${correctionTarget.date}` : undefined}
        onClose={() => setCorrectionTarget(null)}
        size="sm"
      >
        <form onSubmit={handleSubmitCorrection} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Requested Status</label>
            <select
              value={reqStatus}
              onChange={(e) => setReqStatus(e.target.value as AttendanceStatus)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            >
              <option value="PRESENT">Present</option>
              <option value="EXCUSED">Excused</option>
              <option value="LATE">Late</option>
              <option value="HALF_DAY">Half Day</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Reason for Request</label>
            <textarea
              required
              minLength={6}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this record should be corrected..."
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCorrectionTarget(null)} className="px-4 py-2 rounded-xl text-sm border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 rounded-xl text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60">
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
