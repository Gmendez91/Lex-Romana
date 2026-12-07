import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { Search, SlidersHorizontal, BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Category, PublicationSummary } from '../types';
import { BookCard } from '../components/BookCard';
import { Footer } from '../components/Footer';

interface CatalogResponse {
  items: PublicationSummary[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export function CatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [categories, setCategories] = useState<Category[]>([]);
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const qParam = searchParams.get('q') || '';
  const categoryParam = searchParams.get('categoria') || '';
  const sortParam = searchParams.get('sort') || 'recent';
  const pageParam = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);

  const [searchInput, setSearchInput] = useState(qParam);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  useEffect(() => {
    apiFetch<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const qs = new URLSearchParams();
    if (qParam) qs.set('q', qParam);
    if (categoryParam) qs.set('category', categoryParam);
    if (sortParam) qs.set('sort', sortParam);
    qs.set('page', String(pageParam));
    qs.set('limit', '12');

    apiFetch<CatalogResponse>(`/api/publications?${qs.toString()}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Error al cargar el catálogo.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [qParam, categoryParam, sortParam, pageParam]);

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [k, v] of Object.entries(updates)) {
      if (!v) next.delete(k);
      else next.set(k, v);
    }
    if (!('page' in updates)) {
      next.delete('page');
    }
    setSearchParams(next);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ q: searchInput.trim() || null });
  };

  const activeCategory = categories.find((c) => c.slug === categoryParam);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F1E8] text-[#17251F]">
      {/* Banner superior */}
      <section className="bg-[#17251F] text-[#F5F1E8] border-b border-[#C1A36A]/45 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#C1A36A]">
            Biblioteca Jurídica Digital
          </span>
          <h1 className="mt-2 text-3xl sm:text-4xl font-bold">
            {activeCategory ? activeCategory.name : 'Catálogo de Resúmenes Jurídicos'}
          </h1>
          <p className="mt-3 text-base text-[#E9E0CF]/85 max-w-2xl">
            {activeCategory?.description ||
              'Explorá resúmenes académicos de obras de abogacía clasificados por rama del Derecho.'}
          </p>
        </div>
      </section>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {/* Buscador y Orden */}
        <div className="bg-[#E9E0CF]/75 border border-[#C1A36A]/45 p-5 space-y-5">
          <div className="flex flex-col md:flex-row gap-4">
            <form onSubmit={handleSearchSubmit} className="flex-1 flex gap-2" role="search">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[#524B44] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Buscar por título, autor, materia o palabra clave..."
                  aria-label="Buscar en el catálogo"
                  className="w-full bg-[#F5F1E8] border border-[#C1A36A]/60 text-[#17251F] pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-[#17251F]"
                />
              </div>
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322] transition-colors shrink-0"
              >
                Buscar
              </button>
            </form>

            <div className="flex items-center gap-2.5 shrink-0">
              <SlidersHorizontal className="w-4 h-4 text-[#392322]" aria-hidden="true" />
              <label htmlFor="sort-select" className="text-xs font-bold uppercase tracking-wider">
                Orden:
              </label>
              <select
                id="sort-select"
                value={sortParam}
                onChange={(e) => updateParams({ sort: e.target.value })}
                className="bg-[#F5F1E8] border border-[#C1A36A]/60 text-[#17251F] px-3 py-2.5 text-sm focus:outline-none focus:border-[#17251F]"
              >
                <option value="recent">Más recientes</option>
                <option value="most_consulted">Más consultados</option>
                <option value="alphabetical">Orden alfabético (A–Z)</option>
              </select>
            </div>
          </div>

          {/* Categorías */}
          <div id="categorias" className="pt-4 border-t border-[#C1A36A]/30">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#392322] mb-3">
              Filtrar por categoría jurídica
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => updateParams({ categoria: null })}
                className={`px-3.5 py-2 text-xs font-bold uppercase tracking-wider border transition-colors whitespace-nowrap ${
                  !categoryParam
                    ? 'bg-[#17251F] text-[#F5F1E8] border-[#17251F]'
                    : 'bg-[#F5F1E8] text-[#17251F] border-[#C1A36A]/50 hover:border-[#17251F]'
                }`}
              >
                Todas las ramas
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => updateParams({ categoria: cat.slug })}
                  className={`px-3.5 py-2 text-xs font-bold uppercase tracking-wider border transition-colors whitespace-nowrap ${
                    categoryParam === cat.slug
                      ? 'bg-[#17251F] text-[#F5F1E8] border-[#17251F]'
                      : 'bg-[#F5F1E8] text-[#17251F] border-[#C1A36A]/50 hover:border-[#17251F]'
                  }`}
                >
                  {cat.name}
                  {typeof cat.publication_count === 'number' && (
                    <span className="ml-1.5 opacity-75 tabular-nums">
                      ({cat.publication_count})
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Resumen de resultados */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-b border-[#C1A36A]/30 pb-3">
          <p className="text-sm text-[#524B44] tabular-nums">
            {loading
              ? 'Consultando archivo jurídico...'
              : `${data?.total || 0} ${
                  data?.total === 1 ? 'resumen encontrado' : 'resúmenes encontrados'
                }`}
            {qParam && ` para “${qParam}”`}
          </p>
          {(qParam || categoryParam) && (
            <button
              type="button"
              onClick={() => setSearchParams(new URLSearchParams())}
              className="text-xs font-bold uppercase tracking-wider text-[#392322] underline hover:text-[#17251F]"
            >
              Limpiar filtros
            </button>
          )}
        </div>

        {error && (
          <div className="mt-6 p-4 bg-[#392322] text-[#F5F1E8] text-sm">{error}</div>
        )}

        {/* Grilla de resultados */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-96 bg-[#E9E0CF]/60 border border-[#C1A36A]/25 animate-pulse"
              />
            ))}
          </div>
        ) : data && data.items.length > 0 ? (
          <>
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {data.items.map((item) => (
                <BookCard key={item.id} item={item} />
              ))}
            </div>

            {/* Paginación */}
            {data.totalPages > 1 && (
              <nav
                aria-label="Paginación del catálogo"
                className="mt-12 flex items-center justify-center gap-2"
              >
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => updateParams({ page: String(data.page - 1) })}
                  className="inline-flex items-center gap-1 px-4 py-2 border border-[#C1A36A]/60 text-xs font-bold uppercase tracking-wider disabled:opacity-40 hover:bg-[#17251F] hover:text-[#F5F1E8] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Anterior
                </button>
                <span className="px-4 py-2 text-sm tabular-nums text-[#17251F]">
                  Página {data.page} de {data.totalPages}
                </span>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages}
                  onClick={() => updateParams({ page: String(data.page + 1) })}
                  className="inline-flex items-center gap-1 px-4 py-2 border border-[#C1A36A]/60 text-xs font-bold uppercase tracking-wider disabled:opacity-40 hover:bg-[#17251F] hover:text-[#F5F1E8] transition-colors"
                >
                  Siguiente
                  <ChevronRight className="w-4 h-4" />
                </button>
              </nav>
            )}
          </>
        ) : (
          <div className="mt-10 p-10 bg-[#E9E0CF]/55 border border-[#C1A36A]/40 text-center space-y-4">
            <BookOpen className="w-9 h-9 text-[#392322] mx-auto" strokeWidth={1.4} />
            <h2 className="text-xl font-bold text-[#17251F]">
              No hay resúmenes publicados para esta búsqueda
            </h2>
            <p className="text-sm text-[#524B44] max-w-lg mx-auto">
              Cuando se publiquen resúmenes jurídicos desde el panel administrativo en esta
              categoría o criterio, aparecerán automáticamente en este catálogo.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              {(qParam || categoryParam) && (
                <button
                  type="button"
                  onClick={() => setSearchParams(new URLSearchParams())}
                  className="px-5 py-2.5 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider"
                >
                  Ver todo el catálogo
                </button>
              )}
              <Link
                to="/admin"
                className="px-5 py-2.5 border border-[#17251F] text-[#17251F] text-xs font-bold uppercase tracking-wider hover:bg-[#17251F] hover:text-[#F5F1E8] transition-colors"
              >
                Publicar desde Administración
              </Link>
            </div>
          </div>
        )}
      </main>

      <Footer categories={categories} />
    </div>
  );
}
