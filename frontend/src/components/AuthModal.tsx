import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User as UserIcon } from 'lucide-react';
import { api, storeAuthTokens } from '../lib/api';
import type { User } from '../types';
import { BrandMark } from './BrandMark';

interface AuthScreenProps {
  initialMode?: 'login' | 'register';
  onAuthenticated: (user: User, token: string) => void;
  onBackToLanding?: () => void;
  onSwitchMode?: (mode: 'login' | 'register') => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'login',
  onAuthenticated,
  onBackToLanding,
  onSwitchMode,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setShowPassword(false);
    setEmail('');
    setPassword('');
    setFullName('');
  }, [initialMode]);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [slowWakeup, setSlowWakeup] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setSlowWakeup(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowWakeup(true), 3500);
    return () => window.clearTimeout(timer);
  }, [loading]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && fullName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (
      mode === 'register' &&
      (password.length < 8 ||
        !/[A-Z]/.test(password) ||
        !/[a-z]/.test(password) ||
        !/[0-9]/.test(password) ||
        !/[^A-Za-z0-9]/.test(password))
    ) {
      setError('Password must be at least 8 characters and include uppercase, lowercase, a number, and a special symbol.');
      return;
    }
    setShowPassword(false);
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const res =
        mode === 'login'
          ? await api.login(cleanEmail, password)
          : await api.register(cleanEmail, fullName.trim(), password);
      storeAuthTokens(res.access_token, res.refresh_token);
      if (typeof window !== 'undefined' && 'PasswordCredential' in window && navigator.credentials?.store) {
        try {
          const PasswordCredentialCtor = (window as any).PasswordCredential;
          const cred = new PasswordCredentialCtor({
            id: cleanEmail,
            password,
            name: res.user?.full_name || cleanEmail,
          });
          await navigator.credentials.store(cred);
        } catch {
          // Ignore if browser declines credential prompt
        }
      }
      onAuthenticated(res.user, res.access_token);
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ed-canvas text-ed-ink flex flex-col">
      <div className="px-6 py-5 flex items-center justify-between max-w-6xl w-full mx-auto">
        {onBackToLanding ? (
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-ed-inkSecondary hover:text-ed-forest transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        ) : (
          <div />
        )}
      </div>

      <div className="flex-1 flex items-center justify-center p-4 pb-16">
        <div className="w-full max-w-md card-surface p-8 sm:p-9 space-y-6 shadow-editorial-lg">
          <div className="space-y-3 text-center flex flex-col items-center">
            <BrandMark showTagline />
            <h1 className="font-editorial text-2xl font-semibold text-ed-ink pt-1">
              {mode === 'login' ? 'Welcome back' : 'Create your workspace'}
            </h1>
            <p className="text-xs text-ed-inkSecondary max-w-xs leading-relaxed">
              {mode === 'login'
                ? 'Sign in to access your datasets, dashboards, SQL Lab, and executive reports.'
                : 'Set up your private analytics workspace in seconds.'}
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-lg bg-ed-canvasSoft border border-ed-border text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
                setShowPassword(false);
                setEmail('');
                setPassword('');
                onSwitchMode?.('login');
              }}
              className={`py-2 rounded-md transition-colors ${
                mode === 'login' ? 'bg-ed-surface text-ed-forest shadow-sm' : 'text-ed-inkMuted hover:text-ed-ink'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setShowPassword(false);
                setEmail('');
                setPassword('');
                setFullName('');
                onSwitchMode?.('register');
              }}
              className={`py-2 rounded-md transition-colors ${
                mode === 'register' ? 'bg-ed-surface text-ed-forest shadow-sm' : 'text-ed-inkMuted hover:text-ed-ink'
              }`}
            >
              Create Account
            </button>
          </div>

          <form key={mode} method="post" onSubmit={handleSubmit} autoComplete={mode === 'login' ? 'on' : 'off'} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-ed-inkSecondary mb-1.5">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-ed-inkMuted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-fullname"
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-ed-border bg-ed-canvasSoft text-ed-ink rounded-lg focus:outline-none focus:ring-2 focus:ring-ed-emerald/25 focus:border-ed-emerald"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-ed-inkSecondary mb-1.5">Work Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ed-inkMuted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  name={mode === 'login' ? 'username' : 'email'}
                  type="email"
                  autoComplete={mode === 'login' ? 'username' : 'email'}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@company.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-ed-border bg-ed-canvasSoft text-ed-ink rounded-lg focus:outline-none focus:ring-2 focus:ring-ed-emerald/25 focus:border-ed-emerald"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-ed-inkSecondary mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-ed-inkMuted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-ed-border bg-ed-canvasSoft text-ed-ink rounded-lg focus:outline-none focus:ring-2 focus:ring-ed-emerald/25 focus:border-ed-emerald"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-ed-inkMuted hover:text-ed-forest focus:outline-none focus:ring-2 focus:ring-ed-emerald/30 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-[#C65C55]/10 border border-[#C65C55]/30 text-xs text-[#A3423C]">
                {error}
              </div>
            )}

            <button type="submit" disabled={loading} className="btn-forest w-full py-2.5 text-sm disabled:opacity-50">
              {loading ? (slowWakeup ? 'Waking up server...' : 'Authenticating...') : mode === 'login' ? 'Sign In to Workspace' : 'Create Free Workspace'}
            </button>

            {slowWakeup && (
              <div className="p-2.5 rounded-lg bg-[#E3EAE3] border border-[#C7D8C5] text-[11px] text-[#174B3A] text-center leading-relaxed">
                Waking up the free-tier analytics server — first request after inactivity can take ~30 seconds.
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
