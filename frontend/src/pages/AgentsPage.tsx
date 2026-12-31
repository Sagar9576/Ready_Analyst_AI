import React from 'react';
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileSpreadsheet,
  Loader2,
  PieChart,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AnalysisDashboard } from '../types';

const SEVEN_STAGES = [
  { step: 1, name: 'Data Understanding', desc: 'Schema, semantics & domain', icon: Database, agentIdx: 0 },
  { step: 2, name: 'Data Cleaning', desc: 'Nulls, duplicates & outliers', icon: ShieldCheck, agentIdx: 0 },
  { step: 3, name: 'Transformation', desc: 'Dates, features & encoding', icon: SlidersHorizontal, agentIdx: 1 },
  { step: 4, name: 'Exploratory Analysis', desc: 'Distributions & trends', icon: BarChart3, agentIdx: 1 },
  { step: 5, name: 'Statistical Analysis', desc: 'Tests & effect sizes', icon: TrendingUp, agentIdx: 2 },
  { step: 6, name: 'Visualization', desc: 'Dynamic charts & KPIs', icon: PieChart, agentIdx: 2 },
  { step: 7, name: 'Insight Reporting', desc: 'Narrative & PDF/Excel', icon: FileSpreadsheet, agentIdx: 3 },
];

export const AgentsPage: React.FC<{ analysis: AnalysisDashboard | null; onRefresh: () => void }> = ({
  analysis,
  onRefresh,
}) => {
  if (!analysis) {
    return (
      <div className="card-surface p-10 text-center space-y-2 max-w-lg mx-auto mt-10">
        <div className="w-10 h-10 rounded-xl bg-ed-sage text-ed-forest flex items-center justify-center mx-auto">
          <Cpu className="w-5 h-5" />
        </div>
        <h2 className="font-editorial text-xl font-semibold text-ed-ink">No Active AI Analysis</h2>
        <p className="text-xs text-ed-inkSecondary">
          Upload a dataset to monitor the 7-stage autonomous analytics pipeline in real time.
        </p>
      </div>
    );
  }

  const handleResume = async () => {
    await api.resumeAnalysis(analysis.id);
    onRefresh();
  };

  return (
    <div className="space-y-6 ra-page-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-ed-emerald">
            Autonomous Workflow Telemetry
          </span>
          <h1 className="font-editorial text-3xl font-semibold text-ed-ink mt-0.5">AI Analysis Pipeline</h1>
          <p className="text-xs text-ed-inkSecondary mt-1">
            7-stage workflow executed across 4 consolidated backend agents for{' '}
            <span className="font-semibold text-ed-ink">{analysis.dataset_name}</span>
          </p>
        </div>
        {analysis.status === 'failed' && (
          <button
            type="button"
            onClick={handleResume}
            className="btn-forest inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Resume Failed Workflow
          </button>
        )}
      </div>

      {/* Actual Progress Banner */}
      <div className="card-sage p-5 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-ed-ink">
            Backend Workflow Status: <span className="uppercase text-ed-forest">{analysis.status}</span>
          </span>
          <span className="tabular-nums text-ed-forest">{analysis.progress_percent}%</span>
        </div>
        <div className="w-full h-2 bg-ed-surface rounded-full overflow-hidden border border-[#C8D8CC]">
          <div
            className="h-full bg-ed-forest transition-all duration-300"
            style={{ width: `${analysis.progress_percent}%` }}
          />
        </div>
      </div>

      {/* 7-Stage Connected Workflow Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
        {SEVEN_STAGES.map((st) => {
          const Icon = st.icon;
          const mappedAgent = analysis.agents[st.agentIdx];
          const status = mappedAgent?.status || 'pending';
          const isDone = status === 'completed';
          const isRunning = status === 'running';
          const isFailed = status === 'failed';
          return (
            <div
              key={st.step}
              className={`p-3.5 rounded-xl border space-y-2 transition-colors ${
                isDone
                  ? 'bg-ed-surface border-ed-emerald/45 shadow-editorial'
                  : isRunning
                  ? 'bg-[#B8D2E8]/25 border-[#5586B8]/50'
                  : isFailed
                  ? 'bg-[#C65C55]/10 border-[#C65C55]/45'
                  : 'bg-ed-canvasSoft border-ed-border'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold text-ed-forest">0{st.step}</span>
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-ed-success" />
                ) : isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 text-ed-info animate-spin" />
                ) : isFailed ? (
                  <XCircle className="w-3.5 h-3.5 text-ed-error" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-ed-inkMuted" />
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 text-ed-forest shrink-0" />
                <div className="text-xs font-semibold text-ed-ink leading-tight">{st.name}</div>
              </div>
              <p className="text-[11px] text-ed-inkMuted leading-snug">{st.desc}</p>
            </div>
          );
        })}
      </div>

      {/* Detailed Execution Logs */}
      <div className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-widest text-ed-inkMuted">
          Agent Execution Telemetry & Decision Logs
        </h2>
        {analysis.agents.map((agent) => (
          <div key={agent.id} className="card-surface p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-ed-sage text-ed-forest flex items-center justify-center shrink-0">
                  <Cpu className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono font-bold text-ed-emerald">AGENT {agent.step_number}</span>
                    <h3 className="text-sm font-semibold text-ed-ink">{agent.agent_name}</h3>
                  </div>
                  <p className="text-xs text-ed-inkSecondary">{agent.current_task}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-ed-inkMuted flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {agent.duration_seconds.toFixed(2)}s
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                    agent.status === 'completed'
                      ? 'bg-ed-sage text-ed-forest'
                      : agent.status === 'running'
                      ? 'bg-[#B8D2E8]/40 text-[#2D5A85]'
                      : agent.status === 'failed'
                      ? 'bg-[#C65C55]/15 text-[#A3423C]'
                      : 'bg-ed-canvasSoft text-ed-inkMuted'
                  }`}
                >
                  {agent.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {agent.status === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {agent.status === 'failed' && <XCircle className="w-3.5 h-3.5" />}
                  {agent.status}
                </span>
              </div>
            </div>

            {agent.summary && (
              <div className="mt-3 pt-3 border-t border-ed-border space-y-1.5">
                <div className="text-xs text-ed-ink">
                  <span className="font-semibold text-ed-inkSecondary">Output Summary: </span>
                  {agent.summary}
                </div>
                {agent.reasoning && (
                  <div className="text-xs text-ed-inkSecondary">
                    <span className="font-semibold text-ed-inkMuted">Agent Reasoning: </span>
                    {agent.reasoning}
                  </div>
                )}
              </div>
            )}
            {agent.error_message && (
              <div className="mt-2 p-2.5 rounded-lg bg-[#C65C55]/12 border border-[#C65C55]/30 text-xs text-[#A3423C]">
                {agent.error_message}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
