import React, { useEffect, useState } from 'react';
import { Download, FileText, Hash, Loader2, User } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { fetchDocumentBlobUrl } from '../../lib/api';
import { MedicalDocument } from '../../lib/types';
import { formatDate, formatFileSize, humanizeStatus } from '../../lib/utils';

interface DocumentViewerModalProps {
  document: MedicalDocument | null;
  highlightPage?: number | null;
  onClose: () => void;
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  document: doc,
  highlightPage,
  onClose,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'original' | 'pages'>('original');

  useEffect(() => {
    if (!doc) {
      setBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    let activeUrl: string | null = null;
    setLoading(true);
    setError(null);
    setActiveTab(highlightPage && doc.extracted_pages?.length ? 'pages' : 'original');

    fetchDocumentBlobUrl(doc.id)
      .then(({ url, mimeType: mt }) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        activeUrl = url;
        setBlobUrl(url);
        setMimeType(mt || doc.mime_type);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Unable to retrieve original document.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [doc, highlightPage]);

  if (!doc) return null;

  const isPdf = mimeType.includes('pdf') || doc.original_filename.toLowerCase().endsWith('.pdf');
  const isImage = mimeType.startsWith('image/');

  return (
    <Modal
      open={Boolean(doc)}
      onClose={onClose}
      size="full"
      title={doc.title}
      subtitle={`Original file: ${doc.original_filename} · ${formatFileSize(doc.file_size_bytes)} · ${doc.page_count} page(s)`}
    >
      <div className="space-y-4">
        {/* Provenance strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <User className="h-3.5 w-3.5 text-teal-600" />
              Uploaded by <strong className="text-[#0B1730]">{doc.uploaded_by_name || doc.uploaded_by_role}</strong>{' '}
              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-500 border border-slate-200">
                {doc.uploaded_by_role}
              </span>
            </span>
            <span>Report date: <strong className="text-[#0B1730]">{formatDate(doc.report_date)}</strong></span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
              <Hash className="h-3 w-3" />
              SHA-256: {doc.sha256_hash.slice(0, 14)}…
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('original')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === 'original'
                  ? 'bg-[#0B1730] text-white'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              Original File
            </button>
            {doc.extracted_pages && doc.extracted_pages.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTab('pages')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === 'pages'
                    ? 'bg-[#0B1730] text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Extracted Text ({doc.extracted_pages.length}p)
              </button>
            )}
            {blobUrl && (
              <a
                href={blobUrl}
                download={doc.original_filename}
                className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
            )}
          </div>
        </div>

        {activeTab === 'original' ? (
          <div className="min-h-[480px] overflow-hidden rounded-xl border border-slate-200 bg-slate-100 flex items-center justify-center">
            {loading ? (
              <div className="flex flex-col items-center gap-2 text-slate-500">
                <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
                <span className="text-sm">Loading authenticated original document...</span>
              </div>
            ) : error ? (
              <div className="p-8 text-center text-sm text-rose-700">{error}</div>
            ) : blobUrl && isPdf ? (
              <iframe
                title={doc.title}
                src={highlightPage ? `${blobUrl}#page=${highlightPage}` : blobUrl}
                className="h-[68vh] w-full bg-white"
              />
            ) : blobUrl && isImage ? (
              <img
                src={blobUrl}
                alt={doc.title}
                className="max-h-[68vh] w-auto object-contain p-4"
              />
            ) : (
              <div className="p-8 text-center text-slate-500">
                <FileText className="mx-auto h-10 w-10 text-slate-400" />
                <p className="mt-2 text-sm">Preview not available inline. Use Download above.</p>
                <p className="mt-1 text-xs">Status: {humanizeStatus(doc.processing_status)}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {doc.extracted_pages?.map((pg) => {
              const isHighlighted = highlightPage === pg.page_number;
              return (
                <div
                  key={pg.page_number}
                  className={`rounded-xl border p-4 ${
                    isHighlighted
                      ? 'border-teal-400 bg-teal-50/40 ring-2 ring-teal-400/25'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="font-mono text-xs font-semibold text-[#0B1730]">
                      Page {pg.page_number}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Method: {pg.extraction_method} · {pg.char_count} chars
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-700">
                    {pg.text || '(No selectable text found on this page — scanned image or visual report.)'}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
