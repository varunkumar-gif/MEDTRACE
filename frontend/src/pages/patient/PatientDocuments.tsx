import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, FileText, MessageSquareQuote, Search, Trash2, User } from 'lucide-react';
import { PageTransition, ProcessingPulse, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { DocumentUploader } from '../../components/shared/DocumentUploader';
import { DocumentViewerModal } from '../../components/shared/DocumentViewerModal';
import { apiRequest } from '../../lib/api';
import { MedicalDocument } from '../../lib/types';
import {
  categoryLabel,
  classificationBadgeClass,
  formatDate,
  formatFileSize,
  humanizeStatus,
  statusBadgeClass,
} from '../../lib/utils';

export const PatientDocuments: React.FC = () => {
  const [docs, setDocs] = useState<MedicalDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'patient' | 'doctor'>('all');
  const [previewDoc, setPreviewDoc] = useState<MedicalDocument | null>(null);

  const load = async () => {
    try {
      const data = await apiRequest<MedicalDocument[]>('/documents');
      setDocs(data);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (doc: MedicalDocument) => {
    if (!window.confirm(`Remove "${doc.title}" from your document vault? This deletes the record and its extracted facts.`)) {
      return;
    }
    await apiRequest(`/documents/${doc.id}`, { method: 'DELETE' });
    setDocs((prev) => prev.filter((d) => d.id !== doc.id));
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = docs.filter((d) => {
    const matchesRole = roleFilter === 'all' || d.uploaded_by_role === roleFilter;
    const q = query.toLowerCase();
    const matchesQuery =
      !q ||
      d.title.toLowerCase().includes(q) ||
      d.original_filename.toLowerCase().includes(q) ||
      d.category.toLowerCase().includes(q);
    return matchesRole && matchesQuery;
  });

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Document Vault
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">My Medical Reports</h1>
        <p className="mt-1 text-sm text-slate-600">
          Upload PDFs or images of lab reports, prescriptions, and clinical notes. Original files
          and uploader provenance are permanently retained.
        </p>
      </div>

      {/* Upload Card */}
      <div className="clinical-card p-5 sm:p-6">
        <h2 className="mb-4 font-display text-base font-semibold text-[#0B1730]">
          Upload New Medical Report
        </h2>
        <DocumentUploader onUploaded={(doc) => setDocs((prev) => [doc, ...prev])} />
      </div>

      {/* Filter bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title, filename, or category..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
          />
        </div>
        <div className="flex gap-2">
          {(['all', 'patient', 'doctor'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold capitalize transition ${
                roleFilter === r
                  ? 'border-[#0B1730] bg-[#0B1730] text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {r === 'all' ? 'All Uploaders' : `By ${r}`}
            </button>
          ))}
        </div>
      </div>

      {/* Documents List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="h-24 w-full rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="clinical-card p-12 text-center">
          <FileText className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-semibold text-slate-700">No reports match your filter</p>
          <p className="mt-1 text-xs text-slate-500">Upload a PDF or image report above to begin.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((doc) => (
            <div
              key={doc.id}
              className="clinical-card clinical-card-hover flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B1730] text-teal-400">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/patient/documents/${doc.id}`}
                      className="truncate font-display text-base font-semibold text-[#0B1730] hover:text-teal-700"
                    >
                      {doc.title}
                    </Link>
                    {doc.document_classification && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${classificationBadgeClass(
                          doc.classification_status
                        )}`}
                      >
                        {categoryLabel(doc.document_classification)}
                      </span>
                    )}
                    {doc.processing_status === 'processing' ? (
                      <ProcessingPulse />
                    ) : (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadgeClass(
                          doc.processing_status
                        )}`}
                      >
                        {humanizeStatus(doc.processing_status)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span>{categoryLabel(doc.category)}</span>
                    <span>· {formatDate(doc.report_date)}</span>
                    <span>· {formatFileSize(doc.file_size_bytes)}</span>
                    <span>· {doc.page_count} page(s)</span>
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">
                      <User className="h-3 w-3 text-teal-600" />
                      Uploaded by {doc.uploaded_by_name || doc.uploaded_by_role} ({doc.uploaded_by_role})
                    </span>
                  </div>
                  <p
                    className={`mt-1 text-xs font-medium ${
                      doc.classification_status === 'non_medical'
                        ? 'text-rose-700'
                        : doc.classification_status === 'uncertain'
                        ? 'text-amber-700'
                        : 'text-teal-700'
                    }`}
                  >
                    {doc.classification_status === 'non_medical'
                      ? `Excluded from clinical timeline · ${doc.processing_engine}`
                      : doc.classification_status === 'uncertain'
                      ? `Human confirmation needed · ${doc.processing_engine}`
                      : `${doc.facts_count} extracted fact(s) · Engine: ${doc.processing_engine}`}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewDoc(doc)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1730] hover:border-teal-300"
                >
                  <Eye className="h-3.5 w-3.5 text-teal-600" />
                  Original
                </button>
                <Link
                  to={`/patient/documents/${doc.id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#112246]"
                >
                  <MessageSquareQuote className="h-3.5 w-3.5 text-teal-400" />
                  Explain & Q&A
                </Link>
                <button
                  type="button"
                  onClick={() => handleDelete(doc)}
                  title="Remove document"
                  className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <DocumentViewerModal document={previewDoc} onClose={() => setPreviewDoc(null)} />
    </PageTransition>
  );
};
