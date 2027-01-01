import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { DataExplorer } from '../components/DataExplorer';
import { api, ApiError } from '../lib/api';

describe('DataExplorer Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads Cleaned Data and switches cleanly to Original Data with 15 rows per page and clear null badges', async () => {
    const previewSpy = vi.spyOn(api, 'previewDataset').mockImplementation(async (datasetId, params) => {
      if (params.version === 'cleaned') {
        return {
          dataset_id: datasetId,
          version: 'cleaned',
          columns: ['order_id', 'region', 'revenue'],
          rows: [
            { order_id: 'CLN-001', region: 'North', revenue: 1200 },
            { order_id: 'CLN-002', region: 'South', revenue: 850 },
          ],
          total: 240,
          total_records: 240,
          page: params.page,
          page_size: 15,
          total_pages: 16,
        };
      }
      return {
        dataset_id: datasetId,
        version: 'original',
        columns: ['order_id', 'region', 'revenue'],
        rows: [
          { order_id: 'RAW-001', region: null, revenue: 1200 },
        ],
        total: 243,
        total_records: 243,
        page: params.page,
        page_size: 15,
        total_pages: 17,
      };
    });

    render(<DataExplorer datasetId="ds-sales" />);

    expect(await screen.findByText('CLN-001')).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 16/i)).toBeInTheDocument();
    expect(previewSpy).toHaveBeenCalledWith(
      'ds-sales',
      expect.objectContaining({ version: 'cleaned', page: 1, pageSize: 15 }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );

    // Switch to Original Data tab
    fireEvent.click(screen.getByRole('tab', { name: /Original Data/i }));

    expect(await screen.findByText('RAW-001')).toBeInTheDocument();
    expect(screen.getByText('null')).toBeInTheDocument();
    expect(screen.getByText(/Page 1 of 17/i)).toBeInTheDocument();
    expect(screen.queryByText('CLN-001')).not.toBeInTheDocument();
  });

  it('displays "Cleaning is not completed yet." when cleaning is pending instead of silently showing blank table', async () => {
    vi.spyOn(api, 'previewDataset').mockImplementation(async (datasetId, params) => {
      if (params.version === 'cleaned') {
        throw new ApiError('Cleaning is not completed yet.', 409, 'cleaning_not_completed', false);
      }
      return {
        dataset_id: datasetId,
        version: 'original',
        columns: ['col_1'],
        rows: [{ col_1: 'raw_value_1' }],
        total: 1,
        total_records: 1,
        page: 1,
        page_size: 15,
        total_pages: 1,
      };
    });

    render(<DataExplorer datasetId="ds-pending" />);

    expect(await screen.findByText('Cleaning is not completed yet.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /View Original Data/i }));
    expect(await screen.findByText('raw_value_1')).toBeInTheDocument();
  });

  it('surfaces missing cleaned file error and supports one-click Rebuild Cleaned Data recovery', async () => {
    let rebuilt = false;
    vi.spyOn(api, 'previewDataset').mockImplementation(async (datasetId, params) => {
      if (params.version === 'cleaned' && !rebuilt) {
        throw new ApiError(
          'Cleaned dataset file is missing from server storage.',
          404,
          'cleaned_file_missing',
          true
        );
      }
      return {
        dataset_id: datasetId,
        version: params.version,
        columns: ['id', 'metric'],
        rows: [{ id: 'RECOVERED-1', metric: 99 }],
        total: 1,
        total_records: 1,
        page: 1,
        page_size: 15,
        total_pages: 1,
      };
    });
    const rebuildSpy = vi.spyOn(api, 'rebuildCleanedDataset').mockImplementation(async (datasetId) => {
      rebuilt = true;
      return {
        status: 'rebuilt',
        dataset_id: datasetId,
        cleaned_records: 1,
        column_count: 2,
        duplicates_removed: 0,
        data_quality_score: 98,
      };
    });

    render(<DataExplorer datasetId="ds-missing" />);

    expect(await screen.findByText(/Cleaned dataset file is missing/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Rebuild Cleaned Data/i }));

    await waitFor(() => expect(rebuildSpy).toHaveBeenCalledWith('ds-missing'));
    expect(await screen.findByText('RECOVERED-1')).toBeInTheDocument();
  });

  it('aborts stale requests and prevents previous dataset rows from appearing after datasetId changes', async () => {
    let resolveSlowA!: (val: any) => void;
    const signals: AbortSignal[] = [];

    vi.spyOn(api, 'previewDataset').mockImplementation((datasetId, params, opts) => {
      if (opts?.signal) signals.push(opts.signal);
      if (datasetId === 'ds-A') {
        return new Promise((resolve) => {
          resolveSlowA = resolve;
        });
      }
      return Promise.resolve({
        dataset_id: 'ds-B',
        version: params.version,
        columns: ['col_b'],
        rows: [{ col_b: 'DATASET_B_ROW' }],
        total: 1,
        total_records: 1,
        page: 1,
        page_size: 15,
        total_pages: 1,
      });
    });

    const { rerender } = render(<DataExplorer datasetId="ds-A" />);
    rerender(<DataExplorer datasetId="ds-B" />);

    expect(await screen.findByText('DATASET_B_ROW')).toBeInTheDocument();
    expect(signals[0]?.aborted).toBe(true);

    // Late resolution of ds-A must be completely ignored
    resolveSlowA({
      dataset_id: 'ds-A',
      version: 'cleaned',
      columns: ['col_a'],
      rows: [{ col_a: 'STALE_DATASET_A_ROW' }],
      total: 1,
      total_records: 1,
      page: 1,
      page_size: 15,
      total_pages: 1,
    });

    await waitFor(() => {
      expect(screen.getByText('DATASET_B_ROW')).toBeInTheDocument();
      expect(screen.queryByText('STALE_DATASET_A_ROW')).not.toBeInTheDocument();
    });
  });

  it('resets pagination on sort and toggles asc/desc direction', async () => {
    const previewSpy = vi.spyOn(api, 'previewDataset').mockImplementation(async (datasetId, params) => ({
      dataset_id: datasetId,
      version: params.version,
      columns: ['order_id', 'revenue'],
      rows: [{ order_id: 'ORD-1', revenue: 500 }],
      total: 30,
      total_records: 30,
      page: params.page,
      page_size: 15,
      total_pages: 2,
    }));

    render(<DataExplorer datasetId="ds-sort" />);
    expect(await screen.findByText('ORD-1')).toBeInTheDocument();

    // Go to page 2
    fireEvent.click(screen.getByRole('button', { name: /Next page/i }));
    await waitFor(() =>
      expect(previewSpy).toHaveBeenCalledWith(
        'ds-sort',
        expect.objectContaining({ page: 2, pageSize: 15 }),
        expect.anything()
      )
    );

    // Click revenue header -> resets to page 1, sortBy=revenue, sortDir=asc
    fireEvent.click(screen.getByText('revenue'));
    await waitFor(() =>
      expect(previewSpy).toHaveBeenCalledWith(
        'ds-sort',
        expect.objectContaining({ page: 1, sortBy: 'revenue', sortDir: 'asc' }),
        expect.anything()
      )
    );

    // Click revenue header again -> sortDir=desc
    fireEvent.click(screen.getByText('revenue'));
    await waitFor(() =>
      expect(previewSpy).toHaveBeenCalledWith(
        'ds-sort',
        expect.objectContaining({ page: 1, sortBy: 'revenue', sortDir: 'desc' }),
        expect.anything()
      )
    );
  });

  it('performs a genuine API retry when clicking Retry and never leaks stale page/sort params when switching datasets', async () => {
    let calls = 0;
    const previewSpy = vi.spyOn(api, 'previewDataset').mockImplementation(async (datasetId, params) => {
      calls += 1;
      if (datasetId === 'ds-1' && calls === 1) {
        throw new ApiError(
          'Original uploaded dataset file is missing from server storage.',
          404,
          'original_file_missing',
          false
        );
      }
      return {
        dataset_id: datasetId,
        version: params.version,
        columns: [datasetId === 'ds-1' ? 'col_one' : 'col_two'],
        rows: [{ [datasetId === 'ds-1' ? 'col_one' : 'col_two']: `${datasetId}_ROW` }],
        total: 30,
        total_records: 30,
        page: params.page,
        page_size: 15,
        total_pages: 2,
      };
    });

    const { rerender } = render(<DataExplorer datasetId="ds-1" />);

    expect(await screen.findByText(/Original uploaded dataset file is missing/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Re-upload Original File/i })).toBeInTheDocument();

    // Genuine Retry triggers a brand-new API call and recovers cleanly
    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
    expect(await screen.findByText('ds-1_ROW')).toBeInTheDocument();
    expect(previewSpy).toHaveBeenCalledTimes(2);

    // Move to page 2 and sort on ds-1, then switch to ds-2
    fireEvent.click(screen.getByRole('button', { name: /Next page/i }));
    await waitFor(() =>
      expect(previewSpy).toHaveBeenCalledWith('ds-1', expect.objectContaining({ page: 2 }), expect.anything())
    );

    rerender(<DataExplorer datasetId="ds-2" />);
    expect(await screen.findByText('ds-2_ROW')).toBeInTheDocument();

    // Every call made for ds-2 MUST start cleanly at page 1 with sortBy=undefined (never ds-1's page=2!)
    const ds2Calls = previewSpy.mock.calls.filter(([id]) => id === 'ds-2');
    expect(ds2Calls.length).toBeGreaterThanOrEqual(1);
    expect(ds2Calls.every(([, p]) => p.page === 1 && p.sortBy === undefined)).toBe(true);
  });
});
