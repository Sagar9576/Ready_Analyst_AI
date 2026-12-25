import React, { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, Shield } from 'lucide-react';
import { api } from '../lib/api';

export const SettingsPage: React.FC = () => {
  const [health, setHealth] = useState<{ status: string; app: string; llm_connected: boolean; gemini_model: string } | null>(null);

  useEffect(() => {
    api.health().then(setHealth).catch(() => {});
  }, []);

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Platform Settings</h1>
        <p className="text-sm text-slate-500 mt-0.5">System health, AI engine configuration, and security status.</p>
      </div>

      <div className="card-surface p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Cpu className="w-4 h-4 text-blue-600" />
          AI & Analytics Engine Status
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
            <div className="text-slate-500">Gemini LLM Integration</div>
            <div className="mt-1 font-semibold text-slate-800">
              {health?.llm_connected ? `Active (${health.gemini_model})` : 'Deterministic Mode (Set GEMINI_API_KEY in .env)'}
            </div>
          </div>
        </div>
      </div>

      <div className="card-surface p-5 space-y-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Shield className="w-4 h-4 text-emerald-600" />
          Security & Data Governance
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
