import React, { useEffect, useState } from 'react';
import { Edit2, Save } from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { Modal } from '../../components/ui/Modal';
import { apiRequest } from '../../lib/api';
import { DoctorDirectoryItem } from '../../lib/types';

export const AdminDoctors: React.FC = () => {
  const [doctors, setDoctors] = useState<DoctorDirectoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<DoctorDirectoryItem | null>(null);
  const [specialization, setSpecialization] = useState('');
  const [location, setLocation] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [acceptsNew, setAcceptsNew] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const data = await apiRequest<DoctorDirectoryItem[]>('/admin/doctors');
      setDoctors(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const openEdit = (d: DoctorDirectoryItem) => {
    setEditing(d);
    setSpecialization(d.specialization);
    setLocation(d.location);
    setClinicName(d.clinic_name || '');
    setAcceptsNew(d.accepts_new_patients);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await apiRequest(`/admin/doctors/${editing.id}`, {
        method: 'PUT',
        body: {
          specialization,
          location,
          clinic_name: clinicName || null,
          accepts_new_patients: acceptsNew,
        },
      });
      setEditing(null);
      await load();
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Doctor Management
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">Doctor Profiles</h1>
        <p className="mt-1 text-sm text-slate-600">
          Edit directory metadata and appointment availability. Formal license verification is
          intentionally deferred until after the hackathon—no fake verified badges are issued.
        </p>
      </div>

      {loading ? (
        <SkeletonBlock className="h-64 w-full rounded-2xl" />
      ) : (
        <div className="clinical-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Specialization</th>
                  <th className="px-4 py-3">Location & Clinic</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3">Accepting</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doctors.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0B1730]">{d.full_name}</p>
                      <p className="text-[11px] text-slate-500">{d.email}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-teal-800">{d.specialization}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {d.location}
                      {d.clinic_name ? ` · ${d.clinic_name}` : ''}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                        {d.verification_status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {d.accepts_new_patients ? (
                        <span className="text-teal-700 font-semibold">Yes</span>
                      ) : (
                        <span className="text-slate-400">Paused</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(d)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B1730] hover:border-teal-300"
                      >
                        <Edit2 className="h-3 w-3" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={`Edit ${editing?.full_name || ''}`}
        subtitle="Update directory metadata (verification stays post-hackathon)"
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Specialization</label>
            <input
              required
              type="text"
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Location</label>
            <input
              required
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Clinic Name</label>
            <input
              type="text"
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={acceptsNew}
              onChange={(e) => setAcceptsNew(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-600"
            />
            Accepting new patients
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112246]"
            >
              <Save className="h-3.5 w-3.5 text-teal-400" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </PageTransition>
  );
};
