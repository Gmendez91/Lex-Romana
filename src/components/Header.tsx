import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, Search, User as UserIcon, X, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  RomanCrestIcon,
  TelegramBrandIcon,
  YouTubeBrandIcon,
} from './RomanOrnaments';

export const TELEGRAM_URL = 'https://t.me/drbogaa';
export const YOUTUBE_URL = 'https://www.youtube.com/@elaletv2824';

export function Header() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const isAdmin =
    user?.role === 'superadmin' || user?.role === 'secondary_admin';

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    navigate(trimmed ? `/catalogo?q=${encodeURIComponent(trimmed)}` : '/catalogo');
    setMobileSearchOpen(false);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#17251F] text-[#F5F1E8] border-b border-[#C1A36A]/45">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-4 lg:gap-8">
          {/* Zone 1: Brand wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 text-[#F5F1E8] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#C1A36A]"
          >
            <RomanCrestIcon className="w-7 h-7 shrink-0" />
            <span className="text-lg sm:text-xl font-bold tracking-[0.14em] uppercase">
              LEX ROMANA
            </span>
          </Link>

          {/* Zone 2: Desktop Navigation + Inline Search + Social Links */}
          <div className="hidden lg:flex items-center gap-6 flex-1 justify-center min-w-0">
            <nav
              aria-label="Navegación principal"
              className="flex items-center gap-5 text-sm tracking-wide"
            >
              <Link
                to="/"
                className="text-[#E9E0CF] hover:text-[#C1A36A] transition-colors whitespace-nowrap shrink-0"
              >
                Inicio
              </Link>
              <Link
                to="/catalogo"
                className="text-[#E9E0CF] hover:text-[#C1A36A] transition-colors whitespace-nowrap shrink-0"
              >
                Catálogo
              </Link>
              <Link
                to="/catalogo#categorias"
                className="text-[#E9E0CF] hover:text-[#C1A36A] transition-colors whitespace-nowrap shrink-0"
              >
                Categorías
              </Link>
              <a
                href="/#comunidad"
                className="text-[#E9E0CF] hover:text-[#C1A36A] transition-colors whitespace-nowrap shrink-0"
              >
                Comunidad
              </a>
            </nav>

            <form
              onSubmit={handleSearchSubmit}
              className="relative flex items-center w-64 xl:w-72 shrink-0"
              role="search"
            >
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar título, autor o rama..."
                aria-label="Buscar resúmenes jurídicos"
                className="w-full bg-[#F5F1E8]/10 border border-[#C1A36A]/40 text-[#F5F1E8] placeholder-[#E9E0CF]/65 text-sm pl-3 pr-9 py-1.5 focus:outline-none focus:border-[#C1A36A]"
              />
              <button
                type="submit"
                aria-label="Ejecutar búsqueda"
                className="absolute right-2 text-[#C1A36A] hover:text-[#F5F1E8] p-1"
              >
                <Search className="w-4 h-4" />
              </button>
            </form>

            <div className="flex items-center gap-3 shrink-0">
              <a
                href={TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Canal oficial de Telegram"
                title="Telegram oficial"
                className="p-1.5 bg-[#F5F1E8] text-[#0088cc] hover:bg-[#E9E0CF] transition-colors rounded-sm"
              >
                <TelegramBrandIcon className="w-4 h-4" />
              </a>
              <a
                href={YOUTUBE_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Canal oficial de YouTube"
                title="YouTube oficial"
                className="p-1.5 bg-[#F5F1E8] text-[#FF0000] hover:bg-[#E9E0CF] transition-colors rounded-sm"
              >
                <YouTubeBrandIcon className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Zone 3: Primary Account / Admin Action */}
          <div className="hidden lg:flex items-center gap-3 shrink-0">
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold tracking-wider uppercase border border-[#C1A36A] text-[#C1A36A] hover:bg-[#C1A36A] hover:text-[#17251F] transition-colors whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                Panel Admin
              </Link>
            )}
            <Link
              to={user ? '/perfil' : '/acceso'}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold tracking-wider uppercase bg-[#C1A36A] text-[#17251F] hover:bg-[#E9E0CF] transition-colors whitespace-nowrap shrink-0"
            >
              <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
              {user ? 'Mi Cuenta' : 'Ingresar'}
            </Link>
          </div>

          {/* Mobile Action Bar */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label="Abrir buscador"
              className="p-2 text-[#E9E0CF] hover:text-[#C1A36A] min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <Search className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={mobileMenuOpen}
              className="p-2 text-[#E9E0CF] hover:text-[#C1A36A] min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Search Drawer */}
        {mobileSearchOpen && (
          <form
            onSubmit={handleSearchSubmit}
            className="lg:hidden pb-3 pt-1 flex gap-2"
            role="search"
          >
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar título, autor o categoría..."
              aria-label="Buscar en la biblioteca"
              className="flex-1 bg-[#F5F1E8] text-[#17251F] placeholder-[#524B44] text-sm px-3 py-2.5 border border-[#C1A36A]"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-[#C1A36A] text-[#17251F] text-xs font-bold uppercase tracking-wider shrink-0"
            >
              Buscar
            </button>
          </form>
        )}
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#17251F] border-t border-[#C1A36A]/30 px-4 py-5 space-y-4">
          <nav className="flex flex-col space-y-1">
            <Link
              to="/"
              onClick={() => setMobileMenuOpen(false)}
              className="py-2.5 px-2 text-base text-[#F5F1E8] border-b border-[#C1A36A]/15"
            >
              Inicio
            </Link>
            <Link
              to="/catalogo"
              onClick={() => setMobileMenuOpen(false)}
              className="py-2.5 px-2 text-base text-[#F5F1E8] border-b border-[#C1A36A]/15"
            >
              Catálogo Digital
            </Link>
            <Link
              to="/catalogo#categorias"
              onClick={() => setMobileMenuOpen(false)}
              className="py-2.5 px-2 text-base text-[#F5F1E8] border-b border-[#C1A36A]/15"
            >
              Ramas del Derecho
            </Link>
            <a
              href="/#comunidad"
              onClick={() => setMobileMenuOpen(false)}
              className="py-2.5 px-2 text-base text-[#F5F1E8] border-b border-[#C1A36A]/15"
            >
              Comunidad Oficial
            </a>
          </nav>

          <div className="flex flex-col gap-2.5 pt-2">
            <Link
              to={user ? '/perfil' : '/acceso'}
              onClick={() => setMobileMenuOpen(false)}
              className="w-full py-3 px-4 text-center text-sm font-bold uppercase tracking-wider bg-[#C1A36A] text-[#17251F]"
            >
              {user ? `Mi Cuenta (${user.full_name})` : 'Ingresar / Registrarse'}
            </Link>
            {isAdmin && (
              <Link
                to="/admin"
                onClick={() => setMobileMenuOpen(false)}
                className="w-full py-3 px-4 text-center text-sm font-bold uppercase tracking-wider border border-[#C1A36A] text-[#C1A36A]"
              >
                Panel de Administración
              </Link>
            )}
          </div>

          <div className="pt-3 border-t border-[#C1A36A]/25 flex items-center gap-3">
            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 bg-[#F5F1E8] text-[#17251F] text-xs font-bold uppercase tracking-wider"
            >
              <TelegramBrandIcon className="w-4 h-4 text-[#0088cc]" />
              Telegram
            </a>
            <a
              href={YOUTUBE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 bg-[#F5F1E8] text-[#17251F] text-xs font-bold uppercase tracking-wider"
            >
              <YouTubeBrandIcon className="w-4 h-4 text-[#FF0000]" />
              YouTube
            </a>
          </div>
        </div>
      )}
    </header>
  );
}
