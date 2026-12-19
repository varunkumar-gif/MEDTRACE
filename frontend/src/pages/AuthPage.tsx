import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, Shield, Stethoscope, User } from 'lucide-react';
import { BrandLogo } from '../components/ui/BrandLogo';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../lib/types';

const DEMO_ACCOUNTS: Array<{ label: string; email: string; password: string; role: UserRole }> = [
  {
    label: 'Patient Demo (Aarav Patel)',
    email: 'patient@medtrace.demo',
    password: 'Password123!',
    role: 'patient',
  },
  {
    label: 'Doctor Demo (Dr. Meera Nair)',
    email: 'doctor@medtrace.demo',
    password: 'Password123!',
    role: 'doctor',
  },
  {
    label: 'Admin Demo',
    email: 'admin@medtrace.demo',
    password: 'Password123!',
    role: 'admin',
  },
];

export const AuthPage: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { login, register, roleHomePath, user } = useAuth();

  const initialMode = params.get('mode') === 'register' ? 'register' : 'login';
  const initialRole = (['patient', 'doctor', 'admin'].includes(params.get('role') || '')
    ? params.get('role')
    : 'patient') as UserRole;

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [role, setRole] = useState<UserRole>(initialRole);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Patient extras
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [location, setLocation] = useState('');

  // Doctor extras
  const [specialization, setSpecialization] = useState('Internal Medicine');
  const [clinicName, setClinicName] = useState('');
  const [licenseRef, setLicenseRef] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(roleHomePath(user.role), { replace: true });
    }
  }, [user, navigate, roleHomePath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const loggedIn = await login(email.trim(), password);
        navigate(roleHomePath(loggedIn.role));
      } else {
        if (role === 'admin') {
          setError('Admin accounts cannot be self-registered.');
          return;
        }
        const registered = await register({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          role,
          location: location.trim() || undefined,
          blood_group: role === 'patient' ? bloodGroup : undefined,
          specialization: role === 'doctor' ? specialization.trim() : undefined,
          clinic_name: role === 'doctor' ? clinicName.trim() || undefined : undefined,
          license_reference: role === 'doctor' ? licenseRef.trim() || undefined : undefined,
        });
        navigate(roleHomePath(registered.role));
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (acc: (typeof DEMO_ACCOUNTS)[number]) => {
    setMode('login');
    setRole(acc.role);
    setEmail(acc.email);
    setPassword(acc.password);
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] lg:grid lg:grid-cols-12">
      {/* Left clinical navy panel */}
      <div className="relative hidden flex-col justify-between bg-[#0B1730] p-12 text-white lg:col-span-5 lg:flex">
        <div>
          <Link to="/">
            <BrandLogo variant="light" />
          </Link>
          <h1 className="mt-14 font-display text-3xl font-bold leading-tight">
            One verifiable medical record, controlled by patient consent.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Sign in as a Patient to upload and understand your reports, as a Doctor to review
            authorised histories and conflicts, or as an Admin to manage registered profiles.
          </p>
        </div>

        <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.05] p-5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-teal-300">
            Synthetic Demo Accounts
          </p>
          <p className="text-xs text-slate-300">
            Click any role below to autofill the sign-in form with seeded synthetic data:
          </p>
          <div className="space-y-2 pt-1">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => fillDemo(acc)}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left text-xs transition hover:border-teal-400/50 hover:bg-teal-500/10"
              >
                <span className="font-semibold text-white">{acc.label}</span>
                <span className="font-mono text-[11px] text-teal-300">{acc.email}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex flex-col justify-center px-4 py-10 sm:px-8 lg:col-span-7 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          <Link
            to="/"
            className="mb-6 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0B1730]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to MEDTRACE home
          </Link>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="clinical-card p-6 sm:p-8"
          >
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-bold text-[#0B1730]">
                  {mode === 'login' ? 'Sign in to MEDTRACE' : 'Create your account'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {mode === 'login'
                    ? 'Access your role-separated clinical portal'
                    : 'Choose Patient or Doctor to begin'}
                </p>
              </div>
            </div>

            {/* Mode tabs */}
            <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'login' ? 'bg-white text-[#0B1730] shadow-sm' : 'text-slate-500'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  if (role === 'admin') setRole('patient');
                  setError(null);
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === 'register' ? 'bg-white text-[#0B1730] shadow-sm' : 'text-slate-500'
                }`}
              >
                Register
              </button>
            </div>

            {/* Role selector */}
            <div className="mb-5">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Portal Role
              </label>
              <div className={`grid gap-2 ${mode === 'login' ? 'grid-cols-3' : 'grid-cols-2'}`}>
                {[
                  { value: 'patient' as UserRole, label: 'Patient', icon: User },
                  { value: 'doctor' as UserRole, label: 'Doctor', icon: Stethoscope },
                  ...(mode === 'login'
                    ? [{ value: 'admin' as UserRole, label: 'Admin', icon: Shield }]
                    : []),
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = role === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setRole(opt.value)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-semibold transition ${
                        active
                          ? 'border-teal-500 bg-teal-50 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    required
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={role === 'doctor' ? 'Dr. Ananya Sharma' : 'Rohan Verma'}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Address
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20 focus:outline-none"
                />
              </div>

              {mode === 'register' && role === 'patient' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Blood Group
                    </label>
                    <select
                      value={bloodGroup}
                      onChange={(e) => setBloodGroup(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
                    >
                      {['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'].map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      City / Location
                    </label>
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Bengaluru"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode === 'register' && role === 'doctor' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Specialization
                      </label>
                      <input
                        required
                        type="text"
                        value={specialization}
                        onChange={(e) => setSpecialization(e.target.value)}
                        placeholder="Cardiology"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Location
                      </label>
                      <input
                        required
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="Mumbai"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Clinic / Hospital
                      </label>
                      <input
                        type="text"
                        value={clinicName}
                        onChange={(e) => setClinicName(e.target.value)}
                        placeholder="City Heart Clinic"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        License Ref (Optional)
                      </label>
                      <input
                        type="text"
                        value={licenseRef}
                        onChange={(e) => setLicenseRef(e.target.value)}
                        placeholder="DEMO-REG-001"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-[#0B1730] focus:border-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                    Note: Formal doctor verification is scheduled post-hackathon. No verification
                    badge is displayed in this MVP.
                  </p>
                </>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#0B1730] py-3 text-sm font-semibold text-white transition hover:bg-[#112246] disabled:opacity-50"
              >
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : 'Create Account'}
              </button>
            </form>

            {/* Mobile quick demo buttons */}
            <div className="mt-5 border-t border-slate-100 pt-4 lg:hidden">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Quick Demo Accounts
              </p>
              <div className="flex flex-wrap gap-2">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => fillDemo(acc)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-[#0B1730] hover:border-teal-400"
                  >
                    {acc.role.toUpperCase()} Demo
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
};
