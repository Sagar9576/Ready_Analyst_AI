import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { FeedbackPage } from '../pages/FeedbackPage';
import { api } from '../lib/api';
import { APP_ROUTES, pathForTab, tabFromPathname } from '../lib/navigation';
import type { User } from '../types';

const ANALYST_USER: User = {
  id: 'u-1',
  email: 'analyst@example.com',
  full_name: 'Analyst User',
  role: 'analyst',
  created_at: '2026-12-31T00:00:00Z',
};

const ADMIN_USER: User = {
  id: 'u-admin',
  email: 'admin@example.com',
  full_name: 'Admin User',
  role: 'admin',
  created_at: '2026-12-31T00:00:00Z',
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Feedback & Feature Request Centre UI', () => {
  it('maps /app/feedback cleanly in navigation helpers', () => {
    expect(APP_ROUTES.feedback).toBe('/app/feedback');
    expect(pathForTab('feedback')).toBe('/app/feedback');
    expect(tabFromPathname('/app/feedback')).toBe('feedback');
  });

  it('hides Admin Triage from regular users and shows it only to admins', () => {
    const { rerender } = render(<FeedbackPage user={ANALYST_USER} />);
    expect(screen.queryByRole('button', { name: /Admin Triage/i })).not.toBeInTheDocument();

    rerender(<FeedbackPage user={ADMIN_USER} />);
    expect(screen.getByRole('button', { name: /Admin Triage/i })).toBeInTheDocument();
  });

  it('fills the First-Priority Responsiveness preset and submits cleanly via API', async () => {
    const submitSpy = vi.spyOn(api, 'submitFeedback').mockResolvedValue({
      id: 'fb-1',
      category: 'feature_request',
      title: 'Improve Multi-Viewport Responsiveness Across Desktop, Tablet & Mobile',
      description: 'Audit and refine layout responsiveness...',
      status: 'submitted',
      has_screenshot: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    vi.spyOn(api, 'listMyFeedback').mockResolvedValue([]);

    render(<FeedbackPage user={ANALYST_USER} />);

    fireEvent.click(screen.getByRole('button', { name: /Use Responsiveness Priority Template/i }));
    const titleInput = screen.getByLabelText(/Short Title/i) as HTMLInputElement;
    expect(titleInput.value).toContain('Multi-Viewport Responsiveness');

    const submitBtns = screen.getAllByRole('button', { name: /^Submit Feedback$/i });
    fireEvent.click(submitBtns[submitBtns.length - 1]);
    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/Your feedback has been submitted/i)).toBeInTheDocument();
  });

  it('rejects unsupported screenshot file types client-side', () => {
    render(<FeedbackPage user={ANALYST_USER} />);
    const fileInput = screen.getByLabelText(/Screenshot Attachment/i) as HTMLInputElement;
    const badFile = new File(['hello'], 'exploit.exe', { type: 'application/octet-stream' });
    fireEvent.change(fileInput, { target: { files: [badFile] } });
    expect(screen.getByRole('alert')).toHaveTextContent(/PNG, JPG, JPEG, or WEBP/i);
  });
});
