import React, { useEffect, useRef, useState } from 'react';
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
  studio: 'Analytics Studio',
  cleaning: 'Data Cleaning Studio',
  explorer: 'Data Explorer',
  reports: 'Reports & Exports',
  automation: 'Automation',
  demo: 'Showcase Mode',
  feedback: 'Feedback Centre',
  settings: 'Settings',
  admin: 'Admin Console',
};

const PROFILE_OPTIONS: { id: ExperienceProfile; label: string }[] = [
  { id: 'beginner', label: 'Guided' },
  { id: 'professional', label: 'Analyst' },
  { id: 'executive', label: 'Executive' },
];

export const TopNav: React.FC<TopNavProps> = React.memo(({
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
  // Single mutually-exclusive menu state: opening Help closes Profile and vice versa
  const [openMenu, setOpenMenu] = useState<'none' | 'help' | 'profile'>('none');
  const menusRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onMouseDown = (e: MouseEvent) => {
      if (menusRef.current && !menusRef.current.contains(e.target as Node)) {
        setOpenMenu('none');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu('none');
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  return (
    <header
      className="h-16 shrink-0 border-b border-[#D9E1DA] px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-20"
      style={{ backgroundColor: '#FDFDFC' }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => {
            setOpenMenu('none');
            onOpenMobileMenu();
          }}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 rounded-lg border border-[#D9E1DA] bg-[#F4F5F0] text-[#48574E] hover:text-[#174B3A]"
        >
          <Menu className="w-4 h-4" />
        </button>

        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
          <button
            type="button"
            onClick={() => {
              setOpenMenu('none');
              onNavigate('overview');
            }}
            className="font-medium text-[#5B6A62] hover:text-[#174B3A] transition-colors hidden sm:inline"
          >
            Workspace
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-[#5B6A62] hidden sm:inline shrink-0" />
          <span className="font-semibold text-[#25352D] truncate">{TAB_LABELS[activeTab]}</span>
          {activeDatasetName && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-[#5B6A62] hidden md:inline shrink-0" />
              <span
                title={activeDatasetName}
                className="hidden md:inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#DCE8DF] text-[#174B3A] font-medium truncate max-w-[140px] lg:max-w-[210px]"
              >
                {activeDatasetName}
              </span>
            </>
          )}
        </nav>
      </div>

      <div ref={menusRef} className="flex items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={() => {
            setOpenMenu('none');
            onOpenCommandPalette();
          }}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#D9E1DA] bg-[#F4F5F0] text-xs text-[#48574E] hover:text-[#174B3A] hover:border-[#2E8060] transition-colors whitespace-nowrap shrink-0"
          aria-label="Open command palette (Ctrl+K)"
        >
          <Search className="w-3.5 h-3.5 text-[#174B3A]" />
          <span className="hidden md:inline">Quick actions & datasets...</span>
          <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-mono rounded bg-[#FDFDFC] border border-[#D9E1DA] text-[#5B6A62]">
            <Command className="w-2.5 h-2.5" />K
          </kbd>
        </button>

        <div
          className="hidden xl:inline-flex items-center p-0.5 rounded-lg border border-[#D9E1DA] bg-[#F4F5F0]"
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
          onClick={() => {
            setOpenMenu('none');
            onOpenChat();
          }}
          aria-label="Open AI Analyst"
          className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#DCE8DF] text-[#174B3A] hover:bg-[#CBE0D1] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <MessageSquareText className="w-3.5 h-3.5" />
          <span className="hidden md:inline">AI Analyst</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setOpenMenu('none');
            onNavigate('agents');
          }}
          title={runningCount > 0 ? `${runningCount} active job(s)` : 'All pipelines ready'}
          aria-label="Pipeline notifications"
          className="relative p-2 rounded-lg border border-[#D9E1DA] bg-[#F4F5F0] text-[#48574E] hover:text-[#174B3A] hover:bg-[#E3EAE3] transition-colors"
        >
          <Bell className="w-4 h-4" />
          {runningCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#2E8060] ring-2 ring-[#FDFDFC]" />
          )}
        </button>

        {/* Help Button & Mutually Exclusive Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'help' ? 'none' : 'help'))}
            aria-label="Workspace help"
            aria-expanded={openMenu === 'help'}
            className={`hidden sm:inline-flex p-2 rounded-lg border transition-colors ${
              openMenu === 'help'
                ? 'bg-[#174B3A] text-white border-[#174B3A]'
                : 'border-[#D9E1DA] bg-[#F4F5F0] text-[#48574E] hover:text-[#174B3A] hover:bg-[#E3EAE3]'
            }`}
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {openMenu === 'help' && (
            <div
              role="dialog"
              aria-label="Workspace Shortcuts"
              className="ra-popover-surface absolute right-0 mt-2 w-80 rounded-xl p-4 z-30 space-y-2.5"
            >
              <div className="flex items-center justify-between border-b border-[#D9E1DA] pb-2">
                <span className="text-xs font-semibold text-[#25352D] flex items-center gap-1.5">
                  <UserIcon className="w-3.5 h-3.5 text-[#174B3A]" />
                  Workspace Shortcuts
                </span>
                <button
                  type="button"
                  onClick={() => setOpenMenu('none')}
                  className="text-xs font-medium text-[#5B6A62] hover:text-[#174B3A]"
                >
                  Close
                </button>
              </div>
              <ul className="text-xs text-[#48574E] space-y-1.5 list-disc pl-4 leading-relaxed">
                <li>Press <strong>Ctrl+K</strong> (or <strong>Cmd+K</strong>) to jump to any page or dataset.</li>
                <li>Switch between <strong>Guided</strong>, <strong>Analyst</strong>, and <strong>Executive</strong> layouts.</li>
                <li>Open <strong>Showcase Mode</strong> for a clean, presenter-ready walkthrough.</li>
              </ul>
            </div>
          )}
        </div>

        {/* Profile Button & Mutually Exclusive Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setOpenMenu((m) => (m === 'profile' ? 'none' : 'profile'))}
            aria-label="Account menu"
            aria-expanded={openMenu === 'profile'}
            className={`flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border transition-colors ${
              openMenu === 'profile'
                ? 'border-[#174B3A] bg-[#DCE8DF]'
                : 'border-[#D9E1DA] bg-[#F4F5F0] hover:border-[#2E8060]'
            }`}
          >
            <div className="ra-avatar-forest w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0">
              {(user.full_name || user.email || 'U').charAt(0).toUpperCase()}
            </div>
            <span className="hidden lg:inline text-xs font-semibold text-[#25352D] max-w-[100px] truncate">
              {user.full_name}
            </span>
          </button>

          {openMenu === 'profile' && (
            <div
              role="menu"
              aria-label="Account options"
              className="ra-popover-surface absolute right-0 mt-2 w-60 rounded-xl p-2 z-30"
            >
              <div className="px-2.5 py-2.5 border-b border-[#D9E1DA] mb-1.5">
                <div className="text-xs font-bold text-[#25352D] truncate">{user.full_name}</div>
                <div className="text-[11px] text-[#5B6A62] truncate mt-0.5">{user.email}</div>
                <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-[#DCE8DF] text-[#174B3A]">
                  Role: {user.role || 'analyst'}
                </span>
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu('none');
                  onNavigate('settings');
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-[#25352D] hover:bg-[#E3EAE3] hover:text-[#174B3A] transition-colors"
              >
                <Settings className="w-3.5 h-3.5 text-[#174B3A]" />
                Account & Security
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenMenu('none');
                  onLogout();
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-[#A3423C] hover:bg-[#C65C55]/12 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
});
