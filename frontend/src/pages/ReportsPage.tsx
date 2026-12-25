import React from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { api } from '../lib/api';
import type { AnalysisSummary } from '../types';

export const ReportsPage: React.FC<{ analyses: AnalysisSummary[] }> = ({ analyses }) => {
  const completed = analyses.filter((a) => a.status === 'completed');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Executive Reports</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Download board-ready PDF summaries and multi-sheet Excel workbooks with cleaned data and statistics.
        </p>
      </div>

      {completed.length === 0 ? (
        <div className="card-surface p-8 text-center text-sm text-slate-500">
          Complete an analysis to generate downloadable PDF and Excel reports.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {completed.map((a) => (
            <div key={a.id} className="card-surface p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">{a.dataset_name}</h3>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{a.detected_domain}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  Quality Score: {a.data_quality_score}/100 • Generated {new Date(a.created_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => api.downloadReport(a.id, 'pdf', `${a.dataset_name}_Report.pdf`)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Download PDF
                  <Download className="w-3 h-3" />
                </button>
                <button
                  onClick={() => api.downloadReport(a.id, 'excel', `${a.dataset_name}_Report.xlsx`)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                  Download Excel
                  <Download className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
