import React from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Database,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MessageSquarePlus,
  PieChart,
  PlayCircle,
  Settings,
  Shield,
  Sparkles,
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
  | 'studio'
  | 'cleaning'
  | 'explorer'
  | 'reports'
  | 'automation'
  | 'demo'
  | 'feedback'
  | 'settings'
  | 'admin';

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
    adminOnly?: boolean;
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
      { id: 'agents', label: 'AI Analysis', icon: Cpu },
    ],
  },
  {
    title: 'BI & Analytics',
    items: [
      { id: 'powerbi', label: 'Dashboards', icon: PieChart },
      { id: 'bi', label: 'BI / MIS Studio', icon: Table2, profiles: ['professional', 'executive'] },
      { id: 'studio', label: 'Analytics Studio', icon: BarChart3 },
      { id: 'cleaning', label: 'Data Cleaning', icon: Sparkles },
      { id: 'explorer', label: 'Data Explorer', icon: Database, profiles: ['beginner', 'professional'] },
      { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
      { id: 'automation', label: 'Automation', icon: Clock, profiles: ['professional', 'executive'] },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { id: 'demo', label: 'Showcase Mode', icon: PlayCircle },
      { id: 'feedback', label: 'Feedback', icon: MessageSquarePlus },
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'admin', label: 'Admin Console', icon: Shield, adminOnly: true },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = React.memo(({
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
  const normalizedRole = (user?.role || 'analyst').toLowerCase();
  const isViewer = normalizedRole === 'viewer';
  const isAdmin = normalizedRole === 'admin';

  const handleSelect = (id: NavTab) => {
    onSelect(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <aside
      style={{ backgroundColor: '#F4F5F0' }}
      className={`h-full bg-[#F4F5F0] border-r border-[#D9E1DA] flex flex-col transition-all duration-200 ${
        collapsed ? 'w-[76px]' : 'w-64'
      }`}
      aria-label="Primary navigation"
    >
      <div className="h-16 px-4 flex items-center justify-between border-b border-ed-border shrink-0">
        <BrandMark compact={collapsed} />
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex p-1.5 rounded-lg text-ed-inkMuted hover:text-ed-forest hover:bg-ed-surfaceAlt transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close mobile menu"
          className="lg:hidden p-1.5 rounded-lg text-ed-inkMuted hover:text-ed-forest"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-5">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => {
            if (item.adminOnly && !isAdmin) return false;
            if (item.writeOnly && isViewer) return false;
            if (profile === 'beginner' && item.profiles && !item.profiles.includes('beginner')) return false;
            return true;
          });
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.title} className="space-y-1">
              {!collapsed && (
                <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-ed-inkMuted">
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
                    } py-2.5 text-sm ${
                      active ? 'ra-tab-item ra-tab-item-active' : 'ra-tab-item'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#B9D6C5]' : 'text-ed-inkMuted'}`} />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {activeDatasetName && !collapsed && (
        <div className="p-3 mx-3 mb-2 rounded-xl bg-ed-sage/75 border border-[#C8D8CC]">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ed-forest uppercase tracking-wider mb-1">
            <BarChart3 className="w-3.5 h-3.5" />
            Active Dataset
          </div>
          <div className="text-xs font-semibold text-ed-ink truncate">{activeDatasetName}</div>
        </div>
      )}

      {user && (
        <div className="p-3 border-t border-ed-border flex items-center justify-between gap-2 shrink-0 bg-ed-surface/60">
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-xs font-semibold text-ed-ink truncate">{user.full_name}</div>
              <div className="text-[11px] text-ed-inkMuted truncate">{user.email}</div>
            </div>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="p-2 rounded-lg text-ed-inkMuted hover:text-ed-error hover:bg-[#C65C55]/10 transition-colors mx-auto lg:mx-0"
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
      <div className="hidden lg:block h-screen sticky top-0 shrink-0">{sidebarContent}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-[#25352D]/40 backdrop-blur-xs" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
});
