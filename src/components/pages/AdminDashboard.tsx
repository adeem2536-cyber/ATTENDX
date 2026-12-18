import { type FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Database,
  GraduationCap,
  Layers,
  Plus,
  Trash2,
  TrendingUp,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../../lib/api.ts';
import { StatCard } from '../ui/StatCard.tsx';
import { Modal } from '../ui/Modal.tsx';
import { useToast } from '../ui/ToastProvider.tsx';
import { type AcademicEvent, type NavView, STATUS_META, type AttendanceStatus } from '../../types/index.ts';

interface AdminDashboardData {
  kpis: {
    totalStudents: number;
    totalTeachers: number;
    totalClasses: number;
    presentToday: number;
    absentToday: number;
    lateToday: number;
    halfDayToday: number;
    overallPct: number;
    pendingCorrections: number;
  };
  effectiveDate: string;
  minAttendancePct: number;
  hasDemoData: boolean;
  dailyTrend: { date: string; label: string; rate: number; present: number; absent: number; late: number }[];
  weeklyTrend: { date: string; label: string; rate: number; present: number; absent: number; late: number }[];
  classComparison: { classId: number; name: string; fullName: string; rate: number; records: number }[];
  recentAttendance: {
    id: number;
    date: string;
    status: AttendanceStatus;
    source: string;
    studentName: string;
    rollNumber: string;
    className: string;
    subjectName: string;
  }[];
  lowAttendance: {
    id: number;
    fullName: string;
    studentCode: string;
    rollNumber: string;
    className: string | null;
    sectionName: string | null;
    absentDays: number;
    totalDays: number;
    attendancePct: number;
  }[];
  events: AcademicEvent[];
  filterOptions: {
    classes: { id: number; name: string; code: string }[];
    departments: string[];
    academicYears: string[];
  };
}

export function AdminDashboard({ onNavigate }: { onNavigate: (v: NavView) => void }) {
  const { showToast } = useToast();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [dateFilter, setDateFilter] = useState(() => new Date().toISOString().slice(0, 10));
  const [classFilter, setClassFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [chartTab, setChartTab] = useState<'overview' | 'weekly'>('overview');

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventCategory, setEventCategory] = useState('Academic');
  const [eventDesc, setEventDesc] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        date: dateFilter,
        classId: classFilter,
        department: deptFilter,
        academicYear: yearFilter,
      });
      const res = await apiRequest<AdminDashboardData>(`/api/dashboard/admin?${params.toString()}`);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load dashboard.', 'error');
    } finally {
      setLoading(false);
    }
  }, [dateFilter, classFilter, deptFilter, yearFilter, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/admin/seed-demo', { method: 'POST' });
      showToast(res.message, 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load demo data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          title: eventTitle,
          eventDate,
          category: eventCategory,
          description: eventDesc,
        }),
      });
      showToast('Academic event added.', 'success');
      setEventModalOpen(false);
      setEventTitle('');
      setEventDesc('');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add event.', 'error');
    }
  };

  const handleDeleteEvent = async (id: number) => {
    try {
      await apiRequest(`/api/events/${id}`, { method: 'DELETE' });
      showToast('Event removed.', 'info');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete event.', 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
          ))}
        </div>
        <div className="h-80 rounded-2xl bg-slate-200 dark:bg-slate-800/60" />
      </div>
    );
  }

  if (!data) return null;

  const isEmpty = data.kpis.totalClasses === 0 && data.kpis.totalStudents === 0;

  return (
    <div className="space-y-6">
      {/* Interactive Filter Toolbar */}
      <div className="rounded-2xl glass-panel p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
          />
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">All Departments</option>
            {data.filterOptions.departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            aria-label="Filter by class"
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">All Classes</option>
            {data.filterOptions.classes.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.code} — {c.name}</option>
            ))}
          </select>
          <select
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter by academic year"
            className="px-3 py-2 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100"
          >
            <option value="ALL">All Academic Years</option>
            {data.filterOptions.academicYears.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {data.hasDemoData && (
            <span className="text-xs font-medium text-amber-600 dark:text-amber-400 mr-1">
              Sample Demo Mode Active
            </span>
          )}
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-violet-600 text-white hover:from-blue-500 hover:to-violet-500 transition-colors whitespace-nowrap shrink-0"
          >
            Mark Attendance
          </button>
        </div>
      </div>

      {/* Empty state if brand-new database */}
      {isEmpty && (
        <div className="rounded-2xl glass-panel p-10 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto mb-4">
            <Database className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Your institution database is ready
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-md mx-auto">
            Create your first classes, teachers, and students manually — or load a clearly labeled sample demo institution to explore analytics, reports, and QR attendance immediately.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button
              type="button"
              onClick={() => onNavigate('classes')}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors"
            >
              Create First Class
            </button>
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seeding}
              className="px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {seeding ? 'Loading Sample Data...' : 'Load Sample Demo Institution'}
            </button>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-4">
        <StatCard label="Total Students" value={data.kpis.totalStudents} icon={GraduationCap} tone="blue" />
        <StatCard label="Total Teachers" value={data.kpis.totalTeachers} icon={Users} tone="violet" />
        <StatCard label="Total Classes" value={data.kpis.totalClasses} icon={Layers} tone="sky" />
        <StatCard label="Present Today" value={data.kpis.presentToday} helper={`Date: ${data.effectiveDate}`} icon={UserCheck} tone="emerald" />
        <StatCard label="Absent Today" value={data.kpis.absentToday} helper={`Date: ${data.effectiveDate}`} icon={UserX} tone="rose" />
        <StatCard label="Late Arrivals" value={data.kpis.lateToday} helper={`Half-day: ${data.kpis.halfDayToday}`} icon={Clock} tone="amber" />
        <StatCard
          label="Overall Rate"
          value={`${data.kpis.overallPct.toFixed(1)}%`}
          helper={`Min target: ${data.minAttendancePct}%`}
          icon={TrendingUp}
          tone="blue"
        />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl glass-panel p-5">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {chartTab === 'overview' ? 'Attendance Overview' : 'Weekly Attendance Breakdown'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time PostgreSQL attendance records
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setChartTab('overview')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  chartTab === 'overview'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Trend
              </button>
              <button
                type="button"
                onClick={() => setChartTab('weekly')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  chartTab === 'weekly'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Weekly Bars
              </button>
            </div>
          </div>

          <div className="h-[290px] w-full">
            {data.dailyTrend.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-400">
                No attendance records match the selected filters yet.
              </div>
            ) : chartTab === 'overview' ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyTrend} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="attRateGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#94a3b8' }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(148,163,214,0.2)',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="rate"
                    name="Attendance %"
                    stroke="#3b82f6"
                    strokeWidth={2.5}
                    fill="url(#attRateGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.weeklyTrend} margin={{ top: 8, right: 10, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid rgba(148,163,214,0.2)',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="present" name="Present / Excused" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="late" name="Late" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="absent" name="Absent" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Class comparison */}
        <div className="lg:col-span-4 rounded-2xl glass-panel p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Class-Wise Comparison
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Average percentage across recorded sessions
            </p>
          </div>
          {data.classComparison.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400">
              No classes created yet.
            </div>
          ) : (
            <div className="space-y-4 flex-1">
              {data.classComparison.map((cls) => (
                <div key={cls.classId}>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate pr-2">
                      {cls.name} · {cls.fullName}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                      {cls.rate.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        cls.rate >= data.minAttendancePct
                          ? 'bg-gradient-to-r from-blue-500 to-emerald-500'
                          : 'bg-gradient-to-r from-rose-500 to-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(2, cls.rate))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Pending corrections</span>
            <button
              type="button"
              onClick={() => onNavigate('corrections')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline tabular-nums"
            >
              {data.kpis.pendingCorrections} Review →
            </button>
          </div>
        </div>
      </div>

      {/* Bottom 3-column insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Recently marked */}
        <div className="lg:col-span-5 rounded-2xl glass-panel p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Recently Marked Attendance
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Full Report
            </button>
          </div>
          {data.recentAttendance.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No attendance entries recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {data.recentAttendance.slice(0, 6).map((rec) => {
                const meta = STATUS_META[rec.status] || STATUS_META.PRESENT;
                return (
                  <div key={rec.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {rec.studentName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Roll {rec.rollNumber} · {rec.subjectName} · {rec.date}
                      </div>
                    </div>
                    <span className={`text-xs font-semibold shrink-0 ${meta.textClass}`}>
                      {meta.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Low attendance alerts */}
        <div className="lg:col-span-4 rounded-2xl glass-panel p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Low Attendance (&lt;{data.minAttendancePct}%)
              </h2>
            </div>
            <span className="text-xs font-mono font-semibold text-rose-500 tabular-nums">
              {data.lowAttendance.length}
            </span>
          </div>
          {data.lowAttendance.length === 0 ? (
            <div className="py-8 text-center text-sm text-emerald-600 dark:text-emerald-400 flex flex-col items-center gap-2">
              <CheckCircle2 className="w-5 h-5" />
              <span>All tracked students meet the {data.minAttendancePct}% target.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/80">
              {data.lowAttendance.slice(0, 6).map((st) => (
                <div key={st.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {st.fullName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Roll {st.rollNumber} · {st.className || 'Unassigned'} · {st.absentDays} absent
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-rose-600 dark:text-rose-400 tabular-nums shrink-0">
                    {st.attendancePct.toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Academic Events */}
        <div className="lg:col-span-3 rounded-2xl glass-panel p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-violet-500" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Events</h2>
            </div>
            <button
              type="button"
              onClick={() => setEventModalOpen(true)}
              aria-label="Add academic event"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          {data.events.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">No upcoming events scheduled.</p>
          ) : (
            <div className="space-y-3">
              {data.events.map((ev) => (
                <div key={ev.id} className="group flex items-start justify-between gap-2 pb-3 border-b border-slate-200/70 dark:border-slate-800/80 last:border-b-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{ev.title}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      {ev.eventDate} · {ev.category}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteEvent(ev.id)}
                    aria-label="Delete event"
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-500 transition-opacity"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <Modal open={eventModalOpen} title="Add Academic Event" onClose={() => setEventModalOpen(false)} size="sm">
        <form onSubmit={handleCreateEvent} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Event Title</label>
            <input
              required
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5">Date</label>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Category</label>
              <select
                value={eventCategory}
                onChange={(e) => setEventCategory(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
              >
                <option>Academic</option>
                <option>Examination</option>
                <option>Meeting</option>
                <option>Event</option>
                <option>Holiday</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Description</label>
            <textarea
              rows={3}
              value={eventDesc}
              onChange={(e) => setEventDesc(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEventModalOpen(false)} className="px-4 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold rounded-xl bg-blue-600 text-white hover:bg-blue-700">
              Save Event
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
