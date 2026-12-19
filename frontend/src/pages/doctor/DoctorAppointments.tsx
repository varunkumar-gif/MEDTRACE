import React, { useEffect, useState } from 'react';
import { Calendar, Check, Clock, X } from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { Appointment } from '../../lib/types';
import { formatDate, humanizeStatus, statusBadgeClass } from '../../lib/utils';

export const DoctorAppointments: React.FC = () => {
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

  const updateStatus = async (id: string, status: 'accepted' | 'declined' | 'completed') => {
    const note =
      status === 'accepted'
        ? 'Confirmed by doctor.'
        : status === 'completed'
        ? 'Consultation completed.'
        : 'Unable to accommodate this slot.';
    await apiRequest(`/appointments/${id}`, {
      method: 'PATCH',
      body: { status, doctor_notes: note },
    });
    await load();
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Schedule Queue
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Appointment Requests
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Accept, decline, or complete patient appointment requests.
        </p>
      </div>

      {loading ? (
        <SkeletonBlock className="h-44 w-full rounded-2xl" />
      ) : appointments.length === 0 ? (
        <div className="clinical-card p-10 text-center text-sm text-slate-500">
          No appointment requests yet.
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
                    {a.patient_name}
                  </h3>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                      a.status
                    )}`}
                  >
                    {humanizeStatus(a.status)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-4 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatDate(a.requested_date)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    {a.time_slot}
                  </span>
                </div>
                <p className="text-xs text-slate-700">Reason: {a.reason}</p>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                {a.status === 'requested' && (
                  <>
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, 'accepted')}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#0B1730] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#112246]"
                    >
                      <Check className="h-3.5 w-3.5 text-teal-400" />
                      Accept
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, 'declined')}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline
                    </button>
                  </>
                )}
                {a.status === 'accepted' && (
                  <button
                    type="button"
                    onClick={() => updateStatus(a.id, 'completed')}
                    className="rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    Mark Completed
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </PageTransition>
  );
};
