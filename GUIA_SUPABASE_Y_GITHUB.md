# Guía Completa de Activación en Supabase, Subida a GitHub y Despliegue — Lex Romana

Esta guía explica exactamente en qué orden configurar **Supabase**, cómo subir el proyecto a **GitHub** de forma segura y cómo dejar la plataforma **Lex Romana** operando en producción.

---

## ¿Qué hago primero: Supabase o GitHub?

No es obligatorio subir primero el repositorio a GitHub para configurar Supabase: **son dos pasos independientes**.  
El **orden recomendado** es:

1. **Crear y preparar el proyecto en Supabase** (ejecutar el script SQL con tablas, políticas RLS, buckets de Storage y categorías iniciales).
2. **Subir el código fuente a tu repositorio de GitHub** (sin incluir `.env`, ni bases locales, ni archivos privados).
3. **Configurar las variables de entorno en tu servidor / plataforma de hosting** y ejecutar `npm run build` + `npm run start`.

> **Importante:** El backend de Lex Romana detecta automáticamente si las credenciales de Supabase están cargadas. Cuando faltan, funciona con SQLite local (`data/lex_romana.db`). En cuanto las credenciales de Supabase están activas, todas las rutas (`/api/auth/*`, `/api/publications/*`, `/api/user/*`, `/api/admin/*` y el almacenamiento de portadas/PDFs) operan directamente sobre **Supabase PostgreSQL + Supabase Auth + Supabase Storage**.

---

## Paso 1: Configurar Supabase (SQL + Buckets + Claves)

### 1.1. Crear el proyecto en Supabase
1. Ingresá a [https://supabase.com](https://supabase.com) e iniciá sesión.
2. Hacé clic en **New Project**.
3. Elegí tu organización, colocá un nombre (por ejemplo, `lex-romana`), definí una contraseña fuerte para PostgreSQL y elegí la región más cercana a tus lectores.
4. Esperá 1–2 minutos hasta que el proyecto figure como **Active**.

### 1.2. Ejecutar el esquema SQL completo (`001_initial_schema.sql`)
1. En el menú lateral izquierdo de Supabase, entrá a **SQL Editor**.
2. Hacé clic en **+ New query**.
3. Abrí el archivo del proyecto `supabase/migrations/001_initial_schema.sql`, copiá **todo** su contenido y pegalo en el editor SQL.
4. Presioná **Run** (o `Ctrl + Enter` / `Cmd + Enter`).
5. Verificá que termine sin errores (`Success`).

Este único script crea automáticamente:
- Las 9 tablas: `profiles`, `user_roles`, `categories`, `publications`, `publication_files`, `favorites`, `reading_history`, `reading_events` y `platform_settings`.
- El índice único `idx_single_superadmin` para garantizar **un único Superadministrador**.
- El trigger `on_auth_user_created` para que todo usuario registrado nazca siempre con rol `user`.
- Todas las políticas **Row Level Security (RLS)** en cada tabla.
- Los dos buckets de Storage:
  - `book-covers` (público para portadas).
  - `legal-pdfs` (privado; el visor integrado recibe URLs firmadas temporales de 120 segundos generadas por el backend).
- Las **11 categorías jurídicas iniciales** y la **configuración institucional inicial**.

### 1.3. Verificar en Supabase
- En **Table Editor**: confirmá las 9 tablas, con 11 filas en `categories` y 7 filas en `platform_settings`.
- En **Storage**: confirmá los buckets `book-covers` (Public) y `legal-pdfs` (Private).
- En **Authentication → Providers → Email**: dejá habilitado el proveedor **Email**.

### 1.4. Claves necesarias (Project Settings → API)
- **Project URL** → usar en `SUPABASE_URL` y `VITE_SUPABASE_URL`
- **anon public** key → usar en `VITE_SUPABASE_ANON_KEY`
- **service_role secret** key → usar en `SUPABASE_SERVICE_ROLE_KEY` *(solo en servidor; nunca en GitHub ni en variables `VITE_*`)*

---

## Paso 2: Subir el código a tu repositorio de GitHub

El archivo `.gitignore` ya protege tus secretos y datos locales (`node_modules/`, `dist/`, `.env*`, `data/`, `storage/`).

Desde la carpeta raíz del proyecto:

```bash
# 1. Confirmar que no aparezcan archivos .env ni data/ ni storage/
git status

# 2. Inicializar Git (si aún no está inicializado)
git init

# 3. Agregar los archivos del proyecto
git add .

# 4. Crear el commit inicial
git commit -m "Lex Romana: plataforma jurídica digital completa"

# 5. Conectar con tu repositorio vacío en GitHub (reemplazá TU_USUARIO y TU_REPO)
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git

# 6. Subir a GitHub
git push -u origin main
```

---

## Paso 3: Variables de entorno y despliegue en producción

En tu plataforma de hosting conectada a GitHub (Railway, Render, Fly.io o VPS Node.js 20+), configurá:

```env
SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_URL=https://TU-PROYECTO.supabase.co
VITE_SUPABASE_ANON_KEY=tu_clave_anon_public
SUPABASE_SERVICE_ROLE_KEY=tu_clave_service_role_secreta

SESSION_SECRET=cadena_aleatoria_larga_de_64_caracteres
SUPERADMIN_EMAIL=tu_correo_admin@tudominio.com
SUPERADMIN_PASSWORD=TuContrasenaSeguraDeAlMenos12Caracteres

# Opcional
YOUTUBE_API_KEY=tu_clave_youtube_data_api_v3
```

Comandos de producción:
- **Build:** `npm run build`
- **Start:** `npm run start`
- **Puerto:** `3000` (o `process.env.PORT`)

---

## Paso 4: Comprobar que todo quedó operativo

1. Abrí `/api/health` en tu navegador. Deberías ver `"databaseMode": "supabase"`, `"supabaseConfigured": true`, `"supabaseSchemaReady": true` y `"categoriesCount": 11`.
2. Entrá a `/admin` e iniciá sesión con `SUPERADMIN_EMAIL` / `SUPERADMIN_PASSWORD` (o reclamá la cuenta única si dejaste esas dos variables vacías).
3. En la pestaña **7. Configuración**, verificá que muestre **Supabase (PostgreSQL + Auth + Storage Privado)**.
4. Publicá tu primer resumen de libro jurídico con portada y PDF privado para verificar el lector integrado.
