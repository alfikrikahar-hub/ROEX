import React from 'react';
import {
  LayoutDashboard,
  ClipboardList,
  Store,
  AlertTriangle,
  CheckSquare,
  GitCompareArrows,
  FileBarChart2,
  Camera,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
} from 'lucide-react';
import { AppView } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_LABELS } from '../constants/defaultTemplate';

interface AppShellProps {
  activeView: AppView;
  breadcrumb: string;
  onNavigate: (view: AppView) => void;
  onNewVisit?: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AppView;
  label: string;
  icon: React.FC<{ className?: string }>;
  hideForOutletManager?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'visits', label: 'Site Visits', icon: ClipboardList, hideForOutletManager: true },
  { id: 'outlets', label: 'Outlet Directory', icon: Store },
  { id: 'findings', label: 'Findings Register', icon: AlertTriangle },
  { id: 'actions', label: 'Corrective Actions', icon: CheckSquare },
  { id: 'compare', label: 'Compare Outlets', icon: GitCompareArrows, hideForOutletManager: true },
  { id: 'photos', label: 'Photo Evidence', icon: Camera },
  { id: 'reports', label: 'Reports & Export', icon: FileBarChart2 },
  { id: 'settings', label: 'Admin & Settings', icon: Settings },
];

export function AppShell({ activeView, breadcrumb, onNavigate, onNewVisit, children }: AppShellProps) {
  const { profile, signOut, canManageOps } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const visibleItems = NAV_ITEMS.filter((item) => {
    if (profile?.role === 'outlet_manager' && item.hideForOutletManager) return false;
    return true;
  });

  const handleNav = (view: AppView) => {
    onNavigate(view);
    setMobileOpen(false);
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#0F2744] text-slate-200">
      {/* Brand Zone */}
      <div className="px-5 h-16 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer min-w-0"
        >
          <img
            src="/assets/aistudio/qhiam-logo-300x300_b3345ab7.jpg"
            alt="QHIAM logo"
            className="h-9 w-9 rounded-md object-cover shrink-0 border border-white/15"
          />
          <span className="font-display text-sm font-bold tracking-tight text-white whitespace-nowrap truncate">
            Retail Operations
          </span>
        </button>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden text-slate-300 hover:text-white p-1"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Nav List */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isCurrent =
            activeView === item.id ||
            (item.id === 'visits' && (activeView === 'visit_detail' || activeView === 'inspection'));
          return (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isCurrent
                  ? 'bg-[#1A3B63] text-white'
                  : 'text-slate-300 hover:bg-white/8 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0 opacity-85" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account Block */}
      <div className="p-4 border-t border-white/10 shrink-0">
        <div className="flex items-center gap-3 mb-3">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-full object-cover shrink-0 border border-white/20"
            />
          ) : (
            <div className="h-9 w-9 rounded-full bg-[#0D9488] text-white flex items-center justify-center text-xs font-semibold shrink-0">
              {(profile?.displayName || 'U').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{profile?.displayName}</p>
            <p className="text-xs text-slate-300 truncate">
              {ROLE_LABELS[profile?.role || ''] || 'User'}
              {profile?.role === 'super_admin' ? ' · All Regions' : ''}
            </p>
          </div>
        </div>
        <button
          onClick={signOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 border border-white/15 rounded-md hover:bg-white/10 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6F9]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen no-print">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-950/45"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-50 w-64 max-w-[82vw] h-full shadow-lg">
            {navContent}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary CTA on right */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <p className="font-display text-sm font-semibold text-slate-900 truncate">
              {breadcrumb}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {canManageOps && onNewVisit && (
              <button
                onClick={onNewVisit}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Site Visit</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <div className="hidden print:flex items-center gap-3 pb-4 mb-5 border-b border-slate-300">
            <img
              src="/assets/aistudio/qhiam-logo-300x300_b3345ab7.jpg"
              alt="QHIAM logo"
              className="h-10 w-10 rounded-md object-cover shrink-0"
            />
            <div>
              <p className="font-display text-base font-bold text-[#0F2744]">Retail Operations Excellence</p>
              <p className="text-xs text-slate-600">{breadcrumb}</p>
            </div>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
