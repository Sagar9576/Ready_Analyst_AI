import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AuthScreen } from './components/AuthModal';
import { ChatDrawer } from './components/ChatDrawer';
import { CommandPalette } from './components/CommandPalette';
import { DataExplorer } from './components/DataExplorer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Sidebar, type NavTab } from './components/Sidebar';
import { TopNav } from './components/TopNav';
import { api } from './lib/api';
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

function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [publicView, setPublicView] = useState<'landing' | 'login' | 'register'>('landing');

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const [analyses, setAnalyses] = useState<AnalysisSummary[]>([]);
  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(null);
  const [activeAnalysis, setActiveAnalysis] = useState<AnalysisDashboard | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('Ready Analyst_token');
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .me()
      .then((u) => setUser(u))
      .catch(() => localStorage.removeItem('Ready Analyst_token'))
      .finally(() => setAuthChecked(true));
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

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

  const runningCount = useMemo(
    () => analyses.filter((a) => a.status === 'running' || a.status === 'pending').length,
    [analyses]
  );

  const handleLogout = async () => {
    const token = localStorage.getItem('Ready Analyst_token');
    if (token) {
      await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    localStorage.removeItem('Ready Analyst_token');
    setUser(null);
    setPublicView('landing');
    setAnalyses([]);
    setActiveAnalysisId(null);
    setActiveAnalysis(null);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-ra-bg text-sm text-ra-textSecondary">
        Loading Ready Analyst AI...
      </div>
    );
  }

  if (!user) {
    if (publicView === 'landing') {
      return (
        <LandingPage
          onSignIn={() => setPublicView('login')}
          onGetStarted={() => setPublicView('register')}
          onExploreDemo={() => {
            const el = document.getElementById('dashboards');
            if (el) el.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      );
    }
    return (
      <AuthScreen
        initialMode={publicView === 'register' ? 'register' : 'login'}
        onAuthenticated={(u) => setUser(u)}
        onBackToLanding={() => setPublicView('landing')}
      />
    );
  }

  const handleUploaded = (newAnalysisId: string) => {
    setActiveAnalysisId(newAnalysisId);
    setActiveTab('agents');
    loadAnalyses();
    loadActiveAnalysis(newAnalysisId);
  };

  return (
    <div className="h-screen overflow-hidden flex bg-ra-bg text-ra-text">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        activeDatasetName={activeAnalysis?.dataset_name}
        user={user}
        onLogout={handleLogout}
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
          onNavigate={setActiveTab}
          onLogout={handleLogout}
          runningCount={runningCount}
        />

        <div className="flex-1 min-h-0 flex overflow-hidden">
          <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 overflow-y-auto">
            <Suspense fallback={<PageSkeleton />}>
              {activeTab === 'overview' && (
                <OverviewPage
                  analysis={activeAnalysis}
                  onGoUpload={() => setActiveTab('upload')}
                  onOpenChat={() => setChatOpen(true)}
                />
              )}
              {activeTab === 'upload' && <UploadPage onUploaded={handleUploaded} />}
              {activeTab === 'powerbi' && <PowerBiStudioPage analysis={activeAnalysis} />}
              {(activeTab === 'bi' || activeTab === 'automation') && <BiStudioPage analysis={activeAnalysis} />}
              {activeTab === 'explorer' && (
                <div className="space-y-4 ra-page-enter">
                  <div>
                    <h1 className="font-editorial text-3xl font-semibold text-ed-ink">Data Explorer</h1>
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
                    setActiveAnalysisId(id);
                    setActiveTab('overview');
                  }}
                />
              )}
              {activeTab === 'agents' && (
                <AgentsPage
                  analysis={activeAnalysis}
                  onRefresh={() => activeAnalysisId && loadActiveAnalysis(activeAnalysisId)}
                />
              )}
              {activeTab === 'reports' && <ReportsPage analyses={analyses} />}
              {activeTab === 'demo' && (
                <DemoStudioPage
                  analysis={activeAnalysis}
                  onNavigate={setActiveTab}
                  onOpenChat={() => setChatOpen(true)}
                />
              )}
              {activeTab === 'settings' && <SettingsPage />}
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
        onNavigate={setActiveTab}
        onSelectAnalysis={(id) => {
          setActiveAnalysisId(id);
          setActiveTab('overview');
        }}
        onOpenChat={() => setChatOpen(true)}
        analyses={analyses}
        user={user}
      />
    </div>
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
