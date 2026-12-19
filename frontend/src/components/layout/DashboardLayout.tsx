import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  Calendar,
  ClipboardCheck,
  FileText,
  HeartPulse,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Share2,
  ShieldAlert,
  Stethoscope,
  Upload,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { cn, initials } from '../../lib/utils';

interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PATIENT_NAV: NavItem[] = [
  { label: 'Overview', to: '/patient/dashboard', icon: LayoutDashboard },
  { label: 'My Reports', to: '/patient/documents', icon: FileText },
  { label: 'Medical Timeline', to: '/patient/timeline', icon: History },
  { label: 'Health Tools', to: '/patient/tools', icon: HeartPulse },
  { label: 'Find Doctors', to: '/patient/doctors', icon: Search },
  { label: 'Consent & Sharing', to: '/patient/sharing', icon: Share2 },
  { label: 'Appointments', to: '/patient/appointments', icon: Calendar },
];

const DOCTOR_NAV: NavItem[] = [
  { label: 'Overview', to: '/doctor/dashboard', icon: LayoutDashboard },
  { label: 'Authorised Patients', to: '/doctor/patients', icon: Users },
  { label: 'Upload Report', to: '/doctor/upload', icon: Upload },
  { label: 'Record Conflicts', to: '/doctor/conflicts', icon: AlertTriangle },
  { label: 'Review Workspace', to: '/doctor/verification', icon: ClipboardCheck },
  { label: 'Appointments', to: '/doctor/appointments', icon: Calendar },
  { label: 'My Profile', to: '/doctor/profile', icon: UserCog },
];

const ADMIN_NAV: NavItem[] = [
  { label: 'Overview', to: '/admin/dashboard', icon: LayoutDashboard },
  { label: 'Patients & Users', to: '/admin/users', icon: Users },
  { label: 'Doctor Profiles', to: '/admin/doctors', icon: Stethoscope },
];

export const DashboardLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout, systemStatus } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!user) return null;

  const navItems =
    user.role === 'doctor' ? DOCTOR_NAV : user.role === 'admin' ? ADMIN_NAV : PATIENT_NAV;

  const roleTitle =
    user.role === 'doctor'
      ? 'Doctor Workspace'
      : user.role === 'admin'
      ? 'Admin Console'
      : 'Patient Portal';

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0B1730] text-white">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <Link to="/" onClick={() => setMobileOpen(false)}>
          <BrandLogo variant="light" />
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-5 pt-5 pb-2">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-400/25 bg-teal-500/10 px-2.5 py-1 text-[11px] font-medium text-teal-300">
          <Activity className="h-3 w-3" />
          {roleTitle}
        </span>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3">
        {navItems.map((item) => {
          const active =
            location.pathname === item.to ||
            (item.to !== '/patient/dashboard' &&
              item.to !== '/doctor/dashboard' &&
              item.to !== '/admin/dashboard' &&
              location.pathname.startsWith(item.to + '/'));
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={cn(
                'relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
                active ? 'text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'
              )}
            >
              {active && (
                <motion.span
                  layoutId={`sidebar-active-${user.role}`}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-teal-500/25 to-cyan-500/10 ring-1 ring-teal-400/30"
                />
              )}
              <Icon className={cn('relative h-4 w-4 shrink-0', active && 'text-teal-300')} />
              <span className="relative">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* Honest runtime status + safety notice */}
      <div className="mx-3 mb-3 rounded-xl border border-white/10 bg-white/5 p-3 text-[11px] text-slate-300">
        <div className="flex items-center justify-between">
          <span className="font-medium text-slate-200">Data Engine</span>
          <span className="text-teal-300">
            {systemStatus?.database_backend?.includes('postgres') ? 'PostgreSQL' : 'SQLite Local'}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between">
          <span className="font-medium text-slate-200">AI Extractor</span>
          <span className={systemStatus?.gemini_configured ? 'text-teal-300' : 'text-amber-300'}>
            {systemStatus?.gemini_configured ? 'Gemini Live' : 'PyMuPDF Parser'}
          </span>
        </div>
      </div>

      {/* User Footer */}
      <div className="border-t border-white/10 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-teal-500/20 text-xs font-bold text-teal-200 ring-1 ring-teal-400/30">
            {initials(user.full_name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user.full_name}</p>
            <p className="truncate text-xs text-slate-400">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F7FB]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[264px] shrink-0 lg:fixed lg:inset-y-0 lg:flex lg:flex-col">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-[#0B1730]/60 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -272 }}
              animate={{ x: 0 }}
              exit={{ x: -272 }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="relative z-10 w-[264px] max-w-[82vw]"
            >
              {renderSidebarContent()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
              <ShieldAlert className="h-3.5 w-3.5 text-teal-600" />
              <span>
                Evidence-linked clinical memory only. No AI diagnosis or treatment recommendations.
              </span>
            </div>
            <div className="sm:hidden">
              <BrandLogo compact />
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user.role === 'doctor' && (
              <span className="hidden md:inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                Verification: Post-hackathon
              </span>
            )}
            <span className="inline-flex items-center rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-800 capitalize">
              {user.role}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
};
