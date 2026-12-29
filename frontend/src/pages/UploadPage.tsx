import React, { useState } from 'react';
import { CheckCircle2, FileSpreadsheet, UploadCloud } from 'lucide-react';
import { api } from '../lib/api';

interface UploadPageProps {
  onUploaded: (analysisId: string) => void;
}

export const UploadPage: React.FC<UploadPageProps> = ({ onUploaded }) => {
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadDataset(file, name || undefined);
      onUploaded(res.analysis_id);
    } catch (err: any) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Upload Dataset</h1>
        <p className="text-sm text-slate-500 mt-1">
          Drop a CSV, XLSX, XLS, or JSON file. Ready Analyst AI will automatically run all 4 consolidated AI agents.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="card-surface p-6 space-y-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) {
              setFile(dropped);
              if (!name) setName(dropped.name.replace(/\.[^/.]+$/, ''));
            }
          }}
          className={`border-2 border-dashed rounded-xl p-10 text-center transition-colors ${
            dragging ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 hover:border-slate-300 bg-slate-50/40'
          }`}
        >
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
            {file ? <FileSpreadsheet className="w-6 h-6" /> : <UploadCloud className="w-6 h-6" />}
          </div>
          {file ? (
            <div>
              <div className="text-sm font-semibold text-slate-900">{file.name}</div>
              <div className="text-xs text-slate-500 mt-1">{(file.size / 1024).toFixed(1)} KB ready for analysis</div>
            </div>
          ) : (
            <div>
              <div className="text-sm font-medium text-slate-700">Drag & drop your dataset here</div>
              <div className="text-xs text-slate-500 mt-1">Supports CSV, XLSX, XLS, JSON up to 50 MB</div>
            </div>
          )}
          <label className="inline-block mt-4 px-4 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
            Browse Files
            <input
              type="file"
              accept=".csv,.xlsx,.xls,.json"
              className="hidden"
              onChange={(e) => {
                const selected = e.target.files?.[0];
                if (selected) {
                  setFile(selected);
                  if (!name) setName(selected.name.replace(/\.[^/.]+$/, ''));
                }
              }}
            />
          </label>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">Dataset Display Name (Optional)</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Q4 Regional Sales Performance"
            className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
          />
        </div>

        {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}

        <button
          type="submit"
          disabled={!file || uploading}
          className="w-full py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors"
        >
          {uploading ? 'Uploading & Launching 4 AI Agents...' : 'Start Autonomous 4-Agent Analysis'}
        </button>
      </form>

      <div className="card-surface p-5">
        <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
          What Happens Automatically
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-600">
          {[
            '1. Schema & Domain Understanding',
            '2. Non-destructive Data Cleaning',
            '3. Feature Engineering & Scaling',
            '4. Exploratory Data Analysis',
            '5. Statistical Hypothesis Testing',
            '6. Dynamic Chart Selection',
            '7. Executive Insights, PDF & Excel',
          ].map((step) => (
            <div key={step} className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{step}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
