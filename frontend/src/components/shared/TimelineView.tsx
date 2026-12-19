import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, BookOpen, Calendar, FileText, FlaskConical, Quote } from 'lucide-react';
import { TimelineEvent } from '../../lib/types';
import { categoryLabel, formatDate, humanizeStatus } from '../../lib/utils';

interface TimelineViewProps {
  events: TimelineEvent[];
  onOpenDocument?: (documentId: string, page?: number | null) => void;
}

export const TimelineView: React.FC<TimelineViewProps> = ({ events, onOpenDocument }) => {
  if (!events.length) {
    return (
      <div className="clinical-card p-10 text-center">
        <FileText className="mx-auto h-9 w-9 text-slate-300" />
        <p className="mt-3 text-sm font-medium text-slate-700">No chronological events yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Upload medical reports to automatically populate the evidence-linked timeline.
        </p>
      </div>
    );
  }

  return (
    <div className="relative pl-7 sm:pl-9">
      <div className="absolute top-2 bottom-2 left-[11px] sm:left-[15px] w-px bg-gradient-to-b from-teal-500 via-cyan-400/70 to-slate-200" />

      <div className="space-y-4">
        {events.map((ev, idx) => {
          const isConflict = ev.event_type === 'conflict';
          const isDoc = ev.event_type === 'document';
          const isAppt = ev.event_type === 'appointment';
          const isJournal = ev.event_type === 'journal';

          const Icon = isConflict
            ? AlertTriangle
            : isDoc
            ? FileText
            : isAppt
            ? Calendar
            : isJournal
            ? BookOpen
            : FlaskConical;

          const nodeColor = isConflict
            ? 'bg-amber-500 text-white ring-amber-100'
            : isDoc
            ? 'bg-[#0B1730] text-teal-300 ring-slate-200'
            : isAppt
            ? 'bg-cyan-600 text-white ring-cyan-100'
            : isJournal
            ? 'bg-indigo-600 text-white ring-indigo-100'
            : 'bg-teal-500 text-white ring-teal-100';

          return (
            <motion.div
              key={ev.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.35) }}
              className="relative"
            >
              <span
                className={`absolute top-4 -left-7 sm:-left-9 flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full ring-4 ${nodeColor}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>

              <div className="clinical-card clinical-card-hover p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-medium text-[#0B1730]">
                        {formatDate(ev.date)}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                        {ev.category ? categoryLabel(ev.category) : ev.event_type}
                      </span>
                      {ev.uploaded_by_role && (
                        <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 text-[10px] font-medium text-teal-800">
                          Added by {ev.uploaded_by_name || ev.uploaded_by_role} ({ev.uploaded_by_role})
                        </span>
                      )}
                      {ev.status && (
                        <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600">
                          {humanizeStatus(ev.status)}
                        </span>
                      )}
                    </div>
                    <h4 className="mt-1.5 font-display text-[15px] font-semibold text-[#0B1730]">
                      {ev.title}
                    </h4>
                    {ev.subtitle && <p className="mt-0.5 text-sm text-slate-600">{ev.subtitle}</p>}
                  </div>

                  {ev.value_text && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-right">
                      <div className="font-display text-sm font-bold text-[#0B1730] tabular-nums">
                        {ev.value_text} {ev.unit || ''}
                      </div>
                      {ev.reference_range_text && (
                        <div className="text-[10px] text-slate-500">
                          Printed ref: {ev.reference_range_text}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {(ev.source_quote || ev.document_id) && (
                  <div className="mt-3 flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
                    {ev.source_quote ? (
                      <div className="flex items-start gap-1.5 text-xs text-slate-600 min-w-0">
                        <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                        <span className="font-mono text-[11px] leading-relaxed line-clamp-2">
                          {ev.source_quote}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">
                        Original source retained in document vault
                      </span>
                    )}
                    {ev.document_id && onOpenDocument && (
                      <button
                        type="button"
                        onClick={() => onOpenDocument(ev.document_id!, ev.source_page)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {ev.source_page ? `Inspect p. ${ev.source_page}` : 'Open Document'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
