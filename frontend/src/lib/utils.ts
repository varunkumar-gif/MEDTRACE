export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function cn(...classes: Array<string | undefined | null | false>): string {
  return classes.filter(Boolean).join(' ');
}

export function categoryLabel(cat: string): string {
  const map: Record<string, string> = {
    lab_result: 'Lab Result',
    vital: 'Vital Sign',
    medication: 'Medication',
    condition: 'Condition',
    allergy: 'Allergy',
    procedure: 'Procedure',
    observation: 'Observation',
    imaging_finding: 'Imaging Finding',
    lab_report: 'Lab Report',
    prescription: 'Prescription',
    discharge_summary: 'Discharge Summary',
    imaging: 'Imaging Report',
    consultation: 'Consultation Note',
    consultation_note: 'Consultation Note',
    imaging_report: 'Imaging Report',
    medical_history: 'Medical History',
    other_medical: 'Other Medical Document',
    non_medical: 'Non-Medical Document',
    uncertain: 'Uncertain / Unreadable',
    other: 'Clinical Document',
  };
  return map[cat] || cat.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function classificationBadgeClass(status?: string | null): string {
  if (status === 'non_medical') return 'bg-rose-50 text-rose-800 border-rose-200';
  if (status === 'uncertain') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (status === 'medical') return 'bg-teal-50 text-teal-800 border-teal-200';
  return 'bg-slate-100 text-slate-600 border-slate-200';
}

export function severityBadgeClass(severity: string): string {
  if (severity === 'high') {
    return 'bg-rose-50 text-rose-700 border-rose-200';
  }
  if (severity === 'medium') {
    return 'bg-amber-50 text-amber-800 border-amber-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function statusBadgeClass(status: string): string {
  switch (status) {
    case 'processed':
    case 'active':
    case 'accepted':
    case 'completed':
    case 'resolved_by_clinician':
      return 'bg-teal-50 text-teal-800 border-teal-200';
    case 'processing':
    case 'requested':
    case 'pending_review':
    case 'pending':
    case 'acknowledged':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'failed':
    case 'revoked':
    case 'declined':
    case 'cancelled':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

export function humanizeStatus(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function initials(name?: string | null): string {
  if (!name) return 'MT';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
