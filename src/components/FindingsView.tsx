import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X, CheckSquare } from 'lucide-react';
import {
  ActionStatus,
  Finding,
  InspectionTemplate,
  Outlet,
  RiskLevel,
  StaffDirectoryEntry,
  UserProfile,
} from '../types';
import {
  createCorrectiveAction,
  createFinding,
  deleteFinding,
  updateFinding,
} from '../services/firestoreService';
import { formatDateShort, generateRef } from '../lib/scoring';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';
import { SeverityText, StatusText } from './StatusText';
import { ConfirmDialog } from './ConfirmDialog';

interface FindingsViewProps {
  findings: Finding[];
  outlets: Outlet[];
  template: InspectionTemplate;
  staff: StaffDirectoryEntry[];
  actor: UserProfile;
  canManageOps: boolean;
  isSuperAdmin: boolean;
  onRefresh: () => Promise<void>;
}

export function FindingsView({
  findings,
  outlets,
  template,
  staff,
  actor,
  canManageOps,
  isSuperAdmin,
  onRefresh,
}: FindingsViewProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [outletFilter, setOutletFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Finding | null>(null);

  const [outletId, setOutletId] = useState('');
  const [categoryId, setCategoryId] = useState('cat_a');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<RiskLevel>('high');
  const [rootCause, setRootCause] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [responsiblePerson, setResponsiblePerson] = useState('');
  const [targetDate, setTargetDate] = useState(() =>
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return findings.filter((f) => {
      if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (outletFilter !== 'all' && f.outletId !== outletFilter) return false;
      if (!q) return true;
      return (
        f.findingRef.toLowerCase().includes(q) ||
        f.outletName.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        (f.categoryName || '').toLowerCase().includes(q)
      );
    });
  }, [findings, search, severityFilter, statusFilter, outletFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const outlet = outlets.find((o) => o.id === outletId);
    const cat = template.categories.find((c) => c.id === categoryId);
    if (!outlet || !description.trim()) {
      showToast('Select an outlet and describe the finding.', 'error');
      return;
    }
    setSaving(true);
    try {
      const fRef = generateRef('FND', findings.length + 1);
      await createFinding(
        {
          findingRef: fRef,
          outletId: outlet.id,
          outletCode: outlet.outletCode,
          outletName: outlet.outletName,
          region: outlet.region,
          categoryId: cat?.id || '',
          categoryName: cat?.name || '',
          description: description.trim(),
          severity,
          rootCause: rootCause.trim(),
          recommendation: recommendation.trim(),
          responsiblePerson: responsiblePerson.trim() || outlet.managerName || '',
          targetDate,
          status: 'open',
          photoIds: [],
        },
        actor
      );
      showToast(`Logged finding ${fRef}.`);
      setModalOpen(false);
      setDescription('');
      setRootCause('');
      setRecommendation('');
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateActionFromFinding = async (f: Finding) => {
    try {
      const aRef = generateRef('CA');
      await createCorrectiveAction(
        {
          actionRef: aRef,
          findingId: f.id,
          findingRef: f.findingRef,
          visitId: f.visitId,
          inspectionId: f.inspectionId,
          outletId: f.outletId,
          outletCode: f.outletCode,
          outletName: f.outletName,
          region: f.region,
          categoryName: f.categoryName,
          problemDescription: f.description,
          requiredAction: f.recommendation || `Resolve ${f.findingRef} and provide completion evidence.`,
          responsiblePerson: f.responsiblePerson || 'Outlet Manager',
          responsibleUserId: f.responsibleUserId || '',
          assignedBy: actor.displayName,
          dateAssigned: new Date().toISOString().slice(0, 10),
          dueDate: f.targetDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
          priority: f.severity,
          status: 'open',
          beforePhotoIds: f.photoIds || [],
          completionPhotoIds: [],
        },
        actor
      );
      showToast(`Created corrective action ${aRef} linked to ${f.findingRef}.`);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleStatusChange = async (f: Finding, status: ActionStatus) => {
    try {
      await updateFinding(f.id, { status }, actor);
      showToast(`Updated ${f.findingRef} status.`);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteFinding(confirmDelete, actor);
      showToast(`Deleted ${confirmDelete.findingRef}.`);
      setConfirmDelete(null);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Findings Register
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Track observations, root causes, severity classification, and linked corrective actions.
          </p>
        </div>
        {canManageOps && (
          <button
            onClick={() => {
              setOutletId(outlets[0]?.id || '');
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Log Finding
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ref, outlet, category, or description…"
            className="w-full h-9 pl-9 pr-3 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-[#0D9488]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-md bg-white"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-md bg-white"
          >
            <option value="all">All Status</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="completed">Completed</option>
            <option value="closed">Closed</option>
          </select>
          <select
            value={outletFilter}
            onChange={(e) => setOutletFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-md bg-white"
          >
            <option value="all">All Outlets</option>
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>{o.outletName}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No findings match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-3 px-4 font-medium">Finding</th>
                  <th className="py-3 px-4 font-medium">Outlet & Category</th>
                  <th className="py-3 px-4 font-medium">Severity</th>
                  <th className="py-3 px-4 font-medium">Owner / Target</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50 align-top">
                    <td className="py-3 px-4 max-w-md">
                      <p className="font-mono text-xs text-[#0D9488] font-medium">{f.findingRef}</p>
                      <p className="text-slate-900 mt-0.5 leading-snug">{f.description}</p>
                      {f.recommendation && (
                        <p className="text-xs text-slate-500 mt-1">Rec: {f.recommendation}</p>
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{f.outletName}</p>
                      <p className="text-xs text-slate-500">{f.categoryName || 'General'}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <SeverityText severity={f.severity} />
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700">
                      <p>{f.responsiblePerson || 'Unassigned'}</p>
                      <p className="text-slate-500 tabular-nums mt-0.5">{formatDateShort(f.targetDate)}</p>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {canManageOps ? (
                        <select
                          value={f.status}
                          onChange={(e) => handleStatusChange(f, e.target.value as ActionStatus)}
                          className="h-8 px-2 text-xs border border-slate-200 rounded bg-white"
                        >
                          <option value="open">Open</option>
                          <option value="in_progress">In Progress</option>
                          <option value="pending_verification">Pending Verification</option>
                          <option value="completed">Completed</option>
                          <option value="closed">Closed</option>
                        </select>
                      ) : (
                        <StatusText status={f.status} />
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {canManageOps && (
                          <button
                            onClick={() => handleCreateActionFromFinding(f)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F2744] border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                            title="Create corrective action"
                          >
                            <CheckSquare className="h-3.5 w-3.5" />
                            Create Action
                          </button>
                        )}
                        {isSuperAdmin && (
                          <button
                            onClick={() => setConfirmDelete(f)}
                            className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                            title="Delete finding"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <form onSubmit={handleCreate} className="w-full max-w-xl bg-white border border-slate-200 rounded-lg overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">Log Observation / Finding</h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Outlet *</label>
                  <select
                    required
                    value={outletId}
                    onChange={(e) => setOutletId(e.target.value)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="">Select outlet…</option>
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>{o.outletCode} — {o.outletName}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {template.categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.code}. {c.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Severity *</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as RiskLevel)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target Date</label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Finding Description *</label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Root Cause</label>
                <input
                  value={rootCause}
                  onChange={(e) => setRootCause(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Recommended Improvement</label>
                <textarea
                  rows={2}
                  value={recommendation}
                  onChange={(e) => setRecommendation(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Responsible Person</label>
                <input
                  list="finding-staff-list"
                  value={responsiblePerson}
                  onChange={(e) => setResponsiblePerson(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                />
                <datalist id="finding-staff-list">
                  {staff.map((s) => (
                    <option key={s.uid} value={s.displayName} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md bg-white">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F2744] rounded-md disabled:opacity-60">
                {saving ? 'Saving…' : 'Save Finding'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Finding"
        description={`Delete finding ${confirmDelete?.findingRef}?`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
