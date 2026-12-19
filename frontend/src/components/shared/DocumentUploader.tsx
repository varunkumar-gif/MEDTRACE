import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Files,
  Image as ImageIcon,
  RefreshCw,
  UploadCloud,
  X,
} from 'lucide-react';
import { uploadDocumentWithProgress } from '../../lib/api';
import { MedicalDocument } from '../../lib/types';
import { cn, formatFileSize } from '../../lib/utils';

interface DocumentUploaderProps {
  patientId?: string;
  patientName?: string;
  onUploaded: (doc: MedicalDocument) => void;
  titlePlaceholder?: string;
}

const CATEGORIES = [
  { value: 'lab_report', label: 'Lab Report' },
  { value: 'prescription', label: 'Prescription' },
  { value: 'discharge_summary', label: 'Discharge Summary' },
  { value: 'imaging', label: 'Imaging Report' },
  { value: 'consultation', label: 'Consultation Note' },
  { value: 'other', label: 'Other Clinical Document' },
];

interface BatchItem {
  id: string;
  file: File;
  status: 'queued' | 'uploading' | 'success' | 'duplicate' | 'failed';
  progress: number;
  error?: string;
  document?: MedicalDocument;
}

function validateFile(candidate: File): string | null {
  const allowed = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(candidate.type) && !candidate.name.toLowerCase().endsWith('.pdf')) {
    return 'Unsupported format. Use PDF, PNG, JPEG, or WebP.';
  }
  if (candidate.size > 20 * 1024 * 1024) {
    return 'File exceeds the 20 MB upload limit.';
  }
  return null;
}

export const DocumentUploader: React.FC<DocumentUploaderProps> = ({
  patientId,
  patientName,
  onUploaded,
  titlePlaceholder = 'e.g., Comprehensive Metabolic Panel (Nov 2026)',
}) => {
  const [mode, setMode] = useState<'single' | 'batch'>('single');

  const singleInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('lab_report');
  const [reportDate, setReportDate] = useState(new Date().toISOString().slice(0, 10));
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const batchInputRef = useRef<HTMLInputElement | null>(null);
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [batchRunning, setBatchRunning] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const acceptSingleFile = (candidate: File) => {
    setError(null);
    setSuccessMsg(null);
    const vErr = validateFile(candidate);
    if (vErr) {
      setError(vErr);
      return;
    }
    setFile(candidate);
    if (!title) {
      setTitle(candidate.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }
  };

  const addBatchFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    const mapped: BatchItem[] = incoming.map((f) => {
      const vErr = validateFile(f);
      return {
        id: `${f.name}_${f.size}_${Date.now()}_${Math.random()}`,
        file: f,
        status: vErr ? 'failed' : 'queued',
        progress: 0,
        error: vErr || undefined,
      };
    });
    setBatchItems((prev) => [...prev, ...mapped]);
  };

  const uploadSingleBatchItem = async (item: BatchItem) => {
    setBatchItems((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, status: 'uploading', progress: 8, error: undefined } : x))
    );
    try {
      const fd = new FormData();
      fd.append('file', item.file);
      fd.append('title', item.file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      fd.append('category', category);
      if (reportDate) fd.append('report_date', reportDate);
      if (patientId) fd.append('patient_id', patientId);

      const doc = await uploadDocumentWithProgress<MedicalDocument>(fd, (pct) => {
        setBatchItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, progress: Math.min(pct, 92) } : x))
        );
      });
      const isDup = doc.duplicate_status === 'exact_duplicate' || doc.duplicate_status === 'near_duplicate';
      setBatchItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? { ...x, status: isDup ? 'duplicate' : 'success', progress: 100, document: doc }
            : x
        )
      );
      onUploaded(doc);
    } catch (err: any) {
      setBatchItems((prev) =>
        prev.map((x) =>
          x.id === item.id
            ? { ...x, status: 'failed', progress: 0, error: err?.message || 'Upload failed.' }
            : x
        )
      );
    }
  };

  const runBatchUpload = async () => {
    const queued = batchItems.filter((i) => i.status === 'queued');
    if (queued.length === 0) return;
    setBatchRunning(true);
    try {
      for (const item of queued) {
        await uploadSingleBatchItem(item);
      }
    } finally {
      setBatchRunning(false);
    }
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a PDF or image file to upload.');
      return;
    }
    setUploading(true);
    setProgress(5);
    setError(null);
    setSuccessMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', title.trim() || file.name);
      fd.append('category', category);
      if (reportDate) fd.append('report_date', reportDate);
      if (patientId) fd.append('patient_id', patientId);

      const doc = await uploadDocumentWithProgress<MedicalDocument>(fd, (pct) => {
        setProgress(Math.min(pct, 92));
      });
      setProgress(100);
      const dupNote =
        doc.duplicate_status === 'exact_duplicate'
          ? ' (Exact duplicate detected — kept for review, excluded from timeline.)'
          : doc.duplicate_status === 'near_duplicate'
          ? ` (Potential near-duplicate: ${Math.round((doc.duplicate_score || 0) * 100)}% similar.)`
          : '';
      setSuccessMsg(
        `Uploaded & processed "${doc.title}" (${doc.facts_count} extracted facts, engine: ${doc.processing_engine}).${dupNote}`
      );
      setFile(null);
      setTitle('');
      if (singleInputRef.current) singleInputRef.current.value = '';
      onUploaded(doc);
    } catch (err: any) {
      setError(err?.message || 'Upload failed. Please verify the file and try again.');
    } finally {
      setUploading(false);
    }
  };

  const batchSummary = {
    ok: batchItems.filter((i) => i.status === 'success').length,
    dup: batchItems.filter((i) => i.status === 'duplicate').length,
    fail: batchItems.filter((i) => i.status === 'failed').length,
  };

  return (
    <div className="space-y-4">
      {patientName && (
        <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900">
          Uploading directly into authorised patient record:{' '}
          <strong className="font-semibold">{patientName}</strong>. Your name and doctor role will
          be permanently recorded as the uploader.
        </div>
      )}

      <div className="inline-flex rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => setMode('single')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
            mode === 'single' ? 'bg-white text-[#0B1730] shadow-sm' : 'text-slate-600 hover:text-[#0B1730]'
          )}
        >
          <FileText className="h-3.5 w-3.5" />
          Single Report Upload
        </button>
        <button
          type="button"
          onClick={() => setMode('batch')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition',
            mode === 'batch' ? 'bg-white text-[#0B1730] shadow-sm' : 'text-slate-600 hover:text-[#0B1730]'
          )}
        >
          <Files className="h-3.5 w-3.5" />
          Multiple Report Upload
        </button>
      </div>

      {mode === 'single' ? (
        <form onSubmit={handleSingleSubmit} className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) acceptSingleFile(dropped);
            }}
            onClick={() => singleInputRef.current?.click()}
            className={cn(
              'relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-7 text-center transition',
              dragActive
                ? 'border-teal-500 bg-teal-50/70'
                : file
                ? 'border-teal-400/70 bg-teal-50/30'
                : 'border-slate-300 bg-slate-50/70 hover:border-teal-400 hover:bg-teal-50/20'
            )}
          >
            <input
              ref={singleInputRef}
              type="file"
              accept=".pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) acceptSingleFile(f);
              }}
            />
            {file ? (
              <div className="w-full max-w-lg space-y-3" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-white px-4 py-3 text-left shadow-sm">
                  <div className="flex items-center gap-3 min-w-0">
                    {file.type.startsWith('image/') ? (
                      <ImageIcon className="h-7 w-7 shrink-0 text-teal-600" />
                    ) : (
                      <FileText className="h-7 w-7 shrink-0 text-[#0B1730]" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0B1730]">{file.name}</p>
                      <p className="text-xs text-slate-500">{formatFileSize(file.size)}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null);
                      if (singleInputRef.current) singleInputRef.current.value = '';
                    }}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                    aria-label="Remove file"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {previewUrl && file.type.startsWith('image/') && (
                  <img
                    src={previewUrl}
                    alt="Selected document preview"
                    className="mx-auto max-h-48 rounded-xl border border-slate-200 bg-white object-contain p-1"
                  />
                )}
                {previewUrl && file.type === 'application/pdf' && (
                  <iframe
                    src={previewUrl}
                    title="Selected PDF preview"
                    className="h-44 w-full rounded-xl border border-slate-200 bg-white"
                  />
                )}
              </div>
            ) : (
              <>
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B1730] text-teal-400 shadow-sm">
                  <UploadCloud className="h-6 w-6" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[#0B1730]">
                  Drop a single medical report here, or click to browse
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  PDF, PNG, JPEG, WebP up to 20 MB · Preview &amp; SHA-256 duplicate check enabled
                </p>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Report Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={titlePlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Report Date</label>
              <input
                type="date"
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:items-end">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Document Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={uploading || !file}
              className="inline-flex h-[42px] items-center justify-center gap-2 rounded-xl bg-[#0B1730] px-5 text-sm font-semibold text-white transition hover:bg-[#112246] disabled:opacity-50"
            >
              <UploadCloud className="h-4 w-4 text-teal-400" />
              {uploading ? 'Uploading & Extracting...' : 'Upload & Process'}
            </button>
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                <span>Uploading original report and running evidence extraction...</span>
                <span className="tabular-nums">{progress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${progress}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-teal-500 to-cyan-500"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {successMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2.5 text-xs text-teal-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
              <span>{successMsg}</span>
            </div>
          )}
        </form>
      ) : (
        <div className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.length) addBatchFiles(e.dataTransfer.files);
            }}
            onClick={() => batchInputRef.current?.click()}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-7 text-center transition',
              dragActive ? 'border-teal-500 bg-teal-50/70' : 'border-slate-300 bg-slate-50/70 hover:border-teal-400'
            )}
          >
            <input
              ref={batchInputRef}
              type="file"
              multiple
              accept=".pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) addBatchFiles(e.target.files);
                if (batchInputRef.current) batchInputRef.current.value = '';
              }}
            />
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B1730] text-teal-400">
              <Files className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#0B1730]">
              Drop multiple PDFs or images here, or click to select
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Each file processes independently · Duplicates flagged · Failed files can be retried
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
              {batchItems.length > 0 && (
                <span className="text-slate-600">
                  {batchSummary.ok} ok · {batchSummary.dup} duplicate · {batchSummary.fail} failed
                </span>
              )}
            </div>
            <div className="flex gap-2">
              {batchItems.length > 0 && (
                <button
                  type="button"
                  disabled={batchRunning}
                  onClick={() => setBatchItems([])}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Clear List
                </button>
              )}
              <button
                type="button"
                disabled={batchRunning || !batchItems.some((i) => i.status === 'queued')}
                onClick={runBatchUpload}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-white hover:bg-[#112246] disabled:opacity-50"
              >
                <UploadCloud className="h-3.5 w-3.5 text-teal-400" />
                {batchRunning ? 'Processing Batch...' : 'Upload & Process All'}
              </button>
            </div>
          </div>

          {batchItems.length > 0 && (
            <div className="space-y-2">
              {batchItems.map((item) => (
                <div key={item.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#0B1730]">{item.file.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatFileSize(item.file.size)}
                        {item.error ? ` · ${item.error}` : ''}
                        {item.status === 'duplicate' ? ` · ${item.document?.duplicate_status?.replace('_', ' ')} detected` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={cn(
                          'rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize',
                          item.status === 'success'
                            ? 'border-teal-200 bg-teal-50 text-teal-800'
                            : item.status === 'duplicate'
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : item.status === 'failed'
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : 'border-slate-200 bg-slate-50 text-slate-600'
                        )}
                      >
                        {item.status}
                      </span>
                      {item.status === 'failed' && !validateFile(item.file) && (
                        <button
                          type="button"
                          onClick={() => uploadSingleBatchItem(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[10px] font-semibold text-[#0B1730] hover:border-teal-300"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Retry
                        </button>
                      )}
                      {item.status === 'queued' && (
                        <button
                          type="button"
                          onClick={() => setBatchItems((p) => p.filter((x) => x.id !== item.id))}
                          className="rounded p-1 text-slate-400 hover:text-rose-600"
                          aria-label="Remove item"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {(item.status === 'uploading' || item.status === 'success' || item.status === 'duplicate') && (
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={cn(
                          'h-full rounded-full transition-all',
                          item.status === 'duplicate' ? 'bg-amber-400' : 'bg-teal-500'
                        )}
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
