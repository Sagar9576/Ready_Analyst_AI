import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PowerBiStudioPage } from '../pages/PowerBiStudioPage';
import { api } from '../lib/api';
import type { AnalysisDashboard } from '../types';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function makeAnalysis(id: string, datasetId: string, name: string, catCol: string, numCol: string): AnalysisDashboard {
  return {
    id,
    dataset_id: datasetId,
    dataset_name: name,
    original_filename: `${name}.csv`,
    status: 'completed',
    current_step: 4,
    progress_percent: 100,
    detected_domain: 'Sales Analytics',
    data_quality_score: 96,
    kpis: {
      total_records: 100,
      cleaned_records: 100,
      total_columns: 4,
      missing_values: 0,
      duplicate_records: 0,
      data_quality_score: 96,
      completion_status: 'completed',
    },
    understanding: {
      categorical_columns: [catCol],
      numerical_columns: [numCol],
      date_columns: [],
      target_candidates: [numCol],
    },
    eda: {
      descriptive_stats: {
        [numCol]: { mean: 100, max: 500 },
      },
    },
    visualization: { charts: [], correlation_heatmap: { columns: [], matrix: [] } },
    agents: [],
  };
}

describe('PowerBiStudioPage — Loading, Race Conditions, Lazy Schema & Debounce', () => {
  it('aborts stale requests on dataset switch and never leaks old dataset results into new dataset', async () => {
    const analysisA = makeAnalysis('an-A', 'ds-A', 'Dataset A', 'region', 'revenue');
    const analysisB = makeAnalysis('an-B', 'ds-B', 'Dataset B', 'department', 'salary');

    vi.spyOn(api, 'listDashboards').mockResolvedValue([]);
    const schemaSpy = vi.spyOn(api, 'getModelSchema').mockResolvedValue({ tables: [], relationships: [] });
    const measuresSpy = vi.spyOn(api, 'listMeasures').mockResolvedValue([]);

    let resolveA!: (val: any) => void;
    let signalA: AbortSignal | undefined;
    const queryCalls: any[] = [];

    vi.spyOn(api, 'queryDashboard').mockImplementation((payload, opts) => {
      queryCalls.push(payload);
      if (payload.dataset_id === 'ds-A') {
        signalA = opts?.signal;
        return new Promise((resolve) => {
          resolveA = resolve;
        });
      }
      return Promise.resolve({
        dataset_id: 'ds-B',
        kpis: { total_records: 100, filtered_records: 88, total: 99999, average: 1136, max: 5000 },
        filter_options: { department: ['Engineering', 'Sales'] },
        hierarchies: [],
        visual_data: {
          v_bar_primary: [{ name: 'Engineering', value: 60000 }],
          v_donut_share: [{ name: 'Engineering', value: 60000 }],
          v_area_trend: [{ name: 'Engineering', value: 60000 }],
          v_table_summary: [{ name: 'Engineering', value: 60000 }],
        },
      });
    });

    const { rerender } = render(<PowerBiStudioPage analysis={analysisA} />);

    // Wait for Dataset A query to fire
    await waitFor(() => expect(queryCalls.some((c) => c.dataset_id === 'ds-A')).toBe(true));

    // Lazy loading: neither Data Modelling schema nor Formula Studio measures should be fetched on Dashboard Builder tab
    expect(schemaSpy).not.toHaveBeenCalled();
    expect(measuresSpy).not.toHaveBeenCalled();

    // Switch immediately to Dataset B before Dataset A finishes
    rerender(<PowerBiStudioPage analysis={analysisB} />);

    await waitFor(() => expect(screen.getByText('99,999')).toBeInTheDocument());

    // Dataset A's request MUST have been aborted, and Dataset B's query MUST have used Dataset B's columns (not A's!)
    expect(signalA?.aborted).toBe(true);
    const callsForB = queryCalls.filter((c) => c.dataset_id === 'ds-B');
    expect(callsForB.length).toBe(1);
    expect(callsForB[0].primary_metric).toBe('salary');
    expect(callsForB[0].visuals.every((v: any) => v.dimension === 'department' && v.measure === 'salary')).toBe(true);

    // Even if Dataset A resolves late with stale numbers, Dataset B's dashboard stays untouched!
    await act(async () => {
      resolveA({
        dataset_id: 'ds-A',
        kpis: { total_records: 100, filtered_records: 100, total: 11111, average: 111, max: 222 },
        filter_options: { region: ['North'] },
        visual_data: {},
      });
    });
    expect(screen.getByText('99,999')).toBeInTheDocument();
    expect(screen.queryByText('11,111')).not.toBeInTheDocument();
  });

  it('lazy-loads Data Modelling schema only when user opens the Data Modelling tab', async () => {
    const analysisA = makeAnalysis('an-lazy', 'ds-lazy', 'Lazy DS', 'region', 'revenue');
    vi.spyOn(api, 'listDashboards').mockResolvedValue([]);
    vi.spyOn(api, 'queryDashboard').mockResolvedValue({
      dataset_id: 'ds-lazy',
      kpis: { total_records: 10, filtered_records: 10, total: 500, average: 50, max: 100 },
      filter_options: {},
      visual_data: {},
    });
    const schemaSpy = vi.spyOn(api, 'getModelSchema').mockResolvedValue({
      tables: [{ id: 'ds-lazy', name: 'Lazy DS', row_count: 10, table_role: 'Dimension Table', columns: [] }],
      relationships: [],
    });

    render(<PowerBiStudioPage analysis={analysisA} />);
    await waitFor(() => expect(screen.getByText('500')).toBeInTheDocument());
    expect(schemaSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: /Data Modelling/i }));
    await waitFor(() => expect(schemaSpy).toHaveBeenCalledTimes(1));
  });

  it('debounces rapid slicer filter clicks into a single backend query', async () => {
    vi.useFakeTimers();
    const analysisA = makeAnalysis('an-deb', 'ds-deb', 'Debounce DS', 'region', 'revenue');
    vi.spyOn(api, 'listDashboards').mockResolvedValue([]);
    const querySpy = vi.spyOn(api, 'queryDashboard').mockResolvedValue({
      dataset_id: 'ds-deb',
      kpis: { total_records: 40, filtered_records: 40, total: 4000, average: 100, max: 200 },
      filter_options: { region: ['North', 'South', 'West'] },
      visual_data: {
        v_bar_primary: [{ name: 'North', value: 1000 }],
        v_donut_share: [{ name: 'North', value: 1000 }],
        v_area_trend: [{ name: 'North', value: 1000 }],
        v_table_summary: [{ name: 'North', value: 1000 }],
      },
    });

    render(<PowerBiStudioPage analysis={analysisA} />);

    // Initial load executes immediately (1 call)
    await act(async () => {
      await Promise.resolve();
    });
    expect(querySpy).toHaveBeenCalledTimes(1);

    // Rapidly click 3 slicer chips within 10ms
    fireEvent.click(screen.getByRole('button', { name: 'North' }));
    fireEvent.click(screen.getByRole('button', { name: 'South' }));
    fireEvent.click(screen.getByRole('button', { name: 'West' }));

    // Still 1 call before 220ms debounce elapses
    expect(querySpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(250);
      await Promise.resolve();
    });

    // Only 1 additional coalesced query fired (2 total, not 4!)
    expect(querySpy).toHaveBeenCalledTimes(2);
  });

  it('terminates loading on timeout/API failure and recovers cleanly via Retry button', async () => {
    const analysisA = makeAnalysis('an-err', 'ds-err', 'Err DS', 'region', 'revenue');
    vi.spyOn(api, 'listDashboards').mockResolvedValue([]);
    const querySpy = vi
      .spyOn(api, 'queryDashboard')
      .mockRejectedValueOnce(new Error('Request timed out. The server may be waking up or busy — please click Retry.'))
      .mockResolvedValueOnce({
        dataset_id: 'ds-err',
        kpis: { total_records: 20, filtered_records: 20, total: 7777, average: 388, max: 900 },
        filter_options: {},
        visual_data: {
          v_bar_primary: [{ name: 'North', value: 7777 }],
          v_donut_share: [{ name: 'North', value: 7777 }],
          v_area_trend: [{ name: 'North', value: 7777 }],
          v_table_summary: [{ name: 'North', value: 7777 }],
        },
      });

    render(<PowerBiStudioPage analysis={analysisA} />);

    expect(await screen.findByText(/Request timed out/i)).toBeInTheDocument();
    // Loading skeleton must NOT be stuck after failure
    expect(screen.queryByText(/Loading visual data/i)).not.toBeInTheDocument();

    // Click Retry -> recovers cleanly
    fireEvent.click(screen.getByRole('button', { name: /^Retry$/i }));
    await waitFor(() => expect(screen.getAllByText('7,777').length).toBeGreaterThanOrEqual(1));
    expect(querySpy).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Request timed out/i)).not.toBeInTheDocument();
  });
});
