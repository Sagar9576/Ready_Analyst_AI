import React, { useState } from 'react';
import { ArrowLeft, Lock, Mail, ShieldCheck, User as UserIcon } from 'lucide-react';
import { api } from '../lib/api';
import type { User } from '../types';
import { BrandMark, ThemeSwitcher } from './BrandMark';

interface AuthScreenProps {
  initialMode?: 'login' | 'register';
  onAuthenticated: (user: User, token: string) => void;
  onBackToLanding?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'login',
  onAuthenticated,
  onBackToLanding,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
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
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register(email, fullName, password);
      localStorage.setItem('Ready Analyst_token', res.access_token);
      onAuthenticated(res.user, res.access_token);
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ra-bg text-ra-text flex flex-col relative overflow-hidden">
      {/* Ambient Midnight Emerald Glow */}
      <div
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[640px] h-[360px] rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, #10B981 0%, transparent 70%)' }}
      />

      {/* Top Bar */}
      <div className="relative z-10 px-6 py-4 flex items-center justify-between max-w-6xl w-full mx-auto">
        {onBackToLanding ? (
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ra-textSecondary hover:text-emeraldBrand-primary transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Home
          </button>
        ) : (
          <div />
        )}
        <ThemeSwitcher />
      </div>

      {/* Centered Card */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md card-surface p-8 space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <BrandMark showTagline />
            <p className="text-xs text-ra-textSecondary max-w-xs">
              {mode === 'login'
                ? 'Sign in to access your autonomous BI, SQL, MIS & analytics workspace.'
                : 'Create your private workspace to start analyzing datasets autonomously.'}
            </p>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-xl bg-ra-bgSecondary border border-ra-border text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-lg transition-colors ${
                mode === 'login' ? 'bg-ra-surface text-emeraldBrand-primary shadow-sm' : 'text-ra-textMuted'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-lg transition-colors ${
                mode === 'register' ? 'bg-ra-surface text-emeraldBrand-primary shadow-sm' : 'text-ra-textMuted'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-ra-textSecondary mb-1.5">Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-ra-textMuted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-ra-border bg-ra-bgSecondary text-ra-text rounded-xl focus:outline-none focus:ring-2 focus:ring-emeraldBrand-primary/30 focus:border-emeraldBrand-primary"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-ra-textSecondary mb-1.5">Work Email</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ra-textMuted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="analyst@company.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-ra-border bg-ra-bgSecondary text-ra-text rounded-xl focus:outline-none focus:ring-2 focus:ring-emeraldBrand-primary/30 focus:border-emeraldBrand-primary"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-ra-textSecondary mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-ra-textMuted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-ra-border bg-ra-bgSecondary text-ra-text rounded-xl focus:outline-none focus:ring-2 focus:ring-emeraldBrand-primary/30 focus:border-emeraldBrand-primary"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-500/30 text-xs text-rose-400">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-emerald w-full py-2.5 text-sm disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In to Workspace' : 'Create Free Account'}
            </button>
          </form>

          <div className="pt-2 border-t border-ra-border flex items-center justify-center gap-2 text-[11px] text-ra-textMuted">
            <ShieldCheck className="w-3.5 h-3.5 text-emeraldBrand-primary" />
            Isolated tenant workspaces with JWT refresh-token rotation
          </div>
        </div>
      </div>
    </div>
  );
};
