import React, { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, MapPin, Search, Share2, Stethoscope } from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { Modal } from '../../components/ui/Modal';
import { apiRequest } from '../../lib/api';
import { DoctorDirectoryItem } from '../../lib/types';

export const PatientDoctors: React.FC = () => {
  const [doctors, setDoctors] = useState<DoctorDirectoryItem[]>([]);
  const [specialization, setSpecialization] = useState('');
  const [location, setLocation] = useState('');
  const [loading, setLoading] = useState(true);

  const [bookingDoctor, setBookingDoctor] = useState<DoctorDirectoryItem | null>(null);
  const [reqDate, setReqDate] = useState(
    new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10)
  );
  const [timeSlot, setTimeSlot] = useState('10:30 AM');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadDoctors = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (specialization.trim()) params.set('specialization', specialization.trim());
      if (location.trim()) params.set('location', location.trim());
      const qs = params.toString() ? `?${params.toString()}` : '';
      const data = await apiRequest<DoctorDirectoryItem[]>(`/doctors/search${qs}`);
      setDoctors(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDoctors();
  }, []);

  const handleRequestAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingDoctor) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest('/appointments', {
        method: 'POST',
        body: {
          doctor_id: bookingDoctor.id,
          requested_date: reqDate,
          time_slot: timeSlot,
          reason: reason.trim() || 'Follow-up consultation and report review',
        },
      });
      setFeedback(`Appointment request sent to ${bookingDoctor.full_name}.`);
      setBookingDoctor(null);
      setReason('');
    } catch (err: any) {
      setFeedback(err?.message || 'Unable to request appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickGrant = async (doc: DoctorDirectoryItem) => {
    setFeedback(null);
    try {
      await apiRequest('/sharing/consents', {
        method: 'POST',
        body: {
          doctor_id: doc.id,
          access_scope: 'all_reports',
          notes: 'Granted from doctor directory search',
        },
      });
      setFeedback(`Active consent granted to ${doc.full_name} for your medical records.`);
      void loadDoctors();
    } catch (err: any) {
      setFeedback(err?.message || 'Could not grant consent.');
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Doctor Directory
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">Find Doctors</h1>
        <p className="mt-1 text-sm text-slate-600">
          Search registered clinicians by specialization and location, request appointments, and
          grant consent to share records. Note: doctor verification is deferred until after the
          hackathon.
        </p>
      </div>

      {/* Search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadDoctors();
        }}
        className="clinical-card grid grid-cols-1 gap-3 p-4 sm:grid-cols-12"
      >
        <div className="relative sm:col-span-5">
          <Stethoscope className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={specialization}
            onChange={(e) => setSpecialization(e.target.value)}
            placeholder="Specialization (e.g., Cardiology, Endocrinology)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3 pl-10 text-sm text-[#0B1730] focus:border-teal-500 focus:bg-white focus:outline-none"
          />
        </div>
        <div className="relative sm:col-span-5">
          <MapPin className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="City or location (e.g., Bengaluru, Mumbai)"
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-3 pl-10 text-sm text-[#0B1730] focus:border-teal-500 focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B1730] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#112246] sm:col-span-2"
        >
          <Search className="h-4 w-4 text-teal-400" />
          Search
        </button>
      </form>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <SkeletonBlock key={i} className="h-48 w-full rounded-2xl" />
          ))}
        </div>
      ) : doctors.length === 0 ? (
        <div className="clinical-card p-10 text-center text-sm text-slate-500">
          No doctors matched your search criteria. Try clearing the filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {doctors.map((doc) => (
            <div key={doc.id} className="clinical-card clinical-card-hover flex flex-col p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#0B1730]">{doc.full_name}</h3>
                  <p className="text-sm font-medium text-teal-700">{doc.specialization}</p>
                </div>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[10px] font-medium text-slate-600">
                  Unverified (post-hackathon)
                </span>
              </div>

              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-teal-600" />
                  {doc.location}
                </span>
                {doc.clinic_name && <span>· {doc.clinic_name}</span>}
                {doc.years_experience ? <span>· {doc.years_experience} yrs exp</span> : null}
                {doc.consultation_fee_label && <span>· {doc.consultation_fee_label}</span>}
              </div>

              {doc.bio && (
                <p className="mt-3 text-xs leading-relaxed text-slate-600 flex-1">{doc.bio}</p>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setBookingDoctor(doc)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112246]"
                >
                  <Calendar className="h-3.5 w-3.5 text-teal-400" />
                  Request Appointment
                </button>
                {doc.has_active_access ? (
                  <span className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Access Granted
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleQuickGrant(doc)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1730] hover:border-teal-300"
                  >
                    <Share2 className="h-3.5 w-3.5 text-teal-600" />
                    Grant Consent
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Request appointment modal */}
      <Modal
        open={Boolean(bookingDoctor)}
        onClose={() => setBookingDoctor(null)}
        title={`Request Appointment with ${bookingDoctor?.full_name || ''}`}
        subtitle={`${bookingDoctor?.specialization || ''} · ${bookingDoctor?.location || ''}`}
        size="md"
      >
        <form onSubmit={handleRequestAppointment} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Preferred Date
              </label>
              <input
                required
                type="date"
                value={reqDate}
                onChange={(e) => setReqDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Time Slot</label>
              <select
                value={timeSlot}
                onChange={(e) => setTimeSlot(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
              >
                {['09:30 AM', '10:30 AM', '11:45 AM', '02:30 PM', '04:00 PM', '05:15 PM'].map(
                  (slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Reason for Visit
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Review recent metabolic panel and medication dosage discrepancy"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setBookingDoctor(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#0B1730] px-5 py-2 text-xs font-semibold text-white hover:bg-[#112246] disabled:opacity-50"
            >
              {submitting ? 'Sending...' : 'Send Request'}
            </button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};
