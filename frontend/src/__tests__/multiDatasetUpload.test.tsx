import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { UploadPage } from '../pages/UploadPage';
import { api } from '../lib/api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function makeCsvFile(name: string, content = 'id,val\n1,10\n2,20\n'): File {
  return new File([content], name, { type: 'text/csv' });
}

describe('Multi-Dataset Analysis Mode Selection UI', () => {
  it('Single-dataset upload preserves existing instant workflow without mode selection screen', async () => {
    const onUploaded = vi.fn();
    const uploadSpy = vi.spyOn(api, 'uploadDataset').mockResolvedValue({
      dataset: { id: 'ds-1', name: 'Sales_2026', original_filename: 'Sales_2026.csv', row_count: 2, column_count: 2 },
      analysis_id: 'run-single-1',
    });
    const wsSpy = vi.spyOn(api, 'createMultiDatasetWorkspace');

    const { container } = render(<UploadPage onUploaded={onUploaded} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [makeCsvFile('Sales_2026.csv')] } });

    const submitBtn = screen.getByRole('button', { name: /Start Autonomous 4-Agent Analysis/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledWith(expect.any(File), 'Sales_2026', true);
      expect(onUploaded).toHaveBeenCalledWith('run-single-1');
    });
    expect(wsSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Choose Dataset Analysis Mode/i)).not.toBeInTheDocument();
  });

  it('Uploading 2+ datasets displays Option A (Separate) and Option B (Combined) and runs Option A', async () => {
    const onUploaded = vi.fn();
    const onOpenAnalysis = vi.fn();
    const uploadSpy = vi
      .spyOn(api, 'uploadDataset')
      .mockResolvedValueOnce({
        dataset: { id: 'ds-sales', name: 'Sales_2026', original_filename: 'Sales_2026.csv', row_count: 50, column_count: 4 },
        analysis_id: null,
      })
      .mockResolvedValueOnce({
        dataset: { id: 'ds-cust', name: 'Customers_2026', original_filename: 'Customers_2026.csv', row_count: 20, column_count: 3 },
        analysis_id: null,
      });

    vi.spyOn(api, 'createMultiDatasetWorkspace').mockResolvedValue({
      id: 'ws-1',
      name: 'Sales_2026 + Customers_2026',
      mode: 'pending',
      source_dataset_ids: ['ds-sales', 'ds-cust'],
      source_datasets: [
        { id: 'ds-sales', name: 'Sales_2026', row_count: 50, column_count: 4 },
        { id: 'ds-cust', name: 'Customers_2026', row_count: 20, column_count: 3 },
      ],
      analyses: [],
    });

    const separateSpy = vi.spyOn(api, 'executeSeparateAnalysis').mockResolvedValue({
      id: 'ws-1',
      name: 'Sales_2026 + Customers_2026',
      mode: 'separate',
      source_dataset_ids: ['ds-sales', 'ds-cust'],
      analyses: [
        {
          dataset_id: 'ds-sales',
          dataset_name: 'Sales_2026',
          analysis_id: 'run-sales',
          is_combined: false,
          status: 'completed',
          progress_percent: 100,
          data_quality_score: 96,
          detected_domain: 'Sales Analytics',
        },
        {
          dataset_id: 'ds-cust',
          dataset_name: 'Customers_2026',
          analysis_id: 'run-cust',
          is_combined: false,
          status: 'completed',
          progress_percent: 100,
          data_quality_score: 94,
          detected_domain: 'Customer Analytics',
        },
      ],
    });

    const { container } = render(<UploadPage onUploaded={onUploaded} onOpenAnalysis={onOpenAnalysis} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeCsvFile('Sales_2026.csv'), makeCsvFile('Customers_2026.csv')] },
    });

    fireEvent.click(screen.getByRole('button', { name: /Upload 2 Datasets & Choose Analysis Mode/i }));

    expect(await screen.findByText(/Choose Dataset Analysis Mode/i)).toBeInTheDocument();
    expect(uploadSpy).toHaveBeenCalledTimes(2);
    expect(uploadSpy).toHaveBeenNthCalledWith(1, expect.any(File), 'Sales_2026', false);
    expect(uploadSpy).toHaveBeenNthCalledWith(2, expect.any(File), 'Customers_2026', false);

    expect(screen.getByText(/Separate Dataset Analysis/i)).toBeInTheDocument();
    expect(screen.getByText(/Combined Dataset Analysis/i)).toBeInTheDocument();

    // Click Option A
    fireEvent.click(screen.getByRole('button', { name: /Run Separate Analyses/i }));

    await waitFor(() => {
      expect(separateSpy).toHaveBeenCalledWith({
        workspace_id: 'ws-1',
        dataset_ids: ['ds-sales', 'ds-cust'],
      });
    });

    expect(await screen.findByText(/Separate Dataset Pipelines/i)).toBeInTheDocument();
    const openBtns = screen.getAllByRole('button', { name: /Open Dashboard/i });
    expect(openBtns).toHaveLength(2);

    fireEvent.click(openBtns[0]);
    expect(onOpenAnalysis).toHaveBeenCalledWith('run-sales');
  });

  it('Option B inspects relationships, enforces explicit join keys, previews rows, and confirms combine', async () => {
    const onUploaded = vi.fn();
    vi.spyOn(api, 'uploadDataset')
      .mockResolvedValueOnce({
        dataset: { id: 'ds-1', name: 'Orders', original_filename: 'orders.csv', row_count: 3, column_count: 3 },
        analysis_id: null,
      })
      .mockResolvedValueOnce({
        dataset: { id: 'ds-2', name: 'Customers', original_filename: 'customers.csv', row_count: 3, column_count: 2 },
        analysis_id: null,
      });

    vi.spyOn(api, 'createMultiDatasetWorkspace').mockResolvedValue({
      id: 'ws-2',
      name: 'Orders + Customers',
      mode: 'pending',
      source_dataset_ids: ['ds-1', 'ds-2'],
      analyses: [],
    });

    vi.spyOn(api, 'inspectMultiDatasets').mockResolvedValue({
      has_matching_columns: true,
      datasets: [
        {
          id: 'ds-1',
          name: 'Orders',
          row_count: 3,
          column_count: 3,
          columns: [
            { name: 'customer_id', dtype: 'int64', duplicate_count: 0, missing_count: 0 },
            { name: 'amount', dtype: 'float64', duplicate_count: 0, missing_count: 0 },
          ],
        },
        {
          id: 'ds-2',
          name: 'Customers',
          row_count: 3,
          column_count: 2,
          columns: [
            { name: 'customer_id', dtype: 'int64', duplicate_count: 0, missing_count: 0 },
            { name: 'customer_name', dtype: 'object', duplicate_count: 0, missing_count: 0 },
          ],
        },
      ],
      pairs: [
        {
          left_dataset_id: 'ds-1',
          left_dataset_name: 'Orders',
          right_dataset_id: 'ds-2',
          right_dataset_name: 'Customers',
          matching_columns: ['customer_id'],
          candidate_join_keys: [
            {
              left_column: 'customer_id',
              right_column: 'customer_id',
              cardinality: 'one_to_one',
              overlap_pct: 100,
              warnings: [],
            },
          ],
        },
      ],
      union_assessment: { compatible: false, schema_similarity_pct: 25, common_columns: ['customer_id'], note: 'Different schemas' },
    });

    const previewSpy = vi.spyOn(api, 'previewCombinedDatasets').mockResolvedValue({
      operation: 'join',
      result_rows: 3,
      result_columns: ['customer_id', 'amount', 'customer_name'],
      preview_rows: [{ customer_id: 1, amount: 100, customer_name: 'Alice' }],
      warnings: [],
    });

    const combineSpy = vi.spyOn(api, 'executeCombinedAnalysis').mockResolvedValue({
      workspace: { id: 'ws-2', mode: 'combined' },
      combined_dataset: { id: 'ds-combined', name: 'Combined: Orders + Customers' },
      analysis_id: 'run-combined-1',
    });

    const { container } = render(<UploadPage onUploaded={onUploaded} />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeCsvFile('orders.csv'), makeCsvFile('customers.csv')] },
    });

    fireEvent.click(screen.getByRole('button', { name: /Upload 2 Datasets & Choose Analysis Mode/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Inspect Relationships & Combine/i }));

    expect(await screen.findByText(/Dataset Relationship & Combine Builder/i)).toBeInTheDocument();

    // Trying to preview without explicitly choosing join keys must warn and block
    fireEvent.click(screen.getByRole('button', { name: /Preview Combined Result/i }));
    expect(
      await screen.findByText(/explicitly select both Left and Right join keys/i)
    ).toBeInTheDocument();
    expect(previewSpy).not.toHaveBeenCalled();

    // Explicitly click candidate join key pill
    fireEvent.click(screen.getByRole('button', { name: /customer_id/i }));
    fireEvent.click(screen.getByRole('button', { name: /Preview Combined Result/i }));

    expect(await screen.findByText(/Combined Preview: 3 rows/i)).toBeInTheDocument();
    expect(screen.getByText('Alice')).toBeInTheDocument();

    // Confirm combined analysis
    fireEvent.click(screen.getByRole('button', { name: /Confirm & Run Combined Analysis/i }));
    await waitFor(() => {
      expect(combineSpy).toHaveBeenCalled();
      expect(onUploaded).toHaveBeenCalledWith('run-combined-1');
    });
  });
});
