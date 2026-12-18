import type { Request, Response, NextFunction } from 'express';
import { eq, sql } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { verifySessionToken } from '../lib/security.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type UserRole = 'super_admin' | 'admin' | 'teacher' | 'student';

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

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

export function sanitizeUser(row: typeof users.$inferSelect): AuthUser {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    username: row.username,
    fullName: row.fullName,
    role: row.role as UserRole,
    phone: row.phone,
    avatarUrl: row.avatarUrl,
    department: row.department,
    isActive: row.isActive,
  };
}

async function resolveOrCreateFirebaseUser(uid: string, email: string, name?: string, picture?: string): Promise<AuthUser> {
  const normalizedEmail = email.trim().toLowerCase();

  const existingByUid = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (existingByUid.length > 0) {
    return sanitizeUser(existingByUid[0]);
  }

  // Link to an existing pre-provisioned account matching this email (e.g., created by admin for a teacher/student)
  const existingByEmail = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);
  if (existingByEmail.length > 0) {
    const updated = await db
      .update(users)
      .set({
        uid,
        avatarUrl: existingByEmail[0].avatarUrl || picture || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingByEmail[0].id))
      .returning();
    return sanitizeUser(updated[0]);
  }

  // Determine initial role: first account in empty database becomes super_admin
  const countRes = await db.select({ count: sql<number>`count(*)::int` }).from(users);
  const totalUsers = countRes[0]?.count ?? 0;
  const role: UserRole = totalUsers === 0 ? 'super_admin' : 'student';

  const baseUsername = normalizedEmail.split('@')[0].replace(/[^a-z0-9._-]/g, '') || 'user';
  const candidateUsername = `${baseUsername}_${Math.floor(Math.random() * 9000 + 1000)}`;

  const inserted = await db
    .insert(users)
    .values({
      uid,
      email: normalizedEmail,
      username: candidateUsername,
      fullName: name?.trim() || normalizedEmail.split('@')[0] || 'ATTENDX User',
      role,
      avatarUrl: picture || null,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.email,
      set: { uid, updatedAt: new Date() },
    })
    .returning();

  return sanitizeUser(inserted[0]);
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token missing.' });
    return;
  }

  try {
    // 1. Check custom HMAC session token (issued for email/password login)
    if (token.startsWith('ax.')) {
      const payload = verifySessionToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Session expired. Please sign in again.' });
        return;
      }
      const rows = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
      if (rows.length === 0 || !rows[0].isActive) {
        res.status(401).json({ error: 'Account not found or inactive.' });
        return;
      }
      req.authUser = sanitizeUser(rows[0]);
      next();
      return;
    }

    // 2. Verify Firebase ID token (Google Sign-In)
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email) {
      res.status(401).json({ error: 'Verified email is required.' });
      return;
    }
    const authUser = await resolveOrCreateFirebaseUser(
      decoded.uid,
      decoded.email,
      decoded.name,
      decoded.picture,
    );
    if (!authUser.isActive) {
      res.status(403).json({ error: 'Your account has been deactivated. Contact an administrator.' });
      return;
    }
    req.authUser = authUser;
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
};

export const requireRole = (...allowedRoles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
};
