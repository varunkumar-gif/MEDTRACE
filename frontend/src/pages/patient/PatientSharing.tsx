import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Share2, ShieldOff } from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { ConsentGrant, DoctorDirectoryItem, MedicalDocument } from '../../lib/types';
import { formatDate, humanizeStatus, statusBadgeClass } from '../../lib/utils';

export const PatientSharing: React.FC = () => {
  const [consents, setConsents] = useState<ConsentGrant[]>([]);
  const [doctors, setDoctors] = useState<DoctorDirectoryItem[]>([]);
  const [documents, setDocuments] = useState<MedicalDocument[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [scope, setScope] = useState<'all_reports' | 'selected_reports'>('selected_reports');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [expiresAt, setExpiresAt] = useState('');
  const [accessHistory, setAccessHistory] = useState<any[]>([]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = async () => {
    try {
      const [c, d, docs, hist] = await Promise.all([
        apiRequest<ConsentGrant[]>('/sharing/consents'),
        apiRequest<DoctorDirectoryItem[]>('/doctors/search'),
        apiRequest<MedicalDocument[]>('/documents'),
        apiRequest<any[]>('/sharing/history'),
      ]);
      setConsents(c);
      setDoctors(d);
      setDocuments(docs);
      setAccessHistory(hist);
      if (!selectedDoctorId && d.length > 0) setSelectedDoctorId(d[0].id);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const toggleDoc = (id: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorId) return;
    if (scope === 'selected_reports' && selectedDocIds.length === 0) {
      setFeedback('Select at least one report to share, or choose Full Record Access.');
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest('/sharing/consents', {
        method: 'POST',
        body: {
          doctor_id: selectedDoctorId,
          access_scope: scope,
          document_ids: scope === 'selected_reports' ? selectedDocIds : [],
          expires_at: expiresAt ? new Date(expiresAt).toISOString() : undefined,
          notes: notes.trim() || undefined,
        },
      });
      setFeedback('Consent updated and selected reports shared securely.');
      setNotes('');
      await load();
    } catch (err: any) {
      setFeedback(err?.message || 'Failed to update consent.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (consentId: string) => {
    setFeedback(null);
    try {
      await apiRequest(`/sharing/consents/${consentId}/revoke`, { method: 'POST' });
      setFeedback('Doctor access revoked immediately.');
      await load();
    } catch (err: any) {
      setFeedback(err?.message || 'Could not revoke access.');
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Patient Consent Control
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Consent & Report Sharing
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Doctors can only inspect your records, view facts, or upload clinical documents for you
          while an active consent grant exists. Revoke anytime.
        </p>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
          {feedback}
        </div>
      )}

      {/* Grant Consent Form */}
      <form onSubmit={handleGrant} className="clinical-card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-teal-600" />
          <h2 className="font-display text-base font-semibold text-[#0B1730]">
            Share Reports With a Doctor
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Select Doctor</label>
            <select
              value={selectedDoctorId}
              onChange={(e) => setSelectedDoctorId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
            >
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.full_name} — {d.specialization} ({d.location})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Access Scope</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'all_reports' | 'selected_reports')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
            >
              <option value="selected_reports">Selected Medical Reports Only</option>
              <option value="all_reports">Full Record Access (incl. future uploads)</option>
            </select>
          </div>
        </div>

        {scope === 'selected_reports' && (
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-700">
              Choose Reports to Share ({selectedDocIds.length} selected)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-56 overflow-y-auto pr-1">
              {documents.map((doc) => {
                const checked = selectedDocIds.includes(doc.id);
                return (
                  <label
                    key={doc.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition ${
                      checked
                        ? 'border-teal-500 bg-teal-50/70 text-teal-950'
                        : 'border-slate-200 bg-slate-50/50 text-slate-700 hover:bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleDoc(doc.id)}
                      className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{doc.title}</p>
                      <p className="text-[11px] text-slate-500">{formatDate(doc.report_date)}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Temporary Expiry Date &amp; Time (Optional — enforced by backend)
          </label>
          <input
            type="datetime-local"
            value={expiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className="w-full max-w-xs rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">
            Consent Note (Optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Sharing lab reports ahead of Cardiology consultation"
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !selectedDoctorId}
          className="inline-flex items-center gap-2 rounded-xl bg-[#0B1730] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#112246] disabled:opacity-50"
        >
          <Share2 className="h-4 w-4 text-teal-400" />
          {submitting ? 'Saving Consent...' : 'Authorize & Share'}
        </button>
      </form>

      {/* Active & Historical Grants */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-semibold text-[#0B1730]">
          Consent History & Active Access ({consents.length})
        </h2>
        {loading ? (
          <SkeletonBlock className="h-32 w-full rounded-2xl" />
        ) : consents.length === 0 ? (
          <div className="clinical-card p-8 text-center text-xs text-slate-500">
            You have not shared your medical records with any doctor yet.
          </div>
        ) : (
          consents.map((g) => (
            <div
              key={g.id}
              className="clinical-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-base font-semibold text-[#0B1730]">
                    {g.doctor_name}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                      g.status
                    )}`}
                  >
                    {humanizeStatus(g.status)}
                  </span>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                    {g.access_scope === 'all_reports'
                      ? 'All Reports'
                      : `${g.shared_document_ids.length} Selected Report(s)`}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {g.doctor_specialization} · {g.doctor_location} · Granted{' '}
                  {formatDate(g.granted_by_patient_at)}
                  {g.expires_at ? ` · Expires ${formatDate(g.expires_at)}` : ''}
                </p>
                {g.notes && <p className="mt-1 text-xs text-slate-600">Note: {g.notes}</p>}
              </div>

              {g.status === 'active' && (
                <button
                  type="button"
                  onClick={() => handleRevoke(g.id)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  Revoke Access
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Share Access History (Feature 8) */}
      <div className="clinical-card p-5 space-y-3">
        <h2 className="font-display text-base font-semibold text-[#0B1730]">
          Document Access History ({accessHistory.length})
        </h2>
        {accessHistory.length === 0 ? (
          <p className="text-xs text-slate-500">No doctor document views logged yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {accessHistory.slice(0, 12).map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong className="text-[#0B1730]">{h.doctor_name}</strong> · {h.action.replace('_', ' ')}
                  {h.document_title ? ` (${h.document_title})` : ''}
                </span>
                <span className="font-mono text-[11px] text-slate-500">{formatDate(h.accessed_at)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
};
