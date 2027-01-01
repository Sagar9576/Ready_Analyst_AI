import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { LandingPage } from '../pages/LandingPage';
import {
  AI_ANALYST_ROUTE,
  APP_ROUTES,
  pathForTab,
  sanitizeInternalRedirect,
  tabFromPathname,
} from '../lib/navigation';

beforeAll(() => {
  // JSDOM shims for GSAP, Recharts ResponsiveContainer, IntersectionObserver, and Canvas
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });

  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (window as unknown as { ResizeObserver: typeof MockResizeObserver }).ResizeObserver = MockResizeObserver;

  class MockIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  (window as unknown as { IntersectionObserver: typeof MockIntersectionObserver }).IntersectionObserver =
    MockIntersectionObserver;

  Element.prototype.scrollIntoView = vi.fn();

  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
    clearRect: vi.fn(),
    setTransform: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    strokeStyle: '',
    fillStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('Navigation & Redirect Security Helpers', () => {
  it('maps workspace routes to tabs and back accurately', () => {
    expect(tabFromPathname('/app/overview')).toBe('overview');
    expect(tabFromPathname('/app/ai-analyst')).toBe('overview');
    expect(tabFromPathname('/app/dashboards')).toBe('powerbi');
    expect(tabFromPathname('/app/bi')).toBe('bi');
    expect(tabFromPathname('/app/agents')).toBe('agents');
    expect(pathForTab('powerbi')).toBe('/app/dashboards');
    expect(pathForTab('upload')).toBe('/app/upload');
  });

  it('blocks open redirects and login redirect loops', () => {
    expect(sanitizeInternalRedirect('https://evil.example/phish')).toBe(APP_ROUTES.overview);
    expect(sanitizeInternalRedirect('//evil.example/phish')).toBe(APP_ROUTES.overview);
    expect(sanitizeInternalRedirect('/login')).toBe(APP_ROUTES.overview);
    expect(sanitizeInternalRedirect('/register?next=/app')).toBe(APP_ROUTES.overview);
    expect(sanitizeInternalRedirect('/not-app-route')).toBe(APP_ROUTES.overview);
    expect(sanitizeInternalRedirect(AI_ANALYST_ROUTE)).toBe(AI_ANALYST_ROUTE);
    expect(sanitizeInternalRedirect('/app/dashboards')).toBe('/app/dashboards');
  });
});

describe('Official LandingPage Interactions', () => {
  const makeHandlers = () => ({
    onSignIn: vi.fn(),
    onGetStarted: vi.fn(),
    onTryAiAnalyst: vi.fn(),
    onRunDataset: vi.fn(),
    onOpenBuilder: vi.fn(),
  });

  it('renders official branding, 4 autonomous AI agents, and fires CTA callbacks', () => {
    const handlers = makeHandlers();
    render(<LandingPage {...handlers} />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/FROM RAW DATA/i);
    expect(screen.getByText(/4 Autonomous AI Agents & Ready Dash BI/i)).toBeInTheDocument();
    expect(screen.getAllByText(/DataPrepAgent/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/TransformEDAAgent/i)).toBeInTheDocument();
    expect(screen.getByText(/StatsVizAgent/i)).toBeInTheDocument();
    expect(screen.getByText(/InsightReportAgent/i)).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Sign in/i })[0]);
    expect(handlers.onSignIn).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /^Get Started$/i }));
    expect(handlers.onGetStarted).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Try AI Analyst on Your Data/i }));
    expect(handlers.onTryAiAnalyst).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Launch Full Dashboard Studio/i }));
    expect(handlers.onOpenBuilder).toHaveBeenCalledTimes(1);
  });

  it('updates transformation table and quality score on Before/After toggle', () => {
    render(<LandingPage {...makeHandlers()} />);

    expect(screen.getAllByText(/96\.4 \/ 100/).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getByRole('button', { name: /Before · Raw/i }));
    expect(screen.getByText(/71\.4 \/ 100/)).toBeInTheDocument();
    expect(screen.getByText('NULL')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /After · Clean/i }));
    expect(screen.getAllByText(/96\.4 \/ 100/).length).toBeGreaterThanOrEqual(1);
  });

  it('dynamically recalculates Ready Dash KPIs and animates metrics/chart switches when filters change', () => {
    render(<LandingPage {...makeHandlers()} />);

    expect(screen.getByText('$3,157K')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'North' }));
    fireEvent.click(screen.getByRole('button', { name: 'Q2' }));

    expect(screen.getByText('$734K')).toBeInTheDocument();
    expect(screen.getByText('$222K')).toBeInTheDocument();
    expect(screen.getByText('1,602')).toBeInTheDocument();

    // Switch metrics (Revenue -> Profit -> Orders) and chart types (Area -> Bar -> Line)
    fireEvent.click(screen.getByRole('button', { name: /^profit$/i }));
    expect(screen.getByText(/Monthly Trend · Net Profit/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^orders$/i }));
    expect(screen.getByText(/Monthly Trend · Order Volume/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^bar$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^line$/i }));
    fireEvent.click(screen.getByRole('button', { name: /^area$/i }));
    expect(screen.getByText(/Regional Mix · Order Volume/i)).toBeInTheDocument();
  });

  it('switches across all 6 industry domains including Entertainment and Cricket', () => {
    render(<LandingPage {...makeHandlers()} />);

    for (const label of ['E-Commerce', 'HR Analytics', 'Railway', 'Healthcare', 'Entertainment', 'Cricket']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }

    fireEvent.click(screen.getByRole('tab', { name: 'Entertainment' }));
    expect(screen.getByText(/Entertainment Executive View/i)).toBeInTheDocument();
    expect(screen.getByText('482K')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Cricket' }));
    expect(screen.getByText(/Cricket Executive View/i)).toBeInTheDocument();
    expect(screen.getByText('14,820')).toBeInTheDocument();
  });

  it('handles interactive AI Analyst conversation turns', async () => {
    render(<LandingPage {...makeHandlers()} />);

    fireEvent.click(screen.getByRole('button', { name: /How can we maximize profit next quarter/i }));
    await waitFor(
      () => {
        expect(screen.getByText(/Three high-impact actions backed by ANOVA/i)).toBeInTheDocument();
      },
      { timeout: 1500 }
    );
  });
});

describe('App Routing & Authentication Guards', () => {
  it('renders official LandingPage at / and navigates to /login via CTA', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/FROM RAW DATA/i);
    fireEvent.click(screen.getByRole('button', { name: /Try AI Analyst on Your Data/i }));

    expect(await screen.findByRole('button', { name: /^Back$/i })).toBeInTheDocument();
  });

  it('redirects unauthenticated /app/overview requests to /login and allows returning to website', async () => {
    render(
      <MemoryRouter initialEntries={['/app/overview']}>
        <App />
      </MemoryRouter>
    );

    const backBtn = await screen.findByRole('button', { name: /^Back$/i });
    expect(backBtn).toBeInTheDocument();

    fireEvent.click(backBtn);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/FROM RAW DATA/i);
  });

  it('redirects unknown routes to / when unauthenticated', async () => {
    render(
      <MemoryRouter initialEntries={['/preview/cinematic']}>
        <App />
      </MemoryRouter>
    );

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(/FROM RAW DATA/i);
  });
});
