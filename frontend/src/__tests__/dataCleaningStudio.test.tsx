import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { DataCleaningPage } from '../pages/DataCleaningPage';
import { api } from '../lib/api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const MOCK_STATE = {
  dataset: { id: 'ds-1', name: 'Messy HR', original_filename: 'messy.csv', original_preserved: true },
  mode: 'manual',
  version: 'working',
  lineage: { is_combined: false, workspace_id: null, source_datasets: [] },
  automatic_cleaning: {
    analysis_id: 'run-1',
    status: 'completed',
    data_quality_score: 91.5,
    cleaning_output: { rows_before: 10, rows_after: 9, total_missing_before: 2, duplicate_count: 1 },
  },
  profile: {
    row_count: 9,
    column_count: 3,
    total_missing: 1,
    duplicate_rows: 1,
    quality_score: 86.2,
    comparison: {
      original: { row_count: 9, column_count: 3, total_missing: 1, duplicate_rows: 1, quality_score: 86.2 },
      current: { row_count: 9, column_count: 3, total_missing: 1, duplicate_rows: 1, quality_score: 86.2 },
      deltas: { rows: 0, columns: 0, missing: 0, duplicates: 0, quality_score: 0 },
    },
    columns: [
      {
        name: 'salary',
        dtype: 'float64',
        coarse_type: 'numeric',
        missing_count: 1,
        missing_pct: 11.1,
        unique_count: 7,
        duplicate_count: 1,
        mean: 55000,
        median: 54000,
        min: 50000,
        max: 999999,
        iqr_outliers: 1,
        zscore_outliers: 1,
        inconsistent_categories: [],
        invalid_date_count: 0,
      },
      {
        name: 'city',
        dtype: 'object',
        coarse_type: 'text',
        missing_count: 0,
        missing_pct: 0,
        unique_count: 4,
        duplicate_count: 5,
        iqr_outliers: 0,
        zscore_outliers: 0,
        inconsistent_categories: [{ normalized: 'new york', canonical: 'New York', affected_rows: 2 }],
        invalid_date_count: 0,
      },
    ],
  },
  table: {
    columns: ['salary', 'city'],
    rows: [
      { __row_idx__: 0, salary: 50000, city: 'New York' },
      { __row_idx__: 1, salary: null, city: 'new york' },
    ],
    total: 9,
    page: 1,
    page_size: 20,
  },
  history: { cursor: 1, total_steps: 2, can_undo: true, can_redo: true, operations: [] },
  saved_configs: [],
};

describe('DataCleaningPage — 3-Mode Manual & AI-Assisted Studio', () => {
  it('renders all 3 cleaning modes, previews missing-value changes, and requires explicit Apply', async () => {
    vi.spyOn(api, 'listCleanableDatasets').mockResolvedValue([
      { id: 'ds-1', name: 'Messy HR', row_count: 9, column_count: 3, is_combined: false, applied_steps: 1 },
    ]);
    vi.spyOn(api, 'getCleaningState').mockResolvedValue(MOCK_STATE);
    vi.spyOn(api, 'updateCleaningMode').mockResolvedValue({ dataset_id: 'ds-1', mode: 'manual' });

    const previewSpy = vi.spyOn(api, 'previewCleaningOp').mockResolvedValue({
      summary: 'Fill 1 missing cell(s) in salary using median.',
      affected_rows: 1,
      affected_columns: ['salary'],
      rows_before: 9,
      rows_after: 9,
      cols_before: 3,
      cols_after: 3,
      warnings: [],
      failed_conversions: { count: 0, samples: [] },
      diff_samples: [{ row_index: 1, column: 'salary', before: null, after: 54000 }],
      preview_columns: ['salary', 'city'],
      preview_rows: [],
    });

    const applySpy = vi.spyOn(api, 'applyCleaningOp').mockResolvedValue({
      applied: { summary: 'Fill 1 missing cell(s) in salary using median.' },
    });

    render(<DataCleaningPage activeDatasetId="ds-1" />);

    expect(await screen.findByRole('button', { name: /Automatic AI Cleaning/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Manual Data Cleaning/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /AI-Assisted Manual Cleaning/i })).toBeInTheDocument();

    // Preview missing-value change (does NOT call apply yet)
    fireEvent.click(screen.getByRole('button', { name: /Preview Missing-Value Change/i }));

    expect(await screen.findByText(/Live Before & After Preview/i)).toBeInTheDocument();
    expect(screen.getAllByText('54000').length).toBeGreaterThanOrEqual(1);
    expect(previewSpy).toHaveBeenCalledTimes(1);
    expect(applySpy).not.toHaveBeenCalled();

    // Explicitly confirm Apply
    fireEvent.click(screen.getByRole('button', { name: /Apply Operation/i }));
    await waitFor(() => {
      expect(applySpy).toHaveBeenCalledTimes(1);
    });
  });

  it('AI-Assisted mode suggests operations and waits for explicit Approve & Apply', async () => {
    vi.spyOn(api, 'listCleanableDatasets').mockResolvedValue([
      { id: 'ds-1', name: 'Messy HR', row_count: 9, column_count: 3, is_combined: false, applied_steps: 1 },
    ]);
    vi.spyOn(api, 'getCleaningState').mockResolvedValue(MOCK_STATE);
    vi.spyOn(api, 'updateCleaningMode').mockResolvedValue({ dataset_id: 'ds-1', mode: 'ai_assisted' });

    const aiSpy = vi.spyOn(api, 'aiSuggestCleaning').mockResolvedValue({
      prompt: 'Clean inconsistent city names',
      assistant_note: 'Prepared 1 proposed cleaning operation for your approval.',
      approval_required: true,
      proposals: [
        {
          id: 'prop-1',
          op_type: 'text_standardize_categories',
          params: { column: 'city' },
          reason: "Detected 1 inconsistent variant group in 'city'.",
          preview: {
            summary: "Standardized 2 inconsistent category value(s) in 'city'.",
            affected_rows: 2,
            affected_columns: ['city'],
            rows_before: 9,
            rows_after: 9,
            cols_before: 3,
            cols_after: 3,
            diff_samples: [{ row_index: 1, column: 'city', before: 'new york', after: 'New York' }],
          },
        },
      ],
    });
    const applySpy = vi.spyOn(api, 'applyCleaningOp').mockResolvedValue({ applied: { summary: 'Done' } });

    render(<DataCleaningPage activeDatasetId="ds-1" />);
    fireEvent.click(await screen.findByText(/AI-Assisted Manual Cleaning/i));

    fireEvent.click(await screen.findByRole('button', { name: /Clean inconsistent city names/i }));

    expect(await screen.findByText(/Standardized 2 inconsistent category value/i)).toBeInTheDocument();
    expect(aiSpy).toHaveBeenCalledWith('ds-1', 'Clean inconsistent city names');
    expect(applySpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Approve & Apply/i }));
    await waitFor(() => {
      expect(applySpy).toHaveBeenCalledWith(
        'ds-1',
        expect.objectContaining({ op_type: 'text_standardize_categories' })
      );
    });
  });

  it('invokes Undo, Redo, and Reset to Original actions from toolbar', async () => {
    vi.spyOn(api, 'listCleanableDatasets').mockResolvedValue([
      { id: 'ds-1', name: 'Messy HR', row_count: 9, column_count: 3, is_combined: false, applied_steps: 1 },
    ]);
    vi.spyOn(api, 'getCleaningState').mockResolvedValue(MOCK_STATE);
    const undoSpy = vi.spyOn(api, 'undoCleaning').mockResolvedValue({});
    const redoSpy = vi.spyOn(api, 'redoCleaning').mockResolvedValue({});
    const resetSpy = vi.spyOn(api, 'resetCleaning').mockResolvedValue({});

    render(<DataCleaningPage activeDatasetId="ds-1" />);

    fireEvent.click(await screen.findByRole('button', { name: /^Undo$/i }));
    await waitFor(() => expect(undoSpy).toHaveBeenCalledWith('ds-1'));

    fireEvent.click(screen.getByRole('button', { name: /^Redo$/i }));
    await waitFor(() => expect(redoSpy).toHaveBeenCalledWith('ds-1'));

    fireEvent.click(screen.getByRole('button', { name: /Reset to Original/i }));
    await waitFor(() => expect(resetSpy).toHaveBeenCalledWith('ds-1'));
  });
});
