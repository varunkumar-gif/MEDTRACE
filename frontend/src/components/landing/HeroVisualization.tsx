import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, FileText, Link2, Quote, ShieldCheck } from 'lucide-react';

const NODES = [
  {
    id: 'jan',
    date: 'Jan 12',
    doc: 'Annual_Metabolic_Panel.pdf',
    page: 'p. 2',
    fact: 'HbA1c · 6.4%',
    ref: 'Ref printed: 4.0–5.6%',
    uploader: 'Uploaded by Patient',
    quote: '"Hemoglobin A1c: 6.4 % (Reference Interval: 4.0 - 5.6 %)"',
    status: 'verified',
  },
  {
    id: 'mar',
    date: 'Mar 04',
    doc: 'Cardiology_Rx_Note.pdf',
    page: 'p. 1',
    fact: 'Metformin · 500 mg BID',
    ref: 'Oral tablet',
    uploader: 'Uploaded by Dr. Nair',
    quote: '"Continue Metformin HCl 500 mg twice daily with meals."',
    status: 'verified',
  },
  {
    id: 'jun',
    date: 'Jun 19',
    doc: 'Clinic_Discharge_Summary.pdf',
    page: 'p. 3',
    fact: 'Metformin · 1000 mg BID',
    ref: 'Dosage differs from Mar 04',
    uploader: 'Uploaded by Patient',
    quote: '"Discharge Meds: Metformin 1000 mg PO twice daily."',
    status: 'conflict',
  },
];

export const HeroVisualization: React.FC = () => {
  const [activeId, setActiveId] = useState<string>('jun');
  const active = NODES.find((n) => n.id === activeId) || NODES[2];

  return (
    <div className="relative mx-auto w-full max-w-[540px]">
      {/* Subtle halo behind card */}
      <div className="pointer-events-none absolute -inset-4 rounded-3xl bg-gradient-to-tr from-teal-500/18 via-cyan-400/10 to-navy-700/10 blur-2xl" />

      <motion.div
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#0B1730]/95 p-5 text-white shadow-2xl"
      >
        {/* Top chrome */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-teal-400" />
            <span className="font-mono text-[11px] font-medium text-slate-300">
              EVIDENCE-LINKED CLINICAL MEMORY
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/25 bg-teal-500/10 px-2 py-0.5 text-[10px] font-medium text-teal-300">
            <ShieldCheck className="h-3 w-3" />
            Consent Active
          </span>
        </div>

        {/* Interactive timeline nodes */}
        <div className="relative mt-5 space-y-3 pl-6">
          <div className="absolute top-3 bottom-3 left-[7px] w-px bg-gradient-to-b from-teal-400/60 via-cyan-400/40 to-amber-400/60" />

          {NODES.map((node, idx) => {
            const isSelected = node.id === active.id;
            const isConflict = node.status === 'conflict';
            return (
              <motion.button
                key={node.id}
                type="button"
                onClick={() => setActiveId(node.id)}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.25 + idx * 0.1, duration: 0.38 }}
                className={`group relative w-full rounded-xl border p-3.5 text-left transition ${
                  isSelected
                    ? isConflict
                      ? 'border-amber-400/50 bg-amber-500/10'
                      : 'border-teal-400/50 bg-teal-500/10'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.06]'
                }`}
              >
                <span
                  className={`absolute top-5 -left-[22px] h-3 w-3 rounded-full border-2 border-[#0B1730] ${
                    isConflict ? 'bg-amber-400' : 'bg-teal-400'
                  }`}
                />
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-slate-400">{node.date}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                        {node.uploader}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-white">{node.fact}</p>
                  </div>
                  {isConflict ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      Conflict
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-teal-400/30 bg-teal-500/15 px-2 py-0.5 text-[10px] font-medium text-teal-300">
                      <CheckCircle2 className="h-3 w-3" />
                      Linked
                    </span>
                  )}
                </div>
                <div className="mt-2 flex items-center gap-3 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3 w-3 text-teal-400/80" />
                    {node.doc}
                  </span>
                  <span className="font-mono text-teal-300">{node.page}</span>
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Active evidence citation panel */}
        <motion.div
          key={active.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="mt-4 rounded-xl border border-white/10 bg-white/[0.04] p-3.5"
        >
          <div className="flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1.5 font-medium text-teal-300">
              <Link2 className="h-3.5 w-3.5" />
              Exact Supporting Quote · {active.doc} ({active.page})
            </span>
          </div>
          <div className="mt-2 flex items-start gap-2 rounded-lg bg-[#060D1C]/80 px-3 py-2 text-xs text-slate-200">
            <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-400" />
            <span className="font-mono text-[11px] leading-relaxed">{active.quote}</span>
          </div>
          {active.status === 'conflict' && (
            <p className="mt-2 text-[11px] text-amber-300/90">
              Flagged for human clinician review — never automatically resolved.
            </p>
          )}
        </motion.div>

        <p className="mt-3 text-center text-[10px] text-slate-400">
          Illustrative synthetic example · Click any node to inspect its source citation
        </p>
      </motion.div>
    </div>
  );
};
