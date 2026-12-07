import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';
import { getSupabaseStatus } from './supabaseClient.ts';
import { verifySupabaseToken } from './supabaseStore.ts';

export type UserRole = 'user' | 'secondary_admin' | 'superadmin';

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: number;
  created_at: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

const SESSION_COOKIE_NAME = 'lex_romana_session';
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

const RUNTIME_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return RUNTIME_SECRET;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS).toISOString();

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(crypto.randomUUID(), userId, tokenHash, expiresAt);

  return { token, expiresAt };
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${Math.floor(SESSION_DURATION_MS / 1000)}`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_DURATION_MS / 1000)}`
    );
  }
}

export function clearSessionCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';

  if (isHttps) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
    );
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

export function extractBearerOrCookieToken(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return { token, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

export function verifyCsrfIfCookieAuth(req: Request, viaCookie: boolean): boolean {
  if (!viaCookie) return true;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;

  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'XMLHttpRequest') return true;

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host) as string | undefined;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function attachOptionalAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const { token, viaCookie } = extractBearerOrCookieToken(req);
  if (!token) {
    next();
    return;
  }

  if (!verifyCsrfIfCookieAuth(req, viaCookie)) {
    res.status(403).json({ error: 'Validación de origen requerida para esta operación.' });
    return;
  }

  if (getSupabaseStatus().configured) {
    try {
      const supaUser = await verifySupabaseToken(token);
      if (supaUser) {
        req.user = supaUser;
      }
    } catch {
      // Invalid or expired Supabase JWT
    }
    next();
    return;
  }

  const tokenHash = hashToken(token);
  const row = db.prepare(`
    SELECT u.id, u.email, u.full_name, u.role, u.is_active, u.created_at, s.expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as (AuthUser & { expires_at: string }) | undefined;

  if (!row || new Date(row.expires_at).getTime() <= Date.now() || !row.is_active) {
    if (row) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    }
    next();
    return;
  }

  req.user = {
    id: row.id,
    email: row.email,
    full_name: row.full_name,
    role: row.role,
    is_active: row.is_active,
    created_at: row.created_at,
  };
  req.sessionTokenHash = tokenHash;
  next();
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Debes iniciar sesión para continuar.' });
    return;
  }
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }
  if (req.user.role !== 'superadmin' && req.user.role !== 'secondary_admin') {
    res.status(403).json({ error: 'Acceso restringido al equipo administrativo.' });
    return;
  }
  next();
}

export function requireSuperadmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return;
  }
  if (req.user.role !== 'superadmin') {
    res.status(403).json({ error: 'Operación exclusiva del Superadministrador único.' });
    return;
  }
  next();
}

export function syncEnvSuperadmin(): void {
  const email = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD?.trim();
  if (!email || !password) return;

  const { hash, salt } = hashPassword(password);
  const existingSuper = db
    .prepare("SELECT id, email FROM users WHERE role = 'superadmin'")
    .get() as { id: string; email: string } | undefined;

  if (existingSuper) {
    db.prepare(`
      UPDATE users
      SET email = ?, password_hash = ?, password_salt = ?, is_active = 1, updated_at = datetime('now')
      WHERE id = ?
    `).run(email, hash, salt, existingSuper.id);
    return;
  }

  const existingByEmail = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(email) as { id: string } | undefined;

  if (existingByEmail) {
    db.prepare(`
      UPDATE users
      SET role = 'superadmin', password_hash = ?, password_salt = ?, is_active = 1, updated_at = datetime('now')
      WHERE id = ?
    `).run(hash, salt, existingByEmail.id);
  } else {
    db.prepare(`
      INSERT INTO users (id, email, full_name, password_hash, password_salt, role, is_active)
      VALUES (?, ?, 'Superadministrador', ?, ?, 'superadmin', 1)
    `).run(crypto.randomUUID(), email, hash, salt);
  }
}

export function signPdfToken(publicationId: string, userId: string | null): string {
  const exp = Date.now() + 120 * 1000; // 120 seconds temporary authorization
  const payload = Buffer.from(JSON.stringify({ publicationId, userId, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyPdfToken(
  token: string,
  expectedPublicationId: string
): { valid: boolean; userId: string | null } {
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false, userId: null };
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, userId: null };
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      publicationId: string;
      userId: string | null;
      exp: number;
    };
    if (parsed.publicationId !== expectedPublicationId) return { valid: false, userId: null };
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return { valid: false, userId: null };
    }
    return { valid: true, userId: parsed.userId };
  } catch {
    return { valid: false, userId: null };
  }
}
