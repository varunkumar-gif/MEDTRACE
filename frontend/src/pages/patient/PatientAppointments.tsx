import React, { useEffect, useState } from 'react';
import { Calendar, Clock, MapPin } from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { Appointment } from '../../lib/types';
import { formatDate, humanizeStatus, statusBadgeClass } from '../../lib/utils';

export const PatientAppointments: React.FC = () => {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    try {
      const data = await apiRequest<Appointment[]>('/appointments');
      setAppointments(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const cancel = async (id: string) => {
    await apiRequest(`/appointments/${id}`, {
      method: 'PATCH',
      body: { status: 'cancelled' },
    });
    await load();
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Scheduling
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">My Appointments</h1>
        <p className="mt-1 text-sm text-slate-600">
          Track appointment requests and clinician responses.
        </p>
      </div>

      {loading ? (
        <SkeletonBlock className="h-44 w-full rounded-2xl" />
      ) : appointments.length === 0 ? (
        <div className="clinical-card p-10 text-center text-sm text-slate-500">
          No appointment requests yet. Visit Find Doctors to request one.
        </div>
      ) : (
        <div className="space-y-3">
          {appointments.map((a) => (
            <div
              key={a.id}
              className="clinical-card flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base font-semibold text-[#0B1730]">
                    {a.doctor_name}
                  </h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                      a.status
                    )}`}
                  >
                    {humanizeStatus(a.status)}
                  </span>
                </div>
                <p className="text-xs font-medium text-teal-700">{a.doctor_specialization}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatDate(a.requested_date)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {a.time_slot}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {a.doctor_location}
                  </span>
                </div>
                <p className="text-xs text-slate-600">Reason: {a.reason}</p>
                {a.doctor_notes && (
                  <p className="rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-700">
                    Doctor note: {a.doctor_notes}
                  </p>
                )}
              </div>

              {a.status === 'requested' && (
                <button
                  type="button"
                  onClick={() => cancel(a.id)}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  Cancel Request
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </PageTransition>
  );
};
