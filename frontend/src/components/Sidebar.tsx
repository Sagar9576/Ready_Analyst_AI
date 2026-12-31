import React from 'react';
import {
  BarChart3,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock,
  Database,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  PieChart,
  PlayCircle,
  Settings,
  Table2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useTheme } from '../lib/theme';
import type { User } from '../types';
import { BrandMark } from './BrandMark';

export type NavTab =
  | 'overview'
  | 'upload'
  | 'history'
  | 'agents'
  | 'powerbi'
  | 'bi'
  | 'explorer'
  | 'reports'
  | 'automation'
  | 'demo'
  | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  activeDatasetName?: string;
  user?: User | null;
  onLogout?: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavGroup {
  title: string;
  items: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    writeOnly?: boolean;
    profiles?: ('beginner' | 'professional' | 'executive')[];
  }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Core Workspace',
    items: [
      { id: 'overview', label: 'Overview', icon: LayoutDashboard },
      { id: 'upload', label: 'Upload Dataset', icon: UploadCloud, writeOnly: true },
      { id: 'history', label: 'My Datasets', icon: FolderKanban },
      { id: 'agents', label: 'AI Analysis', icon: Bot },
    ],
  },
  {
    title: 'BI & Analytics',
    items: [
      { id: 'powerbi', label: 'Dashboards', icon: PieChart },
      { id: 'bi', label: 'BI / MIS Studio', icon: Table2, profiles: ['professional', 'executive'] },
      { id: 'explorer', label: 'Data Explorer', icon: Database, profiles: ['beginner', 'professional'] },
      { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
      { id: 'automation', label: 'Automation', icon: Clock, profiles: ['professional', 'executive'] },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { id: 'demo', label: 'Demo Studio', icon: PlayCircle },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelect,
  activeDatasetName,
  user,
  onLogout,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const { profile } = useTheme();
  const isViewer = (user?.role || 'analyst') === 'viewer';

  const handleSelect = (id: NavTab) => {
    onSelect(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <aside
      className={`h-full bg-ra-surface border-r border-ra-border flex flex-col transition-all duration-200 ${
        collapsed ? 'w-[76px]' : 'w-64'
      }`}
      aria-label="Primary navigation"
    >
      {/* Header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-ra-border shrink-0">
        <BrandMark compact={collapsed} />
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-ra-textMuted hover:text-ra-text hover:bg-ra-bgSecondary transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close mobile menu"
          className="lg:hidden p-1.5 rounded-lg text-ra-textMuted hover:text-ra-text"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Groups */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (item.writeOnly && isViewer) return false;
            if (profile === 'beginner' && item.profiles && !item.profiles.includes('beginner')) return false;
            return true;
          });
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title} className="space-y-1">
              {!collapsed && (
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ra-textMuted">
                  {group.title}
                </div>
              )}
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center ${
                      collapsed ? 'justify-center px-2' : 'gap-3 px-3'
                    } py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      active
                        ? 'bg-emerald-500/15 text-emeraldBrand-primary border border-emerald-500/30'
                        : 'text-ra-textSecondary hover:bg-ra-bgSecondary hover:text-ra-text border border-transparent'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emeraldBrand-primary' : 'text-ra-textMuted'}`} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Active Dataset Badge */}
      {activeDatasetName && !collapsed && (
        <div className="p-3 mx-3 mb-2 rounded-xl bg-ra-bgSecondary border border-ra-border">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-emeraldBrand-primary uppercase tracking-wider mb-1">
            <BarChart3 className="w-3.5 h-3.5" />
            Active Dataset
          </div>
          <div className="text-xs font-semibold text-ra-text truncate">{activeDatasetName}</div>
        </div>
      )}

      {/* User Footer */}
      {user && (
        <div className="p-3 border-t border-ra-border flex items-center justify-between gap-2 shrink-0">
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-xs font-semibold text-ra-text truncate">{user.full_name}</div>
              <div className="text-[11px] text-ra-textMuted truncate">{user.email}</div>
            </div>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 rounded-lg text-ra-textMuted hover:text-rose-500 hover:bg-rose-500/10 transition-colors mx-auto lg:mx-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </aside>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <div className="hidden lg:block h-screen sticky top-0 shrink-0">{sidebarContent}</div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
