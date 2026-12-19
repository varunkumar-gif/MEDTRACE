import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  FileText,
  FlaskConical,
  Share2,
  Upload,
} from 'lucide-react';
import { PageTransition, DashboardSkeleton } from '../../components/ui/MotionPrimitives';
import { TrendChart } from '../../components/shared/TrendChart';
import { DocumentViewerModal } from '../../components/shared/DocumentViewerModal';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { MedicalConflict, MedicalDocument, MedicalFact } from '../../lib/types';
import { categoryLabel, formatDate, humanizeStatus, statusBadgeClass } from '../../lib/utils';

export const PatientDashboard: React.FC = () => {
  const { user } = useAuth();
  const [docs, setDocs] = useState<MedicalDocument[]>([]);
  const [facts, setFacts] = useState<MedicalFact[]>([]);
  const [conflicts, setConflicts] = useState<MedicalConflict[]>([]);
  const [appointmentsCount, setAppointmentsCount] = useState(0);
  const [activeGrantsCount, setActiveGrantsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [previewDoc, setPreviewDoc] = useState<MedicalDocument | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [d, f, c, appts, grants] = await Promise.all([
          apiRequest<MedicalDocument[]>('/documents'),
          apiRequest<MedicalFact[]>('/facts'),
          apiRequest<MedicalConflict[]>('/conflicts'),
          apiRequest<any[]>('/appointments'),
          apiRequest<any[]>('/sharing/consents'),
        ]);
        setDocs(d);
        setFacts(f);
        setConflicts(c);
        setAppointmentsCount(appts.filter((a) => a.status === 'requested' || a.status === 'accepted').length);
        setActiveGrantsCount(grants.filter((g) => g.status === 'active').length);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  if (loading) return <DashboardSkeleton />;

  const pendingConflicts = conflicts.filter((c) => c.review_status === 'pending_review');

  const stats = [
    {
      label: 'Uploaded Reports',
      value: docs.length,
      hint: 'Original files preserved',
      icon: FileText,
      to: '/patient/documents',
      accent: 'text-[#0B1730] bg-slate-100',
    },
    {
      label: 'Extracted Facts',
      value: facts.length,
      hint: 'Linked to page & quote',
      icon: FlaskConical,
      to: '/patient/timeline',
      accent: 'text-teal-700 bg-teal-50',
    },
    {
      label: 'Pending Conflicts',
      value: pendingConflicts.length,
      hint: 'Flagged for human review',
      icon: AlertTriangle,
      to: '/patient/timeline',
      accent: pendingConflicts.length ? 'text-amber-700 bg-amber-50' : 'text-slate-600 bg-slate-100',
    },
    {
      label: 'Active Doctor Shares',
      value: activeGrantsCount,
      hint: `${appointmentsCount} active appointment(s)`,
      icon: Share2,
      to: '/patient/sharing',
      accent: 'text-cyan-700 bg-cyan-50',
    },
  ];

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
            Patient Clinical Memory
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730] sm:text-3xl">
            Welcome back, {user?.full_name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            View your uploaded medical reports, evidence-linked facts, trends, and doctor sharing
            permissions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/patient/doctors"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1730] hover:border-teal-300"
          >
            <Calendar className="h-4 w-4 text-teal-600" />
            Find Doctor
          </Link>
          <Link
            to="/patient/documents"
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1730] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#112246]"
          >
            <Upload className="h-4 w-4 text-teal-400" />
            Upload Report
          </Link>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Link key={s.label} to={s.to} className="clinical-card clinical-card-hover p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">{s.label}</p>
                  <p className="mt-2 font-display text-3xl font-bold text-[#0B1730] tabular-nums">
                    {s.value}
                  </p>
                </div>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${s.accent}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-500">{s.hint}</p>
            </Link>
          );
        })}
      </div>

      {/* Alert for pending conflicts */}
      {pendingConflicts.length > 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/90 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-semibold text-amber-950">
                {pendingConflicts.length} discrepancy(ies) detected across your records
              </p>
              <p className="text-xs text-amber-800">
                MEDTRACE never auto-resolves conflicting clinical values. Review side-by-side or
                share with your doctor for verification.
              </p>
            </div>
          </div>
          <Link
            to="/patient/timeline"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            Review Conflicts
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      )}

      {/* Trend Chart + Recent Documents */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TrendChart facts={facts} />
        </div>

        <div className="clinical-card flex flex-col p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#0B1730]">Recent Reports</h3>
            <Link
              to="/patient/documents"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              View all →
            </Link>
          </div>
          <div className="space-y-3 flex-1">
            {docs.slice(0, 4).map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-teal-300 hover:bg-white"
              >
                <div className="min-w-0">
                  <Link
                    to={`/patient/documents/${doc.id}`}
                    className="block truncate text-sm font-semibold text-[#0B1730] hover:text-teal-700"
                  >
                    {doc.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {categoryLabel(doc.category)} · {formatDate(doc.report_date)} · Uploaded by{' '}
                    <span className="font-medium capitalize">{doc.uploaded_by_role}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                      doc.processing_status
                    )}`}
                  >
                    {humanizeStatus(doc.processing_status)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(doc)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-teal-300 hover:text-teal-800"
                  >
                    View
                  </button>
                </div>
              </div>
            ))}
            {docs.length === 0 && (
              <p className="py-10 text-center text-xs text-slate-500">
                No medical reports uploaded yet.
              </p>
            )}
          </div>
        </div>
      </div>

      <DocumentViewerModal document={previewDoc} onClose={() => setPreviewDoc(null)} />
    </PageTransition>
  );
};
