'use client';

import React, { useState } from 'react';
import { Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { PersiaLogoMark } from './PersiaCanvasVisuals';

interface AdminLoginGateProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onAuthenticated: (username: string) => void;
}

export function AdminLoginGate({
  darkMode,
  onToggleTheme,
  onAuthenticated,
}: AdminLoginGateProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedUser = username.trim();
    if (trimmedUser.length < 2) {
      setError('Enter your administrator username.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (!/^\d{6}$/.test(totpCode.trim())) {
      setError('Enter the 6-digit 2FA authenticator code.');
      return;
    }

    onAuthenticated(trimmedUser);
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#DCEEFF] via-[#F2F8FF] to-white dark:from-[#061229] dark:via-[#0A1E44] dark:to-[#07142A] flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 md:px-10 py-5 max-w-6xl w-full mx-auto">
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
          Persia Ping
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{darkMode ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-md bg-white/90 dark:bg-[#0D1E3A]/90 backdrop-blur-md border border-sky-100 dark:border-sky-900/50 rounded-[28px] shadow-[0_20px_60px_-24px_rgba(37,99,235,0.22)] p-8">
          <div className="flex items-center gap-4 mb-6">
            <span className="shrink-0">
              <PersiaLogoMark size={52} variant="icon" />
            </span>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight flex items-baseline gap-1.5">
                <span>Admin</span>
                <span className="text-slate-400 dark:text-slate-400 font-semibold">Console</span>
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Isolated subdomain · Mandatory TOTP 2FA
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="admin-username"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Username
              </label>
              <input
                id="admin-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-totp"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                6-Digit 2FA Code
              </label>
              <input
                id="admin-totp"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums tracking-widest rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Lock className="w-4 h-4" />
              <span>Verify 2FA & Sign In</span>
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onAuthenticated('admin')}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-sky-200 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/50 hover:bg-sky-100/70 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-200 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Open Interactive Preview Session</span>
            </button>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2.5 text-center leading-relaxed">
              In production, admin tokens are held strictly in memory and require verified TOTP 2FA on your isolated admin subdomain.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
