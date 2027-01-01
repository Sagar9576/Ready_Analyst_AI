import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthScreen } from './components/AuthModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar, type NavTab } from './components/Sidebar';
import { TopNav } from './components/TopNav';
import {
  API_BASE,
  api,
  broadcastLogout,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  getTokenExpiryMs,
  hasActiveSession,
  isPageReload,
  storeAuthTokens,
  subscribeToLogout,
} from './lib/api';
import {
  AI_ANALYST_ROUTE,
  APP_ROUTES,
  PUBLIC_ROUTES,
  pathForTab,
  sanitizeInternalRedirect,
  tabFromPathname,
} from './lib/navigation';
import { ThemeProvider } from './lib/theme';
import type { AnalysisDashboard, AnalysisSummary, User } from './types';

// Lazy-loaded pages & heavy drawers for fast initial page paint
const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })));
const ChatDrawer = lazy(() => import('./components/ChatDrawer').then((m) => ({ default: m.ChatDrawer })));
const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
const DataExplorer = lazy(() => import('./components/DataExplorer').then((m) => ({ default: m.DataExplorer })));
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
const DataCleaningPage = lazy(() =>
  import('./pages/DataCleaningPage').then((m) => ({ default: m.DataCleaningPage }))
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
  multiWorkspaces: any[];
  activeAnalysisId: string | null;
  activeAnalysis: AnalysisDashboard | null;
  pendingWorkspaceId: string | null;
  onClearPendingWorkspace: () => void;
  onOpenMultiWorkspace: (workspaceId: string) => void;
  onSelectAnalysis: (id: string) => void;
  onUploaded: (newAnalysisId: string) => void;
  onRefreshActive: () => void;
  onDeletedDataset: (datasetId: string) => void;
  onLogout: () => void;
}

const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  user,
  analyses,
  multiWorkspaces,
  activeAnalysisId,
  activeAnalysis,
  pendingWorkspaceId,
  onClearPendingWorkspace,
  onOpenMultiWorkspace,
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
                  multiWorkspaces={multiWorkspaces}
                  user={user}
                  onSelectAnalysis={onSelectAnalysis}
                  onOpenMultiWorkspace={(wsId) => {
                    onOpenMultiWorkspace(wsId);
                    navigateToTab('upload');
                  }}
                  onGoUpload={() => navigateToTab('upload')}
                  onOpenChat={() => setChatOpen(true)}
                  onGoDashboards={() => navigateToTab('powerbi')}
                  onGoStudio={() => navigateToTab('studio')}
                />
              )}
              {activeTab === 'upload' && (
                <UploadPage
                  onUploaded={onUploaded}
                  onOpenAnalysis={(id) => {
                    onSelectAnalysis(id);
                    navigateToTab('overview');
                  }}
                  onRefreshWorkspaces={onRefreshActive}
                  initialWorkspaceId={pendingWorkspaceId}
                  onClearInitialWorkspace={onClearPendingWorkspace}
                />
              )}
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
              {activeTab === 'cleaning' && (
                <DataCleaningPage
                  activeDatasetId={activeAnalysis?.dataset_id}
                  onReanalyzed={(newAnalysisId) => {
                    onUploaded(newAnalysisId);
                  }}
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

          {chatOpen && (
            <Suspense fallback={null}>
              <ChatDrawer
                analysisId={activeAnalysisId}
                datasetName={activeAnalysis?.dataset_name}
                open={chatOpen}
                onClose={() => setChatOpen(false)}
              />
            </Suspense>
          )}
        </div>
      </div>

      {paletteOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
    </div>
  );
};

function AppContent() {
  const location = useLocation();
  const navigate = useNavigate();

  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(() => isPageReload() || !hasActiveSession());

  const [analyses, setAnalyses] = useState<AnalysisSummary[]>([]);
  const [multiWorkspaces, setMultiWorkspaces] = useState<any[]>([]);
  const [pendingWorkspaceId, setPendingWorkspaceId] = useState<string | null>(null);
  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(null);
  const [activeAnalysis, setActiveAnalysis] = useState<AnalysisDashboard | null>(null);

  // Quietly pre-warm the Render free-tier backend on initial page load so it is ready before Sign In
  useEffect(() => {
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      fetch(`${API_BASE}/health`, { method: 'GET' }).catch(() => {});
    }
  }, []);

  // Wipe in-memory state cleanly on logout or remote tab sign-out
  const clearClientSessionState = useCallback(() => {
    clearAuthTokens();
    setUser(null);
    setAnalyses([]);
    setMultiWorkspaces([]);
    setPendingWorkspaceId(null);
    setActiveAnalysisId(null);
    setActiveAnalysis(null);
  }, []);

  // Centralized session termination: revokes backend tokens/cookies, clears state, syncs tabs, redirects to /login
  const terminateSessionAndRedirect = useCallback(
    (shouldBroadcast = true) => {
      const refresh = getRefreshToken();
      api.logout(refresh).catch(() => {});
      clearClientSessionState();
      if (shouldBroadcast) {
        broadcastLogout();
      }
      navigate(PUBLIC_ROUTES.LOGIN, { replace: true });
    },
    [clearClientSessionState, navigate]
  );

  // Startup / Reload Logout Check:
  // - If browser navigation type is 'reload', ALWAYS terminate session (including HttpOnly cookies) and require login.
  // - Never silently restore sessions after reload, tab close, or browser close.
  useEffect(() => {
    const reloaded = isPageReload();
    if (reloaded || !hasActiveSession()) {
      clearClientSessionState();
      if (reloaded || location.pathname.startsWith('/app')) {
        api.logout().catch(() => {});
      }
      if (reloaded && location.pathname.startsWith('/app')) {
        navigate(PUBLIC_ROUTES.LOGIN, { replace: true });
      }
      setAuthChecked(true);
      return;
    }

    const token = getAccessToken();
    const refresh = getRefreshToken();
    const verifyInMemorySession = async () => {
      if (token) {
        try {
          const u = await api.me();
          setUser(u);
          return;
        } catch {
          // Access token expired or revoked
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
      clearClientSessionState();
    };
    verifyInMemorySession().finally(() => setAuthChecked(true));
    // Run strictly once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser Back Button Logout while inside authenticated workspace:
  // Internal sidebar/button navigation uses history.pushState (never fires popstate),
  // whereas clicking browser Back/Forward fires popstate -> immediately logs out & redirects to /login.
  useLayoutEffect(() => {
    if (!user) return;
    const onPopState = () => {
      terminateSessionAndRedirect(true);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [terminateSessionAndRedirect, user]);

  // Multi-tab logout synchronization: logging out in one tab immediately logs out all other open tabs
  useEffect(() => {
    return subscribeToLogout(() => {
      clearClientSessionState();
      if (location.pathname.startsWith('/app')) {
        navigate(PUBLIC_ROUTES.LOGIN, { replace: true });
      }
    });
  }, [clearClientSessionState, location.pathname, navigate]);

  // Browser lifecycle guard (pagehide / pageshow): prevent bfcache Back/Forward leaks after logout
  useEffect(() => {
    const onPageHide = () => {
      if (!hasActiveSession()) {
        setUser(null);
        setAnalyses([]);
        setActiveAnalysisId(null);
        setActiveAnalysis(null);
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted && !hasActiveSession()) {
        clearClientSessionState();
        if (window.location.pathname.startsWith('/app')) {
          navigate(PUBLIC_ROUTES.LOGIN, { replace: true });
        }
      }
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [clearClientSessionState, navigate]);

  // Automatic logout when the JWT session expires (timer + visibilitychange check)
  useEffect(() => {
    if (!user) return;
    const checkExpiry = () => {
      const expMs = getTokenExpiryMs(getAccessToken());
      if (expMs !== null && Date.now() >= expMs) {
        terminateSessionAndRedirect(true);
      }
    };

    const expMs = getTokenExpiryMs(getAccessToken());
    let timeoutId: number | undefined;
    if (expMs !== null) {
      const remaining = expMs - Date.now();
      if (remaining <= 0) {
        terminateSessionAndRedirect(true);
        return;
      }
      timeoutId = window.setTimeout(checkExpiry, Math.min(remaining + 250, 2_147_000_000));
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkExpiry();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [terminateSessionAndRedirect, user]);

  const loadAnalyses = useCallback(async () => {
    if (!user) return;
    try {
      const [list, wsList] = await Promise.all([
        api.listAnalyses(),
        api.listMultiDatasetWorkspaces().catch(() => []),
      ]);
      setAnalyses(list);
      setMultiWorkspaces(wsList);
      setActiveAnalysisId((prev) => prev || (list.length > 0 ? list[0].id : null));
    } catch {
      // ignore
    }
  }, [user]);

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
    terminateSessionAndRedirect(true);
  }, [terminateSessionAndRedirect]);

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
          <Suspense fallback={<div className="min-h-screen bg-[#F5F2EA]" />}>
            <LandingPage
              onSignIn={() => goToLogin()}
              onGetStarted={() => goToRegister()}
              onTryAiAnalyst={() => goToLogin(AI_ANALYST_ROUTE)}
              onRunDataset={() => goToLogin(APP_ROUTES.upload)}
              onOpenBuilder={() => goToLogin(APP_ROUTES.powerbi)}
            />
          </Suspense>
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
          user && hasActiveSession() ? (
            <WorkspaceShell
              user={user}
              analyses={analyses}
              multiWorkspaces={multiWorkspaces}
              activeAnalysisId={activeAnalysisId}
              activeAnalysis={activeAnalysis}
              pendingWorkspaceId={pendingWorkspaceId}
              onClearPendingWorkspace={() => setPendingWorkspaceId(null)}
              onOpenMultiWorkspace={setPendingWorkspaceId}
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
