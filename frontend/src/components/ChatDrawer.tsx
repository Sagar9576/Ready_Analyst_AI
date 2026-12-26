import React, { useEffect, useState } from 'react';
import { MessageSquare, Send, Sparkles, X } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import type { ChatMessage } from '../types';

const SUGGESTED_QUESTIONS = [
  'What is the most important trend in this dataset?',
  'Show me the top five performing categories.',
  'What are the major data quality problems?',
  'Give me three recommendations based on this analysis.',
];

export const ChatDrawer: React.FC<{ analysisId: string; open: boolean; onClose: () => void }> = ({
  analysisId,
  open,
  onClose,
}) => {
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
          content: err.message || 'Unable to answer right now.',
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl z-50 flex flex-col">
      <div className="h-14 px-4 border-b border-slate-200 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">Natural Language Analyst</div>
            <div className="text-[11px] text-slate-500">Grounded in verified dataset calculations</div>
          </div>
        </div>
        <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-600 flex items-start gap-2">
              <MessageSquare className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>Ask any question about trends, top categories, correlations, or data quality issues.</span>
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Suggested</div>
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => handleSend(q)}
                  className="w-full text-left text-xs px-3 py-2 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50/50 text-slate-700 transition-colors"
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
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-800 border border-slate-200/60'
              }`}
            >
              <div className="whitespace-pre-line">{m.content}</div>
              {m.evidence?.chart?.data?.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-200/80">
                  <div className="text-[11px] font-semibold text-slate-600 mb-1.5">{m.evidence?.chart?.title}</div>
                  <div className="h-36 w-64 bg-white rounded-lg p-1.5">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={m.evidence?.chart?.data}>
                        <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                        <YAxis tick={{ fontSize: 9 }} />
                        <Tooltip />
                        <Bar dataKey="value" fill="#2563eb" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {sending && <div className="text-xs text-slate-400 italic">Computing verified answer...</div>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 border-t border-slate-200 flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about trends, top products, anomalies..."
          className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="p-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
