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

  it('renders the enterprise 5-KPI, 3-chart, 3-panel, Key Trends & Business Insights layout dynamically and supports Month/Category Reset Filters', async () => {
    const analysisA = makeAnalysis('an-exec', 'ds-exec', 'Sales Executive', 'region', 'revenue');
    vi.spyOn(api, 'listDashboards').mockResolvedValue([]);
    const querySpy = vi.spyOn(api, 'queryDashboard').mockResolvedValue({
      dataset_id: 'ds-exec',
      kpis: { total_records: 240, filtered_records: 240, total: 145000, average: 604.17, max: 3200 },
      filter_options: { region: ['North', 'South', 'West'], category: ['Hardware', 'Software'] },
      hierarchies: [],
      visual_data: {},
      executive: {
        header: {
          date_column: 'order_date',
          reporting_period: 'Jan 2025 – Jun 2025',
          last_updated: '2025-06-30T00:00:00Z',
          month_options: ['2025-01', '2025-02', '2025-03'],
        },
        kpi_cards: [
          { id: 'k1', title: 'Total Revenue', icon: 'dollar', value: 145000, formatted_value: '145,000', change_pct: 12.4, change_label: '+12.4% vs prev', direction: 'up', description: 'Across 240 active records' },
          { id: 'k2', title: 'Total Orders', icon: 'shopping', value: 240, formatted_value: '240', change_pct: 5.2, change_label: '+5.2% vs prev', direction: 'up', description: 'Out of 240 cleaned records' },
          { id: 'k3', title: 'Avg Revenue', icon: 'trending', value: 604.17, formatted_value: '604.17', change_pct: 2.1, change_label: 'Med 580', direction: 'up', description: 'Peak: 3,200' },
          { id: 'k4', title: 'Unique Customers', icon: 'users', value: 92, formatted_value: '92', change_pct: null, change_label: '2.6 rec/entity', direction: 'up', description: 'Distinct Customer Id values' },
          { id: 'k5', title: 'Total Profit', icon: 'award', value: 42050, formatted_value: '42,050', change_pct: 29.0, change_label: '29.0% margin', direction: 'up', description: 'Avg 175.21 per record' },
        ],
        row2: {
          trend_chart: { available: true, title: 'Monthly Revenue Trend', subtitle: 'Chronological SUM(Revenue)', chart_type: 'area', x_label: 'Month', y_label: 'Revenue', series_name: 'Revenue', secondary_name: 'Profit', data: [{ name: 'Jan 25', value: 40000, value2: 11000 }, { name: 'Feb 25', value: 50000, value2: 14500 }] },
          performance_chart: { available: true, title: 'Revenue by Region', subtitle: 'Top 3 segments', dimension: 'region', measure: 'Revenue', data: [{ name: 'North', value: 72000, count: 110 }, { name: 'South', value: 43000, count: 75 }] },
          distribution_chart: { available: true, title: 'Contribution by Category', subtitle: 'Percentage share', dimension: 'category', measure: 'Revenue', total: 145000, data: [{ name: 'Software', value: 90000, share_pct: 62.1 }, { name: 'Hardware', value: 55000, share_pct: 37.9 }] },
        },
        row3: {
          comparison_panel: { available: true, mode: 'metric_comparison', title: 'Revenue vs Profit', subtitle: 'Side-by-side comparison', dimension: 'region', series1_label: 'Revenue', series2_label: 'Profit', data: [{ name: 'North', actual: 72000, comparison: 21000 }] },
          performance_table: { available: true, title: 'Region Performance Breakdown', dimension: 'Region', measure: 'Revenue', has_margin: true, rows: [{ segment: 'North', count: 110, total: 72000, avg: 654.5, share_pct: 49.7, secondary_total: 21000, margin_pct: 29.2 }] },
          top_performers: { available: true, title: 'Top 5 Product', subtitle: 'Highest & lowest contributors', dimension: 'product', measure: 'Revenue', top: [{ name: 'Pro Suite', value: 48000, share_pct: 33.1 }], bottom: [{ name: 'Starter Kit', value: 4200, share_pct: 2.9 }] },
        },
        key_trends: [
          { id: 't1', metric: 'Revenue', agg_label: 'Total', current_value: 145000, formatted_value: '145,000', change_pct: 12.4, direction: 'up', period_label: 'Monthly trend', sparkline: [{ label: '2025-01', value: 40000 }, { label: '2025-02', value: 50000 }] },
          { id: 't2', metric: 'Profit', agg_label: 'Total', current_value: 42050, formatted_value: '42,050', change_pct: 14.1, direction: 'up', period_label: 'Monthly trend', sparkline: [{ label: '2025-01', value: 11000 }, { label: '2025-02', value: 14500 }] },
        ],
        business_insights: [
          { id: 'i1', category: 'Top Performer', title: 'North leads Region', detail: 'Generates 72,000 (49.7%).', metric_badge: '49.7% share', tone: 'positive' },
          { id: 'i2', category: 'Trend Momentum', title: 'Revenue grew 25% in Feb 25', detail: 'Moved from 40,000 to 50,000.', metric_badge: '+25%', tone: 'positive' },
          { id: 'i3', category: 'Category Mix', title: 'Top 2 Category drive 100%', detail: 'Software leads at 62.1%.', metric_badge: '100% top-2', tone: 'warning' },
          { id: 'i4', category: 'Profit Opportunity', title: 'North yields highest margin', detail: 'Achieves 29.2% margin.', metric_badge: '29.2% margin', tone: 'positive' },
        ],
      },
    });

    render(<PowerBiStudioPage analysis={analysisA} />);

    // Verify all 5 KPI cards, reporting period, Row 2, Row 3, Row 4 Key Trends, and Business Insights render
    expect(await screen.findByText('Jan 2025 – Jun 2025')).toBeInTheDocument();
    expect(screen.getByText('Total Revenue')).toBeInTheDocument();
    expect(screen.getByText('Total Orders')).toBeInTheDocument();
    expect(screen.getByText('Avg Revenue')).toBeInTheDocument();
    expect(screen.getByText('Unique Customers')).toBeInTheDocument();
    expect(screen.getByText('Total Profit')).toBeInTheDocument();
    expect(screen.getByText('Monthly Revenue Trend')).toBeInTheDocument();
    expect(screen.getByText('Revenue by Region')).toBeInTheDocument();
    expect(screen.getByText('Contribution by Category')).toBeInTheDocument();
    expect(screen.getByText('Revenue vs Profit')).toBeInTheDocument();
    expect(screen.getByText('Region Performance Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Pro Suite')).toBeInTheDocument();
    expect(screen.getByText('Starter Kit')).toBeInTheDocument();
    expect(screen.getByText('North leads Region')).toBeInTheDocument();
    expect(screen.getByText('North yields highest margin')).toBeInTheDocument();

    // Select Month filter and verify Reset Filters becomes enabled
    const monthSelect = screen.getByLabelText('Filter by Month');
    const resetBtn = screen.getByRole('button', { name: /Reset Filters/i });
    expect(resetBtn).toBeDisabled();

    fireEvent.change(monthSelect, { target: { value: '2025-02' } });
    expect(resetBtn).not.toBeDisabled();

    fireEvent.click(resetBtn);
    expect(resetBtn).toBeDisabled();
    expect(querySpy).toHaveBeenCalled();
  });

  it('transitions cleanly from analysis=null to completed analysis without React hook-order crash (#310)', async () => {
    const analysisA = makeAnalysis('an-null-to-ready', 'ds-null-to-ready', 'Hydrated DS', 'region', 'revenue');
    vi.spyOn(api, 'listDashboards').mockResolvedValue([]);
    vi.spyOn(api, 'queryDashboard').mockResolvedValue({
      dataset_id: 'ds-null-to-ready',
      kpis: { total_records: 50, filtered_records: 50, total: 12345, average: 246.9, max: 900 },
      filter_options: { region: ['North', 'South'] },
      visual_data: {},
    });

    const { rerender } = render(<PowerBiStudioPage analysis={null} />);
    expect(screen.getByText(/Upload and complete an analysis/i)).toBeInTheDocument();

    rerender(<PowerBiStudioPage analysis={analysisA} />);
    expect(await screen.findByText('12,345')).toBeInTheDocument();
  });
});
