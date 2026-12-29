import React from 'react';
import { Bot, CheckCircle2, Clock, Loader2, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../lib/api';
import type { AnalysisDashboard } from '../types';

export const AgentsPage: React.FC<{ analysis: AnalysisDashboard | null; onRefresh: () => void }> = ({
  analysis,
  onRefresh,
}) => {
  if (!analysis) {
    return (
      <div className="card-surface p-8 text-center text-sm text-slate-500">
        Upload a dataset to monitor the 4 cost-optimized AI agents in real time.
      </div>
    );
  }

  const handleResume = async () => {
    await api.resumeAnalysis(analysis.id);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">AI Agent Activity Monitor</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time execution status, duration, and decision reasoning for {analysis.dataset_name}
          </p>
        </div>
        {analysis.status === 'failed' && (
          <button
            onClick={handleResume}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Resume Failed Workflow
          </button>
        )}
      </div>

      {/* Overall progress */}
      <div className="card-surface p-5">
        <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-2">
          <span>Overall 4-Agent Consolidated Pipeline Progress</span>
          <span>{analysis.progress_percent}%</span>
        </div>
        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full bg-blue-600 transition-all duration-300" style={{ width: `${analysis.progress_percent}%` }} />
        </div>
      </div>

      {/* 7 Agents list */}
      <div className="space-y-3">
        {analysis.agents.map((agent) => (
          <div key={agent.id} className="card-surface p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-700">
                  <Bot className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-400">STEP {agent.step_number}</span>
                    <h3 className="text-sm font-semibold text-slate-900">{agent.agent_name}</h3>
                  </div>
                  <p className="text-xs text-slate-500">{agent.current_task}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-500 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {agent.duration_seconds.toFixed(2)}s
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium capitalize ${
                    agent.status === 'completed'
                      ? 'bg-emerald-50 text-emerald-700'
                      : agent.status === 'running'
                      ? 'bg-blue-50 text-blue-700'
                      : agent.status === 'failed'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-slate-100 text-slate-600'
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
              <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5">
                <div className="text-xs text-slate-800">
                  <span className="font-semibold text-slate-600">Output Summary: </span>
                  {agent.summary}
                </div>
                {agent.reasoning && (
                  <div className="text-xs text-slate-500">
                    <span className="font-semibold text-slate-600">Agent Reasoning: </span>
                    {agent.reasoning}
                  </div>
                )}
              </div>
            )}
            {agent.error_message && (
              <div className="mt-2 p-2.5 rounded-lg bg-rose-50 text-xs text-rose-700">{agent.error_message}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
