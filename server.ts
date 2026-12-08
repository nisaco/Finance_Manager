import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import { dbManager } from './server/db.js';
import {
  authMiddleware,
  adminMiddleware,
  optionalAuthMiddleware,
  verifyToken,
  checkRateLimit,
  registerFailedAttempt,
  clearFailedAttempts,
  generateToken,
  verifyPin,
  setPin,
  COOKIE_OPTIONS,
  COOKIE_NAME,
} from './server/auth.js';
import { paystackService } from './server/services/paystack.js';
import { convertAmount } from './server/services/currency.js';
import { chatFinancialAdvisor, setupLiveWebSocket, parseTransactionWithAI } from './server/services/gemini.js';
import { sendPasswordResetEmail, sendOfflinePinConfirmationEmail } from './server/services/email.js';

// Always honour the platform-assigned PORT (Render, Fly, Heroku, Docker...).
// Falls back to 3000 for local development.
const PORT = Number.parseInt(process.env.PORT ?? '', 10) || 3000;

function timingSafeEqualString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getConfiguredGoogleClientId(): string {
  let clientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '';
  if (!clientId) {
    try {
      const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
      if (fs.existsSync(configPath)) {
        const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        clientId = cfg.oAuthClientId || '';
      }
    } catch {}
  }
  return (
    clientId ||
    '326677332678-ul6bsctqil1qos6fgnvph71qbas9u8jl.apps.googleusercontent.com'
  );
}

function sanitizeCsvCell(val: unknown): string {
  const raw = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function isOriginTrustedForRequest(originHeader: string | undefined, req: Request): boolean {
  if (!originHeader) return true;
  try {
    const parsedOrigin = new URL(originHeader);
    const originHost = parsedOrigin.host.toLowerCase();
    const requestHost = (
      (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() ||
      req.headers.host ||
      ''
    ).toLowerCase();

    if (requestHost && originHost === requestHost) return true;

    const appUrl = process.env.APP_URL?.trim();
    if (appUrl) {
      try {
        if (new URL(appUrl).host.toLowerCase() === originHost) return true;
      } catch {}
    }

    if (
      process.env.NODE_ENV !== 'production' &&
      (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function resolveAuthorizedProfile(profileId: string | undefined, user: any) {
  if (!user?.userId) return { profile: null, forbidden: true };

  if (profileId && typeof profileId === 'string' && profileId.trim()) {
    const raw = await dbManager.getRawProfile(profileId.trim());
    if (!raw) return { profile: null, forbidden: false };
    const isOwner =
      raw.userId === user.userId || (!raw.userId && user.role === 'admin');
    if (!isOwner) return { profile: null, forbidden: true };
    return { profile: await dbManager.getProfile(raw.id), forbidden: false };
  }

  const userProfiles = await dbManager.getProfiles(user.userId);
  return { profile: userProfiles[0] || null, forbidden: false };
}

function validateEnvironment() {
  if (!process.env.MONGODB_URI || process.env.MONGODB_URI.trim() === '') {
    console.warn('[NOTICE] MONGODB_URI is not set. Please provide your MongoDB Atlas connection string in settings/secrets.');
  }
}

async function startServer() {
  // Validate mandatory secrets and database configuration
  validateEnvironment();

  const app = express();

  // Disable powered-by disclosure
  app.disable('x-powered-by');

  // Render terminates TLS at its edge proxy. Without this, req.ip resolves to the
  // proxy address, so every visitor would share a single login rate-limit bucket
  // and req.protocol would report 'http' for secure-cookie decisions.
  app.set('trust proxy', 1);

  // Security Headers Middleware
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Strict Same-Origin / Allowlisted CORS Policy
  app.use((req, res, next) => {
    const corsMiddleware = cors({
      origin: (origin, callback) => {
        if (isOriginTrustedForRequest(origin, req)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    });
    corsMiddleware(req, res, next);
  });

  app.use(cookieParser());

  // Cross-Site Request Protection for state-changing API requests using session cookies
  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path === '/paystack/webhook') {
      return next();
    }
    const originHeader = req.headers.origin as string | undefined;
    const refererHeader = req.headers.referer as string | undefined;
    if (originHeader && !isOriginTrustedForRequest(originHeader, req)) {
      return res.status(403).json({ error: 'Cross-origin state-changing request rejected.' });
    }
    if (!originHeader && refererHeader && !req.headers.authorization) {
      try {
        const refOrigin = new URL(refererHeader).origin;
        if (!isOriginTrustedForRequest(refOrigin, req)) {
          return res.status(403).json({ error: 'Cross-site referer rejected.' });
        }
      } catch {}
    }
    next();
  });

  // Capture rawBody for Paystack webhook HMAC verification
  app.use(
    express.json({
      limit: '10mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString();
      },
    })
  );
  app.use(express.urlencoded({ extended: true }));

  // Health check
  app.get('/api/health', async (_req, res) => {
    const dbStatus = await dbManager.getDbStatus();
    res.json({
      status: 'ok',
      service: 'ledger-financial-manager',
      connected: dbStatus.connected,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    });
  });

  // Digital Asset Links for Google Play Store (TWA / Trusted Web Activity)
  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=3600');

    // If an environment variable is set in production (e.g. Render / Cloud), prefer that
    const envFingerprint = process.env.ANDROID_SHA256_FINGERPRINT;
    const envPackageName = process.env.ANDROID_PACKAGE_NAME || 'xyz.fimara.app';
    const filePath = path.join(process.cwd(), 'public', '.well-known', 'assetlinks.json');

    if (envFingerprint) {
      return res.json([
        {
          relation: ['delegate_permission/common.handle_all_urls'],
          target: {
            namespace: 'android_app',
            package_name: envPackageName,
            sha256_cert_fingerprints: [envFingerprint],
          },
        },
      ]);
    }

    if (fs.existsSync(filePath)) {
      return res.sendFile(filePath);
    }

    return res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: envPackageName,
          sha256_cert_fingerprints: [
            '14:6D:E9:7D:0F:52:AB:E0:85:41:CA:B2:4C:CE:FE:84:DE:E8:42:C1:B6:13:B4:28:45:B0:EC:A6:11:C2:77:58',
          ],
        },
      },
    ]);
  });


  // ==========================================
  // AUTHENTICATION & MULTI-USER ROUTES
  // ==========================================

  app.get('/api/auth/me', optionalAuthMiddleware, async (req: any, res: Response) => {
    if (!req.user?.userId) {
      return res.status(401).json({ user: null });
    }
    try {
      const user = await dbManager.findUserById(req.user.userId);
      if (!user) {
        return res.status(401).json({ user: null });
      }
      res.json({
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          agreedToTermsAt: user.agreedToTermsAt,
          createdAt: user.createdAt,
          hasOfflinePin: Boolean((user as any).offlinePinHash),
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Internal server error' });
    }
  });

  // User role management - Restricted exclusively to super administrator (jnkpappoe@gmail.com)
  app.post('/api/user/role', authMiddleware, async (req: any, res: Response) => {
    const userEmail = req.user?.email?.toLowerCase();
    if (userEmail !== 'jnkpappoe@gmail.com') {
      return res.status(403).json({ error: 'Access denied: Role switching is strictly restricted to the platform owner (jnkpappoe@gmail.com).' });
    }

    const { role } = req.body;
    if (role !== 'admin' && role !== 'user') {
      return res.status(400).json({ error: 'Role must be either "admin" or "user"' });
    }
    try {
      const userId = req.user.userId || req.user.id;
      await dbManager.updateUserRole(userId, role);
      const updatedUser = await dbManager.findUserById(userId);
      res.json({
        success: true,
        role: updatedUser?.role || role,
        user: updatedUser
          ? {
              id: updatedUser.id,
              username: updatedUser.username,
              email: updatedUser.email,
              role: updatedUser.role,
              agreedToTermsAt: updatedUser.agreedToTermsAt,
              createdAt: updatedUser.createdAt,
            }
          : null,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to update user role' });
    }
  });

  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const { username, email, password, agreedToTerms } = req.body;

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const regRateKey = `reg_${clientIp}`;
    const regCheck = checkRateLimit(regRateKey, 10, 60 * 60 * 1000);
    if (!regCheck.allowed) {
      return res.status(429).json({ error: 'Too many registration attempts. Please try again in an hour.' });
    }

    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters long.' });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || typeof email !== 'string' || !emailRegex.test(email.trim())) {
      return res.status(400).json({ error: 'A valid email address is required for Paystack receipt routing and payment referencing.' });
    }

    if (!password || typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
    }

    if (agreedToTerms !== true) {
      return res.status(400).json({ error: 'You must read and agree to the Terms & Conditions and Privacy Policy to register.' });
    }

    try {
      const existingUser = await dbManager.findUserByUsername(username);
      if (existingUser) {
        return res.status(409).json({ error: 'This username is already taken. Please choose another.' });
      }

      const existingEmail = await dbManager.findUserByEmail(email);
      if (existingEmail) {
        return res.status(409).json({ error: 'This email is already registered. Please sign in.' });
      }

      const passwordHash = bcrypt.hashSync(password, 10);
      const agreedToTermsAt = new Date().toISOString();
      const user = await dbManager.createUser(username, email, passwordHash, agreedToTermsAt);

      const token = generateToken({
        userId: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
      });

      res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

      res.status(201).json({
        success: true,
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          agreedToTermsAt: user.agreedToTermsAt,
          createdAt: user.createdAt,
        },
      });
    } catch (err: any) {
      console.error('Registration error:', err);
      res.status(500).json({ error: 'Failed to create user account. Please try again.' });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const { usernameOrEmail, password } = req.body;

    if (
      !usernameOrEmail ||
      typeof usernameOrEmail !== 'string' ||
      !password ||
      typeof password !== 'string'
    ) {
      return res.status(400).json({ error: 'Username/email and password are required.' });
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateLimitKey = `login_${clientIp}_${usernameOrEmail.trim().toLowerCase()}`;
    const rateStatus = checkRateLimit(rateLimitKey, 5, 15 * 60 * 1000);
    if (!rateStatus.allowed) {
      const waitMinutes = Math.ceil((rateStatus.remainingMs || 60000) / 60000);
      return res.status(429).json({
        error: `Too many failed login attempts. Account temporarily locked for security. Please try again in ${waitMinutes} minute${waitMinutes > 1 ? 's' : ''}.`,
      });
    }

    try {
      const user = await dbManager.findUserByUsernameOrEmail(usernameOrEmail);

      if (!user) {
        registerFailedAttempt(rateLimitKey, 5, 15 * 60 * 1000);
        return res.status(401).json({ error: 'Invalid username/email or password.' });
      }

      let isPasswordValid = false;
      try {
        isPasswordValid = bcrypt.compareSync(password, user.passwordHash);
      } catch {}

      if (!isPasswordValid) {
        registerFailedAttempt(rateLimitKey, 5, 15 * 60 * 1000);
        return res.status(401).json({ error: 'Invalid username/email or password.' });
      }

      // Success - reset failed attempts
      clearFailedAttempts(rateLimitKey);

      const token = generateToken({
        userId: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
      });

      res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

      res.json({
        success: true,
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          agreedToTermsAt: user.agreedToTermsAt,
          createdAt: user.createdAt,
        },
      });
    } catch (err: any) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Authentication error occurred. Please try again.' });
    }
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
    res.json({ success: true, message: 'Logged out successfully' });
  });

  // Stealth Admin Clearance (rate-limited, environment-secret verified)
  app.post('/api/auth/stealth-admin', authMiddleware, async (req: any, res: Response) => {
    try {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const rateKey = `stealth_${clientIp}_${req.user.userId}`;
      const rateStatus = checkRateLimit(rateKey, 5, 15 * 60 * 1000);
      if (!rateStatus.allowed) {
        return res.status(429).json({ error: 'Too many administrator verification attempts. Please try again later.' });
      }

      const { secretKey } = req.body;
      if (!secretKey || typeof secretKey !== 'string' || secretKey.trim() === '') {
        return res.status(400).json({ error: 'Admin secret key is required' });
      }

      const configuredKey = process.env.ADMIN_SECRET_KEY?.trim();
      if (!configuredKey) {
        return res.status(503).json({
          error: 'ADMIN_SECRET_KEY is not configured in server environment secrets.',
        });
      }

      const inputKey = secretKey.trim();
      const isMatch = timingSafeEqualString(inputKey, configuredKey);

      if (!isMatch) {
        registerFailedAttempt(rateKey, 5, 15 * 60 * 1000);
        return res.status(401).json({ error: 'Invalid admin secret key. Access denied.' });
      }

      clearFailedAttempts(rateKey);

      const currentUser = await dbManager.findUserById(req.user.userId);
      if (!currentUser) {
        return res.status(401).json({ error: 'Authenticated user record not found.' });
      }

      // Only permit configured owner/admin or already-admin account to hold admin clearance
      if (currentUser.role !== 'admin' && currentUser.email.toLowerCase() !== 'jnkpappoe@gmail.com') {
        return res.status(403).json({ error: 'Access denied: Administrator privileges are restricted.' });
      }

      await dbManager.updateUserRole(currentUser.id, 'admin');

      const token = generateToken({
        userId: currentUser.id,
        username: currentUser.username,
        email: currentUser.email,
        role: 'admin',
      });

      res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

      await dbManager.logAudit('auth.stealth_admin_activated', 'User', currentUser.id, {
        username: currentUser.username,
        email: currentUser.email,
      });

      res.json({
        success: true,
        message: 'Stealth Admin clearance verified. Admin privileges granted.',
        token,
        user: {
          id: currentUser.id,
          username: currentUser.username,
          email: currentUser.email,
          role: 'admin',
          agreedToTermsAt: currentUser.agreedToTermsAt,
          createdAt: currentUser.createdAt,
        },
      });
    } catch (err: any) {
      console.error('Stealth admin authentication error:', err);
      res.status(500).json({ error: 'Failed to authenticate stealth admin' });
    }
  });

  app.post('/api/auth/change-pin', authMiddleware, async (req: Request, res: Response) => {
    const { currentPin, newPin } = req.body;
    if (!currentPin || !newPin || newPin.length < 4) {
      return res.status(400).json({ error: 'New PIN must be at least 4 digits' });
    }
    try {
      const isCurrentValid = await verifyPin(currentPin);
      if (!isCurrentValid) {
        return res.status(401).json({ error: 'Current PIN is invalid' });
      }
      await setPin(newPin);
      res.json({ success: true, message: 'PIN updated successfully' });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to update PIN' });
    }
  });

  // Google OAuth Client Configuration endpoint
  app.get('/api/auth/google-client-id', (_req: Request, res: Response) => {
    let clientId = process.env.VITE_GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID || '';
    if (!clientId) {
      try {
        const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
        if (fs.existsSync(configPath)) {
          const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
          clientId = cfg.oAuthClientId || '';
        }
      } catch (e) {
        console.warn('Could not read firebase-applet-config.json:', e);
      }
    }
    res.json({ clientId });
  });

  // ==========================================
  // FORGOT & RESET PASSWORD FLOW
  // ==========================================
  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    try {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const forgotRateKey = `forgot_${clientIp}`;
      const rateStatus = checkRateLimit(forgotRateKey, 5, 15 * 60 * 1000);
      if (!rateStatus.allowed) {
        return res.status(429).json({ error: 'Too many password reset requests. Please try again later.' });
      }
      registerFailedAttempt(forgotRateKey, 5, 15 * 60 * 1000);

      const rawInput = req.body.email ?? req.body.identifier;
      if (typeof rawInput !== 'string' || !rawInput.trim()) {
        return res.status(400).json({ error: 'Please enter your registered email address or username.' });
      }
      const rawIdentifier = rawInput.trim().toLowerCase();

      const user = await dbManager.findUserByUsernameOrEmail(rawIdentifier);

      if (!user) {
        return res.json({
          success: true,
          message: 'If an account matches that email or username, a 6-digit verification code has been dispatched.',
        });
      }

      const cleanEmail = user.email.toLowerCase();

      // Generate a cryptographically random 6-digit numeric reset code
      const resetCode = crypto.randomInt(100000, 1000000).toString();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 mins

      await dbManager.setUserResetCode(cleanEmail, resetCode, expiresAt);
      await dbManager.logAudit('auth.password_reset_requested', 'User', user.id, {
        email: cleanEmail,
        username: user.username,
      });

      await sendPasswordResetEmail(cleanEmail, user.username, resetCode);

      res.json({
        success: true,
        message: 'If an account matches that email or username, a 6-digit verification code has been dispatched.',
      });
    } catch (err: any) {
      console.error('Forgot password error:', err);
      res.status(500).json({ error: 'Failed to process password reset request' });
    }
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    try {
      const { email, identifier, code, newPassword } = req.body;
      const rawTarget = typeof email === 'string' && email.trim() ? email : typeof identifier === 'string' ? identifier : '';
      const targetIdentifier = rawTarget.trim().toLowerCase();

      if (!targetIdentifier) {
        return res.status(400).json({ error: 'Account email or username is required.' });
      }
      if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
        return res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
      }
      if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters long.' });
      }

      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const resetRateKey = `reset_${clientIp}_${targetIdentifier}`;
      const rateStatus = checkRateLimit(resetRateKey, 5, 15 * 60 * 1000);
      if (!rateStatus.allowed) {
        return res.status(429).json({ error: 'Too many failed reset attempts. Please request a new code later.' });
      }

      const cleanCode = code.trim();
      const newPasswordHash = bcrypt.hashSync(newPassword, 10);

      const result = await dbManager.resetUserPassword(targetIdentifier, cleanCode, newPasswordHash);

      if (!result.success || !result.user) {
        registerFailedAttempt(resetRateKey, 5, 15 * 60 * 1000);
        const targetUser = await dbManager.findUserByUsernameOrEmail(targetIdentifier);
        const afterCheck = checkRateLimit(resetRateKey, 5, 15 * 60 * 1000);
        if (!afterCheck.allowed && targetUser) {
          await dbManager.clearUserResetCode(targetUser.id);
        }
        return res.status(400).json({ error: result.error || 'Failed to reset password.' });
      }

      clearFailedAttempts(resetRateKey);

      const user = result.user;
      const token = generateToken({
        userId: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
      });

      res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);

      res.json({
        success: true,
        message: 'Your password has been successfully reset. You are now logged in.',
        token,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role,
          agreedToTermsAt: user.agreedToTermsAt,
          createdAt: user.createdAt,
        },
      });
    } catch (err: any) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Failed to reset password' });
    }
  });

  // Auth Configuration (Google Client ID & Auth metadata)
  app.get('/api/auth/config', (_req: Request, res: Response) => {
    res.json({
      googleClientId: getConfiguredGoogleClientId(),
    });
  });

  // ==========================================
  // GOOGLE SIGN-IN / SIGN-UP (Cryptographically Verified ID Tokens Only)
  // ==========================================
  app.post('/api/auth/google', async (req: Request, res: Response) => {
    try {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const googleRateKey = `google_${clientIp}`;
      const rateStatus = checkRateLimit(googleRateKey, 15, 15 * 60 * 1000);
      if (!rateStatus.allowed) {
        return res.status(429).json({ error: 'Too many Google sign-in attempts. Please try again later.' });
      }

      const { credential, requestedUsername } = req.body;

      if (!credential || typeof credential !== 'string' || credential.split('.').length !== 3) {
        registerFailedAttempt(googleRateKey, 15, 15 * 60 * 1000);
        return res.status(401).json({
          error: 'A verified Google Sign-In token is required. Direct unverified email login is disabled.',
        });
      }

      // Verify Google ID token signature, expiry, email verification, and audience via Google tokeninfo
      const verifyResp = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
      );
      if (!verifyResp.ok) {
        registerFailedAttempt(googleRateKey, 15, 15 * 60 * 1000);
        return res.status(401).json({ error: 'Google ID token verification failed.' });
      }

      const tokenInfo: any = await verifyResp.json();
      const expectedAud = getConfiguredGoogleClientId();
      const isEmailVerified =
        tokenInfo?.email_verified === true || tokenInfo?.email_verified === 'true';
      const isNotExpired =
        !tokenInfo?.exp || Number(tokenInfo.exp) * 1000 > Date.now();
      const audMatches = Boolean(tokenInfo?.aud && tokenInfo.aud === expectedAud);

      if (!tokenInfo?.email || !isEmailVerified || !isNotExpired || !audMatches) {
        registerFailedAttempt(googleRateKey, 15, 15 * 60 * 1000);
        return res.status(401).json({
          error: 'Invalid or expired Google Sign-In credential.',
        });
      }

      clearFailedAttempts(googleRateKey);

      const cleanEmail = String(tokenInfo.email).trim().toLowerCase();
      const name = String(tokenInfo.name || tokenInfo.given_name || '');

      let user = await dbManager.findUserByEmail(cleanEmail);
      let isNewUser = false;

      if (!user) {
        isNewUser = true;
        let chosenUsername =
          typeof requestedUsername === 'string'
            ? requestedUsername.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
            : '';
        if (!chosenUsername || chosenUsername.length < 3) {
          const baseName = (name || cleanEmail.split('@')[0])
            .toLowerCase()
            .replace(/[^a-z0-9_]/g, '')
            .slice(0, 15);
          chosenUsername = baseName.length >= 3 ? baseName : `user_${crypto.randomBytes(3).toString('hex')}`;
        }

        let finalUsername = chosenUsername;
        let suffix = 1;
        while (await dbManager.findUserByUsername(finalUsername)) {
          finalUsername = `${chosenUsername}_${suffix}`;
          suffix++;
        }

        const dummyPassword = crypto.randomBytes(32).toString('hex');
        const passwordHash = bcrypt.hashSync(dummyPassword, 10);
        user = await dbManager.createUser(finalUsername, cleanEmail, passwordHash, new Date().toISOString());
      }

      const token = generateToken({
        userId: user.id,
        username: user.username,
        email: user.email,
        role: user.role === 'admin' ? 'admin' : 'user',
      });

      res.cookie(COOKIE_NAME, token, COOKIE_OPTIONS);
      return res.json({
        success: true,
        token,
        isNewUser,
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          role: user.role === 'admin' ? 'admin' : 'user',
          agreedToTermsAt: user.agreedToTermsAt,
          createdAt: user.createdAt,
        },
      });
    } catch (err: any) {
      console.error('Google Auth error:', err);
      res.status(500).json({ error: 'Google authentication failed' });
    }
  });

  // Update Username endpoint
  app.put('/api/auth/username', authMiddleware, async (req: any, res: Response) => {
    try {
      const { username } = req.body;
      if (!username || typeof username !== 'string') {
        return res.status(400).json({ error: 'Username is required' });
      }
      const clean = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (clean.length < 3 || clean.length > 25) {
        return res.status(400).json({ error: 'Username must be between 3 and 25 alphanumeric/underscore characters' });
      }

      const updated = await dbManager.updateUsername(req.user.userId, clean);
      return res.json({ success: true, user: updated });
    } catch (err: any) {
      return res.status(400).json({ error: err.message || 'Failed to update username' });
    }
  });

  // Offline 4-digit PIN setup & confirmation email receipt
  app.post('/api/user/offline-pin', authMiddleware, async (req: any, res: Response) => {
    try {
      const { pin, pinHash } = req.body;
      if (!pin || typeof pin !== 'string' || !/^\d{4}$/.test(pin.trim())) {
        return res.status(400).json({ error: 'Offline PIN must be a valid 4-digit numerical code (e.g. 1234)' });
      }

      const cleanPin = pin.trim();
      const user = await dbManager.findUserById(req.user.userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const hashToStore =
        typeof pinHash === 'string' && pinHash.trim().length >= 16
          ? pinHash.trim()
          : bcrypt.hashSync(cleanPin, 10);
      await dbManager.updateUserOfflinePin(user.id, hashToStore);

      // Send confirmation email with the PIN for safe keeping
      let emailResult = { sent: false };
      try {
        emailResult = await sendOfflinePinConfirmationEmail(user.email, user.username, cleanPin);
      } catch (e: any) {
        console.warn('[OFFLINE PIN] Could not send confirmation email:', e.message);
      }

      return res.json({
        success: true,
        message: '4-digit Offline PIN successfully configured and confirmation sent to your email.',
        emailSent: emailResult.sent,
      });
    } catch (err: any) {
      return res.status(500).json({ error: err.message || 'Failed to configure offline PIN' });
    }
  });

  // ==========================================
  // PAYSTACK WEBHOOK (VERIFICATION + AUTO-RECONCILIATION)
  // ==========================================
  app.get('/api/paystack/webhook', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'active',
      service: 'Ledger Paystack Webhook Handler',
      message: 'Configure this webhook URL in your Paystack Dashboard (Settings -> API Keys & Webhooks)',
      supportedEvents: ['charge.success', 'transfer.success', 'transfer.failed', 'transfer.reversed'],
    });
  });

  app.post('/api/paystack/webhook', async (req: any, res: Response) => {
    const signature = req.headers['x-paystack-signature'] as string;
    const rawBody = req.rawBody || JSON.stringify(req.body);

    const hasWebhookSecret = Boolean(
      process.env.PAYSTACK_WEBHOOK_SECRET?.trim() || paystackService.isKeyConfigured()
    );

    if (!hasWebhookSecret && process.env.NODE_ENV === 'production') {
      console.warn('[PAYSTACK WEBHOOK] Webhook secret is not configured in production!');
      return res.status(503).json({ error: 'Paystack webhook verification secret is not configured.' });
    }

    if (hasWebhookSecret) {
      const isVerified = paystackService.verifyWebhookSignature(rawBody, signature);
      if (!isVerified) {
        console.warn('[PAYSTACK WEBHOOK] Signature verification failed!');
        return res.status(400).json({ error: 'Invalid Paystack webhook signature' });
      }
    }

    const event = req.body;
    console.log('[PAYSTACK WEBHOOK] Received Event:', event?.event);

    try {
      if (event?.event === 'charge.success' && event?.data) {
        const reference = typeof event.data.reference === 'string' ? event.data.reference : '';
        const amountInUnits = Number(((event.data.amount || 0) / 100).toFixed(2));
        const currency = event.data.currency || 'GHS';
        const metadata = event.data.metadata || {};

        if (!reference || !Number.isFinite(amountInUnits) || amountInUnits <= 0) {
          return res.status(400).json({ error: 'Invalid charge payload' });
        }

        let transfer = await dbManager.getTransferByReference(reference);

        if (!transfer && metadata.goalId) {
          const targetGoal = await dbManager.getGoal(String(metadata.goalId));
          if (targetGoal && (!metadata.profileId || targetGoal.profileId === metadata.profileId)) {
            transfer = await dbManager.createTransfer({
              profileId: targetGoal.profileId,
              goalId: targetGoal.id,
              amount: amountInUnits,
              currency,
              direction: 'deposit',
              paystackReference: reference,
              status: 'pending',
              gatewayResponse: event.data.gateway_response || 'Paystack card/MoMo payment received',
            });
          }
        }

        // updateTransferStatus atomically credits goal.current and creates the ledger transaction once on pending -> success
        if (transfer && amountInUnits + 0.01 >= Number(transfer.amount || 0)) {
          await dbManager.updateTransferStatus(
            reference,
            'success',
            event.data,
            event.data.gateway_response || 'Paystack card/MoMo payment confirmed'
          );
        }

        await dbManager.logAudit('paystack.charge_success', 'Paystack', reference, {
          amount: amountInUnits,
          currency,
          customer: event.data.customer?.email,
          channel: event.data.channel,
        });
      } else if (event?.event === 'transfer.success' && event?.data) {
        const reference = event.data.reference;
        await dbManager.updateTransferStatus(
          reference,
          'success',
          event.data,
          event.data.gateway_response || 'Paystack confirmed transfer success'
        );
        await dbManager.logAudit('paystack.transfer_success', 'Paystack', reference, event.data);
      } else if ((event?.event === 'transfer.failed' || event?.event === 'transfer.reversed') && event?.data) {
        const reference = event.data.reference;
        await dbManager.updateTransferStatus(
          reference,
          'failed',
          event.data,
          event.data.gateway_response || 'Paystack transfer failed or was reversed'
        );
        await dbManager.logAudit('paystack.transfer_failed', 'Paystack', reference, event.data);
      }
    } catch (hookErr: any) {
      console.error('[PAYSTACK WEBHOOK] Processing error:', hookErr);
    }

    // Always respond 200 to Paystack so it does not retry or drop webhooks
    res.status(200).json({ received: true });
  });

  // ==========================================
  // PROFILES ROUTES
  // ==========================================

  app.get('/api/profiles', authMiddleware, async (req: any, res: Response) => {
    const profiles = await dbManager.getProfiles(req.user.userId);
    res.json(profiles);
  });

  app.post('/api/profiles', authMiddleware, async (req: any, res: Response) => {
    const { name, color, displayCurrency, type, isLocked, pin } = req.body;
    if (!name || typeof name !== 'string' || name.trim() === '') {
      return res.status(400).json({ error: 'Profile name is required' });
    }
    if (isLocked && (!pin || typeof pin !== 'string' || pin.trim().length < 4)) {
      return res.status(400).json({ error: 'PIN must be at least 4 digits to lock this profile' });
    }
    try {
      const profile = await dbManager.createProfile(
        name.trim(),
        typeof color === 'string' && color.trim() ? color.trim() : '#1A1A1A',
        typeof displayCurrency === 'string' && displayCurrency.trim() ? displayCurrency.trim() : 'GHS',
        typeof type === 'string' && type.trim() ? type.trim() : 'personal',
        Boolean(isLocked),
        typeof pin === 'string' ? pin : undefined,
        req.user.userId
      );
      res.status(201).json(profile);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to create profile' });
    }
  });

  app.patch('/api/profiles/:id', authMiddleware, async (req: any, res: Response) => {
    try {
      const { profile: authorized, forbidden } = await resolveAuthorizedProfile(req.params.id, req.user);
      if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
      if (!authorized) return res.status(404).json({ error: 'Profile not found' });

      const {
        name,
        color,
        displayCurrency,
        type,
        exchangeRates,
        isLocked,
        pin,
        newPin,
        currentPin,
        autoMonthlyReset,
      } = req.body;

      const profile = await dbManager.updateProfileWithLock(authorized.id, {
        ...(typeof name === 'string' ? { name: name.trim() } : {}),
        ...(typeof color === 'string' ? { color } : {}),
        ...(typeof displayCurrency === 'string' ? { displayCurrency } : {}),
        ...(typeof type === 'string' ? { type } : {}),
        ...(exchangeRates && typeof exchangeRates === 'object' ? { exchangeRates } : {}),
        ...(typeof isLocked === 'boolean' ? { isLocked } : {}),
        ...(typeof pin === 'string' ? { pin } : {}),
        ...(typeof newPin === 'string' ? { newPin } : {}),
        ...(typeof currentPin === 'string' ? { currentPin } : {}),
        ...(typeof autoMonthlyReset === 'boolean' ? { autoMonthlyReset } : {}),
      });
      if (!profile) return res.status(404).json({ error: 'Profile not found' });
      res.json(profile);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to update profile' });
    }
  });

  app.post('/api/profiles/:id/reset-balance', authMiddleware, async (req: any, res: Response) => {
    try {
      const { profile, forbidden } = await resolveAuthorizedProfile(req.params.id, req.user);
      if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
      if (!profile) return res.status(404).json({ error: 'Profile not found' });

      const now = new Date().toISOString();
      const updated = await dbManager.updateProfileWithLock(profile.id, {
        balanceResetAt: now,
      });

      await dbManager.logAudit(
        'profile.balance_reset',
        'profile',
        profile.id,
        {
          userId: req.user.userId,
          details: 'Active net balance reset to zero. Historical transactions archived to Monthly History. (Savings vaults and debts preserved untouched).',
        }
      );

      res.json({
        success: true,
        message: 'Active net balance reset to zero. Historical transactions safely preserved in your Monthly History archive.',
        profile: updated,
      });
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to reset balance' });
    }
  });

  app.post('/api/profiles/:id/verify-pin', authMiddleware, async (req: any, res: Response) => {
    try {
      const { profile, forbidden } = await resolveAuthorizedProfile(req.params.id, req.user);
      if (forbidden) return res.status(403).json({ success: false, error: 'Access denied to this profile' });
      if (!profile) return res.status(404).json({ success: false, error: 'Profile not found' });

      const rateKey = `profpin_${req.user.userId}_${profile.id}`;
      const rateStatus = checkRateLimit(rateKey, 5, 15 * 60 * 1000);
      if (!rateStatus.allowed) {
        return res.status(429).json({ success: false, error: 'Too many incorrect PIN attempts. Try again later.' });
      }

      const { pin } = req.body;
      if (!pin || typeof pin !== 'string') {
        return res.status(400).json({ success: false, error: 'PIN is required' });
      }
      const isValid = await dbManager.verifyProfilePin(profile.id, pin);
      if (!isValid) {
        registerFailedAttempt(rateKey, 5, 15 * 60 * 1000);
        return res.status(401).json({ success: false, error: 'Incorrect profile PIN' });
      }
      clearFailedAttempts(rateKey);
      res.json({ success: true, message: 'Profile unlocked successfully' });
    } catch (err: any) {
      res.status(400).json({ success: false, error: err.message || 'Verification failed' });
    }
  });

  app.delete('/api/profiles/:id', authMiddleware, async (req: any, res: Response) => {
    try {
      const { profile, forbidden } = await resolveAuthorizedProfile(req.params.id, req.user);
      if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
      if (!profile) return res.status(404).json({ error: 'Profile not found' });

      const userProfiles = await dbManager.getProfiles(req.user.userId);
      if (userProfiles.length <= 1) {
        return res.status(400).json({ error: 'Cannot delete your last remaining profile' });
      }

      await dbManager.deleteProfile(profile.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({ error: err.message });
    }
  });

  // ==========================================
  // TRANSACTIONS ROUTES
  // ==========================================

  app.get('/api/transactions', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.json([]);

    let transactions = await dbManager.getTransactions(profile.id);

    const { type, category, search, from, to } = req.query;
    if (type) {
      transactions = transactions.filter((t) => t.type === type);
    }
    if (category) {
      transactions = transactions.filter((t) => t.category.toLowerCase() === (category as string).toLowerCase());
    }
    if (search) {
      const q = (search as string).toLowerCase();
      transactions = transactions.filter(
        (t) => t.note.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)
      );
    }
    if (from) {
      transactions = transactions.filter((t) => t.date >= (from as string));
    }
    if (to) {
      transactions = transactions.filter((t) => t.date <= (to as string));
    }

    res.json(transactions);
  });

  app.post('/api/transactions', authMiddleware, async (req: any, res: Response) => {
    const { profileId, type, amount, currency, category, date, note, recurring } = req.body;
    if (!profileId || !type || amount === undefined || !currency || !category) {
      return res.status(400).json({ error: 'Missing required transaction fields' });
    }
    if (type !== 'income' && type !== 'expense') {
      return res.status(400).json({ error: 'Transaction type must be income or expense' });
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: 'Transaction amount must be a positive number' });
    }

    const { profile, forbidden } = await resolveAuthorizedProfile(profileId, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const tx = await dbManager.createTransaction({
      profileId: profile.id,
      type,
      amount: numAmount,
      currency: String(currency),
      category: String(category),
      date: typeof date === 'string' && date ? date : new Date().toISOString().split('T')[0],
      note: typeof note === 'string' ? note : '',
      recurring: typeof recurring === 'string' ? (recurring as any) : 'none',
    });

    // Check if an expense causes a budget to breach 100% + 5% (105% hard stop)
    let budgetExceededAlert = null;
    if (type === 'expense') {
      try {
        const budgets = await dbManager.getBudgets(profile.id);
        const matchedBudget = budgets.find(
          (b) => b.category.toLowerCase().trim() === String(category).toLowerCase().trim()
        );
        if (matchedBudget && matchedBudget.limit > 0) {
          const now = new Date();
          const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
          const allTxs = await dbManager.getTransactions(profile.id);
          const totalCategoryExpenses = allTxs
            .filter((t) => t.type === 'expense' && t.date.startsWith(currentYearMonth) && t.category.toLowerCase().trim() === String(category).toLowerCase().trim())
            .reduce((sum, t) => sum + t.amount, 0);

          const maxCap = matchedBudget.limit * 1.05; // 105% cap
          if (totalCategoryExpenses >= maxCap) {
            budgetExceededAlert = {
              category: matchedBudget.category,
              limit: matchedBudget.limit,
              rawSpent: totalCategoryExpenses,
              cappedSpent: Number(maxCap.toFixed(2)),
              currency: matchedBudget.currency,
              isExceeded: true,
              message: `⚠️ Budget threshold exceeded! Expenditures for "${matchedBudget.category}" reached 105% (${maxCap.toLocaleString()} ${matchedBudget.currency}). Budget calculations are now frozen at 105%—further expenses will not be counted in this budget.`,
            };
          }
        }
      } catch (err) {
        console.error('Budget check error:', err);
      }
    }

    res.status(201).json({ ...tx, budgetExceededAlert });
  });

  app.patch('/api/transactions/:id', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getTransaction(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Transaction not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this transaction' });

    const { type, amount, currency, category, date, note, recurring } = req.body;
    const safeUpdates: Record<string, any> = {};
    if (type === 'income' || type === 'expense') safeUpdates.type = type;
    if (amount !== undefined) {
      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return res.status(400).json({ error: 'Amount must be a positive number' });
      }
      safeUpdates.amount = numAmount;
    }
    if (typeof currency === 'string') safeUpdates.currency = currency;
    if (typeof category === 'string' && category.trim()) safeUpdates.category = category.trim();
    if (typeof date === 'string' && date.trim()) safeUpdates.date = date.trim();
    if (typeof note === 'string') safeUpdates.note = note;
    if (typeof recurring === 'string') safeUpdates.recurring = recurring;

    const updated = await dbManager.updateTransaction(existing.id, safeUpdates);
    if (!updated) return res.status(404).json({ error: 'Transaction not found' });

    let budgetExceededAlert = null;
    if (updated.type === 'expense') {
      try {
        const budgets = await dbManager.getBudgets(updated.profileId);
        const matchedBudget = budgets.find(
          (b) => b.category.toLowerCase().trim() === updated.category.toLowerCase().trim()
        );
        if (matchedBudget && matchedBudget.limit > 0) {
          const now = new Date();
          const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
          const allTxs = await dbManager.getTransactions(updated.profileId);
          const totalCategoryExpenses = allTxs
            .filter((t) => t.type === 'expense' && t.date.startsWith(currentYearMonth) && t.category.toLowerCase().trim() === updated.category.toLowerCase().trim())
            .reduce((sum, t) => sum + t.amount, 0);

          const maxCap = matchedBudget.limit * 1.05;
          if (totalCategoryExpenses >= maxCap) {
            budgetExceededAlert = {
              category: matchedBudget.category,
              limit: matchedBudget.limit,
              rawSpent: totalCategoryExpenses,
              cappedSpent: Number(maxCap.toFixed(2)),
              currency: matchedBudget.currency,
              isExceeded: true,
              message: `⚠️ Budget threshold exceeded! Expenditures for "${matchedBudget.category}" reached 105% (${maxCap.toLocaleString()} ${matchedBudget.currency}). Budget calculations are now frozen at 105%—further expenses will not be counted in this budget.`,
            };
          }
        }
      } catch (err) {
        console.error('Budget check error on patch:', err);
      }
    }

    res.json({ ...updated, budgetExceededAlert });
  });

  app.delete('/api/transactions/:id', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getTransaction(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Transaction not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this transaction' });

    const success = await dbManager.deleteTransaction(existing.id);
    if (!success) return res.status(404).json({ error: 'Transaction not found' });
    res.json({ success: true });
  });

  app.get('/api/transactions/export', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const transactions = await dbManager.getTransactions(profile.id);

    // CSV Header
    let csv = 'ID,Date,Type,Category,Amount,Currency,Note,Recurring,CreatedAt\n';
    transactions.forEach((t) => {
      const row = [
        sanitizeCsvCell(t.id),
        sanitizeCsvCell(t.date),
        sanitizeCsvCell(t.type),
        sanitizeCsvCell(t.category || ''),
        t.amount,
        sanitizeCsvCell(t.currency),
        sanitizeCsvCell(t.note || ''),
        sanitizeCsvCell(t.recurring),
        sanitizeCsvCell(t.createdAt),
      ].join(',');
      csv += `${row}\n`;
    });

    const safeFileId = profile.id.replace(/[^a-zA-Z0-9_-]/g, '');
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="ledger_transactions_${safeFileId}.csv"`);
    res.send(csv);
  });

  app.post('/api/transactions/import', authMiddleware, async (req: any, res: Response) => {
    const { profileId, csvData } = req.body;
    if (!profileId || typeof csvData !== 'string' || !csvData.trim()) {
      return res.status(400).json({ error: 'profileId and csvData are required' });
    }

    const { profile, forbidden } = await resolveAuthorizedProfile(profileId, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const lines = csvData.trim().split('\n');
    if (lines.length < 2) {
      return res.status(400).json({ error: 'CSV data is empty or invalid' });
    }

    let count = 0;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split(',');
      if (parts.length >= 5) {
        const date = parts[1]?.replace(/"/g, '').trim() || new Date().toISOString().split('T')[0];
        const type = (parts[2]?.replace(/"/g, '').trim().toLowerCase() === 'income' ? 'income' : 'expense') as 'income' | 'expense';
        const category = parts[3]?.replace(/"/g, '').trim() || 'General';
        const amount = parseFloat(parts[4]?.replace(/"/g, '').trim()) || 0;
        const currency = parts[5]?.replace(/"/g, '').trim() || 'GHS';
        const note = parts[6]?.replace(/"/g, '').trim() || '';

        if (Number.isFinite(amount) && amount > 0) {
          await dbManager.createTransaction({
            profileId: profile.id,
            date,
            type,
            category,
            amount,
            currency,
            note,
            recurring: 'none',
          });
          count++;
        }
      }
    }

    res.json({ success: true, count, message: `Successfully imported ${count} transactions` });
  });

  // ==========================================
  // BUDGETS ROUTES
  // ==========================================

  app.get('/api/budgets', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.json([]);

    const budgets = await dbManager.getBudgets(profile.id);

    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const allTxs = await dbManager.getTransactions(profile.id);
    const txs = allTxs.filter((t) => t.type === 'expense' && t.date.startsWith(currentYearMonth));

    const budgetsWithSpent = budgets.map((b) => {
      const rawSpent = txs
        .filter((t) => t.category.toLowerCase().trim() === b.category.toLowerCase().trim())
        .reduce((sum, t) => sum + t.amount, 0);

      const maxLimit = b.limit * 1.05; // 100% + 5%
      const isExceeded = b.limit > 0 && rawSpent >= maxLimit;
      const cappedSpent = isExceeded ? Number(maxLimit.toFixed(2)) : Number(rawSpent.toFixed(2));
      const percentage = b.limit > 0 ? (isExceeded ? 105 : Math.round((rawSpent / b.limit) * 100)) : 0;
      const remaining = isExceeded ? 0 : Math.max(0, Number((b.limit - rawSpent).toFixed(2)));

      return {
        ...b,
        spent: cappedSpent,
        rawSpent: Number(rawSpent.toFixed(2)),
        cappedSpent,
        isExceeded,
        status: isExceeded ? 'exceeded_locked' : 'normal',
        percentage,
        remaining,
      };
    });

    res.json(budgetsWithSpent);
  });

  app.post('/api/budgets', authMiddleware, async (req: any, res: Response) => {
    const { profileId, category, limit, currency } = req.body;
    const numLimit = Number(limit);
    if (!profileId || typeof category !== 'string' || !category.trim() || !Number.isFinite(numLimit) || numLimit <= 0) {
      return res.status(400).json({ error: 'Valid profileId, category, and positive limit are required' });
    }
    const { profile, forbidden } = await resolveAuthorizedProfile(profileId, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const budget = await dbManager.upsertBudget({
      profileId: profile.id,
      category: category.trim(),
      limit: numLimit,
      currency: typeof currency === 'string' && currency ? currency : 'GHS',
    });
    res.status(201).json(budget);
  });

  app.delete('/api/budgets/:id', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getBudget(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Budget not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this budget' });

    await dbManager.deleteBudget(existing.id);
    res.json({ success: true });
  });

  // ==========================================
  // SAVINGS GOALS & PAYSTACK REAL MONEY FUNDING
  // ==========================================

  app.get('/api/goals', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.json([]);
    const goals = await dbManager.getGoals(profile.id);
    res.json(goals);
  });

  app.post('/api/goals', authMiddleware, async (req: any, res: Response) => {
    const {
      profileId,
      name,
      target,
      currency,
      deadline,
      paystackDestination,
      current,
      vaultType,
      interestRateApr,
      isLocked,
      lockPeriodDays,
    } = req.body;
    const numTarget = Number(target);
    if (!profileId || typeof name !== 'string' || !name.trim() || !Number.isFinite(numTarget) || numTarget <= 0) {
      return res.status(400).json({ error: 'Valid profileId, name, and positive target are required' });
    }

    const { profile, forbidden } = await resolveAuthorizedProfile(profileId, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const isRealPaystackVault = paystackDestination?.type === 'paystack_recipient';
    const initialCurrent = isRealPaystackVault ? 0 : Math.max(0, Number(current || 0) || 0);

    const goal = await dbManager.createGoal({
      profileId: profile.id,
      name: name.trim(),
      target: numTarget,
      currency: typeof currency === 'string' && currency ? currency : 'GHS',
      deadline,
      current: initialCurrent,
      vaultType: vaultType || 'locked_savings',
      interestRateApr: interestRateApr !== undefined ? Number(interestRateApr) : 6.5,
      isLocked: isLocked !== undefined ? Boolean(isLocked) : true,
      lockPeriodDays: lockPeriodDays ? Number(lockPeriodDays) : undefined,
      paystackDestination: paystackDestination || { type: 'none' },
    });
    res.status(201).json(goal);
  });

  app.patch('/api/goals/:id', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getGoal(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Goal not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this savings vault' });

    // Whitelist mutable metadata fields; never allow direct balance (`current`) tampering
    const {
      name,
      target,
      currency,
      deadline,
      vaultType,
      paystackDestination,
      isLocked,
      lockPeriodDays,
    } = req.body;

    const safeUpdates: Record<string, any> = {};
    if (typeof name === 'string' && name.trim()) safeUpdates.name = name.trim();
    if (target !== undefined) {
      const numTarget = Number(target);
      if (!Number.isFinite(numTarget) || numTarget <= 0) {
        return res.status(400).json({ error: 'Target must be a positive number' });
      }
      safeUpdates.target = numTarget;
    }
    if (typeof currency === 'string' && currency) safeUpdates.currency = currency;
    if (deadline !== undefined) safeUpdates.deadline = deadline;
    if (typeof vaultType === 'string') safeUpdates.vaultType = vaultType;
    if (paystackDestination && typeof paystackDestination === 'object') {
      safeUpdates.paystackDestination = paystackDestination;
    }
    if (typeof isLocked === 'boolean') safeUpdates.isLocked = isLocked;
    if (lockPeriodDays !== undefined) safeUpdates.lockPeriodDays = Number(lockPeriodDays);

    const updated = await dbManager.updateGoal(existing.id, safeUpdates);
    if (!updated) return res.status(404).json({ error: 'Goal not found' });
    res.json(updated);
  });

  app.delete('/api/goals/:id', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getGoal(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Goal not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this savings vault' });

    await dbManager.deleteGoal(existing.id);
    res.json({ success: true });
  });

  // REAL MONEY GOAL FUNDING VIA PAYSTACK
  app.post('/api/goals/:id/fund', authMiddleware, async (req: any, res: Response) => {
    const { amount, currency } = req.body;
    const goal = await dbManager.getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Goal not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(goal.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this savings vault' });

    const fundAmount = Number(amount);
    if (!Number.isFinite(fundAmount) || fundAmount <= 0) {
      return res.status(400).json({ error: 'A valid funding amount is required' });
    }

    const fundCurrency = currency || goal.currency || 'GHS';

    // If goal has no Paystack destination, manual direct funding is applied
    if (goal.paystackDestination?.type !== 'paystack_recipient' || !goal.paystackDestination.recipientCode) {
      const newCurrent = (goal.current || 0) + fundAmount;
      await dbManager.updateGoal(goal.id, { current: newCurrent, status: 'active' });

      await dbManager.createTransaction({
        profileId: goal.profileId,
        type: 'expense',
        amount: fundAmount,
        currency: fundCurrency,
        category: 'Savings & Investments',
        date: new Date().toISOString().split('T')[0],
        note: `Manual fund contribution to goal: ${goal.name}`,
        recurring: 'none',
      });

      return res.json({
        success: true,
        goal: { ...goal, current: newCurrent },
        mode: 'manual',
        message: `Successfully credited ${fundCurrency} ${fundAmount.toLocaleString()} to ${goal.name}`,
      });
    }

    // Initiate real Paystack bank / mobile money transfer
    try {
      const result = await paystackService.initiateTransfer({
        goalId: goal.id,
        profileId: goal.profileId,
        amount: fundAmount,
        currency: fundCurrency,
        recipientCode: goal.paystackDestination.recipientCode,
        reason: `Ledger Savings: ${goal.name}`,
      });

      res.json({
        success: true,
        transfer: result.transfer,
        reference: result.reference,
        simulated: result.simulated,
        mode: 'paystack_transfer',
        message: result.simulated
          ? `Paystack sandbox transfer recorded (Ref: ${result.reference}). Awaiting explicit confirmation.`
          : `Live Paystack transfer in flight. Reference: ${result.reference}`,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Paystack transfer initiation failed' });
    }
  });

  app.get('/api/goals/:id/transfers', authMiddleware, async (req: any, res: Response) => {
    const goal = await dbManager.getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Goal not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(goal.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this savings vault' });

    const transfers = await dbManager.getTransfers(goal.id);
    res.json(transfers);
  });

  // ==========================================
  // SAVINGS VAULT WITHDRAWALS (Admin Controlled Payouts + 2% standard & 10% early penalty)
  // ==========================================

  app.post('/api/goals/:id/withdraw-request', authMiddleware, async (req: any, res: Response) => {
    try {
      const goal = await dbManager.getGoal(req.params.id);
      if (!goal) return res.status(404).json({ error: 'Savings Vault not found' });

      const { profile, forbidden } = await resolveAuthorizedProfile(goal.profileId, req.user);
      if (forbidden || !profile) {
        return res.status(403).json({ error: 'Access denied to withdraw from this savings vault' });
      }

      if ((goal.current || 0) <= 0) {
        return res.status(400).json({ error: 'Cannot withdraw from an empty savings vault' });
      }

      const { bankOrProvider, accountNumber, accountName, amount } = req.body;
      if (!bankOrProvider || !accountNumber || !accountName) {
        return res.status(400).json({ error: 'Bank/Mobile Money provider, account number, and recipient name are required for payout' });
      }

      const currentBalance = Number((goal.current || 0).toFixed(2));
      let withdrawAmount = amount !== undefined && amount !== null && amount !== '' ? Number(amount) : currentBalance;

      if (isNaN(withdrawAmount) || withdrawAmount <= 0) {
        return res.status(400).json({ error: 'Please enter a valid withdrawal amount greater than 0' });
      }

      if (withdrawAmount > currentBalance) {
        return res.status(400).json({
          error: `Requested amount (${goal.currency || 'GHS'} ${withdrawAmount.toFixed(2)}) exceeds available vault balance (${goal.currency || 'GHS'} ${currentBalance.toFixed(2)})`
        });
      }

      withdrawAmount = Number(withdrawAmount.toFixed(2));

      const now = new Date();
      const deadline = goal.deadline ? new Date(goal.deadline) : null;
      // Early withdrawal if deadline is set and in the future
      const isEarlyWithdrawal = Boolean(deadline && now < deadline);
      const standardFeePercent = 2; // 2% standard fee
      const earlyPenaltyPercent = isEarlyWithdrawal ? 10 : 0; // 10% penalty if early
      const totalFeePercent = standardFeePercent + earlyPenaltyPercent; // 2% or 12%

      const feeAmount = Number(((withdrawAmount * totalFeePercent) / 100).toFixed(2));
      const netPayoutAmount = Number((withdrawAmount - feeAmount).toFixed(2));
      const remainingVaultBalance = Number((currentBalance - withdrawAmount).toFixed(2));

      const withdrawalRequest = await dbManager.createWithdrawalRequest({
        userId: req.user.userId,
        userEmail: req.user.email,
        userName: req.user.username,
        profileId: goal.profileId,
        goalId: goal.id,
        goalName: goal.name,
        vaultAmount: withdrawAmount,
        requestedAmount: withdrawAmount,
        remainingVaultBalance,
        bankName: bankOrProvider.trim(),
        accountNumber: accountNumber.trim(),
        accountName: accountName.trim(),
        isEarlyWithdrawal,
        standardFeePercent,
        earlyPenaltyPercent,
        totalFeePercent,
        feeAmount,
        netPayoutAmount,
        currency: goal.currency || 'GHS',
        payoutDetails: {
          bankOrProvider: bankOrProvider.trim(),
          accountNumber: accountNumber.trim(),
          accountName: accountName.trim(),
        },
      });

      // Immediately deduct withdrawal amount from vault balance to avoid disputes
      await dbManager.updateGoal(goal.id, {
        current: remainingVaultBalance,
        status: 'pending_withdrawal',
      });

      res.status(201).json(withdrawalRequest);
    } catch (err: any) {
      console.error('Withdrawal request error:', err);
      res.status(500).json({ error: err.message || 'Failed to submit withdrawal request' });
    }
  });

  app.get('/api/withdrawals', authMiddleware, async (req: any, res: Response) => {
    try {
      const isAdmin = req.user.role === 'admin';
      const userId = isAdmin && req.query.all === 'true' ? undefined : req.user.userId;
      const requests = await dbManager.getWithdrawalRequests(userId);
      res.json(requests);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch withdrawals' });
    }
  });

  // ==========================================
  // ADMIN "GOD MODE" ENDPOINTS
  // ==========================================

  app.get('/api/admin/stats', adminMiddleware, async (_req: any, res: Response) => {
    try {
      const stats = await dbManager.getAdminPlatformStats();
      res.json(stats);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch platform stats' });
    }
  });

  app.get('/api/admin/users', adminMiddleware, async (_req: any, res: Response) => {
    try {
      const users = await dbManager.getAllUsersWithStats();
      res.json(users);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch platform users' });
    }
  });

  app.get('/api/admin/users/:id/details', adminMiddleware, async (req: any, res: Response) => {
    try {
      const details = await dbManager.getUserFullDetails(req.params.id);
      if (!details) {
        return res.status(404).json({ error: 'User not found' });
      }
      res.json(details);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch user details' });
    }
  });

  app.patch('/api/admin/users/:id/role', adminMiddleware, async (req: any, res: Response) => {
    try {
      const { role } = req.body;
      if (role !== 'admin' && role !== 'user') {
        return res.status(400).json({ error: 'Role must be either "admin" or "user"' });
      }
      const success = await dbManager.updateUserRole(req.params.id, role);
      if (!success) return res.status(404).json({ error: 'User not found' });
      res.json({ success: true, role });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to update user role' });
    }
  });

  app.delete('/api/admin/users/:id', adminMiddleware, async (req: any, res: Response) => {
    try {
      if (req.params.id === req.user.id || req.params.id === req.user.userId) {
        return res.status(400).json({ error: 'Cannot delete your own administrator account' });
      }
      await dbManager.deleteUser(req.params.id);
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to delete user' });
    }
  });

  app.get('/api/admin/withdrawals', adminMiddleware, async (_req: any, res: Response) => {
    try {
      const requests = await dbManager.getWithdrawalRequests();
      res.json(requests);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch withdrawal requests' });
    }
  });

  app.post('/api/admin/withdrawals/:id/approve', adminMiddleware, async (req: any, res: Response) => {
    try {
      const { paystackReference, notes } = req.body;
      const request = await dbManager.getWithdrawalRequestById(req.params.id);
      if (!request) return res.status(404).json({ error: 'Withdrawal request not found' });
      if (request.status !== 'pending') {
        return res.status(400).json({ error: `Withdrawal request is already ${request.status}` });
      }

      const ref = paystackReference || `LEDGER_PAY_${Date.now()}`;
      const updated = await dbManager.updateWithdrawalRequest(req.params.id, {
        status: 'approved',
        approvedAt: new Date().toISOString(),
        paystackTransferReference: ref,
        adminNotes: notes || '',
      });

      // Funds were already deducted from vault upon request submission.
      // Update goal status: if no balance remains, mark withdrawn; otherwise restore to active.
      const goal = await dbManager.getGoal(request.goalId);
      if (goal) {
        const remaining = Number((goal.current || 0).toFixed(2));
        await dbManager.updateGoal(goal.id, {
          status: remaining <= 0 ? 'withdrawn' : 'active',
        });
      }

      // Record transfer in database
      await dbManager.createTransfer({
        profileId: request.profileId,
        goalId: request.goalId,
        amount: request.netPayoutAmount,
        currency: request.currency,
        direction: 'withdrawal',
        paystackReference: ref,
        status: 'success',
        gatewayResponse: `Disbursed ${request.currency} ${request.netPayoutAmount} to ${request.payoutDetails.bankOrProvider} (${request.payoutDetails.accountNumber})`,
      });

      res.json({ success: true, request: updated });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to approve withdrawal request' });
    }
  });

  app.post('/api/admin/withdrawals/:id/reject', adminMiddleware, async (req: any, res: Response) => {
    try {
      const { reason } = req.body;
      const request = await dbManager.getWithdrawalRequestById(req.params.id);
      if (!request) return res.status(404).json({ error: 'Withdrawal request not found' });

      const updated = await dbManager.updateWithdrawalRequest(req.params.id, {
        status: 'rejected',
        rejectionReason: reason || 'Declined by platform administrator',
      });

      // Refund deducted amount back to goal balance and restore status to active
      const goal = await dbManager.getGoal(request.goalId);
      if (goal) {
        const refundAmount = request.requestedAmount || request.vaultAmount || 0;
        const restoredBalance = Number(((goal.current || 0) + refundAmount).toFixed(2));
        await dbManager.updateGoal(goal.id, {
          current: restoredBalance,
          status: 'active',
        });
      }

      res.json({ success: true, request: updated });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to reject withdrawal request' });
    }
  });

  // ==========================================
  // DEBTS ROUTES
  // ==========================================

  app.get('/api/debts', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.json([]);
    const debts = await dbManager.getDebts(profile.id);
    res.json(debts);
  });

  app.post('/api/debts', authMiddleware, async (req: any, res: Response) => {
    const { profileId, direction, person, amount, currency, dueDate, note, paid } = req.body;
    const numAmount = Number(amount);
    if (
      !profileId ||
      (direction !== 'i_owe' && direction !== 'owed_to_me') ||
      typeof person !== 'string' ||
      !person.trim() ||
      !Number.isFinite(numAmount) ||
      numAmount <= 0
    ) {
      return res.status(400).json({ error: 'Valid debt fields are required' });
    }

    const { profile, forbidden } = await resolveAuthorizedProfile(profileId, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });

    const debt = await dbManager.createDebt({
      profileId: profile.id,
      direction,
      person: person.trim(),
      amount: numAmount,
      currency: typeof currency === 'string' && currency ? currency : 'GHS',
      dueDate,
      note: typeof note === 'string' ? note : '',
      paid: Math.max(0, Math.min(numAmount, Number(paid || 0) || 0)),
    });
    res.status(201).json(debt);
  });

  app.patch('/api/debts/:id', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getDebt(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Debt record not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this debt record' });

    const { direction, person, amount, currency, dueDate, note, paid } = req.body;
    const safeUpdates: Record<string, any> = {};
    if (direction === 'i_owe' || direction === 'owed_to_me') safeUpdates.direction = direction;
    if (typeof person === 'string' && person.trim()) safeUpdates.person = person.trim();
    if (amount !== undefined) {
      const numAmount = Number(amount);
      if (!Number.isFinite(numAmount) || numAmount <= 0) {
        return res.status(400).json({ error: 'Amount must be a positive number' });
      }
      safeUpdates.amount = numAmount;
    }
    if (typeof currency === 'string' && currency) safeUpdates.currency = currency;
    if (dueDate !== undefined) safeUpdates.dueDate = dueDate;
    if (typeof note === 'string') safeUpdates.note = note;
    if (paid !== undefined) {
      const numPaid = Number(paid);
      if (!Number.isFinite(numPaid) || numPaid < 0) {
        return res.status(400).json({ error: 'Paid amount cannot be negative' });
      }
      safeUpdates.paid = numPaid;
    }

    const updated = await dbManager.updateDebt(existing.id, safeUpdates);
    if (!updated) return res.status(404).json({ error: 'Debt record not found' });
    res.json(updated);
  });

  app.post('/api/debts/:id/payment', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getDebt(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Debt record not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this debt record' });

    const { amount } = req.body;
    const paymentAmount = Number(amount);
    if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
      return res.status(400).json({ error: 'Valid payment amount is required' });
    }
    const debt = await dbManager.recordDebtPayment(existing.id, paymentAmount);
    if (!debt) return res.status(404).json({ error: 'Debt record not found' });

    const isIOwe = debt.direction === 'i_owe';
    await dbManager.createTransaction({
      profileId: debt.profileId,
      type: isIOwe ? 'expense' : 'income',
      amount: paymentAmount,
      currency: debt.currency,
      category: 'Debt Repayments',
      date: new Date().toISOString().split('T')[0],
      note: isIOwe ? `Paid debt installment to ${debt.person}` : `Received debt installment from ${debt.person}`,
      recurring: 'none',
    });

    res.json({ success: true, debt });
  });

  app.delete('/api/debts/:id', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getDebt(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Debt record not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this debt record' });

    await dbManager.deleteDebt(existing.id);
    res.json({ success: true });
  });

  // ==========================================
  // REPORTS & ANALYTICS
  // ==========================================

  app.get('/api/reports/summary', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.json({});

    const txs = await dbManager.getTransactions(profile.id);
    const goals = await dbManager.getGoals(profile.id);
    const debts = await dbManager.getDebts(profile.id);

    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
    const cycleMonthLabel = monthFormatter.format(now);

    const isAutoMonthly = profile.autoMonthlyReset !== false;
    let totalIncome = 0;
    let totalExpense = 0;
    let monthIncome = 0;
    let monthExpense = 0;
    let cycleIncome = 0;
    let cycleExpense = 0;

    const resetTimestamp = profile.balanceResetAt ? new Date(profile.balanceResetAt).getTime() : null;

    txs.forEach((t) => {
      const converted = convertAmount(t.amount, t.currency, profile.displayCurrency, profile.exchangeRates);
      const isThisMonth = t.date.startsWith(currentYearMonth);

      if (t.type === 'income') {
        totalIncome += converted;
        if (isThisMonth) monthIncome += converted;
      } else {
        totalExpense += converted;
        if (isThisMonth) monthExpense += converted;
      }

      let inCycle = false;
      if (resetTimestamp) {
        const txTime = new Date(t.date).getTime();
        inCycle = txTime >= resetTimestamp;
      } else if (isAutoMonthly) {
        inCycle = isThisMonth;
      } else {
        inCycle = true;
      }

      if (inCycle) {
        if (t.type === 'income') cycleIncome += converted;
        else cycleExpense += converted;
      }
    });

    const allTimeNetBalance = totalIncome - totalExpense;
    const cycleNet = cycleIncome - cycleExpense;
    const monthNet = monthIncome - monthExpense;

    const activeNetBalance = isAutoMonthly || resetTimestamp ? cycleNet : allTimeNetBalance;
    const savingsRate = monthIncome > 0 ? Math.max(0, Math.round(((monthIncome - monthExpense) / monthIncome) * 100)) : 0;

    const totalSavedInGoals = goals.reduce(
      (sum, g) => sum + convertAmount(g.current, g.currency, profile.displayCurrency, profile.exchangeRates),
      0
    );

    const totalIOwe = debts
      .filter((d) => d.direction === 'i_owe')
      .reduce((sum, d) => sum + convertAmount(Math.max(0, d.amount - (d.paid || 0)), d.currency, profile.displayCurrency, profile.exchangeRates), 0);

    const totalOwedToMe = debts
      .filter((d) => d.direction === 'owed_to_me')
      .reduce((sum, d) => sum + convertAmount(Math.max(0, d.amount - (d.paid || 0)), d.currency, profile.displayCurrency, profile.exchangeRates), 0);

    res.json({
      currency: profile.displayCurrency,
      netBalance: Math.round(activeNetBalance * 100) / 100,
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalExpense: Math.round(totalExpense * 100) / 100,
      monthIncome: Math.round(monthIncome * 100) / 100,
      monthExpense: Math.round(monthExpense * 100) / 100,
      monthNet: Math.round(monthNet * 100) / 100,
      savingsRate,
      totalSavedInGoals: Math.round(totalSavedInGoals * 100) / 100,
      totalIOwe: Math.round(totalIOwe * 100) / 100,
      totalOwedToMe: Math.round(totalOwedToMe * 100) / 100,
      transactionCount: txs.length,
      allTimeNetBalance: Math.round(allTimeNetBalance * 100) / 100,
      cycleNetBalance: Math.round(cycleNet * 100) / 100,
      cycleMonth: cycleMonthLabel,
      isMonthlyResetActive: isAutoMonthly,
      balanceResetAt: profile.balanceResetAt,
    });
  });

  app.get('/api/reports/monthly-history', authMiddleware, async (req: any, res: Response) => {
    try {
      const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
      if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
      if (!profile) return res.json({ months: [] });

      const txs = await dbManager.getTransactions(profile.id);
      const now = new Date();
      const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

      const monthlyGroups: Record<string, {
        income: number;
        expense: number;
        transactions: any[];
        categoryTotals: Record<string, number>;
      }> = {};

      monthlyGroups[currentYearMonth] = {
        income: 0,
        expense: 0,
        transactions: [],
        categoryTotals: {},
      };

      txs.forEach((t) => {
        const ym = t.date.slice(0, 7);
        if (!monthlyGroups[ym]) {
          monthlyGroups[ym] = {
            income: 0,
            expense: 0,
            transactions: [],
            categoryTotals: {},
          };
        }

        const converted = convertAmount(t.amount, t.currency, profile.displayCurrency, profile.exchangeRates);
        monthlyGroups[ym].transactions.push(t);

        if (t.type === 'income') {
          monthlyGroups[ym].income += converted;
        } else {
          monthlyGroups[ym].expense += converted;
          monthlyGroups[ym].categoryTotals[t.category] = (monthlyGroups[ym].categoryTotals[t.category] || 0) + converted;
        }
      });

      const sortedMonths = Object.keys(monthlyGroups).sort((a, b) => b.localeCompare(a));
      const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });

      const records = sortedMonths.map((ym) => {
        const group = monthlyGroups[ym];
        const [yearStr, monthStr] = ym.split('-');
        const dateObj = new Date(parseInt(yearStr, 10), parseInt(monthStr, 10) - 1, 1);
        const label = monthFormatter.format(dateObj);

        const income = Math.round(group.income * 100) / 100;
        const expense = Math.round(group.expense * 100) / 100;
        const net = Math.round((income - expense) * 100) / 100;
        const savingsRate = income > 0 ? Math.max(0, Math.round(((income - expense) / income) * 100)) : 0;

        const sortedTxs = [...group.transactions].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

        const totalExp = expense > 0 ? expense : 1;
        const categoryBreakdown = Object.entries(group.categoryTotals).map(([cat, amt]) => ({
          category: cat,
          amount: Math.round(amt * 100) / 100,
          percentage: Math.round((amt / totalExp) * 100),
        })).sort((a, b) => b.amount - a.amount);

        return {
          yearMonth: ym,
          label,
          isCurrentMonth: ym === currentYearMonth,
          income,
          expense,
          net,
          savingsRate,
          transactionCount: group.transactions.length,
          transactions: sortedTxs,
          categoryBreakdown,
        };
      });

      res.json({
        currency: profile.displayCurrency,
        months: records,
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to fetch monthly history' });
    }
  });

  app.get('/api/reports/category-breakdown', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.json({ currency: 'GHS', total: 0, breakdown: [] });

    const type = (req.query.type as string) || 'expense';
    const month = req.query.month as string;

    const allTxs = await dbManager.getTransactions(profile.id);
    let txs = allTxs.filter((t) => t.type === type);
    if (month) {
      txs = txs.filter((t) => t.date.startsWith(month));
    }

    const categoryMap: Record<string, number> = {};
    txs.forEach((t) => {
      const converted = convertAmount(t.amount, t.currency, profile.displayCurrency, profile.exchangeRates);
      categoryMap[t.category] = (categoryMap[t.category] || 0) + converted;
    });

    const total = Object.values(categoryMap).reduce((sum, val) => sum + val, 0);
    const breakdown = Object.entries(categoryMap)
      .map(([category, amount]) => ({
        category,
        amount: Math.round(amount * 100) / 100,
        percentage: total > 0 ? Math.round((amount / total) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    res.json({ currency: profile.displayCurrency, total: Math.round(total * 100) / 100, breakdown });
  });

  app.get('/api/reports/trend', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });
    if (!profile) return res.json({ currency: 'GHS', trend: [] });

    const numMonths = Math.min(24, Math.max(1, parseInt(req.query.months as string, 10) || 6));

    const months: string[] = [];
    const now = new Date();
    for (let i = numMonths - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const mStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      months.push(mStr);
    }

    const txs = await dbManager.getTransactions(profile.id);
    const trend = months.map((month) => {
      const monthTxs = txs.filter((t) => t.date.startsWith(month));
      let income = 0;
      let expense = 0;
      monthTxs.forEach((t) => {
        const converted = convertAmount(t.amount, t.currency, profile.displayCurrency, profile.exchangeRates);
        if (t.type === 'income') income += converted;
        else expense += converted;
      });
      const [year, m] = month.split('-');
      const monthName = new Date(parseInt(year), parseInt(m) - 1, 1).toLocaleString('default', { month: 'short' });
      return {
        month,
        label: `${monthName} ${year.slice(2)}`,
        income: Math.round(income),
        expense: Math.round(expense),
        net: Math.round(income - expense),
      };
    });

    res.json({ currency: profile.displayCurrency, trend });
  });

  // ==========================================
  // PAYSTACK DIRECT INTEGRATION HELPERS
  // ==========================================

  app.get('/api/paystack/banks', authMiddleware, async (req: Request, res: Response) => {
    const country = (req.query.country as string) || 'ghana';
    const banks = await paystackService.getBanks(country);
    res.json(banks);
  });

  app.post('/api/paystack/resolve-account', authMiddleware, async (req: Request, res: Response) => {
    const { accountNumber, bankCode } = req.body;
    if (!accountNumber || !bankCode) {
      return res.status(400).json({ error: 'accountNumber and bankCode are required' });
    }
    try {
      const resolved = await paystackService.resolveAccount(String(accountNumber), String(bankCode));
      res.json(resolved);
    } catch (err: any) {
      res.status(422).json({ error: err.message || 'Could not resolve account name' });
    }
  });

  app.post('/api/paystack/recipient', authMiddleware, async (req: Request, res: Response) => {
    const { name, accountNumber, bankCode, currency } = req.body;
    if (!name || !accountNumber || !bankCode) {
      return res.status(400).json({ error: 'Recipient name, account number, and bank code are required' });
    }
    const result = await paystackService.createTransferRecipient({
      name: String(name),
      accountNumber: String(accountNumber),
      bankCode: String(bankCode),
      currency: typeof currency === 'string' && currency ? currency : 'GHS',
    });
    res.json(result);
  });

  app.get('/api/paystack/verify/:reference', authMiddleware, async (req: any, res: Response) => {
    const existing = await dbManager.getTransferByReference(req.params.reference);
    if (!existing) return res.status(404).json({ error: 'Transfer reference not found' });

    const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this transfer reference' });

    const result = await paystackService.checkTransferStatus(req.params.reference);
    if (!result) return res.status(404).json({ error: 'Transfer reference not found' });
    res.json(result);
  });

  app.post('/api/paystack/initialize-deposit', authMiddleware, async (req: any, res: Response) => {
    const { email, amount, currency, goalId, profileId, callbackUrl } = req.body;
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0 || !goalId || !profileId) {
      return res.status(400).json({ error: 'Valid amount, goalId, and profileId are required' });
    }

    const { profile, forbidden } = await resolveAuthorizedProfile(profileId, req.user);
    if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this profile' });

    const goal = await dbManager.getGoal(String(goalId));
    if (!goal || goal.profileId !== profile.id) {
      return res.status(404).json({ error: 'Savings vault not found in this profile' });
    }

    let safeCallbackUrl: string | undefined;
    if (typeof callbackUrl === 'string' && callbackUrl.trim()) {
      try {
        const parsed = new URL(callbackUrl.trim());
        if ((parsed.protocol === 'https:' || parsed.protocol === 'http:') && isOriginTrustedForRequest(parsed.origin, req)) {
          safeCallbackUrl = parsed.toString();
        }
      } catch {}
    }

    const userEmail = req.user.email || (typeof email === 'string' && email.includes('@') ? email : 'saver@fimara.xyz');
    try {
      const initResult = await paystackService.initializeDeposit({
        email: userEmail,
        amount: numAmount,
        currency: typeof currency === 'string' && currency ? currency : 'GHS',
        goalId: goal.id,
        profileId: profile.id,
        callbackUrl: safeCallbackUrl,
      });
      res.json(initResult);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to initialize Paystack deposit' });
    }
  });

  app.get('/api/paystack/verify-deposit/:reference', authMiddleware, async (req: any, res: Response) => {
    try {
      const existing = await dbManager.getTransferByReference(req.params.reference);
      if (!existing) return res.status(404).json({ status: 'failed', message: 'Transaction reference not found' });

      const { profile, forbidden } = await resolveAuthorizedProfile(existing.profileId, req.user);
      if (forbidden || !profile) return res.status(403).json({ error: 'Access denied to this deposit reference' });

      const result = await paystackService.verifyDeposit(req.params.reference);
      res.json(result);
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Verification failed' });
    }
  });

  // ==========================================
  // AUDIT LOGS & SETTINGS
  // ==========================================

  app.get('/api/audit-logs', authMiddleware, async (req: any, res: Response) => {
    const logs = await dbManager.getAuditLogs();
    if (req.user.role === 'admin') {
      return res.json(logs);
    }
    const userProfiles = await dbManager.getProfiles(req.user.userId);
    const ownedIds = new Set([req.user.userId, ...userProfiles.map((p) => p.id)]);
    const filtered = logs.filter(
      (log) =>
        (log.entityId && ownedIds.has(log.entityId)) ||
        (log.meta?.userId && log.meta.userId === req.user.userId)
    );
    res.json(filtered);
  });

  app.get('/api/settings', authMiddleware, async (req: any, res: Response) => {
    const { profile, forbidden } = await resolveAuthorizedProfile(req.query.profileId as string | undefined, req.user);
    if (forbidden) return res.status(403).json({ error: 'Access denied to this profile' });

    const dbStatus = await dbManager.getDbStatus();
    res.json({
      profile,
      database: { connected: dbStatus.connected, databaseName: dbStatus.databaseName },
      paystack: {
        isConfigured: paystackService.isKeyConfigured(),
        isLiveMode: paystackService.isLiveMode(),
        publicKey: process.env.PAYSTACK_PUBLIC_KEY || 'pk_test_xxxxxxxx',
      },
    });
  });

  app.get('/api/db/status', authMiddleware, async (_req: Request, res: Response) => {
    const status = await dbManager.getDbStatus();
    res.json({ connected: status.connected });
  });

  app.post('/api/db/clean-sample-data', adminMiddleware, async (_req: Request, res: Response) => {
    const result = await dbManager.cleanSampleData();
    res.json({
      success: true,
      message: 'Sample records cleared successfully from MongoDB Atlas',
      deleted: result,
    });
  });

  app.post('/api/db/wipe-all', adminMiddleware, async (req: Request, res: Response) => {
    const { keepProfiles } = req.body;
    await dbManager.wipeAllData(keepProfiles !== false);
    res.json({
      success: true,
      message: 'Financial records cleared. Database is now 100% fresh and empty.',
    });
  });

  app.post('/api/migrate', adminMiddleware, async (req: Request, res: Response) => {
    const payload = req.body;
    if (payload && (payload.profiles || payload.data)) {
      if (payload.profiles) {
        await dbManager.replaceAll(payload);
      }
      return res.json({ success: true, message: 'Data imported/migrated successfully into MongoDB Atlas' });
    }
    res.status(400).json({ error: 'Invalid migration payload shape' });
  });

  app.get('/api/export-all', authMiddleware, async (req: any, res: Response) => {
    const raw =
      req.user.role === 'admin' && req.query.all === 'true'
        ? await dbManager.exportAll()
        : await dbManager.exportForUser(req.user.userId);
    const sanitized = {
      ...raw,
      exportedAt: new Date().toISOString(),
      version: '2.0.0-mongodb-atlas',
    };
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="ledger_mongodb_backup.json"');
    res.json(sanitized);
  });

  // ==========================================
  // GEMINI AI ADVISOR & RATE LIMITING
  // (40 messages per 8 hours, 4-hour cooldown lock)
  // ==========================================

  app.get('/api/ai/quota', authMiddleware, async (req: any, res: Response) => {
    const requestedProfileId = (req.query.profileId as string) || (req.headers['x-profile-id'] as string);
    if (requestedProfileId) {
      const { profile, forbidden } = await resolveAuthorizedProfile(requestedProfileId, req.user);
      if (forbidden || !profile) {
        return res.status(403).json({ error: 'Access denied to this profile' });
      }
    }
    const quotaKey = requestedProfileId ? `prof_${requestedProfileId}` : `usr_${req.user.userId}`;
    const quota = dbManager.getAIMessageQuota(quotaKey);
    res.json(quota);
  });

  app.post('/api/ai/chat', authMiddleware, async (req: any, res: Response) => {
    try {
      const { messages, model, enableSearch, profileContext, profileId } = req.body;

      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: 'Messages array is required' });
      }

      const activeProfileId = profileId || profileContext?.profileId || (req.headers['x-profile-id'] as string);
      if (activeProfileId) {
        const { profile, forbidden } = await resolveAuthorizedProfile(activeProfileId, req.user);
        if (forbidden || !profile) {
          return res.status(403).json({ error: 'Access denied to this profile' });
        }
      }

      const quotaKey = activeProfileId ? `prof_${activeProfileId}` : `usr_${req.user.userId}`;
      const quotaCheck = dbManager.checkAndRecordAIMessage(quotaKey);

      if (!quotaCheck.allowed) {
        return res.status(429).json({
          error: 'AI_RATE_LIMIT_EXCEEDED',
          message: quotaCheck.quota.message || 'Profile limit reached (40 messages in 8 hours). AI assistant is cooling down.',
          quota: quotaCheck.quota,
        });
      }

      const chatResult = await chatFinancialAdvisor({
        messages,
        model,
        enableSearch: Boolean(enableSearch),
        profileContext,
      });

      res.json({
        ...chatResult,
        quota: quotaCheck.quota,
      });
    } catch (err: any) {
      console.error('[AI Chat Error]:', err);
      res.status(500).json({
        error: err.message || 'Failed to process AI conversation request',
      });
    }
  });

  app.post('/api/ai/parse-transaction', authMiddleware, async (req: any, res: Response) => {
    try {
      const { text, imageBase64, mimeType } = req.body;
      if (!text && !imageBase64) {
        return res.status(400).json({ error: 'Either SMS/receipt text or an image is required to parse.' });
      }

      const result = await parseTransactionWithAI({
        text,
        imageBase64,
        mimeType,
      });

      if (!result.success) {
        return res.status(422).json({ error: result.error || 'Could not parse transaction details' });
      }

      res.json(result);
    } catch (err: any) {
      console.error('[AI Parse Transaction Route Error]:', err);
      res.status(500).json({ error: err.message || 'Internal server error while parsing transaction' });
    }
  });

  // ==========================================
  // VITE / STATIC SERVING
  // ==========================================

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Create unified HTTP Server to attach WebSocket for Gemini Live API
  const server = http.createServer(app);

  const liveWss = new WebSocketServer({ noServer: true });
  setupLiveWebSocket(liveWss);

  const activeWsConnections = new Map<string, number>();

  server.on('upgrade', (request, socket, head) => {
    const pathname = request.url ? new URL(request.url, `http://${request.headers.host || 'localhost'}`).pathname : '';
    if (pathname === '/api/live' || pathname === '/live') {
      const originHeader = request.headers.origin as string | undefined;
      if (originHeader && !isOriginTrustedForRequest(originHeader, request as any)) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }

      // Extract JWT from Cookie or Authorization header before upgrading WebSocket
      let wsToken: string | null = null;
      const rawCookies = request.headers.cookie;
      if (rawCookies) {
        for (const pair of rawCookies.split(';')) {
          const idx = pair.indexOf('=');
          if (idx > 0) {
            const k = pair.slice(0, idx).trim();
            if (k === COOKIE_NAME) {
              wsToken = decodeURIComponent(pair.slice(idx + 1).trim());
              break;
            }
          }
        }
      }
      if (!wsToken && request.headers.authorization?.startsWith('Bearer ')) {
        wsToken = request.headers.authorization.substring(7);
      }

      const verifiedUser = wsToken ? verifyToken(wsToken) : null;
      if (!verifiedUser) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const clientIp = (request.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || request.socket.remoteAddress || 'unknown';
      const rateKey = `${verifiedUser.userId}_${clientIp}`;
      const currentActive = activeWsConnections.get(rateKey) || 0;

      // Rate limit concurrent Live Voice sessions per user/IP
      if (currentActive >= 4) {
        socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
        socket.destroy();
        return;
      }

      activeWsConnections.set(rateKey, currentActive + 1);

      liveWss.handleUpgrade(request, socket, head, (ws) => {
        ws.on('close', () => {
          const active = activeWsConnections.get(rateKey) || 1;
          if (active <= 1) {
            activeWsConnections.delete(rateKey);
          } else {
            activeWsConnections.set(rateKey, active - 1);
          }
        });
        liveWss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n======================================================`);
    console.log(` Ledger Financial Manager with Gemini AI & Live Audio`);
    console.log(` Running on: http://0.0.0.0:${PORT}`);
    console.log(` Live Audio WebSocket: ws://0.0.0.0:${PORT}/api/live`);
    console.log(`======================================================\n`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting server:', err);
});
