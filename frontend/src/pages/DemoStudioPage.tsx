import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Download,
  MessageSquareText,
  PieChart,
  PlayCircle,
  ShieldCheck,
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
  { id: 1, title: 'Upload a Dataset', desc: 'Load a CSV, Excel, or JSON file without exposing credentials or private keys.', tab: 'upload' as NavTab, icon: UploadCloud },
  { id: 2, title: 'Display Data Quality Audit', desc: 'Present original vs. cleaned counts, missing-value imputation, and quality score.', tab: 'overview' as NavTab, icon: ShieldCheck },
  { id: 3, title: 'Run 7-Stage AI Pipeline', desc: 'Show live backend execution status, timing, and analytical decision logs.', tab: 'agents' as NavTab, icon: Cpu },
  { id: 4, title: 'Build Interactive Dashboard', desc: 'Customize charts, apply slicers, drill down, and save your Ready Dash layout.', tab: 'powerbi' as NavTab, icon: PieChart },
  { id: 5, title: 'Ask the AI Analyst', desc: 'Demonstrate natural-language Q&A backed by verified dataset charts and caveats.', tab: 'overview' as NavTab, icon: MessageSquareText, openChat: true },
  { id: 6, title: 'Export Executive Report', desc: 'Download a validated 10-section PDF brief or formula-safe Excel workbook.', tab: 'reports' as NavTab, icon: Download },
];

export const DemoStudioPage: React.FC<DemoStudioPageProps> = ({ analysis, onNavigate, onOpenChat }) => {
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);

  const toggleStep = (id: number) => {
    setCompletedSteps((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-6 ra-page-enter">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-ed-sage text-ed-forest text-[11px] font-semibold mb-2">
            <PlayCircle className="w-3.5 h-3.5" />
            LinkedIn Showcase Mode
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-ed-ink">Product Walkthrough Studio</h1>
          <p className="text-xs text-ed-inkSecondary mt-1">
            A calm, presenter-ready sequence for recording Ready Analyst AI end-to-end against your live backend.
          </p>
        </div>

        <div className="card-sage px-4 py-3 text-xs flex items-center gap-3">
          <div>
            <div className="font-semibold text-ed-forest">
              Active Dataset: {analysis?.dataset_name || 'Select or upload a sample dataset'}
            </div>
            <div className="text-[11px] text-ed-inkSecondary mt-0.5">
              Safe presenter view — credentials and private keys are never rendered.
            </div>
          </div>
        </div>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        {WALKTHROUGH_STEPS.map((step, idx) => {
          const Icon = step.icon;
          const done = completedSteps.includes(step.id);
          return (
            <div
              key={step.id}
              className={`p-5 rounded-xl border flex flex-col justify-between gap-4 transition-all ${
                done
                  ? 'bg-ed-sage/70 border-ed-emerald'
                  : idx % 2 === 0
                  ? 'card-surface'
                  : 'bg-ed-canvasSoft border-ed-border'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-ed-forest">STEP 0{step.id}</span>
                  <button
                    type="button"
                    onClick={() => toggleStep(step.id)}
                    className={`p-1 rounded-full transition-colors ${
                      done ? 'text-ed-forest' : 'text-ed-inkMuted hover:text-ed-ink'
                    }`}
                    title={done ? 'Mark incomplete' : 'Mark complete'}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-ed-sage text-ed-forest flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-semibold text-ed-ink">{step.title}</h3>
                </div>
                <p className="text-xs text-ed-inkSecondary leading-relaxed">{step.desc}</p>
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
                className="w-full py-2 px-3 rounded-lg border border-ed-border bg-ed-surface hover:bg-ed-forest hover:text-[#FDFDFC] hover:border-ed-forest text-xs font-semibold text-ed-ink inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                Open Step
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
