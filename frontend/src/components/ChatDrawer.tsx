import React, { useEffect, useState } from 'react';
import { Info, MessageSquare, Send, Sparkles, X } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import { getChartTheme, useTheme } from '../lib/theme';
import type { ChatMessage } from '../types';

const SUGGESTED_QUESTIONS = [
  'What are the main trends in this dataset?',
  'Which product category performs best?',
  'Identify unusual values.',
  'Compare monthly performance.',
  'Create an executive summary.',
];

export const ChatDrawer: React.FC<{ analysisId: string; open: boolean; onClose: () => void }> = ({
  analysisId,
  open,
  onClose,
}) => {
  const { resolvedTheme } = useTheme();
  const ct = getChartTheme(resolvedTheme);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open && analysisId) {
      api.getChatHistory(analysisId).then(setMessages).catch(() => {});
    }
  }, [open, analysisId]);

  const handleSend = async (q?: string) => {
    const question = (q ?? input).trim();
    if (!question || sending) return;
    setInput('');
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
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content:
            err.message ||
            'AI service is currently unavailable. Deterministic summary metrics remain available in Overview, BI Studio, and PDF/Excel Reports.',
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-y-0 right-0 w-full max-w-md bg-ra-surface border-l border-ra-border shadow-2xl z-50 flex flex-col"
      role="dialog"
      aria-label="AI Analyst Command Centre"
    >
      <div className="h-16 px-4 border-b border-ra-border flex items-center justify-between bg-ra-bgSecondary">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emeraldBrand-primary flex items-center justify-center border border-emerald-500/30">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-bold text-ra-text">AI Analyst Command Centre</div>
            <div className="text-[11px] text-ra-textMuted">Grounded in verified dataset calculations</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Analyst"
          className="p-1.5 rounded-lg text-ra-textMuted hover:text-ra-text hover:bg-ra-surface"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-ra-bgSecondary border border-ra-border text-xs text-ra-textSecondary flex items-start gap-2.5">
              <MessageSquare className="w-4 h-4 text-emeraldBrand-primary shrink-0 mt-0.5" />
              <span>
                Ask any business question about trends, top categories, outliers, or executive summaries. Every answer
                is backed by deterministic Python calculations.
              </span>
            </div>
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold text-ra-textMuted uppercase tracking-wider">
                Suggested Questions
              </div>
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  className="w-full text-left text-xs px-3 py-2.5 rounded-xl border border-ra-border bg-ra-bgSecondary/60 hover:border-emeraldBrand-primary/50 hover:text-emeraldBrand-primary text-ra-textSecondary transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-emeraldBrand-deep text-white'
                  : 'bg-ra-bgSecondary text-ra-text border border-ra-border'
              }`}
            >
              <div className="whitespace-pre-line">{m.content}</div>
              {m.evidence?.chart?.data?.length > 0 && (
                <div className="mt-2.5 pt-2.5 border-t border-ra-border">
                  <div className="text-[11px] font-semibold text-ra-textSecondary mb-1.5">
                    {m.evidence?.chart?.title}
                  </div>
                  <div className="h-36 w-64 bg-ra-surface rounded-lg p-2 border border-ra-border">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={m.evidence?.chart?.data}>
                        <XAxis dataKey="name" tick={{ fontSize: 9, fill: ct.tick }} />
                        <YAxis tick={{ fontSize: 9, fill: ct.tick }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: ct.tooltipBg,
                            borderColor: ct.tooltipBorder,
                            color: ct.tooltipText,
                            fontSize: '11px',
                          }}
                        />
                        <Bar dataKey="value" fill={ct.primarySeries} radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
              {m.role === 'assistant' && (
                <div className="mt-2 pt-1.5 border-t border-ra-border/60 flex items-center gap-1.5 text-[10px] text-ra-textMuted">
                  <Info className="w-3 h-3 text-emeraldBrand-primary shrink-0" />
                  Evidence computed from cleaned dataset; statistical patterns do not imply causation.
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="text-xs text-emeraldBrand-primary animate-pulse px-2">Analyzing dataset evidence...</div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 border-t border-ra-border bg-ra-bgSecondary flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about trends, outliers, or KPIs..."
          className="flex-1 text-xs px-3 py-2.5 rounded-xl border border-ra-border bg-ra-surface text-ra-text focus:outline-none focus:ring-2 focus:ring-emeraldBrand-primary/30"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send question"
          className="btn-emerald p-2.5 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
