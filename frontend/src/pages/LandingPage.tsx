import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSearch,
  FileUp,
  History,
  Lock,
  MessageSquareQuote,
  ShieldCheck,
  Stethoscope,
  User,
} from 'lucide-react';
import { PublicNavbar } from '../components/layout/PublicNavbar';
import { HowMedtraceWorks } from '../components/landing/HowMedtraceWorks';
import { FadeInSection } from '../components/ui/MotionPrimitives';
import { BrandLogo } from '../components/ui/BrandLogo';

const FEATURES = [
  {
    icon: FileUp,
    title: 'Dual Patient & Doctor Uploads',
    description:
      'Both patients and authorised doctors can upload PDFs or images. Every original file, SHA-256 digest, and uploader identity is permanently retained.',
  },
  {
    icon: FileSearch,
    title: 'Page-Linked Fact Extraction',
    description:
      'Structured medical facts are validated via Pydantic before storage, with exact supporting quotations and page numbers linked back to the source.',
  },
  {
    icon: AlertTriangle,
    title: 'Human-Reviewed Conflicts',
    description:
      'Discrepancies in lab values, dosages, or allergies across records are flagged side-by-side for clinicians—never silently overwritten or auto-resolved.',
  },
  {
    icon: Lock,
    title: 'Consent-Gated Sharing',
    description:
      'Patients control exactly which doctors can view their history or selected reports, and can revoke access at any time.',
  },
  {
    icon: History,
    title: 'Chronological Clinical Timeline',
    description:
      'Every report, lab reading, medication update, conflict flag, and appointment aligns in a single traceable timeline.',
  },
  {
    icon: MessageSquareQuote,
    title: 'Evidence-Only Explanations & Q&A',
    description:
      'Gemini explains reports in plain language strictly from uploaded documents—never inventing reference ranges, diagnoses, or treatment plans.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Upload Original Reports',
    body: 'Patients or authorised physicians upload PDF lab panels, prescriptions, imaging notes, or discharge summaries.',
  },
  {
    step: '02',
    title: 'Extract & Cite Evidence',
    body: 'PyMuPDF parses each page and Gemini extracts structured facts anchored to exact supporting quotes and page numbers.',
  },
  {
    step: '03',
    title: 'Share With Consent',
    body: 'Patients search specialists, request appointments, and grant granular access to all or selected documents.',
  },
  {
    step: '04',
    title: 'Surface Conflicts for Clinicians',
    body: 'Conflicting records appear clearly side-by-side so human doctors review and document reconciliation.',
  },
];

export const LandingPage: React.FC = () => {
  return (
    <div className="min-h-screen bg-[#F4F7FB] text-[#0B1730]">
      <PublicNavbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-white clinical-grid-bg">
        <div className="pointer-events-none absolute top-0 right-0 h-[480px] w-[520px] rounded-full bg-teal-400/10 blur-3xl" />
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-24">
          <div className="lg:col-span-6">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42 }}
              className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50/90 px-3.5 py-1 text-xs font-semibold text-teal-800"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
              Evidence-Linked Clinical Memory System
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
              className="mt-5 font-display text-4xl font-extrabold tracking-tight text-[#0B1730] sm:text-5xl lg:text-[54px] lg:leading-[1.08]"
            >
              Your Medical History.{' '}
              <span className="text-teal-600">Connected.</span> Understood.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.14 }}
              className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg"
            >
              MEDTRACE turns fragmented PDFs, lab reports, and clinic notes into a consent-gated,
              chronological memory—where every extracted fact stays permanently linked to its
              original page and verbatim quote.
            </motion.p>

            {/* Distinct Patient & Doctor entry points */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.22 }}
              className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap"
            >
              <Link
                to="/auth?role=patient"
                className="group inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#0B1730] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#0B1730]/15 transition hover:bg-[#112246]"
              >
                <User className="h-4 w-4 text-teal-400" />
                Enter Patient Portal
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
              <Link
                to="/auth?role=doctor"
                className="group inline-flex items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-6 py-3.5 text-sm font-semibold text-[#0B1730] shadow-sm transition hover:border-teal-400 hover:bg-teal-50/40"
              >
                <Stethoscope className="h-4 w-4 text-teal-600" />
                Enter Doctor Workspace
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.34, duration: 0.4 }}
              className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-500"
            >
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                Original files preserved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                No AI diagnosis or prescriptions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                Synthetic demo dataset included
              </span>
            </motion.div>
          </div>

          <div className="lg:col-span-6">
            <HowMedtraceWorks />
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <FadeInSection className="max-w-2xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-teal-600">
            Workflow Architecture
          </p>
          <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B1730]">
            Built for clinical traceability, not black-box guesses
          </h2>
          <p className="mt-3 text-slate-600">
            Every record flows through a deterministic evidence pipeline designed for both patient
            comprehension and physician review.
          </p>
        </FadeInSection>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((item, idx) => (
            <FadeInSection key={item.step} delay={idx * 0.06}>
              <div className="clinical-card clinical-card-hover h-full p-6">
                <span className="font-mono text-xs font-bold text-teal-600">{item.step}</span>
                <h3 className="mt-2 font-display text-base font-semibold text-[#0B1730]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.body}</p>
              </div>
            </FadeInSection>
          ))}
        </div>
      </section>

      {/* Capabilities */}
      <section id="features" className="border-y border-slate-200 bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <FadeInSection className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-teal-600">
                Core Capabilities
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B1730]">
                Three role-separated portals on one verifiable record
              </h2>
            </div>
            <Link
              to="/auth?role=admin"
              className="text-xs font-semibold text-slate-500 underline-offset-4 hover:text-[#0B1730] hover:underline"
            >
              Admin Console Sign In →
            </Link>
          </FadeInSection>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <FadeInSection key={feat.title} delay={idx * 0.05}>
                  <div className="clinical-card clinical-card-hover h-full p-6">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0B1730] text-teal-400">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-display text-base font-semibold text-[#0B1730]">
                      {feat.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {feat.description}
                    </p>
                  </div>
                </FadeInSection>
              );
            })}
          </div>
        </div>
      </section>

      {/* Evidence & Safety Guarantees */}
      <section id="safety" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <FadeInSection>
          <div className="overflow-hidden rounded-3xl bg-[#0B1730] p-8 text-white shadow-xl sm:p-12">
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-7">
                <p className="font-mono text-xs font-semibold uppercase tracking-widest text-teal-400">
                  Safety & Honesty Guardrails
                </p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight">
                  Designed around clinical responsibility
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                  MEDTRACE is an evidence-linked memory system—not an autonomous diagnostician. All
                  AI explanations stay strictly grounded in uploaded reports, doctor verification
                  remains honestly marked as post-hackathon, and conflicting records require human
                  review.
                </p>
                <div className="mt-6 flex flex-wrap gap-3">
                  <Link
                    to="/auth?mode=register&role=patient"
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-5 py-3 text-sm font-semibold text-[#0B1730] transition hover:bg-teal-400"
                  >
                    Create Patient Account
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to="/auth?mode=register&role=doctor"
                    className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
                  >
                    Register as Doctor
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-5">
                {[
                  'Every fact retains source page & quote',
                  'Missing reference ranges stay empty',
                  'Conflicts never auto-resolved',
                  'No fake doctor verification badges',
                ].map((line) => (
                  <div
                    key={line}
                    className="rounded-xl border border-white/10 bg-white/[0.06] p-4 text-sm font-medium text-slate-100"
                  >
                    <CheckCircle2 className="mb-2 h-4 w-4 text-teal-400" />
                    {line}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </FadeInSection>
      </section>

      <footer className="border-t border-slate-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <BrandLogo />
          <p className="text-center text-xs text-slate-500">
            MEDTRACE Hackathon MVP · Synthetic patient records used for demonstration · Not for
            diagnosis or treatment decisions.
          </p>
        </div>
      </footer>
    </div>
  );
};
