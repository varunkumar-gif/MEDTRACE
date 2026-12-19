import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, FileText, ShieldCheck, Users } from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { formatDate } from '../../lib/utils';

interface AuthorisedPatient {
  patient_id: string;
  full_name: string;
  email: string;
  date_of_birth?: string | null;
  sex?: string | null;
  blood_group?: string | null;
  location?: string | null;
  access_scope: string;
  granted_at: string;
  accessible_documents_count: number;
  facts_count: number;
  pending_conflicts_count: number;
}

export const DoctorPatients: React.FC = () => {
  const [patients, setPatients] = useState<AuthorisedPatient[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await apiRequest<AuthorisedPatient[]>('/doctors/me/patients');
        setPatients(data);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Consent-Gated Records
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Authorised Patients
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Only patients with an active consent grant appear here. Access is enforced strictly by
          the backend API.
        </p>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <SkeletonBlock key={i} className="h-32 w-full rounded-2xl" />
          ))}
        </div>
      ) : patients.length === 0 ? (
        <div className="clinical-card p-12 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">No authorised patients yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Ask the patient to grant consent via their MEDTRACE Consent & Sharing page.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {patients.map((p) => (
            <div key={p.patient_id} className="clinical-card clinical-card-hover p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#0B1730]">{p.full_name}</h3>
                  <p className="text-xs text-slate-500">{p.email}</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[10px] font-semibold text-teal-800">
                  <ShieldCheck className="h-3 w-3" />
                  {p.access_scope === 'all_reports' ? 'Full Access' : 'Selected Reports'}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
                {p.blood_group && <span>Blood: <strong>{p.blood_group}</strong></span>}
                {p.sex && <span>Sex: {p.sex}</span>}
                {p.location && <span>{p.location}</span>}
                <span>Consent: {formatDate(p.granted_at)}</span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
                <div>
                  <p className="font-display text-lg font-bold text-[#0B1730] tabular-nums">
                    {p.accessible_documents_count}
                  </p>
                  <p className="text-[10px] text-slate-500">Reports</p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-teal-700 tabular-nums">
                    {p.facts_count}
                  </p>
                  <p className="text-[10px] text-slate-500">Facts</p>
                </div>
                <div>
                  <p
                    className={`font-display text-lg font-bold tabular-nums ${
                      p.pending_conflicts_count ? 'text-amber-600' : 'text-slate-600'
                    }`}
                  >
                    {p.pending_conflicts_count}
                  </p>
                  <p className="text-[10px] text-slate-500">Conflicts</p>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <Link
                  to={`/doctor/patients/${p.patient_id}`}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#112246]"
                >
                  <FileText className="h-3.5 w-3.5 text-teal-400" />
                  Open Record
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                {p.pending_conflicts_count > 0 && (
                  <Link
                    to={`/doctor/patients/${p.patient_id}?tab=conflicts`}
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-900"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Conflicts
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </PageTransition>
  );
};
