import React, { useEffect, useState } from 'react';
import { BarChart3, Info, MessageSquare, Send, X } from 'lucide-react';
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

export const ChatDrawer: React.FC<{ analysisId: string; open: boolean; onClose: () => void }> = ({
  analysisId,
  open,
  onClose,
}) => {
  const ct = EDITORIAL_CHART_THEME;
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
            'AI service is unavailable right now. Deterministic analytics remain available in Overview, BI Studio, and Reports.',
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
      className="fixed inset-y-0 right-0 w-full max-w-md bg-ed-surface border-l border-ed-border shadow-editorial-lg z-50 flex flex-col"
      role="dialog"
      aria-label="AI Analyst Assistant"
    >
      <div className="h-16 px-4 border-b border-ed-border flex items-center justify-between bg-ed-canvasSoft">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-ed-forest text-[#FDFDFC] flex items-center justify-center">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-ed-ink">AI Analyst Assistant</div>
            <div className="text-[11px] text-ed-inkMuted">Grounded in deterministic dataset evidence</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI Analyst"
          className="p-1.5 rounded-lg text-ed-inkMuted hover:text-ed-ink hover:bg-ed-surfaceAlt"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-ed-canvas/40">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-ed-sage/70 border border-[#C8D8CC] text-xs text-ed-ink flex items-start gap-2.5">
              <MessageSquare className="w-4 h-4 text-ed-forest shrink-0 mt-0.5" />
              <span>
                Ask any business question about trends, top categories, outliers, or executive summaries. Responses cite
                computed dataset figures.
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
                  className="w-full text-left text-xs px-3.5 py-2.5 rounded-lg border border-ed-border bg-ed-surface hover:border-ed-emerald hover:bg-ed-sage/40 text-ed-inkSecondary hover:text-ed-forest transition-colors"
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
              className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-ed-forest text-[#FDFDFC]'
                  : 'bg-ed-sage/65 text-ed-ink border border-[#C8D8CC]'
              }`}
            >
              <div className="whitespace-pre-line">{m.content}</div>
              {m.evidence?.chart?.data?.length > 0 && (
                <div className="mt-2.5 pt-2.5 border-t border-[#C8D8CC]">
                  <div className="text-[11px] font-semibold text-ed-forest mb-1.5">{m.evidence?.chart?.title}</div>
                  <div className="h-36 w-64 bg-ed-surface rounded-lg p-2 border border-ed-border">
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
                <div className="mt-2 pt-1.5 border-t border-[#C8D8CC]/80 flex items-center gap-1.5 text-[10px] text-ed-inkSecondary">
                  <Info className="w-3 h-3 text-ed-forest shrink-0" />
                  Calculated from cleaned dataset; correlation does not imply causation.
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="text-xs text-ed-forest font-medium animate-pulse px-2">Computing analytical evidence...</div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 border-t border-ed-border bg-ed-canvasSoft flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about trends, outliers, or KPIs..."
          className="flex-1 text-xs px-3 py-2.5 rounded-lg border border-ed-border bg-ed-surface text-ed-ink focus:outline-none focus:ring-2 focus:ring-ed-emerald/25 focus:border-ed-emerald"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          aria-label="Send question"
          className="btn-forest p-2.5 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
