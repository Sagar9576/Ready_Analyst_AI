import React from 'react';
import {
  BarChart3,
  Bot,
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  Loader2,
  PieChart,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AnalysisDashboard } from '../types';

const SEVEN_STAGES = [
  { step: 1, name: 'Data Understanding', desc: 'Schema, column semantics & domain detection', icon: Database, agentIdx: 0 },
  { step: 2, name: 'Data Cleaning', desc: 'Missing values, duplicates, invalid rows & outliers', icon: ShieldCheck, agentIdx: 0 },
  { step: 3, name: 'Data Transformation', desc: 'Date parsing, encoding & feature engineering', icon: Wand2, agentIdx: 1 },
  { step: 4, name: 'Exploratory Data Analysis', desc: 'Distributions, quartiles, trends & group comparisons', icon: BarChart3, agentIdx: 1 },
  { step: 5, name: 'Statistical Analysis', desc: 'Correlations, ANOVA, hypothesis tests & effect sizes', icon: Sparkles, agentIdx: 2 },
  { step: 6, name: 'Visualization', desc: 'Domain-matched dynamic charts & KPIs', icon: PieChart, agentIdx: 2 },
  { step: 7, name: 'Insight Reporting', desc: 'Executive narrative, recommendations & exports', icon: FileSpreadsheet, agentIdx: 3 },
];

export const AgentsPage: React.FC<{ analysis: AnalysisDashboard | null; onRefresh: () => void }> = ({
  analysis,
  onRefresh,
}) => {
  if (!analysis) {
    return (
      <div className="card-surface p-10 text-center space-y-2 max-w-lg mx-auto mt-10">
        <Bot className="w-8 h-8 text-emeraldBrand-primary mx-auto" />
        <h2 className="text-base font-bold text-ra-text">No Active AI Analysis</h2>
        <p className="text-xs text-ra-textSecondary">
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ra-text">AI Analysis Pipeline</h1>
          <p className="text-xs text-ra-textSecondary mt-1">
            7-stage autonomous workflow executed via 4 consolidated backend agents for{' '}
            <span className="font-semibold text-ra-text">{analysis.dataset_name}</span>
          </p>
        </div>
        {analysis.status === 'failed' && (
          <button
            type="button"
            onClick={handleResume}
            className="btn-emerald inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Resume Failed Workflow
          </button>
        )}
      </div>

      {/* Actual Progress Banner (never fabricated) */}
      <div className="card-surface p-5 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-semibold">
          <span className="text-ra-text">
            Backend Workflow Status:{' '}
            <span className="uppercase text-emeraldBrand-primary">{analysis.status}</span>
          </span>
          <span className="tabular-nums text-ra-textSecondary">{analysis.progress_percent}%</span>
        </div>
        <div className="w-full h-2.5 bg-ra-bgSecondary rounded-full overflow-hidden border border-ra-border">
          <div
            className="h-full bg-emeraldBrand-primary transition-all duration-300"
            style={{ width: `${analysis.progress_percent}%` }}
          />
        </div>
      </div>

      {/* 7-Stage Visual Overview */}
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
              className={`card-surface p-3.5 space-y-2 ${
                isDone
                  ? 'border-emerald-500/40'
                  : isRunning
                  ? 'border-blue-500/50'
                  : isFailed
                  ? 'border-rose-500/50'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold text-ra-textMuted">0{st.step}</span>
                {isDone ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emeraldBrand-primary" />
                ) : isRunning ? (
                  <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin" />
                ) : isFailed ? (
                  <XCircle className="w-3.5 h-3.5 text-rose-500" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-ra-textMuted" />
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 text-emeraldBrand-primary shrink-0" />
                <div className="text-xs font-bold text-ra-text leading-tight">{st.name}</div>
              </div>
              <p className="text-[11px] text-ra-textMuted leading-snug">{st.desc}</p>
            </div>
          );
        })}
      </div>

      {/* Detailed Backend Agent Execution Logs */}
      <div className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ra-textMuted">
          Agent Execution Telemetry & Decision Logs
        </h2>
        {analysis.agents.map((agent) => (
          <div key={agent.id} className="card-surface p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emeraldBrand-primary flex items-center justify-center border border-emerald-500/25 shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono font-bold text-emeraldBrand-primary">
                      AGENT {agent.step_number}
                    </span>
                    <h3 className="text-sm font-bold text-ra-text">{agent.agent_name}</h3>
                  </div>
                  <p className="text-xs text-ra-textSecondary">{agent.current_task}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-ra-textMuted flex items-center gap-1 tabular-nums">
                  <Clock className="w-3.5 h-3.5" />
                  {agent.duration_seconds.toFixed(2)}s
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                    agent.status === 'completed'
                      ? 'bg-emerald-500/15 text-emeraldBrand-primary border border-emerald-500/30'
                      : agent.status === 'running'
                      ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                      : agent.status === 'failed'
                      ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                      : 'bg-ra-bgSecondary text-ra-textMuted border border-ra-border'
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
              <div className="mt-3 pt-3 border-t border-ra-border space-y-1.5">
                <div className="text-xs text-ra-text">
                  <span className="font-semibold text-ra-textSecondary">Output Summary: </span>
                  {agent.summary}
                </div>
                {agent.reasoning && (
                  <div className="text-xs text-ra-textSecondary">
                    <span className="font-semibold text-ra-textMuted">Agent Reasoning: </span>
                    {agent.reasoning}
                  </div>
                )}
              </div>
            )}
            {agent.error_message && (
              <div className="mt-2 p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-400">
                {agent.error_message}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
