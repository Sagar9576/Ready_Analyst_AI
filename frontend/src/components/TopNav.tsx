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
  Settings,
  User as UserIcon,
} from 'lucide-react';
import { useTheme, type ExperienceProfile } from '../lib/theme';
import type { User } from '../types';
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
  history: 'My Datasets',
  agents: 'AI Analysis Pipeline',
  powerbi: 'Dashboards Studio',
  bi: 'BI / MIS Studio',
  explorer: 'Data Explorer',
  reports: 'Reports & Exports',
  automation: 'Automation',
  demo: 'Showcase Mode',
  settings: 'Settings',
};

const PROFILE_OPTIONS: { id: ExperienceProfile; label: string }[] = [
  { id: 'beginner', label: 'Guided' },
  { id: 'professional', label: 'Analyst' },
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
    <header className="h-16 shrink-0 border-b border-ed-border bg-ed-surface/95 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg border border-ed-border bg-ed-canvasSoft text-ed-inkSecondary hover:text-ed-forest"
        >
          <Menu className="w-4 h-4" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('overview')}
            className="font-medium text-ed-inkMuted hover:text-ed-forest transition-colors hidden sm:inline"
          >
            Workspace
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-ed-inkMuted hidden sm:inline shrink-0" />
          <span className="font-semibold text-ed-ink truncate">{TAB_LABELS[activeTab]}</span>
          {activeDatasetName && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-ed-inkMuted hidden md:inline shrink-0" />
              <span className="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-full bg-ed-sage text-ed-forest font-medium truncate max-w-[180px]">
                {activeDatasetName}
              </span>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-ed-border bg-ed-canvasSoft text-xs text-ed-inkMuted hover:text-ed-ink hover:border-ed-emerald/50 transition-colors whitespace-nowrap shrink-0"
          aria-label="Open command palette (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5 text-ed-forest" />
          <span className="hidden md:inline">Search workspace...</span>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono rounded bg-ed-surface border border-ed-border text-ed-inkMuted">
            <Command className="w-2.5 h-2.5" />K
          </kbd>
        </button>

        <div
          className="hidden xl:inline-flex items-center p-0.5 rounded-lg border border-ed-border bg-ed-canvasSoft"
          role="group"
          aria-label="Workspace view profile"
          title="Presentation layout preference"
        >
          {PROFILE_OPTIONS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setProfile(p.id)}
              aria-pressed={profile === p.id}
              className={`ra-tab-item px-2.5 py-1 text-[11px] ${profile === p.id ? 'ra-tab-item-active' : ''}`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenChat}
          aria-label="Open AI Analyst"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-ed-sage text-ed-forest hover:bg-[#CBE0D1] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          <span className="hidden md:inline">AI Analyst</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('agents')}
          title={runningCount > 0 ? `${runningCount} active job(s)` : 'All pipelines ready'}
          aria-label="Pipeline notifications"
          className="relative p-2 rounded-lg border border-ed-border bg-ed-canvasSoft text-ed-inkSecondary hover:text-ed-forest"
        >
          <Bell className="w-4 h-4" />
          {runningCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-ed-emerald ring-2 ring-ed-surface" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setHelpOpen((v) => !v)}
          aria-label="Workspace help"
          className="hidden sm:inline-flex p-2 rounded-lg border border-ed-border bg-ed-canvasSoft text-ed-inkSecondary hover:text-ed-forest"
        >
          <HelpCircle className="w-4 h-4" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setProfileMenuOpen((v) => !v)}
            className="flex items-center gap-2 pl-2 pr-2.5 py-1 rounded-lg border border-ed-border bg-ed-canvasSoft hover:border-ed-emerald/50 transition-colors"
          >
            <div className="w-6 h-6 rounded-full bg-ed-forest text-[#FDFDFC] flex items-center justify-center text-xs font-semibold">
              {(user.full_name || user.email || 'U').charAt(0).toUpperCase()}
            </div>
            <span className="hidden lg:inline text-xs font-medium text-ed-ink max-w-[100px] truncate">
              {user.full_name}
            </span>
          </button>

          {profileMenuOpen && (
            <div
              className="absolute right-0 mt-2 w-56 rounded-xl border border-ed-border bg-ed-surface shadow-editorial-lg p-2 z-30"
              onMouseLeave={() => setProfileMenuOpen(false)}
            >
              <div className="px-2.5 py-2 border-b border-ed-border mb-1">
                <div className="text-xs font-semibold text-ed-ink truncate">{user.full_name}</div>
                <div className="text-[11px] text-ed-inkMuted truncate">{user.email}</div>
                <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-ed-sage text-ed-forest">
                  Role: {user.role || 'analyst'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onNavigate('settings');
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-ed-inkSecondary hover:bg-ed-canvasSoft hover:text-ed-ink"
              >
                <Settings className="w-3.5 h-3.5" />
                Account & Security
              </button>
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  onLogout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-ed-error hover:bg-[#C65C55]/10"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>

      {helpOpen && (
        <div className="fixed right-6 top-16 w-80 rounded-xl border border-ed-border bg-ed-surface shadow-editorial-lg p-4 z-30 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ed-ink flex items-center gap-1.5">
              <UserIcon className="w-3.5 h-3.5 text-ed-forest" />
              Workspace Shortcuts
            </span>
            <button
              type="button"
              onClick={() => setHelpOpen(false)}
              className="text-xs text-ed-inkMuted hover:text-ed-ink"
            >
              Close
            </button>
          </div>
          <ul className="text-xs text-ed-inkSecondary space-y-1.5 list-disc pl-4">
            <li>Press <strong>Ctrl+K</strong> (or <strong>Cmd+K</strong>) to jump to any page or dataset.</li>
            <li>Switch between <strong>Guided</strong>, <strong>Analyst</strong>, and <strong>Executive</strong> layouts.</li>
            <li>Open <strong>Showcase Mode</strong> for a clean, presenter-ready LinkedIn walkthrough.</li>
          </ul>
        </div>
      )}
    </header>
  );
};
