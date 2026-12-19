import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Eye,
  FileText,
  Loader2,
  Quote,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { DocumentUploader } from '../../components/shared/DocumentUploader';
import { DocumentViewerModal } from '../../components/shared/DocumentViewerModal';
import { TimelineView } from '../../components/shared/TimelineView';
import { ConflictCard } from '../../components/shared/ConflictCard';
import { TrendChart } from '../../components/shared/TrendChart';
import { ClinicalHistoryChat } from '../../components/shared/ClinicalHistoryChat';
import { apiRequest } from '../../lib/api';
import {
  MedicalConflict,
  MedicalDocument,
  MedicalFact,
  TimelineEvent,
  User,
} from '../../lib/types';
import { categoryLabel, formatDate, humanizeStatus, statusBadgeClass } from '../../lib/utils';

type Tab = 'overview' | 'quick' | 'documents' | 'facts' | 'timeline' | 'conflicts' | 'handover' | 'versions' | 'chat' | 'upload';

export const DoctorPatientRecord: React.FC = () => {
  const { patientId } = useParams<{ patientId: string }>();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'overview');

  const [patient, setPatient] = useState<User | null>(null);
  const [documents, setDocuments] = useState<MedicalDocument[]>([]);
  const [facts, setFacts] = useState<MedicalFact[]>([]);
  const [conflicts, setConflicts] = useState<MedicalConflict[]>([]);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [summary, setSummary] = useState<{
    summary: string;
    engine_used: string;
    disclaimer: string;
    sources_count: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewerDoc, setViewerDoc] = useState<MedicalDocument | null>(null);
  const [highlightPage, setHighlightPage] = useState<number | null>(null);

  // Features 11, 12, 13, 15 state
  const [quickConsult, setQuickConsult] = useState<any | null>(null);
  const [handovers, setHandovers] = useState<any[]>([]);
  const [versions, setVersions] = useState<any[]>([]);
  const [tlCategory, setTlCategory] = useState('all');
  const [tlHospital, setTlHospital] = useState('');
  const [tlFrom, setTlFrom] = useState('');
  const [tlTo, setTlTo] = useState('');
  const [tlSearch, setTlSearch] = useState('');

  const loadAll = async () => {
    if (!patientId) return;
    setError(null);
    try {
      const [rec, tl, qc, ho, ver] = await Promise.all([
        apiRequest<{
          patient: User;
          documents: MedicalDocument[];
          facts: MedicalFact[];
          conflicts: MedicalConflict[];
        }>(`/doctors/me/patients/${patientId}`),
        apiRequest<TimelineEvent[]>(`/doctors/me/patients/${patientId}/timeline`),
        apiRequest<any>(`/doctors/me/patients/${patientId}/quick-consult`),
        apiRequest<any[]>(`/doctors/me/patients/${patientId}/handovers`),
        apiRequest<any[]>(`/versions?patient_id=${patientId}`),
      ]);
      setPatient(rec.patient);
      setDocuments(rec.documents);
      setFacts(rec.facts);
      setConflicts(rec.conflicts);
      setTimeline(tl);
      setQuickConsult(qc);
      setHandovers(ho);
      setVersions(ver);
    } catch (err: any) {
      setError(err?.message || 'Access denied or patient record unavailable.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [patientId]);

  const handleGenerateSummary = async () => {
    if (!patientId) return;
    setGeneratingSummary(true);
    try {
      const res = await apiRequest<{
        summary: string;
        engine_used: string;
        disclaimer: string;
        sources_count: number;
      }>(`/doctors/me/patients/${patientId}/summary`, { method: 'POST' });
      setSummary(res);
    } finally {
      setGeneratingSummary(false);
    }
  };

  const handleReviewConflict = async (
    conflictId: string,
    reviewStatus: 'acknowledged' | 'resolved_by_clinician' | 'dismissed',
    note: string
  ) => {
    await apiRequest(`/conflicts/${conflictId}/review`, {
      method: 'POST',
      body: { review_status: reviewStatus, reviewer_note: note },
    });
    await loadAll();
  };

  const applyTimelineFilters = async () => {
    if (!patientId) return;
    const qs = new URLSearchParams();
    if (tlCategory !== 'all') qs.set('category', tlCategory);
    if (tlHospital.trim()) qs.set('hospital', tlHospital.trim());
    if (tlFrom) qs.set('date_from', tlFrom);
    if (tlTo) qs.set('date_to', tlTo);
    if (tlSearch.trim()) qs.set('search', tlSearch.trim());
    const data = await apiRequest<TimelineEvent[]>(
      `/doctors/me/patients/${patientId}/timeline${qs.toString() ? `?${qs.toString()}` : ''}`
    );
    setTimeline(data);
  };

  const handleGenerateHandover = async () => {
    if (!patientId) return;
    await apiRequest(`/doctors/me/patients/${patientId}/handovers/generate`, { method: 'POST' });
    await loadAll();
  };

  const handleApproveHandover = async (handoverId: string) => {
    await apiRequest(`/handovers/${handoverId}/approve`, { method: 'POST' });
    await loadAll();
  };

  const openDocument = async (documentId: string, page?: number | null) => {
    const full = await apiRequest<MedicalDocument>(`/documents/${documentId}`);
    setHighlightPage(page ?? null);
    setViewerDoc(full);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-24 w-full rounded-2xl" />
        <SkeletonBlock className="h-80 w-full rounded-2xl" />
      </div>
    );
  }

  if (!patient) {
    return (
      <div className="clinical-card p-10 text-center">
        <p className="text-sm font-semibold text-rose-700">{error || 'Patient not authorised.'}</p>
        <Link to="/doctor/patients" className="mt-3 inline-block text-xs font-semibold text-teal-700 underline">
          Back to authorised patients
        </Link>
      </div>
    );
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'quick', label: '5-Min Consult' },
    { id: 'documents', label: `Reports (${documents.length})` },
    { id: 'facts', label: `Facts (${facts.length})` },
    { id: 'timeline', label: 'Timeline' },
    { id: 'conflicts', label: `Conflicts (${conflicts.length})` },
    { id: 'handover', label: `Handover (${handovers.length})` },
    { id: 'versions', label: `Versions (${versions.length})` },
    { id: 'chat', label: 'History Chat' },
    { id: 'upload', label: 'Upload Report' },
  ];

  return (
    <PageTransition className="space-y-6">
      <Link
        to="/doctor/patients"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0B1730]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to authorised patients
      </Link>

      {/* Patient Banner */}
      <div className="clinical-card p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-teal-600">
              Authorised Patient Record
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
              {patient.full_name}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {patient.email}
              {patient.patient_profile?.blood_group
                ? ` · Blood: ${patient.patient_profile.blood_group}`
                : ''}
              {patient.patient_profile?.sex ? ` · ${patient.patient_profile.sex}` : ''}
              {patient.patient_profile?.date_of_birth
                ? ` · DOB: ${formatDate(patient.patient_profile.date_of_birth)}`
                : ''}
            </p>
            {patient.patient_profile?.allergies_note && (
              <p className="mt-2 inline-flex rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-800">
                Recorded allergy note: {patient.patient_profile.allergies_note}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setTab('upload')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0B1730] hover:border-teal-300"
            >
              <Upload className="h-3.5 w-3.5 text-teal-600" />
              Upload for Patient
            </button>
            <button
              type="button"
              disabled={generatingSummary}
              onClick={handleGenerateSummary}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112246] disabled:opacity-50"
            >
              {generatingSummary ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-teal-400" />
              )}
              Generate History Summary
            </button>
          </div>
        </div>
      </div>

      {/* Generated summary */}
      {summary && (
        <div className="clinical-card border-l-4 border-l-teal-500 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 font-display text-base font-semibold text-[#0B1730]">
              <Sparkles className="h-4 w-4 text-teal-600" />
              Evidence-Linked Clinical History Summary
            </h2>
            <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[10px] font-medium text-teal-800">
              {summary.engine_used} · {summary.sources_count} source report(s)
            </span>
          </div>
          <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {summary.summary}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldAlert className="h-3.5 w-3.5 text-teal-600" />
            {summary.disclaimer}
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-[#0B1730] text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <TrendChart facts={facts} />
          </div>
          <div className="clinical-card p-5 lg:col-span-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#0B1730]">
              Recent Evidence Snapshot
            </h3>
            {facts.slice(0, 6).map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#0B1730]">{f.metric_name}</p>
                  <p className="text-[11px] text-slate-500">
                    {f.document_title} · p. {f.source_page}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-xs font-bold text-teal-800">
                  {f.value_text} {f.unit || ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'documents' && (
        <div className="space-y-3">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="clinical-card flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/doctor/documents/${doc.id}`}
                    className="font-display text-base font-semibold text-[#0B1730] hover:text-teal-700"
                  >
                    {doc.title}
                  </Link>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                      doc.processing_status
                    )}`}
                  >
                    {humanizeStatus(doc.processing_status)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {categoryLabel(doc.category)} · {formatDate(doc.report_date)} · Uploaded by{' '}
                  <strong>{doc.uploaded_by_name}</strong> ({doc.uploaded_by_role}) ·{' '}
                  {doc.facts_count} facts
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openDocument(doc.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1730] hover:border-teal-300"
                >
                  <Eye className="h-3.5 w-3.5 text-teal-600" />
                  Original
                </button>
                <Link
                  to={`/doctor/documents/${doc.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#112246]"
                >
                  <FileText className="h-3.5 w-3.5 text-teal-400" />
                  Facts & Q&A
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'facts' && (
        <div className="clinical-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Metric / Finding</th>
                  <th className="px-4 py-3">Value</th>
                  <th className="px-4 py-3">Printed Ref</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Source Quote & Page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {facts.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0B1730]">{f.metric_name}</p>
                      <p className="text-[10px] text-slate-500">{categoryLabel(f.category)}</p>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#0B1730] whitespace-nowrap">
                      {f.value_text} {f.unit || ''}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {f.reference_range_text || 'Not printed'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {formatDate(f.observed_date || f.created_at)}
                    </td>
                    <td className="px-4 py-3 max-w-md">
                      <div className="flex items-start gap-1.5 text-[11px] text-slate-600">
                        <Quote className="mt-0.5 h-3 w-3 shrink-0 text-teal-600" />
                        <span className="font-mono">{f.source_quote}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => openDocument(f.document_id, f.source_page)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:underline"
                      >
                        {f.document_title} · Page {f.source_page}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'quick' && quickConsult && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="clinical-card p-5 space-y-2">
            <h3 className="font-display text-sm font-bold text-rose-800">Recorded Allergies</h3>
            {quickConsult.allergies_note && <p className="text-xs text-rose-700">{quickConsult.allergies_note}</p>}
            {quickConsult.allergies.length === 0 ? (
              <p className="text-xs text-slate-500">No structured allergy facts extracted.</p>
            ) : (
              quickConsult.allergies.map((a: any) => (
                <div key={a.id} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs">
                  <strong>{a.metric_name}:</strong> {a.value_text} ({a.document_title}, p. {a.source_page})
                </div>
              ))
            )}
          </div>
          <div className="clinical-card p-5 space-y-2">
            <h3 className="font-display text-sm font-bold text-[#0B1730]">Documented Medications</h3>
            {quickConsult.medications.length === 0 ? (
              <p className="text-xs text-slate-500">No medication facts recorded.</p>
            ) : (
              quickConsult.medications.map((m: any) => (
                <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                  <strong>{m.metric_name}:</strong> {m.value_text} ({m.document_title}, p. {m.source_page})
                </div>
              ))
            )}
          </div>
          <div className="clinical-card p-5 space-y-2">
            <h3 className="font-display text-sm font-bold text-amber-800">Unresolved Conflicts ({quickConsult.unresolved_conflicts.length})</h3>
            {quickConsult.unresolved_conflicts.map((c: any) => (
              <p key={c.id} className="text-xs text-amber-900">• <strong>{c.metric_name}:</strong> {c.description}</p>
            ))}
            {quickConsult.unresolved_conflicts.length === 0 && <p className="text-xs text-slate-500">None pending.</p>}
          </div>
          <div className="clinical-card p-5 space-y-2">
            <h3 className="font-display text-sm font-bold text-[#0B1730]">Recent Reports</h3>
            {quickConsult.recent_reports.map((d: any) => (
              <button key={d.id} type="button" onClick={() => openDocument(d.id)} className="flex w-full justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs hover:border-teal-300">
                <span className="font-medium text-[#0B1730]">{d.title}</span>
                <span className="text-slate-500">{formatDate(d.report_date)}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'timeline' && (
        <div className="space-y-4">
          <div className="clinical-card grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-6">
            <select value={tlCategory} onChange={(e) => setTlCategory(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs">
              <option value="all">All Categories</option>
              <option value="medicines">Medicines</option>
              <option value="allergies">Allergies</option>
              <option value="tests">Tests &amp; Labs</option>
              <option value="conditions">Conditions</option>
              <option value="journal">Patient Journal</option>
            </select>
            <input type="text" value={tlHospital} onChange={(e) => setTlHospital(e.target.value)} placeholder="Hospital / Lab" className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
            <input type="date" value={tlFrom} onChange={(e) => setTlFrom(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
            <input type="date" value={tlTo} onChange={(e) => setTlTo(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
            <input type="text" value={tlSearch} onChange={(e) => setTlSearch(e.target.value)} placeholder="Keyword..." className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs" />
            <div className="flex gap-1.5">
              <button type="button" onClick={applyTimelineFilters} className="flex-1 rounded-lg bg-[#0B1730] px-2.5 py-2 text-xs font-semibold text-white">Filter</button>
              <button type="button" onClick={() => { setTlCategory('all'); setTlHospital(''); setTlFrom(''); setTlTo(''); setTlSearch(''); void loadAll(); }} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-600">Clear</button>
            </div>
          </div>
          <TimelineView events={timeline} onOpenDocument={openDocument} />
        </div>
      )}

      {tab === 'handover' && (
        <div className="space-y-4">
          <div className="clinical-card flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h3 className="font-display text-base font-semibold text-[#0B1730]">Doctor Handover Summaries</h3>
              <p className="text-xs text-slate-500">Review and approve structured summaries before sharing across care teams.</p>
            </div>
            <button type="button" onClick={handleGenerateHandover} className="rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-white">
              Generate Draft Summary
            </button>
          </div>
          {handovers.map((h) => (
            <div key={h.id} className="clinical-card p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-[#0B1730]">{h.title}</h4>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold capitalize ${h.approval_status === 'approved' ? 'border-teal-200 bg-teal-50 text-teal-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                    {h.approval_status}
                  </span>
                  {h.approval_status !== 'approved' && (
                    <button type="button" onClick={() => handleApproveHandover(h.id)} className="rounded-lg bg-teal-600 px-3 py-1 text-[11px] font-semibold text-white">
                      Approve Summary
                    </button>
                  )}
                </div>
              </div>
              <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3.5 font-sans text-xs leading-relaxed text-slate-700">{h.summary_text}</pre>
              <p className="text-[10px] text-slate-400">Engine: {h.engine_used}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'versions' && (
        <div className="clinical-card p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[#0B1730]">Medical History Version Tracking</h3>
          {versions.length === 0 ? (
            <p className="text-xs text-slate-500">No revisions recorded yet. Fact corrections and handover approvals are tracked here immutably.</p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {versions.map((v) => (
                <div key={v.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#0B1730]">{v.entity_type} · {v.changed_by_name}</span>
                    <span className="font-mono text-[11px] text-slate-500">{formatDate(v.created_at)}</span>
                  </div>
                  {v.reason && <p className="text-slate-600">Reason: {v.reason}</p>}
                  <p className="font-mono text-[10px] text-slate-500">
                    Prev: {JSON.stringify(v.previous_value)} → Updated: {JSON.stringify(v.updated_value)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'conflicts' && (
        <div className="space-y-4">
          {conflicts.length === 0 ? (
            <div className="clinical-card p-10 text-center text-sm text-slate-500">
              No conflicting records detected for this patient.
            </div>
          ) : (
            conflicts.map((c) => (
              <ConflictCard
                key={c.id}
                conflict={c}
                canReview={true}
                onReview={handleReviewConflict}
                onOpenDoc={openDocument}
              />
            ))
          )}
        </div>
      )}

      {tab === 'chat' && (
        <ClinicalHistoryChat patientId={patient.id} onOpenDocument={openDocument} />
      )}

      {tab === 'upload' && (
        <div className="clinical-card p-5 sm:p-6">
          <h2 className="mb-4 font-display text-base font-semibold text-[#0B1730]">
            Upload Medical Report for {patient.full_name}
          </h2>
          <DocumentUploader
            patientId={patient.id}
            patientName={patient.full_name}
            onUploaded={async () => {
              await loadAll();
              setTab('documents');
            }}
          />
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
