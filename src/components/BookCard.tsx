import React from 'react';
import { Link } from 'react-router-dom';
import { Lock, BookOpen } from 'lucide-react';
import type { PublicationSummary } from '../types';

export function BookCard({ item }: { item: PublicationSummary }) {
  return (
    <article className="group flex flex-col bg-[#F5F1E8] border border-[#C1A36A]/40 transition-transform duration-200 hover:-translate-y-0.5">
      <Link
        to={`/libro/${item.slug}`}
        className="relative aspect-[3/4] w-full overflow-hidden bg-[#17251F] border-b border-[#C1A36A]/35"
      >
        {item.cover_url ? (
          <img
            src={item.cover_url}
            alt={`Portada del resumen: ${item.title}`}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-[#17251F] to-[#392322] text-[#F5F1E8]">
            <BookOpen className="w-8 h-8 text-[#C1A36A] mb-3" strokeWidth={1.4} />
            <span className="text-xs tracking-[0.18em] uppercase text-[#C1A36A]">
              Resumen del Libro
            </span>
            <p className="mt-3 text-base font-bold leading-snug line-clamp-3 text-[#F5F1E8]">
              {item.title}
            </p>
            <p className="mt-2 text-xs text-[#E9E0CF]/80">{item.author}</p>
          </div>
        )}
      </Link>

      <div className="flex flex-col flex-1 p-5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#392322] tracking-wide">
          <span className="font-bold uppercase">{item.category_name}</span>
          {item.publication_year && (
            <>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{item.publication_year}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="text-[#524B44]">Resumen del libro</span>
          {item.access_level === 'authenticated' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-[#392322]">
                <Lock className="w-3 h-3" aria-hidden="true" />
                Requiere sesión
              </span>
            </>
          )}
        </div>

        <h3 className="mt-2.5 text-lg font-bold leading-snug text-[#17251F]">
          <Link
            to={`/libro/${item.slug}`}
            className="hover:text-[#392322] transition-colors"
          >
            {item.title}
          </Link>
        </h3>

        <p className="mt-1 text-sm italic text-[#524B44]">{item.author}</p>

        <p className="mt-3 text-sm leading-relaxed text-[#17251F]/85 line-clamp-3 flex-1">
          {item.short_description}
        </p>

        <div className="mt-5 pt-4 border-t border-[#C1A36A]/25 flex items-center justify-between gap-3">
          <span className="text-xs text-[#524B44] tabular-nums">
            {item.reads_count + item.views_count} consultas
          </span>
          <Link
            to={`/libro/${item.slug}`}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-bold tracking-wider uppercase bg-[#17251F] text-[#F5F1E8] border border-[#C1A36A]/50 hover:bg-[#392322] transition-colors whitespace-nowrap shrink-0"
          >
            VER RESUMEN
          </Link>
        </div>
      </div>
    </article>
  );
}
