import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, FileText, Stethoscope, Users } from 'lucide-react';
import { PageTransition, DashboardSkeleton } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';

interface AdminStats {
  total_patients: number;
  total_doctors: number;
  total_documents: number;
  pending_conflicts: number;
  active_consents: number;
  total_appointments: number;
}

export const AdminDashboard: React.FC = () => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await apiRequest<AdminStats>('/admin/stats');
        setStats(data);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  if (loading || !stats) return <DashboardSkeleton />;

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Platform Administration
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">Admin Dashboard</h1>
        <p className="mt-1 text-sm text-slate-600">
          Oversee registered patients, doctor profiles, and system-wide record counts. Doctor
          verification remains postponed until after the hackathon.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Registered Patients', value: stats.total_patients, icon: Users, to: '/admin/users' },
          { label: 'Registered Doctors', value: stats.total_doctors, icon: Stethoscope, to: '/admin/doctors' },
          { label: 'Uploaded Documents', value: stats.total_documents, icon: FileText, to: '/admin/users' },
          { label: 'Pending Conflicts', value: stats.pending_conflicts, icon: AlertTriangle, to: '/admin/users' },
        ].map((c) => {
          const Icon = c.icon;
          return (
            <Link key={c.label} to={c.to} className="clinical-card clinical-card-hover p-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs font-medium text-slate-500">{c.label}</p>
                  <p className="mt-2 font-display text-3xl font-bold text-[#0B1730] tabular-nums">
                    {c.value}
                  </p>
                </div>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-[#0B1730]">
                  <Icon className="h-5 w-5" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="clinical-card p-6">
          <h2 className="font-display text-base font-semibold text-[#0B1730]">Consent & Activity</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-600">Active Doctor-Patient Consents</dt>
              <dd className="font-mono font-semibold text-[#0B1730]">{stats.active_consents}</dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <dt className="text-slate-600">Total Appointments</dt>
              <dd className="font-mono font-semibold text-[#0B1730]">{stats.total_appointments}</dd>
            </div>
          </dl>
        </div>

        <div className="clinical-card p-6">
          <h2 className="font-display text-base font-semibold text-[#0B1730]">Quick Navigation</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              to="/admin/users"
              className="rounded-xl bg-[#0B1730] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#112246]"
            >
              View Patients & Users
            </Link>
            <Link
              to="/admin/doctors"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-[#0B1730] hover:border-teal-300"
            >
              Manage Doctor Profiles
            </Link>
          </div>
        </div>
      </div>
    </PageTransition>
  );
};
