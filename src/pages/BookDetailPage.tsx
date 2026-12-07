import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Heart,
  Lock,
  Calendar,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { Category, PublicationSummary } from '../types';
import { BookCard } from '../components/BookCard';
import { PdfReader } from '../components/PdfReader';
import { Footer } from '../components/Footer';
import { RomanColumnDivider } from '../components/RomanOrnaments';

interface DetailResponse {
  publication: PublicationSummary;
  canReadFull: boolean;
  isFavorite: boolean;
  lastPage: number;
  related: PublicationSummary[];
}

export function BookDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const [data, setData] = useState<DetailResponse | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [showPdfReader, setShowPdfReader] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [favPending, setFavPending] = useState(false);

  useEffect(() => {
    apiFetch<{ categories: Category[] }>('/api/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    setLoading(true);
    setError(null);
    setShowPdfReader(false);

    apiFetch<DetailResponse>(`/api/publications/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setIsFavorite(res.isFavorite);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar la ficha.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, user?.id]);

  const handleToggleFavorite = async () => {
    if (!data?.publication || !user || favPending) return;
    setFavPending(true);
    try {
      const res = await apiFetch<{ isFavorite: boolean }>(
        `/api/user/favorites/${encodeURIComponent(data.publication.id)}`,
        { method: 'POST' }
      );
      setIsFavorite(res.isFavorite);
    } finally {
      setFavPending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F1E8] text-[#17251F] py-16 px-4">
        <div className="max-w-5xl mx-auto space-y-6 animate-pulse">
          <div className="h-8 w-48 bg-[#E9E0CF]" />
          <div className="h-96 bg-[#E9E0CF]" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex flex-col bg-[#F5F1E8] text-[#17251F]">
        <main className="flex-1 max-w-3xl mx-auto px-4 py-20 text-center space-y-5">
          <h1 className="text-3xl font-bold">Publicación no disponible</h1>
          <p className="text-base text-[#524B44]">
            {error || 'No se encontró el resumen jurídico solicitado.'}
          </p>
          <Link
            to="/catalogo"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver al Catálogo
          </Link>
        </main>
        <Footer categories={categories} />
      </div>
    );
  }

  const { publication: pub, canReadFull, lastPage, related } = data;
  const paragraphs = (pub.full_summary || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F1E8] text-[#17251F]">
      {/* Encabezado de Ficha */}
      <section className="bg-[#17251F] text-[#F5F1E8] border-b border-[#C1A36A]/50 py-10 sm:py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <Link
            to="/catalogo"
            className="inline-flex items-center gap-2 text-xs font-bold tracking-[0.15em] uppercase text-[#C1A36A] hover:text-[#F5F1E8] mb-8"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Volver al Catálogo
          </Link>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* Portada original */}
            <div className="md:col-span-4 lg:col-span-3">
              <div className="aspect-[3/4] border border-[#C1A36A]/60 bg-[#392322] overflow-hidden shadow-xl">
                {pub.cover_url ? (
                  <img
                    src={pub.cover_url}
                    alt={`Portada original de ${pub.title}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center">
                    <BookOpen className="w-10 h-10 text-[#C1A36A] mb-3" strokeWidth={1.3} />
                    <span className="text-xs tracking-[0.18em] uppercase text-[#C1A36A]">
                      Resumen del Libro
                    </span>
                    <p className="mt-3 text-base font-bold">{pub.title}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Datos bibliográficos */}
            <div className="md:col-span-8 lg:col-span-9 space-y-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tracking-[0.15em] uppercase text-[#C1A36A]">
                <span className="font-bold">RESUMEN DEL LIBRO</span>
                <span aria-hidden="true">·</span>
                <Link
                  to={`/catalogo?categoria=${encodeURIComponent(pub.category_slug)}`}
                  className="hover:underline"
                >
                  {pub.category_name}
                </Link>
                {pub.publication_year && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Año {pub.publication_year}</span>
                  </>
                )}
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[2.7rem] font-bold leading-tight text-[#F5F1E8]">
                {pub.title}
              </h1>

              <p className="text-lg italic text-[#E9E0CF]">Por {pub.author}</p>

              <p className="text-base leading-relaxed text-[#E9E0CF]/90 max-w-3xl">
                {pub.short_description}
              </p>

              <div className="flex flex-wrap items-center gap-5 text-xs text-[#E9E0CF]/80 pt-2">
                {pub.published_at && (
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="w-3.5 h-3.5 text-[#C1A36A]" aria-hidden="true" />
                    Publicado el{' '}
                    {new Date(pub.published_at).toLocaleDateString('es-AR')}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Eye className="w-3.5 h-3.5 text-[#C1A36A]" aria-hidden="true" />
                  {pub.views_count + pub.reads_count} consultas registradas
                </span>
              </div>

              <div className="pt-4 flex flex-wrap items-center gap-3">
                {Boolean(pub.has_pdf) && canReadFull && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowPdfReader(true);
                      document
                        .getElementById('lector-pdf')
                        ?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#C1A36A] text-[#17251F] text-xs font-bold tracking-[0.12em] uppercase hover:bg-[#E9E0CF] transition-colors"
                  >
                    <FileText className="w-4 h-4" aria-hidden="true" />
                    {showPdfReader ? 'Lector PDF abierto' : 'Leer PDF en el Lector Integrado'}
                  </button>
                )}

                {user ? (
                  <button
                    type="button"
                    disabled={favPending}
                    onClick={() => void handleToggleFavorite()}
                    className={`inline-flex items-center gap-2 px-5 py-3 text-xs font-bold tracking-[0.12em] uppercase border transition-colors ${
                      isFavorite
                        ? 'bg-[#392322] text-[#F5F1E8] border-[#C1A36A]'
                        : 'border-[#C1A36A]/65 text-[#F5F1E8] hover:bg-[#F5F1E8]/10'
                    }`}
                  >
                    <Heart
                      className={`w-4 h-4 ${isFavorite ? 'fill-[#C1A36A] text-[#C1A36A]' : ''}`}
                      aria-hidden="true"
                    />
                    {isFavorite ? 'Guardado en Favoritos' : 'Guardar en Favoritos'}
                  </button>
                ) : (
                  <Link
                    to="/acceso"
                    className="inline-flex items-center gap-2 px-5 py-3 border border-[#C1A36A]/65 text-[#F5F1E8] text-xs font-bold tracking-[0.12em] uppercase hover:bg-[#F5F1E8]/10 transition-colors"
                  >
                    <Heart className="w-4 h-4" aria-hidden="true" />
                    Ingresar para guardar
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-12">
        {/* Identificación explícita de Resumen */}
        <div className="p-4 bg-[#E9E0CF] border border-[#C1A36A]/50 text-xs sm:text-sm text-[#17251F] mb-10 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Documento Académico:</strong> Estás consultando el{' '}
            <strong>RESUMEN DEL LIBRO</strong> elaborado para estudio jurídico. No sustituye
            la edición completa del autor.
          </span>
          <span className="text-[#392322] font-bold uppercase tracking-wider text-xs">
            {pub.access_level === 'authenticated'
              ? 'Acceso para usuarios registrados'
              : 'Acceso libre'}
          </span>
        </div>

        {/* Control de acceso cuando requiere iniciar sesión */}
        {!canReadFull ? (
          <div className="p-10 bg-[#E9E0CF]/75 border border-[#C1A36A]/55 text-center space-y-5 max-w-2xl mx-auto">
            <Lock className="w-10 h-10 text-[#392322] mx-auto" />
            <h2 className="text-2xl font-bold text-[#17251F]">
              Resumen reservado para lectores registrados
            </h2>
            <p className="text-base text-[#524B44] leading-relaxed">
              El propietario ha configurado esta publicación para lectura exclusiva de usuarios
              autenticados. Iniciá sesión o creá tu cuenta gratuita para leer el resumen
              completo y consultar el documento PDF integrado.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-4">
              <Link
                to="/acceso"
                className="px-6 py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322] transition-colors"
              >
                Iniciar Sesión / Registrarse
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-12">
            {/* Texto completo del resumen */}
            <article className="max-w-3xl mx-auto">
              <div className="border-b border-[#C1A36A]/45 pb-4 mb-8">
                <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#392322]">
                  Texto Completo del Resumen
                </span>
                <h2 className="mt-1 text-2xl sm:text-3xl font-bold text-[#17251F]">
                  Síntesis Doctrinal y Análisis
                </h2>
              </div>

              <div className="space-y-5 text-base sm:text-lg leading-[1.82] text-[#17251F]">
                {paragraphs.map((para, idx) => (
                  <p
                    key={idx}
                    className={
                      idx === 0
                        ? 'first-letter:text-5xl first-letter:font-bold first-letter:float-left first-letter:mr-3 first-letter:mt-1 first-letter:text-[#392322]'
                        : ''
                    }
                  >
                    {para}
                  </p>
                ))}
              </div>
            </article>

            {/* Lector PDF Integrado */}
            {Boolean(pub.has_pdf) && (
              <section id="lector-pdf" className="pt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#C1A36A]/40 pb-3">
                  <div>
                    <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#392322]">
                      Documento Privado Autorizado
                    </span>
                    <h2 className="mt-1 text-2xl font-bold text-[#17251F]">
                      Lector PDF Integrado (Resumen del Libro)
                    </h2>
                  </div>
                  {!showPdfReader && (
                    <button
                      type="button"
                      onClick={() => setShowPdfReader(true)}
                      className="px-5 py-2.5 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322] transition-colors"
                    >
                      Abrir Documento PDF
                    </button>
                  )}
                </div>

                {showPdfReader ? (
                  <PdfReader
                    publicationId={pub.id}
                    publicationTitle={pub.title}
                    initialPage={lastPage}
                    isAuthenticatedUser={Boolean(user)}
                  />
                ) : (
                  <div className="p-8 bg-[#E9E0CF]/65 border border-[#C1A36A]/45 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-base font-bold text-[#17251F]">
                        Archivo PDF del resumen disponible para lectura en línea
                      </p>
                      <p className="text-sm text-[#524B44]">
                        Visualización segura dentro de la plataforma sin descarga directa.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPdfReader(true)}
                      className="px-6 py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-wider hover:bg-[#392322] transition-colors shrink-0"
                    >
                      Cargar en Lector Integrado
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* Libros relacionados */}
        {related.length > 0 && (
          <>
            <RomanColumnDivider />
            <section>
              <div className="mb-6">
                <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#392322]">
                  Misma Rama Jurídica
                </span>
                <h2 className="mt-1 text-2xl font-bold text-[#17251F]">
                  Libros relacionados en {pub.category_name}
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {related.map((item) => (
                  <BookCard key={item.id} item={item} />
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      <Footer categories={categories} />
    </div>
  );
}
