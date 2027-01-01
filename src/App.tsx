import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider, useToast } from './contexts/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { AppShell } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { OutletsView } from './components/OutletsView';
import { SiteVisitsView } from './components/SiteVisitsView';
import { VisitDetailView } from './components/VisitDetailView';
import { InspectionFormView } from './components/InspectionFormView';
import { FindingsView } from './components/FindingsView';
import { CorrectiveActionsView } from './components/CorrectiveActionsView';
import { CompareOutletsView } from './components/CompareOutletsView';
import { PhotosGalleryView } from './components/PhotosGalleryView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import {
  AppSettings,
  AppView,
  CorrectiveAction,
  Finding,
  InspectionTemplate,
  Outlet,
  OutletInspection,
  PhotoEvidence,
  SiteVisit,
  StaffDirectoryEntry,
} from './types';
import {
  buildLocalFallbackTemplate,
  fetchActiveTemplate,
  fetchAllInspections,
  fetchAppSettings,
  fetchCorrectiveActions,
  fetchFindings,
  fetchOutlets,
  fetchPhotoEvidence,
  fetchSiteVisits,
  fetchStaffDirectory,
  syncSuperAdminAssignments,
} from './services/firestoreService';
import { getFriendlyErrorMessage } from './lib/firebase';

const VIEW_LABELS: Record<AppView, string> = {
  dashboard: 'Dashboard',
  visits: 'Site Visits',
  visit_detail: 'Site Visit Session',
  inspection: 'Outlet Inspection',
  outlets: 'Outlet Directory',
  findings: 'Findings Register',
  actions: 'Corrective Actions',
  compare: 'Multi-Outlet Comparison',
  reports: 'Reports & Export',
  photos: 'Photo Evidence',
  settings: 'Admin & Settings',
};

function AppContent() {
  const { profile, authReady, canManageOps, isSuperAdmin, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [view, setView] = useState<AppView>('dashboard');
  const [dataLoading, setDataLoading] = useState(true);
  const [createVisitTrigger, setCreateVisitTrigger] = useState(0);

  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [visits, setVisits] = useState<SiteVisit[]>([]);
  const [inspections, setInspections] = useState<OutletInspection[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [actions, setActions] = useState<CorrectiveAction[]>([]);
  const [photos, setPhotos] = useState<PhotoEvidence[]>([]);
  const [staff, setStaff] = useState<StaffDirectoryEntry[]>([]);
  const [template, setTemplate] = useState<InspectionTemplate>(buildLocalFallbackTemplate());
  const [settings, setSettings] = useState<AppSettings | null>(null);

  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [selectedInspectionId, setSelectedInspectionId] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    if (!profile) return;
    setDataLoading(true);
    try {
      const [
        outletList,
        visitList,
        inspList,
        findingList,
        actionList,
        photoList,
        staffList,
        tplDoc,
        settingsDoc,
      ] = await Promise.all([
        fetchOutlets(profile),
        fetchSiteVisits(profile),
        fetchAllInspections(profile),
        fetchFindings(profile),
        fetchCorrectiveActions(profile),
        fetchPhotoEvidence(profile),
        fetchStaffDirectory(),
        fetchActiveTemplate(),
        fetchAppSettings(),
      ]);

      let syncedOutlets = outletList;
      if (profile.role === 'super_admin') {
        const syncResult = await syncSuperAdminAssignments(profile, outletList);
        syncedOutlets = syncResult.updatedOutlets;
        if (syncResult.profileChanged) {
          await refreshProfile();
        }
      }

      setOutlets(syncedOutlets);
      setVisits(visitList);
      setInspections(inspList);
      setFindings(findingList);
      setActions(actionList);
      setPhotos(photoList);
      setStaff(staffList);
      setTemplate(tplDoc || buildLocalFallbackTemplate());
      setSettings(settingsDoc);
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setDataLoading(false);
    }
  }, [profile, showToast, refreshProfile]);

  useEffect(() => {
    if (authReady && profile) {
      loadWorkspace();
    }
  }, [authReady, profile?.uid]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center">
        <div className="text-center">
          <div className="h-7 w-7 border-2 border-[#0F2744] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-600">Loading Retail Operations Excellence…</p>
        </div>
      </div>
    );
  }

  if (!profile) {
    return <LoginScreen />;
  }

  const selectedVisit = visits.find((v) => v.id === selectedVisitId) || null;
  const selectedInspection = inspections.find((i) => i.id === selectedInspectionId) || null;
  const siblingInspections = selectedInspection
    ? inspections.filter((i) => i.visitId === selectedInspection.visitId)
    : [];

  const breadcrumb =
    view === 'visit_detail' && selectedVisit
      ? `Site Visits / ${selectedVisit.visitRef}`
      : view === 'inspection' && selectedInspection
        ? `${selectedInspection.visitRef} / ${selectedInspection.outletCode}`
        : VIEW_LABELS[view];

  const handleNewVisitFromTopbar = () => {
    setView('visits');
    setCreateVisitTrigger((n) => n + 1);
  };

  return (
    <AppShell
      activeView={view}
      breadcrumb={breadcrumb}
      onNavigate={(next) => setView(next)}
      onNewVisit={handleNewVisitFromTopbar}
    >
      {dataLoading && outlets.length === 0 ? (
        <div className="space-y-4">
          <div className="h-8 w-64 bg-slate-200/70 rounded animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
            ))}
          </div>
          <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      ) : view === 'dashboard' ? (
        <DashboardView
          outlets={outlets}
          visits={visits}
          inspections={inspections}
          findings={findings}
          actions={actions}
          template={template}
          canManageOps={canManageOps}
          onNavigate={setView}
          onOpenInspection={(insp) => {
            setSelectedInspectionId(insp.id);
            setSelectedVisitId(insp.visitId);
            setView('inspection');
          }}
        />
      ) : view === 'outlets' ? (
        <OutletsView
          outlets={outlets}
          staff={staff}
          actor={profile}
          canManageOps={canManageOps}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadWorkspace}
        />
      ) : view === 'visits' ? (
        <SiteVisitsView
          visits={visits}
          outlets={outlets}
          template={template}
          actor={profile}
          canManageOps={canManageOps}
          isSuperAdmin={isSuperAdmin}
          openCreateTrigger={createVisitTrigger}
          onOpenVisit={(v) => {
            setSelectedVisitId(v.id);
            setView('visit_detail');
          }}
          onRefresh={loadWorkspace}
          onCreatedVisit={(visitId) => {
            setSelectedVisitId(visitId);
            setView('visit_detail');
          }}
        />
      ) : view === 'visit_detail' && selectedVisit ? (
        <VisitDetailView
          visit={selectedVisit}
          inspections={inspections}
          outlets={outlets}
          findings={findings}
          actions={actions}
          template={template}
          actor={profile}
          canManageOps={canManageOps}
          companyName={settings?.companyName}
          onBack={() => setView('visits')}
          onOpenInspection={(insp) => {
            setSelectedInspectionId(insp.id);
            setView('inspection');
          }}
          onRefresh={loadWorkspace}
        />
      ) : view === 'inspection' && selectedInspection ? (
        <InspectionFormView
          inspection={selectedInspection}
          siblingInspections={siblingInspections}
          template={template}
          staff={staff}
          findings={findings}
          actions={actions}
          actor={profile}
          canManageOps={canManageOps}
          companyName={settings?.companyName}
          currencySymbol={settings?.currencySymbol || 'RM'}
          onBack={() => {
            if (selectedVisit) setView('visit_detail');
            else setView('dashboard');
          }}
          onSwitchInspection={(insp) => setSelectedInspectionId(insp.id)}
          onRefresh={loadWorkspace}
        />
      ) : view === 'findings' ? (
        <FindingsView
          findings={findings}
          outlets={outlets}
          template={template}
          staff={staff}
          actor={profile}
          canManageOps={canManageOps}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadWorkspace}
        />
      ) : view === 'actions' ? (
        <CorrectiveActionsView
          actions={actions}
          outlets={outlets}
          photos={photos}
          staff={staff}
          actor={profile}
          canManageOps={canManageOps}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadWorkspace}
        />
      ) : view === 'compare' ? (
        <CompareOutletsView
          visits={visits}
          inspections={inspections}
          findings={findings}
          actions={actions}
          template={template}
          companyName={settings?.companyName}
        />
      ) : view === 'photos' ? (
        <PhotosGalleryView
          photos={photos}
          outlets={outlets}
          actor={profile}
          canManageOps={canManageOps}
          onRefresh={loadWorkspace}
        />
      ) : view === 'reports' ? (
        <ReportsView
          outlets={outlets}
          visits={visits}
          inspections={inspections}
          findings={findings}
          actions={actions}
          companyName={settings?.companyName}
        />
      ) : (
        <SettingsView
          template={template}
          settings={settings}
          outlets={outlets}
          actor={profile}
          isSuperAdmin={isSuperAdmin}
          onRefresh={loadWorkspace}
        />
      )}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
