import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function LoginScreen() {
  const { signInWithGoogle, loading, error } = useAuth();

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      {/* Left Architectural Visual Panel */}
      <div className="relative hidden lg:flex lg:col-span-7 flex-col justify-between p-12 bg-[#0F2744] text-white overflow-hidden">
        <img
          src="/src/assets/images/login_retail_hero_1798808189943.jpg"
          alt="Modern flagship retail store interior"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#091729]/95 via-[#0F2744]/65 to-[#0F2744]/50" />

        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/assets/aistudio/qhiam-logo-300x300_b3345ab7.jpg"
            alt="QHIAM logo"
            className="h-11 w-11 rounded-md object-cover shrink-0 border border-white/20"
          />
          <p className="font-display text-lg font-bold tracking-tight text-white">
            Retail Operations Excellence
          </p>
        </div>

        <div className="relative z-10 max-w-xl">
          <h1 className="font-display text-4xl font-semibold tracking-tight leading-tight text-white mb-4 [text-wrap:balance]">
            Structured multi-outlet audits and field operations control.
          </h1>
          <p className="text-base text-slate-200 leading-relaxed mb-8">
            Conduct mobile-first store inspections across categories A to L, capture photo
            evidence, monitor compliance scores, and drive corrective actions to verified closure.
          </p>
          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-white/20 text-sm">
            <div>
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">12</p>
              <p className="text-slate-300 mt-0.5">Audit categories</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">89</p>
              <p className="text-slate-300 mt-0.5">Standard checkpoints</p>
            </div>
            <div>
              <p className="font-mono tabular-nums text-2xl font-semibold text-white">5</p>
              <p className="text-slate-300 mt-0.5">Operational roles</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-5 flex flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 bg-white">
        <div className="w-full max-w-sm mx-auto">
          <div className="flex items-center gap-3 mb-7">
            <img
              src="/assets/aistudio/qhiam-logo-300x300_b3345ab7.jpg"
              alt="QHIAM logo"
              className="h-12 w-12 rounded-md object-cover shrink-0 border border-slate-200"
            />
            <p className="lg:hidden font-display text-lg font-bold tracking-tight text-[#0F2744]">
              Retail Operations Excellence
            </p>
          </div>

          <p className="text-xs font-medium text-[#0D9488] mb-2">Enterprise Operations Portal</p>
          <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight mb-2">
            Sign in to continue
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed mb-8">
            Use your corporate Google account to access assigned outlets, site visits, inspection
            checklists, and corrective action records.
          </p>

          {error && (
            <div className="mb-6 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={loading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md transition-colors disabled:opacity-60 cursor-pointer"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#ffffff"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            {loading ? 'Signing in…' : 'Sign in with Google'}
          </button>

          <div className="mt-8 pt-6 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Protected by role-based access control. New accounts are provisioned as Outlet
              Managers until assigned a higher role by your Super Admin.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
