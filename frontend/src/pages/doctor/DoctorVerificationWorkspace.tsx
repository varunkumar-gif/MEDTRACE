import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, FileText, Quote } from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { formatDate } from '../../lib/utils';

export const DoctorVerificationWorkspace: React.FC = () => {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [correctedValue, setCorrectedValue] = useState('');
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    try {
      const data = await apiRequest<any[]>('/verification/queue');
      setItems(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const submitReview = async (
    factId: string,
    reviewStatus: 'reviewed' | 'corrected' | 'needs_clarification'
  ) => {
    await apiRequest(`/verification/facts/${factId}`, {
      method: 'POST',
      body: {
        review_status: reviewStatus,
        corrected_value_text: reviewStatus === 'corrected' ? correctedValue : undefined,
        reviewer_note: note || undefined,
      },
    });
    setEditingId(null);
    setCorrectedValue('');
    setNote('');
    setFeedback(`Record marked as ${reviewStatus.replace('_', ' ')} and logged in version history.`);
    await load();
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Medical Record Review (Not Doctor Identity Verification)
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Doctor Verification Workspace
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Review pending, unclear, unverified, or missing-date extracted medical facts. Every
          correction saves a full immutable version history without altering original documents.
        </p>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
          <CheckCircle2 className="h-4 w-4 text-teal-600" />
          {feedback}
        </div>
      )}

      {loading ? (
        <SkeletonBlock className="h-52 w-full rounded-2xl" />
      ) : items.length === 0 ? (
        <div className="clinical-card p-10 text-center">
          <ClipboardCheck className="mx-auto h-9 w-9 text-teal-500" />
          <p className="mt-2 text-sm font-semibold text-[#0B1730]">Review queue is clear</p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="clinical-card p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-semibold text-[#0B1730]">
                      {item.metric_name}
                    </span>
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                      {item.evidence_label || item.reason_flagged}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] text-slate-600">
                      {item.patient_name || 'Patient'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Current value: <strong className="font-mono">{item.value_text} {item.unit || ''}</strong> ·{' '}
                    Date: {item.observed_date ? formatDate(item.observed_date) : 'Missing date'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-800">
                  <FileText className="h-3 w-3" />
                  {item.document_title || 'Report'} · p. {item.source_page}
                </span>
              </div>

              <div className="flex items-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-700">
                <Quote className="mt-0.5 h-3 w-3 shrink-0 text-teal-600" />
                <span className="font-mono">{item.source_quote}</span>
              </div>

              {editingId === item.id ? (
                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={correctedValue}
                      onChange={(e) => setCorrectedValue(e.target.value)}
                      placeholder={`Corrected value (current: ${item.value_text})`}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Review note / reason for change"
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => submitReview(item.id, 'corrected')}
                      className="rounded-lg bg-[#0B1730] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      Save Correction
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => submitReview(item.id, 'reviewed')}
                    className="rounded-lg bg-[#0B1730] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#112246]"
                  >
                    Mark Reviewed
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(item.id);
                      setCorrectedValue(item.value_text);
                      setNote('');
                    }}
                    className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800"
                  >
                    Correct Value
                  </button>
                  <button
                    type="button"
                    onClick={() => submitReview(item.id, 'needs_clarification')}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900"
                  >
                    Needs Clarification
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </PageTransition>
  );
};
