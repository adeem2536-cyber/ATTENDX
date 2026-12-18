import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { and, desc, eq, gte, inArray, lte, or, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';

import { db } from './src/db/index.ts';
import {
  academicEvents,
  attendance,
  attendanceSessions,
  attendanceSettings,
  classes,
  correctionRequests,
  notifications,
  sections,
  students,
  subjects,
  teacherAssignments,
  teachers,
  users,
} from './src/db/schema.ts';
import {
  generateQrSecret,
  generateSessionToken,
  hashPassword,
  isValidDateStr,
  sanitizeAvatarUrl,
  signSessionToken,
  verifyPassword,
} from './src/lib/security.ts';
import {
  type AuthRequest,
  type UserRole,
  requireAuth,
  requireRole,
  sanitizeUser,
} from './src/middleware/auth.ts';
import { clearDemoInstitution, ensureDefaultSettings, seedDemoInstitution } from './src/db/seed.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'EXCUSED'] as const;
const PRESENT_WEIGHT: Record<string, number> = {
  PRESENT: 1,
  LATE: 0.9,
  EXCUSED: 1,
  HALF_DAY: 0.5,
  ABSENT: 0,
};

function isPresentWeighted(status: string): number {
  return PRESENT_WEIGHT[status] ?? 0;
}

function getErrStatus(err: unknown): number {
  const code = (err as { code?: string; cause?: { code?: string } })?.code
    ?? (err as { cause?: { code?: string } })?.cause?.code;
  if (code === '23505') return 409;
  if (code === '23503') return 400;
  return 500;
}

function safeErrorMessage(err: unknown, fallback: string): string {
  const code = (err as { code?: string; cause?: { code?: string } })?.code
    ?? (err as { cause?: { code?: string } })?.cause?.code;
  if (code === '23505') return 'A record with this unique identifier already exists.';
  if (code === '23503') return 'Referenced record does not exist.';
  return fallback;
}

async function getTeacherForUser(userId: number) {
  const rows = await db.select().from(teachers).where(eq(teachers.userId, userId)).limit(1);
  return rows[0] ?? null;
}

async function getStudentForUser(userId: number) {
  const rows = await db.select().from(students).where(eq(students.userId, userId)).limit(1);
  return rows[0] ?? null;
}

async function teacherCanAccess(
  userId: number,
  classId: number,
  sectionId: number,
  subjectId?: number,
): Promise<boolean> {
  const teacher = await getTeacherForUser(userId);
  if (!teacher) return false;
  const conditions = [
    eq(teacherAssignments.teacherId, teacher.id),
    eq(teacherAssignments.classId, classId),
    eq(teacherAssignments.sectionId, sectionId),
    eq(teacherAssignments.canMarkAttendance, true),
  ];
  if (subjectId) {
    conditions.push(eq(teacherAssignments.subjectId, subjectId));
  }
  const rows = await db.select().from(teacherAssignments).where(and(...conditions)).limit(1);
  return rows.length > 0;
}

async function getInstitutionSettings() {
  await ensureDefaultSettings();
  const rows = await db.select().from(attendanceSettings).limit(1);
  const s = rows[0];
  let workingDays: string[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  try {
    const parsed = JSON.parse(s.workingDays);
    if (Array.isArray(parsed)) workingDays = parsed.map(String);
  } catch {
    workingDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  }
  return { ...s, workingDays };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // ------------------------------------------------------------------
  // PUBLIC HEALTH & BRANDING
  // ------------------------------------------------------------------
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/public/branding', async (_req, res) => {
    try {
      const settings = await getInstitutionSettings();
      const userCountRes = await db.select({ count: sql<number>`count(*)::int` }).from(users);
      res.json({
        institutionName: settings.institutionName,
        institutionLogo: settings.institutionLogo,
        academicYear: settings.academicYear,
        hasUsers: (userCountRes[0]?.count ?? 0) > 0,
      });
    } catch (err) {
      console.error('Branding load failed:', err);
      res.json({
        institutionName: 'ATTENDX',
        institutionLogo: null,
        academicYear: '2026-2027',
        hasUsers: true,
      });
    }
  });

  // ------------------------------------------------------------------
  // AUTHENTICATION ROUTES
  // ------------------------------------------------------------------
  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const settings = await getInstitutionSettings();
      let teacherProfile = null;
      let studentProfile = null;
      if (user.role === 'teacher') {
        teacherProfile = await getTeacherForUser(user.id);
      } else if (user.role === 'student') {
        const st = await getStudentForUser(user.id);
        if (st) {
          const [cls, sec] = await Promise.all([
            st.classId ? db.select().from(classes).where(eq(classes.id, st.classId)).limit(1) : Promise.resolve([]),
            st.sectionId ? db.select().from(sections).where(eq(sections.id, st.sectionId)).limit(1) : Promise.resolve([]),
          ]);
          studentProfile = { ...st, className: cls[0]?.name ?? null, sectionName: sec[0]?.name ?? null };
        }
      }
      const unreadRes = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(notifications)
        .where(
          and(
            eq(notifications.isRead, false),
            or(
              eq(notifications.userId, user.id),
              eq(notifications.targetRole, user.role),
              user.role === 'super_admin' ? eq(notifications.targetRole, 'admin') : sql`false`,
            ),
          ),
        );
      res.json({
        user,
        teacherProfile,
        studentProfile,
        settings,
        unreadNotifications: unreadRes[0]?.count ?? 0,
      });
    } catch (err) {
      console.error('Failed to load session:', err);
      res.status(500).json({ error: 'Unable to load user profile.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const schema = z.object({
        fullName: z.string().min(2).max(100),
        email: z.string().email().max(160),
        username: z.string().min(3).max(50).regex(/^[a-zA-Z0-9._-]+$/).optional(),
        password: z.string().min(8).max(128),
        department: z.string().max(80).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data.' });
        return;
      }

      const email = parsed.data.email.trim().toLowerCase();
      const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }

      const countRes = await db.select({ count: sql<number>`count(*)::int` }).from(users);
      const isFirstUser = (countRes[0]?.count ?? 0) === 0;
      const role: UserRole = isFirstUser ? 'super_admin' : 'student';

      const passwordHash = hashPassword(parsed.data.password);
      const baseUser = email.split('@')[0].replace(/[^a-z0-9._-]/g, '');
      const username = (parsed.data.username?.trim().toLowerCase()) || `${baseUser}_${Math.floor(Math.random() * 900 + 100)}`;

      const [created] = await db
        .insert(users)
        .values({
          email,
          username,
          passwordHash,
          fullName: parsed.data.fullName.trim(),
          role,
          department: parsed.data.department?.trim() || 'General',
          isActive: true,
        })
        .returning();

      const token = signSessionToken({ userId: created.id, email: created.email, role: created.role });
      res.status(201).json({
        token,
        user: sanitizeUser(created),
        message: isFirstUser
          ? 'Super Admin account created successfully.'
          : 'Account created successfully.',
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to create account.') });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const schema = z.object({
        identifier: z.string().min(2).max(160), // email or username
        password: z.string().min(1).max(128),
        rememberMe: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter your email/username and password.' });
        return;
      }

      const id = parsed.data.identifier.trim().toLowerCase();
      const rows = await db
        .select()
        .from(users)
        .where(or(eq(users.email, id), eq(users.username, id)))
        .limit(1);

      if (rows.length === 0) {
        res.status(401).json({ error: 'Invalid credentials. Check your email/username and password.' });
        return;
      }

      const userRow = rows[0];
      if (!userRow.isActive) {
        res.status(403).json({ error: 'This account is inactive. Please contact an administrator.' });
        return;
      }

      if (!userRow.passwordHash || !verifyPassword(parsed.data.password, userRow.passwordHash)) {
        res.status(401).json({ error: 'Invalid credentials. If you signed up with Google, use Google Sign-In.' });
        return;
      }

      const ttlHours = parsed.data.rememberMe ? 24 * 7 : 24;
      const token = signSessionToken({ userId: userRow.id, email: userRow.email, role: userRow.role }, ttlHours);
      res.json({ token, user: sanitizeUser(userRow) });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Sign in failed. Please try again.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const schema = z.object({ email: z.string().email().max(160) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      const email = parsed.data.email.trim().toLowerCase();
      const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (found.length > 0) {
        await db.insert(notifications).values({
          targetRole: 'admin',
          title: 'Password Reset Request',
          message: `${found[0].fullName} (${found[0].email}) requested a password reset from the login screen.`,
          type: 'INFO',
          linkView: 'settings',
        });
      }
      res.json({
        message: 'If an account matches this email, your administrator has been notified to reset your password.',
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      res.status(500).json({ error: 'Unable to submit reset request.' });
    }
  });

  app.put('/api/auth/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        fullName: z.string().min(2).max(100).optional(),
        phone: z.string().max(30).optional().nullable(),
        department: z.string().max(80).optional().nullable(),
        avatarUrl: z.string().max(650_000).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid profile fields.' });
        return;
      }
      const updates: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
      if (parsed.data.fullName !== undefined) updates.fullName = parsed.data.fullName.trim();
      if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone?.trim() || null;
      if (parsed.data.department !== undefined) updates.department = parsed.data.department?.trim() || null;
      if (parsed.data.avatarUrl !== undefined) updates.avatarUrl = sanitizeAvatarUrl(parsed.data.avatarUrl);

      const [updated] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, req.authUser!.id))
        .returning();

      res.json({ user: sanitizeUser(updated), message: 'Profile updated.' });
    } catch (err) {
      console.error('Profile update failed:', err);
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        currentPassword: z.string().optional(),
        newPassword: z.string().min(8).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'New password must be at least 8 characters.' });
        return;
      }
      const rows = await db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1);
      if (rows.length === 0) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      const userRow = rows[0];
      if (userRow.passwordHash && (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, userRow.passwordHash))) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      await db
        .update(users)
        .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
        .where(eq(users.id, userRow.id));

      res.json({ message: 'Password updated successfully.' });
    } catch (err) {
      console.error('Password change error:', err);
      res.status(500).json({ error: 'Unable to change password.' });
    }
  });

  // ------------------------------------------------------------------
  // ADMIN & SUPER ADMIN: SETTINGS, USERS, DEMO SEED
  // ------------------------------------------------------------------
  app.get('/api/settings', requireAuth, async (_req, res) => {
    try {
      const settings = await getInstitutionSettings();
      res.json({ settings });
    } catch (err) {
      console.error('Settings get error:', err);
      res.status(500).json({ error: 'Unable to fetch settings.' });
    }
  });

  app.put('/api/settings', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        institutionName: z.string().min(2).max(120),
        institutionLogo: z.string().max(650_000).optional().nullable(),
        academicYear: z.string().min(4).max(20),
        minAttendancePct: z.number().int().min(30).max(100),
        workingDays: z.array(z.string()).min(1).max(7),
        classStartTime: z.string().regex(/^\d{2}:\d{2}$/),
        classEndTime: z.string().regex(/^\d{2}:\d{2}$/),
        lateGraceMinutes: z.number().int().min(0).max(120),
        allowCorrectionRequests: z.boolean(),
        allowQrAttendance: z.boolean(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings.' });
        return;
      }
      await ensureDefaultSettings();
      const existing = await db.select().from(attendanceSettings).limit(1);
      const [updated] = await db
        .update(attendanceSettings)
        .set({
          institutionName: parsed.data.institutionName.trim(),
          institutionLogo: sanitizeAvatarUrl(parsed.data.institutionLogo),
          academicYear: parsed.data.academicYear.trim(),
          minAttendancePct: parsed.data.minAttendancePct,
          workingDays: JSON.stringify(parsed.data.workingDays),
          classStartTime: parsed.data.classStartTime,
          classEndTime: parsed.data.classEndTime,
          lateGraceMinutes: parsed.data.lateGraceMinutes,
          allowCorrectionRequests: parsed.data.allowCorrectionRequests,
          allowQrAttendance: parsed.data.allowQrAttendance,
          updatedAt: new Date(),
        })
        .where(eq(attendanceSettings.id, existing[0].id))
        .returning();

      res.json({
        settings: { ...updated, workingDays: parsed.data.workingDays },
        message: 'Institution settings saved.',
      });
    } catch (err) {
      console.error('Settings update error:', err);
      res.status(500).json({ error: 'Unable to save settings.' });
    }
  });

  app.get('/api/admin/users', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const rows = await db.select().from(users).orderBy(desc(users.createdAt));
      res.json({ users: rows.map(sanitizeUser) });
    } catch (err) {
      console.error('List users error:', err);
      res.status(500).json({ error: 'Unable to load users.' });
    }
  });

  app.put('/api/admin/users/:id/role', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isFinite(targetId)) {
        res.status(400).json({ error: 'Invalid user ID.' });
        return;
      }
      const schema = z.object({
        role: z.enum(['super_admin', 'admin', 'teacher', 'student']),
        isActive: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid role specification.' });
        return;
      }
      if (parsed.data.role === 'super_admin' && req.authUser!.role !== 'super_admin') {
        res.status(403).json({ error: 'Only a Super Admin can assign the Super Admin role.' });
        return;
      }
      const updates: Partial<typeof users.$inferInsert> = {
        role: parsed.data.role,
        updatedAt: new Date(),
      };
      if (parsed.data.isActive !== undefined) updates.isActive = parsed.data.isActive;
      const [updated] = await db.update(users).set(updates).where(eq(users.id, targetId)).returning();
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ user: sanitizeUser(updated), message: 'User permissions updated.' });
    } catch (err) {
      console.error('Role update error:', err);
      res.status(500).json({ error: 'Unable to update user role.' });
    }
  });

  app.post('/api/admin/users/:id/reset-password', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const targetId = Number(req.params.id);
      const schema = z.object({ newPassword: z.string().min(8).max(128) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || !Number.isFinite(targetId)) {
        res.status(400).json({ error: 'Password must be at least 8 characters.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({ passwordHash: hashPassword(parsed.data.newPassword), updatedAt: new Date() })
        .where(eq(users.id, targetId))
        .returning({ id: users.id, email: users.email });
      if (!updated) {
        res.status(404).json({ error: 'User not found.' });
        return;
      }
      res.json({ message: `Password reset for ${updated.email}.` });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Unable to reset password.' });
    }
  });

  app.post('/api/admin/seed-demo', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const result = await seedDemoInstitution(req.authUser!.id);
      res.json(result);
    } catch (err) {
      console.error('Seed demo error:', err);
      res.status(500).json({ error: 'Unable to load sample demo data.' });
    }
  });

  app.delete('/api/admin/clear-demo', requireAuth, requireRole('super_admin', 'admin'), async (_req, res) => {
    try {
      const result = await clearDemoInstitution();
      res.json(result);
    } catch (err) {
      console.error('Clear demo error:', err);
      res.status(500).json({ error: 'Unable to remove sample demo data.' });
    }
  });

  // ------------------------------------------------------------------
  // CLASSES, SECTIONS & SUBJECTS
  // ------------------------------------------------------------------
  app.get('/api/classes', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const [allClasses, allSections, allSubjects, allStudents] = await Promise.all([
        db.select().from(classes).orderBy(classes.name),
        db.select().from(sections).orderBy(sections.name),
        db.select().from(subjects).orderBy(subjects.name),
        db.select({ classId: students.classId, sectionId: students.sectionId }).from(students),
      ]);

      let allowedClassIds: Set<number> | null = null;
      let allowedSectionIds: Set<number> | null = null;
      let allowedSubjectIds: Set<number> | null = null;

      if (user.role === 'teacher') {
        const teacher = await getTeacherForUser(user.id);
        if (teacher) {
          const assigns = await db
            .select()
            .from(teacherAssignments)
            .where(eq(teacherAssignments.teacherId, teacher.id));
          allowedClassIds = new Set(assigns.map((a) => a.classId));
          allowedSectionIds = new Set(assigns.map((a) => a.sectionId));
          allowedSubjectIds = new Set(assigns.map((a) => a.subjectId));
        } else {
          allowedClassIds = new Set();
          allowedSectionIds = new Set();
          allowedSubjectIds = new Set();
        }
      }

      const filteredClasses = allowedClassIds
        ? allClasses.filter((c) => allowedClassIds!.has(c.id))
        : allClasses;

      const enriched = filteredClasses.map((cls) => ({
        ...cls,
        studentCount: allStudents.filter((st) => st.classId === cls.id).length,
        sections: allSections
          .filter((sec) => sec.classId === cls.id && (!allowedSectionIds || allowedSectionIds.has(sec.id)))
          .map((sec) => ({
            ...sec,
            studentCount: allStudents.filter((st) => st.sectionId === sec.id).length,
          })),
        subjects: allSubjects.filter(
          (sub) => sub.classId === cls.id && (!allowedSubjectIds || allowedSubjectIds.has(sub.id)),
        ),
      }));

      res.json({ classes: enriched });
    } catch (err) {
      console.error('List classes error:', err);
      res.status(500).json({ error: 'Unable to load classes.' });
    }
  });

  app.post('/api/classes', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        name: z.string().min(2).max(100),
        code: z.string().min(2).max(30),
        department: z.string().min(2).max(80),
        academicYear: z.string().min(4).max(20),
        description: z.string().max(300).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid class data.' });
        return;
      }
      const [created] = await db
        .insert(classes)
        .values({
          name: parsed.data.name.trim(),
          code: parsed.data.code.trim().toUpperCase(),
          department: parsed.data.department.trim(),
          academicYear: parsed.data.academicYear.trim(),
          description: parsed.data.description?.trim() || null,
        })
        .returning();
      res.status(201).json({ classItem: created });
    } catch (err) {
      console.error('Create class error:', err);
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to create class.') });
    }
  });

  app.put('/api/classes/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        name: z.string().min(2).max(100),
        code: z.string().min(2).max(30),
        department: z.string().min(2).max(80),
        academicYear: z.string().min(4).max(20),
        description: z.string().max(300).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || !Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid class update payload.' });
        return;
      }
      const [updated] = await db
        .update(classes)
        .set({
          name: parsed.data.name.trim(),
          code: parsed.data.code.trim().toUpperCase(),
          department: parsed.data.department.trim(),
          academicYear: parsed.data.academicYear.trim(),
          description: parsed.data.description?.trim() || null,
        })
        .where(eq(classes.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Class not found.' });
        return;
      }
      res.json({ classItem: updated });
    } catch (err) {
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to update class.') });
    }
  });

  app.delete('/api/classes/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid class ID.' });
        return;
      }
      await db.delete(classes).where(eq(classes.id, id));
      res.json({ message: 'Class deleted.' });
    } catch (err) {
      res.status(500).json({ error: 'Unable to delete class.' });
    }
  });

  app.post('/api/sections', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        classId: z.number().int().positive(),
        name: z.string().min(1).max(30),
        roomNumber: z.string().max(40).optional().nullable(),
        capacity: z.number().int().min(1).max(500).default(40),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid section payload.' });
        return;
      }
      const [created] = await db
        .insert(sections)
        .values({
          classId: parsed.data.classId,
          name: parsed.data.name.trim(),
          roomNumber: parsed.data.roomNumber?.trim() || null,
          capacity: parsed.data.capacity,
        })
        .returning();
      res.status(201).json({ section: created });
    } catch (err) {
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to create section.') });
    }
  });

  app.delete('/api/sections/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      await db.delete(sections).where(eq(sections.id, Number(req.params.id)));
      res.json({ message: 'Section deleted.' });
    } catch {
      res.status(500).json({ error: 'Unable to delete section.' });
    }
  });

  app.get('/api/subjects', requireAuth, async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: subjects.id,
          classId: subjects.classId,
          className: classes.name,
          classCode: classes.code,
          name: subjects.name,
          code: subjects.code,
          department: subjects.department,
          credits: subjects.credits,
          isDemo: subjects.isDemo,
        })
        .from(subjects)
        .innerJoin(classes, eq(subjects.classId, classes.id))
        .orderBy(subjects.name);
      res.json({ subjects: rows });
    } catch (err) {
      console.error('List subjects error:', err);
      res.status(500).json({ error: 'Unable to load subjects.' });
    }
  });

  app.post('/api/subjects', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        classId: z.number().int().positive(),
        name: z.string().min(2).max(100),
        code: z.string().min(2).max(30),
        department: z.string().min(2).max(80),
        credits: z.number().int().min(1).max(12).default(3),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid subject payload.' });
        return;
      }
      const [created] = await db
        .insert(subjects)
        .values({
          classId: parsed.data.classId,
          name: parsed.data.name.trim(),
          code: parsed.data.code.trim().toUpperCase(),
          department: parsed.data.department.trim(),
          credits: parsed.data.credits,
        })
        .returning();
      res.status(201).json({ subject: created });
    } catch (err) {
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to create subject.') });
    }
  });

  app.put('/api/subjects/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        classId: z.number().int().positive(),
        name: z.string().min(2).max(100),
        code: z.string().min(2).max(30),
        department: z.string().min(2).max(80),
        credits: z.number().int().min(1).max(12),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || !Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid subject update payload.' });
        return;
      }
      const [updated] = await db
        .update(subjects)
        .set({
          classId: parsed.data.classId,
          name: parsed.data.name.trim(),
          code: parsed.data.code.trim().toUpperCase(),
          department: parsed.data.department.trim(),
          credits: parsed.data.credits,
        })
        .where(eq(subjects.id, id))
        .returning();
      res.json({ subject: updated });
    } catch (err) {
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to update subject.') });
    }
  });

  app.delete('/api/subjects/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      await db.delete(subjects).where(eq(subjects.id, Number(req.params.id)));
      res.json({ message: 'Subject deleted.' });
    } catch {
      res.status(500).json({ error: 'Unable to delete subject.' });
    }
  });

  // ------------------------------------------------------------------
  // TEACHERS & ASSIGNMENTS
  // ------------------------------------------------------------------
  app.get('/api/teachers', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (_req, res) => {
    try {
      const teacherRows = await db
        .select({
          id: teachers.id,
          userId: teachers.userId,
          employeeId: teachers.employeeId,
          department: teachers.department,
          designation: teachers.designation,
          phone: teachers.phone,
          joiningDate: teachers.joiningDate,
          isDemo: teachers.isDemo,
          fullName: users.fullName,
          email: users.email,
          avatarUrl: users.avatarUrl,
          isActive: users.isActive,
        })
        .from(teachers)
        .innerJoin(users, eq(teachers.userId, users.id))
        .orderBy(users.fullName);

      const assignRows = await db
        .select({
          id: teacherAssignments.id,
          teacherId: teacherAssignments.teacherId,
          classId: teacherAssignments.classId,
          className: classes.name,
          sectionId: teacherAssignments.sectionId,
          sectionName: sections.name,
          subjectId: teacherAssignments.subjectId,
          subjectName: subjects.name,
          subjectCode: subjects.code,
          canMarkAttendance: teacherAssignments.canMarkAttendance,
        })
        .from(teacherAssignments)
        .innerJoin(classes, eq(teacherAssignments.classId, classes.id))
        .innerJoin(sections, eq(teacherAssignments.sectionId, sections.id))
        .innerJoin(subjects, eq(teacherAssignments.subjectId, subjects.id));

      const activityCounts = await db
        .select({
          markedByUserId: attendance.markedByUserId,
          count: sql<number>`count(*)::int`,
        })
        .from(attendance)
        .groupBy(attendance.markedByUserId);

      const countMap = new Map(activityCounts.map((r) => [r.markedByUserId, r.count]));

      res.json({
        teachers: teacherRows.map((t) => ({
          ...t,
          attendanceMarkedCount: countMap.get(t.userId) ?? 0,
          assignments: assignRows.filter((a) => a.teacherId === t.id),
        })),
      });
    } catch (err) {
      console.error('List teachers error:', err);
      res.status(500).json({ error: 'Unable to load teachers.' });
    }
  });

  app.post('/api/teachers', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        fullName: z.string().min(2).max(100),
        email: z.string().email().max(160),
        employeeId: z.string().min(2).max(40),
        department: z.string().min(2).max(80),
        designation: z.string().min(2).max(80).default('Faculty'),
        phone: z.string().max(30).optional().nullable(),
        joiningDate: z.string().optional().nullable(),
        password: z.string().min(8).max(128).optional(),
        avatarUrl: z.string().max(650_000).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid teacher data.' });
        return;
      }
      const email = parsed.data.email.trim().toLowerCase();
      const [userRow] = await db
        .insert(users)
        .values({
          email,
          username: parsed.data.employeeId.trim().toLowerCase(),
          passwordHash: parsed.data.password ? hashPassword(parsed.data.password) : null,
          fullName: parsed.data.fullName.trim(),
          role: 'teacher',
          department: parsed.data.department.trim(),
          phone: parsed.data.phone?.trim() || null,
          avatarUrl: sanitizeAvatarUrl(parsed.data.avatarUrl),
          isActive: true,
        })
        .returning();

      const [teacherRow] = await db
        .insert(teachers)
        .values({
          userId: userRow.id,
          employeeId: parsed.data.employeeId.trim().toUpperCase(),
          department: parsed.data.department.trim(),
          designation: parsed.data.designation.trim(),
          phone: parsed.data.phone?.trim() || null,
          joiningDate: parsed.data.joiningDate || new Date().toISOString().slice(0, 10),
        })
        .returning();

      res.status(201).json({ teacher: { ...teacherRow, fullName: userRow.fullName, email: userRow.email } });
    } catch (err) {
      console.error('Create teacher error:', err);
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to create teacher.') });
    }
  });

  app.put('/api/teachers/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        fullName: z.string().min(2).max(100),
        employeeId: z.string().min(2).max(40),
        department: z.string().min(2).max(80),
        designation: z.string().min(2).max(80),
        phone: z.string().max(30).optional().nullable(),
        joiningDate: z.string().optional().nullable(),
        avatarUrl: z.string().max(650_000).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || !Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid teacher update payload.' });
        return;
      }
      const existing = await db.select().from(teachers).where(eq(teachers.id, id)).limit(1);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Teacher not found.' });
        return;
      }
      const userUpdates: Partial<typeof users.$inferInsert> = {
        fullName: parsed.data.fullName.trim(),
        department: parsed.data.department.trim(),
        phone: parsed.data.phone?.trim() || null,
        updatedAt: new Date(),
      };
      if (parsed.data.avatarUrl !== undefined) {
        userUpdates.avatarUrl = sanitizeAvatarUrl(parsed.data.avatarUrl);
      }
      await db.update(users).set(userUpdates).where(eq(users.id, existing[0].userId));

      const [updated] = await db
        .update(teachers)
        .set({
          employeeId: parsed.data.employeeId.trim().toUpperCase(),
          department: parsed.data.department.trim(),
          designation: parsed.data.designation.trim(),
          phone: parsed.data.phone?.trim() || null,
          joiningDate: parsed.data.joiningDate || null,
        })
        .where(eq(teachers.id, id))
        .returning();
      res.json({ teacher: updated });
    } catch (err) {
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to update teacher.') });
    }
  });

  app.delete('/api/teachers/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.select().from(teachers).where(eq(teachers.id, id)).limit(1);
      if (existing.length > 0) {
        await db.delete(users).where(eq(users.id, existing[0].userId));
      }
      res.json({ message: 'Teacher deleted.' });
    } catch {
      res.status(500).json({ error: 'Unable to delete teacher.' });
    }
  });

  app.post('/api/assignments', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        teacherId: z.number().int().positive(),
        classId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        canMarkAttendance: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid assignment data.' });
        return;
      }
      const [created] = await db
        .insert(teacherAssignments)
        .values(parsed.data)
        .onConflictDoUpdate({
          target: [
            teacherAssignments.teacherId,
            teacherAssignments.classId,
            teacherAssignments.sectionId,
            teacherAssignments.subjectId,
          ],
          set: { canMarkAttendance: parsed.data.canMarkAttendance },
        })
        .returning();
      res.status(201).json({ assignment: created });
    } catch (err) {
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to assign teacher.') });
    }
  });

  app.delete('/api/assignments/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      await db.delete(teacherAssignments).where(eq(teacherAssignments.id, Number(req.params.id)));
      res.json({ message: 'Assignment removed.' });
    } catch {
      res.status(500).json({ error: 'Unable to remove assignment.' });
    }
  });

  // ------------------------------------------------------------------
  // STUDENTS & CSV IMPORT
  // ------------------------------------------------------------------
  app.get('/api/students', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const classIdFilter = req.query.classId ? Number(req.query.classId) : null;
      const sectionIdFilter = req.query.sectionId ? Number(req.query.sectionId) : null;
      const departmentFilter = typeof req.query.department === 'string' && req.query.department !== 'ALL' ? req.query.department : null;

      let teacherSectionIds: Set<number> | null = null;
      if (user.role === 'teacher') {
        const teacher = await getTeacherForUser(user.id);
        if (!teacher) {
          res.json({ students: [] });
          return;
        }
        const assigns = await db
          .select({ sectionId: teacherAssignments.sectionId })
          .from(teacherAssignments)
          .where(eq(teacherAssignments.teacherId, teacher.id));
        teacherSectionIds = new Set(assigns.map((a) => a.sectionId));
      }

      const rows = await db
        .select({
          id: students.id,
          userId: students.userId,
          studentCode: students.studentCode,
          rollNumber: students.rollNumber,
          classId: students.classId,
          sectionId: students.sectionId,
          className: classes.name,
          sectionName: sections.name,
          department: students.department,
          academicYear: students.academicYear,
          phone: students.phone,
          guardianName: students.guardianName,
          guardianPhone: students.guardianPhone,
          qrSecret: students.qrSecret,
          isDemo: students.isDemo,
          fullName: users.fullName,
          email: users.email,
          avatarUrl: users.avatarUrl,
          isActive: users.isActive,
        })
        .from(students)
        .innerJoin(users, eq(students.userId, users.id))
        .leftJoin(classes, eq(students.classId, classes.id))
        .leftJoin(sections, eq(students.sectionId, sections.id))
        .orderBy(students.rollNumber, users.fullName);

      // Compute real attendance percentage per student
      const allAtt = await db
        .select({ studentId: attendance.studentId, status: attendance.status })
        .from(attendance);
      const statsMap = new Map<number, { total: number; weighted: number; absent: number }>();
      for (const a of allAtt) {
        const cur = statsMap.get(a.studentId) ?? { total: 0, weighted: 0, absent: 0 };
        cur.total += 1;
        cur.weighted += isPresentWeighted(a.status);
        if (a.status === 'ABSENT') cur.absent += 1;
        statsMap.set(a.studentId, cur);
      }

      const filtered = rows
        .filter((s) => !teacherSectionIds || (s.sectionId !== null && teacherSectionIds.has(s.sectionId)))
        .filter((s) => !classIdFilter || s.classId === classIdFilter)
        .filter((s) => !sectionIdFilter || s.sectionId === sectionIdFilter)
        .filter((s) => !departmentFilter || s.department === departmentFilter)
        .map((s) => {
          const st = statsMap.get(s.id) ?? { total: 0, weighted: 0, absent: 0 };
          return {
            ...s,
            totalDays: st.total,
            absentDays: st.absent,
            attendancePct: st.total > 0 ? Math.round((st.weighted / st.total) * 1000) / 10 : null,
          };
        });

      res.json({ students: filtered });
    } catch (err) {
      console.error('List students error:', err);
      res.status(500).json({ error: 'Unable to load students.' });
    }
  });

  app.post('/api/students', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        fullName: z.string().min(2).max(100),
        email: z.string().email().max(160),
        studentCode: z.string().min(2).max(40),
        rollNumber: z.string().min(1).max(20),
        classId: z.number().int().positive().nullable().optional(),
        sectionId: z.number().int().positive().nullable().optional(),
        department: z.string().min(2).max(80),
        academicYear: z.string().min(4).max(20),
        phone: z.string().max(30).optional().nullable(),
        guardianName: z.string().max(100).optional().nullable(),
        guardianPhone: z.string().max(30).optional().nullable(),
        password: z.string().min(8).max(128).optional(),
        avatarUrl: z.string().max(650_000).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid student data.' });
        return;
      }
      const email = parsed.data.email.trim().toLowerCase();
      const [userRow] = await db
        .insert(users)
        .values({
          email,
          username: parsed.data.studentCode.trim().toLowerCase(),
          passwordHash: parsed.data.password ? hashPassword(parsed.data.password) : null,
          fullName: parsed.data.fullName.trim(),
          role: 'student',
          department: parsed.data.department.trim(),
          phone: parsed.data.phone?.trim() || null,
          avatarUrl: sanitizeAvatarUrl(parsed.data.avatarUrl),
          isActive: true,
        })
        .returning();

      const [studentRow] = await db
        .insert(students)
        .values({
          userId: userRow.id,
          studentCode: parsed.data.studentCode.trim().toUpperCase(),
          rollNumber: parsed.data.rollNumber.trim(),
          classId: parsed.data.classId ?? null,
          sectionId: parsed.data.sectionId ?? null,
          department: parsed.data.department.trim(),
          academicYear: parsed.data.academicYear.trim(),
          phone: parsed.data.phone?.trim() || null,
          guardianName: parsed.data.guardianName?.trim() || null,
          guardianPhone: parsed.data.guardianPhone?.trim() || null,
          qrSecret: generateQrSecret(),
        })
        .returning();

      res.status(201).json({
        student: { ...studentRow, fullName: userRow.fullName, email: userRow.email, avatarUrl: userRow.avatarUrl },
      });
    } catch (err) {
      console.error('Create student error:', err);
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to create student.') });
    }
  });

  app.put('/api/students/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        fullName: z.string().min(2).max(100),
        studentCode: z.string().min(2).max(40),
        rollNumber: z.string().min(1).max(20),
        classId: z.number().int().positive().nullable().optional(),
        sectionId: z.number().int().positive().nullable().optional(),
        department: z.string().min(2).max(80),
        academicYear: z.string().min(4).max(20),
        phone: z.string().max(30).optional().nullable(),
        guardianName: z.string().max(100).optional().nullable(),
        guardianPhone: z.string().max(30).optional().nullable(),
        avatarUrl: z.string().max(650_000).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || !Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid student update payload.' });
        return;
      }
      const existing = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (existing.length === 0) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }
      const userUpdates: Partial<typeof users.$inferInsert> = {
        fullName: parsed.data.fullName.trim(),
        department: parsed.data.department.trim(),
        phone: parsed.data.phone?.trim() || null,
        updatedAt: new Date(),
      };
      if (parsed.data.avatarUrl !== undefined) {
        userUpdates.avatarUrl = sanitizeAvatarUrl(parsed.data.avatarUrl);
      }
      await db.update(users).set(userUpdates).where(eq(users.id, existing[0].userId));

      const [updated] = await db
        .update(students)
        .set({
          studentCode: parsed.data.studentCode.trim().toUpperCase(),
          rollNumber: parsed.data.rollNumber.trim(),
          classId: parsed.data.classId ?? null,
          sectionId: parsed.data.sectionId ?? null,
          department: parsed.data.department.trim(),
          academicYear: parsed.data.academicYear.trim(),
          phone: parsed.data.phone?.trim() || null,
          guardianName: parsed.data.guardianName?.trim() || null,
          guardianPhone: parsed.data.guardianPhone?.trim() || null,
        })
        .where(eq(students.id, id))
        .returning();
      res.json({ student: updated });
    } catch (err) {
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to update student.') });
    }
  });

  app.delete('/api/students/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const id = Number(req.params.id);
      const existing = await db.select().from(students).where(eq(students.id, id)).limit(1);
      if (existing.length > 0) {
        await db.delete(users).where(eq(users.id, existing[0].userId));
      }
      res.json({ message: 'Student deleted.' });
    } catch {
      res.status(500).json({ error: 'Unable to delete student.' });
    }
  });

  app.post('/api/students/import', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        rows: z.array(
          z.object({
            fullName: z.string().min(2).max(100),
            email: z.string().email().max(160),
            studentCode: z.string().min(2).max(40),
            rollNumber: z.string().min(1).max(20),
            department: z.string().min(2).max(80),
            academicYear: z.string().min(4).max(20).default('2026-2027'),
            phone: z.string().max(30).optional().nullable(),
            classId: z.number().int().positive().nullable().optional(),
            sectionId: z.number().int().positive().nullable().optional(),
          }),
        ).min(1).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid CSV rows.' });
        return;
      }

      let imported = 0;
      const errors: string[] = [];
      for (const row of parsed.data.rows) {
        try {
          const email = row.email.trim().toLowerCase();
          const [u] = await db
            .insert(users)
            .values({
              email,
              username: row.studentCode.trim().toLowerCase(),
              fullName: row.fullName.trim(),
              role: 'student',
              department: row.department.trim(),
              phone: row.phone?.trim() || null,
              isActive: true,
            })
            .returning();
          await db.insert(students).values({
            userId: u.id,
            studentCode: row.studentCode.trim().toUpperCase(),
            rollNumber: row.rollNumber.trim(),
            classId: row.classId ?? null,
            sectionId: row.sectionId ?? null,
            department: row.department.trim(),
            academicYear: row.academicYear.trim(),
            phone: row.phone?.trim() || null,
            qrSecret: generateQrSecret(),
          });
          imported++;
        } catch {
          errors.push(`Skipped duplicate or invalid record: ${row.email}`);
        }
      }
      res.json({ imported, errors, message: `Imported ${imported} student(s).` });
    } catch (err) {
      console.error('CSV import error:', err);
      res.status(500).json({ error: 'Unable to import students.' });
    }
  });

  // ------------------------------------------------------------------
  // SMART ATTENDANCE REGISTER
  // ------------------------------------------------------------------
  app.get('/api/attendance/register', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const classId = Number(req.query.classId);
      const sectionId = Number(req.query.sectionId);
      const subjectId = Number(req.query.subjectId);
      const date = String(req.query.date || '');

      if (!Number.isFinite(classId) || !Number.isFinite(sectionId) || !Number.isFinite(subjectId) || !isValidDateStr(date)) {
        res.status(400).json({ error: 'Please select valid class, section, subject, and date.' });
        return;
      }

      if (req.authUser!.role === 'teacher') {
        const ok = await teacherCanAccess(req.authUser!.id, classId, sectionId, subjectId);
        if (!ok) {
          res.status(403).json({ error: 'You are not assigned to mark attendance for this class/subject.' });
          return;
        }
      }

      const roster = await db
        .select({
          studentId: students.id,
          studentCode: students.studentCode,
          rollNumber: students.rollNumber,
          fullName: users.fullName,
          email: users.email,
          avatarUrl: users.avatarUrl,
        })
        .from(students)
        .innerJoin(users, eq(students.userId, users.id))
        .where(and(eq(students.classId, classId), eq(students.sectionId, sectionId)))
        .orderBy(students.rollNumber, users.fullName);

      const existing = await db
        .select()
        .from(attendance)
        .where(
          and(
            eq(attendance.classId, classId),
            eq(attendance.sectionId, sectionId),
            eq(attendance.subjectId, subjectId),
            eq(attendance.date, date),
          ),
        );

      const existingMap = new Map(existing.map((r) => [r.studentId, r]));

      const entries = roster.map((r) => {
        const rec = existingMap.get(r.studentId);
        return {
          ...r,
          attendanceId: rec?.id ?? null,
          status: rec?.status ?? null,
          source: rec?.source ?? null,
          remarks: rec?.remarks ?? '',
          markedAt: rec?.markedAt ?? null,
        };
      });

      const activeSessions = await db
        .select()
        .from(attendanceSessions)
        .where(
          and(
            eq(attendanceSessions.classId, classId),
            eq(attendanceSessions.sectionId, sectionId),
            eq(attendanceSessions.subjectId, subjectId),
            eq(attendanceSessions.date, date),
            eq(attendanceSessions.isActive, true),
          ),
        )
        .orderBy(desc(attendanceSessions.createdAt))
        .limit(1);

      res.json({
        date,
        alreadyMarkedCount: existing.length,
        entries,
        activeSession: activeSessions[0] && activeSessions[0].expiresAt > new Date() ? activeSessions[0] : null,
      });
    } catch (err) {
      console.error('Register load error:', err);
      res.status(500).json({ error: 'Unable to load attendance register.' });
    }
  });

  app.post('/api/attendance/bulk', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        classId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        entries: z.array(
          z.object({
            studentId: z.number().int().positive(),
            status: z.enum(ATTENDANCE_STATUSES),
            remarks: z.string().max(240).optional().nullable(),
          }),
        ).min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid attendance submission.' });
        return;
      }

      const { classId, sectionId, subjectId, date, entries } = parsed.data;
      if (req.authUser!.role === 'teacher') {
        const ok = await teacherCanAccess(req.authUser!.id, classId, sectionId, subjectId);
        if (!ok) {
          res.status(403).json({ error: 'Permission denied: class/subject is outside your assignment.' });
          return;
        }
      }

      // Check settings for duplicate / update handling — uses atomic upsert on unique(studentId, subjectId, date)
      for (const entry of entries) {
        await db
          .insert(attendance)
          .values({
            studentId: entry.studentId,
            classId,
            sectionId,
            subjectId,
            date,
            status: entry.status,
            source: 'MANUAL',
            remarks: entry.remarks?.trim() || null,
            markedByUserId: req.authUser!.id,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [attendance.studentId, attendance.subjectId, attendance.date],
            set: {
              status: entry.status,
              remarks: entry.remarks?.trim() || null,
              markedByUserId: req.authUser!.id,
              updatedAt: new Date(),
            },
          });
      }

      // Check low attendance threshold and create alert notifications if needed
      const settings = await getInstitutionSettings();
      const studentIds = entries.map((e) => e.studentId);
      const statsRows = await db
        .select({
          studentId: attendance.studentId,
          status: attendance.status,
        })
        .from(attendance)
        .where(inArray(attendance.studentId, studentIds));

      const map = new Map<number, { total: number; weighted: number }>();
      for (const r of statsRows) {
        const cur = map.get(r.studentId) ?? { total: 0, weighted: 0 };
        cur.total += 1;
        cur.weighted += isPresentWeighted(r.status);
        map.set(r.studentId, cur);
      }

      for (const sid of studentIds) {
        const st = map.get(sid);
        if (st && st.total >= 3) {
          const pct = (st.weighted / st.total) * 100;
          if (pct < settings.minAttendancePct) {
            const stRow = await db
              .select({ userId: students.userId })
              .from(students)
              .where(eq(students.id, sid))
              .limit(1);
            if (stRow[0]) {
              const recentAlert = await db
                .select({ id: notifications.id })
                .from(notifications)
                .where(
                  and(
                    eq(notifications.userId, stRow[0].userId),
                    eq(notifications.type, 'ALERT'),
                    gte(notifications.createdAt, new Date(Date.now() - 24 * 3600 * 1000)),
                  ),
                )
                .limit(1);
              if (recentAlert.length === 0) {
                await db.insert(notifications).values({
                  userId: stRow[0].userId,
                  title: 'Low Attendance Warning',
                  message: `Your overall attendance is ${pct.toFixed(1)}%, below the ${settings.minAttendancePct}% requirement.`,
                  type: 'ALERT',
                  linkView: 'dashboard',
                });
              }
            }
          }
        }
      }

      res.json({ saved: entries.length, message: `Attendance saved for ${entries.length} student(s).` });
    } catch (err) {
      console.error('Bulk attendance error:', err);
      res.status(500).json({ error: 'Unable to save attendance register.' });
    }
  });

  // ------------------------------------------------------------------
  // QR ATTENDANCE SESSIONS (Authenticated Teacher/Admin Only)
  // ------------------------------------------------------------------
  app.post('/api/qr/sessions', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        classId: z.number().int().positive(),
        sectionId: z.number().int().positive(),
        subjectId: z.number().int().positive(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        durationMinutes: z.number().int().min(5).max(180).default(45),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid QR session payload.' });
        return;
      }

      const settings = await getInstitutionSettings();
      if (!settings.allowQrAttendance) {
        res.status(403).json({ error: 'QR attendance is currently disabled by institution settings.' });
        return;
      }

      const { classId, sectionId, subjectId, date, durationMinutes } = parsed.data;
      let teacherId: number | null = null;
      if (req.authUser!.role === 'teacher') {
        const ok = await teacherCanAccess(req.authUser!.id, classId, sectionId, subjectId);
        if (!ok) {
          res.status(403).json({ error: 'Permission denied for this class/subject.' });
          return;
        }
        const t = await getTeacherForUser(req.authUser!.id);
        teacherId = t?.id ?? null;
      }

      // Close previous active session for this exact slot
      await db
        .update(attendanceSessions)
        .set({ isActive: false })
        .where(
          and(
            eq(attendanceSessions.classId, classId),
            eq(attendanceSessions.sectionId, sectionId),
            eq(attendanceSessions.subjectId, subjectId),
            eq(attendanceSessions.date, date),
            eq(attendanceSessions.isActive, true),
          ),
        );

      const expiresAt = new Date(Date.now() + durationMinutes * 60 * 1000);
      const [session] = await db
        .insert(attendanceSessions)
        .values({
          classId,
          sectionId,
          subjectId,
          teacherId,
          date,
          sessionToken: generateSessionToken(),
          expiresAt,
          isActive: true,
          createdByUserId: req.authUser!.id,
        })
        .returning();

      res.status(201).json({ session, message: `QR attendance session active for ${durationMinutes} min.` });
    } catch (err) {
      console.error('QR session error:', err);
      res.status(500).json({ error: 'Unable to start QR attendance session.' });
    }
  });

  app.post('/api/qr/sessions/:id/close', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [session] = await db.select().from(attendanceSessions).where(eq(attendanceSessions.id, id)).limit(1);
      if (!session) {
        res.status(404).json({ error: 'QR session not found.' });
        return;
      }
      if (req.authUser!.role === 'teacher') {
        const ok = await teacherCanAccess(req.authUser!.id, session.classId, session.sectionId, session.subjectId);
        if (!ok) {
          res.status(403).json({ error: 'Permission denied.' });
          return;
        }
      }
      await db.update(attendanceSessions).set({ isActive: false }).where(eq(attendanceSessions.id, id));
      res.json({ message: 'QR session closed.' });
    } catch {
      res.status(500).json({ error: 'Unable to close QR session.' });
    }
  });

  app.post('/api/qr/scan', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        sessionToken: z.string().min(6).max(120),
        studentQrCode: z.string().min(4).max(200),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid QR scan payload.' });
        return;
      }

      const [session] = await db
        .select()
        .from(attendanceSessions)
        .where(eq(attendanceSessions.sessionToken, parsed.data.sessionToken.trim()))
        .limit(1);

      if (!session || !session.isActive || session.expiresAt < new Date()) {
        res.status(400).json({ error: 'QR session is invalid or expired. Start a new session.' });
        return;
      }

      if (req.authUser!.role === 'teacher') {
        const ok = await teacherCanAccess(req.authUser!.id, session.classId, session.sectionId, session.subjectId);
        if (!ok) {
          res.status(403).json({ error: 'You are not authorized to scan for this class.' });
          return;
        }
      }

      // Accept raw qrSecret or JSON payload `{ qrSecret }`
      let qrSecret = parsed.data.studentQrCode.trim();
      if (qrSecret.startsWith('{')) {
        try {
          const obj = JSON.parse(qrSecret) as { qrSecret?: string };
          if (obj.qrSecret) qrSecret = obj.qrSecret;
        } catch {
          // leave as raw string
        }
      }

      const [studentRow] = await db
        .select({
          id: students.id,
          classId: students.classId,
          sectionId: students.sectionId,
          studentCode: students.studentCode,
          rollNumber: students.rollNumber,
          fullName: users.fullName,
        })
        .from(students)
        .innerJoin(users, eq(students.userId, users.id))
        .where(eq(students.qrSecret, qrSecret))
        .limit(1);

      if (!studentRow) {
        res.status(404).json({ error: 'Unrecognized student QR token.' });
        return;
      }

      if (studentRow.classId !== session.classId || studentRow.sectionId !== session.sectionId) {
        res.status(400).json({ error: `${studentRow.fullName} is not enrolled in this class/section.` });
        return;
      }

      // Prevent duplicate scans
      const dup = await db
        .select({ id: attendance.id })
        .from(attendance)
        .where(
          and(
            eq(attendance.studentId, studentRow.id),
            eq(attendance.subjectId, session.subjectId),
            eq(attendance.date, session.date),
          ),
        )
        .limit(1);

      if (dup.length > 0) {
        res.status(409).json({
          duplicate: true,
          studentName: studentRow.fullName,
          error: `${studentRow.fullName} is already marked for this session.`,
        });
        return;
      }

      await db.insert(attendance).values({
        studentId: studentRow.id,
        classId: session.classId,
        sectionId: session.sectionId,
        subjectId: session.subjectId,
        date: session.date,
        status: 'PRESENT',
        source: 'QR',
        remarks: `Verified via QR session #${session.id}`,
        markedByUserId: req.authUser!.id,
      });

      res.status(201).json({
        student: studentRow,
        status: 'PRESENT',
        message: `${studentRow.fullName} (${studentRow.rollNumber}) marked PRESENT.`,
      });
    } catch (err) {
      console.error('QR scan error:', err);
      res.status(getErrStatus(err)).json({ error: safeErrorMessage(err, 'Unable to verify QR scan.') });
    }
  });

  // ------------------------------------------------------------------
  // DASHBOARDS (ADMIN / TEACHER / STUDENT)
  // ------------------------------------------------------------------
  app.get('/api/dashboard/admin', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const settings = await getInstitutionSettings();
      const targetDate = typeof req.query.date === 'string' && isValidDateStr(req.query.date)
        ? req.query.date
        : new Date().toISOString().slice(0, 10);
      const classIdFilter = req.query.classId && req.query.classId !== 'ALL' ? Number(req.query.classId) : null;
      const departmentFilter = typeof req.query.department === 'string' && req.query.department !== 'ALL'
        ? req.query.department
        : null;
      const yearFilter = typeof req.query.academicYear === 'string' && req.query.academicYear !== 'ALL'
        ? req.query.academicYear
        : null;

      const [allClasses, allTeachers, allStudents, allAtt, events] = await Promise.all([
        db.select().from(classes),
        db.select().from(teachers),
        db
          .select({
            id: students.id,
            fullName: users.fullName,
            studentCode: students.studentCode,
            rollNumber: students.rollNumber,
            classId: students.classId,
            className: classes.name,
            sectionName: sections.name,
            department: students.department,
            academicYear: students.academicYear,
            avatarUrl: users.avatarUrl,
          })
          .from(students)
          .innerJoin(users, eq(students.userId, users.id))
          .leftJoin(classes, eq(students.classId, classes.id))
          .leftJoin(sections, eq(students.sectionId, sections.id)),
        db
          .select({
            id: attendance.id,
            studentId: attendance.studentId,
            classId: attendance.classId,
            subjectId: attendance.subjectId,
            date: attendance.date,
            status: attendance.status,
            source: attendance.source,
            markedAt: attendance.markedAt,
            studentName: users.fullName,
            rollNumber: students.rollNumber,
            className: classes.name,
            subjectName: subjects.name,
          })
          .from(attendance)
          .innerJoin(students, eq(attendance.studentId, students.id))
          .innerJoin(users, eq(students.userId, users.id))
          .innerJoin(classes, eq(attendance.classId, classes.id))
          .innerJoin(subjects, eq(attendance.subjectId, subjects.id))
          .orderBy(desc(attendance.markedAt)),
        db.select().from(academicEvents).orderBy(academicEvents.eventDate).limit(8),
      ]);

      const filteredClasses = allClasses.filter((c) =>
        (!classIdFilter || c.id === classIdFilter) &&
        (!departmentFilter || c.department === departmentFilter) &&
        (!yearFilter || c.academicYear === yearFilter),
      );
      const classIdSet = new Set(filteredClasses.map((c) => c.id));

      const filteredStudents = allStudents.filter((s) =>
        (!classIdFilter || s.classId === classIdFilter) &&
        (!departmentFilter || s.department === departmentFilter) &&
        (!yearFilter || s.academicYear === yearFilter),
      );
      const studentIdSet = new Set(filteredStudents.map((s) => s.id));

      const filteredAtt = allAtt.filter((a) => studentIdSet.has(a.studentId) || (classIdSet.has(a.classId) && !departmentFilter && !yearFilter));

      // Today or latest marked date summary
      const datesDesc = [...new Set(filteredAtt.map((a) => a.date))].sort().reverse();
      const effectiveDate = filteredAtt.some((a) => a.date === targetDate)
        ? targetDate
        : (datesDesc[0] ?? targetDate);

      const todayRows = filteredAtt.filter((a) => a.date === effectiveDate);
      const presentToday = todayRows.filter((a) => a.status === 'PRESENT' || a.status === 'EXCUSED').length;
      const absentToday = todayRows.filter((a) => a.status === 'ABSENT').length;
      const lateToday = todayRows.filter((a) => a.status === 'LATE').length;
      const halfDayToday = todayRows.filter((a) => a.status === 'HALF_DAY').length;

      const totalAttCount = filteredAtt.length;
      const weightedSum = filteredAtt.reduce((acc, r) => acc + isPresentWeighted(r.status), 0);
      const overallPct = totalAttCount > 0 ? Math.round((weightedSum / totalAttCount) * 1000) / 10 : 0;

      // Daily trend (last 14 recorded dates)
      const trendDates = datesDesc.slice(0, 14).reverse();
      const dailyTrend = trendDates.map((dt) => {
        const recs = filteredAtt.filter((a) => a.date === dt);
        const w = recs.reduce((acc, r) => acc + isPresentWeighted(r.status), 0);
        return {
          date: dt,
          label: dt.slice(5),
          rate: recs.length ? Math.round((w / recs.length) * 1000) / 10 : 0,
          present: recs.filter((r) => r.status === 'PRESENT' || r.status === 'EXCUSED').length,
          absent: recs.filter((r) => r.status === 'ABSENT').length,
          late: recs.filter((r) => r.status === 'LATE').length,
        };
      });

      // Weekly rollup (last 7 days)
      const weeklyTrend = dailyTrend.slice(-7);

      // Class-wise comparison
      const classComparison = filteredClasses.map((cls) => {
        const recs = filteredAtt.filter((a) => a.classId === cls.id);
        const w = recs.reduce((acc, r) => acc + isPresentWeighted(r.status), 0);
        return {
          classId: cls.id,
          name: cls.code,
          fullName: cls.name,
          rate: recs.length ? Math.round((w / recs.length) * 1000) / 10 : 0,
          records: recs.length,
        };
      });

      // Low attendance students
      const stAgg = new Map<number, { total: number; weighted: number; absent: number }>();
      for (const r of filteredAtt) {
        const cur = stAgg.get(r.studentId) ?? { total: 0, weighted: 0, absent: 0 };
        cur.total += 1;
        cur.weighted += isPresentWeighted(r.status);
        if (r.status === 'ABSENT') cur.absent += 1;
        stAgg.set(r.studentId, cur);
      }

      const lowAttendance = filteredStudents
        .map((st) => {
          const agg = stAgg.get(st.id);
          if (!agg || agg.total === 0) return null;
          const pct = Math.round((agg.weighted / agg.total) * 1000) / 10;
          if (pct >= settings.minAttendancePct) return null;
          return {
            ...st,
            totalDays: agg.total,
            absentDays: agg.absent,
            attendancePct: pct,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => a.attendancePct - b.attendancePct);

      const departments = [...new Set(allClasses.map((c) => c.department))].sort();
      const academicYears = [...new Set(allClasses.map((c) => c.academicYear))].sort();
      const hasDemoData = allClasses.some((c) => c.isDemo);

      const pendingCorrectionsRes = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(correctionRequests)
        .where(eq(correctionRequests.status, 'PENDING'));

      res.json({
        kpis: {
          totalStudents: filteredStudents.length,
          totalTeachers: allTeachers.length,
          totalClasses: filteredClasses.length,
          presentToday,
          absentToday,
          lateToday,
          halfDayToday,
          overallPct,
          pendingCorrections: pendingCorrectionsRes[0]?.count ?? 0,
        },
        effectiveDate,
        minAttendancePct: settings.minAttendancePct,
        hasDemoData,
        dailyTrend,
        weeklyTrend,
        classComparison,
        recentAttendance: filteredAtt.slice(0, 10),
        lowAttendance,
        events,
        filterOptions: {
          classes: allClasses.map((c) => ({ id: c.id, name: c.name, code: c.code })),
          departments,
          academicYears,
        },
      });
    } catch (err) {
      console.error('Admin dashboard error:', err);
      res.status(500).json({ error: 'Unable to load dashboard analytics.' });
    }
  });

  app.get('/api/dashboard/teacher', requireAuth, requireRole('teacher'), async (req: AuthRequest, res) => {
    try {
      const teacher = await getTeacherForUser(req.authUser!.id);
      if (!teacher) {
        res.json({ assignedClasses: [], todayMarked: 0, pendingCorrections: 0, lowAttendance: [], recentRecords: [] });
        return;
      }

      const settings = await getInstitutionSettings();
      const assigns = await db
        .select({
          id: teacherAssignments.id,
          classId: teacherAssignments.classId,
          className: classes.name,
          classCode: classes.code,
          sectionId: teacherAssignments.sectionId,
          sectionName: sections.name,
          roomNumber: sections.roomNumber,
          subjectId: teacherAssignments.subjectId,
          subjectName: subjects.name,
          subjectCode: subjects.code,
          canMarkAttendance: teacherAssignments.canMarkAttendance,
        })
        .from(teacherAssignments)
        .innerJoin(classes, eq(teacherAssignments.classId, classes.id))
        .innerJoin(sections, eq(teacherAssignments.sectionId, sections.id))
        .innerJoin(subjects, eq(teacherAssignments.subjectId, subjects.id))
        .where(eq(teacherAssignments.teacherId, teacher.id));

      const sectionIds = [...new Set(assigns.map((a) => a.sectionId))];
      const subjectIds = [...new Set(assigns.map((a) => a.subjectId))];

      const today = new Date().toISOString().slice(0, 10);
      const todayRows = subjectIds.length
        ? await db
            .select()
            .from(attendance)
            .where(and(eq(attendance.date, today), inArray(attendance.subjectId, subjectIds)))
        : [];

      const pendingRows = sectionIds.length
        ? await db
            .select({ id: correctionRequests.id })
            .from(correctionRequests)
            .innerJoin(students, eq(correctionRequests.studentId, students.id))
            .where(
              and(
                eq(correctionRequests.status, 'PENDING'),
                inArray(students.sectionId, sectionIds),
              ),
            )
        : [];

      const recentRecords = subjectIds.length
        ? await db
            .select({
              id: attendance.id,
              date: attendance.date,
              status: attendance.status,
              source: attendance.source,
              studentName: users.fullName,
              rollNumber: students.rollNumber,
              subjectName: subjects.name,
              className: classes.name,
            })
            .from(attendance)
            .innerJoin(students, eq(attendance.studentId, students.id))
            .innerJoin(users, eq(students.userId, users.id))
            .innerJoin(subjects, eq(attendance.subjectId, subjects.id))
            .innerJoin(classes, eq(attendance.classId, classes.id))
            .where(inArray(attendance.subjectId, subjectIds))
            .orderBy(desc(attendance.markedAt))
            .limit(10)
        : [];

      const allStudents = sectionIds.length
        ? await db
            .select({
              id: students.id,
              fullName: users.fullName,
              rollNumber: students.rollNumber,
              studentCode: students.studentCode,
              sectionId: students.sectionId,
              className: classes.name,
              sectionName: sections.name,
            })
            .from(students)
            .innerJoin(users, eq(students.userId, users.id))
            .leftJoin(classes, eq(students.classId, classes.id))
            .leftJoin(sections, eq(students.sectionId, sections.id))
            .where(inArray(students.sectionId, sectionIds))
        : [];

      const allAttForSubs = subjectIds.length
        ? await db.select().from(attendance).where(inArray(attendance.subjectId, subjectIds))
        : [];

      const stAgg = new Map<number, { total: number; weighted: number; absent: number }>();
      for (const r of allAttForSubs) {
        const cur = stAgg.get(r.studentId) ?? { total: 0, weighted: 0, absent: 0 };
        cur.total += 1;
        cur.weighted += isPresentWeighted(r.status);
        if (r.status === 'ABSENT') cur.absent += 1;
        stAgg.set(r.studentId, cur);
      }

      const lowAttendance = allStudents
        .map((st) => {
          const agg = stAgg.get(st.id);
          if (!agg || agg.total === 0) return null;
          const pct = Math.round((agg.weighted / agg.total) * 1000) / 10;
          if (pct >= settings.minAttendancePct) return null;
          return { ...st, attendancePct: pct, absentDays: agg.absent, totalDays: agg.total };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .sort((a, b) => a.attendancePct - b.attendancePct);

      res.json({
        teacher,
        assignedClasses: assigns,
        totalStudents: allStudents.length,
        todayMarked: todayRows.length,
        pendingCorrections: pendingRows.length,
        minAttendancePct: settings.minAttendancePct,
        lowAttendance,
        recentRecords,
      });
    } catch (err) {
      console.error('Teacher dashboard error:', err);
      res.status(500).json({ error: 'Unable to load teacher dashboard.' });
    }
  });

  app.get('/api/dashboard/student', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const settings = await getInstitutionSettings();
      const student = await getStudentForUser(user.id);
      if (!student) {
        res.json({
          linked: false,
          student: null,
          minAttendancePct: settings.minAttendancePct,
          summary: { totalDays: 0, presentDays: 0, absentDays: 0, lateDays: 0, halfDays: 0, excusedDays: 0, percentage: 0 },
          subjects: [],
          history: [],
          calendar: [],
        });
        return;
      }

      const [cls, sec, records, corrections] = await Promise.all([
        student.classId ? db.select().from(classes).where(eq(classes.id, student.classId)).limit(1) : Promise.resolve([]),
        student.sectionId ? db.select().from(sections).where(eq(sections.id, student.sectionId)).limit(1) : Promise.resolve([]),
        db
          .select({
            id: attendance.id,
            date: attendance.date,
            status: attendance.status,
            source: attendance.source,
            remarks: attendance.remarks,
            subjectId: attendance.subjectId,
            subjectName: subjects.name,
            subjectCode: subjects.code,
          })
          .from(attendance)
          .innerJoin(subjects, eq(attendance.subjectId, subjects.id))
          .where(eq(attendance.studentId, student.id))
          .orderBy(desc(attendance.date)),
        db
          .select()
          .from(correctionRequests)
          .where(eq(correctionRequests.studentId, student.id))
          .orderBy(desc(correctionRequests.createdAt)),
      ]);

      const total = records.length;
      const presentDays = records.filter((r) => r.status === 'PRESENT').length;
      const absentDays = records.filter((r) => r.status === 'ABSENT').length;
      const lateDays = records.filter((r) => r.status === 'LATE').length;
      const halfDays = records.filter((r) => r.status === 'HALF_DAY').length;
      const excusedDays = records.filter((r) => r.status === 'EXCUSED').length;
      const weighted = records.reduce((acc, r) => acc + isPresentWeighted(r.status), 0);
      const percentage = total > 0 ? Math.round((weighted / total) * 1000) / 10 : 0;

      // Subject-wise breakdown
      const subMap = new Map<number, { subjectId: number; name: string; code: string; total: number; weighted: number; absent: number }>();
      for (const r of records) {
        const cur = subMap.get(r.subjectId) ?? {
          subjectId: r.subjectId,
          name: r.subjectName,
          code: r.subjectCode,
          total: 0,
          weighted: 0,
          absent: 0,
        };
        cur.total += 1;
        cur.weighted += isPresentWeighted(r.status);
        if (r.status === 'ABSENT') cur.absent += 1;
        subMap.set(r.subjectId, cur);
      }

      const subjectStats = [...subMap.values()].map((s) => ({
        ...s,
        percentage: s.total > 0 ? Math.round((s.weighted / s.total) * 1000) / 10 : 0,
      }));

      // Calendar map (day-level status priority)
      const dayMap = new Map<string, string>();
      for (const r of records) {
        const prev = dayMap.get(r.date);
        if (!prev || r.status === 'ABSENT' || (prev === 'PRESENT' && r.status !== 'PRESENT')) {
          dayMap.set(r.date, r.status);
        }
      }
      const calendar = [...dayMap.entries()].map(([date, status]) => ({ date, status }));

      res.json({
        linked: true,
        student: {
          ...student,
          fullName: user.fullName,
          email: user.email,
          avatarUrl: user.avatarUrl,
          className: cls[0]?.name ?? 'Unassigned',
          sectionName: sec[0]?.name ?? '-',
        },
        minAttendancePct: settings.minAttendancePct,
        allowCorrectionRequests: settings.allowCorrectionRequests,
        summary: { totalDays: total, presentDays, absentDays, lateDays, halfDays, excusedDays, percentage },
        subjects: subjectStats,
        history: records,
        calendar,
        corrections,
      });
    } catch (err) {
      console.error('Student dashboard error:', err);
      res.status(500).json({ error: 'Unable to load student dashboard.' });
    }
  });

  // ------------------------------------------------------------------
  // REPORTS & LOW ATTENDANCE ALERTS
  // ------------------------------------------------------------------
  app.get('/api/reports', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const settings = await getInstitutionSettings();
      const fromDate = typeof req.query.from === 'string' && isValidDateStr(req.query.from) ? req.query.from : null;
      const toDate = typeof req.query.to === 'string' && isValidDateStr(req.query.to) ? req.query.to : null;
      const classId = req.query.classId && req.query.classId !== 'ALL' ? Number(req.query.classId) : null;
      const sectionId = req.query.sectionId && req.query.sectionId !== 'ALL' ? Number(req.query.sectionId) : null;
      const subjectId = req.query.subjectId && req.query.subjectId !== 'ALL' ? Number(req.query.subjectId) : null;

      let teacherSubjectIds: Set<number> | null = null;
      if (req.authUser!.role === 'teacher') {
        const t = await getTeacherForUser(req.authUser!.id);
        if (!t) {
          res.json({ records: [], studentSummary: [], classSummary: [], subjectSummary: [], lowAttendance: [], absentList: [], minAttendancePct: settings.minAttendancePct });
          return;
        }
        const assigns = await db.select().from(teacherAssignments).where(eq(teacherAssignments.teacherId, t.id));
        teacherSubjectIds = new Set(assigns.map((a) => a.subjectId));
      }

      const conditions = [];
      if (fromDate) conditions.push(gte(attendance.date, fromDate));
      if (toDate) conditions.push(lte(attendance.date, toDate));
      if (classId) conditions.push(eq(attendance.classId, classId));
      if (sectionId) conditions.push(eq(attendance.sectionId, sectionId));
      if (subjectId) conditions.push(eq(attendance.subjectId, subjectId));

      const rawRecords = await db
        .select({
          id: attendance.id,
          date: attendance.date,
          status: attendance.status,
          source: attendance.source,
          remarks: attendance.remarks,
          studentId: students.id,
          studentCode: students.studentCode,
          rollNumber: students.rollNumber,
          studentName: users.fullName,
          classId: classes.id,
          className: classes.name,
          classCode: classes.code,
          sectionName: sections.name,
          subjectId: subjects.id,
          subjectName: subjects.name,
          subjectCode: subjects.code,
        })
        .from(attendance)
        .innerJoin(students, eq(attendance.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .innerJoin(classes, eq(attendance.classId, classes.id))
        .innerJoin(sections, eq(attendance.sectionId, sections.id))
        .innerJoin(subjects, eq(attendance.subjectId, subjects.id))
        .where(conditions.length ? and(...conditions) : undefined)
        .orderBy(desc(attendance.date), students.rollNumber);

      const records = teacherSubjectIds
        ? rawRecords.filter((r) => teacherSubjectIds!.has(r.subjectId))
        : rawRecords;

      // Aggregations
      const stMap = new Map<number, { studentId: number; studentCode: string; rollNumber: string; studentName: string; className: string; sectionName: string; total: number; present: number; absent: number; late: number; halfDay: number; excused: number; weighted: number }>();
      const clsMap = new Map<number, { classId: number; className: string; classCode: string; total: number; weighted: number; absent: number }>();
      const subMap = new Map<number, { subjectId: number; subjectName: string; subjectCode: string; className: string; total: number; weighted: number; absent: number }>();

      for (const r of records) {
        const s = stMap.get(r.studentId) ?? {
          studentId: r.studentId,
          studentCode: r.studentCode,
          rollNumber: r.rollNumber,
          studentName: r.studentName,
          className: r.className,
          sectionName: r.sectionName,
          total: 0, present: 0, absent: 0, late: 0, halfDay: 0, excused: 0, weighted: 0,
        };
        s.total++;
        if (r.status === 'PRESENT') s.present++;
        else if (r.status === 'ABSENT') s.absent++;
        else if (r.status === 'LATE') s.late++;
        else if (r.status === 'HALF_DAY') s.halfDay++;
        else if (r.status === 'EXCUSED') s.excused++;
        s.weighted += isPresentWeighted(r.status);
        stMap.set(r.studentId, s);

        const c = clsMap.get(r.classId) ?? { classId: r.classId, className: r.className, classCode: r.classCode, total: 0, weighted: 0, absent: 0 };
        c.total++; c.weighted += isPresentWeighted(r.status); if (r.status === 'ABSENT') c.absent++;
        clsMap.set(r.classId, c);

        const sub = subMap.get(r.subjectId) ?? { subjectId: r.subjectId, subjectName: r.subjectName, subjectCode: r.subjectCode, className: r.className, total: 0, weighted: 0, absent: 0 };
        sub.total++; sub.weighted += isPresentWeighted(r.status); if (r.status === 'ABSENT') sub.absent++;
        subMap.set(r.subjectId, sub);
      }

      const studentSummary = [...stMap.values()]
        .map((s) => ({ ...s, percentage: s.total ? Math.round((s.weighted / s.total) * 1000) / 10 : 0 }))
        .sort((a, b) => a.percentage - b.percentage);

      const classSummary = [...clsMap.values()]
        .map((c) => ({ ...c, percentage: c.total ? Math.round((c.weighted / c.total) * 1000) / 10 : 0 }));

      const subjectSummary = [...subMap.values()]
        .map((s) => ({ ...s, percentage: s.total ? Math.round((s.weighted / s.total) * 1000) / 10 : 0 }));

      const lowAttendance = studentSummary.filter((s) => s.percentage < settings.minAttendancePct);
      const absentList = records.filter((r) => r.status === 'ABSENT');

      res.json({
        minAttendancePct: settings.minAttendancePct,
        totalRecords: records.length,
        records: records.slice(0, 400),
        studentSummary,
        classSummary,
        subjectSummary,
        lowAttendance,
        absentList: absentList.slice(0, 200),
      });
    } catch (err) {
      console.error('Reports error:', err);
      res.status(500).json({ error: 'Unable to generate attendance report.' });
    }
  });

  // ------------------------------------------------------------------
  // CORRECTION REQUESTS
  // ------------------------------------------------------------------
  app.get('/api/corrections', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const rows = await db
        .select({
          id: correctionRequests.id,
          attendanceId: correctionRequests.attendanceId,
          studentId: correctionRequests.studentId,
          studentName: users.fullName,
          studentCode: students.studentCode,
          rollNumber: students.rollNumber,
          className: classes.name,
          sectionId: students.sectionId,
          sectionName: sections.name,
          subjectId: attendance.subjectId,
          subjectName: subjects.name,
          date: attendance.date,
          currentStatus: attendance.status,
          requestedStatus: correctionRequests.requestedStatus,
          reason: correctionRequests.reason,
          status: correctionRequests.status,
          reviewNotes: correctionRequests.reviewNotes,
          createdAt: correctionRequests.createdAt,
          reviewedAt: correctionRequests.reviewedAt,
        })
        .from(correctionRequests)
        .innerJoin(attendance, eq(correctionRequests.attendanceId, attendance.id))
        .innerJoin(students, eq(correctionRequests.studentId, students.id))
        .innerJoin(users, eq(students.userId, users.id))
        .innerJoin(subjects, eq(attendance.subjectId, subjects.id))
        .leftJoin(classes, eq(students.classId, classes.id))
        .leftJoin(sections, eq(students.sectionId, sections.id))
        .orderBy(desc(correctionRequests.createdAt));

      if (user.role === 'student') {
        const st = await getStudentForUser(user.id);
        res.json({ requests: st ? rows.filter((r) => r.studentId === st.id) : [] });
        return;
      }
      if (user.role === 'teacher') {
        const t = await getTeacherForUser(user.id);
        if (!t) {
          res.json({ requests: [] });
          return;
        }
        const assigns = await db.select().from(teacherAssignments).where(eq(teacherAssignments.teacherId, t.id));
        const allowedSubIds = new Set(assigns.map((a) => a.subjectId));
        res.json({ requests: rows.filter((r) => allowedSubIds.has(r.subjectId)) });
        return;
      }
      res.json({ requests: rows });
    } catch (err) {
      console.error('List corrections error:', err);
      res.status(500).json({ error: 'Unable to load correction requests.' });
    }
  });

  app.post('/api/corrections', requireAuth, async (req: AuthRequest, res) => {
    try {
      const settings = await getInstitutionSettings();
      if (!settings.allowCorrectionRequests) {
        res.status(403).json({ error: 'Correction requests are disabled by institution policy.' });
        return;
      }
      const schema = z.object({
        attendanceId: z.number().int().positive(),
        requestedStatus: z.enum(ATTENDANCE_STATUSES),
        reason: z.string().min(6).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please provide a clear reason (min 6 chars).' });
        return;
      }

      const st = await getStudentForUser(req.authUser!.id);
      if (!st) {
        res.status(403).json({ error: 'Only enrolled students can submit correction requests.' });
        return;
      }

      const [attRow] = await db
        .select()
        .from(attendance)
        .where(and(eq(attendance.id, parsed.data.attendanceId), eq(attendance.studentId, st.id)))
        .limit(1);

      if (!attRow) {
        res.status(404).json({ error: 'Attendance record not found for your account.' });
        return;
      }

      const [created] = await db
        .insert(correctionRequests)
        .values({
          attendanceId: attRow.id,
          studentId: st.id,
          requestedStatus: parsed.data.requestedStatus,
          reason: parsed.data.reason.trim(),
          status: 'PENDING',
        })
        .returning();

      await db.insert(notifications).values({
        targetRole: 'teacher',
        title: 'New Correction Request',
        message: `${req.authUser!.fullName} requested ${parsed.data.requestedStatus} for ${attRow.date}.`,
        type: 'INFO',
        linkView: 'corrections',
      });

      res.status(201).json({ request: created, message: 'Correction request submitted for review.' });
    } catch (err) {
      console.error('Create correction error:', err);
      res.status(500).json({ error: 'Unable to submit correction request.' });
    }
  });

  app.post('/api/corrections/:id/review', requireAuth, requireRole('super_admin', 'admin', 'teacher'), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        decision: z.enum(['APPROVED', 'REJECTED']),
        reviewNotes: z.string().max(300).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || !Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid review decision.' });
        return;
      }

      const [reqRow] = await db.select().from(correctionRequests).where(eq(correctionRequests.id, id)).limit(1);
      if (!reqRow) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }

      const [attRow] = await db.select().from(attendance).where(eq(attendance.id, reqRow.attendanceId)).limit(1);
      if (!attRow) {
        res.status(404).json({ error: 'Associated attendance record not found.' });
        return;
      }

      if (req.authUser!.role === 'teacher') {
        const ok = await teacherCanAccess(req.authUser!.id, attRow.classId, attRow.sectionId, attRow.subjectId);
        if (!ok) {
          res.status(403).json({ error: 'You cannot review requests outside your assigned classes.' });
          return;
        }
      }

      await db
        .update(correctionRequests)
        .set({
          status: parsed.data.decision,
          reviewNotes: parsed.data.reviewNotes?.trim() || null,
          reviewedByUserId: req.authUser!.id,
          reviewedAt: new Date(),
        })
        .where(eq(correctionRequests.id, id));

      if (parsed.data.decision === 'APPROVED') {
        await db
          .update(attendance)
          .set({
            status: reqRow.requestedStatus,
            source: 'CORRECTION',
            remarks: `Correction approved: ${reqRow.reason.slice(0, 120)}`,
            markedByUserId: req.authUser!.id,
            updatedAt: new Date(),
          })
          .where(eq(attendance.id, attRow.id));
      }

      const [st] = await db.select({ userId: students.userId }).from(students).where(eq(students.id, reqRow.studentId)).limit(1);
      if (st) {
        await db.insert(notifications).values({
          userId: st.userId,
          title: `Correction Request ${parsed.data.decision}`,
          message: `Your attendance correction for ${attRow.date} was ${parsed.data.decision.toLowerCase()}.`,
          type: parsed.data.decision === 'APPROVED' ? 'SUCCESS' : 'WARNING',
          linkView: 'corrections',
        });
      }

      res.json({ message: `Request ${parsed.data.decision.toLowerCase()}.` });
    } catch (err) {
      console.error('Review correction error:', err);
      res.status(500).json({ error: 'Unable to review correction request.' });
    }
  });

  // ------------------------------------------------------------------
  // NOTIFICATIONS & ACADEMIC EVENTS
  // ------------------------------------------------------------------
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const rows = await db
        .select()
        .from(notifications)
        .where(
          or(
            eq(notifications.userId, user.id),
            eq(notifications.targetRole, user.role),
            user.role === 'super_admin' ? eq(notifications.targetRole, 'admin') : sql`false`,
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(60);
      res.json({ notifications: rows });
    } catch (err) {
      console.error('Notifications error:', err);
      res.status(500).json({ error: 'Unable to load notifications.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(
          or(
            eq(notifications.userId, user.id),
            eq(notifications.targetRole, user.role),
            user.role === 'super_admin' ? eq(notifications.targetRole, 'admin') : sql`false`,
          ),
        );
      res.json({ message: 'All notifications marked as read.' });
    } catch {
      res.status(500).json({ error: 'Unable to mark notifications read.' });
    }
  });

  app.post('/api/notifications', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      const schema = z.object({
        targetRole: z.enum(['admin', 'teacher', 'student']),
        title: z.string().min(2).max(120),
        message: z.string().min(4).max(500),
        type: z.enum(['INFO', 'WARNING', 'ALERT', 'SUCCESS']).default('INFO'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid announcement data.' });
        return;
      }
      const [created] = await db.insert(notifications).values(parsed.data).returning();
      res.status(201).json({ notification: created, message: 'Announcement sent.' });
    } catch {
      res.status(500).json({ error: 'Unable to send announcement.' });
    }
  });

  app.post('/api/events', requireAuth, requireRole('super_admin', 'admin'), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        title: z.string().min(2).max(100),
        eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        category: z.string().min(2).max(40).default('Academic'),
        description: z.string().max(300).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid event payload.' });
        return;
      }
      const [created] = await db
        .insert(academicEvents)
        .values({ ...parsed.data, createdByUserId: req.authUser!.id })
        .returning();
      res.status(201).json({ event: created });
    } catch {
      res.status(500).json({ error: 'Unable to create event.' });
    }
  });

  app.delete('/api/events/:id', requireAuth, requireRole('super_admin', 'admin'), async (req, res) => {
    try {
      await db.delete(academicEvents).where(eq(academicEvents.id, Number(req.params.id)));
      res.json({ message: 'Event deleted.' });
    } catch {
      res.status(500).json({ error: 'Unable to delete event.' });
    }
  });

  // ------------------------------------------------------------------
  // VITE DEV / STATIC PRODUCTION HANDLER
  // ------------------------------------------------------------------
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`ATTENDX server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ATTENDX server:', err);
  process.exit(1);
});
