import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileText,
  Printer,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../lib/api.ts';
import { exportToCsv, exportToPdf } from '../../lib/exportUtils.ts';
import { useToast } from '../ui/ToastProvider.tsx';
import { type AttendanceStatus, type ClassItem, STATUS_META } from '../../types/index.ts';

type ReportTab = 'student' | 'class' | 'subject' | 'low' | 'absent' | 'log';

interface ReportData {
  minAttendancePct: number;
  totalRecords: number;
  records: {
    id: number;
    date: string;
    status: AttendanceStatus;
    source: string;
    remarks: string | null;
    studentCode: string;
    rollNumber: string;
    studentName: string;
    className: string;
    sectionName: string;
    subjectName: string;
    subjectCode: string;
  }[];
  studentSummary: {
    studentId: number;
    studentCode: string;
    rollNumber: string;
    studentName: string;
    className: string;
    sectionName: string;
    total: number;
    present: number;
    absent: number;
    late: number;
    halfDay: number;
    excused: number;
    percentage: number;
  }[];
  classSummary: {
    classId: number;
    className: string;
    classCode: string;
    total: number;
    absent: number;
    percentage: number;
  }[];
  subjectSummary: {
    subjectId: number;
    subjectName: string;
    subjectCode: string;
    className: string;
    total: number;
    absent: number;
    percentage: number;
  }[];
  lowAttendance: ReportData['studentSummary'];
  absentList: ReportData['records'];
}

function isoDaysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

export function ReportsPage({ institutionName }: { institutionName: string }) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<ReportTab>('student');
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [classId, setClassId] = useState('ALL');
  const [from, setFrom] = useState(() => isoDaysAgo(30));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest<{ classes: ClassItem[] }>('/api/classes')
      .then((res) => setClasses(res.classes))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ from, to, classId });
      const res = await apiRequest<ReportData>(`/api/reports?${params.toString()}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to generate report.', 'error');
    } finally {
      setLoading(false);
    }
  }, [from, to, classId, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyPreset = (preset: 'daily' | 'weekly' | 'monthly' | 'semester') => {
    const today = new Date().toISOString().slice(0, 10);
    setTo(today);
    if (preset === 'daily') setFrom(today);
    else if (preset === 'weekly') setFrom(isoDaysAgo(7));
    else if (preset === 'monthly') setFrom(isoDaysAgo(30));
    else setFrom(isoDaysAgo(120));
  };

  const buildExportPayload = () => {
    if (!data) return null;
    if (tab === 'student' || tab === 'low') {
      const src = tab === 'low' ? data.lowAttendance : data.studentSummary;
      return {
        title: tab === 'low' ? `Low Attendance Report (<${data.minAttendancePct}%)` : 'Student-Wise Attendance Report',
        file: tab === 'low' ? 'attendx_low_attendance' : 'attendx_student_report',
        headers: ['Roll', 'Student ID', 'Name', 'Class', 'Sec', 'Present', 'Late', 'Absent', 'Total', '%'],
        rows: src.map((r) => [r.rollNumber, r.studentCode, r.studentName, r.className, r.sectionName, r.present, r.late, r.absent, r.total, `${r.percentage.toFixed(1)}%`]),
      };
    }
    if (tab === 'class') {
      return {
        title: 'Class-Wise Attendance Report',
        file: 'attendx_class_report',
        headers: ['Code', 'Class Name', 'Total Records', 'Absent', 'Attendance %'],
        rows: data.classSummary.map((r) => [r.classCode, r.className, r.total, r.absent, `${r.percentage.toFixed(1)}%`]),
      };
    }
    if (tab === 'subject') {
      return {
        title: 'Subject-Wise Attendance Report',
        file: 'attendx_subject_report',
        headers: ['Code', 'Subject', 'Class', 'Total Records', 'Absent', 'Attendance %'],
        rows: data.subjectSummary.map((r) => [r.subjectCode, r.subjectName, r.className, r.total, r.absent, `${r.percentage.toFixed(1)}%`]),
      };
    }
    const src = tab === 'absent' ? data.absentList : data.records;
    return {
      title: tab === 'absent' ? 'Absent Students List' : 'Detailed Attendance Register Log',
      file: tab === 'absent' ? 'attendx_absent_list' : 'attendx_attendance_log',
      headers: ['Date', 'Roll', 'Student', 'Class', 'Subject', 'Status', 'Source'],
      rows: src.map((r) => [r.date, r.rollNumber, r.studentName, r.className, r.subjectName, r.status, r.source]),
    };
  };

  const handleExportCsv = () => {
    const p = buildExportPayload();
    if (!p) return;
    exportToCsv(p.file, p.headers, p.rows);
    showToast('CSV report exported.', 'success');
  };

  const handleExportPdf = () => {
    const p = buildExportPayload();
    if (!p) return;
    exportToPdf(p.title, `Period: ${from} to ${to}`, p.file, p.headers, p.rows, institutionName);
    showToast('PDF report generated.', 'success');
  };

  const tabs: { id: ReportTab; label: string }[] = [
    { id: 'student', label: 'Student-Wise' },
    { id: 'low', label: `Low (<${data?.minAttendancePct ?? 75}%)` },
    { id: 'class', label: 'Class-Wise' },
    { id: 'subject', label: 'Subject-Wise' },
    { id: 'absent', label: 'Absent List' },
    { id: 'log', label: 'Detailed Log' },
  ];

  return (
    <div className="space-y-5">
      {/* Filters & Exports */}
      <div className="rounded-2xl glass-panel p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['daily', 'weekly', 'monthly', 'semester'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium capitalize bg-slate-100 dark:bg-slate-900 hover:bg-blue-500/15 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:from-blue-500 hover:to-violet-500 whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">From Date</label>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-full px-3 py-1.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">To Date</label>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-full px-3 py-1.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700" />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">Class</label>
            <select value={classId} onChange={(e) => setClassId(e.target.value)} className="w-full px-3 py-1.5 rounded-xl text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <option value="ALL">All Classes</option>
              {classes.map((c) => <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Analytics Chart */}
      {data && data.subjectSummary.length > 0 && (
        <div className="rounded-2xl glass-panel p-5 no-print">
          <h2 className="font-display text-sm font-semibold mb-4">Subject Attendance Comparison ({from} to {to})</h2>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.subjectSummary} margin={{ top: 5, right: 10, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                <XAxis dataKey="subjectCode" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    border: '1px solid rgba(148,163,214,0.2)',
                    borderRadius: '10px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="percentage" name="Attendance %" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Report Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900/80 w-fit no-print">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Report Table */}
      <div className="rounded-2xl glass-panel overflow-hidden">
        {loading || !data ? (
          <div className="p-10 text-center text-sm text-slate-400">Generating report...</div>
        ) : (
          <div className="overflow-x-auto">
            {(tab === 'student' || tab === 'low') && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                    <th className="py-3 pl-5 pr-3 font-medium">Roll</th>
                    <th className="py-3 px-3 font-medium">Student</th>
                    <th className="py-3 px-3 font-medium">Class</th>
                    <th className="py-3 px-3 font-medium text-right">Present</th>
                    <th className="py-3 px-3 font-medium text-right">Late</th>
                    <th className="py-3 px-3 font-medium text-right">Absent</th>
                    <th className="py-3 px-3 font-medium text-right">Total</th>
                    <th className="py-3 px-3 pr-5 font-medium text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {(tab === 'low' ? data.lowAttendance : data.studentSummary).length === 0 ? (
                    <tr><td colSpan={8} className="py-10 text-center text-slate-400">No matching records for this range.</td></tr>
                  ) : (
                    (tab === 'low' ? data.lowAttendance : data.studentSummary).map((s) => (
                      <tr key={s.studentId}>
                        <td className="py-2.5 pl-5 pr-3 font-mono text-xs tabular-nums">{s.rollNumber}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium flex items-center gap-1.5">
                            {s.percentage < data.minAttendancePct && <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />}
                            <span>{s.studentName}</span>
                          </div>
                          <div className="text-xs text-slate-400">{s.studentCode}</div>
                        </td>
                        <td className="py-2.5 px-3 text-xs text-slate-500">{s.className} · Sec {s.sectionName}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">{s.present}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-500">{s.late}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-500">{s.absent}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">{s.total}</td>
                        <td className={`py-2.5 px-3 pr-5 text-right font-mono font-bold tabular-nums ${s.percentage < data.minAttendancePct ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          {s.percentage.toFixed(1)}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {tab === 'class' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                    <th className="py-3 pl-5 pr-3 font-medium">Code</th>
                    <th className="py-3 px-3 font-medium">Class</th>
                    <th className="py-3 px-3 font-medium text-right">Records</th>
                    <th className="py-3 px-3 font-medium text-right">Absent</th>
                    <th className="py-3 px-3 pr-5 font-medium text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {data.classSummary.map((c) => (
                    <tr key={c.classId}>
                      <td className="py-3 pl-5 pr-3 font-mono text-xs">{c.classCode}</td>
                      <td className="py-3 px-3 font-medium">{c.className}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{c.total}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-500">{c.absent}</td>
                      <td className="py-3 px-3 pr-5 text-right font-mono font-bold tabular-nums">{c.percentage.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {tab === 'subject' && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                    <th className="py-3 pl-5 pr-3 font-medium">Code</th>
                    <th className="py-3 px-3 font-medium">Subject</th>
                    <th className="py-3 px-3 font-medium">Class</th>
                    <th className="py-3 px-3 font-medium text-right">Records</th>
                    <th className="py-3 px-3 font-medium text-right">Absent</th>
                    <th className="py-3 px-3 pr-5 font-medium text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {data.subjectSummary.map((s) => (
                    <tr key={s.subjectId}>
                      <td className="py-3 pl-5 pr-3 font-mono text-xs">{s.subjectCode}</td>
                      <td className="py-3 px-3 font-medium">{s.subjectName}</td>
                      <td className="py-3 px-3 text-xs text-slate-500">{s.className}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{s.total}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-500">{s.absent}</td>
                      <td className="py-3 px-3 pr-5 text-right font-mono font-bold tabular-nums">{s.percentage.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {(tab === 'absent' || tab === 'log') && (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40">
                    <th className="py-3 pl-5 pr-3 font-medium">Date</th>
                    <th className="py-3 px-3 font-medium">Roll</th>
                    <th className="py-3 px-3 font-medium">Student</th>
                    <th className="py-3 px-3 font-medium">Subject</th>
                    <th className="py-3 px-3 font-medium">Source</th>
                    <th className="py-3 px-3 pr-5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {(tab === 'absent' ? data.absentList : data.records).map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pl-5 pr-3 font-mono text-xs text-slate-500 tabular-nums">{r.date}</td>
                      <td className="py-2.5 px-3 font-mono text-xs tabular-nums">{r.rollNumber}</td>
                      <td className="py-2.5 px-3 font-medium">{r.studentName}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-500">{r.subjectCode} · {r.subjectName}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-400">{r.source}</td>
                      <td className={`py-2.5 px-3 pr-5 text-right text-xs font-semibold ${STATUS_META[r.status]?.textClass || ''}`}>
                        {STATUS_META[r.status]?.label || r.status}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
