import type BetterSqlite3 from 'better-sqlite3';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
let _db: BetterSqlite3.Database | null = null;

function getDb(): BetterSqlite3.Database {
  if (_db) return _db;
  const DATA_DIR = process.env.VERCEL
    ? path.join('/tmp', 'lex_romana_data')
    : path.resolve(process.cwd(), 'data');
  fs.mkdirSync(DATA_DIR, { recursive: true });

  const DB_PATH = path.join(DATA_DIR, 'lex_romana.db');
  const Database = require('better-sqlite3') as typeof BetterSqlite3;
  const instance = new Database(DB_PATH);
  instance.pragma('journal_mode = WAL');
  instance.pragma('foreign_keys = ON');
  _db = instance;
  return _db;
}

export const db: BetterSqlite3.Database = new Proxy({} as BetterSqlite3.Database, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === 'function' ? value.bind(instance) : value;
  },
});

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'secondary_admin', 'superadmin')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_superadmin
      ON users(role) WHERE role = 'superadmin';

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      visits_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS publications (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      publication_year INTEGER,
      short_description TEXT NOT NULL,
      full_summary TEXT NOT NULL,
      cover_filename TEXT,
      cover_url TEXT,
      pdf_filename TEXT,
      pdf_original_name TEXT,
      pdf_size_bytes INTEGER,
      access_level TEXT NOT NULL DEFAULT 'free' CHECK (access_level IN ('free', 'authenticated')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
      is_featured INTEGER NOT NULL DEFAULT 0,
      is_recommended INTEGER NOT NULL DEFAULT 0,
      views_count INTEGER NOT NULL DEFAULT 0,
      reads_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      published_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, publication_id)
    );

    CREATE TABLE IF NOT EXISTS reading_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      last_page INTEGER NOT NULL DEFAULT 1,
      last_read_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (user_id, publication_id)
    );

    CREATE TABLE IF NOT EXISTS reading_events (
      id TEXT PRIMARY KEY,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL CHECK (event_type IN ('view', 'pdf_open')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialCategories();
  seedInitialSettings();
}

const INITIAL_CATEGORIES = [
  { name: 'Derecho Civil', slug: 'derecho-civil', description: 'Obligaciones, contratos, derechos reales, familia y sucesiones.', order: 1 },
  { name: 'Derecho Penal', slug: 'derecho-penal', description: 'Teoría del delito, parte especial, culpabilidad y política criminal.', order: 2 },
  { name: 'Derecho Constitucional', slug: 'derecho-constitucional', description: 'Supremacía constitucional, garantías fundamentales y organización del Estado.', order: 3 },
  { name: 'Derecho Laboral', slug: 'derecho-laboral', description: 'Relaciones individuales y colectivas del trabajo y seguridad social.', order: 4 },
  { name: 'Derecho Administrativo', slug: 'derecho-administrativo', description: 'Función pública, acto administrativo, contratos estatales y control judicial.', order: 5 },
  { name: 'Derecho Procesal', slug: 'derecho-procesal', description: 'Jurisdicción, competencia, prueba, recursos y debido proceso.', order: 6 },
  { name: 'Derecho Comercial', slug: 'derecho-comercial', description: 'Sociedades, títulos valores, contratos mercantiles y concursos.', order: 7 },
  { name: 'Derecho Internacional', slug: 'derecho-internacional', description: 'Tratados, derechos humanos, derecho diplomático y privado internacional.', order: 8 },
  { name: 'Filosofía del Derecho', slug: 'filosofia-del-derecho', description: 'Justicia, validez normativa, positivismo, iusnaturalismo y argumentación.', order: 9 },
  { name: 'Historia del Derecho', slug: 'historia-del-derecho', description: 'Derecho romano, codificación y evolución institucional de Occidente.', order: 10 },
  { name: 'Teoría General del Derecho', slug: 'teoria-general-del-derecho', description: 'Conceptos jurídicos fundamentales, sistema normativo e interpretación.', order: 11 },
];

function seedInitialCategories(): void {
  const count = db.prepare('SELECT COUNT(*) as total FROM categories').get() as { total: number };
  if (count.total > 0) return;

  const insert = db.prepare(`
    INSERT INTO categories (id, name, slug, description, display_order)
    VALUES (?, ?, ?, ?, ?)
  `);
  const tx = db.transaction(() => {
    for (const cat of INITIAL_CATEGORIES) {
      insert.run(crypto.randomUUID(), cat.name, cat.slug, cat.description, cat.order);
    }
  });
  tx();
}

function seedInitialSettings(): void {
  const defaults: Record<string, string> = {
    library_name: 'Lex Romana',
    library_subtitle: 'Biblioteca Jurídica Digital',
    hero_headline: 'EL CONOCIMIENTO ES LA BASE DE LA JUSTICIA',
    hero_subheadline: 'Una biblioteca digital dedicada al estudio, la investigación y el pensamiento jurídico.',
    institutional_text:
      'Lex Romana nace como un archivo digital consagrado exclusivamente al estudio riguroso de la ciencia jurídica a través de resúmenes académicos estructurados de obras fundamentales del Derecho.',
    default_access_level: 'free',
    contact_email: 'biblioteca@lexromana.org',
  };
  const insert = db.prepare(`
    INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)
  `);
  for (const [k, v] of Object.entries(defaults)) {
    insert.run(k, v);
  }
}

export function slugify(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'publicacion';
}
