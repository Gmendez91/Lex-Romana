import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogIn, UserPlus, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { RomanCrestIcon } from '../components/RomanOrnaments';
import { Footer } from '../components/Footer';

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    navigate(
      user.role === 'superadmin' || user.role === 'secondary_admin'
        ? '/admin'
        : '/perfil',
      { replace: true }
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const loggedUser = await login(email, password);
        navigate(
          loggedUser.role === 'superadmin' || loggedUser.role === 'secondary_admin'
            ? '/admin'
            : '/perfil'
        );
      } else if (mode === 'register') {
        await register(fullName, email, password);
        navigate('/perfil');
      } else {
        const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setNotice(res.message);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la operación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F1E8] text-[#17251F]">
      <main className="flex-1 flex items-center justify-center px-4 py-14">
        <div className="w-full max-w-md bg-[#E9E0CF]/80 border border-[#C1A36A]/65 p-7 sm:p-9">
          <div className="text-center mb-7">
            <RomanCrestIcon className="w-10 h-10 mx-auto mb-3" />
            <h1 className="text-2xl sm:text-3xl font-bold text-[#17251F]">
              {mode === 'login' && 'Acceso a la Biblioteca'}
              {mode === 'register' && 'Registro de Lector'}
              {mode === 'forgot' && 'Recuperar Contraseña'}
            </h1>
            <p className="mt-2 text-sm text-[#524B44]">
              {mode === 'login' &&
                'Ingresá con tu cuenta para acceder a tus favoritos e historial de lectura.'}
              {mode === 'register' &&
                'Creá tu cuenta personal de lectura jurídica.'}
              {mode === 'forgot' &&
                'Solicitá el restablecimiento de acceso a tu cuenta registrada.'}
            </p>
          </div>

          <div className="grid grid-cols-3 border border-[#C1A36A]/50 bg-[#F5F1E8] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setNotice(null);
              }}
              className={`py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                mode === 'login' ? 'bg-[#17251F] text-[#F5F1E8]' : 'text-[#17251F]'
              }`}
            >
              Ingresar
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setNotice(null);
              }}
              className={`py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                mode === 'register' ? 'bg-[#17251F] text-[#F5F1E8]' : 'text-[#17251F]'
              }`}
            >
              Registrarse
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('forgot');
                setError(null);
                setNotice(null);
              }}
              className={`py-2.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                mode === 'forgot' ? 'bg-[#17251F] text-[#F5F1E8]' : 'text-[#17251F]'
              }`}
            >
              Recuperar
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3.5 bg-[#392322] text-[#F5F1E8] text-sm border border-[#C1A36A]/45">
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-5 p-3.5 bg-[#17251F] text-[#F5F1E8] text-sm border border-[#C1A36A]/55 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#C1A36A] mt-0.5 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
                  Nombre completo
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dra. Sofía Martínez"
                  className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm focus:outline-none focus:border-[#17251F]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
                Correo electrónico
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="lector@ejemplo.com"
                className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm focus:outline-none focus:border-[#17251F]"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-bold uppercase tracking-wider mb-1.5">
                  Contraseña
                </label>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Mínimo 8 caracteres' : '••••••••'}
                  className="w-full px-3.5 py-2.5 bg-[#F5F1E8] border border-[#C1A36A]/65 text-sm focus:outline-none focus:border-[#17251F]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-5 bg-[#17251F] text-[#F5F1E8] text-xs font-bold uppercase tracking-[0.14em] hover:bg-[#392322] transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {mode === 'login' && <LogIn className="w-4 h-4 text-[#C1A36A]" />}
              {mode === 'register' && <UserPlus className="w-4 h-4 text-[#C1A36A]" />}
              {mode === 'forgot' && <KeyRound className="w-4 h-4 text-[#C1A36A]" />}
              {submitting
                ? 'Procesando...'
                : mode === 'login'
                  ? 'Iniciar Sesión'
                  : mode === 'register'
                    ? 'Crear Cuenta de Lector'
                    : 'Solicitar Recuperación'}
            </button>
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
}
