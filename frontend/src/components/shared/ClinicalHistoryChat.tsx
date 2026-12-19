import React, { useState } from 'react';
import { FileText, Loader2, MessageSquareQuote, Quote, Send, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../../lib/api';

interface HistoryCitation {
  document_id?: string | null;
  document_title: string;
  page: number;
  quote: string;
  label?: string | null;
}

interface HistoryTurn {
  question: string;
  answer: string;
  citations: HistoryCitation[];
  engine_used: string;
  sources_consulted: number;
  disclaimer: string;
}

interface ClinicalHistoryChatProps {
  patientId?: string; // Required when used by a doctor
  onOpenDocument?: (documentId: string, page?: number) => void;
}

const SUGGESTIONS = [
  'How has HbA1c changed across uploaded reports?',
  'List all recorded medications and dosages',
  'Are there any conflicting records or allergy notes?',
];

export const ClinicalHistoryChat: React.FC<ClinicalHistoryChatProps> = ({
  patientId,
  onOpenDocument,
}) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [turns, setTurns] = useState<HistoryTurn[]>([]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{
        answer: string;
        citations: HistoryCitation[];
        engine_used: string;
        sources_consulted: number;
        disclaimer: string;
      }>('/chat/history', {
        method: 'POST',
        body: {
          question: question.trim(),
          patient_id: patientId || undefined,
        },
      });
      setTurns((prev) => [{ question: question.trim(), ...res }, ...prev]);
      setQuestion('');
    } catch (err: any) {
      setError(err?.message || 'Unable to query clinical history.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="clinical-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="inline-flex items-center gap-2 font-display text-base font-semibold text-[#0B1730]">
            <MessageSquareQuote className="h-4 w-4 text-teal-600" />
            Evidence-Grounded Clinical History Chat
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Ask across all accessible reports, lab trends, medications, and conflict flags with page
            citations.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
          <ShieldAlert className="h-3 w-3 text-teal-600" />
          No diagnosis or treatment advice
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about longitudinal labs, medications, allergies, or discrepancies..."
          className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B1730] px-4 text-xs font-semibold text-white transition hover:bg-[#112246] disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin text-teal-400" />
          ) : (
            <Send className="h-4 w-4 text-teal-400" />
          )}
          Ask
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setQuestion(s)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-teal-300 hover:text-teal-800"
          >
            {s}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
          {error}
        </div>
      )}

      {turns.length > 0 && (
        <div className="space-y-3 pt-1">
          {turns.map((turn, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
            >
              <p className="text-xs font-semibold text-[#0B1730]">{turn.question}</p>
              <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                {turn.answer}
              </p>

              {turn.citations.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {turn.citations.map((c, ci) => (
                    <div
                      key={ci}
                      className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px]"
                    >
                      <div className="flex items-start gap-1.5 min-w-0 flex-1">
                        <Quote className="mt-0.5 h-3 w-3 shrink-0 text-teal-600" />
                        <span className="font-mono text-slate-700 leading-relaxed">{c.quote}</span>
                      </div>
                      {c.document_id && onOpenDocument ? (
                        <button
                          type="button"
                          onClick={() => onOpenDocument(c.document_id!, c.page)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-teal-200 bg-teal-50/70 px-2 py-0.5 font-medium text-teal-800 hover:bg-teal-100"
                        >
                          <FileText className="h-3 w-3" />
                          {c.document_title} · p. {c.page}
                        </button>
                      ) : (
                        <span className="shrink-0 font-mono text-slate-500">
                          {c.document_title} · p. {c.page}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[10px] text-slate-400">
                Engine: {turn.engine_used} · {turn.sources_consulted} report(s) consulted
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
