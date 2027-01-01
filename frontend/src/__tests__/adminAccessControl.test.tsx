import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import { Sidebar } from '../components/Sidebar';
import { AdminPage } from '../pages/AdminPage';
import { ThemeProvider } from '../lib/theme';
import { api, clearAuthTokens, storeAuthTokens } from '../lib/api';
import App from '../App';
import type { User } from '../types';

const NORMAL_USER: User = {
  id: 'u-normal',
  email: 'user@example.com',
  full_name: 'Normal User',
  role: 'analyst',
  created_at: '2026-12-31T00:00:00Z',
};

const ADMIN_USER: User = {
  id: 'u-admin',
  email: 'admin@example.com',
  full_name: 'Platform Admin',
  role: 'admin',
  created_at: '2026-12-31T00:00:00Z',
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearAuthTokens();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Private Admin Access Control & Zero Public Visibility', () => {
  it('hides Admin Console from normal users in Sidebar and shows it only to ADMIN', () => {
    const { rerender } = render(
      <ThemeProvider>
        <Sidebar
          activeTab="overview"
          onSelect={() => {}}
          user={NORMAL_USER}
          collapsed={false}
          onToggleCollapse={() => {}}
          mobileOpen={false}
          onCloseMobile={() => {}}
        />
      </ThemeProvider>
    );
    expect(screen.queryByText(/Admin Console/i)).not.toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <Sidebar
          activeTab="overview"
          onSelect={() => {}}
          user={ADMIN_USER}
          collapsed={false}
          onToggleCollapse={() => {}}
          mobileOpen={false}
          onCloseMobile={() => {}}
        />
      </ThemeProvider>
    );
    expect(screen.getByText(/Admin Console/i)).toBeInTheDocument();
  });

  it('refuses to render AdminPage or call admin APIs for normal users', () => {
    const overviewSpy = vi.spyOn(api, 'getAdminOverview');
    const monitoringSpy = vi.spyOn(api, 'getAdminMonitoring');

    const { container } = render(<AdminPage user={NORMAL_USER} />);
    expect(container.firstChild).toBeNull();
    expect(overviewSpy).not.toHaveBeenCalled();
    expect(monitoringSpy).not.toHaveBeenCalled();
  });

  it('redirects a normal user navigating directly to /app/admin back to /app/overview', async () => {
    storeAuthTokens('fake-normal-user-token');
    vi.spyOn(api, 'me').mockResolvedValue(NORMAL_USER);
    vi.spyOn(api, 'listAnalyses').mockResolvedValue([]);
    const adminOverviewSpy = vi.spyOn(api, 'getAdminOverview');

    render(
      <MemoryRouter initialEntries={['/app/admin']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByText(/Loading Ready Analyst AI/i)).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/Private Administrator Console/i)).not.toBeInTheDocument();
    expect(adminOverviewSpy).not.toHaveBeenCalled();
  });

  it('renders the Private Administrator Console for verified ADMIN users', async () => {
    vi.spyOn(api, 'getAdminOverview').mockResolvedValue({
      users: { total: 5, active: 5, admins: 1 },
      analytics: { datasets: 12, analyses_total: 10, analyses_completed: 9, analyses_failed: 1, analyses_running: 0, dashboards: 4 },
      feedback: { total: 3, open: 2, by_status: { submitted: 2 }, by_priority: { high: 1 } },
      health: { database: 'connected', redis: 'fallback_db', scheduler: 'active' },
    });
    vi.spyOn(api, 'getAdminMonitoring').mockResolvedValue({
      recent_analyses: [],
      scheduled_jobs: [],
      security: { revoked_tokens_count: 1, scheduler_healthy: true },
    });

    render(<AdminPage user={ADMIN_USER} />);
    expect(await screen.findByText(/Private Administrator Console/i)).toBeInTheDocument();
    expect(await screen.findByText(/Platform Users/i)).toBeInTheDocument();
  });
});
