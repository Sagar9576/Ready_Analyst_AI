import React, { useEffect, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { api } from '../lib/api';
import type { PreviewResponse } from '../types';

export const DataExplorer: React.FC<{ datasetId: string }> = React.memo(({ datasetId }) => {
  const [version, setVersion] = useState<'cleaned' | 'original'>('cleaned');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<string | undefined>(undefined);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 250);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .previewDataset(datasetId, { version, page, pageSize: 15, search: debouncedSearch, sortBy, sortDir })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [datasetId, version, page, debouncedSearch, sortBy, sortDir]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="card-surface p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Data Explorer</h3>
          <p className="text-xs text-slate-500">
            Inspect, search, sort, and compare original vs. cleaned records ({data?.total?.toLocaleString() ?? 0} rows)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
            {(['cleaned', 'original'] as const).map((v) => (
              <button
                key={v}
                onClick={() => {
                  setVersion(v);
                  setPage(1);
                }}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                  version === v ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search records..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200/80 rounded-lg">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              {(data?.columns || []).map((col) => (
                <th
                  key={col}
                  onClick={() => toggleSort(col)}
                  className="px-3 py-2.5 font-semibold text-slate-600 whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none"
                >
                  <span className="inline-flex items-center gap-1">
                    {col}
                    <ArrowUpDown className="w-3 h-3 text-slate-400" />
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !data ? (
              <tr>
                <td className="p-6 text-center text-slate-400" colSpan={10}>
                  Loading dataset preview...
                </td>
              </tr>
            ) : (data?.rows || []).length === 0 ? (
              <tr>
                <td className="p-6 text-center text-slate-400" colSpan={Math.max(1, data?.columns.length || 1)}>
                  No matching records found.
                </td>
              </tr>
            ) : (
              data?.rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  {data.columns.map((col) => (
                    <td key={col} className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-[220px] truncate">
                      {row[col] === null || row[col] === undefined ? (
                        <span className="text-slate-300 italic">null</span>
                      ) : (
                        String(row[col])
                      )}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between mt-3 text-xs text-slate-500">
        <span>
          Page {page} of {totalPages}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-md border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-md border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
});
