-- ============================================================================
-- Lex Romana — Biblioteca Jurídica Digital
-- Esquema completo de PostgreSQL + Supabase Auth + Storage + Row Level Security
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tipos enumerados
DO $$ BEGIN
  CREATE TYPE app_role AS ENUM ('user', 'secondary_admin', 'superadmin');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE publication_status AS ENUM ('draft', 'published');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE access_level AS ENUM ('free', 'authenticated');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Perfiles de usuarios (vinculados a auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Roles de usuarios (separados de profiles para impedir autoescalado)
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role app_role NOT NULL DEFAULT 'user',
  assigned_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Garantizar que exista a lo sumo un superadmin único
CREATE UNIQUE INDEX IF NOT EXISTS idx_single_superadmin
  ON public.user_roles (role)
  WHERE role = 'superadmin';

-- 4. Categorías jurídicas
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 0,
  visits_count BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Publicaciones (exclusivamente resúmenes de libros de abogacía)
CREATE TABLE IF NOT EXISTS public.publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  publication_year INTEGER,
  short_description TEXT NOT NULL,
  full_summary TEXT NOT NULL,
  cover_url TEXT,
  cover_storage_path TEXT,
  pdf_storage_path TEXT,
  pdf_filename TEXT,
  pdf_size_bytes BIGINT,
  access_level access_level NOT NULL DEFAULT 'free',
  status publication_status NOT NULL DEFAULT 'draft',
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_recommended BOOLEAN NOT NULL DEFAULT FALSE,
  views_count BIGINT NOT NULL DEFAULT 0,
  reads_count BIGINT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id),
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Registro de archivos adjuntos
CREATE TABLE IF NOT EXISTS public.publication_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id UUID NOT NULL REFERENCES public.publications(id) ON DELETE CASCADE,
  file_type TEXT NOT NULL CHECK (file_type IN ('cover', 'pdf')),
  bucket_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes BIGINT NOT NULL,
  uploaded_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Favoritos del usuario
CREATE TABLE IF NOT EXISTS public.favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  publication_id UUID NOT NULL REFERENCES public.publications(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, publication_id)
);

-- 8. Historial de lectura
CREATE TABLE IF NOT EXISTS public.reading_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  publication_id UUID NOT NULL REFERENCES public.publications(id) ON DELETE CASCADE,
  last_page INTEGER NOT NULL DEFAULT 1,
  last_read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, publication_id)
);

-- 9. Eventos de estadísticas reales
CREATE TABLE IF NOT EXISTS public.reading_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id UUID NOT NULL REFERENCES public.publications(id) ON DELETE CASCADE,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('view', 'pdf_open')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Configuración institucional de la plataforma
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Funciones de verificación de autoridad (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.is_superadmin(uid UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = uid AND role = 'superadmin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin(uid UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = uid AND role IN ('superadmin', 'secondary_admin')
  );
$$;

-- Trigger de registro seguro: todo usuario nuevo nace exclusivamente con rol 'user'
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1))
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'user')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 12. Habilitar Row Level Security en todas las tablas
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publication_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reading_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- Políticas de profiles
CREATE POLICY "Users can view own profile or admins view all"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin(auth.uid()));

CREATE POLICY "Users can update own profile name"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Only superadmin can toggle user active status"
  ON public.profiles FOR UPDATE
  USING (public.is_superadmin(auth.uid()));

-- Políticas de user_roles (prohibir autoasignación administrativa)
CREATE POLICY "Users read own role or superadmin reads all"
  ON public.user_roles FOR SELECT
  USING (auth.uid() = user_id OR public.is_superadmin(auth.uid()));

CREATE POLICY "Only superadmin manages secondary_admin roles"
  ON public.user_roles FOR ALL
  USING (public.is_superadmin(auth.uid()))
  WITH CHECK (public.is_superadmin(auth.uid()) AND role <> 'superadmin');

-- Políticas de categories
CREATE POLICY "Public read categories"
  ON public.categories FOR SELECT
  USING (TRUE);

CREATE POLICY "Only admins manage categories"
  ON public.categories FOR ALL
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Políticas de publications
CREATE POLICY "Public read published publications"
  ON public.publications FOR SELECT
  USING (status = 'published' OR public.is_admin(auth.uid()));

CREATE POLICY "Only admins manage publications"
  ON public.publications FOR ALL
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Políticas de publication_files
CREATE POLICY "Only admins manage publication_files"
  ON public.publication_files FOR ALL
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Políticas de favorites
CREATE POLICY "Users manage own favorites"
  ON public.favorites FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Políticas de reading_history
CREATE POLICY "Users manage own reading_history"
  ON public.reading_history FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Políticas de reading_events
CREATE POLICY "Admins read reading_events"
  ON public.reading_events FOR SELECT
  USING (public.is_admin(auth.uid()));

-- Políticas de platform_settings
CREATE POLICY "Public read non-sensitive settings"
  ON public.platform_settings FOR SELECT
  USING (TRUE);

CREATE POLICY "Only superadmin updates platform_settings"
  ON public.platform_settings FOR ALL
  USING (public.is_superadmin(auth.uid()))
  WITH CHECK (public.is_superadmin(auth.uid()));

-- 13. Buckets privados y públicos en Supabase Storage
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('book-covers', 'book-covers', TRUE),
  ('legal-pdfs', 'legal-pdfs', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public read book covers"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'book-covers');

CREATE POLICY "Only admins upload/delete book covers"
  ON storage.objects FOR ALL
  USING (bucket_id = 'book-covers' AND public.is_admin(auth.uid()))
  WITH CHECK (bucket_id = 'book-covers' AND public.is_admin(auth.uid()));

CREATE POLICY "Only admins upload/delete private legal PDFs"
  ON storage.objects FOR ALL
  USING (bucket_id = 'legal-pdfs' AND public.is_admin(auth.uid()))
  WITH CHECK (bucket_id = 'legal-pdfs' AND public.is_admin(auth.uid()));

-- 14. Semilla inicial de las 11 categorías jurídicas
INSERT INTO public.categories (name, slug, description, display_order) VALUES
  ('Derecho Civil', 'derecho-civil', 'Obligaciones, contratos, derechos reales, familia y sucesiones.', 1),
  ('Derecho Penal', 'derecho-penal', 'Teoría del delito, parte especial, culpabilidad y política criminal.', 2),
  ('Derecho Constitucional', 'derecho-constitucional', 'Supremacía constitucional, garantías fundamentales y organización del Estado.', 3),
  ('Derecho Laboral', 'derecho-laboral', 'Relaciones individuales y colectivas del trabajo y seguridad social.', 4),
  ('Derecho Administrativo', 'derecho-administrativo', 'Función pública, acto administrativo, contratos estatales y control judicial.', 5),
  ('Derecho Procesal', 'derecho-procesal', 'Jurisdicción, competencia, prueba, recursos y debido proceso.', 6),
  ('Derecho Comercial', 'derecho-comercial', 'Sociedades, títulos valores, contratos mercantiles y concursos.', 7),
  ('Derecho Internacional', 'derecho-internacional', 'Tratados, derechos humanos, derecho diplomático y derecho privado internacional.', 8),
  ('Filosofía del Derecho', 'filosofia-del-derecho', 'Justicia, validez normativa, positivismo, iusnaturalismo y argumentación.', 9),
  ('Historia del Derecho', 'historia-del-derecho', 'Derecho romano, codificación y evolución institucional de Occidente.', 10),
  ('Teoría General del Derecho', 'teoria-general-del-derecho', 'Conceptos jurídicos fundamentales, sistema normativo e interpretación.', 11)
ON CONFLICT (slug) DO NOTHING;

-- 15. Configuración institucional inicial
INSERT INTO public.platform_settings (key, value) VALUES
  ('library_name', 'Lex Romana'),
  ('library_subtitle', 'Biblioteca Jurídica Digital'),
  ('hero_headline', 'EL CONOCIMIENTO ES LA BASE DE LA JUSTICIA'),
  ('hero_subheadline', 'Una biblioteca digital dedicada al estudio, la investigación y el pensamiento jurídico.'),
  ('institutional_text', 'Lex Romana nace como un archivo digital consagrado exclusivamente al estudio riguroso de la ciencia jurídica a través de resúmenes académicos estructurados de obras fundamentales del Derecho.'),
  ('default_access_level', 'free'),
  ('contact_email', 'biblioteca@lexromana.org')
ON CONFLICT (key) DO NOTHING;
