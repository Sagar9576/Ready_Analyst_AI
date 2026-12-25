import React from 'react';
import { ArrowRight, Clock, ShieldCheck } from 'lucide-react';
import type { AnalysisSummary } from '../types';

interface HistoryPageProps {
  analyses: AnalysisSummary[];
  activeId?: string;
  onSelect: (id: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ analyses, activeId, onSelect }) => {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Analysis History</h1>
        <p className="text-sm text-slate-500 mt-0.5">Browse and reopen any previous autonomous analysis run.</p>
      </div>

      {analyses.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">No analyses yet. Upload a dataset to begin.</div>
      ) : (
        <div className="card-surface overflow-hidden">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500 uppercase">
              <tr>
                <th className="px-5 py-3">Dataset</th>
                <th className="px-5 py-3">Domain</th>
                <th className="px-5 py-3">Quality Score</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Created</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {analyses.map((a) => (
                <tr key={a.id} className={`hover:bg-slate-50 ${activeId === a.id ? 'bg-blue-50/40' : ''}`}>
                  <td className="px-5 py-3.5 font-medium text-slate-900">{a.dataset_name}</td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">{a.detected_domain}</td>
                  <td className="px-5 py-3.5 text-xs font-medium text-slate-700">
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      {a.data_quality_score}/100
                    </span>
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${
                        a.status === 'completed'
                          ? 'bg-emerald-50 text-emerald-700'
                          : a.status === 'failed'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {a.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {new Date(a.created_at).toLocaleString()}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      onClick={() => onSelect(a.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      Open
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
