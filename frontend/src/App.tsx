import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthScreen } from './components/AuthModal';
import { ChatDrawer } from './components/ChatDrawer';
import { CommandPalette } from './components/CommandPalette';
import { DataExplorer } from './components/DataExplorer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar, type NavTab } from './components/Sidebar';
import { TopNav } from './components/TopNav';
import { ACCESS_TOKEN_KEY, API_BASE, REFRESH_TOKEN_KEY, api, clearAuthTokens, storeAuthTokens } from './lib/api';
import {
  AI_ANALYST_ROUTE,
  APP_ROUTES,
  PUBLIC_ROUTES,
  pathForTab,
  sanitizeInternalRedirect,
  tabFromPathname,
} from './lib/navigation';
import { ThemeProvider } from './lib/theme';
import { LandingPage } from './pages/LandingPage';
import type { AnalysisDashboard, AnalysisSummary, User } from './types';

// Lazy-loaded workspace routes for code-splitting & faster initial load
const OverviewPage = lazy(() => import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const UploadPage = lazy(() => import('./pages/UploadPage').then((m) => ({ default: m.UploadPage })));
const PowerBiStudioPage = lazy(() => import('./pages/PowerBiStudioPage').then((m) => ({ default: m.PowerBiStudioPage })));
const BiStudioPage = lazy(() => import('./pages/BiStudioPage').then((m) => ({ default: m.BiStudioPage })));
const HistoryPage = lazy(() => import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const AgentsPage = lazy(() => import('./pages/AgentsPage').then((m) => ({ default: m.AgentsPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const DemoStudioPage = lazy(() => import('./pages/DemoStudioPage').then((m) => ({ default: m.DemoStudioPage })));
const FeedbackPage = lazy(() => import('./pages/FeedbackPage').then((m) => ({ default: m.FeedbackPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const AnalyticsStudioPage = lazy(() =>
  import('./pages/AnalyticsStudioPage').then((m) => ({ default: m.AnalyticsStudioPage }))
);

const PageSkeleton: React.FC = () => (
  <div className="space-y-4">
    <div className="h-8 w-64 skeleton-shimmer" />
    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
      <div className="h-24 skeleton-shimmer" />
      <div className="h-24 skeleton-shimmer" />
      <div className="h-24 skeleton-shimmer" />
      <div className="h-24 skeleton-shimmer" />
    </div>
    <div className="h-72 skeleton-shimmer" />
  </div>
);

interface WorkspaceShellProps {
  user: User;
  analyses: AnalysisSummary[];
  activeAnalysisId: string | null;
  activeAnalysis: AnalysisDashboard | null;
  onSelectAnalysis: (id: string) => void;
  onUploaded: (newAnalysisId: string) => void;
  onRefreshActive: () => void;
  onDeletedDataset: (datasetId: string) => void;
  onLogout: () => void;
}

const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  user,
  analyses,
  activeAnalysisId,
  activeAnalysis,
  onSelectAnalysis,
  onUploaded,
  onRefreshActive,
  onDeletedDataset,
  onLogout,
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  const activeTab: NavTab = tabFromPathname(location.pathname);
  const isAdmin = (user.role || '').toLowerCase() === 'admin';
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(location.pathname === AI_ANALYST_ROUTE);

  // Open AI Analyst drawer automatically when arriving at /app/ai-analyst
  useEffect(() => {
    if (location.pathname === AI_ANALYST_ROUTE) {
      setChatOpen(true);
    }
  }, [location.pathname]);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const runningCount = useMemo(
    () => analyses.filter((a) => a.status === 'running' || a.status === 'pending').length,
    [analyses]
  );

  const navigateToTab = useCallback(
    (tab: NavTab) => {
      const target = pathForTab(tab);
      if (location.pathname !== target) {
        navigate(target);
      }
    },
    [location.pathname, navigate]
  );

  return (
    <div className="h-screen overflow-hidden flex bg-ra-bg text-ra-text">
      <Sidebar
        activeTab={activeTab}
        onSelect={navigateToTab}
        activeDatasetName={activeAnalysis?.dataset_name}
        user={user}
        onLogout={onLogout}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <TopNav
          activeTab={activeTab}
          activeDatasetName={activeAnalysis?.dataset_name}
          user={user}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenChat={() => setChatOpen(true)}
          onNavigate={navigateToTab}
          onLogout={onLogout}
          runningCount={runningCount}
        />

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
            <Suspense fallback={<PageSkeleton />}>
              {activeTab === 'overview' && (
                <OverviewPage
                  analysis={activeAnalysis}
                  analyses={analyses}
                  user={user}
                  onSelectAnalysis={onSelectAnalysis}
                  onGoUpload={() => navigateToTab('upload')}
                  onOpenChat={() => setChatOpen(true)}
                  onGoDashboards={() => navigateToTab('powerbi')}
                  onGoStudio={() => navigateToTab('studio')}
                />
              )}
              {activeTab === 'upload' && <UploadPage onUploaded={onUploaded} />}
              {activeTab === 'powerbi' && <PowerBiStudioPage analysis={activeAnalysis} />}
              {(activeTab === 'bi' || activeTab === 'automation') && (
                <BiStudioPage
                  analysis={activeAnalysis}
                  initialMode={activeTab === 'automation' ? 'automation' : 'bi'}
                />
              )}
              {activeTab === 'studio' && (
                <AnalyticsStudioPage
                  analysis={activeAnalysis}
                  analyses={analyses}
                  onGoUpload={() => navigateToTab('upload')}
                />
              )}
              {activeTab === 'explorer' && (
                <div className="space-y-4 ra-page-enter">
                  <div>
                    <h1 className="ra-page-title">Data Explorer</h1>
                    <p className="text-xs text-ed-inkSecondary mt-1">
                      Inspect original vs. cleaned records, search, sort, and verify data transformations.
                    </p>
                  </div>
                  {activeAnalysis ? (
                    <DataExplorer datasetId={activeAnalysis.dataset_id} />
                  ) : (
                    <div className="card-surface p-8 text-center text-xs text-ra-textSecondary">
                      Upload or select a dataset to explore its records.
                    </div>
                  )}
                </div>
              )}
              {activeTab === 'history' && (
                <HistoryPage
                  analyses={analyses}
                  activeId={activeAnalysisId || undefined}
                  onSelect={(id) => {
                    onSelectAnalysis(id);
                    navigateToTab('overview');
                  }}
                  onRefresh={onRefreshActive}
                  onDeleted={onDeletedDataset}
                />
              )}
              {activeTab === 'agents' && <AgentsPage analysis={activeAnalysis} onRefresh={onRefreshActive} />}
              {activeTab === 'reports' && <ReportsPage analyses={analyses} />}
              {activeTab === 'demo' && (
                <DemoStudioPage
                  analysis={activeAnalysis}
                  onNavigate={navigateToTab}
                  onOpenChat={() => setChatOpen(true)}
                />
              )}
              {activeTab === 'feedback' && <FeedbackPage user={user} />}
              {activeTab === 'settings' && <SettingsPage />}
              {activeTab === 'admin' &&
                (isAdmin ? <AdminPage user={user} /> : <Navigate to={APP_ROUTES.overview} replace />)}
            </Suspense>
          </main>

          <ChatDrawer
            analysisId={activeAnalysisId}
            datasetName={activeAnalysis?.dataset_name}
            open={chatOpen}
            onClose={() => setChatOpen(false)}
          />
        </div>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={navigateToTab}
        onSelectAnalysis={(id) => {
          onSelectAnalysis(id);
          navigateToTab('overview');
        }}
        onOpenChat={() => setChatOpen(true)}
        analyses={analyses}
        activeAnalysis={activeAnalysis}
        user={user}
      />
    </div>
  );
};

function AppContent() {
  const location = useLocation();
  const navigate = useNavigate();

  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [analyses, setAnalyses] = useState<AnalysisSummary[]>([]);
  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(null);
  const [activeAnalysis, setActiveAnalysis] = useState<AnalysisDashboard | null>(null);

  // Quietly pre-warm the Render free-tier backend on initial page load so it is ready before Sign In
  useEffect(() => {
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      fetch(`${API_BASE}/health`, { method: 'GET' }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const token = localStorage.getItem(ACCESS_TOKEN_KEY);
    const refresh = localStorage.getItem(REFRESH_TOKEN_KEY);
    if (!token && !refresh) {
      setAuthChecked(true);
      return;
    }
    const restoreSession = async () => {
      if (token) {
        try {
          const u = await api.me();
          setUser(u);
          return;
        } catch {
          // Access token expired or invalid — attempt silent refresh below if available
        }
      }
      if (refresh) {
        try {
          const rotated = await api.refreshToken(refresh);
          storeAuthTokens(rotated.access_token, rotated.refresh_token);
          setUser(rotated.user);
          return;
        } catch {
          // Refresh token invalid or expired
        }
      }
      clearAuthTokens();
    };
    restoreSession().finally(() => setAuthChecked(true));
  }, []);

  const loadAnalyses = useCallback(async () => {
    if (!user) return;
    try {
      const list = await api.listAnalyses();
      setAnalyses(list);
      if (!activeAnalysisId && list.length > 0) {
        setActiveAnalysisId(list[0].id);
      }
    } catch {
      // ignore
    }
  }, [activeAnalysisId, user]);

  const loadActiveAnalysis = useCallback(async (id: string) => {
    try {
      const data = await api.getAnalysis(id);
      setActiveAnalysis(data);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (user) loadAnalyses();
  }, [user, loadAnalyses]);

  useEffect(() => {
    if (user && activeAnalysisId) loadActiveAnalysis(activeAnalysisId);
  }, [user, activeAnalysisId, loadActiveAnalysis]);

  // Poll while analysis is pending or running
  useEffect(() => {
    if (!user || !activeAnalysisId || !activeAnalysis) return;
    if (activeAnalysis.status === 'pending' || activeAnalysis.status === 'running') {
      const timer = setInterval(() => {
        loadActiveAnalysis(activeAnalysisId);
        loadAnalyses();
      }, 1500);
      return () => clearInterval(timer);
    }
  }, [user, activeAnalysisId, activeAnalysis, loadActiveAnalysis, loadAnalyses]);

  const handleAuthenticated = useCallback(
    (authenticatedUser: User) => {
      setUser(authenticatedUser);
      const state = location.state as { from?: string } | null;
      const destination = sanitizeInternalRedirect(state?.from, APP_ROUTES.overview);
      navigate(destination, { replace: true });
    },
    [location.state, navigate]
  );

  const handleLogout = useCallback(async () => {
    const token = localStorage.getItem(ACCESS_TOKEN_KEY);
    if (token) {
      await api.logout().catch(() => {});
    }
    clearAuthTokens();
    // Navigate away from /app/* first so the protected route guard doesn't intercept logout to /login
    navigate(PUBLIC_ROUTES.LANDING, { replace: true });
    setTimeout(() => {
      setUser(null);
      setAnalyses([]);
      setActiveAnalysisId(null);
      setActiveAnalysis(null);
    }, 0);
  }, [navigate]);

  const handleUploaded = useCallback(
    (newAnalysisId: string) => {
      setActiveAnalysisId(newAnalysisId);
      navigate(APP_ROUTES.agents);
      loadAnalyses();
      loadActiveAnalysis(newAnalysisId);
    },
    [loadActiveAnalysis, loadAnalyses, navigate]
  );

  // Centralized public CTA navigation (always normal push so Browser Back returns to /)
  const goToLogin = useCallback(
    (intendedPath?: string) => {
      if (user) {
        navigate(sanitizeInternalRedirect(intendedPath, APP_ROUTES.overview));
        return;
      }
      navigate(PUBLIC_ROUTES.LOGIN, intendedPath ? { state: { from: intendedPath } } : undefined);
    },
    [navigate, user]
  );

  const goToRegister = useCallback(
    (intendedPath?: string) => {
      if (user) {
        navigate(sanitizeInternalRedirect(intendedPath, APP_ROUTES.overview));
        return;
      }
      navigate(PUBLIC_ROUTES.REGISTER, intendedPath ? { state: { from: intendedPath } } : undefined);
    },
    [navigate, user]
  );

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ra-bg text-sm text-ra-textSecondary">
        Loading Ready Analyst AI...
      </div>
    );
  }

  return (
    <Routes>
      {/* Official Public Landing Page */}
      <Route
        path={PUBLIC_ROUTES.LANDING}
        element={
          <LandingPage
            onSignIn={() => goToLogin()}
            onGetStarted={() => goToRegister()}
            onTryAiAnalyst={() => goToLogin(AI_ANALYST_ROUTE)}
            onRunDataset={() => goToLogin(APP_ROUTES.upload)}
            onOpenBuilder={() => goToLogin(APP_ROUTES.powerbi)}
          />
        }
      />

      {/* Public Login & Register Routes */}
      <Route
        path={PUBLIC_ROUTES.LOGIN}
        element={
          user ? (
            <Navigate
              to={sanitizeInternalRedirect((location.state as { from?: string } | null)?.from, APP_ROUTES.overview)}
              replace
            />
          ) : (
            <AuthScreen
              initialMode="login"
              onAuthenticated={(u) => handleAuthenticated(u)}
              onBackToLanding={() => navigate(PUBLIC_ROUTES.LANDING)}
              onSwitchMode={(m) =>
                navigate(m === 'register' ? PUBLIC_ROUTES.REGISTER : PUBLIC_ROUTES.LOGIN, {
                  replace: true,
                  state: location.state,
                })
              }
            />
          )
        }
      />
      <Route
        path={PUBLIC_ROUTES.REGISTER}
        element={
          user ? (
            <Navigate
              to={sanitizeInternalRedirect((location.state as { from?: string } | null)?.from, APP_ROUTES.overview)}
              replace
            />
          ) : (
            <AuthScreen
              initialMode="register"
              onAuthenticated={(u) => handleAuthenticated(u)}
              onBackToLanding={() => navigate(PUBLIC_ROUTES.LANDING)}
              onSwitchMode={(m) =>
                navigate(m === 'register' ? PUBLIC_ROUTES.REGISTER : PUBLIC_ROUTES.LOGIN, {
                  replace: true,
                  state: location.state,
                })
              }
            />
          )
        }
      />

      {/* Protected Workspace Routes */}
      <Route
        path="/app/*"
        element={
          user ? (
            <WorkspaceShell
              user={user}
              analyses={analyses}
              activeAnalysisId={activeAnalysisId}
              activeAnalysis={activeAnalysis}
              onSelectAnalysis={setActiveAnalysisId}
              onUploaded={handleUploaded}
              onRefreshActive={() => {
                loadAnalyses();
                if (activeAnalysisId) loadActiveAnalysis(activeAnalysisId);
              }}
              onDeletedDataset={(deletedDatasetId) => {
                setAnalyses((prev) => {
                  const remaining = prev.filter((item) => item.dataset_id !== deletedDatasetId);
                  if (activeAnalysis?.dataset_id === deletedDatasetId) {
                    const nextId = remaining.length > 0 ? remaining[0].id : null;
                    setActiveAnalysisId(nextId);
                    if (!nextId) setActiveAnalysis(null);
                  }
                  return remaining;
                });
              }}
              onLogout={handleLogout}
            />
          ) : (
            <Navigate to={PUBLIC_ROUTES.LOGIN} state={{ from: location.pathname }} replace />
          )
        }
      />

      {/* Safe Catch-All Fallback */}
      <Route
        path="*"
        element={<Navigate to={user ? APP_ROUTES.overview : PUBLIC_ROUTES.LANDING} replace />}
      />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
