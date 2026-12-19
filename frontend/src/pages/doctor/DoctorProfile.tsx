import React, { useState } from 'react';
import { CheckCircle2, Save } from 'lucide-react';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';

export const DoctorProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const dp = user?.doctor_profile;

  const [specialization, setSpecialization] = useState(dp?.specialization || '');
  const [location, setLocation] = useState(dp?.location || '');
  const [clinicName, setClinicName] = useState(dp?.clinic_name || '');
  const [licenseRef, setLicenseRef] = useState(dp?.license_reference || '');
  const [bio, setBio] = useState(dp?.bio || '');
  const [feeLabel, setFeeLabel] = useState(dp?.consultation_fee_label || '');
  const [yearsExp, setYearsExp] = useState(String(dp?.years_experience ?? ''));
  const [acceptsNew, setAcceptsNew] = useState(dp?.accepts_new_patients ?? true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaved(false);
    try {
      await apiRequest('/doctors/me/profile', {
        method: 'PUT',
        body: {
          specialization,
          location,
          clinic_name: clinicName || null,
          license_reference: licenseRef || null,
          bio: bio || null,
          consultation_fee_label: feeLabel || null,
          years_experience: yearsExp ? Number(yearsExp) : null,
          accepts_new_patients: acceptsNew,
        },
      });
      await refreshUser();
      setSaved(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Directory Listing
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">My Doctor Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Keep your specialization, clinic, and availability accurate for patient search.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        Verification Status: <strong className="text-[#0B1730]">Pending — post-hackathon roadmap.</strong>{' '}
        MEDTRACE does not show fake verification badges during the hackathon MVP.
      </div>

      {saved && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
          <CheckCircle2 className="h-4 w-4 text-teal-600" />
          Profile updated successfully.
        </div>
      )}

      <form onSubmit={handleSave} className="clinical-card max-w-2xl p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Specialization
            </label>
            <input
              required
              type="text"
              value={specialization}
              onChange={(e) => setSpecialization(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Location</label>
            <input
              required
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Clinic / Hospital
            </label>
            <input
              type="text"
              value={clinicName}
              onChange={(e) => setClinicName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              License Reference (Unverified)
            </label>
            <input
              type="text"
              value={licenseRef}
              onChange={(e) => setLicenseRef(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Years Experience
            </label>
            <input
              type="number"
              min={0}
              value={yearsExp}
              onChange={(e) => setYearsExp(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Consultation Fee Label
            </label>
            <input
              type="text"
              value={feeLabel}
              onChange={(e) => setFeeLabel(e.target.value)}
              placeholder="e.g., ₹800"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Short Bio</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={acceptsNew}
            onChange={(e) => setAcceptsNew(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
          />
          Currently accepting new patient appointments
        </label>

        <div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0B1730] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#112246] disabled:opacity-50"
          >
            <Save className="h-4 w-4 text-teal-400" />
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </PageTransition>
  );
};
