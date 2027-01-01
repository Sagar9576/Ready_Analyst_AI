import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { api, ApiError, isAbortError } from '../lib/api';
import type { PreviewResponse } from '../types';

const PAGE_SIZE = 15;

interface ExplorerError {
  message: string;
  code?: string;
  canRecover?: boolean;
}

export const DataExplorer: React.FC<{ datasetId: string }> = React.memo(({ datasetId }) => {
  const [version, setVersion] = useState<'original' | 'cleaned'>('cleaned');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState<string | undefined>(undefined);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ExplorerError | null>(null);
  const [recovering, setRecovering] = useState(false);
  const [restoringOriginal, setRestoringOriginal] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const [syncedDatasetId, setSyncedDatasetId] = useState(datasetId);

  const requestSeqRef = useRef(0);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Synchronously reset explorer query params when switching datasets so we NEVER fire a request
  // for Dataset B carrying Dataset A's stale page, search, or sortBy column.
  useEffect(() => {
    if (syncedDatasetId !== datasetId) {
      setSearch('');
      setDebouncedSearch('');
      setSortBy(undefined);
      setSortDir('asc');
      setPage(1);
      setData(null);
      setError(null);
      setRecovering(false);
      setRestoringOriginal(false);
      setSyncedDatasetId(datasetId);
    }
  }, [datasetId, syncedDatasetId]);

  // Debounce search and reset pagination atomically when the search query settles
  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch((prev) => {
        if (prev !== search) {
          setPage(1);
        }
        return search;
      });
    }, 250);
    return () => window.clearTimeout(t);
  }, [search]);

  // Fetch active tab & dataset preview with AbortController + monotonic request sequencing
  useEffect(() => {
    if (syncedDatasetId !== datasetId) return;
    if (!datasetId) {
      setData(null);
      setError({ message: 'No dataset selected.' });
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const seq = ++requestSeqRef.current;

    setLoading(true);
    setError(null);

    api
      .previewDataset(
        datasetId,
        {
          version,
          page,
          pageSize: PAGE_SIZE,
          search: debouncedSearch.trim() || undefined,
          sortBy,
          sortDir,
        },
        { signal: controller.signal }
      )
      .then((res) => {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        // Strict identity guard: only accept responses matching the active dataset and requested version
        if (res.dataset_id !== datasetId || res.version !== version) return;
        setData(res);
        setError(null);
        if (res.page && res.page !== page) {
          setPage(res.page);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err) || seq !== requestSeqRef.current) return;
        setData(null);
        if (err instanceof ApiError) {
          setError({
            message: err.message,
            code: err.code,
            canRecover: err.canRecover,
          });
        } else {
          setError({
            message: err instanceof Error ? err.message : 'Failed to load dataset records.',
          });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [datasetId, syncedDatasetId, version, page, debouncedSearch, sortBy, sortDir, retryNonce]);

  const handleVersionSwitch = (nextVersion: 'original' | 'cleaned') => {
    if (nextVersion === version) return;
    setVersion(nextVersion);
    setPage(1);
    setSortBy(undefined);
    setSortDir('asc');
    setData(null);
    setError(null);
  };

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleRetry = () => {
    setError(null);
    setData(null);
    setLoading(true);
    setRetryNonce((n) => n + 1);
  };

  const handleRestoreOriginalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !datasetId || restoringOriginal) return;
    setRestoringOriginal(true);
    setError(null);
    try {
      await api.restoreOriginalFile(datasetId, file);
      if (version === 'cleaned') {
        await api.rebuildCleanedDataset(datasetId);
      }
      setPage(1);
      setRetryNonce((n) => n + 1);
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ message: err.message, code: err.code, canRecover: err.canRecover });
      } else {
        setError({ message: err instanceof Error ? err.message : 'Failed to restore original dataset file.' });
      }
    } finally {
      setRestoringOriginal(false);
    }
  };

  const handleRebuildCleaned = async () => {
    if (!datasetId || recovering) return;
    setRecovering(true);
    setError(null);
    try {
      await api.rebuildCleanedDataset(datasetId);
      setPage(1);
      setRetryNonce((n) => n + 1);
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ message: err.message, code: err.code, canRecover: err.canRecover });
      } else {
        setError({ message: err instanceof Error ? err.message : 'Failed to rebuild cleaned dataset.' });
      }
    } finally {
      setRecovering(false);
    }
  };

  const total = data?.total ?? 0;
  const totalRecords = data?.total_records ?? total;
  const totalPages = data ? Math.max(1, data.total_pages ?? Math.ceil(total / (data.page_size || PAGE_SIZE))) : 1;
  const columns = data?.columns ?? [];
  const rows = data?.rows ?? [];
  const startRecord = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endRecord = total === 0 ? 0 : Math.min(page * PAGE_SIZE, total);
  const isCleaningNotCompleted = error?.code === 'cleaning_not_completed';
  const activeVersionLabel = version === 'original' ? 'Original Data' : 'Cleaned Data';

  return (
    <div className="card-surface p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">Data Explorer</h3>
            {data && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#E3EAE3] text-[#174B3A]">
                {activeVersionLabel} · {columns.length} cols
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {data
              ? debouncedSearch.trim()
                ? `Showing ${total.toLocaleString()} matching of ${totalRecords.toLocaleString()} records`
                : `Inspect, search, sort, and compare original vs. cleaned records (${total.toLocaleString()} rows)`
              : loading
              ? `Loading ${activeVersionLabel.toLowerCase()}...`
              : 'Inspect, search, sort, and compare original vs. cleaned records'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50" role="tablist" aria-label="Dataset version">
            {([
              { id: 'original', label: 'Original Data' },
              { id: 'cleaned', label: 'Cleaned Data' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={version === tab.id}
                onClick={() => handleVersionSwitch(tab.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  version === tab.id
                    ? 'bg-[#174B3A] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search records..."
              aria-label="Search records"
              className="pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2E8060]/20 focus:border-[#174B3A]"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Explicit error / cleaning-not-completed state (never silently suppressed) */}
      {error && !loading && (
        <div
          role="alert"
          className={`rounded-lg border p-5 mb-3 ${
            isCleaningNotCompleted
              ? 'border-amber-200 bg-amber-50/70 text-amber-950'
              : 'border-rose-200 bg-rose-50/70 text-rose-950'
          }`}
        >
          <div className="flex items-start gap-3">
            {isCleaningNotCompleted ? (
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">
                {isCleaningNotCompleted
                  ? 'Cleaning is not completed yet.'
                  : `Unable to load ${activeVersionLabel}`}
              </p>
              <p className="text-xs opacity-85 mt-1">
                {isCleaningNotCompleted
                  ? 'Wait for the automated data-cleaning pipeline to finish, or inspect the Original Data tab while cleaning runs.'
                  : error.message}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={handleRetry}
                  disabled={recovering || restoringOriginal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {isCleaningNotCompleted ? 'Check Again' : 'Retry'}
                </button>

                {version === 'cleaned' && error.canRecover && (
                  <button
                    type="button"
                    onClick={handleRebuildCleaned}
                    disabled={recovering || restoringOriginal}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#174B3A] text-white hover:bg-[#1E5E49] disabled:opacity-50"
                  >
                    {recovering ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wrench className="w-3.5 h-3.5" />
                    )}
                    {recovering ? 'Rebuilding Cleaned Data...' : 'Rebuild Cleaned Data'}
                  </button>
                )}

                {(error.code === 'original_file_missing' ||
                  (error.code === 'cleaned_file_missing' && !error.canRecover)) && (
                  <>
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".csv,.xlsx,.xls,.json"
                      onChange={handleRestoreOriginalFile}
                      className="hidden"
                      aria-label="Re-upload original dataset file"
                    />
                    <button
                      type="button"
                      onClick={() => restoreInputRef.current?.click()}
                      disabled={restoringOriginal || recovering}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#174B3A] text-white hover:bg-[#1E5E49] disabled:opacity-50"
                    >
                      {restoringOriginal ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      {restoringOriginal ? 'Restoring Original File...' : 'Re-upload Original File'}
                    </button>
                  </>
                )}

                {version === 'cleaned' && (
                  <button
                    type="button"
                    onClick={() => handleVersionSwitch('original')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#D9E1DA] bg-[#F5F2EA] text-[#174B3A] hover:bg-[#E3EAE3]"
                  >
                    View Original Data
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Table viewport with smooth horizontal & vertical scroll for 100+ columns */}
      {!error && (
        <div className="relative overflow-auto max-h-[540px] border border-slate-200/80 rounded-lg bg-white">
          {loading && data && (
            <div className="sticky top-0 left-0 right-0 z-20 flex items-center justify-center gap-2 py-1.5 bg-[#E3EAE3]/90 text-[#174B3A] text-xs font-medium border-b border-[#D9E1DA]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Updating records...
            </div>
          )}

          <table className="min-w-max w-full text-xs text-left border-collapse">
            {columns.length > 0 && (
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                <tr>
                  <th className="px-3 py-2.5 font-semibold text-slate-400 whitespace-nowrap w-12 text-right border-r border-slate-200/70">
                    #
                  </th>
                  {columns.map((col) => {
                    const isSorted = sortBy === col;
                    return (
                      <th
                        key={col}
                        onClick={() => toggleSort(col)}
                        title={`Sort by ${col}`}
                        className={`px-3 py-2.5 font-semibold whitespace-nowrap cursor-pointer hover:bg-slate-100 select-none ${
                          isSorted ? 'text-[#174B3A] bg-[#E3EAE3]/50' : 'text-slate-600'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {col}
                          {isSorted ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="w-3 h-3 text-[#174B3A]" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-[#174B3A]" />
                            )
                          ) : (
                            <ArrowUpDown className="w-3 h-3 text-slate-400" />
                          )}
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
            )}
            <tbody className="divide-y divide-slate-100">
              {loading && !data ? (
                <tr>
                  <td className="p-8 text-center text-slate-500" colSpan={Math.max(1, columns.length + 1)}>
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#174B3A]" />
                      Loading {activeVersionLabel.toLowerCase()}...
                    </span>
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td className="p-8 text-center text-slate-500" colSpan={Math.max(1, columns.length + 1)}>
                    {debouncedSearch.trim() ? (
                      <div className="flex flex-col items-center gap-2">
                        <span>No matching records found for &ldquo;{debouncedSearch.trim()}&rdquo;.</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSearch('');
                            setDebouncedSearch('');
                            setPage(1);
                          }}
                          className="text-xs font-medium text-[#174B3A] underline hover:no-underline"
                        >
                          Clear search
                        </button>
                      </div>
                    ) : (
                      'This dataset has no records to display.'
                    )}
                  </td>
                </tr>
              ) : (
                rows.map((row, idx) => (
                  <tr key={`${page}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 text-slate-400 font-mono text-[11px] text-right whitespace-nowrap border-r border-slate-100">
                      {(page - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    {columns.map((col) => {
                      const val = row[col];
                      const isNull = val === null || val === undefined || val === '';
                      return (
                        <td
                          key={col}
                          title={isNull ? 'null' : String(val)}
                          className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-[240px] truncate"
                        >
                          {isNull ? (
                            <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-mono text-[10px] italic">
                              null
                            </span>
                          ) : (
                            String(val)
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 text-xs text-slate-500">
        <span>
          {data
            ? `Showing ${startRecord.toLocaleString()}–${endRecord.toLocaleString()} of ${total.toLocaleString()} records · Page ${page} of ${totalPages}`
            : `Page ${page} of ${totalPages}`}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous page"
            disabled={loading || Boolean(error) || page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-md border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            aria-label="Next page"
            disabled={loading || Boolean(error) || page >= totalPages}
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
