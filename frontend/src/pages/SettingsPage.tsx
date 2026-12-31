import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, KeyRound, Shield } from 'lucide-react';
import { api } from '../lib/api';

export const SettingsPage: React.FC = () => {
  const [health, setHealth] = useState<{ status: string; app: string; llm_connected: boolean; gemini_model: string } | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
  }, []);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwMessage(null);
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword) ||
      !/[^A-Za-z0-9]/.test(newPassword)
    ) {
      setPwError('Password must be at least 8 characters and include uppercase, lowercase, a number, and a special symbol.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('New password and confirmation do not match.');
      return;
    }
    setPwSaving(true);
    try {
      const res: any = await api.changePassword(currentPassword, newPassword);
      if (res.access_token) {
        localStorage.setItem('Ready Analyst_token', res.access_token);
      }
      setPwMessage(res.message || 'Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setPwError(err.message || 'Failed to update password.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Platform Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">Account password, AI engine configuration, and security status.</p>
      </div>

      {/* Change Password */}
      <form onSubmit={handleChangePassword} className="card-surface p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <KeyRound className="w-4 h-4 text-blue-600" />
          Change Password
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-medium text-slate-600 mb-1">Current Password</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 mb-1">Confirm New Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
        {pwError && <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{pwError}</div>}
        {pwMessage && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">{pwMessage}</div>}
        <button
          type="submit"
          disabled={pwSaving}
          className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {pwSaving ? 'Updating...' : 'Update Password'}
        </button>
      </form>

      <div className="card-surface p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Cpu className="w-4 h-4 text-blue-600" />
          AI &amp; Analytics Engine Status
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500">Backend API</div>
            <div className="mt-1 font-semibold text-emerald-700 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {health?.status === 'ok' ? 'Connected' : 'Checking...'}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
            <div className="text-slate-500">Zero-Cost AI Engine (Ollama / Python)</div>
            <div className="mt-1 font-semibold text-slate-800">
              {health?.llm_connected
                ? `Active (${(health as any).llm_provider}: ${(health as any).llm_model})`
                : 'Deterministic Python Mode ($0 Cost — Start Ollama locally for LLM)'}
            </div>
          </div>
        </div>
      </div>

      <div className="card-surface p-5 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Shield className="w-4 h-4 text-emerald-600" />
          Security &amp; Data Governance
        </div>
        <ul className="text-xs text-slate-600 space-y-1.5 list-disc pl-5">
          <li>Original uploaded datasets are stored immutably and never overwritten.</li>
          <li>API keys remain strictly server-side and are never exposed to the browser.</li>
          <li>Uploaded files are validated by extension, size limit (50 MB), and safe parsing without code execution.</li>
        </ul>
      </div>
    </div>
  );
};
