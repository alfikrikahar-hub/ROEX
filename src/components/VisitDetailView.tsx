import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Plus,
  Trash2,
  FileDown,
  Printer,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  X,
} from 'lucide-react';
import {
  CorrectiveAction,
  Finding,
  InspectionTemplate,
  Outlet,
  OutletInspection,
  SiteVisit,
  UserProfile,
} from '../types';
import {
  addOutletToVisit,
  createAuditReportRecord,
  removeOutletFromVisit,
  submitSiteVisit,
} from '../services/firestoreService';
import { exportVisitPdf } from '../lib/exportUtils';
import { formatDateShort } from '../lib/scoring';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';
import { GradeText, ScoreText, StatusText } from './StatusText';
import { ConfirmDialog } from './ConfirmDialog';

interface VisitDetailViewProps {
  visit: SiteVisit;
  inspections: OutletInspection[];
  outlets: Outlet[];
  findings: Finding[];
  actions: CorrectiveAction[];
  template: InspectionTemplate;
  actor: UserProfile;
  canManageOps: boolean;
  companyName?: string;
  onBack: () => void;
  onOpenInspection: (inspection: OutletInspection) => void;
  onRefresh: () => Promise<void>;
}

export function VisitDetailView({
  visit,
  inspections,
  outlets,
  findings,
  actions,
  template,
  actor,
  canManageOps,
  companyName,
  onBack,
  onOpenInspection,
  onRefresh,
}: VisitDetailViewProps) {
  const { showToast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<OutletInspection | null>(null);
  const [overallRemarks, setOverallRemarks] = useState(visit.overallRemarks || '');
  const [submitConfirm, setSubmitConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const visitInspections = useMemo(
    () => inspections.filter((i) => i.visitId === visit.id),
    [inspections, visit.id]
  );
  const visitFindings = useMemo(
    () => findings.filter((f) => f.visitId === visit.id),
    [findings, visit.id]
  );
  const visitActions = useMemo(
    () => actions.filter((a) => a.visitId === visit.id),
    [actions, visit.id]
  );

  const availableOutlets = useMemo(
    () => outlets.filter((o) => o.status === 'active' && !visit.outletIds.includes(o.id)),
    [outlets, visit.outletIds]
  );

  const completedCount = visitInspections.filter((i) => i.status === 'submitted').length;
  const progressPct = visitInspections.length > 0 ? Math.round((completedCount / visitInspections.length) * 100) : 0;
  const scored = visitInspections.filter((i) => i.grade !== 'Pending');
  const avgScore =
    scored.length > 0
      ? Number((scored.reduce((s, i) => s + i.overallScore, 0) / scored.length).toFixed(1))
      : 0;
  const criticalTotal = visitInspections.reduce((s, i) => s + (i.criticalFindingsCount || 0), 0);

  const handleAddOutlet = async () => {
    const outlet = outlets.find((o) => o.id === selectedOutletId);
    if (!outlet) return;
    setAdding(true);
    try {
      await addOutletToVisit(
        visit,
        outlet,
        visitInspections.length,
        template.id,
        template.version,
        actor
      );
      showToast(`Added ${outlet.outletName} to ${visit.visitRef}.`);
      setAddOpen(false);
      setSelectedOutletId('');
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveOutlet = async () => {
    if (!removing) return;
    try {
      await removeOutletFromVisit(visit, removing, actor);
      showToast(`Removed ${removing.outletName} from visit.`);
      setRemoving(null);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleSubmitVisit = async () => {
    setSubmitting(true);
    try {
      await submitSiteVisit(visit, visitInspections, overallRemarks, actor);
      await createAuditReportRecord(
        {
          reportRef: `RPT-${visit.visitRef.replace(/^RV-/, '')}`,
          reportType: 'site_visit',
          title: `${visit.visitRef} — ${visit.title}`,
          visitId: visit.id,
          region: visit.region,
          overallScore: avgScore,
          grade: avgScore >= 90 ? 'Excellent' : avgScore >= 80 ? 'Good' : avgScore >= 70 ? 'Needs Improvement' : 'Unsatisfactory',
          criticalCount: criticalTotal,
        },
        actor
      );
      showToast(`Submitted overall visit report ${visit.visitRef}.`);
      setSubmitConfirm(false);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportPdf = () => {
    exportVisitPdf({
      visit: { ...visit, completedCount, averageScore: avgScore },
      inspections: visitInspections,
      findings: visitFindings,
      actions: visitActions,
      companyName,
    });
    showToast('Downloaded site visit PDF report.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 no-print">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-2 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Site Visits
          </button>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-mono text-xs font-semibold text-[#0D9488]">{visit.visitRef}</span>
            <span className="text-slate-300">·</span>
            <StatusText status={visit.status} />
          </div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight mt-0.5">
            {visit.title}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {formatDateShort(visit.visitDate)} · Inspector: {visit.inspectorName} · Region: {visit.region || '—'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            Export PDF
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          {canManageOps && visit.status !== 'submitted' && (
            <button
              onClick={() => setSubmitConfirm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Submit Visit Report
            </button>
          )}
        </div>
      </div>

      {/* Visit KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Completion Progress</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {completedCount}/{visitInspections.length}
          </p>
          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mt-2">
            <div className="h-full bg-[#0D9488]" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Average Audit Score</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {scored.length > 0 ? `${avgScore.toFixed(1)}%` : '—'}
          </p>
          <p className="text-xs text-slate-500 mt-1">{scored.length} scored outlet(s)</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Critical Findings</p>
          <p className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${criticalTotal > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {criticalTotal}
          </p>
          <p className="text-xs text-slate-500 mt-1">Flagged across outlets</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Corrective Actions</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">
            {visitActions.length}
          </p>
          <p className="text-xs text-slate-500 mt-1">{visitFindings.length} total findings</p>
        </div>
      </div>

      {/* Outlets in this visit */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Outlets in This Site Visit ({visitInspections.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Start or continue any outlet inspection independently. Scores and evidence are saved per outlet.
            </p>
          </div>
          {canManageOps && visit.status !== 'submitted' && availableOutlets.length > 0 && (
            <button
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2744] bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap shrink-0 no-print"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Outlet
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {visitInspections.map((insp) => {
            const pct = insp.totalItems ? Math.round(((insp.answeredItems || 0) / insp.totalItems) * 100) : 0;
            return (
              <div
                key={insp.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs mb-0.5">
                    <span className="font-mono text-[#0D9488] font-medium">{insp.inspectionRef}</span>
                    <span className="text-slate-300">·</span>
                    <StatusText status={insp.status} />
                    {(insp.criticalFindingsCount || 0) > 0 && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                          <AlertTriangle className="h-3 w-3" />
                          {insp.criticalFindingsCount} critical
                        </span>
                      </>
                    )}
                  </div>
                  <p className="font-medium text-slate-900 text-base">
                    {insp.outletName}{' '}
                    <span className="font-mono text-xs text-slate-500 font-normal">({insp.outletCode})</span>
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {insp.region || '—'} · {insp.state || '—'} · Answered {insp.answeredItems || 0}/{insp.totalItems || 89} ({pct}%)
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-5 shrink-0">
                  <div className="text-right">
                    <div className="text-lg">
                      <ScoreText score={insp.overallScore} grade={insp.grade} />
                    </div>
                    <GradeText grade={insp.grade} />
                  </div>
                  <div className="flex items-center gap-2 no-print">
                    <button
                      onClick={() => onOpenInspection(insp)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md cursor-pointer whitespace-nowrap"
                    >
                      {insp.status === 'submitted'
                        ? 'View Report'
                        : insp.status === 'in_progress'
                          ? 'Continue'
                          : 'Start Audit'}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    {canManageOps && visit.status !== 'submitted' && insp.status !== 'submitted' && (
                      <button
                        onClick={() => setRemoving(insp)}
                        className="p-2 text-slate-400 hover:text-red-700 rounded cursor-pointer"
                        title="Remove outlet from visit"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Overall Visit Remarks */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <label className="block font-display text-sm font-semibold text-slate-900 mb-2">
          Overall Site Visit Remarks
        </label>
        <textarea
          rows={3}
          disabled={!canManageOps || visit.status === 'submitted'}
          value={overallRemarks}
          onChange={(e) => setOverallRemarks(e.target.value)}
          placeholder="Summary commentary covering all outlets inspected in this session…"
          className="w-full px-3 py-2 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-[#0D9488] disabled:bg-slate-50 disabled:text-slate-600"
        />
      </div>

      {/* Add Outlet Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-lg font-semibold text-slate-900">Add Outlet to Visit</h2>
              <button onClick={() => setAddOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Select Outlet</label>
            <select
              value={selectedOutletId}
              onChange={(e) => setSelectedOutletId(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-md bg-white mb-5"
            >
              <option value="">Choose an outlet…</option>
              {availableOutlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.outletCode} — {o.outletName} ({o.region})
                </option>
              ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setAddOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={!selectedOutletId || adding}
                onClick={handleAddOutlet}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md disabled:opacity-60"
              >
                {adding ? 'Adding…' : 'Add Outlet'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove Outlet from Visit"
        description={`Remove "${removing?.outletName}" from ${visit.visitRef}? Its draft inspection record will be deleted.`}
        confirmLabel="Remove Outlet"
        destructive
        onConfirm={handleRemoveOutlet}
        onCancel={() => setRemoving(null)}
      />

      <ConfirmDialog
        open={submitConfirm}
        title="Submit Overall Visit Report"
        description={`Submit ${visit.visitRef} with ${completedCount}/${visitInspections.length} outlet inspections completed? Submitted visit reports are logged in the audit trail.`}
        confirmLabel="Submit Report"
        busy={submitting}
        onConfirm={handleSubmitVisit}
        onCancel={() => setSubmitConfirm(false)}
      />
    </div>
  );
}
