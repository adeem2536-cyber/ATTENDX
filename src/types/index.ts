export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'student';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'EXCUSED';

export type NavView =
  | 'dashboard'
  | 'register'
  | 'students'
  | 'teachers'
  | 'classes'
  | 'subjects'
  | 'reports'
  | 'corrections'
  | 'notifications'
  | 'settings'
  | 'profile';

export interface AuthUser {
  id: number;
  uid: string | null;
  email: string;
  username: string | null;
  fullName: string;
  role: UserRole;
  phone: string | null;
  avatarUrl: string | null;
  department: string | null;
  isActive: boolean;
}

export interface InstitutionSettings {
  id: number;
  institutionName: string;
  institutionLogo: string | null;
  academicYear: string;
  minAttendancePct: number;
  workingDays: string[];
  classStartTime: string;
  classEndTime: string;
  lateGraceMinutes: number;
  allowCorrectionRequests: boolean;
  allowQrAttendance: boolean;
}

export interface SectionItem {
  id: number;
  classId: number;
  name: string;
  roomNumber: string | null;
  capacity: number;
  studentCount?: number;
}

export interface SubjectItem {
  id: number;
  classId: number;
  className?: string;
  classCode?: string;
  name: string;
  code: string;
  department: string;
  credits: number;
}

export interface ClassItem {
  id: number;
  name: string;
  code: string;
  department: string;
  academicYear: string;
  description: string | null;
  studentCount?: number;
  sections: SectionItem[];
  subjects: SubjectItem[];
}

export interface TeacherAssignment {
  id: number;
  teacherId: number;
  classId: number;
  className: string;
  sectionId: number;
  sectionName: string;
  subjectId: number;
  subjectName: string;
  subjectCode: string;
  canMarkAttendance: boolean;
}

export interface TeacherItem {
  id: number;
  userId: number;
  employeeId: string;
  department: string;
  designation: string;
  phone: string | null;
  joiningDate: string | null;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
  attendanceMarkedCount: number;
  assignments: TeacherAssignment[];
}

export interface StudentItem {
  id: number;
  userId: number;
  studentCode: string;
  rollNumber: string;
  classId: number | null;
  sectionId: number | null;
  className: string | null;
  sectionName: string | null;
  department: string;
  academicYear: string;
  phone: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  qrSecret: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
  totalDays: number;
  absentDays: number;
  attendancePct: number | null;
}

export interface RegisterEntry {
  studentId: number;
  studentCode: string;
  rollNumber: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  attendanceId: number | null;
  status: AttendanceStatus | null;
  source: string | null;
  remarks: string;
  markedAt: string | null;
}

export interface QrSession {
  id: number;
  classId: number;
  sectionId: number;
  subjectId: number;
  date: string;
  sessionToken: string;
  expiresAt: string;
  isActive: boolean;
}

export interface NotificationItem {
  id: number;
  userId: number | null;
  targetRole: string | null;
  title: string;
  message: string;
  type: 'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS';
  isRead: boolean;
  linkView: string | null;
  createdAt: string;
}

export interface CorrectionItem {
  id: number;
  attendanceId: number;
  studentId: number;
  studentName: string;
  studentCode: string;
  rollNumber: string;
  className: string | null;
  sectionName: string | null;
  subjectName: string;
  date: string;
  currentStatus: AttendanceStatus;
  requestedStatus: AttendanceStatus;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNotes: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AcademicEvent {
  id: number;
  title: string;
  eventDate: string;
  category: string;
  description: string | null;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Institution Admin',
  teacher: 'Faculty',
  student: 'Student',
};

export const STATUS_META: Record<
  AttendanceStatus,
  { label: string; short: string; textClass: string; activeBg: string; borderClass: string }
> = {
  PRESENT: {
    label: 'Present',
    short: 'P',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    activeBg: 'bg-emerald-600 text-white border-emerald-500',
    borderClass: 'border-emerald-500/30',
  },
  ABSENT: {
    label: 'Absent',
    short: 'A',
    textClass: 'text-rose-600 dark:text-rose-400',
    activeBg: 'bg-rose-600 text-white border-rose-500',
    borderClass: 'border-rose-500/30',
  },
  LATE: {
    label: 'Late',
    short: 'L',
    textClass: 'text-amber-600 dark:text-amber-400',
    activeBg: 'bg-amber-500 text-white border-amber-400',
    borderClass: 'border-amber-500/30',
  },
  HALF_DAY: {
    label: 'Half Day',
    short: 'H',
    textClass: 'text-sky-600 dark:text-sky-400',
    activeBg: 'bg-sky-600 text-white border-sky-500',
    borderClass: 'border-sky-500/30',
  },
  EXCUSED: {
    label: 'Excused',
    short: 'E',
    textClass: 'text-violet-600 dark:text-violet-400',
    activeBg: 'bg-violet-600 text-white border-violet-500',
    borderClass: 'border-violet-500/30',
  },
};
