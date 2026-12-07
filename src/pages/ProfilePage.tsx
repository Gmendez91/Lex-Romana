import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, Clock, Heart, LogOut, Shield, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import type { PublicationSummary, ReadingHistoryItem } from '../types';
import { BookCard } from '../components/BookCard';
import { Footer } from '../components/Footer';

interface ProfileResponse {
  favorites: PublicationSummary[];
  history: ReadingHistoryItem[];
}

export function ProfilePage() {
  const { user, loading: authLoading, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fullName, setFullName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/acceso', { replace: true });
    }
  }, [authLoading, user, navigate]);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name);
    apiFetch<ProfileResponse>('/api/user/profile')
      .then((res) => setData(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    setMessage(null);
    try {
      await apiFetch('/api/user/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName }),
      });
      await refreshUser();
      setMessage('Perfil actualizado correctamente.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setSavingName(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen bg-[#F5F1E8] flex items-center justify-center p-8 text-sm">
        Verificando sesión...
      </div>
    );
  }

  const isAdmin = user.role === 'superadmin' || user.role === 'secondary_admin';

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F1E8] text-[#17251F]">
      <section className="bg-[#17251F] text-[#F5F1E8] border-b border-[#C1A36A]/45 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#C1A36A]">
              Cuenta Personal de Lector
            </span>
            <h1 className="mt-2 text-3xl sm:text-4xl font-bold">{user.full_name}</h1>
            <p className="mt-1 text-sm text-[#E9E0CF]/80">{user.email}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C1A36A] text-[#17251F] text-xs font-bold uppercase tracking-wider hover:bg-[#E9E0CF]"
              >
                <Shield className="w-4 h-4" />
                Ir al Panel Admin
              </Link>
            )}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#C1A36A]/70 text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322]"
            >
              <LogOut className="w-4 h-4" />
              Cerrar Sesión
            </button>
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
        {/* Datos del perfil */}
        <section className="bg-[#E9E0CF]/70 border border-[#C1A36A]/45 p-6 max-w-xl">
          <div className="flex items-center gap-2 text-[#392322] mb-4">
            <UserCheck className="w-4 h-4" />
            <h2 className="text-lg font-bold">Datos Personales</h2>
          </div>
          <form onSubmit={handleSaveName} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              aria-label="Nombre completo"
              className="flex-1 px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm"
            />
            <button
              type="submit"
              disabled={savingName}
              className="px-5 py-2.5 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322]"
            >
              {savingName ? 'Guardando...' : 'Guardar Nombre'}
            </button>
          </form>
          {message && <p className="mt-2.5 text-xs text-[#392322] font-bold">{message}</p>}
        </section>

        {/* Favoritos */}
        <section>
          <div className="flex items-center gap-2.5 border-b border-[#C1A36A]/35 pb-3 mb-6">
            <Heart className="w-5 h-5 text-[#392322]" />
            <h2 className="text-2xl font-bold">Resúmenes Favoritos</h2>
          </div>

          {loading ? (
            <p className="text-sm text-[#524B44]">Cargando favoritos...</p>
          ) : data && data.favorites.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.favorites.map((item) => (
                <BookCard key={item.id} item={item} />
              ))}
            </div>
          ) : (
            <div className="p-6 bg-[#E9E0CF]/50 border border-[#C1A36A]/35 text-sm text-[#524B44]">
              Todavía no guardaste ningún resumen en favoritos. Explorá el{' '}
              <Link to="/catalogo" className="font-bold text-[#392322] underline">
                catálogo digital
              </Link>{' '}
              para añadir tus lecturas de referencia.
            </div>
          )}
        </section>

        {/* Historial de lectura */}
        <section>
          <div className="flex items-center gap-2.5 border-b border-[#C1A36A]/35 pb-3 mb-6">
            <Clock className="w-5 h-5 text-[#392322]" />
            <h2 className="text-2xl font-bold">Historial de Lectura</h2>
          </div>

          {loading ? (
            <p className="text-sm text-[#524B44]">Cargando historial...</p>
          ) : data && data.history.length > 0 ? (
            <div className="divide-y divide-[#C1A36A]/30 border border-[#C1A36A]/45 bg-[#E9E0CF]/40">
              {data.history.map((item) => (
                <div
                  key={item.id}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <BookOpen className="w-5 h-5 text-[#392322] mt-0.5 shrink-0" />
                    <div>
                      <Link
                        to={`/libro/${item.slug}`}
                        className="text-base font-bold text-[#17251F] hover:text-[#392322]"
                      >
                        {item.title}
                      </Link>
                      <p className="text-xs text-[#524B44] mt-0.5">
                        {item.author} · {item.category_name} · Página{' '}
                        <span className="tabular-nums">{item.last_page}</span> · Última
                        consulta{' '}
                        <span className="tabular-nums">
                          {new Date(item.last_read_at).toLocaleDateString('es-AR')}
                        </span>
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/libro/${item.slug}`}
                    className="px-4 py-2 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322] self-start sm:self-center shrink-0"
                  >
                    Continuar lectura
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-6 bg-[#E9E0CF]/50 border border-[#C1A36A]/35 text-sm text-[#524B44]">
              Tu historial de lectura se registrará automáticamente al consultar documentos en el
              lector PDF integrado.
            </div>
          )}
        </section>
      </main>
      <Footer />
    </div>
  );
}
