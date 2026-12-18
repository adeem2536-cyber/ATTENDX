import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').unique(), // Firebase Auth UID when signed in with Google
  email: text('email').notNull().unique(),
  username: text('username').unique(),
  passwordHash: text('password_hash'),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('student'), // 'super_admin' | 'admin' | 'teacher' | 'student'
  phone: text('phone'),
  avatarUrl: text('avatar_url'),
  department: text('department'),
  isActive: boolean('is_active').notNull().default(true),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const attendanceSettings = pgTable('attendance_settings', {
  id: serial('id').primaryKey(),
  institutionName: text('institution_name').notNull().default('ATTENDX Institute of Technology'),
  institutionLogo: text('institution_logo'),
  academicYear: text('academic_year').notNull().default('2026-2027'),
  minAttendancePct: integer('min_attendance_pct').notNull().default(75),
  workingDays: text('working_days').notNull().default('["Mon","Tue","Wed","Thu","Fri"]'),
  classStartTime: text('class_start_time').notNull().default('08:30'),
  classEndTime: text('class_end_time').notNull().default('15:30'),
  lateGraceMinutes: integer('late_grace_minutes').notNull().default(15),
  allowCorrectionRequests: boolean('allow_correction_requests').notNull().default(true),
  allowQrAttendance: boolean('allow_qr_attendance').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const classes = pgTable('classes', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  department: text('department').notNull(),
  academicYear: text('academic_year').notNull().default('2026-2027'),
  description: text('description'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sections = pgTable(
  'sections',
  {
    id: serial('id').primaryKey(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    roomNumber: text('room_number'),
    capacity: integer('capacity').notNull().default(40),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('sections_class_name_idx').on(table.classId, table.name)],
);

export const subjects = pgTable('subjects', {
  id: serial('id').primaryKey(),
  classId: integer('class_id')
    .references(() => classes.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  department: text('department').notNull(),
  credits: integer('credits').notNull().default(3),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  employeeId: text('employee_id').notNull().unique(),
  department: text('department').notNull(),
  designation: text('designation').notNull().default('Faculty'),
  phone: text('phone'),
  joiningDate: text('joining_date'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teacherAssignments = pgTable(
  'teacher_assignments',
  {
    id: serial('id').primaryKey(),
    teacherId: integer('teacher_id')
      .references(() => teachers.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    sectionId: integer('section_id')
      .references(() => sections.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    canMarkAttendance: boolean('can_mark_attendance').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('teacher_assignment_unique_idx').on(
      table.teacherId,
      table.classId,
      table.sectionId,
      table.subjectId,
    ),
  ],
);

export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    studentCode: text('student_code').notNull().unique(),
    rollNumber: text('roll_number').notNull(),
    classId: integer('class_id').references(() => classes.id, { onDelete: 'set null' }),
    sectionId: integer('section_id').references(() => sections.id, { onDelete: 'set null' }),
    department: text('department').notNull(),
    academicYear: text('academic_year').notNull().default('2026-2027'),
    phone: text('phone'),
    guardianName: text('guardian_name'),
    guardianPhone: text('guardian_phone'),
    qrSecret: text('qr_secret').notNull().unique(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('students_class_section_idx').on(table.classId, table.sectionId)],
);

export const attendanceSessions = pgTable('attendance_sessions', {
  id: serial('id').primaryKey(),
  classId: integer('class_id')
    .references(() => classes.id, { onDelete: 'cascade' })
    .notNull(),
  sectionId: integer('section_id')
    .references(() => sections.id, { onDelete: 'cascade' })
    .notNull(),
  subjectId: integer('subject_id')
    .references(() => subjects.id, { onDelete: 'cascade' })
    .notNull(),
  teacherId: integer('teacher_id').references(() => teachers.id, { onDelete: 'set null' }),
  date: text('date').notNull(), // YYYY-MM-DD
  sessionToken: text('session_token').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .references(() => students.id, { onDelete: 'cascade' })
      .notNull(),
    classId: integer('class_id')
      .references(() => classes.id, { onDelete: 'cascade' })
      .notNull(),
    sectionId: integer('section_id')
      .references(() => sections.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => subjects.id, { onDelete: 'cascade' })
      .notNull(),
    date: text('date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'EXCUSED'
    source: text('source').notNull().default('MANUAL'), // 'MANUAL' | 'QR' | 'CORRECTION'
    remarks: text('remarks'),
    markedByUserId: integer('marked_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    isDemo: boolean('is_demo').notNull().default(false),
    markedAt: timestamp('marked_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_student_subject_date_idx').on(
      table.studentId,
      table.subjectId,
      table.date,
    ),
    index('attendance_date_class_idx').on(table.date, table.classId, table.sectionId),
  ],
);

export const correctionRequests = pgTable('correction_requests', {
  id: serial('id').primaryKey(),
  attendanceId: integer('attendance_id')
    .references(() => attendance.id, { onDelete: 'cascade' })
    .notNull(),
  studentId: integer('student_id')
    .references(() => students.id, { onDelete: 'cascade' })
    .notNull(),
  requestedStatus: text('requested_status').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'APPROVED' | 'REJECTED'
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewNotes: text('review_notes'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  targetRole: text('target_role'), // optional broadcast role
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('INFO'), // 'INFO' | 'WARNING' | 'ALERT' | 'SUCCESS'
  isRead: boolean('is_read').notNull().default(false),
  linkView: text('link_view'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const academicEvents = pgTable('academic_events', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  eventDate: text('event_date').notNull(), // YYYY-MM-DD
  category: text('category').notNull().default('Academic'),
  description: text('description'),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one }) => ({
  teacherProfile: one(teachers, { fields: [users.id], references: [teachers.userId] }),
  studentProfile: one(students, { fields: [users.id], references: [students.userId] }),
}));

export const classesRelations = relations(classes, ({ many }) => ({
  sections: many(sections),
  subjects: many(subjects),
  students: many(students),
}));

export const teachersRelations = relations(teachers, ({ one, many }) => ({
  user: one(users, { fields: [teachers.userId], references: [users.id] }),
  assignments: many(teacherAssignments),
}));

export const studentsRelations = relations(students, ({ one, many }) => ({
  user: one(users, { fields: [students.userId], references: [users.id] }),
  classRef: one(classes, { fields: [students.classId], references: [classes.id] }),
  sectionRef: one(sections, { fields: [students.sectionId], references: [sections.id] }),
  attendanceRecords: many(attendance),
}));
