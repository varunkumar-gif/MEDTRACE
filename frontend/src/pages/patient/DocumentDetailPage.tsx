import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  FileText,
  Hash,
  Loader2,
  MessageSquareQuote,
  Quote,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { PageTransition, SkeletonBlock } from '../../components/ui/MotionPrimitives';
import { DocumentViewerModal } from '../../components/shared/DocumentViewerModal';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/api';
import { DocumentQAItem, MedicalDocument, MedicalFact } from '../../lib/types';
import {
  categoryLabel,
  classificationBadgeClass,
  formatDate,
  formatDateTime,
  formatFileSize,
  humanizeStatus,
  statusBadgeClass,
} from '../../lib/utils';

export const DocumentDetailPage: React.FC = () => {
  const { documentId } = useParams<{ documentId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [doc, setDoc] = useState<MedicalDocument | null>(null);
  const [facts, setFacts] = useState<MedicalFact[]>([]);
  const [qaHistory, setQaHistory] = useState<DocumentQAItem[]>([]);
  const [explanation, setExplanation] = useState<{
    explanation: string;
    engine_used: string;
    disclaimer: string;
    language?: string;
    is_translation?: boolean;
  } | null>(null);
  const [language, setLanguage] = useState('English');
  const [diffResult, setDiffResult] = useState<any | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const [loading, setLoading] = useState(true);
  const [explaining, setExplaining] = useState(false);
  const [reprocessing, setReprocessing] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [viewerOpen, setViewerOpen] = useState(false);
  const [highlightPage, setHighlightPage] = useState<number | null>(null);

  const loadAll = async () => {
    if (!documentId) return;
    setError(null);
    try {
      const [d, f, q] = await Promise.all([
        apiRequest<MedicalDocument>(`/documents/${documentId}`),
        apiRequest<MedicalFact[]>(`/documents/${documentId}/facts`),
        apiRequest<DocumentQAItem[]>(`/documents/${documentId}/qa`),
      ]);
      setDoc(d);
      setFacts(f);
      setQaHistory(q);
    } catch (err: any) {
      setError(err?.message || 'Unable to load document details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, [documentId]);

  const handleExplain = async () => {
    if (!documentId) return;
    setExplaining(true);
    setError(null);
    try {
      if (language !== 'English') {
        const res = await apiRequest<{
          explanation: string;
          engine_used: string;
          disclaimer: string;
          language: string;
          is_translation: boolean;
        }>(`/documents/${documentId}/explain-translated`, {
          method: 'POST',
          body: { language },
        });
        setExplanation(res);
      } else {
        const res = await apiRequest<{
          explanation: string;
          engine_used: string;
          disclaimer: string;
        }>(`/documents/${documentId}/explain`, { method: 'POST' });
        setExplanation({ ...res, language: 'English', is_translation: false });
      }
    } catch (err: any) {
      setError(err?.message || 'Could not generate explanation.');
    } finally {
      setExplaining(false);
    }
  };

  const handleCompareDiff = async () => {
    if (!documentId) return;
    setLoadingDiff(true);
    setError(null);
    try {
      const res = await apiRequest<any>(`/documents/${documentId}/diff`);
      setDiffResult(res);
    } catch (err: any) {
      setError(err?.message || 'Could not compare report against previous records.');
    } finally {
      setLoadingDiff(false);
    }
  };

  const handleReprocess = async () => {
    if (!documentId) return;
    setReprocessing(true);
    setError(null);
    try {
      await apiRequest(`/documents/${documentId}/process`, { method: 'POST' });
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Re-processing failed.');
    } finally {
      setReprocessing(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!documentId || !question.trim()) return;
    setAsking(true);
    setError(null);
    try {
      const res = await apiRequest<DocumentQAItem>(`/documents/${documentId}/ask`, {
        method: 'POST',
        body: { question: question.trim() },
      });
      setQaHistory((prev) => [res, ...prev]);
      setQuestion('');
    } catch (err: any) {
      setError(err?.message || 'Failed to answer question.');
    } finally {
      setAsking(false);
    }
  };

  const handleConfirmClassification = async (confirmedAsMedical: boolean) => {
    if (!documentId) return;
    setError(null);
    try {
      const updated = await apiRequest<MedicalDocument>(
        `/documents/${documentId}/confirm-classification`,
        {
          method: 'POST',
          body: { confirmed_as_medical: confirmedAsMedical },
        }
      );
      setDoc(updated);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Could not update document classification.');
    }
  };

  const handleDeleteDocument = async () => {
    if (!doc) return;
    if (!window.confirm(`Remove "${doc.title}"? This deletes the file and any extracted facts.`)) {
      return;
    }
    try {
      await apiRequest(`/documents/${doc.id}`, { method: 'DELETE' });
      navigate(backLink);
    } catch (err: any) {
      setError(err?.message || 'Could not remove this document.');
    }
  };

  const backLink = user?.role === 'doctor' ? '/doctor/patients' : '/patient/documents';

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-8 w-64" />
        <SkeletonBlock className="h-44 w-full rounded-2xl" />
        <SkeletonBlock className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="clinical-card p-10 text-center">
        <p className="text-sm font-semibold text-rose-700">{error || 'Document not found.'}</p>
        <Link to={backLink} className="mt-4 inline-block text-xs font-semibold text-teal-700 underline">
          Go back
        </Link>
      </div>
    );
  }

  return (
    <PageTransition className="space-y-6">
      <Link
        to={backLink}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0B1730]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to records
      </Link>

      {/* Header card */}
      <div className="clinical-card p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                {categoryLabel(doc.category)}
              </span>
              {doc.document_classification && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${classificationBadgeClass(
                    doc.classification_status
                  )}`}
                >
                  {categoryLabel(doc.document_classification)}
                </span>
              )}
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusBadgeClass(
                  doc.processing_status
                )}`}
              >
                {humanizeStatus(doc.processing_status)}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  doc.processing_engine.includes('fallback') || doc.processing_engine.includes('no GEMINI')
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-teal-200 bg-teal-50 text-teal-800'
                }`}
              >
                Engine: {doc.processing_engine}
              </span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#0B1730]">{doc.title}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
              <span>Original file: <strong className="text-[#0B1730]">{doc.original_filename}</strong></span>
              <span>{formatFileSize(doc.file_size_bytes)} · {doc.page_count} page(s)</span>
              <span>Report date: {formatDate(doc.report_date)}</span>
              <span className="inline-flex items-center gap-1">
                <User className="h-3.5 w-3.5 text-teal-600" />
                Uploaded by <strong className="text-[#0B1730]">{doc.uploaded_by_name}</strong> ({doc.uploaded_by_role})
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                <Hash className="h-3 w-3" />
                {doc.sha256_hash.slice(0, 16)}…
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setHighlightPage(null);
                setViewerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#0B1730] hover:border-teal-300"
            >
              <Eye className="h-4 w-4 text-teal-600" />
              View Original File
            </button>
            <button
              type="button"
              disabled={reprocessing}
              onClick={handleReprocess}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${reprocessing ? 'animate-spin' : ''}`} />
              Re-Extract
            </button>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              aria-label="Explanation language"
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-[#0B1730]"
            >
              {['English', 'Hindi', 'Telugu', 'Tamil', 'Spanish', 'French'].map((lang) => (
                <option key={lang} value={lang}>{lang}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={explaining}
              onClick={handleExplain}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112246] disabled:opacity-50"
            >
              {explaining ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-teal-400" />
              )}
              Explain ({language})
            </button>
            <button
              type="button"
              disabled={loadingDiff}
              onClick={handleCompareDiff}
              className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
            >
              {loadingDiff ? 'Comparing...' : 'Compare Changes'}
            </button>
            <button
              type="button"
              onClick={handleDeleteDocument}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove
            </button>
          </div>
        </div>

        {/* Feature 4: Duplicate Report Warning Banner */}
        {(doc.duplicate_status === 'exact_duplicate' || doc.duplicate_status === 'near_duplicate') && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">
                {doc.duplicate_status === 'exact_duplicate'
                  ? 'Exact Duplicate Report Detected (SHA-256 Match)'
                  : `Potential Near-Duplicate Report (${Math.round((doc.duplicate_score || 0) * 100)}% content match)`}
              </p>
              <p className="mt-0.5 text-amber-800">
                Original file is preserved safely for your review and is excluded from contaminating the clinical timeline (exact duplicates).
              </p>
            </div>
          </div>
        )}

        {/* Non-medical / Uncertain classification warning banner */}
        {doc.classification_status === 'non_medical' && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              <div>
                <p className="text-sm font-semibold text-rose-900">
                  Unsupported — Classified as Non-Medical Document
                </p>
                <p className="mt-0.5 text-xs text-rose-800">
                  {doc.classification_reason || 'No clinical record markers were detected.'} No
                  medical facts were extracted and this file is excluded from the patient&apos;s
                  clinical timeline.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => handleConfirmClassification(true)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Actually Medical
              </button>
              <button
                type="button"
                onClick={handleDeleteDocument}
                className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
              >
                Remove File
              </button>
            </div>
          </div>
        )}

        {doc.classification_status === 'uncertain' && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="text-sm font-semibold text-amber-950">
                  Human Confirmation Needed — Uncertain / Unreadable Document
                </p>
                <p className="mt-0.5 text-xs text-amber-800">
                  {doc.classification_reason ||
                    'MEDTRACE could not confidently classify this document. Please inspect the original file and confirm.'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => handleConfirmClassification(true)}
                className="rounded-lg bg-[#0B1730] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#112246]"
              >
                Confirm Medical
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClassification(false)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Mark Non-Medical
              </button>
            </div>
          </div>
        )}

        {doc.summary_text && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 text-sm leading-relaxed text-slate-700">
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Document Summary
            </span>
            {doc.summary_text}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Simple / Translated Explanation Panel */}
      {explanation && (
        <div className="clinical-card border-l-4 border-l-teal-500 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 font-display text-base font-semibold text-[#0B1730]">
              <Sparkles className="h-4 w-4 text-teal-600" />
              {explanation.is_translation
                ? `Translated Explanation (${explanation.language}) — Separate From Original Report`
                : 'Plain-Language Evidence Explanation'}
            </h2>
            <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${explanation.engine_used.includes('fallback') || explanation.engine_used.includes('no GEMINI') ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-teal-200 bg-teal-50 text-teal-800'}`}>
              Engine: {explanation.engine_used}
            </span>
          </div>
          <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {explanation.explanation}
          </div>
          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldAlert className="h-3.5 w-3.5 text-teal-600" />
            {explanation.disclaimer}
          </p>
        </div>
      )}

      {/* Feature 1: Report Difference Highlighter Panel */}
      {diffResult && (
        <div className="clinical-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-[#0B1730]">
              Report Difference Highlighter
            </h2>
            {diffResult.has_comparison && (
              <span className="text-xs text-slate-500">
                Comparing <strong>{diffResult.baseline_document.title}</strong> → <strong>{diffResult.target_document.title}</strong>
              </span>
            )}
          </div>
          {!diffResult.has_comparison ? (
            <p className="text-xs text-slate-500">{diffResult.message}</p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-2">
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                  Changed: {diffResult.counts.changed}
                </span>
                <span className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 font-semibold text-teal-800">
                  Newly Added: {diffResult.counts.newly_added}
                </span>
                <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-800">
                  Missing vs Prior: {diffResult.counts.missing}
                </span>
                <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-semibold text-slate-700">
                  Unchanged: {diffResult.counts.unchanged}
                </span>
              </div>
              {diffResult.changed.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-[11px] text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Metric</th>
                        <th className="px-3 py-2">Previous Report</th>
                        <th className="px-3 py-2">Current Report</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {diffResult.changed.map((row: any) => (
                        <tr key={row.metric_name}>
                          <td className="px-3 py-2 font-semibold text-[#0B1730]">{row.metric_name}</td>
                          <td className="px-3 py-2 text-slate-600">{row.old.value_text} {row.old.unit || ''} (p. {row.old.source_page})</td>
                          <td className="px-3 py-2 font-semibold text-amber-800">{row.new.value_text} {row.new.unit || ''} (p. {row.new.source_page})</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {diffResult.newly_added.length > 0 && (
                <p className="text-teal-800">
                  <strong>Newly added:</strong> {diffResult.newly_added.map((x: any) => `${x.metric_name} (${x.new.value_text} ${x.new.unit || ''})`).join(', ')}
                </p>
              )}
              {diffResult.missing.length > 0 && (
                <p className="text-rose-700">
                  <strong>Not present in newer report:</strong> {diffResult.missing.map((x: any) => x.metric_name).join(', ')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Extracted Medical Facts */}
        <div className="clinical-card p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1730]">
                Extracted Medical Facts ({facts.length})
              </h2>
              <p className="text-xs text-slate-500">
                Validated structured facts with exact source quotes and page numbers
              </p>
            </div>
          </div>

          {facts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
              No structured facts were extracted yet. If this is a scanned image, connect a Gemini
              API key in backend `.env` for multimodal extraction.
            </div>
          ) : (
            <div className="space-y-3">
              {facts.map((fact) => (
                <div
                  key={fact.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0B1730]">
                          {fact.metric_name}
                        </span>
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 border border-slate-200">
                          {categoryLabel(fact.category)}
                        </span>
                        <span
                          className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            fact.evidence_label === 'Verified Against Source Text'
                              ? 'border-teal-200 bg-teal-50 text-teal-800'
                              : fact.evidence_label === 'Partially Verified'
                              ? 'border-cyan-200 bg-cyan-50 text-cyan-800'
                              : fact.evidence_label === 'Missing Information'
                              ? 'border-rose-200 bg-rose-50 text-rose-700'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {fact.evidence_label || (fact.quote_verified ? 'Verified Against Source Text' : 'Unclear')}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-baseline gap-2">
                        <span className="font-display text-lg font-bold text-[#0B1730] tabular-nums">
                          {fact.value_text}
                        </span>
                        {fact.unit && <span className="text-xs text-slate-600">{fact.unit}</span>}
                        {fact.reference_range_text && (
                          <span className="text-xs text-slate-500">
                            (Printed ref: {fact.reference_range_text})
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setHighlightPage(fact.source_page);
                        setViewerOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      <FileText className="h-3 w-3" />
                      Page {fact.source_page}
                    </button>
                  </div>

                  <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
                    <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                    <span className="font-mono text-[11px] leading-relaxed text-slate-700">
                      {fact.source_quote}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Ask Questions about this report */}
        <div className="clinical-card flex flex-col p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4">
            <h2 className="inline-flex items-center gap-2 font-display text-base font-semibold text-[#0B1730]">
              <MessageSquareQuote className="h-4 w-4 text-teal-600" />
              Ask About This Report
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Answers are restricted to evidence found inside this document. No diagnosis or
              treatment advice.
            </p>
          </div>

          <form onSubmit={handleAsk} className="flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., What was my HbA1c value and reference range?"
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-[#0B1730] focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="inline-flex items-center justify-center rounded-xl bg-[#0B1730] px-4 text-white transition hover:bg-[#112246] disabled:opacity-50"
              aria-label="Ask question"
            >
              {asking ? (
                <Loader2 className="h-4 w-4 animate-spin text-teal-400" />
              ) : (
                <Send className="h-4 w-4 text-teal-400" />
              )}
            </button>
          </form>

          {/* Suggested quick questions */}
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[
              'Summarize the key lab results',
              'What medications are listed?',
              'Are any values flagged high or low in the report?',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setQuestion(q)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-medium text-slate-600 hover:border-teal-300 hover:text-teal-800"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="mt-5 flex-1 space-y-3 overflow-y-auto max-h-[460px] pr-1">
            {qaHistory.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Ask a question above to inspect cited evidence from this document.
              </p>
            ) : (
              qaHistory.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
                >
                  <p className="text-xs font-semibold text-[#0B1730]">{item.question}</p>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                    {item.answer}
                  </p>
                  {item.citations && item.citations.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {item.citations.map((c, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setHighlightPage(c.page);
                            setViewerOpen(true);
                          }}
                          className="rounded border border-teal-200 bg-white px-2 py-0.5 font-mono text-[10px] text-teal-800 hover:bg-teal-50"
                        >
                          p. {c.page}
                          {c.label ? ` · ${c.label}` : ''}
                        </button>
                      ))}
                    </div>
                  )}
                  <p
                    className={`text-[10px] font-medium ${
                      item.engine_used.includes('fallback') || item.engine_used.includes('no GEMINI')
                        ? 'text-amber-700'
                        : 'text-teal-700'
                    }`}
                  >
                    {item.engine_used} · {formatDateTime(item.created_at)}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <DocumentViewerModal
        document={viewerOpen ? doc : null}
        highlightPage={highlightPage}
        onClose={() => setViewerOpen(false)}
      />
    </PageTransition>
  );
};
