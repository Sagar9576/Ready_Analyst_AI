import type { NavTab } from '../components/Sidebar';

export const PUBLIC_ROUTES = {
  LANDING: '/',
  LOGIN: '/login',
  REGISTER: '/register',
} as const;

export const APP_ROUTES: Record<NavTab, string> = {
  overview: '/app/overview',
  upload: '/app/upload',
  history: '/app/datasets',
  agents: '/app/agents',
  powerbi: '/app/dashboards',
  bi: '/app/bi',
  studio: '/app/studio',
  cleaning: '/app/cleaning',
  explorer: '/app/explorer',
  reports: '/app/reports',
  automation: '/app/automation',
  demo: '/app/showcase',
  feedback: '/app/feedback',
  settings: '/app/settings',
  admin: '/app/admin',
};

export const AI_ANALYST_ROUTE = '/app/ai-analyst';

const PATH_TO_TAB: Record<string, NavTab> = {
  '/app': 'overview',
  '/app/': 'overview',
  '/app/overview': 'overview',
  '/app/ai-analyst': 'overview',
  '/app/upload': 'upload',
  '/app/datasets': 'history',
  '/app/history': 'history',
  '/app/agents': 'agents',
  '/app/dashboards': 'powerbi',
  '/app/bi': 'bi',
  '/app/studio': 'studio',
  '/app/cleaning': 'cleaning',
  '/app/explorer': 'explorer',
  '/app/reports': 'reports',
  '/app/automation': 'automation',
  '/app/showcase': 'demo',
  '/app/demo': 'demo',
  '/app/feedback': 'feedback',
  '/app/settings': 'settings',
  '/app/admin': 'admin',
};

export function tabFromPathname(pathname: string): NavTab {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return PATH_TO_TAB[normalized] || 'overview';
}

export function pathForTab(tab: NavTab): string {
  return APP_ROUTES[tab] || APP_ROUTES.overview;
}

/**
 * Validates an intended post-login redirect path to prevent open redirects
 * and redirect loops back to /login or /register.
 */
export function sanitizeInternalRedirect(
  candidate: unknown,
  fallback: string = APP_ROUTES.overview
): string {
  if (typeof candidate !== 'string') return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('://')) {
    return fallback;
  }
  const lower = trimmed.toLowerCase();
  if (lower === '/login' || lower === '/register' || lower.startsWith('/login?') || lower.startsWith('/register?')) {
    return fallback;
  }
  if (trimmed.startsWith('/app')) {
    return trimmed;
  }
  return fallback;
}
