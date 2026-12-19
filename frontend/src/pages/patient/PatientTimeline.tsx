import React, { useEffect, useState } from 'react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { TimelineView } from '../../components/shared/TimelineView';
import { ConflictCard } from '../../components/shared/ConflictCard';
import { ClinicalHistoryChat } from '../../components/shared/ClinicalHistoryChat';
import { DocumentViewerModal } from '../../components/shared/DocumentViewerModal';
import { apiRequest } from '../../lib/api';
import { MedicalConflict, MedicalDocument, TimelineEvent } from '../../lib/types';

export const PatientTimeline: React.FC = () => {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [conflicts, setConflicts] = useState<MedicalConflict[]>([]);
  const [filter, setFilter] = useState<'all' | 'document' | 'fact' | 'conflict' | 'appointment'>('all');
  const [loading, setLoading] = useState(true);
  const [viewerDoc, setViewerDoc] = useState<MedicalDocument | null>(null);
  const [highlightPage, setHighlightPage] = useState<number | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [ev, cf] = await Promise.all([
          apiRequest<TimelineEvent[]>('/patients/me/timeline'),
          apiRequest<MedicalConflict[]>('/conflicts'),
        ]);
        setEvents(ev);
        setConflicts(cf);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const openDocument = async (documentId: string, page?: number | null) => {
    try {
      const fullDoc = await apiRequest<MedicalDocument>(`/documents/${documentId}`);
      setHighlightPage(page ?? null);
      setViewerDoc(fullDoc);
    } catch {
      // Ignored if unavailable
    }
  };

  const filtered = filter === 'all' ? events : events.filter((e) => e.event_type === filter);

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Chronological Memory
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Medical History Timeline
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Every uploaded document, extracted clinical reading, appointment, and flagged discrepancy
          ordered chronologically with clickable source evidence.
        </p>
      </div>

      {/* Conflicts surfaced explicitly */}
      {conflicts.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-base font-semibold text-[#0B1730]">
            Detected Record Conflicts ({conflicts.length})
          </h2>
          {conflicts.map((c) => (
            <ConflictCard
              key={c.id}
              conflict={c}
              canReview={false}
              onOpenDoc={openDocument}
            />
          ))}
        </div>
      )}

      {/* Cross-document Evidence-Grounded Clinical History Chat */}
      <ClinicalHistoryChat onOpenDocument={openDocument} />

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'document', 'fact', 'conflict', 'appointment'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setFilter(t)}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              filter === t
                ? 'border-[#0B1730] bg-[#0B1730] text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t === 'all' ? 'All Events' : `${t}s`}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <SkeletonBlock key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
      ) : (
        <TimelineView events={filtered} onOpenDocument={openDocument} />
      )}

      <DocumentViewerModal
        document={viewerDoc}
        highlightPage={highlightPage}
        onClose={() => setViewerDoc(null)}
      />
    </PageTransition>
  );
};
