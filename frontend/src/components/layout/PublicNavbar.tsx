import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../ui/BrandLogo';
import { useAuth } from '../../context/AuthContext';

export const PublicNavbar: React.FC = () => {
  const { user, roleHomePath } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/">
          <BrandLogo />
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          <a href="#how-it-works" className="text-sm font-medium text-slate-600 hover:text-[#0B1730]">
            How it works
          </a>
          <a href="#features" className="text-sm font-medium text-slate-600 hover:text-[#0B1730]">
            Capabilities
          </a>
          <a href="#safety" className="text-sm font-medium text-slate-600 hover:text-[#0B1730]">
            Evidence & Safety
          </a>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <Link
              to={roleHomePath(user.role)}
              className="rounded-xl bg-[#0B1730] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112246]"
            >
              Open {user.role === 'doctor' ? 'Doctor' : user.role === 'admin' ? 'Admin' : 'Patient'} Portal
            </Link>
          ) : (
            <>
              <Link
                to="/auth?role=patient"
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-[#0B1730] transition hover:border-teal-300 hover:bg-teal-50/40"
              >
                Sign In
              </Link>
              <Link
                to="/auth?mode=register&role=patient"
                className="rounded-xl bg-[#0B1730] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#112246]"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
          aria-label="Toggle menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden space-y-3">
          <a
            href="#how-it-works"
            onClick={() => setOpen(false)}
            className="block text-sm font-medium text-slate-700"
          >
            How it works
          </a>
          <a
            href="#features"
            onClick={() => setOpen(false)}
            className="block text-sm font-medium text-slate-700"
          >
            Capabilities
          </a>
          <a
            href="#safety"
            onClick={() => setOpen(false)}
            className="block text-sm font-medium text-slate-700"
          >
            Evidence & Safety
          </a>
          <div className="flex flex-col gap-2 pt-2 border-t border-slate-100">
            <Link
              to="/auth?role=patient"
              onClick={() => setOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-center text-sm font-semibold text-[#0B1730]"
            >
              Patient Entry
            </Link>
            <Link
              to="/auth?role=doctor"
              onClick={() => setOpen(false)}
              className="rounded-xl bg-[#0B1730] px-4 py-2.5 text-center text-sm font-semibold text-white"
            >
              Doctor Entry
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};
