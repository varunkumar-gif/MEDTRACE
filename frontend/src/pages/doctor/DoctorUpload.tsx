import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { DocumentUploader } from '../../components/shared/DocumentUploader';
import { apiRequest } from '../../lib/api';

interface PatientOption {
  patient_id: string;
  full_name: string;
  email: string;
  access_scope: string;
}

export const DoctorUpload: React.FC = () => {
  const navigate = useNavigate();
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await apiRequest<PatientOption[]>('/doctors/me/patients');
        setPatients(data);
        if (data.length > 0) setSelectedId(data[0].patient_id);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  const selectedPatient = patients.find((p) => p.patient_id === selectedId);

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Doctor Document Upload
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">
          Upload Report for Patient
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload lab panels, consultation notes, discharge summaries, or imaging files directly to
          an authorised patient record. Uploader identity and original binary file are permanently
          preserved.
        </p>
      </div>

      {loading ? (
        <SkeletonBlock className="h-64 w-full rounded-2xl" />
      ) : patients.length === 0 ? (
        <div className="clinical-card p-10 text-center text-sm text-slate-500">
          You have no authorised patients to upload reports for yet. Once a patient grants consent,
          they will appear here.
        </div>
      ) : (
        <div className="clinical-card p-5 sm:p-6 space-y-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Select Authorised Patient
            </label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="w-full max-w-md rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
            >
              {patients.map((p) => (
                <option key={p.patient_id} value={p.patient_id}>
                  {p.full_name} ({p.email}) — {p.access_scope === 'all_reports' ? 'Full Access' : 'Selected'}
                </option>
              ))}
            </select>
          </div>

          {selectedPatient && (
            <DocumentUploader
              patientId={selectedPatient.patient_id}
              patientName={selectedPatient.full_name}
              onUploaded={(doc) => {
                window.setTimeout(() => navigate(`/doctor/documents/${doc.id}`), 700);
              }}
            />
          )}
        </div>
      )}
    </PageTransition>
  );
};
