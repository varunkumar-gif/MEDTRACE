import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Quote } from 'lucide-react';
import { MedicalConflict } from '../../lib/types';
import { formatDate, humanizeStatus, severityBadgeClass, statusBadgeClass } from '../../lib/utils';

interface ConflictCardProps {
  conflict: MedicalConflict;
  canReview?: boolean;
  onReview?: (
    conflictId: string,
    reviewStatus: 'acknowledged' | 'resolved_by_clinician' | 'dismissed',
    note: string
  ) => Promise<void>;
  onOpenDoc?: (documentId: string, page?: number) => void;
}

export const ConflictCard: React.FC<ConflictCardProps> = ({
  conflict,
  canReview = false,
  onReview,
  onOpenDoc,
}) => {
  const [note, setNote] = useState(conflict.reviewer_note || '');
  const [submitting, setSubmitting] = useState(false);

  const handleAction = async (
    status: 'acknowledged' | 'resolved_by_clinician' | 'dismissed'
  ) => {
    if (!onReview) return;
    setSubmitting(true);
    try {
      await onReview(conflict.id, status, note);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="clinical-card overflow-hidden border-l-4 border-l-amber-400">
      <div className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <h4 className="font-display text-base font-semibold text-[#0B1730]">
                {conflict.metric_name}
              </h4>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${severityBadgeClass(
                  conflict.severity
                )}`}
              >
                {conflict.severity} priority
              </span>
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(
                  conflict.review_status
                )}`}
              >
                {humanizeStatus(conflict.review_status)}
              </span>
            </div>
            <p className="text-sm text-slate-600">{conflict.description}</p>
            {conflict.patient_name && (
              <p className="text-xs text-slate-500">
                Patient: <strong className="text-[#0B1730]">{conflict.patient_name}</strong> ·
                Detected {formatDate(conflict.detected_at)}
              </p>
            )}
          </div>
          <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            Human Review Required
          </span>
        </div>

        {/* Side-by-side conflicting evidence */}
        <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {[
            { label: 'Record A', fact: conflict.fact_a },
            { label: 'Record B', fact: conflict.fact_b },
          ].map(({ label, fact }) => (
            <div
              key={fact.id}
              className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  {label} · {formatDate(fact.observed_date || fact.created_at)}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenDoc?.(fact.document_id, fact.source_page)}
                  className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-white px-2 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-50"
                >
                  <FileText className="h-3 w-3" />
                  Page {fact.source_page}
                </button>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-lg font-bold text-[#0B1730] tabular-nums">
                  {fact.value_text}
                </span>
                {fact.unit && <span className="text-xs text-slate-500">{fact.unit}</span>}
              </div>
              <p className="truncate text-xs text-slate-500">
                Source: {fact.document_title || fact.original_filename || 'Document'}
              </p>
              <div className="flex items-start gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] text-slate-700">
                <Quote className="mt-0.5 h-3 w-3 shrink-0 text-teal-600" />
                <span className="font-mono leading-relaxed">{fact.source_quote}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Review status or clinician actions */}
        {conflict.reviewer_note && conflict.review_status !== 'pending_review' && (
          <div className="mt-3.5 flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-3.5 py-2.5 text-xs text-teal-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
            <div>
              <p className="font-semibold">
                Reviewed by {conflict.reviewer_name || 'Clinician'} ({humanizeStatus(conflict.review_status)})
              </p>
              <p className="mt-0.5">{conflict.reviewer_note}</p>
            </div>
          </div>
        )}

        {canReview && onReview && (
          <div className="mt-4 border-t border-slate-100 pt-4 space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Clinician Review Note (documented alongside original conflicting sources)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Document clinician verification or follow-up note..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-[#0B1730] focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleAction('acknowledged')}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                Mark Acknowledged
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleAction('resolved_by_clinician')}
                className="rounded-lg bg-[#0B1730] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#112246] disabled:opacity-50"
              >
                Clinician Reviewed & Reconciled
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleAction('dismissed')}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Dismiss as Non-Conflict
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
