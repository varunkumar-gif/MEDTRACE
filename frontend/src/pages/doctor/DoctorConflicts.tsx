import React, { useEffect, useState } from 'react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { ConflictCard } from '../../components/shared/ConflictCard';
import { DocumentViewerModal } from '../../components/shared/DocumentViewerModal';
import { apiRequest } from '../../lib/api';
import { MedicalConflict, MedicalDocument } from '../../lib/types';

export const DoctorConflicts: React.FC = () => {
  const [conflicts, setConflicts] = useState<MedicalConflict[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending_review' | 'resolved_by_clinician'>('all');
  const [loading, setLoading] = useState(true);
  const [viewerDoc, setViewerDoc] = useState<MedicalDocument | null>(null);
  const [highlightPage, setHighlightPage] = useState<number | null>(null);

  const load = async () => {
    try {
      const data = await apiRequest<MedicalConflict[]>('/conflicts');
      setConflicts(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleReview = async (
    conflictId: string,
    reviewStatus: 'acknowledged' | 'resolved_by_clinician' | 'dismissed',
    note: string
  ) => {
    await apiRequest(`/conflicts/${conflictId}/review`, {
      method: 'POST',
      body: { review_status: reviewStatus, reviewer_note: note },
    });
    await load();
  };

  const openDocument = async (documentId: string, page?: number) => {
    const full = await apiRequest<MedicalDocument>(`/documents/${documentId}`);
    setHighlightPage(page ?? null);
    setViewerDoc(full);
  };

  const filtered =
    statusFilter === 'all' ? conflicts : conflicts.filter((c) => c.review_status === statusFilter);

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Human-in-the-Loop Safety
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Record Conflicts Review Queue
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          MEDTRACE surfaces discrepancies across patient records side-by-side without ever
          auto-resolving them. Clinicians document review notes alongside original citations.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'all', label: 'All Conflicts' },
          { id: 'pending_review', label: 'Pending Review' },
          { id: 'resolved_by_clinician', label: 'Clinician Reconciled' },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setStatusFilter(f.id as any)}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === f.id
                ? 'border-[#0B1730] bg-[#0B1730] text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonBlock className="h-60 w-full rounded-2xl" />
      ) : filtered.length === 0 ? (
        <div className="clinical-card p-10 text-center text-sm text-slate-500">
          No conflicts in this queue.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((c) => (
            <ConflictCard
              key={c.id}
              conflict={c}
              canReview={true}
              onReview={handleReview}
              onOpenDoc={openDocument}
            />
          ))}
        </div>
      )}

      <DocumentViewerModal
        document={viewerDoc}
        highlightPage={highlightPage}
        onClose={() => setViewerDoc(null)}
      />
    </PageTransition>
  );
};
