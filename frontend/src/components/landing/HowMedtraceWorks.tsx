import React from 'react';
import {
  FileUp,
  History,
  Sparkles,
  Stethoscope,
  UserPlus,
} from 'lucide-react';

const HOW_IT_WORKS_STEPS = [
  {
    number: '1',
    title: 'Create Your Account',
    description: 'Sign in to the patient portal.',
    icon: UserPlus,
  },
  {
    number: '2',
    title: 'Upload Medical Reports',
    description: 'Upload a single report or multiple reports.',
    icon: FileUp,
  },
  {
    number: '3',
    title: 'Understand Your Reports',
    description: 'Extract and explain medical information.',
    icon: Sparkles,
  },
  {
    number: '4',
    title: 'Build Your Medical Timeline',
    description: 'Organize reports and medical history chronologically.',
    icon: History,
  },
  {
    number: '5',
    title: 'Connect With Your Doctor',
    description: 'Share selected records and discuss medical history.',
    icon: Stethoscope,
  },
];

export const HowMedtraceWorks: React.FC = () => {
  return (
    <div className="mx-auto w-full max-w-[520px] rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
      <div className="mb-5 flex items-center justify-between border-b border-slate-100 pb-3.5">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-teal-600">
            Simple 5-Step Flow
          </p>
          <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-[#0B1730]">
            How MEDTRACE Works
          </h2>
        </div>
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-700 border border-teal-200/70">
          <History className="h-4 w-4" />
        </span>
      </div>

      <ol className="relative space-y-3.5">
        {/* Vertical connector line */}
        <div
          aria-hidden="true"
          className="absolute top-6 bottom-6 left-[17px] w-px bg-gradient-to-b from-teal-500 via-teal-300 to-[#0B1730]/25"
        />

        {HOW_IT_WORKS_STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <li key={step.number} className="relative flex items-start gap-3.5">
              <div className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-white bg-[#0B1730] font-display text-xs font-bold text-teal-300 shadow-sm ring-1 ring-teal-500/30">
                {step.number}
              </div>

              <div className="flex flex-1 items-start justify-between gap-3 rounded-xl border border-slate-200/90 bg-slate-50/70 px-4 py-3 transition hover:border-teal-300 hover:bg-white">
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-semibold text-[#0B1730]">
                    {step.title}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    {step.description}
                  </p>
                </div>
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-teal-600 border border-slate-200">
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
