import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Database,
  Download,
  FileSpreadsheet,
  MessageSquareText,
  Search,
  SlidersHorizontal,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useTheme } from '../lib/theme';
import type { AnalysisDashboard, AnalysisSummary, User } from '../types';
import type { NavTab } from './Sidebar';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: NavTab) => void;
  onSelectAnalysis: (id: string) => void;
  onOpenChat: () => void;
  analyses: AnalysisSummary[];
  activeAnalysis?: AnalysisDashboard | null;
  user: User;
}

interface CommandItem {
  id: string;
  label: string;
  sublabel?: string;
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
  activeAnalysis,
  user,
}) => {
  const { setProfile } = useTheme();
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
    const datasetItems: CommandItem[] = analyses.map((a) => ({
      id: `ds-${a.id}`,
      label: a.dataset_name,
      sublabel: `${a.detected_domain} · Quality ${a.data_quality_score}/100 · ${a.status}`,
      group: 'Switch Dataset',
      keywords: `${a.dataset_name} ${a.detected_domain} ${a.status} dataset switch`,
      icon: Database,
      action: () => onSelectAnalysis(a.id),
    }));

    const quickActions: CommandItem[] = [
      {
        id: 'act-chat',
        label: 'Ask AI Analyst a Question',
        sublabel: activeAnalysis ? `Query ${activeAnalysis.dataset_name}` : 'Open conversational analyst',
        group: 'Quick Actions',
        keywords: 'chat ai question trend summary ask',
        icon: MessageSquareText,
        action: onOpenChat,
      },
      ...(activeAnalysis && activeAnalysis.status === 'completed'
        ? [
            {
              id: 'act-pdf',
              label: `Export PDF Report (${activeAnalysis.dataset_name})`,
              sublabel: 'Download validated 10-section executive PDF brief',
              group: 'Quick Actions',
              keywords: 'pdf export download report',
              icon: Download,
              action: () =>
                api.downloadReport(activeAnalysis.id, 'pdf', `${activeAnalysis.dataset_name}_Report.pdf`),
            },
            {
              id: 'act-excel',
              label: `Export Excel Workbook (${activeAnalysis.dataset_name})`,
              sublabel: 'Download formula-safe multi-sheet Excel report',
              group: 'Quick Actions',
              keywords: 'excel xlsx export download spreadsheet',
              icon: FileSpreadsheet,
              action: () =>
                api.downloadReport(activeAnalysis.id, 'excel', `${activeAnalysis.dataset_name}_Report.xlsx`),
            },
          ]
        : []),
      ...(canWrite
        ? [
            {
              id: 'act-upload',
              label: 'Upload New Dataset (CSV / XLSX / JSON)',
              sublabel: 'Run the 4-agent autonomous analytics pipeline',
              group: 'Quick Actions',
              keywords: 'upload import csv excel json new file',
              icon: UploadCloud,
              action: () => onNavigate('upload'),
            },
          ]
        : []),
      {
        id: 'act-feedback',
        label: 'Feedback & Feature Request Centre',
        sublabel: 'Submit feature ideas, bug reports, or responsiveness feedback',
        group: 'Quick Actions',
        keywords: 'feedback bug feature request responsiveness suggestion',
        icon: MessageSquareText,
        action: () => onNavigate('feedback'),
      },
      {
        id: 'view-guided',
        label: 'Switch Workspace Layout → Guided View',
        sublabel: 'Simplified guidance for beginners',
        group: 'View Mode',
        keywords: 'guided beginner layout view mode',
        icon: SlidersHorizontal,
        action: () => setProfile('beginner'),
      },
      {
        id: 'view-analyst',
        label: 'Switch Workspace Layout → Analyst View',
        sublabel: 'Full SQL Lab, Pivot, Ready Dash & Data Explorer',
        group: 'View Mode',
        keywords: 'analyst professional layout view mode',
        icon: SlidersHorizontal,
        action: () => setProfile('professional'),
      },
      {
        id: 'view-exec',
        label: 'Switch Workspace Layout → Executive Brief',
        sublabel: 'KPI & executive report focus',
        group: 'View Mode',
        keywords: 'executive brief layout view mode',
        icon: SlidersHorizontal,
        action: () => setProfile('executive'),
      },
    ];

    return [...datasetItems, ...quickActions];
  }, [activeAnalysis, analyses, canWrite, onNavigate, onOpenChat, onSelectAnalysis, setProfile]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (c) =>
        c.label.toLowerCase().includes(q) ||
        (c.sublabel || '').toLowerCase().includes(q) ||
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
      className="ra-backdrop fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
    >
      <div
        className="ra-modal-surface w-full max-w-xl rounded-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ra-surface-soft flex items-center gap-3 px-4 py-3.5 border-b border-[#D9E1DA]">
          <Search className="w-4 h-4 text-[#174B3A] shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search datasets, export PDF/Excel, ask AI, or switch view..."
            className="w-full bg-transparent text-sm text-[#25352D] placeholder:text-[#5B6A62] focus:outline-none border-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1.5 rounded-md text-[#5B6A62] hover:text-[#25352D] hover:bg-[#E3EAE3] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 space-y-1 bg-[#FDFDFC]">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#5B6A62]">No matching datasets or actions found.</div>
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
                    active ? 'ra-tab-item-active' : 'text-[#25352D] hover:bg-[#E3EAE3]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{item.label}</span>
                      {item.sublabel && (
                        <span
                          className={`block truncate text-[11px] ${
                            active ? 'text-[#DCE8DF]' : 'text-[#5B6A62]'
                          }`}
                        >
                          {item.sublabel}
                        </span>
                      )}
                    </span>
                  </span>
                  <span
                    className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded shrink-0 ${
                      active ? 'bg-white/20 text-white' : 'bg-[#F4F5F0] text-[#5B6A62]'
                    }`}
                  >
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="ra-surface-soft px-4 py-2 border-t border-[#D9E1DA] flex items-center justify-between text-[11px] text-[#5B6A62]">
          <span>Switch datasets or trigger exports instantly</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
};
