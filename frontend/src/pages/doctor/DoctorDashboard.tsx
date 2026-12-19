import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calendar, FileText, Upload, Users } from 'lucide-react';
import { PageTransition, DashboardSkeleton } from '../../components/ui/MotionPrimitives';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { Appointment, MedicalConflict } from '../../lib/types';
import { formatDate, humanizeStatus, statusBadgeClass } from '../../lib/utils';

interface AuthorisedPatientSummary {
  patient_id: string;
  full_name: string;
  email: string;
  blood_group?: string | null;
  access_scope: string;
  accessible_documents_count: number;
  pending_conflicts_count: number;
}

export const DoctorDashboard: React.FC = () => {
  const { user } = useAuth();
  const [patients, setPatients] = useState<AuthorisedPatientSummary[]>([]);
  const [conflicts, setConflicts] = useState<MedicalConflict[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const [p, c, a] = await Promise.all([
          apiRequest<AuthorisedPatientSummary[]>('/doctors/me/patients'),
          apiRequest<MedicalConflict[]>('/conflicts'),
          apiRequest<Appointment[]>('/appointments'),
        ]);
        setPatients(p);
        setConflicts(c);
        setAppointments(a);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  if (loading) return <DashboardSkeleton />;

  const pendingConflicts = conflicts.filter((c) => c.review_status === 'pending_review');
  const requestedAppts = appointments.filter((a) => a.status === 'requested');

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
            Clinician Workspace
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730] sm:text-3xl">
            {user?.full_name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {user?.doctor_profile?.specialization || 'Physician'} ·{' '}
            {user?.doctor_profile?.location || 'Location unset'} · Verification deferred
            (post-hackathon)
          </p>
        </div>
        <Link
          to="/doctor/upload"
          className="inline-flex items-center gap-2 rounded-xl bg-[#0B1730] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#112246]"
        >
          <Upload className="h-4 w-4 text-teal-400" />
          Upload Patient Report
        </Link>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Authorised Patients',
            value: patients.length,
            icon: Users,
            to: '/doctor/patients',
            accent: 'bg-slate-100 text-[#0B1730]',
          },
          {
            label: 'Accessible Reports',
            value: patients.reduce((sum, p) => sum + p.accessible_documents_count, 0),
            icon: FileText,
            to: '/doctor/patients',
            accent: 'bg-teal-50 text-teal-700',
          },
          {
            label: 'Pending Conflicts',
            value: pendingConflicts.length,
            icon: AlertTriangle,
            to: '/doctor/conflicts',
            accent: pendingConflicts.length ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600',
          },
          {
            label: 'Appointment Requests',
            value: requestedAppts.length,
            icon: Calendar,
            to: '/doctor/appointments',
            accent: 'bg-cyan-50 text-cyan-700',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.label} to={card.to} className="clinical-card clinical-card-hover p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <p className="mt-2 font-display text-3xl font-bold text-[#0B1730] tabular-nums">
                    {card.value}
                  </p>
                </div>
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${card.accent}`}>
                  <Icon className="h-5 w-5" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Authorised Patients list */}
        <div className="clinical-card p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#0B1730]">
              Authorised Patient Records
            </h2>
            <Link
              to="/doctor/patients"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Manage all →
            </Link>
          </div>
          {patients.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              No patients have granted you access yet. Patients control access via their Consent &
              Sharing portal.
            </p>
          ) : (
            <div className="space-y-3">
              {patients.map((p) => (
                <Link
                  key={p.patient_id}
                  to={`/doctor/patients/${p.patient_id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-teal-300 hover:bg-white"
                >
                  <div>
                    <p className="font-display text-sm font-semibold text-[#0B1730]">
                      {p.full_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {p.email} · {p.accessible_documents_count} report(s) · Scope:{' '}
                      {p.access_scope === 'all_reports' ? 'Full Access' : 'Selected Reports'}
                    </p>
                  </div>
                  {p.pending_conflicts_count > 0 && (
                    <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      {p.pending_conflicts_count} conflict(s)
                    </span>
                  )}
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Recent Appointment Requests */}
        <div className="clinical-card p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-[#0B1730]">
              Recent Appointments
            </h2>
            <Link
              to="/doctor/appointments"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              View all →
            </Link>
          </div>
          <div className="space-y-3">
            {appointments.slice(0, 4).map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0B1730]">{a.patient_name}</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                      a.status
                    )}`}
                  >
                    {humanizeStatus(a.status)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {formatDate(a.requested_date)} · {a.time_slot}
                </p>
                <p className="mt-1 truncate text-xs text-slate-600">{a.reason}</p>
              </div>
            ))}
            {appointments.length === 0 && (
              <p className="py-8 text-center text-xs text-slate-500">No appointment requests yet.</p>
            )}
          </div>
        </div>
      </div>
    </PageTransition>
  );
};
