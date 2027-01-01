import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

export function LoginScreen() {
  const { signInWithGoogle, loading, error } = useAuth();

  return (
    <div className="min-h-screen bg-[#F4F6F9] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand / Hero Panel */}
      <div className="hidden lg:flex lg:col-span-7 relative overflow-hidden bg-[#0F2744] text-white flex-col justify-between p-12">
        <img
          src="/src/assets/images/login_retail_hero_1798808189943.jpg"
          alt="Modern retail store operations"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0F2744] via-[#0F2744]/80 to-[#0F2744]/60" />

        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/assets/aistudio/qhiam-logo-300x300_b3345ab7.jpg"
            alt="QHIAM logo"
            className="h-11 w-11 rounded-lg object-cover border border-white/20"
          />
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-white">
              Retail Operations Excellence
            </p>
            <p className="text-xs text-slate-300">Multi-Outlet Site Visit & Audit Platform</p>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5EEAD4]">
            Field Inspections · Compliance · Corrective Actions
          </p>
          <h1 className="font-display text-4xl font-semibold tracking-tight leading-tight text-white">
            Structured outlet audits from the store floor to Head Office.
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            Conduct multi-outlet site visit sessions, score 12 operational pillars (A–L), capture
            photographic evidence, track corrective actions to closure, and export audit-ready
            reports in real time.
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-6 text-xs text-slate-300">
          <span>12 Audit Categories (A–L)</span>
          <span>·</span>
          <span>Multi-Outlet Sessions</span>
          <span>·</span>
          <span>PDF & CSV Reporting</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 bg-white">
        <div className="w-full max-w-sm space-y-6">
          <div className="space-y-3">
            <img
              src="/assets/aistudio/qhiam-logo-300x300_b3345ab7.jpg"
              alt="QHIAM logo"
              className="h-12 w-12 rounded-lg object-cover border border-slate-200"
            />
            <div>
              <p className="text-xs font-semibold text-[#0D9488] tracking-wide">
                Enterprise Operations Portal
              </p>
              <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight mt-1">
                Sign in to continue
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Use your corporate Google account to access assigned outlets, site visits,
                inspection checklists, and corrective action records.
              </p>
            </div>
          </div>

          {error && (
            <div className="p-3.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md leading-relaxed break-words">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={loading}
            className="w-full h-11 inline-flex items-center justify-center gap-2.5 px-4 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] disabled:opacity-60 rounded-md transition-colors cursor-pointer"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>{loading ? 'Signing in…' : 'Sign in with Google'}</span>
          </button>

          <div className="pt-4 border-t border-slate-200 flex items-start gap-2.5 text-xs text-slate-500 leading-relaxed">
            <ShieldCheck className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Protected by role-based access control. New accounts are provisioned with Outlet
              Manager access until updated by a Super Admin.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
