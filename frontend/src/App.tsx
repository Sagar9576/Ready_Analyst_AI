import React, { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthModal';
import { ChatDrawer } from './components/ChatDrawer';
import { Sidebar, type NavTab } from './components/Sidebar';
import { api } from './lib/api';
import { AgentsPage } from './pages/AgentsPage';
import { BiStudioPage } from './pages/BiStudioPage';
import { HistoryPage } from './pages/HistoryPage';
import { OverviewPage } from './pages/OverviewPage';
import { PowerBiStudioPage } from './pages/PowerBiStudioPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { UploadPage } from './pages/UploadPage';
import type { AnalysisDashboard, AnalysisSummary, User } from './types';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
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

  const handleLogout = async () => {
    const token = localStorage.getItem('Ready Analyst_token');
    if (token) {
      await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
    }
    localStorage.removeItem('Ready Analyst_token');
    setUser(null);
    setAnalyses([]);
    setActiveAnalysisId(null);
    setActiveAnalysis(null);
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading Ready Analyst AI...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  const handleUploaded = (newAnalysisId: string) => {
    setActiveAnalysisId(newAnalysisId);
    setActiveTab('agents');
    loadAnalyses();
    loadActiveAnalysis(newAnalysisId);
  };

  return (
    <div className="h-screen overflow-hidden flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        activeDatasetName={activeAnalysis?.dataset_name}
        user={user}
        onLogout={handleLogout}
      />

      <main className="flex-1 min-w-0 p-6 lg:p-8 overflow-y-auto">
        {activeTab === 'overview' && (
          <OverviewPage
            analysis={activeAnalysis}
            onGoUpload={() => setActiveTab('upload')}
            onOpenChat={() => setChatOpen(true)}
          />
        )}
        {activeTab === 'upload' && <UploadPage onUploaded={handleUploaded} />}
        {activeTab === 'powerbi' && <PowerBiStudioPage analysis={activeAnalysis} />}
        {activeTab === 'bi' && <BiStudioPage analysis={activeAnalysis} />}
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
        {activeTab === 'settings' && <SettingsPage />}
      </main>

      {activeAnalysisId && (
        <ChatDrawer analysisId={activeAnalysisId} open={chatOpen} onClose={() => setChatOpen(false)} />
      )}
    </div>
  );
}
