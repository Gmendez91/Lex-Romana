import React from 'react';
import { Link } from 'react-router-dom';
import type { Category, PlatformSettings } from '../types';
import { TELEGRAM_URL, YOUTUBE_URL } from './Header';
import {
  RomanCrestIcon,
  TelegramBrandIcon,
  YouTubeBrandIcon,
} from './RomanOrnaments';

export function Footer({
  categories = [],
  settings = {},
}: {
  categories?: Category[];
  settings?: PlatformSettings;
}) {
  const topCategories = categories.slice(0, 6);

  return (
    <footer className="bg-[#17251F] text-[#E9E0CF] border-t-2 border-[#C1A36A]/60 mt-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Institucional */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <RomanCrestIcon className="w-9 h-9 shrink-0" />
              <div>
                <p className="text-lg font-bold tracking-[0.14em] text-[#F5F1E8] uppercase">
                  {settings.library_name || 'LEX ROMANA'}
                </p>
                <p className="text-xs text-[#C1A36A] tracking-wider uppercase">
                  {settings.library_subtitle || 'Biblioteca Jurídica Digital'}
                </p>
              </div>
            </div>
            <p className="text-sm leading-relaxed text-[#E9E0CF]/85">
              {settings.institutional_text ||
                'Archivo académico dedicado exclusivamente a la publicación y consulta de resúmenes estructurados de libros fundamentales de abogacía.'}
            </p>
          </div>

          {/* Navegación */}
          <div>
            <h3 className="text-sm font-bold tracking-[0.12em] uppercase text-[#C1A36A] mb-4">
              Biblioteca
            </h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/" className="hover:text-[#C1A36A] transition-colors">
                  Portada Principal
                </Link>
              </li>
              <li>
                <Link to="/catalogo" className="hover:text-[#C1A36A] transition-colors">
                  Catálogo de Resúmenes
                </Link>
              </li>
              <li>
                <Link to="/acceso" className="hover:text-[#C1A36A] transition-colors">
                  Cuenta de Lector
                </Link>
              </li>
              <li>
                <Link to="/admin" className="hover:text-[#C1A36A] transition-colors">
                  Administración Institucional
                </Link>
              </li>
            </ul>
          </div>

          {/* Categorías Jurídicas */}
          <div>
            <h3 className="text-sm font-bold tracking-[0.12em] uppercase text-[#C1A36A] mb-4">
              Ramas del Derecho
            </h3>
            <ul className="space-y-2 text-sm">
              {topCategories.length > 0 ? (
                topCategories.map((cat) => (
                  <li key={cat.id}>
                    <Link
                      to={`/catalogo?categoria=${encodeURIComponent(cat.slug)}`}
                      className="hover:text-[#C1A36A] transition-colors"
                    >
                      {cat.name}
                    </Link>
                  </li>
                ))
              ) : (
                <li>
                  <Link to="/catalogo" className="hover:text-[#C1A36A] transition-colors">
                    Explorar todas las ramas
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Canales Oficiales y Contacto */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold tracking-[0.12em] uppercase text-[#C1A36A]">
              Comunidad y Contacto
            </h3>
            <div className="flex flex-col gap-2.5">
              <a
                href={TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 px-3.5 py-2 bg-[#F5F1E8] text-[#17251F] text-xs font-bold tracking-wider uppercase hover:bg-[#E9E0CF] transition-colors"
              >
                <TelegramBrandIcon className="w-4 h-4 text-[#0088cc]" />
                Unirme a Telegram
              </a>
              <a
                href={YOUTUBE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2.5 px-3.5 py-2 bg-[#F5F1E8] text-[#17251F] text-xs font-bold tracking-wider uppercase hover:bg-[#E9E0CF] transition-colors"
              >
                <YouTubeBrandIcon className="w-4 h-4 text-[#FF0000]" />
                Canal de YouTube
              </a>
            </div>
            <p className="text-xs text-[#E9E0CF]/80">
              Contacto institucional:{' '}
              <a
                href={`mailto:${settings.contact_email || 'biblioteca@lexromana.org'}`}
                className="underline hover:text-[#C1A36A]"
              >
                {settings.contact_email || 'biblioteca@lexromana.org'}
              </a>
            </p>
          </div>
        </div>

        <div className="mt-12 pt-8 border-t border-[#C1A36A]/25 flex flex-col md:flex-row gap-4 justify-between items-start md:items-center text-xs text-[#E9E0CF]/75">
          <div className="space-y-1 max-w-3xl">
            <p>
              <strong>Aviso Legal y Naturaleza Académica:</strong> Cada publicación de esta
              plataforma constituye exclusivamente un <em>Resumen del Libro</em> con fines de
              estudio e investigación jurídica. No se distribuyen obras completas ni se habilita
              la descarga directa de documentos privados.
            </p>
            <p>
              Los documentos se visualizan en el lector integrado mediante autorizaciones
              temporales y controles técnicos de disuasión, sin garantizar imposibilidad absoluta
              frente a capturas externas.
            </p>
          </div>
          <p className="whitespace-nowrap shrink-0 text-[#C1A36A]">
            © {new Date().getFullYear()} {settings.library_name || 'Lex Romana'}. Derechos reservados.
          </p>
        </div>
      </div>
    </footer>
  );
}
