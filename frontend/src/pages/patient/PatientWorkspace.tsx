import React, { useEffect, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { PageTransition } from '../../components/ui/MotionPrimitives';
import { apiRequest } from '../../lib/api';
import { DoctorDirectoryItem } from '../../lib/types';
import { formatDate } from '../../lib/utils';

type Tab = 'journal' | 'questions' | 'reminders' | 'calendar';

export const PatientWorkspace: React.FC = () => {
  const [tab, setTab] = useState<Tab>('journal');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Journal state
  const [journal, setJournal] = useState<any[]>([]);
  const [jDate, setJDate] = useState(new Date().toISOString().slice(0, 10));
  const [jType, setJType] = useState('observation');
  const [jTitle, setJTitle] = useState('');
  const [jNotes, setJNotes] = useState('');

  // Questions state
  const [questions, setQuestions] = useState<any[]>([]);
  const [concern, setConcern] = useState('');
  const [generatingQ, setGeneratingQ] = useState(false);
  const [doctors, setDoctors] = useState<DoctorDirectoryItem[]>([]);

  // Reminders state
  const [reminders, setReminders] = useState<any[]>([]);
  const [syncingRem, setSyncingRem] = useState(false);

  // Calendar state
  const [calEvents, setCalEvents] = useState<any[]>([]);
  const [calTitle, setCalTitle] = useState('');
  const [calDate, setCalDate] = useState(new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10));
  const [calType, setCalType] = useState('follow_up');

  const loadAll = async () => {
    const [j, q, r, c, d] = await Promise.all([
      apiRequest<any[]>('/journal'),
      apiRequest<any[]>('/questions'),
      apiRequest<any[]>('/reminders'),
      apiRequest<any[]>('/calendar'),
      apiRequest<DoctorDirectoryItem[]>('/doctors/search'),
    ]);
    setJournal(j);
    setQuestions(q);
    setReminders(r);
    setCalEvents(c);
    setDoctors(d);
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const addJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    await apiRequest('/journal', {
      method: 'POST',
      body: { entry_date: jDate, entry_type: jType, title: jTitle, notes: jNotes },
    });
    setJTitle('');
    setJNotes('');
    setFeedback('Health journal entry saved (clearly labeled as patient-entered on your timeline).');
    await loadAll();
  };

  const deleteJournal = async (id: string) => {
    await apiRequest(`/journal/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const generateQuestions = async () => {
    setGeneratingQ(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ engine_used: string; questions: any[] }>('/questions/generate', {
        method: 'POST',
        body: { concern },
      });
      setConcern('');
      setFeedback(`Generated ${res.questions.length} consultation question(s) (${res.engine_used}).`);
      await loadAll();
    } finally {
      setGeneratingQ(false);
    }
  };

  const toggleShareQuestion = async (q: any) => {
    await apiRequest(`/questions/${q.id}`, {
      method: 'PATCH',
      body: {
        is_shared: !q.is_shared,
        shared_with_doctor_id: doctors[0]?.id || undefined,
      },
    });
    await loadAll();
  };

  const deleteQuestion = async (id: string) => {
    await apiRequest(`/questions/${id}`, { method: 'DELETE' });
    await loadAll();
  };

  const syncReminders = async () => {
    setSyncingRem(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ added: number }>('/reminders/sync', { method: 'POST' });
      setFeedback(`Synced ${res.added} documented prescription item(s). Please confirm before activating reminders.`);
      await loadAll();
    } finally {
      setSyncingRem(false);
    }
  };

  const confirmReminder = async (id: string) => {
    await apiRequest(`/reminders/${id}/confirm`, { method: 'POST' });
    setFeedback('Reminder confirmed and activated based strictly on documented prescription details.');
    await loadAll();
  };

  const toggleReminder = async (r: any) => {
    await apiRequest(`/reminders/${r.id}`, {
      method: 'PATCH',
      body: { is_active: !r.is_active },
    });
    await loadAll();
  };

  const addCalendarEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/calendar/events', {
      method: 'POST',
      body: { event_type: calType, title: calTitle, event_date: calDate },
    });
    setCalTitle('');
    setFeedback('Medical event added to calendar.');
    await loadAll();
  };

  const tabs: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'journal', label: `Health Journal (${journal.length})`, icon: BookOpen },
    { id: 'questions', label: `Visit Questions (${questions.length})`, icon: HelpCircle },
    { id: 'reminders', label: `Rx Reminders (${reminders.length})`, icon: Bell },
    { id: 'calendar', label: `Medical Calendar (${calEvents.length})`, icon: Calendar },
  ];

  return (
    <PageTransition className="space-y-6">
      <div>
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-teal-600">
          Patient Companion Tools
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B1730]">Health Tools</h1>
        <p className="mt-1 text-sm text-slate-600">
          Track daily observations, prepare doctor-visit questions, confirm documented prescription
          reminders, and view your unified medical calendar.
        </p>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === t.id
                  ? 'bg-[#0B1730] text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${tab === t.id ? 'text-teal-300' : 'text-teal-600'}`} />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'journal' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={addJournal} className="clinical-card p-5 space-y-3 lg:col-span-5 h-fit">
            <h2 className="font-display text-base font-semibold text-[#0B1730]">New Journal Entry</h2>
            <p className="text-[11px] text-slate-500">
              Clearly distinguished as patient-entered on your timeline — never mixed with extracted lab records.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                required
                value={jDate}
                onChange={(e) => setJDate(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <select
                value={jType}
                onChange={(e) => setJType(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="observation">Observation</option>
                <option value="symptom">Symptom / Concern</option>
                <option value="update">General Update</option>
                <option value="note">Note</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={jTitle}
              onChange={(e) => setJTitle(e.target.value)}
              placeholder="Title (e.g., Mild morning fatigue)"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
            <textarea
              rows={3}
              required
              value={jNotes}
              onChange={(e) => setJNotes(e.target.value)}
              placeholder="Describe your observation or concern..."
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0B1730] py-2.5 text-xs font-semibold text-white hover:bg-[#112246]"
            >
              <Plus className="h-3.5 w-3.5 text-teal-400" />
              Save Entry
            </button>
          </form>

          <div className="space-y-3 lg:col-span-7">
            {journal.length === 0 ? (
              <div className="clinical-card p-8 text-center text-xs text-slate-500">
                No personal health journal entries yet.
              </div>
            ) : (
              journal.map((j) => (
                <div key={j.id} className="clinical-card p-4 flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-mono font-medium text-[#0B1730]">{formatDate(j.entry_date)}</span>
                      <span className="rounded-full border border-cyan-200 bg-cyan-50 px-2 py-0.5 font-medium text-cyan-800">
                        Patient-Entered · {j.entry_type}
                      </span>
                    </div>
                    <h3 className="mt-1 font-display text-sm font-semibold text-[#0B1730]">{j.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-600">{j.notes}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteJournal(j.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    aria-label="Delete entry"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'questions' && (
        <div className="space-y-4">
          <div className="clinical-card p-5 space-y-3">
            <h2 className="font-display text-base font-semibold text-[#0B1730]">
              Smart Consultation Question Generator
            </h2>
            <p className="text-xs text-slate-500">
              Builds neutral, non-diagnostic questions from unclear entries, conflicts, journal notes, and your concerns.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={concern}
                onChange={(e) => setConcern(e.target.value)}
                placeholder="Optional concern to include (e.g., dizziness after meals)"
                className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
              />
              <button
                type="button"
                disabled={generatingQ}
                onClick={generateQuestions}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                {generatingQ ? <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-400" /> : <Sparkles className="h-3.5 w-3.5 text-teal-400" />}
                Generate Questions
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {questions.map((q) => (
              <div key={q.id} className="clinical-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-medium text-[#0B1730]">{q.question_text}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Source: {q.source_context || 'Manual'}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleShareQuestion(q)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                      q.is_shared
                        ? 'border-teal-300 bg-teal-50 text-teal-800'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <Share2 className="h-3 w-3" />
                    {q.is_shared ? 'Shared with Doctor' : 'Share with Doctor'}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteQuestion(q.id)}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-rose-700"
                    aria-label="Delete question"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'reminders' && (
        <div className="space-y-4">
          <div className="clinical-card flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0B1730]">
                Documented Prescription Schedule &amp; Reminders
              </h2>
              <p className="text-xs text-slate-500">
                Extracted strictly from uploaded records — patient confirmation is required before activating. No dosages are modified or recommended.
              </p>
            </div>
            <button
              type="button"
              disabled={syncingRem}
              onClick={syncReminders}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B1730] px-4 py-2 text-xs font-semibold text-white"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-teal-400 ${syncingRem ? 'animate-spin' : ''}`} />
              Sync From Prescriptions
            </button>
          </div>

          {reminders.length === 0 ? (
            <div className="clinical-card p-8 text-center text-xs text-slate-500">
              Click &ldquo;Sync From Prescriptions&rdquo; to load documented medications from your uploaded reports.
            </div>
          ) : (
            <div className="space-y-2.5">
              {reminders.map((r) => (
                <div key={r.id} className="clinical-card flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-[#0B1730]">{r.medicine_name}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${r.confirmed_by_patient ? 'border-teal-200 bg-teal-50 text-teal-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                        {r.confirmed_by_patient ? (r.is_active ? 'Active' : 'Paused') : 'Awaiting Confirmation'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Documented: <strong>{r.documented_dosage || 'Not specified'}</strong>
                      {r.documented_frequency ? ` · ${r.documented_frequency}` : ''}
                      {r.documented_timing ? ` · ${r.documented_timing}` : ''}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Source: {r.source_document_title || 'Report'} {r.source_page ? `(p. ${r.source_page})` : ''}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {!r.confirmed_by_patient ? (
                      <button
                        type="button"
                        onClick={() => confirmReminder(r.id)}
                        className="rounded-xl bg-[#0B1730] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#112246]"
                      >
                        Confirm &amp; Activate
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleReminder(r)}
                        className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#0B1730]"
                      >
                        {r.is_active ? 'Pause' : 'Resume'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'calendar' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={addCalendarEvent} className="clinical-card p-5 space-y-3 lg:col-span-4 h-fit">
            <h2 className="font-display text-base font-semibold text-[#0B1730]">Add Follow-Up Event</h2>
            <input
              type="text"
              required
              value={calTitle}
              onChange={(e) => setCalTitle(e.target.value)}
              placeholder="e.g., Repeat HbA1c lab test"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              value={calDate}
              onChange={(e) => setCalDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <select
              value={calType}
              onChange={(e) => setCalType(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              <option value="follow_up">Scheduled Follow-Up</option>
              <option value="procedure">Procedure</option>
              <option value="consultation">Consultation</option>
            </select>
            <button type="submit" className="w-full rounded-xl bg-[#0B1730] py-2.5 text-xs font-semibold text-white">
              Add to Calendar
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-8">
            {calEvents.map((ev) => (
              <div key={ev.id} className="clinical-card flex items-start justify-between gap-3 p-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-mono font-semibold text-[#0B1730]">{formatDate(ev.date)}</span>
                    <span className="rounded-full border border-teal-200 bg-teal-50 px-2 py-0.5 capitalize text-teal-800">
                      {ev.event_type.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="mt-1 font-display text-sm font-semibold text-[#0B1730]">{ev.title}</p>
                  {ev.subtitle && <p className="text-xs text-slate-600">{ev.subtitle}</p>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </PageTransition>
  );
};
