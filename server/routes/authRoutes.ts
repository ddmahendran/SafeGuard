import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getDb } from '../db.ts';
import {
  clearSessionCookie,
  createSession,
  csrfGuardForAuth,
  hashPassword,
  requireAuth,
  revokeAllUserSessions,
  revokeSession,
  setSessionCookie,
  verifyPassword,
} from '../auth.ts';

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80, 'Name is too long.'),
  email: z.string().trim().email('Please enter a valid email address.').max(120),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password is too long.')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
    .regex(/[0-9]/, 'Password must contain at least one number.'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80, 'Name is too long.'),
  bio: z.string().trim().max(300, 'Bio must be 300 characters or fewer.').optional().default(''),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters.')
    .max(128, 'New password is too long.')
    .regex(/[A-Za-z]/, 'New password must contain at least one letter.')
    .regex(/[0-9]/, 'New password must contain at least one number.'),
});

router.post('/register', csrfGuardForAuth, (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid registration details.' });
    return;
  }

  const name = parsed.data.name;
  const email = parsed.data.email.toLowerCase();
  const db = getDb();

  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email address already exists.' });
    return;
  }

  const passwordHash = hashPassword(parsed.data.password);
  const info = db
    .prepare(`INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)`)
    .run(name, email, passwordHash);

  const userId = Number(info.lastInsertRowid);
  const user = db
    .prepare(`SELECT id, name, email, bio, created_at, updated_at FROM users WHERE id = ?`)
    .get(userId);

  const session = createSession(userId);
  setSessionCookie(res, session.token);

  res.status(201).json({
    user,
    token: session.token,
    message: 'Account created successfully.',
  });
});

router.post('/login', csrfGuardForAuth, (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid login credentials.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const db = getDb();
  const row = db
    .prepare(`SELECT id, name, email, bio, password_hash, created_at, updated_at FROM users WHERE email = ?`)
    .get(email) as
    | {
        id: number;
        name: string;
        email: string;
        bio: string;
        password_hash: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row || !verifyPassword(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email address or password.' });
    return;
  }

  const session = createSession(row.id);
  setSessionCookie(res, session.token);

  res.json({
    user: {
      id: row.id,
      name: row.name,
      email: row.email,
      bio: row.bio ?? '',
      created_at: row.created_at,
      updated_at: row.updated_at,
    },
    token: session.token,
    message: 'Signed in successfully.',
  });
});

router.post('/logout', csrfGuardForAuth, (req: Request, res: Response) => {
  if (req.sessionTokenHash) {
    revokeSession(req.sessionTokenHash);
  }
  clearSessionCookie(res);
  res.json({ message: 'Signed out successfully.' });
});

router.get('/me', (req: Request, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Not authenticated.' });
    return;
  }
  res.json({ user: req.user });
});

router.put('/profile', requireAuth, (req: Request, res: Response) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
    return;
  }

  const db = getDb();
  db.prepare(`UPDATE users SET name = ?, bio = ?, updated_at = datetime('now') WHERE id = ?`).run(
    parsed.data.name,
    parsed.data.bio,
    req.user!.id,
  );

  const updated = db
    .prepare(`SELECT id, name, email, bio, created_at, updated_at FROM users WHERE id = ?`)
    .get(req.user!.id);

  res.json({ user: updated, message: 'Profile updated successfully.' });
});

router.post('/change-password', requireAuth, (req: Request, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password input.' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare(`SELECT password_hash FROM users WHERE id = ?`)
    .get(req.user!.id) as { password_hash: string } | undefined;

  if (!row || !verifyPassword(parsed.data.currentPassword, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: 'New password must be different from your current password.' });
    return;
  }

  const newHash = hashPassword(parsed.data.newPassword);
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
    newHash,
    req.user!.id,
  );

  // Invalidate previous sessions and issue a fresh session token for this device
  revokeAllUserSessions(req.user!.id);
  const newSession = createSession(req.user!.id);
  setSessionCookie(res, newSession.token);

  res.json({ message: 'Password updated securely. Other sessions have been signed out.', token: newSession.token });
});

export default router;
