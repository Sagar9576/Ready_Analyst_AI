import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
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

describe('Secure Automatic Logout & Session Lifecycle', () => {
  it('stores auth tokens exclusively in sessionStorage and never in localStorage', () => {
    localStorage.setItem(ACCESS_TOKEN_KEY, 'stale-legacy-token');
    storeAuthTokens(makeFakeJwt(3600), 'refresh-tok-123');

    expect(sessionStorage.getItem(ACCESS_TOKEN_KEY)).toBeTruthy();
    expect(sessionStorage.getItem(REFRESH_TOKEN_KEY)).toBe('refresh-tok-123');
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
    expect(localStorage.getItem(REFRESH_TOKEN_KEY)).toBeNull();
    expect(hasActiveSession()).toBe(true);
  });

  it('requires login on a new tab or reopened browser (empty sessionStorage)', async () => {
    // Even if someone had a stale token in localStorage, new tab/browser has empty sessionStorage
    localStorage.setItem(ACCESS_TOKEN_KEY, makeFakeJwt(3600));
    const meSpy = vi.spyOn(api, 'me');

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Welcome back/i)).toBeInTheDocument();
    expect(meSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(ACCESS_TOKEN_KEY)).toBeNull();
  });

  it('preserves authenticated workspace across normal page refresh within active tab', async () => {
    storeAuthTokens(makeFakeJwt(3600), 'refresh-ok');
    vi.spyOn(api, 'me').mockResolvedValue(TEST_USER);
    vi.spyOn(api, 'listAnalyses').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.queryByText(/Loading Ready Analyst AI/i)).not.toBeInTheDocument();
    });
    expect((await screen.findAllByText(/Session User/i)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Sign In to Workspace/i })).not.toBeInTheDocument();
  });

  it('synchronizes logout across multiple tabs via logout broadcast', async () => {
    storeAuthTokens(makeFakeJwt(3600), 'refresh-multi');
    vi.spyOn(api, 'me').mockResolvedValue(TEST_USER);
    vi.spyOn(api, 'listAnalyses').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect((await screen.findAllByText(/Session User/i)).length).toBeGreaterThan(0);

    // Simulate logout triggered from another open tab (storage event fallback)
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'ra_logout_event',
        newValue: String(Date.now()),
      })
    );
    broadcastLogout();

    expect(await screen.findByRole('button', { name: /Sign In to Workspace/i })).toBeInTheDocument();
    expect(hasActiveSession()).toBe(false);
  });

  it('automatically logs out and redirects when the JWT session is expired', async () => {
    storeAuthTokens(makeFakeJwt(-60), 'refresh-expired');
    vi.spyOn(api, 'me').mockResolvedValue(TEST_USER);
    vi.spyOn(api, 'listAnalyses').mockResolvedValue([]);
    vi.spyOn(api, 'logout').mockResolvedValue({ status: 'ok', message: 'revoked' });

    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('button', { name: /Sign In to Workspace/i })).toBeInTheDocument();
    expect(hasActiveSession()).toBe(false);
  });

  it('blocks protected workspace access on Back navigation / bfcache pageshow after logout', async () => {
    clearAuthTokens();
    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    const pageshowEvent = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(pageshowEvent, 'persisted', { value: true });
    window.dispatchEvent(pageshowEvent);

    expect(await screen.findByText(/Welcome back/i)).toBeInTheDocument();
    expect(screen.queryByText(/Session User/i)).not.toBeInTheDocument();
  });
});
