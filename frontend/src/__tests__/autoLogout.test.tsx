import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import App from '../App';
import {
  ACCESS_TOKEN_KEY,
  REFRESH_TOKEN_KEY,
  api,
  broadcastLogout,
  clearAuthTokens,
  hasActiveSession,
  storeAuthTokens,
} from '../lib/api';
import type { User } from '../types';

const TEST_USER: User = {
  id: 'u-session-1',
  email: 'session.user@example.com',
  full_name: 'Session User',
  role: 'analyst',
  created_at: '2027-01-01T00:00:00Z',
};

function makeFakeJwt(expOffsetSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(JSON.stringify({ sub: TEST_USER.id, exp: Math.floor(Date.now() / 1000) + expOffsetSeconds }));
  return `${header}.${payload}.signature`;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearAuthTokens();
  localStorage.clear();
  sessionStorage.clear();
});

describe('Reload, Browser Back, Multi-Tab & In-Memory Automatic Logout', () => {
  it('TEST 8: stores auth tokens strictly in memory — never in localStorage or sessionStorage', () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'stale-ls-token');
    sessionStorage.setItem(ACCESS_TOKEN_KEY, 'stale-ss-token');
    storeAuthTokens(makeFakeJwt(3600), 'refresh-tok-123');

    expect(hasActiveSession()).toBe(true);
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
  });

  it('TEST 1: terminates authentication and shows Login page when browser navigation type is reload', async () => {
    storeAuthTokens(makeFakeJwt(3600), 'refresh-before-reload');
    const logoutSpy = vi.spyOn(api, 'logout').mockResolvedValue({ status: 'ok', message: 'revoked' });
    const meSpy = vi.spyOn(api, 'me').mockResolvedValue(TEST_USER);
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { type: 'reload' } as PerformanceNavigationTiming,
    ]);

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('button', { name: /Sign In to Workspace/i })).toBeInTheDocument();
    expect(hasActiveSession()).toBe(false);
    expect(logoutSpy).toHaveBeenCalled();
    expect(meSpy).not.toHaveBeenCalled();
  });

  it('TEST 2: logs user out and shows Login page when browser Back (popstate) fires inside workspace', async () => {
    storeAuthTokens(makeFakeJwt(3600), 'refresh-back-test');
    vi.spyOn(api, 'me').mockResolvedValue(TEST_USER);
    vi.spyOn(api, 'listAnalyses').mockResolvedValue([]);
    const logoutSpy = vi.spyOn(api, 'logout').mockResolvedValue({ status: 'ok', message: 'revoked' });

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect((await screen.findAllByText(/Session User/i)).length).toBeGreaterThan(0);

    // Simulate clicking browser Back button
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(await screen.findByRole('button', { name: /Sign In to Workspace/i })).toBeInTheDocument();
    expect(hasActiveSession()).toBe(false);
    expect(logoutSpy).toHaveBeenCalled();
  });

  it('TEST 3: prevents browser Forward / bfcache restoration from reopening workspace after logout', async () => {
    clearAuthTokens();
    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    const pageshowEvent = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(pageshowEvent, 'persisted', { value: true });
    window.dispatchEvent(pageshowEvent);

    expect(await screen.findByRole('button', { name: /Sign In to Workspace/i })).toBeInTheDocument();
    expect(screen.queryByText(/Session User/i)).not.toBeInTheDocument();
  });

  it('TEST 4: requires login after closing tab and reopening website (fresh empty memory)', async () => {
    const meSpy = vi.spyOn(api, 'me');
    vi.spyOn(api, 'logout').mockResolvedValue({ status: 'ok', message: 'revoked' });

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('button', { name: /Sign In to Workspace/i })).toBeInTheDocument();
    expect(meSpy).not.toHaveBeenCalled();
  });

  it('TEST 5: synchronizes logout across multiple open tabs via logout broadcast', async () => {
    storeAuthTokens(makeFakeJwt(3600), 'refresh-multi');
    vi.spyOn(api, 'me').mockResolvedValue(TEST_USER);
    vi.spyOn(api, 'listAnalyses').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect((await screen.findAllByText(/Session User/i)).length).toBeGreaterThan(0);

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'ra_logout_event',
          newValue: String(Date.now()),
        })
      );
      broadcastLogout();
    });

    expect(await screen.findByRole('button', { name: /Sign In to Workspace/i })).toBeInTheDocument();
    expect(hasActiveSession()).toBe(false);
  });

  it('TEST 6: preserves normal internal workspace navigation without triggering logout', async () => {
    storeAuthTokens(makeFakeJwt(3600), 'refresh-nav');
    vi.spyOn(api, 'me').mockResolvedValue(TEST_USER);
    vi.spyOn(api, 'listAnalyses').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect((await screen.findAllByText(/Session User/i)).length).toBeGreaterThan(0);

    // Click internal Sidebar navigation item ("My Datasets")
    fireEvent.click(screen.getByRole('button', { name: /My Datasets/i }));

    expect(await screen.findByText(/Projects & Analysis History/i, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(hasActiveSession()).toBe(true);
    expect(screen.queryByRole('button', { name: /Sign In to Workspace/i })).not.toBeInTheDocument();
  });
});
