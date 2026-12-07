import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Scale, ExternalLink, Play } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  Category,
  PlatformSettings,
  PublicationSummary,
  YouTubeVideo,
} from '../types';
import { BookCard } from '../components/BookCard';
import { Footer } from '../components/Footer';
import { TELEGRAM_URL, YOUTUBE_URL } from '../components/Header';
import {
  RomanColumnDivider,
  RomanCrestIcon,
  TelegramBrandIcon,
  YouTubeBrandIcon,
} from '../components/RomanOrnaments';

import heroImg from '../assets/images/roman_library_hero_1796660300286.jpg';
import justiceImg from '../assets/images/roman_justice_statue_1796660300728.jpg';
import codexImg from '../assets/images/roman_codex_manuscript_1796660300820.jpg';
import senateImg from '../assets/images/roman_senate_architecture_1796660301619.jpg';

interface HomeResponse {
  featured: PublicationSummary[];
  latest: PublicationSummary[];
  mostConsulted: PublicationSummary[];
  recommended: PublicationSummary[];
  categories: Category[];
  settings: PlatformSettings;
}

interface YouTubeResponse {
  channelUrl: string;
  status: 'ok' | 'unavailable';
  videos: YouTubeVideo[];
  note?: string;
}

export function HomePage() {
  const [data, setData] = useState<HomeResponse | null>(null);
  const [youtube, setYoutube] = useState<YouTubeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<HomeResponse>('/api/home'),
      apiFetch<YouTubeResponse>('/api/community/youtube').catch(() => null),
    ])
      .then(([homeData, ytData]) => {
        if (!active) return;
        setData(homeData);
        setYoutube(ytData);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar la portada.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const categories = data?.categories || [];
  const settings = data?.settings || {};

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F1E8] text-[#17251F]">
      {/* PORTADA PRINCIPAL */}
      <section className="relative bg-[#17251F] text-[#F5F1E8] overflow-hidden border-b-2 border-[#C1A36A]/60">
        <img
          src={heroImg}
          alt="Arquitectura clásica romana con columnas corintias y estanterías jurídicas"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-40"
        />
        <div
          className="absolute inset-0 bg-gradient-to-r from-[#17251F]/95 via-[#17251F]/80 to-[#17251F]/55"
          aria-hidden="true"
        />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 sm:py-28 lg:py-32">
          <div className="max-w-3xl">
            <div className="flex items-center gap-3 text-[#C1A36A] mb-5">
              <RomanCrestIcon className="w-8 h-8 shrink-0" />
              <span className="text-xs sm:text-sm font-bold tracking-[0.22em] uppercase">
                Archivo Jurídico Digital · Resúmenes Académicos
              </span>
            </div>

            <h1 className="text-3xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.12] tracking-wide text-[#F5F1E8]">
              {settings.hero_headline || 'EL CONOCIMIENTO ES LA BASE DE LA JUSTICIA'}
            </h1>

            <p className="mt-6 text-lg sm:text-xl leading-relaxed text-[#E9E0CF] max-w-2xl">
              {settings.hero_subheadline ||
                'Una biblioteca digital dedicada al estudio, la investigación y el pensamiento jurídico.'}
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              <Link
                to="/catalogo"
                className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-[#C1A36A] text-[#17251F] text-sm font-bold tracking-[0.12em] uppercase hover:bg-[#E9E0CF] transition-colors whitespace-nowrap shrink-0"
              >
                EXPLORAR BIBLIOTECA
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <a
                href="#ramas-del-derecho"
                className="inline-flex items-center gap-2 px-6 py-3.5 border border-[#C1A36A]/70 text-[#F5F1E8] text-sm font-bold tracking-[0.1em] uppercase hover:bg-[#F5F1E8]/10 transition-colors whitespace-nowrap shrink-0"
              >
                Ramas del Derecho
              </a>
            </div>
          </div>
        </div>
      </section>

      <main className="flex-1">
        {error && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
            <div className="p-4 bg-[#392322] text-[#F5F1E8] border border-[#C1A36A]/50 text-sm">
              {error}
            </div>
          </div>
        )}

        {/* 1. LIBROS DESTACADOS */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-16">
          <SectionHeader
            kicker="Selección Editorial"
            title="Libros destacados"
            actionTo="/catalogo"
            actionLabel="Ver catálogo completo"
          />
          <PublicationGrid
            items={data?.featured || []}
            loading={loading}
            emptyMessage="Aún no hay resúmenes destacados publicados en la base de datos."
          />
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <RomanColumnDivider />
        </div>

        {/* 2. ÚLTIMOS RESÚMENES PUBLICADOS */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <SectionHeader
            kicker="Archivo Reciente"
            title="Últimos resúmenes publicados"
            actionTo="/catalogo?sort=recent"
            actionLabel="Explorar recientes"
          />
          <PublicationGrid
            items={data?.latest || []}
            loading={loading}
            emptyMessage="Todavía no se han publicado resúmenes en el catálogo. Cuando el propietario publique una obra desde el panel administrativo, aparecerá aquí automáticamente."
          />
        </section>

        {/* 3. EXPLORAR POR RAMAS DEL DERECHO */}
        <section
          id="ramas-del-derecho"
          className="mt-16 bg-[#E9E0CF]/70 border-y border-[#C1A36A]/40 py-14 sm:py-16"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <SectionHeader
              kicker="Disciplinas Jurídicas"
              title="Explorar por ramas del Derecho"
              actionTo="/catalogo#categorias"
              actionLabel="Ver todas las categorías"
            />

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {categories.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/catalogo?categoria=${encodeURIComponent(cat.slug)}`}
                  className="group p-5 bg-[#F5F1E8] border border-[#C1A36A]/45 hover:border-[#17251F] hover:bg-[#17251F] hover:text-[#F5F1E8] transition-colors flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Scale
                        className="w-4 h-4 text-[#C1A36A] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-xs text-[#524B44] group-hover:text-[#E9E0CF]/80 tabular-nums">
                        {cat.publication_count || 0}{' '}
                        {cat.publication_count === 1 ? 'resumen' : 'resúmenes'}
                      </span>
                    </div>
                    <h3 className="mt-3 text-base font-bold leading-snug">
                      {cat.name}
                    </h3>
                    {cat.description && (
                      <p className="mt-1.5 text-xs leading-relaxed text-[#524B44] group-hover:text-[#E9E0CF]/85 line-clamp-2">
                        {cat.description}
                      </p>
                    )}
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#392322] group-hover:text-[#C1A36A]">
                    Consultar rama
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 4. RESÚMENES MÁS CONSULTADOS */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 sm:pt-16">
          <SectionHeader
            kicker="Mayor Demanda Académica"
            title="Resúmenes más consultados"
            actionTo="/catalogo?sort=most_consulted"
            actionLabel="Ver ranking completo"
          />
          <PublicationGrid
            items={data?.mostConsulted || []}
            loading={loading}
            emptyMessage="Las consultas y lecturas reales aparecerán ordenadas aquí a medida que se publiquen y lean resúmenes."
          />
        </section>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <RomanColumnDivider />
        </div>

        {/* 5. RECOMENDACIONES DE LECTURA */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <SectionHeader
            kicker="Criterio Curatorial"
            title="Recomendaciones de lectura"
            actionTo="/catalogo"
            actionLabel="Explorar biblioteca"
          />
          <PublicationGrid
            items={data?.recommended || []}
            loading={loading}
            emptyMessage="Aún no hay recomendaciones marcadas por la dirección editorial."
          />
        </section>

        {/* 6. PRESENTACIÓN INSTITUCIONAL */}
        <section className="mt-16 bg-[#17251F] text-[#F5F1E8] border-y border-[#C1A36A]/50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-center">
                <span className="text-xs font-bold tracking-[0.22em] uppercase text-[#C1A36A]">
                  Tradición Jurídica y Rigor Académico
                </span>
                <h2 className="mt-3 text-3xl sm:text-4xl font-bold leading-tight text-[#F5F1E8]">
                  Presentación Institucional
                </h2>
                <div className="mt-4 w-20 h-0.5 bg-[#C1A36A]" aria-hidden="true" />
                <p className="mt-6 text-base sm:text-lg leading-relaxed text-[#E9E0CF]">
                  {settings.institutional_text ||
                    'Lex Romana nace como un archivo digital consagrado exclusivamente al estudio riguroso de la ciencia jurídica a través de resúmenes académicos estructurados de obras fundamentales del Derecho.'}
                </p>
                <p className="mt-4 text-base leading-relaxed text-[#E9E0CF]/85">
                  Cada publicación identifica con claridad su carácter de{' '}
                  <strong className="text-[#C1A36A]">Resumen del Libro</strong>, ofreciendo
                  síntesis doctrinales redactadas para abogados, investigadores y estudiantes
                  que buscan profundidad conceptual con acceso web inmediato desde cualquier
                  dispositivo.
                </p>
                <div className="mt-8 flex flex-wrap gap-4">
                  <Link
                    to="/catalogo"
                    className="px-6 py-3 bg-[#C1A36A] text-[#17251F] text-xs font-bold tracking-[0.12em] uppercase hover:bg-[#E9E0CF] transition-colors"
                  >
                    Acceder al Catálogo
                  </Link>
                  <Link
                    to="/acceso"
                    className="px-6 py-3 border border-[#C1A36A]/70 text-[#F5F1E8] text-xs font-bold tracking-[0.12em] uppercase hover:bg-[#F5F1E8]/10 transition-colors"
                  >
                    Crear Cuenta de Lector
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="relative min-h-[280px] border border-[#C1A36A]/45 overflow-hidden bg-[#392322]">
                  <img
                    src={justiceImg}
                    alt="Escultura clásica romana de la Justicia con balanza en mármol verde"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="relative min-h-[280px] border border-[#C1A36A]/45 overflow-hidden bg-[#392322]">
                  <img
                    src={codexImg}
                    alt="Códice jurídico antiguo y manuscritos romanos sobre mesa de lectura"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 7 & 8. COMUNIDAD DE TELEGRAM Y CANAL DE YOUTUBE */}
        <section
          id="comunidad"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
            {/* Telegram */}
            <div className="flex flex-col justify-between p-8 bg-[#E9E0CF] border border-[#C1A36A]/55">
              <div>
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 flex items-center justify-center bg-[#F5F1E8] border border-[#C1A36A]/45 text-[#0088cc] shrink-0">
                    <TelegramBrandIcon className="w-6 h-6" />
                  </span>
                  <span className="text-xs font-bold tracking-[0.18em] uppercase text-[#392322]">
                    Canal Oficial de Telegram
                  </span>
                </div>
                <h2 className="mt-5 text-2xl sm:text-3xl font-bold text-[#17251F]">
                  ÚNETE A NUESTRA COMUNIDAD
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#17251F]/85">
                  Accedé a novedades, publicaciones y contenido de interés jurídico.
                </p>
              </div>

              <div className="mt-8 pt-6 border-t border-[#C1A36A]/35 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-[#524B44]">t.me/drbogaa</span>
                <a
                  href={TELEGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 px-6 py-3 bg-[#17251F] text-[#F5F1E8] text-xs font-bold tracking-[0.12em] uppercase hover:bg-[#392322] transition-colors"
                >
                  <TelegramBrandIcon className="w-4 h-4 text-[#0088cc]" />
                  UNIRME A TELEGRAM
                  <ExternalLink className="w-3.5 h-3.5 text-[#C1A36A]" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* YouTube */}
            <div className="flex flex-col justify-between p-8 bg-[#E9E0CF] border border-[#C1A36A]/55">
              <div>
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 flex items-center justify-center bg-[#F5F1E8] border border-[#C1A36A]/45 text-[#FF0000] shrink-0">
                    <YouTubeBrandIcon className="w-6 h-6" />
                  </span>
                  <span className="text-xs font-bold tracking-[0.18em] uppercase text-[#392322]">
                    Canal Oficial de YouTube
                  </span>
                </div>
                <h2 className="mt-5 text-2xl sm:text-3xl font-bold text-[#17251F]">
                  CONOCÉ NUESTRO CONTENIDO AUDIOVISUAL
                </h2>
                <p className="mt-3 text-base leading-relaxed text-[#17251F]/85">
                  Descubrí videos, explicaciones y material relacionado con el conocimiento
                  jurídico.
                </p>
              </div>

              <div className="mt-8 pt-6 border-t border-[#C1A36A]/35 flex flex-wrap items-center justify-between gap-4">
                <span className="text-xs text-[#524B44]">@elaletv2824</span>
                <a
                  href={YOUTUBE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2.5 px-6 py-3 bg-[#392322] text-[#F5F1E8] text-xs font-bold tracking-[0.12em] uppercase hover:bg-[#17251F] transition-colors"
                >
                  <YouTubeBrandIcon className="w-4 h-4 text-[#FF0000]" />
                  VISITAR CANAL DE YOUTUBE
                  <ExternalLink className="w-3.5 h-3.5 text-[#C1A36A]" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>

          {/* Videos reales del canal cuando el feed es accesible */}
          {youtube?.status === 'ok' && youtube.videos.length > 0 ? (
            <div className="mt-8">
              <h3 className="text-xl font-bold text-[#17251F] mb-4">
                Publicaciones recientes del canal oficial
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {youtube.videos.map((video) => (
                  <a
                    key={video.id}
                    href={video.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group bg-[#F5F1E8] border border-[#C1A36A]/45 overflow-hidden hover:border-[#17251F] transition-colors"
                  >
                    <div className="relative aspect-video bg-[#17251F] overflow-hidden">
                      <img
                        src={video.thumbnail}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                      <span className="absolute bottom-3 right-3 p-2 bg-[#17251F]/90 text-[#F5F1E8] border border-[#C1A36A]/60">
                        <Play className="w-4 h-4 text-[#FF0000]" aria-hidden="true" />
                      </span>
                    </div>
                    <div className="p-4">
                      <p className="text-sm font-bold text-[#17251F] line-clamp-2">
                        {video.title}
                      </p>
                      {video.publishedAt && (
                        <p className="mt-1.5 text-xs text-[#524B44] tabular-nums">
                          {new Date(video.publishedAt).toLocaleDateString('es-AR')}
                        </p>
                      )}
                    </div>
                  </a>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-6 relative overflow-hidden border border-[#C1A36A]/40 bg-[#F5F1E8]">
              <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                <div className="md:col-span-4 h-44 md:h-full">
                  <img
                    src={senateImg}
                    alt="Columnata romana clásica"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="md:col-span-8 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-bold text-[#17251F]">
                      Contenido Audiovisual Oficial (@elaletv2824)
                    </p>
                    <p className="mt-1 text-xs text-[#524B44] leading-relaxed">
                      {youtube?.note ||
                        'Accedé directamente a las disertaciones y clases jurídicas en el canal oficial de YouTube.'}
                    </p>
                  </div>
                  <a
                    href={YOUTUBE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 border border-[#392322] text-[#392322] text-xs font-bold uppercase tracking-wider hover:bg-[#392322] hover:text-[#F5F1E8] transition-colors whitespace-nowrap shrink-0"
                  >
                    Abrir Canal
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>
          )}
        </section>
      </main>

      <Footer categories={categories} settings={settings} />
    </div>
  );
}

function SectionHeader({
  kicker,
  title,
  actionTo,
  actionLabel,
}: {
  kicker: string;
  title: string;
  actionTo: string;
  actionLabel: string;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#C1A36A]/35 pb-4">
      <div>
        <span className="text-xs font-bold tracking-[0.2em] uppercase text-[#392322]">
          {kicker}
        </span>
        <h2 className="mt-1 text-2xl sm:text-3xl font-bold text-[#17251F]">
          {title}
        </h2>
      </div>
      <Link
        to={actionTo}
        className="inline-flex items-center gap-1.5 text-xs font-bold tracking-[0.12em] uppercase text-[#392322] hover:text-[#17251F] whitespace-nowrap shrink-0"
      >
        {actionLabel}
        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

function PublicationGrid({
  items,
  loading,
  emptyMessage,
}: {
  items: PublicationSummary[];
  loading: boolean;
  emptyMessage: string;
}) {
  if (loading) {
    return (
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-96 bg-[#E9E0CF]/60 border border-[#C1A36A]/25 animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mt-8 p-8 bg-[#E9E0CF]/50 border border-[#C1A36A]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <BookOpen className="w-5 h-5 text-[#392322] mt-0.5 shrink-0" aria-hidden="true" />
          <p className="text-sm text-[#17251F]/85 leading-relaxed">{emptyMessage}</p>
        </div>
        <Link
          to="/admin"
          className="px-4 py-2 text-xs font-bold uppercase tracking-wider border border-[#17251F] text-[#17251F] hover:bg-[#17251F] hover:text-[#F5F1E8] transition-colors whitespace-nowrap shrink-0"
        >
          Ir al Panel Admin
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {items.map((item) => (
        <BookCard key={item.id} item={item} />
      ))}
    </div>
  );
}
