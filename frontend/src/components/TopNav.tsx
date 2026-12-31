import React, { useState } from 'react';
import {
  Bell,
  ChevronRight,
  Command,
  HelpCircle,
  LogOut,
  Menu,
  MessageSquareText,
  Search,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { useTheme, type ExperienceProfile } from '../lib/theme';
import type { User } from '../types';
import { ThemeSwitcher } from './BrandMark';
import type { NavTab } from './Sidebar';

interface TopNavProps {
  activeTab: NavTab;
  activeDatasetName?: string;
  user: User;
  onOpenMobileMenu: () => void;
  onOpenCommandPalette: () => void;
  onOpenChat: () => void;
  onNavigate: (tab: NavTab) => void;
  onLogout: () => void;
  runningCount: number;
}

const TAB_LABELS: Record<NavTab, string> = {
  overview: 'Overview',
  upload: 'Upload Dataset',
  history: 'My Datasets & History',
  agents: 'AI Analysis Pipeline',
  powerbi: 'Dashboards (Ready Dash)',
  bi: 'BI / MIS Studio',
  explorer: 'Data Explorer',
  reports: 'Reports & Exports',
  automation: 'Automation',
  demo: 'Demo Studio',
  settings: 'Settings',
};

const PROFILE_OPTIONS: { id: ExperienceProfile; label: string }[] = [
  { id: 'beginner', label: 'Beginner' },
  { id: 'professional', label: 'Pro' },
  { id: 'executive', label: 'Executive' },
];

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  activeDatasetName,
  user,
  onOpenMobileMenu,
  onOpenCommandPalette,
  onOpenChat,
  onNavigate,
  onLogout,
  runningCount,
}) => {
  const { profile, setProfile } = useTheme();
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <header className="h-16 shrink-0 border-b border-ra-border bg-ra-surface/95 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
      {/* Left: Mobile toggle + Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg border border-ra-border text-ra-textSecondary hover:text-ra-text"
        >
          <Menu className="w-4 h-4" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
          <span className="font-semibold text-ra-textMuted hidden sm:inline">Workspace</span>
          <ChevronRight className="w-3.5 h-3.5 text-ra-textMuted hidden sm:inline shrink-0" />
          <span className="font-semibold text-ra-text truncate">{TAB_LABELS[activeTab]}</span>
          {activeDatasetName && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-ra-textMuted hidden md:inline shrink-0" />
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emeraldBrand-primary font-medium truncate max-w-[180px]">
                {activeDatasetName}
              </span>
            </>
          )}
        </nav>
      </div>

      {/* Center / Right Controls */}
      <div className="flex items-center gap-2 sm:gap-2.5">
        {/* Global Search / Command Palette Trigger */}
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-ra-border bg-ra-bgSecondary text-xs text-ra-textMuted hover:text-ra-text hover:border-emeraldBrand-primary/50 transition-colors"
          aria-label="Open command palette (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5 text-emeraldBrand-primary" />
          <span className="hidden md:inline">Search or jump to...</span>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono rounded bg-ra-surface border border-ra-border text-ra-textMuted">
            <Command className="w-2.5 h-2.5" />K
          </kbd>
        </button>

        {/* Experience Profile Selector (UI Presentation Only) */}
        <div
          className="hidden xl:inline-flex items-center p-0.5 rounded-lg border border-ra-border bg-ra-bgSecondary"
          role="group"
          aria-label="Experience profile"
          title="Presentation profile (does not alter security permissions)"
        >
          {PROFILE_OPTIONS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setProfile(p.id)}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
                profile === p.id
                  ? 'bg-ra-surface text-emeraldBrand-primary shadow-sm'
                  : 'text-ra-textMuted hover:text-ra-text'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* AI Analyst Quick Trigger */}
        <button
          type="button"
          onClick={onOpenChat}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 text-emeraldBrand-primary hover:bg-emerald-500/25 text-xs font-semibold transition-colors"
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          <span className="hidden md:inline">AI Analyst</span>
        </button>

        {/* Theme Switcher */}
        <ThemeSwitcher compact />

        {/* Notifications */}
        <button
          type="button"
          onClick={() => onNavigate('agents')}
          title={runningCount > 0 ? `${runningCount} active analysis job(s)` : 'All pipelines idle'}
          aria-label="Pipeline notifications"
          className="relative p-2 rounded-lg border border-ra-border bg-ra-bgSecondary text-ra-textSecondary hover:text-ra-text"
        >
          <Bell className="w-4 h-4" />
          {runningCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emeraldBrand-primary ring-2 ring-ra-surface" />
          )}
        </button>

        {/* Help */}
        <button
          type="button"
          onClick={() => setHelpOpen((v) => !v)}
          aria-label="Workspace help"
          className="hidden sm:inline-flex p-2 rounded-lg border border-ra-border bg-ra-bgSecondary text-ra-textSecondary hover:text-ra-text"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        {/* Profile Menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setProfileMenuOpen((v) => !v)}
            className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg border border-ra-border bg-ra-bgSecondary hover:border-emeraldBrand-primary/50 transition-colors"
          >
            <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emeraldBrand-primary flex items-center justify-center text-xs font-bold">
              {(user.full_name || user.email || 'U').charAt(0).toUpperCase()}
            </div>
            <span className="hidden lg:inline text-xs font-medium text-ra-text max-w-[100px] truncate">
              {user.full_name}
            </span>
          </button>

          {profileMenuOpen && (
            <div
              className="absolute right-0 mt-2 w-56 rounded-xl border border-ra-border bg-ra-surface shadow-xl p-2 z-50"
              onMouseLeave={() => setProfileMenuOpen(false)}
            >
              <div className="px-2.5 py-2 border-b border-ra-border mb-1">
                <div className="text-xs font-semibold text-ra-text truncate">{user.full_name}</div>
                <div className="text-[11px] text-ra-textMuted truncate">{user.email}</div>
                <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-emerald-500/15 text-emeraldBrand-primary">
                  Role: {user.role || 'analyst'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onNavigate('settings');
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-ra-textSecondary hover:bg-ra-bgSecondary hover:text-ra-text"
              >
                <UserIcon className="w-3.5 h-3.5" />
                Account & Security
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onLogout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-rose-500 hover:bg-rose-500/10"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Quick Help Popover */}
      {helpOpen && (
        <div className="fixed right-6 top-16 w-80 rounded-2xl border border-ra-border bg-ra-surface shadow-2xl p-4 z-50 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ra-text flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emeraldBrand-primary" />
              Ready Analyst AI Quick Guide
            </span>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="text-xs text-ra-textMuted hover:text-ra-text"
            >
              Close
            </button>
          </div>
          <ul className="text-xs text-ra-textSecondary space-y-1.5 list-disc pl-4">
            <li>Press <strong>Ctrl+K</strong> (or <strong>Cmd+K</strong>) to jump to any page or dataset.</li>
            <li>Switch between <strong>Beginner</strong>, <strong>Pro</strong>, and <strong>Executive</strong> views anytime.</li>
            <li>Use <strong>Demo Studio</strong> for a clean, guided walkthrough suitable for screen recording.</li>
          </ul>
        </div>
      )}
    </header>
  );
};
