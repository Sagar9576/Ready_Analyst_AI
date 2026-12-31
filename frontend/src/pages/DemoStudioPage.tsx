import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Download,
  MessageSquareText,
  PieChart,
  PlayCircle,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import type { AnalysisDashboard } from '../types';
import type { NavTab } from '../components/Sidebar';

interface DemoStudioPageProps {
  analysis: AnalysisDashboard | null;
  onNavigate: (tab: NavTab) => void;
  onOpenChat: () => void;
}

const WALKTHROUGH_STEPS = [
  { id: 1, title: 'Upload or Select Dataset', desc: 'Load a CSV, Excel, or JSON dataset cleanly without exposing private credentials.', tab: 'upload' as NavTab, icon: UploadCloud },
  { id: 2, title: 'Inspect Data Quality & Reconciliation', desc: 'Review missing values, duplicates removed, and documented quality score.', tab: 'overview' as NavTab, icon: ShieldCheck },
  { id: 3, title: 'Monitor 7-Stage AI Pipeline', desc: 'Show live execution status, duration, and reasoning for every analytical stage.', tab: 'agents' as NavTab, icon: Bot },
  { id: 4, title: 'Customize in Ready Dash Builder', desc: 'Drag, resize, switch chart types, apply slicers, and save dashboard layouts.', tab: 'powerbi' as NavTab, icon: PieChart },
  { id: 5, title: 'Ask AI Analyst Questions', desc: 'Demonstrate grounded natural-language Q&A with evidence charts and caveats.', tab: 'overview' as NavTab, icon: MessageSquareText, openChat: true },
  { id: 6, title: 'Export Validated PDF / Excel Report', desc: 'Download an audit-checked executive report ready for stakeholders.', tab: 'reports' as NavTab, icon: Download },
];

export const DemoStudioPage: React.FC<DemoStudioPageProps> = ({ analysis, onNavigate, onOpenChat }) => {
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);

  const toggleStep = (id: number) => {
    setCompletedSteps((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-6 ra-page-enter">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emeraldBrand-primary text-[11px] font-semibold mb-2">
            <PlayCircle className="w-3.5 h-3.5" />
            LinkedIn Screen-Recording Walkthrough
          </div>
          <h1 className="text-2xl font-bold text-ra-text">Demo Studio</h1>
          <p className="text-xs text-ra-textSecondary mt-1">
            Follow this clean 6-step presenter flow to showcase Ready Analyst AI end-to-end using your real backend workspace.
          </p>
        </div>

        <div className="card-surface px-4 py-2.5 text-xs flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-emeraldBrand-primary" />
          <div>
            <div className="font-semibold text-ra-text">
              Active Demo Dataset: {analysis?.dataset_name || 'None uploaded yet'}
            </div>
            <div className="text-[11px] text-ra-textMuted">
              Safe presenter mode — API keys and credentials are never rendered.
            </div>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {WALKTHROUGH_STEPS.map((step) => {
          const Icon = step.icon;
          const done = completedSteps.includes(step.id);
          return (
            <div
              key={step.id}
              className={`card-surface p-5 flex flex-col justify-between gap-4 ${
                done ? 'border-emeraldBrand-primary/60' : ''
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-emeraldBrand-primary">
                    STEP 0{step.id}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleStep(step.id)}
                    className={`p-1 rounded-full transition-colors ${
                      done ? 'text-emeraldBrand-primary' : 'text-ra-textMuted hover:text-ra-text'
                    }`}
                    title={done ? 'Mark incomplete' : 'Mark complete'}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emeraldBrand-primary flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-bold text-ra-text">{step.title}</h3>
                </div>
                <p className="text-xs text-ra-textSecondary leading-relaxed">{step.desc}</p>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!completedSteps.includes(step.id)) toggleStep(step.id);
                  if (step.openChat) {
                    onOpenChat();
                  } else {
                    onNavigate(step.tab);
                  }
                }}
                className="w-full py-2 px-3 rounded-xl border border-ra-border bg-ra-bgSecondary hover:border-emeraldBrand-primary/50 hover:text-emeraldBrand-primary text-xs font-semibold text-ra-text inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                Launch Step
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
