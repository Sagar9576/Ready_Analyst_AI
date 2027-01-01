import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, BarChart3, ChevronDown, ChevronUp, Download, Info, MessageSquare, RotateCcw, Send, Trash2, X } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import { EDITORIAL_CHART_THEME } from '../lib/theme';
import type { ChatMessage } from '../types';

const SUGGESTED_QUESTIONS = [
  'What are the main trends in this dataset?',
  'Which product category performs best?',
  'Identify unusual values.',
  'Compare monthly performance.',
  'Create an executive summary.',
];

interface ChatDrawerProps {
  analysisId: string | null;
  datasetName?: string;
  open: boolean;
  onClose: () => void;
}

/** Lightweight editorial formatter for AI responses: paragraphs, bullets, bold & inline code */
const FormattedResponse: React.FC<{ text: string; isUser?: boolean }> = ({ text, isUser = false }) => {
  const renderInline = (line: string) =>
    line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={i}
            className={`px-1.5 py-0.5 rounded font-mono text-[12px] ${
              isUser ? 'bg-white/15 text-white' : 'bg-ed-surface border border-ed-border text-ed-forest'
            }`}
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="font-semibold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });

  const lines = text.split('\n').filter((l) => l.trim().length > 0);
  return (
    <div className="space-y-2 text-[13.5px] leading-[1.62]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (/^([-•*]|\d+\.)\s+/.test(trimmed)) {
          const content = trimmed.replace(/^([-•*]|\d+\.)\s+/, '');
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${isUser ? 'bg-[#B9D6C5]' : 'bg-ed-forest'}`} />
              <span className="break-words">{renderInline(content)}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="break-words">
            {renderInline(trimmed)}
          </p>
        );
      })}
    </div>
  );
};

export const ChatDrawer: React.FC<ChatDrawerProps> = ({ analysisId, datasetName, open, onClose }) => {
  const ct = EDITORIAL_CHART_THEME;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastQuestion, setLastQuestion] = useState<string>('');
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});

  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Load history when opened or analysis changes
  useEffect(() => {
    if (open && analysisId) {
      setErrorMsg(null);
      api
        .getChatHistory(analysisId)
        .then(setMessages)
        .catch(() => setMessages([]));
    } else if (!analysisId) {
      setMessages([]);
    }
  }, [open, analysisId]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, sending, open]);

  // Save & restore focus, handle Escape, and trap focus / lock scroll in overlay mode (< 1280px)
  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = setTimeout(() => inputRef.current?.focus(), 40);

    const isOverlay = () => window.innerWidth < 1280;
    const prevOverflow = document.body.style.overflow;
    if (isOverlay()) {
      document.body.style.overflow = 'hidden';
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && isOverlay() && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  const handleSend = async (q?: string) => {
    const question = (q ?? input).trim();
    if (!question || sending || !analysisId) return;
    setLastQuestion(question);
    setInput('');
    setErrorMsg(null);
    setSending(true);
    const tempUser: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: question,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);
    try {
      const reply = await api.askAnalyst(analysisId, question);
      setMessages((prev) => [...prev, reply]);
    } catch (err: any) {
      const msg =
        err.message ||
        'AI service is currently unavailable. Deterministic metrics remain available in Overview, BI Studio, and Reports.';
      setErrorMsg(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: msg,
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleExportMarkdown = () => {
    if (messages.length === 0) return;
    const lines = [
      `# AI Analyst Transcript — ${datasetName || 'Dataset'}`,
      `Exported: ${new Date().toISOString()}`,
      '',
      ...messages.map((m) => `### ${m.role === 'user' ? 'User' : 'Ready Analyst AI'}\n${m.content}\n`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(datasetName || 'ai_analyst').replace(/\s+/g, '_')}_transcript.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearChat = async () => {
    if (!analysisId || messages.length === 0) return;
    try {
      await api.clearChatHistory(analysisId);
      setMessages([]);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Unable to clear conversation right now.');
    }
  };

  if (!open) return null;

  return (
    <>
      {/* Backdrop: visible only in tablet/mobile overlay mode (< 1280px) */}
      <div
        className="fixed inset-0 z-40 bg-[#25352D]/35 backdrop-blur-[1px] xl:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Responsive Assistant Panel:
          - Mobile (<768px): full-screen 100dvh view (z-50)
          - Tablet (768px-1279px): slide-over 380px drawer (z-40)
          - Desktop (>=1280px): docked side-by-side 400px split panel (no overlap!) */}
      <aside
        ref={panelRef}
        role="dialog"
        aria-label="AI Analyst Assistant"
        style={{ backgroundColor: '#FDFDFC' }}
        className="fixed inset-0 z-50 h-[100dvh] w-full flex flex-col bg-[#FDFDFC] md:inset-y-0 md:left-auto md:right-0 md:w-[380px] md:max-w-[88vw] md:border-l md:border-[#D9E1DA] md:shadow-editorial-lg xl:static xl:z-10 xl:h-full xl:w-[400px] xl:max-w-[36vw] xl:shrink-0 xl:shadow-none overflow-hidden"
      >
        {/* Fixed Header */}
        <div className="h-16 px-4 border-b border-[#D9E1DA] flex items-center justify-between gap-2 bg-[#F4F5F0] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#174B3A] text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ed-ink truncate">AI Analyst Assistant</div>
              <div className="text-[11px] text-ed-inkMuted truncate">
                {datasetName ? `Dataset: ${datasetName}` : 'Grounded in dataset evidence'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  title="Export conversation (.md)"
                  aria-label="Export conversation"
                  className="p-2 rounded-lg text-ed-inkMuted hover:text-ed-forest hover:bg-ed-surfaceAlt transition-colors"
                >
                  <Download className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleClearChat}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="p-2 rounded-lg text-ed-inkMuted hover:text-[#8C2F2A] hover:bg-ed-surfaceAlt transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Analyst"
              className="p-2 rounded-lg text-ed-inkMuted hover:text-ed-ink hover:bg-ed-surfaceAlt shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Independently Scrollable Conversation Area */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-ed-canvas/45">
          {!analysisId ? (
            <div className="p-4 rounded-xl bg-ed-sage/70 border border-[#C8D8CC] text-xs text-ed-ink space-y-1.5">
              <div className="font-semibold text-ed-forest">No Dataset Selected</div>
              <p className="text-ed-inkSecondary leading-relaxed">
                Upload or open an analyzed dataset first to ask natural-language questions and generate inline evidence
                charts.
              </p>
            </div>
          ) : (
            <>
              {messages.length === 0 && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-ed-sage/70 border border-[#C8D8CC] text-xs text-ed-ink flex items-start gap-2.5">
                    <MessageSquare className="w-4 h-4 text-ed-forest shrink-0 mt-0.5" />
                    <span>
                      Ask any business question about trends, top categories, outliers, or executive summaries. Every
                      answer cites computed dataset values.
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-semibold text-ed-inkMuted uppercase tracking-widest">
                      Suggested Inquiries
                    </div>
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => handleSend(q)}
                        className="w-full text-left text-xs px-3.5 py-2.5 rounded-lg border border-ed-border bg-ed-surface hover:border-ed-emerald hover:bg-ed-sage/45 text-ed-inkSecondary hover:text-ed-forest transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div key={m.id} className={`flex flex-col min-w-0 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                  <div
                    className={`max-w-[92%] min-w-0 rounded-xl px-4 py-3 break-words ${
                      m.role === 'user'
                        ? 'bg-[#174B3A] text-white'
                        : 'bg-ed-sage/70 text-ed-ink border border-[#C8D8CC] w-full'
                    }`}
                  >
                    <FormattedResponse text={m.content} isUser={m.role === 'user'} />
                    {m.evidence?.chart?.data?.length > 0 && (
                      <div className="mt-2.5 pt-2.5 border-t border-[#C8D8CC] w-full min-w-0">
                        <div className="text-[11px] font-semibold text-ed-forest mb-1.5 truncate">
                          {m.evidence?.chart?.title}
                        </div>
                        <div className="h-44 w-full min-w-0 bg-ed-surface rounded-lg p-2 border border-ed-border">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={m.evidence?.chart?.data}>
                              <XAxis dataKey="name" tick={{ fontSize: 10, fill: ct.tick }} />
                              <YAxis tick={{ fontSize: 10, fill: ct.tick }} width={40} />
                              <Tooltip
                                contentStyle={{
                                  backgroundColor: ct.tooltipBg,
                                  borderColor: ct.tooltipBorder,
                                  color: ct.tooltipText,
                                  fontSize: '11px',
                                  borderRadius: '8px',
                                }}
                              />
                              <Bar dataKey="value" fill={ct.primarySeries} radius={[3, 3, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    )}
                    {m.role === 'assistant' && (
                      <div className="mt-2 pt-2 border-t border-[#C4D6C9] space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#35483D]">
                          <span className="inline-flex items-center gap-1.5">
                            <Info className="w-3 h-3 text-[#174B3A] shrink-0" />
                            Computed from cleaned dataset
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedEvidence((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                            }
                            className="inline-flex items-center gap-0.5 font-semibold text-[#174B3A] hover:underline"
                          >
                            {expandedEvidence[m.id] ? 'Hide notes' : 'Methodology'}
                            {expandedEvidence[m.id] ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                        {expandedEvidence[m.id] && (
                          <div className="p-2 rounded-lg bg-ed-surface border border-ed-border text-[11px] text-ed-inkSecondary leading-relaxed">
                            Answers are grounded in deterministic Pandas/SciPy aggregations. Statistical correlation
                            highlights association and does not imply causation.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-ed-sage/60 text-xs text-ed-forest font-medium">
                  <span className="w-2 h-2 rounded-full bg-[#174B3A] animate-pulse" />
                  Computing analytical evidence...
                </div>
              )}

              {errorMsg && (
                <div className="p-2.5 rounded-lg bg-[#C65C55]/12 border border-[#C65C55]/35 text-xs text-[#8C2F2A] flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </span>
                  {lastQuestion && (
                    <button
                      type="button"
                      onClick={() => handleSend(lastQuestion)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#FDFDFC] border border-[#C65C55]/40 text-[#8C2F2A] font-semibold hover:bg-[#C65C55]/10 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Retry
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          <div ref={endRef} />
        </div>

        {/* Fixed Bottom Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-3 border-t border-[#D9E1DA] bg-[#F4F5F0] flex items-center gap-2 shrink-0"
        >
          <input
            ref={inputRef}
            value={input}
            disabled={!analysisId || sending}
            onChange={(e) => setInput(e.target.value)}
            placeholder={analysisId ? 'Ask about trends, outliers, or KPIs...' : 'Select a dataset to ask questions'}
            aria-label="Ask AI Analyst a question"
            className="flex-1 min-w-0 text-xs px-3 py-2.5 rounded-lg border border-ed-border bg-ed-surface text-ed-ink focus:outline-none focus:ring-2 focus:ring-ed-emerald/30 focus:border-ed-emerald disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!analysisId || sending || !input.trim()}
            aria-label="Send question"
            className="btn-forest p-2.5 shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </aside>
    </>
  );
};
