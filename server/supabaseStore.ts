import { getSupabaseAdmin, getSupabasePublic } from './supabaseClient.ts';
import { slugify } from './db.ts';
import type { AuthUser, UserRole } from './auth.ts';

interface SupaPubRow {
  id: string;
  slug: string;
  title: string;
  author: string;
  category_id: string;
  publication_year: number | null;
  short_description: string;
  full_summary: string;
  cover_url: string | null;
  cover_storage_path: string | null;
  pdf_storage_path: string | null;
  pdf_filename: string | null;
  pdf_size_bytes: number | null;
  access_level: 'free' | 'authenticated';
  status: 'draft' | 'published';
  is_featured: boolean;
  is_recommended: boolean;
  views_count: number;
  reads_count: number;
  created_by: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  categories?: { name: string; slug: string } | { name: string; slug: string }[] | null;
}

function mapPub(row: SupaPubRow, includeFullSummary = false) {
  const catObj = Array.isArray(row.categories) ? row.categories[0] : row.categories;
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    author: row.author,
    category_id: row.category_id,
    category_name: catObj?.name || '',
    category_slug: catObj?.slug || '',
    publication_year: row.publication_year,
    short_description: row.short_description,
    ...(includeFullSummary ? { full_summary: row.full_summary } : {}),
    cover_url: row.cover_url,
    cover_filename: row.cover_storage_path,
    pdf_filename: row.pdf_storage_path,
    pdf_original_name: row.pdf_filename,
    pdf_size_bytes: row.pdf_size_bytes,
    has_pdf: row.pdf_storage_path ? 1 : 0,
    access_level: row.access_level,
    status: row.status,
    is_featured: row.is_featured ? 1 : 0,
    is_recommended: row.is_recommended ? 1 : 0,
    views_count: Number(row.views_count || 0),
    reads_count: Number(row.reads_count || 0),
    published_at: row.published_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

let lastSupabaseSyncError: string | null = null;

async function findAuthUserByEmail(
  admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  email: string
): Promise<string | null> {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) break;
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < 200) break;
  }
  return null;
}

export async function syncEnvSuperadminSupabase(): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) return;
  const email = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD?.trim();
  if (!email || !password) return;
  lastSupabaseSyncError = null;

  const { data: existingRole, error: roleLookupErr } = await admin
    .from('user_roles')
    .select('user_id')
    .eq('role', 'superadmin')
    .maybeSingle();

  if (roleLookupErr) {
    lastSupabaseSyncError = `user_roles: ${roleLookupErr.message}`;
    return;
  }

  if (existingRole) {
    const { error: updAuthErr } = await admin.auth.admin.updateUserById(existingRole.user_id, {
      email,
      password,
      email_confirm: true,
    });
    if (updAuthErr) {
      lastSupabaseSyncError = `auth.admin.updateUserById: ${updAuthErr.message}`;
      return;
    }
    await admin
      .from('profiles')
      .update({ email, is_active: true, updated_at: new Date().toISOString() })
      .eq('id', existingRole.user_id);
    return;
  }

  const { data: existingProfile } = await admin
    .from('profiles')
    .select('id')
    .eq('email', email)
    .maybeSingle();

  let userId = existingProfile?.id || null;
  if (!userId) {
    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: 'Superadministrador' },
    });
    if (created?.user) {
      userId = created.user.id;
    } else if (error?.message?.toLowerCase().includes('already')) {
      userId = await findAuthUserByEmail(admin, email);
      if (userId) {
        const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
          password,
          email_confirm: true,
        });
        if (updErr) {
          lastSupabaseSyncError = `auth.admin.updateUserById: ${updErr.message}`;
          return;
        }
      } else {
        lastSupabaseSyncError = `auth.admin.createUser: ${error.message}`;
        return;
      }
    } else {
      lastSupabaseSyncError = `auth.admin.createUser: ${error?.message || 'unknown error'}`;
      return;
    }
  } else {
    const { error: updErr } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
    });
    if (updErr) {
      lastSupabaseSyncError = `auth.admin.updateUserById: ${updErr.message}`;
      return;
    }
  }

  await admin
    .from('profiles')
    .upsert({ id: userId, email, full_name: 'Superadministrador', is_active: true });

  const { error: roleErr } = await admin
    .from('user_roles')
    .upsert({ user_id: userId, role: 'superadmin' }, { onConflict: 'user_id' });
  if (roleErr) {
    lastSupabaseSyncError = `user_roles upsert: ${roleErr.message}`;
  }
}

export async function verifySupabaseToken(token: string): Promise<AuthUser | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;

  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;

  const { data: profile } = await admin
    .from('profiles')
    .select('id, email, full_name, is_active, created_at')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;

  const { data: roleRow } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', data.user.id)
    .maybeSingle();

  return {
    id: profile.id,
    email: profile.email,
    full_name: profile.full_name,
    role: (roleRow?.role || 'user') as UserRole,
    is_active: profile.is_active ? 1 : 0,
    created_at: profile.created_at,
  };
}

export async function getSupabaseBootstrapStatus() {
  const admin = getSupabaseAdmin()!;
  let { count, error } = await admin
    .from('user_roles')
    .select('user_id', { count: 'exact' })
    .eq('role', 'superadmin')
    .limit(1);

  const { count: catCount, error: catErr } = await admin
    .from('categories')
    .select('id', { count: 'exact' })
    .limit(1);

  const schemaReady = !error && !catErr;
  const envConfigured = Boolean(
    process.env.SUPERADMIN_EMAIL?.trim() && process.env.SUPERADMIN_PASSWORD?.trim()
  );

  if (schemaReady && (count || 0) === 0 && envConfigured) {
    await syncEnvSuperadminSupabase();
    const recheck = await admin
      .from('user_roles')
      .select('user_id', { count: 'exact' })
      .eq('role', 'superadmin')
      .limit(1);
    count = recheck.count;
  }

  return {
    schemaReady,
    schemaError: error?.message || catErr?.message || lastSupabaseSyncError || null,
    categoriesCount: catCount || 0,
    superadminCount: count || 0,
    needsSuperadminClaim: schemaReady && (count || 0) === 0 && !envConfigured,
    envConfigured,
  };
}

export async function claimSupabaseSuperadmin(
  email: string,
  fullName: string,
  password: string
) {
  const admin = getSupabaseAdmin()!;
  const pub = getSupabasePublic()!;

  const { count } = await admin
    .from('user_roles')
    .select('user_id', { count: 'exact', head: true })
    .eq('role', 'superadmin');

  if ((count || 0) > 0) {
    throw new Error('ALREADY_CLAIMED');
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !created.user) {
    if (error?.message?.toLowerCase().includes('already')) {
      throw new Error('EMAIL_EXISTS');
    }
    throw new Error(error?.message || 'No se pudo crear el superadministrador.');
  }

  await admin
    .from('profiles')
    .upsert({ id: created.user.id, email, full_name: fullName, is_active: true });

  const { error: roleErr } = await admin
    .from('user_roles')
    .upsert({ user_id: created.user.id, role: 'superadmin' }, { onConflict: 'user_id' });

  if (roleErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    throw new Error('ALREADY_CLAIMED');
  }

  const { data: signedIn, error: signInErr } = await pub.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr || !signedIn.session) {
    throw new Error('Superadministrador creado; iniciá sesión manualmente.');
  }

  return {
    user: {
      id: created.user.id,
      email,
      full_name: fullName,
      role: 'superadmin' as const,
      is_active: 1,
      created_at: created.user.created_at,
    },
    token: signedIn.session.access_token,
  };
}

export async function registerSupabaseUser(
  email: string,
  fullName: string,
  password: string
) {
  const admin = getSupabaseAdmin()!;
  const pub = getSupabasePublic()!;

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error || !created.user) {
    if (error?.message?.toLowerCase().includes('already')) {
      throw new Error('EMAIL_EXISTS');
    }
    throw new Error(error?.message || 'No se pudo registrar el usuario.');
  }

  await admin
    .from('profiles')
    .upsert({ id: created.user.id, email, full_name: fullName, is_active: true });
  await admin
    .from('user_roles')
    .upsert({ user_id: created.user.id, role: 'user' }, { onConflict: 'user_id' });

  const { data: signedIn, error: signInErr } = await pub.auth.signInWithPassword({
    email,
    password,
  });
  if (signInErr || !signedIn.session) {
    throw new Error('Cuenta creada; iniciá sesión para continuar.');
  }

  return {
    user: {
      id: created.user.id,
      email,
      full_name: fullName,
      role: 'user' as const,
      is_active: 1,
      created_at: created.user.created_at,
    },
    token: signedIn.session.access_token,
  };
}

export async function loginSupabaseUser(email: string, password: string) {
  const admin = getSupabaseAdmin()!;
  const pub = getSupabasePublic()!;

  const envEmail = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
  const envPass = process.env.SUPERADMIN_PASSWORD?.trim();
  if (envEmail && envPass && email === envEmail) {
    const { count } = await admin
      .from('user_roles')
      .select('user_id', { count: 'exact', head: true })
      .eq('role', 'superadmin');
    if ((count || 0) === 0) {
      await syncEnvSuperadminSupabase();
    }
  }

  const { data, error } = await pub.auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) {
    throw new Error('INVALID_CREDENTIALS');
  }

  const { data: profile } = await admin
    .from('profiles')
    .select('id, email, full_name, is_active, created_at')
    .eq('id', data.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    throw new Error('SUSPENDED');
  }

  const { data: roleRow } = await admin
    .from('user_roles')
    .select('role')
    .eq('user_id', data.user.id)
    .maybeSingle();

  return {
    user: {
      id: profile.id,
      email: profile.email,
      full_name: profile.full_name,
      role: (roleRow?.role || 'user') as UserRole,
      is_active: 1,
      created_at: profile.created_at,
    },
    token: data.session.access_token,
  };
}

export async function getSupabasePublicSettings() {
  const admin = getSupabaseAdmin()!;
  const { data } = await admin.from('platform_settings').select('key, value');
  const settings: Record<string, string> = {};
  for (const r of data || []) settings[r.key] = r.value;
  return settings;
}

export async function getSupabaseCategoriesWithCount() {
  const admin = getSupabaseAdmin()!;
  const { data: cats } = await admin
    .from('categories')
    .select('*')
    .order('display_order', { ascending: true })
    .order('name', { ascending: true });

  const { data: pubs } = await admin
    .from('publications')
    .select('category_id')
    .eq('status', 'published');

  const counts = new Map<string, number>();
  for (const p of pubs || []) {
    counts.set(p.category_id, (counts.get(p.category_id) || 0) + 1);
  }

  return (cats || []).map((c) => ({
    ...c,
    publication_count: counts.get(c.id) || 0,
  }));
}

export async function getSupabaseHomeData() {
  const admin = getSupabaseAdmin()!;
  const selectCols = '*, categories!inner(name, slug)';

  const [featRes, latestRes, allPubsRes, recRes, categories, settings] = await Promise.all([
    admin
      .from('publications')
      .select(selectCols)
      .eq('status', 'published')
      .eq('is_featured', true)
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(6),
    admin
      .from('publications')
      .select(selectCols)
      .eq('status', 'published')
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(8),
    admin
      .from('publications')
      .select(selectCols)
      .eq('status', 'published')
      .order('reads_count', { ascending: false })
      .order('views_count', { ascending: false })
      .limit(20),
    admin
      .from('publications')
      .select(selectCols)
      .eq('status', 'published')
      .eq('is_recommended', true)
      .order('published_at', { ascending: false, nullsFirst: false })
      .limit(6),
    getSupabaseCategoriesWithCount(),
    getSupabasePublicSettings(),
  ]);

  const mostConsulted = [...((allPubsRes.data || []) as SupaPubRow[])]
    .sort((a, b) => b.reads_count + b.views_count - (a.reads_count + a.views_count))
    .slice(0, 6)
    .map((r) => mapPub(r));

  return {
    featured: ((featRes.data || []) as SupaPubRow[]).map((r) => mapPub(r)),
    latest: ((latestRes.data || []) as SupaPubRow[]).map((r) => mapPub(r)),
    mostConsulted,
    recommended: ((recRes.data || []) as SupaPubRow[]).map((r) => mapPub(r)),
    categories,
    settings,
  };
}

export async function searchSupabasePublications({
  q,
  categorySlug,
  sort,
  page,
  limit,
}: {
  q: string;
  categorySlug: string;
  sort: string;
  page: number;
  limit: number;
}) {
  const admin = getSupabaseAdmin()!;

  let categoryIdFilter: string | null = null;
  if (categorySlug) {
    const { data: cat } = await admin
      .from('categories')
      .select('id, visits_count')
      .eq('slug', categorySlug)
      .maybeSingle();
    if (cat) {
      categoryIdFilter = cat.id;
      await admin
        .from('categories')
        .update({ visits_count: Number(cat.visits_count || 0) + 1 })
        .eq('id', cat.id);
    } else {
      return { items: [], total: 0, page, limit, totalPages: 1 };
    }
  }

  let query = admin
    .from('publications')
    .select('*, categories!inner(name, slug)')
    .eq('status', 'published');

  if (categoryIdFilter) {
    query = query.eq('category_id', categoryIdFilter);
  }

  const { data } = await query;
  let rows = (data || []) as SupaPubRow[];

  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter((r) => {
      const cat = Array.isArray(r.categories) ? r.categories[0] : r.categories;
      return (
        r.title.toLowerCase().includes(needle) ||
        r.author.toLowerCase().includes(needle) ||
        (cat?.name || '').toLowerCase().includes(needle) ||
        r.short_description.toLowerCase().includes(needle) ||
        r.full_summary.toLowerCase().includes(needle)
      );
    });
  }

  if (sort === 'most_consulted') {
    rows.sort(
      (a, b) =>
        b.reads_count + b.views_count - (a.reads_count + a.views_count)
    );
  } else if (sort === 'alphabetical') {
    rows.sort((a, b) => a.title.localeCompare(b.title, 'es'));
  } else {
    rows.sort(
      (a, b) =>
        new Date(b.published_at || b.created_at).getTime() -
        new Date(a.published_at || a.created_at).getTime()
    );
  }

  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const offset = (page - 1) * limit;
  const items = rows.slice(offset, offset + limit).map((r) => mapPub(r));

  return { items, total, page, limit, totalPages };
}

export async function generateUniqueSupabaseSlug(
  title: string,
  excludeId?: string
): Promise<string> {
  const admin = getSupabaseAdmin()!;
  const base = slugify(title);
  let candidate = base;
  let suffix = 2;
  while (true) {
    let q = admin.from('publications').select('id').eq('slug', candidate);
    if (excludeId) q = q.neq('id', excludeId);
    const { data } = await q.maybeSingle();
    if (!data) return candidate;
    candidate = `${base}-${suffix++}`;
  }
}
