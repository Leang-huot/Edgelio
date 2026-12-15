import { useState, type FormEvent } from 'react';
import { ApiError } from '@/lib/api-client';
import { useAuth } from './AuthContext';

type Mode = 'login' | 'register';

export function AuthPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setFieldErrors({});
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login({ email, password });
      } else {
        await register({
          email,
          password,
          ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
        });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const mapped: Record<string, string> = {};
        for (const d of err.details) {
          if (d.field) mapped[d.field] = d.message;
        }
        setFieldErrors(mapped);
      } else {
        setError('Unable to reach the server. Make sure the backend is running.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-dark-background px-4 py-12 text-dark-on-surface">
      <div className="w-full max-w-md rounded-2xl border border-dark-outline-variant/60 bg-dark-surface-container-lowest p-8 shadow-xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-dark-primary-container text-dark-on-primary-container">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              candlestick_chart
            </span>
          </div>
          <h1 className="font-headline text-2xl font-semibold tracking-tight text-dark-on-surface">
            Edgelio
          </h1>
          <p className="mt-1 text-sm text-dark-on-surface-variant">
            {mode === 'login' ? 'Sign in to your trading journal' : 'Create your trading journal account'}
          </p>
        </div>

        <div className="mb-6 grid grid-cols-2 rounded-full bg-dark-surface-container-low p-1 text-sm">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`rounded-full py-2 font-medium transition-colors ${
              mode === 'login'
                ? 'bg-dark-surface-container-high text-dark-on-surface shadow-sm'
                : 'text-dark-on-surface-variant hover:text-dark-on-surface'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`rounded-full py-2 font-medium transition-colors ${
              mode === 'register'
                ? 'bg-dark-surface-container-high text-dark-on-surface shadow-sm'
                : 'text-dark-on-surface-variant hover:text-dark-on-surface'
            }`}
          >
            Create account
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-loss/40 bg-loss-container/40 px-3.5 py-2.5 text-sm text-on-loss-container"
          >
            <span className="material-symbols-outlined mt-0.5 text-[18px] text-loss" aria-hidden="true">
              error
            </span>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="displayName" className="mb-1.5 block text-xs font-medium text-dark-on-surface-variant">
                Display name <span className="text-dark-outline">(optional)</span>
              </label>
              <input
                id="displayName"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Alex Carter"
                className="w-full rounded-xl border border-dark-outline-variant bg-dark-surface-container-low px-3.5 py-2.5 text-sm text-dark-on-surface placeholder-dark-outline transition-colors focus:border-dark-primary focus:outline-none"
              />
              {fieldErrors.displayName && (
                <p className="mt-1 text-xs text-loss">{fieldErrors.displayName}</p>
              )}
            </div>
          )}

          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-dark-on-surface-variant">
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="trader@example.com"
              className="w-full rounded-xl border border-dark-outline-variant bg-dark-surface-container-low px-3.5 py-2.5 text-sm text-dark-on-surface placeholder-dark-outline transition-colors focus:border-dark-primary focus:outline-none"
            />
            {fieldErrors.email && <p className="mt-1 text-xs text-loss">{fieldErrors.email}</p>}
          </div>

          <div>
            <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-dark-on-surface-variant">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={mode === 'register' ? 10 : 1}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'At least 10 characters' : 'Enter your password'}
              className="w-full rounded-xl border border-dark-outline-variant bg-dark-surface-container-low px-3.5 py-2.5 text-sm text-dark-on-surface placeholder-dark-outline transition-colors focus:border-dark-primary focus:outline-none"
            />
            {fieldErrors.password && <p className="mt-1 text-xs text-loss">{fieldErrors.password}</p>}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-dark-primary px-4 py-2.5 text-sm font-semibold text-dark-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? mode === 'login'
                ? 'Signing in…'
                : 'Creating account…'
              : mode === 'login'
                ? 'Sign in'
                : 'Create account'}
          </button>
        </form>

        {import.meta.env.DEV && mode === 'login' && (
          <div className="mt-6 rounded-xl border border-dark-outline-variant/60 bg-dark-surface-container-low p-3.5 text-xs text-dark-on-surface-variant">
            <div className="flex items-center justify-between">
              <span className="font-medium text-dark-on-surface">Dev seed account</span>
              <button
                type="button"
                onClick={() => {
                  setEmail('seed.alex@example.com');
                  setPassword('dev-only-password');
                }}
                className="font-medium text-dark-primary hover:underline"
              >
                Fill credentials
              </button>
            </div>
            <p className="mt-1 font-mono text-[11px] text-dark-on-surface-variant">
              seed.alex@example.com / dev-only-password
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

