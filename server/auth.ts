import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { dbManager } from './db.js';

let runtimeSecret: string | null = null;

export function getJwtSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim() !== '') {
    return process.env.JWT_SECRET;
  }
  if (!runtimeSecret) {
    runtimeSecret = crypto.randomBytes(32).toString('hex');
    console.warn('[SECURITY] JWT_SECRET environment variable not provided. Generated a secure ephemeral 256-bit runtime secret.');
  }
  return runtimeSecret;
}

export const COOKIE_NAME = process.env.SESSION_COOKIE_NAME || 'ledger_session';

export interface AuthTokenPayload {
  userId: string;
  username: string;
  email: string;
  role?: 'admin' | 'user';
  isStealthAdmin?: boolean;
}

export function generateToken(payload: AuthTokenPayload): string {
  const secret = getJwtSecret();
  return jwt.sign(payload, secret, { expiresIn: '30d' });
}

export function verifyToken(token: string): AuthTokenPayload | null {
  try {
    const secret = getJwtSecret();
    const decoded = jwt.verify(token, secret) as AuthTokenPayload;
    if (decoded && decoded.userId) {
      return decoded;
    }
    return null;
  } catch {
    return null;
  }
}

export function extractToken(req: Request): string | null {
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  return null;
}

export async function authMiddleware(req: any, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  const user = await dbManager.findUserById(payload.userId);
  if (user) {
    req.user = {
      userId: user.id,
      username: user.username,
      email: user.email,
      role: user.role === 'admin' ? 'admin' : 'user',
    };
    next();
    return;
  }

  // If persistent DB is connected and user no longer exists, reject stale token
  const dbStatus = await dbManager.getDbStatus();
  if (dbStatus.connected) {
    res.status(401).json({ error: 'Account no longer exists or session is invalid. Please sign in again.' });
    return;
  }

  // Ephemeral in-memory mode fallback after dev hot-restart
  req.user = {
    userId: payload.userId,
    username: payload.username,
    email: payload.email,
    role: payload.role === 'admin' ? 'admin' : 'user',
  };
  next();
}

export async function adminMiddleware(req: any, res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please sign in as an administrator.' });
    return;
  }

  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }

  const user = await dbManager.findUserById(payload.userId);
  if (!user) {
    res.status(401).json({ error: 'Administrator account not found. Please sign in again.' });
    return;
  }

  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Access denied: Admin privileges are strictly restricted to authorized administrators.' });
    return;
  }

  req.user = {
    userId: user.id,
    id: user.id,
    username: user.username,
    email: user.email,
    role: 'admin',
  };
  next();
}

export async function optionalAuthMiddleware(req: any, _res: Response, next: NextFunction): Promise<void> {
  const token = extractToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      const user = await dbManager.findUserById(payload.userId);
      if (user) {
        req.user = {
          userId: user.id,
          username: user.username,
          email: user.email,
          role: user.role === 'admin' ? 'admin' : 'user',
        };
      } else {
        const dbStatus = await dbManager.getDbStatus();
        if (!dbStatus.connected) {
          req.user = {
            userId: payload.userId,
            username: payload.username,
            email: payload.email,
            role: payload.role === 'admin' ? 'admin' : 'user',
          };
        }
      }
    }
  }
  next();
}

export async function verifyPin(pin: string): Promise<boolean> {
  if (typeof pin !== 'string' || !pin.trim()) return false;
  const storedHash = await dbManager.getPinHash();
  if (!storedHash) return false;
  try {
    return bcrypt.compareSync(pin.trim(), storedHash);
  } catch {
    return false;
  }
}

export async function setPin(pin: string): Promise<void> {
  const hash = bcrypt.hashSync(pin.trim(), 10);
  await dbManager.setPinHash(hash);
}

const failedAttemptsMap = new Map<string, { count: number; lockedUntil: number; updatedAt: number }>();

function pruneFailedAttempts(now: number): void {
  if (failedAttemptsMap.size < 2000) return;
  for (const [k, v] of failedAttemptsMap.entries()) {
    if ((v.lockedUntil > 0 && v.lockedUntil < now) || now - v.updatedAt > 24 * 60 * 60 * 1000) {
      failedAttemptsMap.delete(k);
    }
  }
}

export function checkRateLimit(key: string, maxAttempts = 5, lockDurationMs = 15 * 60 * 1000): { allowed: boolean; remainingMs?: number } {
  const record = failedAttemptsMap.get(key);
  if (!record) return { allowed: true };
  const now = Date.now();
  if (record.lockedUntil > now) {
    return { allowed: false, remainingMs: record.lockedUntil - now };
  }
  if (record.lockedUntil > 0 && record.lockedUntil <= now) {
    failedAttemptsMap.delete(key);
    return { allowed: true };
  }
  if (record.count >= maxAttempts) {
    record.lockedUntil = now + lockDurationMs;
    record.updatedAt = now;
    return { allowed: false, remainingMs: lockDurationMs };
  }
  return { allowed: true };
}

export function registerFailedAttempt(key: string, maxAttempts = 5, lockDurationMs = 15 * 60 * 1000): void {
  const now = Date.now();
  pruneFailedAttempts(now);
  const record = failedAttemptsMap.get(key) || { count: 0, lockedUntil: 0, updatedAt: now };
  record.count += 1;
  record.updatedAt = now;
  if (record.count >= maxAttempts) {
    record.lockedUntil = now + lockDurationMs;
  }
  failedAttemptsMap.set(key, record);
}

export function clearFailedAttempts(key: string): void {
  failedAttemptsMap.delete(key);
}

export const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  path: '/',
};
