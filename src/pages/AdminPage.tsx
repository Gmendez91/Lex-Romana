import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  PlusCircle,
  BookCopy,
  FolderTree,
  Users,
  BarChart3,
  Settings,
  LogOut,
  Shield,
  Trash2,
  Edit3,
  Globe,
  EyeOff,
  Menu,
  X,
  CheckCircle2,
  Database,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import type { Category, PlatformSettings, PublicationSummary, User } from '../types';
import { PublicationForm } from '../components/admin/PublicationForm';
import { RomanCrestIcon } from '../components/RomanOrnaments';

type AdminTab =
  | 'overview'
  | 'create'
  | 'manage'
  | 'categories'
  | 'users'
  | 'stats'
  | 'settings';

interface OverviewData {
  stats: {
    totalPublications: number;
    publishedCount: number;
    draftCount: number;
    totalUsers: number;
    totalReads: number;
    totalViews: number;
  };
  latestPublications: PublicationSummary[];
  drafts: PublicationSummary[];
  mostConsulted: PublicationSummary[];
  mostVisitedCategories: Category[];
  recentActivity: {
    id: string;
    event_type: string;
    created_at: string;
    publication_title: string;
    publication_slug: string;
    category_name: string | null;
    user_email: string | null;
  }[];
  systemStatus: {
    databaseMode: string;
    storageMode: string;
    supabaseConfigured: boolean;
    missingSupabaseVars: string[];
  };
}

export function AdminPage() {
  const {
    user,
    loading: authLoading,
    needsSuperadminClaim,
    login,
    claimSuperadmin,
    logout,
  } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Auth / Claim form states
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Dashboard data
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [publications, setPublications] = useState<PublicationSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [usersList, setUsersList] = useState<User[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({});
  const [toast, setToast] = useState<string | null>(null);

  // Manage filters & editing
  const [manageQuery, setManageQuery] = useState('');
  const [manageStatus, setManageStatus] = useState<'all' | 'published' | 'draft'>('all');
  const [editingPub, setEditingPub] = useState<PublicationSummary | null>(null);
  const [confirmDeletePub, setConfirmDeletePub] = useState<PublicationSummary | null>(null);

  // Category modal/form
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<Category | null>(null);
  const [catError, setCatError] = useState<string | null>(null);

  const isAdmin =
    user?.role === 'superadmin' || user?.role === 'secondary_admin';
  const isSuperadmin = user?.role === 'superadmin';

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [ov, pubs, cats, pubSettings] = await Promise.all([
        apiFetch<OverviewData>('/api/admin/overview'),
        apiFetch<{ items: PublicationSummary[] }>('/api/admin/publications'),
        apiFetch<{ categories: Category[] }>('/api/categories'),
        apiFetch<{ settings: PlatformSettings }>('/api/settings/public'),
      ]);
      setOverview(ov);
      setPublications(pubs.items);
      setCategories(cats.categories);
      setSettings(pubSettings.settings);

      if (isSuperadmin) {
        const uRes = await apiFetch<{ users: User[] }>('/api/admin/users');
        setUsersList(uRes.users);
      }
    } catch {
      // handled gracefully
    }
  }, [isAdmin, isSuperadmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  };

  // First-run Superadmin claim screen (when env vars aren't configured and 0 superadmins exist)
  if (!authLoading && needsSuperadminClaim) {
    return (
      <div className="min-h-screen bg-[#17251F] text-[#F5F1E8] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg bg-[#F5F1E8] text-[#17251F] border-2 border-[#C1A36A] p-8 space-y-6">
          <div className="text-center space-y-2">
            <RomanCrestIcon className="w-11 h-11 mx-auto" />
            <span className="block text-xs font-bold tracking-[0.2em] uppercase text-[#392322]">
              Configuración Inicial Única
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold">
              Reclamar Cuenta de Superadministrador
            </h1>
            <p className="text-sm text-[#524B44] leading-relaxed">
              Esta plataforma reserva un único superadministrador propietario. Creá ahora la
              credencial principal; una vez reclamada, este formulario quedará bloqueado de
              forma permanente.
            </p>
          </div>

          {authError && (
            <div className="p-3 bg-[#392322] text-[#F5F1E8] text-sm">{authError}</div>
          )}

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthError(null);
              setAuthSubmitting(true);
              try {
                await claimSuperadmin(authName || 'Superadministrador', authEmail, authPassword);
              } catch (err) {
                setAuthError(
                  err instanceof Error ? err.message : 'No se pudo reclamar la cuenta.'
                );
              } finally {
                setAuthSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                Nombre del propietario
              </label>
              <input
                type="text"
                required
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
                placeholder="Dr. Propietario"
                className="w-full px-3.5 py-2.5 border border-[#C1A36A] bg-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                Correo del superadministrador
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="admin@lexromana.org"
                className="w-full px-3.5 py-2.5 border border-[#C1A36A] bg-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                Contraseña (mínimo 10 caracteres)
              </label>
              <input
                type="password"
                required
                minLength={10}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Contraseña robusta"
                className="w-full px-3.5 py-2.5 border border-[#C1A36A] bg-white text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-[0.14em] hover:bg-[#392322]"
            >
              {authSubmitting
                ? 'Registrando Propietario...'
                : 'Crear Superadministrador Único'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Unauthenticated gate for /admin
  if (!authLoading && !user) {
    return (
      <div className="min-h-screen bg-[#17251F] text-[#F5F1E8] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-[#F5F1E8] text-[#17251F] border-2 border-[#C1A36A] p-8 space-y-6">
          <div className="text-center space-y-2">
            <Shield className="w-9 h-9 text-[#392322] mx-auto" />
            <h1 className="text-2xl font-bold">Panel Privado de Administración</h1>
            <p className="text-sm text-[#524B44]">
              Iniciá sesión con la cuenta del Superadministrador para gestionar la biblioteca.
            </p>
          </div>
          {authError && (
            <div className="p-3 bg-[#392322] text-[#F5F1E8] text-sm">{authError}</div>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthError(null);
              setAuthSubmitting(true);
              try {
                await login(authEmail, authPassword);
              } catch (err) {
                setAuthError(err instanceof Error ? err.message : 'Acceso denegado.');
              } finally {
                setAuthSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                Correo administrativo
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#C1A36A] bg-white text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                Contraseña
              </label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-[#C1A36A] bg-white text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-[0.14em] hover:bg-[#392322]"
            >
              {authSubmitting ? 'Verificando...' : 'Ingresar al Panel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Non-admin user blocked
  if (!authLoading && user && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#F5F1E8] text-[#17251F] flex items-center justify-center px-4">
        <div className="max-w-md p-8 bg-[#E9E0CF] border border-[#C1A36A] text-center space-y-4">
          <Shield className="w-10 h-10 text-[#392322] mx-auto" />
          <h1 className="text-2xl font-bold">Acceso Restringido</h1>
          <p className="text-sm text-[#524B44]">
            Tu cuenta ({user.email}) posee permisos de lector y no tiene acceso al panel
            administrativo.
          </p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider"
          >
            Volver a la Biblioteca
          </Link>
        </div>
      </div>
    );
  }

  const filteredPublications = publications.filter((p) => {
    if (manageStatus !== 'all' && p.status !== manageStatus) return false;
    if (manageQuery.trim()) {
      const q = manageQuery.toLowerCase();
      return (
        p.title.toLowerCase().includes(q) ||
        p.author.toLowerCase().includes(q) ||
        p.category_name.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleTogglePubStatus = async (pub: PublicationSummary) => {
    const nextStatus = pub.status === 'published' ? 'draft' : 'published';
    await apiFetch(`/api/admin/publications/${encodeURIComponent(pub.id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    showNotice(
      nextStatus === 'published'
        ? `“${pub.title}” publicada en el catálogo.`
        : `“${pub.title}” despublicada (movida a borrador).`
    );
    await loadAdminData();
  };

  const handleDeletePublication = async () => {
    if (!confirmDeletePub) return;
    await apiFetch(`/api/admin/publications/${encodeURIComponent(confirmDeletePub.id)}`, {
      method: 'DELETE',
    });
    showNotice(`Publicación “${confirmDeletePub.title}” eliminada.`);
    setConfirmDeletePub(null);
    await loadAdminData();
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError(null);
    try {
      if (editingCat) {
        await apiFetch(`/api/admin/categories/${encodeURIComponent(editingCat.id)}`, {
          method: 'PUT',
          body: JSON.stringify({ name: catName, description: catDesc }),
        });
        showNotice('Categoría actualizada.');
      } else {
        await apiFetch('/api/admin/categories', {
          method: 'POST',
          body: JSON.stringify({ name: catName, description: catDesc }),
        });
        showNotice('Nueva categoría creada.');
      }
      setCatName('');
      setCatDesc('');
      setEditingCat(null);
      await loadAdminData();
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Error al guardar categoría.');
    }
  };

  const handleDeleteCategory = async () => {
    if (!confirmDeleteCat) return;
    setCatError(null);
    try {
      await apiFetch(`/api/admin/categories/${encodeURIComponent(confirmDeleteCat.id)}`, {
        method: 'DELETE',
      });
      showNotice(`Categoría “${confirmDeleteCat.name}” eliminada.`);
      setConfirmDeleteCat(null);
      await loadAdminData();
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'No se pudo eliminar.');
      setConfirmDeleteCat(null);
    }
  };

  const menuItems: { id: AdminTab; label: string; icon: React.ReactNode; superOnly?: boolean }[] = [
    { id: 'overview', label: '1. Inicio', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'create', label: '2. Agregar publicación', icon: <PlusCircle className="w-4 h-4" /> },
    { id: 'manage', label: '3. Administrar publicaciones', icon: <BookCopy className="w-4 h-4" /> },
    { id: 'categories', label: '4. Categorías', icon: <FolderTree className="w-4 h-4" /> },
    { id: 'users', label: '5. Usuarios', icon: <Users className="w-4 h-4" />, superOnly: true },
    { id: 'stats', label: '6. Estadísticas', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'settings', label: '7. Configuración', icon: <Settings className="w-4 h-4" />, superOnly: true },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#F5F1E8] text-[#17251F] flex flex-col lg:flex-row">
      {/* Mobile Admin Topbar */}
      <div className="lg:hidden bg-[#17251F] text-[#F5F1E8] px-4 py-3 flex items-center justify-between border-b border-[#C1A36A]/45">
        <div className="flex items-center gap-2">
          <RomanCrestIcon className="w-6 h-6" />
          <span className="text-sm font-bold uppercase tracking-widest">
            Administración
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileNavOpen((v) => !v)}
          aria-label="Menú administrativo"
          className="p-2 text-[#C1A36A]"
        >
          {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          mobileNavOpen ? 'block' : 'hidden'
        } lg:block w-full lg:w-72 bg-[#17251F] text-[#F5F1E8] border-r border-[#C1A36A]/40 shrink-0 flex flex-col`}
      >
        <div className="p-6 border-b border-[#C1A36A]/30 hidden lg:block">
          <Link to="/" className="flex items-center gap-2.5 text-[#F5F1E8]">
            <RomanCrestIcon className="w-7 h-7" />
            <span className="text-base font-bold tracking-[0.15em] uppercase">
              LEX ROMANA
            </span>
          </Link>
          <p className="mt-2 text-xs text-[#C1A36A] uppercase tracking-wider">
            {isSuperadmin ? 'Superadministrador Único' : 'Administrador Secundario'}
          </p>
          <p className="text-xs text-[#E9E0CF]/70 truncate mt-0.5">{user?.email}</p>
        </div>

        <nav className="p-4 space-y-1 flex-1">
          {menuItems.map((item) => {
            if (item.superOnly && !isSuperadmin) return null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'create') setEditingPub(null);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-4 py-3 text-left text-sm transition-colors ${
                  activeTab === item.id
                    ? 'bg-[#C1A36A] text-[#17251F] font-bold'
                    : 'text-[#E9E0CF] hover:bg-[#F5F1E8]/10'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center gap-3 px-4 py-3 text-left text-sm text-[#E9E0CF] hover:bg-[#392322] transition-colors mt-4 border-t border-[#C1A36A]/20 pt-4"
          >
            <LogOut className="w-4 h-4 text-[#C1A36A]" />
            <span>8. Cerrar sesión</span>
          </button>
        </nav>

        <div className="p-4 border-t border-[#C1A36A]/25 text-xs">
          <Link
            to="/"
            className="block text-center py-2 border border-[#C1A36A]/50 text-[#C1A36A] hover:bg-[#C1A36A] hover:text-[#17251F] uppercase tracking-wider font-bold"
          >
            Ver Biblioteca Pública
          </Link>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-8 lg:p-10 max-w-6xl w-full mx-auto space-y-8">
        {toast && (
          <div className="p-4 bg-[#17251F] text-[#F5F1E8] border border-[#C1A36A] flex items-center gap-2.5 text-sm">
            <CheckCircle2 className="w-4 h-4 text-[#C1A36A] shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* 1. INICIO */}
        {activeTab === 'overview' && overview && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C1A36A]/40 pb-4">
              <div>
                <h1 className="text-3xl font-bold text-[#17251F]">Panel de Control</h1>
                <p className="text-sm text-[#524B44]">
                  Métricas reales en tiempo real de la biblioteca jurídica.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingPub(null);
                  setActiveTab('create');
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322]"
              >
                <PlusCircle className="w-4 h-4 text-[#C1A36A]" />
                Nuevo Resumen
              </button>
            </div>

            {/* KPIs reales */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div className="p-6 bg-[#E9E0CF]/75 border border-[#C1A36A]/45">
                <p className="text-xs font-bold uppercase tracking-wider text-[#392322]">
                  Total de Publicaciones
                </p>
                <p className="mt-2 text-4xl font-bold tabular-nums text-[#17251F]">
                  {overview.stats.totalPublications}
                </p>
                <p className="mt-1 text-xs text-[#524B44] tabular-nums">
                  {overview.stats.publishedCount} publicadas · {overview.stats.draftCount}{' '}
                  borradores
                </p>
              </div>

              <div className="p-6 bg-[#E9E0CF]/75 border border-[#C1A36A]/45">
                <p className="text-xs font-bold uppercase tracking-wider text-[#392322]">
                  Total de Usuarios
                </p>
                <p className="mt-2 text-4xl font-bold tabular-nums text-[#17251F]">
                  {overview.stats.totalUsers}
                </p>
                <p className="mt-1 text-xs text-[#524B44]">Cuentas registradas</p>
              </div>

              <div className="p-6 bg-[#E9E0CF]/75 border border-[#C1A36A]/45">
                <p className="text-xs font-bold uppercase tracking-wider text-[#392322]">
                  Total de Lecturas
                </p>
                <p className="mt-2 text-4xl font-bold tabular-nums text-[#17251F]">
                  {overview.stats.totalReads}
                </p>
                <p className="mt-1 text-xs text-[#524B44] tabular-nums">
                  {overview.stats.totalViews} vistas de ficha
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Últimas publicaciones */}
              <div className="p-6 bg-[#E9E0CF]/45 border border-[#C1A36A]/40 space-y-4">
                <h2 className="text-lg font-bold border-b border-[#C1A36A]/30 pb-2">
                  Últimas Publicaciones
                </h2>
                {overview.latestPublications.length > 0 ? (
                  <ul className="divide-y divide-[#C1A36A]/25 text-sm">
                    {overview.latestPublications.map((p) => (
                      <li key={p.id} className="py-2.5 flex justify-between gap-3">
                        <div>
                          <p className="font-bold">{p.title}</p>
                          <p className="text-xs text-[#524B44]">
                            {p.author} · {p.category_name}
                          </p>
                        </div>
                        <span className="text-xs uppercase font-bold text-[#392322] shrink-0">
                          {p.status === 'published' ? 'Publicado' : 'Borrador'}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#524B44]">Sin publicaciones registradas aún.</p>
                )}
              </div>

              {/* Borradores */}
              <div className="p-6 bg-[#E9E0CF]/45 border border-[#C1A36A]/40 space-y-4">
                <h2 className="text-lg font-bold border-b border-[#C1A36A]/30 pb-2">
                  Borradores Pendientes
                </h2>
                {overview.drafts.length > 0 ? (
                  <ul className="divide-y divide-[#C1A36A]/25 text-sm">
                    {overview.drafts.map((p) => (
                      <li key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-bold">{p.title}</p>
                          <p className="text-xs text-[#524B44]">{p.author}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPub(p);
                            setActiveTab('create');
                          }}
                          className="text-xs font-bold uppercase text-[#392322] underline"
                        >
                          Editar
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#524B44]">No hay borradores pendientes.</p>
                )}
              </div>
            </div>

            {/* Resúmenes más consultados */}
            <div className="p-6 bg-[#E9E0CF]/45 border border-[#C1A36A]/40 space-y-4">
              <h2 className="text-lg font-bold border-b border-[#C1A36A]/30 pb-2">
                Resúmenes Más Consultados
              </h2>
              {overview.mostConsulted.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-[#C1A36A]/40 text-xs uppercase text-[#392322]">
                        <th className="py-2 pr-4">Título</th>
                        <th className="py-2 pr-4">Categoría</th>
                        <th className="py-2 text-right">Lecturas PDF</th>
                        <th className="py-2 text-right pl-4">Vistas</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#C1A36A]/20">
                      {overview.mostConsulted.map((p) => (
                        <tr key={p.id}>
                          <td className="py-2.5 pr-4 font-bold">{p.title}</td>
                          <td className="py-2.5 pr-4 text-[#524B44]">{p.category_name}</td>
                          <td className="py-2.5 text-right tabular-nums">{p.reads_count}</td>
                          <td className="py-2.5 text-right pl-4 tabular-nums">
                            {p.views_count}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-[#524B44]">
                  Aún no hay consultas registradas sobre resúmenes publicados.
                </p>
              )}
            </div>
          </div>
        )}

        {/* 2. AGREGAR / EDITAR PUBLICACIÓN */}
        {activeTab === 'create' && (
          <PublicationForm
            categories={categories}
            editingPublication={editingPub}
            onCancelEdit={() => {
              setEditingPub(null);
              setActiveTab('manage');
            }}
            onSuccess={async (_saved, message) => {
              setEditingPub(null);
              showNotice(message);
              await loadAdminData();
              setActiveTab('manage');
            }}
          />
        )}

        {/* 3. ADMINISTRAR PUBLICACIONES */}
        {activeTab === 'manage' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C1A36A]/40 pb-4">
              <h1 className="text-2xl font-bold">Administrar Publicaciones</h1>
              <button
                type="button"
                onClick={() => {
                  setEditingPub(null);
                  setActiveTab('create');
                }}
                className="px-4 py-2 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider"
              >
                + Agregar Publicación
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="search"
                value={manageQuery}
                onChange={(e) => setManageQuery(e.target.value)}
                placeholder="Filtrar por título, autor o categoría..."
                className="flex-1 px-3.5 py-2.5 bg-[#E9E0CF]/50 border border-[#C1A36A]/60 text-sm"
              />
              <select
                value={manageStatus}
                onChange={(e) =>
                  setManageStatus(e.target.value as 'all' | 'published' | 'draft')
                }
                className="px-3.5 py-2.5 bg-[#E9E0CF]/50 border border-[#C1A36A]/60 text-sm"
              >
                <option value="all">Todos los estados</option>
                <option value="published">Publicados</option>
                <option value="draft">Borradores</option>
              </select>
            </div>

            {filteredPublications.length === 0 ? (
              <div className="p-8 bg-[#E9E0CF]/45 border border-[#C1A36A]/40 text-sm text-[#524B44]">
                No hay publicaciones que coincidan con el filtro actual.
              </div>
            ) : (
              <div className="divide-y divide-[#C1A36A]/35 border border-[#C1A36A]/45 bg-[#E9E0CF]/35">
                {filteredPublications.map((pub) => (
                  <div
                    key={pub.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#392322] font-bold uppercase">
                        <span>{pub.status === 'published' ? 'Publicado' : 'Borrador'}</span>
                        <span>·</span>
                        <span>{pub.category_name}</span>
                        <span>·</span>
                        <span>
                          {pub.access_level === 'authenticated'
                            ? 'Solo usuarios'
                            : 'Acceso libre'}
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-[#17251F]">{pub.title}</h3>
                      <p className="text-xs text-[#524B44]">
                        {pub.author} · PDF: {pub.has_pdf ? 'Adjunto' : 'Sin PDF'} ·{' '}
                        <span className="tabular-nums">
                          {pub.reads_count} lecturas / {pub.views_count} vistas
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPub(pub);
                          setActiveTab('create');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#17251F] text-xs font-bold uppercase hover:bg-[#17251F] hover:text-[#F5F1E8]"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTogglePubStatus(pub)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 border border-[#C1A36A] text-xs font-bold uppercase hover:bg-[#C1A36A]/25"
                      >
                        {pub.status === 'published' ? (
                          <>
                            <EyeOff className="w-3.5 h-3.5" />
                            Despublicar
                          </>
                        ) : (
                          <>
                            <Globe className="w-3.5 h-3.5" />
                            Publicar
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeletePub(pub)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#392322] text-[#F5F1E8] text-xs font-bold uppercase hover:opacity-90"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Eliminar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. CATEGORÍAS */}
        {activeTab === 'categories' && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold border-b border-[#C1A36A]/40 pb-4">
              Gestión de Categorías Jurídicas
            </h1>

            {catError && (
              <div className="p-3.5 bg-[#392322] text-[#F5F1E8] text-sm">{catError}</div>
            )}

            <form
              onSubmit={handleSaveCategory}
              className="p-5 bg-[#E9E0CF]/65 border border-[#C1A36A]/45 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
            >
              <div className="md:col-span-4">
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                  Nombre de la categoría
                </label>
                <input
                  type="text"
                  required
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="Ej.: Derecho Tributario"
                  className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
                />
              </div>
              <div className="md:col-span-5">
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                  Descripción
                </label>
                <input
                  type="text"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Alcance temático de la rama..."
                  className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
                />
              </div>
              <div className="md:col-span-3 flex gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider"
                >
                  {editingCat ? 'Guardar' : 'Crear Categoría'}
                </button>
                {editingCat && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(null);
                      setCatName('');
                      setCatDesc('');
                    }}
                    className="px-3 py-2.5 border border-[#392322] text-xs font-bold uppercase"
                  >
                    Cancelar
                  </button>
                )}
              </div>
            </form>

            <div className="divide-y divide-[#C1A36A]/35 border border-[#C1A36A]/45 bg-[#E9E0CF]/35">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-bold text-base">{cat.name}</p>
                    <p className="text-xs text-[#524B44]">
                      {cat.description} ·{' '}
                      <span className="tabular-nums">
                        {cat.publication_count || 0} publicaciones
                      </span>
                    </p>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(cat);
                        setCatName(cat.name);
                        setCatDesc(cat.description);
                      }}
                      className="px-3 py-1.5 border border-[#17251F] text-xs font-bold uppercase"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCat(cat)}
                      className="px-3 py-1.5 bg-[#392322] text-[#F5F1E8] text-xs font-bold uppercase"
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. USUARIOS (Solo Superadministrador) */}
        {activeTab === 'users' && isSuperadmin && (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold border-b border-[#C1A36A]/40 pb-4">
                Gestión de Usuarios y Permisos
              </h1>
              <p className="mt-2 text-xs text-[#524B44]">
                Solo el Superadministrador único puede habilitar administradores secundarios o
                suspender cuentas. Los usuarios registrados nunca pueden autoasignarse permisos.
              </p>
            </div>

            <div className="overflow-x-auto border border-[#C1A36A]/45 bg-[#E9E0CF]/35">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-[#C1A36A]/45 bg-[#17251F] text-[#F5F1E8] text-xs uppercase">
                    <th className="p-3.5">Usuario</th>
                    <th className="p-3.5">Rol</th>
                    <th className="p-3.5 text-right">Lecturas</th>
                    <th className="p-3.5">Estado</th>
                    <th className="p-3.5 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C1A36A]/25">
                  {usersList.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3.5">
                        <p className="font-bold">{u.full_name}</p>
                        <p className="text-xs text-[#524B44]">{u.email}</p>
                      </td>
                      <td className="p-3.5 text-xs font-bold uppercase text-[#392322]">
                        {u.role === 'superadmin'
                          ? 'Superadministrador Único'
                          : u.role === 'secondary_admin'
                            ? 'Administrador Secundario'
                            : 'Lector'}
                      </td>
                      <td className="p-3.5 text-right tabular-nums">
                        {u.books_read_count || 0}
                      </td>
                      <td className="p-3.5 text-xs">
                        {u.is_active ? 'Activa' : 'Suspendida'}
                      </td>
                      <td className="p-3.5 text-right">
                        {u.role === 'superadmin' ? (
                          <span className="text-xs text-[#524B44] italic">Propietario protegido</span>
                        ) : (
                          <div className="inline-flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                const nextRole =
                                  u.role === 'secondary_admin' ? 'user' : 'secondary_admin';
                                await apiFetch(
                                  `/api/admin/users/${encodeURIComponent(u.id)}/role`,
                                  {
                                    method: 'PATCH',
                                    body: JSON.stringify({ role: nextRole }),
                                  }
                                );
                                showNotice('Rol actualizado.');
                                await loadAdminData();
                              }}
                              className="px-2.5 py-1 border border-[#17251F] text-xs font-bold uppercase"
                            >
                              {u.role === 'secondary_admin'
                                ? 'Quitar Admin'
                                : 'Hacer Admin Secundario'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(
                                  `/api/admin/users/${encodeURIComponent(u.id)}/status`,
                                  {
                                    method: 'PATCH',
                                    body: JSON.stringify({ is_active: !u.is_active }),
                                  }
                                );
                                showNotice('Estado de cuenta actualizado.');
                                await loadAdminData();
                              }}
                              className="px-2.5 py-1 bg-[#392322] text-[#F5F1E8] text-xs font-bold uppercase"
                            >
                              {u.is_active ? 'Suspender' : 'Reactivar'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 6. ESTADÍSTICAS */}
        {activeTab === 'stats' && overview && (
          <div className="space-y-8">
            <h1 className="text-2xl font-bold border-b border-[#C1A36A]/40 pb-4">
              Estadísticas Reales de Lectura y Consultas
            </h1>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-6 bg-[#E9E0CF]/50 border border-[#C1A36A]/45 space-y-4">
                <h2 className="text-lg font-bold">Categorías Más Visitadas</h2>
                <div className="space-y-3">
                  {overview.mostVisitedCategories.map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between text-sm border-b border-[#C1A36A]/20 pb-2"
                    >
                      <span>{cat.name}</span>
                      <span className="tabular-nums font-bold text-[#392322]">
                        {cat.visits_count} visitas · {cat.publication_count || 0} obras
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-6 bg-[#E9E0CF]/50 border border-[#C1A36A]/45 space-y-4">
                <h2 className="text-lg font-bold">Actividad Reciente Real</h2>
                {overview.recentActivity.length > 0 ? (
                  <ul className="space-y-2.5 text-xs">
                    {overview.recentActivity.map((ev) => (
                      <li
                        key={ev.id}
                        className="border-b border-[#C1A36A]/20 pb-2 flex justify-between gap-2"
                      >
                        <span>
                          <strong>
                            {ev.event_type === 'pdf_open' ? 'Lectura PDF' : 'Vista de ficha'}
                          </strong>
                          : {ev.publication_title}
                        </span>
                        <span className="text-[#524B44] tabular-nums shrink-0">
                          {new Date(ev.created_at).toLocaleString('es-AR')}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#524B44]">
                    Todavía no se registraron eventos de lectura.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 7. CONFIGURACIÓN Y CONEXIÓN SUPABASE */}
        {activeTab === 'settings' && isSuperadmin && (
          <div className="space-y-8">
            <h1 className="text-2xl font-bold border-b border-[#C1A36A]/40 pb-4">
              Configuración Institucional y Almacenamiento
            </h1>

            {overview && (
              <div className="p-6 bg-[#17251F] text-[#F5F1E8] border border-[#C1A36A] space-y-3">
                <div className="flex items-center gap-2.5 text-[#C1A36A]">
                  <Database className="w-5 h-5" />
                  <h2 className="text-lg font-bold">Estado de Base de Datos y Storage</h2>
                </div>
                <p className="text-sm text-[#E9E0CF]">
                  Motor activo:{' '}
                  <strong>
                    {overview.systemStatus.supabaseConfigured
                      ? 'Supabase (PostgreSQL + Auth + Storage Privado)'
                      : 'Base de Datos Persistente SQLite Local + Almacenamiento Privado en Servidor'}
                  </strong>
                </p>
                {!overview.systemStatus.supabaseConfigured && (
                  <div className="p-4 bg-[#392322] border border-[#C1A36A]/45 text-xs space-y-2">
                    <p className="font-bold text-[#C1A36A]">
                      Variables pendientes para activar Supabase externo en producción:
                    </p>
                    <ul className="list-disc pl-5 space-y-1 text-[#E9E0CF]">
                      {overview.systemStatus.missingSupabaseVars.map((v) => (
                        <li key={v}>{v}</li>
                      ))}
                    </ul>
                    <p className="text-[#E9E0CF]/80">
                      El esquema SQL completo con Row Level Security y buckets privados se
                      encuentra listo en <code>supabase/migrations/001_initial_schema.sql</code>.
                    </p>
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/settings', {
                  method: 'PUT',
                  body: JSON.stringify(settings),
                });
                showNotice('Configuración institucional guardada.');
              }}
              className="p-6 bg-[#E9E0CF]/60 border border-[#C1A36A]/45 space-y-4"
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">
                    Nombre de la biblioteca
                  </label>
                  <input
                    type="text"
                    value={settings.library_name || ''}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, library_name: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase mb-1">
                    Correo de contacto institucional
                  </label>
                  <input
                    type="email"
                    value={settings.contact_email || ''}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, contact_email: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase mb-1">
                  Frase principal de portada
                </label>
                <input
                  type="text"
                  value={settings.hero_headline || ''}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, hero_headline: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase mb-1">
                  Subtítulo de portada
                </label>
                <input
                  type="text"
                  value={settings.hero_subheadline || ''}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, hero_subheadline: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase mb-1">
                  Presentación institucional
                </label>
                <textarea
                  rows={3}
                  value={settings.institutional_text || ''}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, institutional_text: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
                />
              </div>

              <button
                type="submit"
                className="px-6 py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322]"
              >
                Guardar Configuración
              </button>
            </form>
          </div>
        )}
      </main>

      {/* Confirmación antes de eliminar publicación */}
      {confirmDeletePub && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#F5F1E8] border-2 border-[#C1A36A] p-6 space-y-4">
            <h3 className="text-xl font-bold text-[#17251F]">Confirmar Eliminación</h3>
            <p className="text-sm text-[#524B44]">
              ¿Estás seguro de eliminar permanentemente el resumen{' '}
              <strong>“{confirmDeletePub.title}”</strong> junto con su portada y archivo PDF
              privado?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeletePub(null)}
                className="px-4 py-2 border border-[#17251F] text-xs font-bold uppercase"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeletePublication()}
                className="px-4 py-2 bg-[#392322] text-[#F5F1E8] text-xs font-bold uppercase"
              >
                Eliminar Definitivamente
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmación antes de eliminar categoría */}
      {confirmDeleteCat && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#F5F1E8] border-2 border-[#C1A36A] p-6 space-y-4">
            <h3 className="text-xl font-bold text-[#17251F]">Confirmar Eliminación</h3>
            <p className="text-sm text-[#524B44]">
              ¿Confirmás eliminar la categoría <strong>“{confirmDeleteCat.name}”</strong>?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteCat(null)}
                className="px-4 py-2 border border-[#17251F] text-xs font-bold uppercase"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteCategory()}
                className="px-4 py-2 bg-[#392322] text-[#F5F1E8] text-xs font-bold uppercase"
              >
                Eliminar Categoría
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
