import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { db, initDatabase, slugify } from './server/db.ts';
import {
  attachOptionalAuth,
  clearSessionCookie,
  createSession,
  hashPassword,
  hashToken,
  requireAdmin,
  requireAuth,
  requireSuperadmin,
  setSessionCookie,
  signPdfToken,
  syncEnvSuperadmin,
  verifyPassword,
  verifyPdfToken,
  type AuthenticatedRequest,
} from './server/auth.ts';
import {
  deleteStoredCover,
  deleteStoredPdf,
  resolveSafeCoverPath,
  resolveSafePdfPath,
  saveCoverFile,
  savePrivatePdfFile,
} from './server/storage.ts';
import { getSupabaseAdmin, getSupabaseStatus } from './server/supabaseClient.ts';
import {
  claimSupabaseSuperadmin,
  generateUniqueSupabaseSlug,
  getSupabaseBootstrapStatus,
  getSupabaseCategoriesWithCount,
  getSupabaseHomeData,
  getSupabasePublicSettings,
  loginSupabaseUser,
  registerSupabaseUser,
  searchSupabasePublications,
  syncEnvSuperadminSupabase,
} from './server/supabaseStore.ts';
import { fetchOfficialYouTubeVideos } from './server/youtube.ts';

if (getSupabaseStatus().configured) {
  if (!process.env.VERCEL) {
    initDatabase();
  }
  void syncEnvSuperadminSupabase();
} else {
  initDatabase();
  syncEnvSuperadmin();
}

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', true);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Security headers (preserving iframe compatibility in AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Public cover images (validated UUID filenames stored on disk)
app.get('/uploads/covers/:filename', (req, res) => {
  const safePath = resolveSafeCoverPath(req.params.filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).send('Portada no encontrada');
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(safePath);
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max
    files: 2,
  },
});

app.use('/api', attachOptionalAuth);

// ============================================================================
// Health & Public Settings
// ============================================================================

app.get('/api/health', async (_req, res) => {
  const supa = getSupabaseStatus();
  if (supa.configured) {
    const boot = await getSupabaseBootstrapStatus();
    res.json({
      ok: true,
      databaseMode: 'supabase',
      supabaseConfigured: true,
      supabaseSchemaReady: boot.schemaReady,
      supabaseSchemaError: boot.schemaError,
      categoriesCount: boot.categoriesCount,
      missingSupabaseVars: [],
      superadminClaimed: boot.superadminCount > 0,
    });
    return;
  }

  const superCount = db
    .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'superadmin'")
    .get() as { c: number };

  res.json({
    ok: true,
    databaseMode: 'local_sqlite',
    supabaseConfigured: false,
    missingSupabaseVars: supa.missingVars,
    superadminClaimed: superCount.c > 0,
  });
});

app.get('/api/settings/public', async (_req, res) => {
  if (getSupabaseStatus().configured) {
    const settings = await getSupabasePublicSettings();
    res.json({ settings });
    return;
  }

  const rows = db.prepare('SELECT key, value FROM platform_settings').all() as {
    key: string;
    value: string;
  }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ settings });
});

app.get('/api/community/youtube', async (_req, res) => {
  const data = await fetchOfficialYouTubeVideos();
  res.json(data);
});

// ============================================================================
// Authentication & Single Superadmin Bootstrap
// ============================================================================

app.get('/api/auth/bootstrap-status', async (_req, res) => {
  if (getSupabaseStatus().configured) {
    const status = await getSupabaseBootstrapStatus();
    res.json({
      needsSuperadminClaim: status.needsSuperadminClaim,
      envConfigured: status.envConfigured,
    });
    return;
  }

  const superCount = db
    .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'superadmin'")
    .get() as { c: number };
  const envConfigured = Boolean(
    process.env.SUPERADMIN_EMAIL?.trim() && process.env.SUPERADMIN_PASSWORD?.trim()
  );

  res.json({
    needsSuperadminClaim: superCount.c === 0 && !envConfigured,
    envConfigured,
  });
});

app.post('/api/auth/claim-superadmin', async (req, res) => {
  const envConfigured = Boolean(
    process.env.SUPERADMIN_EMAIL?.trim() && process.env.SUPERADMIN_PASSWORD?.trim()
  );
  if (envConfigured) {
    res.status(403).json({
      error: 'El superadministrador está definido por variables de entorno del servidor.',
    });
    return;
  }

  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const fullName =
    typeof req.body?.fullName === 'string' && req.body.fullName.trim()
      ? req.body.fullName.trim()
      : 'Propietario Superadministrador';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Ingresá un correo electrónico válido.' });
    return;
  }
  if (password.length < 10) {
    res.status(400).json({
      error: 'La contraseña del superadministrador debe tener al menos 10 caracteres.',
    });
    return;
  }

  try {
    if (getSupabaseStatus().configured) {
      const result = await claimSupabaseSuperadmin(email, fullName, password);
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
      return;
    }

    const claimedUser = db.transaction(() => {
      const existing = db
        .prepare("SELECT COUNT(*) as c FROM users WHERE role = 'superadmin'")
        .get() as { c: number };
      if (existing.c > 0) {
        throw new Error('ALREADY_CLAIMED');
      }

      const duplicateEmail = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email) as { id: string } | undefined;
      if (duplicateEmail) {
        throw new Error('EMAIL_EXISTS');
      }

      const id = crypto.randomUUID();
      const { hash, salt } = hashPassword(password);
      db.prepare(`
        INSERT INTO users (id, email, full_name, password_hash, password_salt, role, is_active)
        VALUES (?, ?, ?, ?, ?, 'superadmin', 1)
      `).run(id, email, fullName, hash, salt);

      return {
        id,
        email,
        full_name: fullName,
        role: 'superadmin' as const,
        is_active: 1,
        created_at: new Date().toISOString(),
      };
    })();

    const { token } = createSession(claimedUser.id);
    setSessionCookie(req, res, token);
    res.status(201).json({ user: claimedUser, token });
  } catch (err) {
    if (err instanceof Error && err.message === 'ALREADY_CLAIMED') {
      res.status(403).json({
        error: 'El superadministrador único ya fue reclamado.',
      });
      return;
    }
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'Ese correo ya está registrado.' });
      return;
    }
    res.status(500).json({
      error: err instanceof Error ? err.message : 'No se pudo configurar el superadministrador.',
    });
  }
});

app.post('/api/auth/register', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const fullName =
    typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Ingresá un correo electrónico válido.' });
    return;
  }
  if (fullName.length < 2 || fullName.length > 120) {
    res.status(400).json({ error: 'Ingresá tu nombre completo (mínimo 2 caracteres).' });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
    return;
  }

  try {
    if (getSupabaseStatus().configured) {
      const result = await registerSupabaseUser(email, fullName, password);
      setSessionCookie(req, res, result.token);
      res.status(201).json(result);
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
      return;
    }

    const id = crypto.randomUUID();
    const { hash, salt } = hashPassword(password);

    db.prepare(`
      INSERT INTO users (id, email, full_name, password_hash, password_salt, role, is_active)
      VALUES (?, ?, ?, ?, ?, 'user', 1)
    `).run(id, email, fullName, hash, salt);

    const user = db
      .prepare('SELECT id, email, full_name, role, is_active, created_at FROM users WHERE id = ?')
      .get(id);

    const { token } = createSession(id);
    setSessionCookie(req, res, token);
    res.status(201).json({ user, token });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo.' });
      return;
    }
    res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo completar el registro.',
    });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Ingresá correo y contraseña.' });
    return;
  }

  try {
    if (getSupabaseStatus().configured) {
      const result = await loginSupabaseUser(email, password);
      setSessionCookie(req, res, result.token);
      res.json(result);
      return;
    }

    const row = db
      .prepare(
        'SELECT id, email, full_name, password_hash, password_salt, role, is_active, created_at FROM users WHERE email = ?'
      )
      .get(email) as
      | {
          id: string;
          email: string;
          full_name: string;
          password_hash: string;
          password_salt: string;
          role: string;
          is_active: number;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash, row.password_salt)) {
      res.status(401).json({ error: 'Credenciales inválidas.' });
      return;
    }

    if (!row.is_active) {
      res.status(403).json({ error: 'Esta cuenta se encuentra suspendida.' });
      return;
    }

    const { token } = createSession(row.id);
    setSessionCookie(req, res, token);

    res.json({
      user: {
        id: row.id,
        email: row.email,
        full_name: row.full_name,
        role: row.role,
        is_active: row.is_active,
        created_at: row.created_at,
      },
      token,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'SUSPENDED') {
      res.status(403).json({ error: 'Esta cuenta se encuentra suspendida.' });
      return;
    }
    res.status(401).json({ error: 'Credenciales inválidas.' });
  }
});

app.post('/api/auth/logout', (req: AuthenticatedRequest, res) => {
  if (!getSupabaseStatus().configured && req.sessionTokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user || null });
});

app.post('/api/auth/forgot-password', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Ingresá un correo electrónico válido.' });
    return;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.auth.resetPasswordForEmail(email);
    res.json({
      message:
        'Si el correo está registrado en Supabase Auth, recibirás las instrucciones de recuperación.',
    });
    return;
  }

  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as
    | { id: string }
    | undefined;

  if (user) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    db.prepare(`
      INSERT INTO password_resets (id, user_id, token_hash, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(crypto.randomUUID(), user.id, tokenHash, expiresAt);
  }

  res.json({
    message:
      'Solicitud procesada. Cuando Supabase Auth o un servidor SMTP esté conectado, se enviará el enlace de restablecimiento a tu correo.',
  });
});

app.post('/api/auth/reset-password', (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!token || newPassword.length < 8) {
    res.status(400).json({ error: 'Token inválido o contraseña menor a 8 caracteres.' });
    return;
  }

  const tokenHash = hashToken(token);
  const resetRow = db
    .prepare(
      'SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?'
    )
    .get(tokenHash) as
    | { id: string; user_id: string; expires_at: string; used_at: string | null }
    | undefined;

  if (!resetRow || resetRow.used_at || new Date(resetRow.expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: 'El enlace de recuperación expiró o no es válido.' });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  db.transaction(() => {
    db.prepare(
      "UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(hash, salt, resetRow.user_id);
    db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(
      resetRow.id
    );
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(resetRow.user_id);
  })();

  res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
});

// ============================================================================
// Public Catalog & Publications
// ============================================================================

const PUBLIC_PUB_SELECT = `
  SELECT
    p.id, p.slug, p.title, p.author, p.category_id,
    c.name AS category_name, c.slug AS category_slug,
    p.publication_year, p.short_description, p.cover_url,
    p.access_level, p.status, p.is_featured, p.is_recommended,
    p.views_count, p.reads_count, p.published_at, p.created_at,
    CASE WHEN p.pdf_filename IS NOT NULL THEN 1 ELSE 0 END AS has_pdf
  FROM publications p
  JOIN categories c ON c.id = p.category_id
`;

app.get('/api/home', async (_req, res) => {
  if (getSupabaseStatus().configured) {
    const data = await getSupabaseHomeData();
    res.json(data);
    return;
  }

  const featured = db
    .prepare(
      `${PUBLIC_PUB_SELECT} WHERE p.status = 'published' AND p.is_featured = 1 ORDER BY COALESCE(p.published_at, p.created_at) DESC LIMIT 6`
    )
    .all();

  const latest = db
    .prepare(
      `${PUBLIC_PUB_SELECT} WHERE p.status = 'published' ORDER BY COALESCE(p.published_at, p.created_at) DESC LIMIT 8`
    )
    .all();

  const mostConsulted = db
    .prepare(
      `${PUBLIC_PUB_SELECT} WHERE p.status = 'published' ORDER BY (p.reads_count + p.views_count) DESC, COALESCE(p.published_at, p.created_at) DESC LIMIT 6`
    )
    .all();

  const recommended = db
    .prepare(
      `${PUBLIC_PUB_SELECT} WHERE p.status = 'published' AND p.is_recommended = 1 ORDER BY COALESCE(p.published_at, p.created_at) DESC LIMIT 6`
    )
    .all();

  const categories = db
    .prepare(`
      SELECT
        c.id, c.name, c.slug, c.description, c.display_order, c.visits_count,
        COUNT(p.id) AS publication_count
      FROM categories c
      LEFT JOIN publications p ON p.category_id = c.id AND p.status = 'published'
      GROUP BY c.id
      ORDER BY c.display_order ASC, c.name ASC
    `)
    .all();

  const settingsRows = db.prepare('SELECT key, value FROM platform_settings').all() as {
    key: string;
    value: string;
  }[];
  const settings: Record<string, string> = {};
  for (const row of settingsRows) settings[row.key] = row.value;

  res.json({
    featured,
    latest,
    mostConsulted,
    recommended,
    categories,
    settings,
  });
});

app.get('/api/categories', async (_req, res) => {
  if (getSupabaseStatus().configured) {
    const categories = await getSupabaseCategoriesWithCount();
    res.json({ categories });
    return;
  }

  const categories = db
    .prepare(`
      SELECT
        c.id, c.name, c.slug, c.description, c.display_order, c.visits_count,
        COUNT(p.id) AS publication_count
      FROM categories c
      LEFT JOIN publications p ON p.category_id = c.id AND p.status = 'published'
      GROUP BY c.id
      ORDER BY c.display_order ASC, c.name ASC
    `)
    .all();
  res.json({ categories });
});

app.get('/api/publications', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const categorySlug =
    typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'recent';
  const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(
    48,
    Math.max(1, Number.parseInt(String(req.query.limit || '12'), 10) || 12)
  );

  if (getSupabaseStatus().configured) {
    const result = await searchSupabasePublications({
      q,
      categorySlug,
      sort,
      page,
      limit,
    });
    res.json(result);
    return;
  }

  const offset = (page - 1) * limit;

  const whereClauses: string[] = ["p.status = 'published'"];
  const params: unknown[] = [];

  if (categorySlug) {
    whereClauses.push('c.slug = ?');
    params.push(categorySlug);
    db.prepare('UPDATE categories SET visits_count = visits_count + 1 WHERE slug = ?').run(
      categorySlug
    );
  }

  if (q) {
    whereClauses.push(
      '(p.title LIKE ? OR p.author LIKE ? OR c.name LIKE ? OR p.short_description LIKE ? OR p.full_summary LIKE ?)'
    );
    const pattern = `%${q}%`;
    params.push(pattern, pattern, pattern, pattern, pattern);
  }

  const whereSql = `WHERE ${whereClauses.join(' AND ')}`;

  let orderSql = 'ORDER BY COALESCE(p.published_at, p.created_at) DESC';
  if (sort === 'most_consulted') {
    orderSql = 'ORDER BY (p.reads_count + p.views_count) DESC, COALESCE(p.published_at, p.created_at) DESC';
  } else if (sort === 'alphabetical') {
    orderSql = 'ORDER BY p.title COLLATE NOCASE ASC';
  }

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS total FROM publications p JOIN categories c ON c.id = p.category_id ${whereSql}`
    )
    .get(...params) as { total: number };

  const items = db
    .prepare(`${PUBLIC_PUB_SELECT} ${whereSql} ${orderSql} LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  res.json({
    items,
    total: countRow.total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(countRow.total / limit)),
  });
});

app.get('/api/publications/:slug', async (req: AuthenticatedRequest, res) => {
  const slug = String(req.params.slug);
  const isAdmin =
    req.user?.role === 'superadmin' || req.user?.role === 'secondary_admin';

  if (getSupabaseStatus().configured) {
    const admin = getSupabaseAdmin()!;
    const { data: row } = await admin
      .from('publications')
      .select('*, categories!inner(name, slug, visits_count)')
      .eq('slug', slug)
      .maybeSingle();

    if (!row || (row.status !== 'published' && !isAdmin)) {
      res.status(404).json({ error: 'Resumen jurídico no encontrado.' });
      return;
    }

    const catObj = Array.isArray(row.categories) ? row.categories[0] : row.categories;
    if (row.status === 'published') {
      await admin
        .from('publications')
        .update({ views_count: Number(row.views_count || 0) + 1 })
        .eq('id', row.id);
      if (catObj) {
        await admin
          .from('categories')
          .update({ visits_count: Number(catObj.visits_count || 0) + 1 })
          .eq('id', row.category_id);
      }
      await admin.from('reading_events').insert({
        publication_id: row.id,
        category_id: row.category_id,
        user_id: req.user?.id || null,
        event_type: 'view',
      });
    }

    const canReadFull = row.access_level === 'free' || Boolean(req.user);
    let isFavorite = false;
    let lastPage = 1;

    if (req.user) {
      const { data: fav } = await admin
        .from('favorites')
        .select('id')
        .eq('user_id', req.user.id)
        .eq('publication_id', row.id)
        .maybeSingle();
      isFavorite = Boolean(fav);

      const { data: hist } = await admin
        .from('reading_history')
        .select('last_page')
        .eq('user_id', req.user.id)
        .eq('publication_id', row.id)
        .maybeSingle();
      if (hist) lastPage = hist.last_page;
    }

    const { data: relRows } = await admin
      .from('publications')
      .select('*, categories!inner(name, slug)')
      .eq('status', 'published')
      .eq('category_id', row.category_id)
      .neq('id', row.id)
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(4);

    const related = (relRows || []).map((r) => {
      const c = Array.isArray(r.categories) ? r.categories[0] : r.categories;
      return {
        ...r,
        category_name: c?.name || '',
        category_slug: c?.slug || '',
        has_pdf: r.pdf_storage_path ? 1 : 0,
        pdf_original_name: r.pdf_filename,
      };
    });

    res.json({
      publication: {
        id: row.id,
        slug: row.slug,
        title: row.title,
        author: row.author,
        category_id: row.category_id,
        category_name: catObj?.name || '',
        category_slug: catObj?.slug || '',
        publication_year: row.publication_year,
        short_description: row.short_description,
        full_summary: canReadFull ? row.full_summary : null,
        cover_url: row.cover_url,
        has_pdf: Boolean(row.pdf_storage_path),
        pdf_original_name: row.pdf_filename,
        pdf_size_bytes: row.pdf_size_bytes,
        access_level: row.access_level,
        status: row.status,
        is_featured: Boolean(row.is_featured),
        is_recommended: Boolean(row.is_recommended),
        views_count: Number(row.views_count || 0) + (row.status === 'published' ? 1 : 0),
        reads_count: Number(row.reads_count || 0),
        published_at: row.published_at,
        created_at: row.created_at,
      },
      canReadFull,
      isFavorite,
      lastPage,
      related,
    });
    return;
  }

  const row = db
    .prepare(
      `
      SELECT
        p.*, c.name AS category_name, c.slug AS category_slug
      FROM publications p
      JOIN categories c ON c.id = p.category_id
      WHERE p.slug = ?
    `
    )
    .get(slug) as Record<string, unknown> | undefined;

  if (!row || (row.status !== 'published' && !isAdmin)) {
    res.status(404).json({ error: 'Resumen jurídico no encontrado.' });
    return;
  }

  if (row.status === 'published') {
    db.prepare('UPDATE publications SET views_count = views_count + 1 WHERE id = ?').run(
      row.id
    );
    db.prepare('UPDATE categories SET visits_count = visits_count + 1 WHERE id = ?').run(
      row.category_id
    );
    db.prepare(`
      INSERT INTO reading_events (id, publication_id, category_id, user_id, event_type)
      VALUES (?, ?, ?, ?, 'view')
    `).run(crypto.randomUUID(), row.id, row.category_id, req.user?.id || null);
  }

  const canReadFull = row.access_level === 'free' || Boolean(req.user);

  let isFavorite = false;
  let lastPage = 1;
  if (req.user) {
    const fav = db
      .prepare('SELECT id FROM favorites WHERE user_id = ? AND publication_id = ?')
      .get(req.user.id, row.id);
    isFavorite = Boolean(fav);

    const hist = db
      .prepare(
        'SELECT last_page FROM reading_history WHERE user_id = ? AND publication_id = ?'
      )
      .get(req.user.id, row.id) as { last_page: number } | undefined;
    if (hist) lastPage = hist.last_page;
  }

  const related = db
    .prepare(
      `${PUBLIC_PUB_SELECT} WHERE p.status = 'published' AND p.category_id = ? AND p.id != ? ORDER BY COALESCE(p.published_at, p.created_at) DESC LIMIT 4`
    )
    .all(row.category_id, row.id);

  res.json({
    publication: {
      id: row.id,
      slug: row.slug,
      title: row.title,
      author: row.author,
      category_id: row.category_id,
      category_name: row.category_name,
      category_slug: row.category_slug,
      publication_year: row.publication_year,
      short_description: row.short_description,
      full_summary: canReadFull ? row.full_summary : null,
      cover_url: row.cover_url,
      has_pdf: Boolean(row.pdf_filename),
      pdf_size_bytes: row.pdf_size_bytes,
      access_level: row.access_level,
      status: row.status,
      is_featured: Boolean(row.is_featured),
      is_recommended: Boolean(row.is_recommended),
      views_count: Number(row.views_count || 0) + (row.status === 'published' ? 1 : 0),
      reads_count: Number(row.reads_count || 0),
      published_at: row.published_at,
      created_at: row.created_at,
    },
    canReadFull,
    isFavorite,
    lastPage,
    related,
  });
});

app.post('/api/publications/:id/pdf-token', async (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const isAdmin =
    req.user?.role === 'superadmin' || req.user?.role === 'secondary_admin';

  if (getSupabaseStatus().configured) {
    const admin = getSupabaseAdmin()!;
    const { data: pub } = await admin
      .from('publications')
      .select('id, category_id, pdf_storage_path, access_level, status, reads_count')
      .eq('id', id)
      .maybeSingle();

    if (!pub || (pub.status !== 'published' && !isAdmin)) {
      res.status(404).json({ error: 'Documento no encontrado.' });
      return;
    }
    if (!pub.pdf_storage_path) {
      res.status(404).json({ error: 'Esta publicación aún no posee un PDF adjunto.' });
      return;
    }
    if (pub.access_level === 'authenticated' && !req.user) {
      res.status(401).json({
        error: 'Este resumen requiere iniciar sesión para consultar su documento PDF.',
      });
      return;
    }

    if (pub.status === 'published') {
      await admin
        .from('publications')
        .update({ reads_count: Number(pub.reads_count || 0) + 1 })
        .eq('id', pub.id);
      await admin.from('reading_events').insert({
        publication_id: pub.id,
        category_id: pub.category_id,
        user_id: req.user?.id || null,
        event_type: 'pdf_open',
      });
    }

    if (req.user) {
      await admin.from('reading_history').upsert(
        {
          user_id: req.user.id,
          publication_id: pub.id,
          last_read_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,publication_id' }
      );
    }

    const { data, error } = await admin.storage
      .from('legal-pdfs')
      .createSignedUrl(pub.pdf_storage_path, 120);
    if (error || !data?.signedUrl) {
      res.status(500).json({ error: 'No se pudo generar la autorización temporal del PDF.' });
      return;
    }

    res.json({ url: data.signedUrl, expiresInSeconds: 120 });
    return;
  }

  const pub = db
    .prepare(
      'SELECT id, category_id, pdf_filename, access_level, status FROM publications WHERE id = ?'
    )
    .get(id) as
    | {
        id: string;
        category_id: string;
        pdf_filename: string | null;
        access_level: string;
        status: string;
      }
    | undefined;

  if (!pub || (pub.status !== 'published' && !isAdmin)) {
    res.status(404).json({ error: 'Documento no encontrado.' });
    return;
  }

  if (!pub.pdf_filename) {
    res.status(404).json({ error: 'Esta publicación aún no posee un PDF adjunto.' });
    return;
  }

  if (pub.access_level === 'authenticated' && !req.user) {
    res.status(401).json({
      error: 'Este resumen requiere iniciar sesión para consultar su documento PDF.',
    });
    return;
  }

  if (pub.status === 'published') {
    db.prepare('UPDATE publications SET reads_count = reads_count + 1 WHERE id = ?').run(
      pub.id
    );
    db.prepare(`
      INSERT INTO reading_events (id, publication_id, category_id, user_id, event_type)
      VALUES (?, ?, ?, ?, 'pdf_open')
    `).run(crypto.randomUUID(), pub.id, pub.category_id, req.user?.id || null);
  }

  if (req.user) {
    db.prepare(`
      INSERT INTO reading_history (id, user_id, publication_id, last_page, last_read_at)
      VALUES (?, ?, ?, 1, datetime('now'))
      ON CONFLICT(user_id, publication_id) DO UPDATE SET last_read_at = datetime('now')
    `).run(crypto.randomUUID(), req.user.id, pub.id);
  }

  const token = signPdfToken(pub.id, req.user?.id || null);
  res.json({
    url: `/api/publications/${encodeURIComponent(pub.id)}/pdf?token=${encodeURIComponent(token)}`,
    expiresInSeconds: 120,
  });
});

app.get('/api/publications/:id/pdf', (req, res) => {
  const pubId = String(req.params.id);
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const check = verifyPdfToken(token, pubId);
  if (!check.valid) {
    res.status(403).json({ error: 'Autorización temporal inválida o expirada.' });
    return;
  }

  const pub = db
    .prepare('SELECT pdf_filename FROM publications WHERE id = ?')
    .get(pubId) as { pdf_filename: string | null } | undefined;

  if (!pub?.pdf_filename) {
    res.status(404).json({ error: 'Archivo PDF no encontrado.' });
    return;
  }

  const safePath = resolveSafePdfPath(pub.pdf_filename);
  if (!safePath || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'El archivo PDF no existe en el almacenamiento.' });
    return;
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'inline; filename="resumen-juridico.pdf"');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.sendFile(safePath);
});

app.post(
  '/api/publications/:id/reading-progress',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const pubId = String(req.params.id);
    const lastPage = Math.max(
      1,
      Number.parseInt(String(req.body?.lastPage || '1'), 10) || 1
    );

    if (getSupabaseStatus().configured) {
      const admin = getSupabaseAdmin()!;
      await admin.from('reading_history').upsert(
        {
          user_id: req.user!.id,
          publication_id: pubId,
          last_page: lastPage,
          last_read_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,publication_id' }
      );
      res.json({ ok: true, lastPage });
      return;
    }

    db.prepare(`
      INSERT INTO reading_history (id, user_id, publication_id, last_page, last_read_at)
      VALUES (?, ?, ?, ?, datetime('now'))
      ON CONFLICT(user_id, publication_id) DO UPDATE SET
        last_page = excluded.last_page,
        last_read_at = datetime('now')
    `).run(crypto.randomUUID(), req.user!.id, pubId, lastPage);

    res.json({ ok: true, lastPage });
  }
);

// ============================================================================
// User Account Routes (Favorites, History, Profile)
// ============================================================================

app.get('/api/user/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;

  if (getSupabaseStatus().configured) {
    const admin = getSupabaseAdmin()!;
    const [{ data: favRows }, { data: histRows }] = await Promise.all([
      admin
        .from('favorites')
        .select('created_at, publications!inner(*, categories!inner(name, slug))')
        .eq('user_id', userId)
        .eq('publications.status', 'published')
        .order('created_at', { ascending: false }),
      admin
        .from('reading_history')
        .select(
          'last_page, last_read_at, publications!inner(id, slug, title, author, cover_url, status, categories!inner(name, slug))'
        )
        .eq('user_id', userId)
        .eq('publications.status', 'published')
        .order('last_read_at', { ascending: false })
        .limit(30),
    ]);

    const favorites = (favRows || []).map((f: Record<string, unknown>) => {
      const p = f.publications as Record<string, unknown>;
      const c = Array.isArray(p.categories) ? p.categories[0] : (p.categories as Record<string, unknown>);
      return {
        ...p,
        category_name: c?.name || '',
        category_slug: c?.slug || '',
        has_pdf: p.pdf_storage_path ? 1 : 0,
      };
    });

    const history = (histRows || []).map((h: Record<string, unknown>) => {
      const p = h.publications as Record<string, unknown>;
      const c = Array.isArray(p.categories) ? p.categories[0] : (p.categories as Record<string, unknown>);
      return {
        id: p.id,
        slug: p.slug,
        title: p.title,
        author: p.author,
        cover_url: p.cover_url,
        category_name: c?.name || '',
        category_slug: c?.slug || '',
        last_page: h.last_page,
        last_read_at: h.last_read_at,
      };
    });

    res.json({ user: req.user, favorites, history });
    return;
  }

  const favorites = db
    .prepare(
      `
      ${PUBLIC_PUB_SELECT}
      JOIN favorites f ON f.publication_id = p.id
      WHERE f.user_id = ? AND p.status = 'published'
      ORDER BY f.created_at DESC
    `
    )
    .all(userId);

  const history = db
    .prepare(
      `
      SELECT
        p.id, p.slug, p.title, p.author, p.cover_url,
        c.name AS category_name, c.slug AS category_slug,
        rh.last_page, rh.last_read_at
      FROM reading_history rh
      JOIN publications p ON p.id = rh.publication_id
      JOIN categories c ON c.id = p.category_id
      WHERE rh.user_id = ? AND p.status = 'published'
      ORDER BY rh.last_read_at DESC
      LIMIT 30
    `
    )
    .all(userId);

  res.json({
    user: req.user,
    favorites,
    history,
  });
});

app.patch('/api/user/profile', requireAuth, async (req: AuthenticatedRequest, res) => {
  const fullName =
    typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
  if (fullName.length < 2 || fullName.length > 120) {
    res.status(400).json({ error: 'El nombre debe tener entre 2 y 120 caracteres.' });
    return;
  }

  if (getSupabaseStatus().configured) {
    const admin = getSupabaseAdmin()!;
    await admin
      .from('profiles')
      .update({ full_name: fullName, updated_at: new Date().toISOString() })
      .eq('id', req.user!.id);
    res.json({ ok: true, full_name: fullName });
    return;
  }

  db.prepare("UPDATE users SET full_name = ?, updated_at = datetime('now') WHERE id = ?").run(
    fullName,
    req.user!.id
  );
  res.json({ ok: true, full_name: fullName });
});

app.post(
  '/api/user/favorites/:publicationId',
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const pubId = String(req.params.publicationId);

    if (getSupabaseStatus().configured) {
      const admin = getSupabaseAdmin()!;
      const { data: pub } = await admin
        .from('publications')
        .select('id')
        .eq('id', pubId)
        .eq('status', 'published')
        .maybeSingle();
      if (!pub) {
        res.status(404).json({ error: 'Publicación no encontrada.' });
        return;
      }

      const { data: existing } = await admin
        .from('favorites')
        .select('id')
        .eq('user_id', req.user!.id)
        .eq('publication_id', pubId)
        .maybeSingle();

      if (existing) {
        await admin.from('favorites').delete().eq('id', existing.id);
        res.json({ isFavorite: false });
      } else {
        await admin
          .from('favorites')
          .insert({ user_id: req.user!.id, publication_id: pubId });
        res.json({ isFavorite: true });
      }
      return;
    }

    const pub = db
      .prepare("SELECT id FROM publications WHERE id = ? AND status = 'published'")
      .get(pubId);
    if (!pub) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM favorites WHERE user_id = ? AND publication_id = ?')
      .get(req.user!.id, pubId) as { id: string } | undefined;

    if (existing) {
      db.prepare('DELETE FROM favorites WHERE id = ?').run(existing.id);
      res.json({ isFavorite: false });
    } else {
      db.prepare(
        'INSERT INTO favorites (id, user_id, publication_id) VALUES (?, ?, ?)'
      ).run(crypto.randomUUID(), req.user!.id, pubId);
      res.json({ isFavorite: true });
    }
  }
);

// ============================================================================
// Admin & Single Superadmin Dashboard Routes
// ============================================================================

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  const supa = getSupabaseStatus();

  if (supa.configured) {
    const admin = getSupabaseAdmin()!;
    const [{ data: allPubs }, { count: usersCount }, categories, { data: events }] =
      await Promise.all([
        admin
          .from('publications')
          .select('*, categories!inner(name, slug)')
          .order('created_at', { ascending: false }),
        admin.from('profiles').select('id', { count: 'exact', head: true }),
        getSupabaseCategoriesWithCount(),
        admin
          .from('reading_events')
          .select(
            'id, event_type, created_at, publications(title, slug), categories(name), profiles(email)'
          )
          .order('created_at', { ascending: false })
          .limit(15),
      ]);

    const mappedPubs = (allPubs || []).map((r: Record<string, unknown>) => {
      const c = Array.isArray(r.categories) ? r.categories[0] : (r.categories as Record<string, unknown>);
      return {
        ...r,
        category_name: String(c?.name || ''),
        category_slug: String(c?.slug || ''),
        has_pdf: r.pdf_storage_path ? 1 : 0,
        pdf_original_name: r.pdf_filename,
      } as Record<string, unknown> & {
        status?: string;
        reads_count?: number;
        views_count?: number;
      };
    });

    const published = mappedPubs.filter((p) => p.status === 'published');
    const drafts = mappedPubs.filter((p) => p.status === 'draft');
    const totalReads = mappedPubs.reduce((acc, p) => acc + Number(p.reads_count || 0), 0);
    const totalViews = mappedPubs.reduce((acc, p) => acc + Number(p.views_count || 0), 0);
    const mostConsulted = [...published]
      .sort(
        (a, b) =>
          Number(b.reads_count || 0) +
          Number(b.views_count || 0) -
          (Number(a.reads_count || 0) + Number(a.views_count || 0))
      )
      .slice(0, 6);

    const mostVisitedCategories = [...categories]
      .sort((a, b) => Number(b.visits_count || 0) - Number(a.visits_count || 0))
      .slice(0, 8);

    const recentActivity = (events || []).map((ev: Record<string, unknown>) => {
      const p = ev.publications as { title?: string; slug?: string } | null;
      const c = ev.categories as { name?: string } | null;
      const u = ev.profiles as { email?: string } | null;
      return {
        id: ev.id,
        event_type: ev.event_type,
        created_at: ev.created_at,
        publication_title: p?.title || '',
        publication_slug: p?.slug || '',
        category_name: c?.name || null,
        user_email: u?.email || null,
      };
    });

    res.json({
      stats: {
        totalPublications: mappedPubs.length,
        publishedCount: published.length,
        draftCount: drafts.length,
        totalUsers: usersCount || 0,
        totalReads,
        totalViews,
      },
      latestPublications: mappedPubs.slice(0, 6),
      drafts: drafts.slice(0, 8),
      mostConsulted,
      mostVisitedCategories,
      recentActivity,
      systemStatus: {
        databaseMode: 'supabase',
        storageMode: 'supabase_storage',
        supabaseConfigured: true,
        missingSupabaseVars: [],
      },
    });
    return;
  }

  const totals = db
    .prepare(`
      SELECT
        COUNT(*) AS total_publications,
        COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) AS published_count,
        COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), 0) AS draft_count,
        COALESCE(SUM(reads_count), 0) AS total_reads,
        COALESCE(SUM(views_count), 0) AS total_views
      FROM publications
    `)
    .get() as Record<string, number>;

  const usersCount = db
    .prepare('SELECT COUNT(*) AS total_users FROM users')
    .get() as { total_users: number };

  const latestPublications = db
    .prepare(`${PUBLIC_PUB_SELECT} ORDER BY p.created_at DESC LIMIT 6`)
    .all();

  const drafts = db
    .prepare(
      `${PUBLIC_PUB_SELECT} WHERE p.status = 'draft' ORDER BY p.updated_at DESC LIMIT 8`
    )
    .all();

  const mostConsulted = db
    .prepare(
      `${PUBLIC_PUB_SELECT} WHERE p.status = 'published' ORDER BY (p.reads_count + p.views_count) DESC LIMIT 6`
    )
    .all();

  const mostVisitedCategories = db
    .prepare(`
      SELECT
        c.id, c.name, c.slug, c.visits_count,
        COUNT(p.id) AS publication_count
      FROM categories c
      LEFT JOIN publications p ON p.category_id = c.id AND p.status = 'published'
      GROUP BY c.id
      ORDER BY c.visits_count DESC, publication_count DESC
      LIMIT 8
    `)
    .all();

  const recentActivity = db
    .prepare(`
      SELECT
        re.id, re.event_type, re.created_at,
        p.title AS publication_title, p.slug AS publication_slug,
        c.name AS category_name,
        u.email AS user_email
      FROM reading_events re
      JOIN publications p ON p.id = re.publication_id
      LEFT JOIN categories c ON c.id = re.category_id
      LEFT JOIN users u ON u.id = re.user_id
      ORDER BY re.created_at DESC
      LIMIT 15
    `)
    .all();

  res.json({
    stats: {
      totalPublications: totals.total_publications || 0,
      publishedCount: totals.published_count || 0,
      draftCount: totals.draft_count || 0,
      totalUsers: usersCount.total_users || 0,
      totalReads: totals.total_reads || 0,
      totalViews: totals.total_views || 0,
    },
    latestPublications,
    drafts,
    mostConsulted,
    mostVisitedCategories,
    recentActivity,
    systemStatus: {
      databaseMode: 'local_sqlite',
      storageMode: 'local_private_fs',
      supabaseConfigured: false,
      missingSupabaseVars: supa.missingVars,
    },
  });
});

app.get('/api/admin/publications', requireAdmin, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';

  if (getSupabaseStatus().configured) {
    const admin = getSupabaseAdmin()!;
    let query = admin
      .from('publications')
      .select('*, categories!inner(name, slug)')
      .order('updated_at', { ascending: false });

    if (status === 'published' || status === 'draft') {
      query = query.eq('status', status);
    }

    const { data } = await query;
    let items = (data || []).map((r: Record<string, unknown>) => {
      const c = Array.isArray(r.categories) ? r.categories[0] : (r.categories as Record<string, unknown>);
      return {
        ...r,
        category_name: c?.name || '',
        category_slug: c?.slug || '',
        has_pdf: r.pdf_storage_path ? 1 : 0,
        pdf_original_name: r.pdf_filename,
      };
    });

    if (q) {
      const needle = q.toLowerCase();
      items = items.filter(
        (p: Record<string, unknown>) =>
          String(p.title || '').toLowerCase().includes(needle) ||
          String(p.author || '').toLowerCase().includes(needle) ||
          String(p.category_name || '').toLowerCase().includes(needle)
      );
    }
    res.json({ items });
    return;
  }

  const where: string[] = [];
  const params: unknown[] = [];

  if (status === 'published' || status === 'draft') {
    where.push('p.status = ?');
    params.push(status);
  }
  if (q) {
    where.push('(p.title LIKE ? OR p.author LIKE ? OR c.name LIKE ?)');
    const pattern = `%${q}%`;
    params.push(pattern, pattern, pattern);
  }

  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const items = db
    .prepare(
      `
      SELECT
        p.*, c.name AS category_name, c.slug AS category_slug
      FROM publications p
      JOIN categories c ON c.id = p.category_id
      ${whereSql}
      ORDER BY p.updated_at DESC
    `
    )
    .all(...params);

  res.json({ items });
});

function generateUniqueSlug(title: string, excludeId?: string): string {
  const base = slugify(title);
  let candidate = base;
  let suffix = 2;
  while (true) {
    const existing = excludeId
      ? db
          .prepare('SELECT id FROM publications WHERE slug = ? AND id != ?')
          .get(candidate, excludeId)
      : db.prepare('SELECT id FROM publications WHERE slug = ?').get(candidate);
    if (!existing) return candidate;
    candidate = `${base}-${suffix++}`;
  }
}

app.post(
  '/api/admin/publications',
  requireAdmin,
  upload.fields([
    { name: 'cover', maxCount: 1 },
    { name: 'pdf', maxCount: 1 },
  ]),
  async (req: AuthenticatedRequest, res) => {
    try {
      const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
      const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const author = typeof req.body?.author === 'string' ? req.body.author.trim() : '';
      const categoryId =
        typeof req.body?.category_id === 'string' ? req.body.category_id.trim() : '';
      const shortDescription =
        typeof req.body?.short_description === 'string'
          ? req.body.short_description.trim()
          : '';
      const fullSummary =
        typeof req.body?.full_summary === 'string' ? req.body.full_summary.trim() : '';
      const yearRaw = req.body?.publication_year;
      const publicationYear =
        yearRaw !== undefined && yearRaw !== '' && !Number.isNaN(Number(yearRaw))
          ? Number.parseInt(String(yearRaw), 10)
          : null;
      const accessLevel =
        req.body?.access_level === 'authenticated' ? 'authenticated' : 'free';
      const status = req.body?.status === 'published' ? 'published' : 'draft';
      const isFeatured = req.body?.is_featured === 'true' || req.body?.is_featured === '1';
      const isRecommended =
        req.body?.is_recommended === 'true' || req.body?.is_recommended === '1';

      if (!title || title.length < 2) {
        res.status(400).json({ error: 'El título del libro es obligatorio.' });
        return;
      }
      if (!author || author.length < 2) {
        res.status(400).json({ error: 'El autor es obligatorio.' });
        return;
      }
      if (!shortDescription) {
        res.status(400).json({ error: 'La descripción breve es obligatoria.' });
        return;
      }
      if (!fullSummary) {
        res.status(400).json({ error: 'El resumen completo es obligatorio.' });
        return;
      }

      const supaAdmin = getSupabaseAdmin();
      if (supaAdmin) {
        const { data: cat } = await supaAdmin
          .from('categories')
          .select('id')
          .eq('id', categoryId)
          .maybeSingle();
        if (!cat) {
          res.status(400).json({ error: 'Seleccioná una categoría jurídica válida.' });
          return;
        }
      } else {
        const category = db
          .prepare('SELECT id FROM categories WHERE id = ?')
          .get(categoryId);
        if (!category) {
          res.status(400).json({ error: 'Seleccioná una categoría jurídica válida.' });
          return;
        }
      }

      let coverFilename: string | null = null;
      let coverUrl: string | null = null;
      const coverFile = files.cover?.[0];
      if (coverFile) {
        if (coverFile.size > 5 * 1024 * 1024) {
          res.status(400).json({ error: 'La portada supera el límite de 5 MB.' });
          return;
        }
        const savedCover = await saveCoverFile(coverFile.buffer);
        coverFilename = savedCover.filename;
        coverUrl = savedCover.publicUrl;
      }

      let pdfFilename: string | null = null;
      let pdfOriginalName: string | null = null;
      let pdfSizeBytes: number | null = null;
      const pdfFile = files.pdf?.[0];
      if (pdfFile) {
        if (pdfFile.size > 50 * 1024 * 1024) {
          if (coverFilename) await deleteStoredCover(coverFilename);
          res.status(400).json({ error: 'El archivo PDF supera el límite de 50 MB.' });
          return;
        }
        try {
          const savedPdf = await savePrivatePdfFile(pdfFile.buffer);
          pdfFilename = savedPdf.filename;
          pdfOriginalName = pdfFile.originalname;
          pdfSizeBytes = savedPdf.sizeBytes;
        } catch (err) {
          if (coverFilename) await deleteStoredCover(coverFilename);
          throw err;
        }
      }

      const publishedAt = status === 'published' ? new Date().toISOString() : null;

      if (supaAdmin) {
        const slug = await generateUniqueSupabaseSlug(title);
        const { data: inserted, error } = await supaAdmin
          .from('publications')
          .insert({
            slug,
            title,
            author,
            category_id: categoryId,
            publication_year: publicationYear,
            short_description: shortDescription,
            full_summary: fullSummary,
            cover_url: coverUrl,
            cover_storage_path: coverFilename,
            pdf_storage_path: pdfFilename,
            pdf_filename: pdfOriginalName,
            pdf_size_bytes: pdfSizeBytes,
            access_level: accessLevel,
            status,
            is_featured: isFeatured,
            is_recommended: isRecommended,
            created_by: req.user!.id,
            published_at: publishedAt,
          })
          .select('*, categories!inner(name, slug)')
          .single();

        if (error || !inserted) {
          if (coverFilename) await deleteStoredCover(coverFilename);
          if (pdfFilename) await deleteStoredPdf(pdfFilename);
          throw new Error(error?.message || 'Error al guardar publicación en Supabase.');
        }

        const c = Array.isArray(inserted.categories)
          ? inserted.categories[0]
          : inserted.categories;
        res.status(201).json({
          publication: {
            ...inserted,
            category_name: c?.name || '',
            category_slug: c?.slug || '',
            has_pdf: inserted.pdf_storage_path ? 1 : 0,
            pdf_original_name: inserted.pdf_filename,
          },
        });
        return;
      }

      const id = crypto.randomUUID();
      const slug = generateUniqueSlug(title);

      db.prepare(`
        INSERT INTO publications (
          id, slug, title, author, category_id, publication_year,
          short_description, full_summary, cover_filename, cover_url,
          pdf_filename, pdf_original_name, pdf_size_bytes,
          access_level, status, is_featured, is_recommended,
          created_by, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        slug,
        title,
        author,
        categoryId,
        publicationYear,
        shortDescription,
        fullSummary,
        coverFilename,
        coverUrl,
        pdfFilename,
        pdfOriginalName,
        pdfSizeBytes,
        accessLevel,
        status,
        isFeatured ? 1 : 0,
        isRecommended ? 1 : 0,
        req.user!.id,
        publishedAt
      );

      const created = db
        .prepare(
          'SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM publications p JOIN categories c ON c.id = p.category_id WHERE p.id = ?'
        )
        .get(id);

      res.status(201).json({ publication: created });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al guardar la publicación.';
      res.status(400).json({ error: msg });
    }
  }
);

app.put(
  '/api/admin/publications/:id',
  requireAdmin,
  upload.fields([
    { name: 'cover', maxCount: 1 },
    { name: 'pdf', maxCount: 1 },
  ]),
  async (req: AuthenticatedRequest, res) => {
    try {
      const pubId = String(req.params.id);
      const supaAdmin = getSupabaseAdmin();
      const files = (req.files || {}) as Record<string, Express.Multer.File[]>;

      if (supaAdmin) {
        const { data: existing } = await supaAdmin
          .from('publications')
          .select('*')
          .eq('id', pubId)
          .maybeSingle();
        if (!existing) {
          res.status(404).json({ error: 'Publicación no encontrada.' });
          return;
        }

        const title =
          typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim()
            : existing.title;
        const author =
          typeof req.body?.author === 'string' && req.body.author.trim()
            ? req.body.author.trim()
            : existing.author;
        const categoryId =
          typeof req.body?.category_id === 'string' && req.body.category_id.trim()
            ? req.body.category_id.trim()
            : existing.category_id;
        const shortDescription =
          typeof req.body?.short_description === 'string' && req.body.short_description.trim()
            ? req.body.short_description.trim()
            : existing.short_description;
        const fullSummary =
          typeof req.body?.full_summary === 'string' && req.body.full_summary.trim()
            ? req.body.full_summary.trim()
            : existing.full_summary;

        const yearRaw = req.body?.publication_year;
        const publicationYear =
          yearRaw === ''
            ? null
            : yearRaw !== undefined && !Number.isNaN(Number(yearRaw))
              ? Number.parseInt(String(yearRaw), 10)
              : existing.publication_year;

        const accessLevel =
          req.body?.access_level === 'authenticated'
            ? 'authenticated'
            : req.body?.access_level === 'free'
              ? 'free'
              : existing.access_level;

        const status =
          req.body?.status === 'published' || req.body?.status === 'draft'
            ? req.body.status
            : existing.status;

        const isFeatured =
          req.body?.is_featured !== undefined
            ? req.body.is_featured === 'true' || req.body.is_featured === '1'
            : existing.is_featured;

        const isRecommended =
          req.body?.is_recommended !== undefined
            ? req.body.is_recommended === 'true' || req.body.is_recommended === '1'
            : existing.is_recommended;

        let coverStoragePath = existing.cover_storage_path as string | null;
        let coverUrl = existing.cover_url as string | null;
        const newCover = files.cover?.[0];
        if (newCover) {
          if (newCover.size > 5 * 1024 * 1024) {
            res.status(400).json({ error: 'La portada supera el límite de 5 MB.' });
            return;
          }
          const savedCover = await saveCoverFile(newCover.buffer);
          await deleteStoredCover(coverStoragePath);
          coverStoragePath = savedCover.filename;
          coverUrl = savedCover.publicUrl;
        }

        let pdfStoragePath = existing.pdf_storage_path as string | null;
        let pdfOriginalName = existing.pdf_filename as string | null;
        let pdfSizeBytes = existing.pdf_size_bytes as number | null;
        const newPdf = files.pdf?.[0];
        if (newPdf) {
          if (newPdf.size > 50 * 1024 * 1024) {
            res.status(400).json({ error: 'El PDF supera el límite de 50 MB.' });
            return;
          }
          const savedPdf = await savePrivatePdfFile(newPdf.buffer);
          await deleteStoredPdf(pdfStoragePath);
          pdfStoragePath = savedPdf.filename;
          pdfOriginalName = newPdf.originalname;
          pdfSizeBytes = savedPdf.sizeBytes;
        }

        const publishedAt =
          status === 'published' ? existing.published_at || new Date().toISOString() : null;

        const { data: updated, error } = await supaAdmin
          .from('publications')
          .update({
            title,
            author,
            category_id: categoryId,
            publication_year: publicationYear,
            short_description: shortDescription,
            full_summary: fullSummary,
            cover_storage_path: coverStoragePath,
            cover_url: coverUrl,
            pdf_storage_path: pdfStoragePath,
            pdf_filename: pdfOriginalName,
            pdf_size_bytes: pdfSizeBytes,
            access_level: accessLevel,
            status,
            is_featured: isFeatured,
            is_recommended: isRecommended,
            published_at: publishedAt,
            updated_at: new Date().toISOString(),
          })
          .eq('id', pubId)
          .select('*, categories!inner(name, slug)')
          .single();

        if (error || !updated) {
          throw new Error(error?.message || 'Error al actualizar la publicación.');
        }

        const c = Array.isArray(updated.categories)
          ? updated.categories[0]
          : updated.categories;
        res.json({
          publication: {
            ...updated,
            category_name: c?.name || '',
            category_slug: c?.slug || '',
            has_pdf: updated.pdf_storage_path ? 1 : 0,
            pdf_original_name: updated.pdf_filename,
          },
        });
        return;
      }

      const existing = db
        .prepare('SELECT * FROM publications WHERE id = ?')
        .get(pubId) as Record<string, unknown> | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Publicación no encontrada.' });
        return;
      }
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim()
          : String(existing.title);
      const author =
        typeof req.body?.author === 'string' && req.body.author.trim()
          ? req.body.author.trim()
          : String(existing.author);
      const categoryId =
        typeof req.body?.category_id === 'string' && req.body.category_id.trim()
          ? req.body.category_id.trim()
          : String(existing.category_id);
      const shortDescription =
        typeof req.body?.short_description === 'string' && req.body.short_description.trim()
          ? req.body.short_description.trim()
          : String(existing.short_description);
      const fullSummary =
        typeof req.body?.full_summary === 'string' && req.body.full_summary.trim()
          ? req.body.full_summary.trim()
          : String(existing.full_summary);

      const yearRaw = req.body?.publication_year;
      const publicationYear =
        yearRaw === ''
          ? null
          : yearRaw !== undefined && !Number.isNaN(Number(yearRaw))
            ? Number.parseInt(String(yearRaw), 10)
            : (existing.publication_year as number | null);

      const accessLevel =
        req.body?.access_level === 'authenticated'
          ? 'authenticated'
          : req.body?.access_level === 'free'
            ? 'free'
            : String(existing.access_level);

      const status =
        req.body?.status === 'published' || req.body?.status === 'draft'
          ? req.body.status
          : String(existing.status);

      const isFeatured =
        req.body?.is_featured !== undefined
          ? req.body.is_featured === 'true' || req.body.is_featured === '1'
            ? 1
            : 0
          : Number(existing.is_featured || 0);

      const isRecommended =
        req.body?.is_recommended !== undefined
          ? req.body.is_recommended === 'true' || req.body.is_recommended === '1'
            ? 1
            : 0
          : Number(existing.is_recommended || 0);

      let coverFilename = existing.cover_filename as string | null;
      let coverUrl = existing.cover_url as string | null;
      const newCover = files.cover?.[0];
      if (newCover) {
        if (newCover.size > 5 * 1024 * 1024) {
          res.status(400).json({ error: 'La portada supera el límite de 5 MB.' });
          return;
        }
        const savedCover = await saveCoverFile(newCover.buffer);
        await deleteStoredCover(coverFilename);
        coverFilename = savedCover.filename;
        coverUrl = savedCover.publicUrl;
      }

      let pdfFilename = existing.pdf_filename as string | null;
      let pdfOriginalName = existing.pdf_original_name as string | null;
      let pdfSizeBytes = existing.pdf_size_bytes as number | null;
      const newPdf = files.pdf?.[0];
      if (newPdf) {
        if (newPdf.size > 50 * 1024 * 1024) {
          res.status(400).json({ error: 'El PDF supera el límite de 50 MB.' });
          return;
        }
        const savedPdf = await savePrivatePdfFile(newPdf.buffer);
        await deleteStoredPdf(pdfFilename);
        pdfFilename = savedPdf.filename;
        pdfOriginalName = newPdf.originalname;
        pdfSizeBytes = savedPdf.sizeBytes;
      }

      const publishedAt =
        status === 'published'
          ? (existing.published_at as string | null) || new Date().toISOString()
          : null;

      db.prepare(`
        UPDATE publications SET
          title = ?, author = ?, category_id = ?, publication_year = ?,
          short_description = ?, full_summary = ?,
          cover_filename = ?, cover_url = ?,
          pdf_filename = ?, pdf_original_name = ?, pdf_size_bytes = ?,
          access_level = ?, status = ?, is_featured = ?, is_recommended = ?,
          published_at = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(
        title,
        author,
        categoryId,
        publicationYear,
        shortDescription,
        fullSummary,
        coverFilename,
        coverUrl,
        pdfFilename,
        pdfOriginalName,
        pdfSizeBytes,
        accessLevel,
        status,
        isFeatured,
        isRecommended,
        publishedAt,
        pubId
      );

      const updated = db
        .prepare(
          'SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM publications p JOIN categories c ON c.id = p.category_id WHERE p.id = ?'
        )
        .get(pubId);

      res.json({ publication: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al actualizar la publicación.';
      res.status(400).json({ error: msg });
    }
  }
);

app.patch('/api/admin/publications/:id/status', requireAdmin, async (req, res) => {
  const pubId = String(req.params.id);
  const status = req.body?.status === 'published' ? 'published' : 'draft';
  const supaAdmin = getSupabaseAdmin();

  if (supaAdmin) {
    const { data: existing } = await supaAdmin
      .from('publications')
      .select('id, published_at')
      .eq('id', pubId)
      .maybeSingle();
    if (!existing) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    const publishedAt =
      status === 'published' ? existing.published_at || new Date().toISOString() : null;
    await supaAdmin
      .from('publications')
      .update({
        status,
        published_at: publishedAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', pubId);
    res.json({ ok: true, status, published_at: publishedAt });
    return;
  }

  const existing = db.prepare('SELECT id, published_at FROM publications WHERE id = ?').get(pubId) as
    | { id: string; published_at: string | null }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Publicación no encontrada.' });
    return;
  }

  const publishedAt =
    status === 'published' ? existing.published_at || new Date().toISOString() : null;

  db.prepare(
    "UPDATE publications SET status = ?, published_at = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(status, publishedAt, pubId);

  res.json({ ok: true, status, published_at: publishedAt });
});

app.delete('/api/admin/publications/:id', requireAdmin, async (req, res) => {
  const pubId = String(req.params.id);
  const supaAdmin = getSupabaseAdmin();

  if (supaAdmin) {
    const { data: existing } = await supaAdmin
      .from('publications')
      .select('id, cover_storage_path, pdf_storage_path')
      .eq('id', pubId)
      .maybeSingle();
    if (!existing) {
      res.status(404).json({ error: 'Publicación no encontrada.' });
      return;
    }
    await supaAdmin.from('publications').delete().eq('id', pubId);
    await deleteStoredCover(existing.cover_storage_path);
    await deleteStoredPdf(existing.pdf_storage_path);
    res.json({ ok: true });
    return;
  }

  const existing = db
    .prepare('SELECT id, cover_filename, pdf_filename FROM publications WHERE id = ?')
    .get(pubId) as
    | { id: string; cover_filename: string | null; pdf_filename: string | null }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Publicación no encontrada.' });
    return;
  }

  db.prepare('DELETE FROM publications WHERE id = ?').run(pubId);
  await deleteStoredCover(existing.cover_filename);
  await deleteStoredPdf(existing.pdf_filename);

  res.json({ ok: true });
});

// Categories management
app.post('/api/admin/categories', requireAdmin, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description =
    typeof req.body?.description === 'string' ? req.body.description.trim() : '';

  if (name.length < 3) {
    res.status(400).json({ error: 'El nombre de la categoría es obligatorio.' });
    return;
  }

  const slug = slugify(name);
  const supaAdmin = getSupabaseAdmin();

  if (supaAdmin) {
    const { data: existing } = await supaAdmin
      .from('categories')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();
    if (existing) {
      res.status(409).json({ error: 'Ya existe una categoría con ese nombre.' });
      return;
    }
    const { data: allCats } = await supaAdmin
      .from('categories')
      .select('display_order')
      .order('display_order', { ascending: false })
      .limit(1);
    const nextOrder = Number(allCats?.[0]?.display_order || 0) + 1;
    const { data: created, error } = await supaAdmin
      .from('categories')
      .insert({ name, slug, description, display_order: nextOrder })
      .select()
      .single();
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(201).json({ category: created });
    return;
  }

  const duplicate = db
    .prepare('SELECT id FROM categories WHERE slug = ? OR LOWER(name) = LOWER(?)')
    .get(slug, name);
  if (duplicate) {
    res.status(409).json({ error: 'Ya existe una categoría con ese nombre.' });
    return;
  }

  const maxOrder = db
    .prepare('SELECT COALESCE(MAX(display_order), 0) AS m FROM categories')
    .get() as { m: number };

  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO categories (id, name, slug, description, display_order)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, name, slug, description, maxOrder.m + 1);

  const created = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  res.status(201).json({ category: created });
});

app.put('/api/admin/categories/:id', requireAdmin, async (req, res) => {
  const catId = String(req.params.id);
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const description =
    typeof req.body?.description === 'string' ? req.body.description.trim() : '';

  if (name.length < 3) {
    res.status(400).json({ error: 'El nombre de la categoría es obligatorio.' });
    return;
  }

  const slug = slugify(name);
  const supaAdmin = getSupabaseAdmin();

  if (supaAdmin) {
    const { data: dup } = await supaAdmin
      .from('categories')
      .select('id')
      .eq('slug', slug)
      .neq('id', catId)
      .maybeSingle();
    if (dup) {
      res.status(409).json({ error: 'Ya existe otra categoría con ese nombre.' });
      return;
    }
    const { data: updated, error } = await supaAdmin
      .from('categories')
      .update({ name, slug, description, updated_at: new Date().toISOString() })
      .eq('id', catId)
      .select()
      .single();
    if (error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.json({ category: updated });
    return;
  }

  const duplicate = db
    .prepare('SELECT id FROM categories WHERE (slug = ? OR LOWER(name) = LOWER(?)) AND id != ?')
    .get(slug, name, catId);
  if (duplicate) {
    res.status(409).json({ error: 'Ya existe otra categoría con ese nombre.' });
    return;
  }

  db.prepare(
    "UPDATE categories SET name = ?, slug = ?, description = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(name, slug, description, catId);

  const updated = db.prepare('SELECT * FROM categories WHERE id = ?').get(catId);
  res.json({ category: updated });
});

app.delete('/api/admin/categories/:id', requireAdmin, async (req, res) => {
  const catId = String(req.params.id);
  const supaAdmin = getSupabaseAdmin();

  if (supaAdmin) {
    const { count } = await supaAdmin
      .from('publications')
      .select('id', { count: 'exact', head: true })
      .eq('category_id', catId);
    if ((count || 0) > 0) {
      res.status(409).json({
        error: `No podés eliminar esta categoría porque tiene ${count} publicación(es) asociada(s). Reasignalas primero.`,
      });
      return;
    }
    await supaAdmin.from('categories').delete().eq('id', catId);
    res.json({ ok: true });
    return;
  }

  const count = db
    .prepare('SELECT COUNT(*) AS c FROM publications WHERE category_id = ?')
    .get(catId) as { c: number };
  if (count.c > 0) {
    res.status(409).json({
      error: `No podés eliminar esta categoría porque tiene ${count.c} publicación(es) asociada(s). Reasignalas primero.`,
    });
    return;
  }

  db.prepare('DELETE FROM categories WHERE id = ?').run(catId);
  res.json({ ok: true });
});

// Users & Permissions (exclusively Superadmin)
app.get('/api/admin/users', requireSuperadmin, async (_req, res) => {
  const supaAdmin = getSupabaseAdmin();
  if (supaAdmin) {
    const [{ data: profiles }, { data: roles }, { data: hist }, { data: favs }] =
      await Promise.all([
        supaAdmin.from('profiles').select('*').order('created_at', { ascending: false }),
        supaAdmin.from('user_roles').select('user_id, role'),
        supaAdmin.from('reading_history').select('user_id'),
        supaAdmin.from('favorites').select('user_id'),
      ]);

    const roleMap = new Map((roles || []).map((r) => [r.user_id, r.role]));
    const readCounts = new Map<string, number>();
    for (const h of hist || []) readCounts.set(h.user_id, (readCounts.get(h.user_id) || 0) + 1);
    const favCounts = new Map<string, number>();
    for (const f of favs || []) favCounts.set(f.user_id, (favCounts.get(f.user_id) || 0) + 1);

    const users = (profiles || []).map((u) => ({
      id: u.id,
      email: u.email,
      full_name: u.full_name,
      role: roleMap.get(u.id) || 'user',
      is_active: u.is_active ? 1 : 0,
      created_at: u.created_at,
      books_read_count: readCounts.get(u.id) || 0,
      favorites_count: favCounts.get(u.id) || 0,
    }));
    res.json({ users });
    return;
  }

  const users = db
    .prepare(`
      SELECT
        u.id, u.email, u.full_name, u.role, u.is_active, u.created_at,
        COUNT(DISTINCT rh.publication_id) AS books_read_count,
        COUNT(DISTINCT f.publication_id) AS favorites_count
      FROM users u
      LEFT JOIN reading_history rh ON rh.user_id = u.id
      LEFT JOIN favorites f ON f.user_id = u.id
      GROUP BY u.id
      ORDER BY
        CASE u.role WHEN 'superadmin' THEN 0 WHEN 'secondary_admin' THEN 1 ELSE 2 END,
        u.created_at DESC
    `)
    .all();

  res.json({ users });
});

app.patch(
  '/api/admin/users/:id/role',
  requireSuperadmin,
  async (req: AuthenticatedRequest, res) => {
    const targetId = String(req.params.id);
    const nextRole = req.body?.role;
    if (nextRole !== 'user' && nextRole !== 'secondary_admin') {
      res.status(400).json({
        error: 'Solo podés asignar los roles user o secondary_admin.',
      });
      return;
    }

    const supaAdmin = getSupabaseAdmin();
    if (supaAdmin) {
      const { data: target } = await supaAdmin
        .from('user_roles')
        .select('user_id, role')
        .eq('user_id', targetId)
        .maybeSingle();
      if (!target) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      if (target.role === 'superadmin' || target.user_id === req.user!.id) {
        res.status(403).json({
          error: 'No se puede modificar el rol del Superadministrador único.',
        });
        return;
      }
      await supaAdmin
        .from('user_roles')
        .update({ role: nextRole, assigned_by: req.user!.id, updated_at: new Date().toISOString() })
        .eq('user_id', targetId);
      res.json({ ok: true, role: nextRole });
      return;
    }

    const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    if (target.role === 'superadmin' || target.id === req.user!.id) {
      res.status(403).json({ error: 'No se puede modificar el rol del Superadministrador único.' });
      return;
    }

    db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(
      nextRole,
      targetId
    );
    res.json({ ok: true, role: nextRole });
  }
);

app.patch(
  '/api/admin/users/:id/status',
  requireSuperadmin,
  async (req: AuthenticatedRequest, res) => {
    const targetId = String(req.params.id);
    const isActive = Boolean(req.body?.is_active);
    const supaAdmin = getSupabaseAdmin();

    if (supaAdmin) {
      const { data: roleRow } = await supaAdmin
        .from('user_roles')
        .select('role')
        .eq('user_id', targetId)
        .maybeSingle();
      if (!roleRow) {
        res.status(404).json({ error: 'Usuario no encontrado.' });
        return;
      }
      if (roleRow.role === 'superadmin' || targetId === req.user!.id) {
        res.status(403).json({ error: 'No se puede suspender al Superadministrador único.' });
        return;
      }
      await supaAdmin
        .from('profiles')
        .update({ is_active: isActive, updated_at: new Date().toISOString() })
        .eq('id', targetId);
      res.json({ ok: true, is_active: isActive });
      return;
    }

    const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }
    if (target.role === 'superadmin' || target.id === req.user!.id) {
      res.status(403).json({ error: 'No se puede suspender al Superadministrador único.' });
      return;
    }

    db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
      isActive ? 1 : 0,
      targetId
    );
    if (!isActive) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    }
    res.json({ ok: true, is_active: isActive });
  }
);

// Platform Settings (exclusively Superadmin)
app.put('/api/admin/settings', requireSuperadmin, async (req, res) => {
  const allowedKeys = [
    'library_name',
    'library_subtitle',
    'hero_headline',
    'hero_subheadline',
    'institutional_text',
    'default_access_level',
    'contact_email',
  ];

  const supaAdmin = getSupabaseAdmin();
  if (supaAdmin) {
    const rowsToUpsert: { key: string; value: string; updated_at: string }[] = [];
    for (const key of allowedKeys) {
      if (typeof req.body?.[key] === 'string') {
        rowsToUpsert.push({
          key,
          value: req.body[key].trim(),
          updated_at: new Date().toISOString(),
        });
      }
    }
    if (rowsToUpsert.length > 0) {
      await supaAdmin
        .from('platform_settings')
        .upsert(rowsToUpsert, { onConflict: 'key' });
    }
    const settings = await getSupabasePublicSettings();
    res.json({ ok: true, settings });
    return;
  }

  const update = db.prepare(`
    INSERT INTO platform_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `);

  db.transaction(() => {
    for (const key of allowedKeys) {
      if (typeof req.body?.[key] === 'string') {
        update.run(key, req.body[key].trim());
      }
    }
  })();

  const rows = db.prepare('SELECT key, value FROM platform_settings').all() as {
    key: string;
    value: string;
  }[];
  const settings: Record<string, string> = {};
  for (const r of rows) settings[r.key] = r.value;
  res.json({ ok: true, settings });
});

// JSON error handler for Multer & API
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(400).json({ error: 'El archivo supera el tamaño máximo permitido.' });
      return;
    }
    res.status(400).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : 'Error interno del servidor.';
  res.status(500).json({ error: msg });
});

// ============================================================================
// Vite / Static SPA Mounting
// ============================================================================

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lex Romana server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  void startServer();
}

export { app };
export default app;
