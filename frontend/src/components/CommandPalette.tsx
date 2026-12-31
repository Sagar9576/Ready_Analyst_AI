import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Cpu,
  Database,
  FileSpreadsheet,
  FolderKanban,
  LayoutDashboard,
  MessageSquareText,
  PieChart,
  PlayCircle,
  Search,
  Settings,
  Table2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { AnalysisSummary, User } from '../types';
import type { NavTab } from './Sidebar';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
  onSelectAnalysis: (id: string) => void;
  onOpenChat: () => void;
  analyses: AnalysisSummary[];
  user: User;
}

interface CommandItem {
  id: string;
  label: string;
  group: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  action: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onNavigate,
  onSelectAnalysis,
  onOpenChat,
  analyses,
  user,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const canWrite = (user.role || 'analyst') !== 'viewer';

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const commands = useMemo<CommandItem[]>(() => {
    const navItems: CommandItem[] = [
      { id: 'nav-overview', label: 'Overview Dashboard', group: 'Navigation', keywords: 'home kpi summary', icon: LayoutDashboard, action: () => onNavigate('overview') },
      ...(canWrite
        ? [{ id: 'nav-upload', label: 'Upload New Dataset', group: 'Actions', keywords: 'csv excel json import', icon: UploadCloud, action: () => onNavigate('upload') }]
        : []),
      { id: 'nav-history', label: 'My Datasets & Analysis History', group: 'Navigation', keywords: 'datasets history files', icon: FolderKanban, action: () => onNavigate('history') },
      { id: 'nav-agents', label: 'AI Analysis Pipeline (4 Agents)', group: 'Navigation', keywords: 'agents workflow status', icon: Cpu, action: () => onNavigate('agents') },
      { id: 'nav-dash', label: 'Dashboards Studio (Ready Dash)', group: 'Navigation', keywords: 'dashboards charts builder', icon: PieChart, action: () => onNavigate('powerbi') },
      { id: 'nav-bi', label: 'BI / MIS Studio (SQL, Pivot, Automation)', group: 'Navigation', keywords: 'sql pivot schedule automation', icon: Table2, action: () => onNavigate('bi') },
      { id: 'nav-reports', label: 'Reports & Exports (PDF / Excel)', group: 'Navigation', keywords: 'pdf excel export download', icon: FileSpreadsheet, action: () => onNavigate('reports') },
      { id: 'nav-demo', label: 'Open Showcase Mode', group: 'Actions', keywords: 'demo walkthrough presentation linkedin', icon: PlayCircle, action: () => onNavigate('demo') },
      { id: 'nav-settings', label: 'Workspace Settings & Security', group: 'Navigation', keywords: 'password profile', icon: Settings, action: () => onNavigate('settings') },
      { id: 'act-chat', label: 'Ask AI Analyst', group: 'Actions', keywords: 'chat question ai', icon: MessageSquareText, action: onOpenChat },
    ];

    const datasetItems: CommandItem[] = analyses.slice(0, 8).map((a) => ({
      id: `ds-${a.id}`,
      label: `Open Dataset: ${a.dataset_name}`,
      group: 'Datasets',
      keywords: `${a.dataset_name} ${a.detected_domain} ${a.status}`,
      icon: Database,
      action: () => onSelectAnalysis(a.id),
    }));

    return [...navItems, ...datasetItems];
  }, [analyses, canWrite, onNavigate, onOpenChat, onSelectAnalysis]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        c.group.toLowerCase().includes(q) ||
        c.keywords.toLowerCase().includes(q)
    );
  }, [commands, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && filtered[selectedIdx]) {
        e.preventDefault();
        filtered[selectedIdx].action();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selectedIdx, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[#25352D]/35 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-ed-border bg-ed-surface shadow-editorial-lg overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-ed-border bg-ed-canvasSoft">
          <Search className="w-4 h-4 text-ed-forest shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a page, dataset, or analytical action..."
            className="w-full bg-transparent text-sm text-ed-ink placeholder:text-ed-inkMuted focus:outline-none border-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 rounded-md text-ed-inkMuted hover:text-ed-ink"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-ed-inkMuted">No matching commands found.</div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === selectedIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left text-xs transition-colors ${
                    active
                      ? 'bg-ed-forest text-[#FDFDFC] font-semibold'
                      : 'text-ed-inkSecondary hover:bg-ed-canvasSoft'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span
                    className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded shrink-0 ${
                      active ? 'bg-white/15 text-[#B9D6C5]' : 'bg-ed-canvasSoft text-ed-inkMuted'
                    }`}
                  >
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-ed-border bg-ed-canvasSoft flex items-center justify-between text-[11px] text-ed-inkMuted">
          <span>Use ↑↓ to navigate, Enter to run</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
};
