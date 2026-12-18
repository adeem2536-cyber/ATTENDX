import { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, ClipboardCheck, FileCheck2, Users } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import { StatCard } from '../ui/StatCard.tsx';
import { type AttendanceStatus, type NavView, STATUS_META } from '../../types/index.ts';

interface TeacherDashData {
  assignedClasses: {
    id: number;
    classId: number;
    className: string;
    classCode: string;
    sectionId: number;
    sectionName: string;
    roomNumber: string | null;
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    canMarkAttendance: boolean;
  }[];
  totalStudents: number;
  todayMarked: number;
  pendingCorrections: number;
  minAttendancePct: number;
  lowAttendance: {
    id: number;
    fullName: string;
    rollNumber: string;
    className: string | null;
    sectionName: string | null;
    attendancePct: number;
    absentDays: number;
  }[];
  recentRecords: {
    id: number;
    date: string;
    status: AttendanceStatus;
    source: string;
    studentName: string;
    rollNumber: string;
    subjectName: string;
  }[];
}

export function TeacherDashboard({ onNavigate }: { onNavigate: (v: NavView) => void }) {
  const [data, setData] = useState<TeacherDashData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<TeacherDashData>('/api/dashboard/teacher')
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800/60 animate-pulse" />;
  }

  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Assigned Subjects" value={data.assignedClasses.length} icon={BookOpen} tone="blue" />
        <StatCard label="Students Covered" value={data.totalStudents} icon={Users} tone="violet" />
        <StatCard label="Marked Today" value={data.todayMarked} icon={ClipboardCheck} tone="emerald" />
        <StatCard label="Pending Corrections" value={data.pendingCorrections} icon={FileCheck2} tone="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl glass-panel p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold">Assigned Classes & Subjects</h2>
            <button
              type="button"
              onClick={() => onNavigate('register')}
              className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
            >
              Open Register
            </button>
          </div>
          {data.assignedClasses.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              No classes have been assigned to your faculty profile yet. Contact an administrator.
            </p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {data.assignedClasses.map((a) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {a.subjectCode} · {a.subjectName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {a.className} · Section {a.sectionName} {a.roomNumber ? `· Room ${a.roomNumber}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('register')}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                  >
                    Mark →
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl glass-panel p-5">
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="w-4 h-4 text-rose-500" />
            <h2 className="font-display text-base font-semibold">Students Below {data.minAttendancePct}%</h2>
          </div>
          {data.lowAttendance.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">All students in your sections meet the attendance target.</p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {data.lowAttendance.map((st) => (
                <div key={st.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{st.fullName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Roll {st.rollNumber} · {st.absentDays} absent
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-rose-500 tabular-nums">
                    {st.attendancePct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl glass-panel p-5">
        <h2 className="font-display text-base font-semibold mb-4">Recent Attendance Activity</h2>
        {data.recentRecords.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No recent entries recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <th className="py-2.5 pr-4 font-medium">Date</th>
                  <th className="py-2.5 pr-4 font-medium">Student</th>
                  <th className="py-2.5 pr-4 font-medium">Roll</th>
                  <th className="py-2.5 pr-4 font-medium">Subject</th>
                  <th className="py-2.5 pr-4 font-medium">Source</th>
                  <th className="py-2.5 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                {data.recentRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 pr-4 tabular-nums text-xs text-slate-500">{r.date}</td>
                    <td className="py-2.5 pr-4 font-medium">{r.studentName}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{r.rollNumber}</td>
                    <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">{r.subjectName}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-500">{r.source}</td>
                    <td className={`py-2.5 text-right text-xs font-semibold ${STATUS_META[r.status]?.textClass || ''}`}>
                      {STATUS_META[r.status]?.label || r.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
