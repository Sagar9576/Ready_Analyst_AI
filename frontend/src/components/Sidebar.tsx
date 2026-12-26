import React from 'react';
import {
  BarChart3,
  Bot,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  PieChart,
  Settings,
  Sparkles,
  Table2,
  UploadCloud,
} from 'lucide-react';
import type { User } from '../types';

export type NavTab = 'overview' | 'upload' | 'powerbi' | 'bi' | 'history' | 'agents' | 'reports' | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  activeDatasetName?: string;
  user?: User | null;
  onLogout?: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'upload', label: 'Upload Dataset', icon: UploadCloud },
  { id: 'powerbi', label: 'Ready Dash Studio', icon: PieChart },
  { id: 'bi', label: 'BI & MIS Studio', icon: Table2 },
  { id: 'history', label: 'Analysis History', icon: History },
  { id: 'agents', label: 'AI Agents', icon: Bot },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onSelect, activeDatasetName, user, onLogout }) => {
  return (
    <aside className="w-64 h-screen sticky top-0 bg-white border-r border-slate-200/90 flex flex-col shrink-0">
      <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-100">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
          <Sparkles className="w-4 h-4" />
        </div>
        <div>
          <div className="text-sm font-bold text-slate-900 tracking-tight">Ready Analyst AI</div>
          <div className="text-[11px] text-slate-500">Autonomous Data Platform</div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {activeDatasetName && (
        <div className="p-3 m-3 rounded-lg bg-slate-50 border border-slate-200/70">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
            <BarChart3 className="w-3.5 h-3.5 text-blue-600" />
            Active Dataset
          </div>
          <div className="text-sm font-medium text-slate-800 truncate">{activeDatasetName}</div>
        </div>
      )}
      {user && (
        <div className="p-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-800 truncate">{user.full_name}</div>
            <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
          </div>
          {onLogout && (
            <button
              onClick={onLogout}
              title="Sign Out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </aside>
  );
};
