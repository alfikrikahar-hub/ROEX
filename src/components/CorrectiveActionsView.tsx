import React, { useMemo, useRef, useState } from 'react';
import { Plus, Search, Upload, CheckCircle2, Trash2, X, Camera } from 'lucide-react';
import {
  ActionStatus,
  CorrectiveAction,
  Outlet,
  PhotoEvidence,
  RiskLevel,
  StaffDirectoryEntry,
  UserProfile,
} from '../types';
import {
  createCorrectiveAction,
  createPhotoEvidence,
  deleteCorrectiveAction,
  updateCorrectiveAction,
} from '../services/firestoreService';
import { uploadEvidencePhoto } from '../lib/imageUpload';
import { formatDateShort, generateRef, isOverdue } from '../lib/scoring';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';
import { SeverityText, StatusText } from './StatusText';
import { ConfirmDialog } from './ConfirmDialog';

interface CorrectiveActionsViewProps {
  actions: CorrectiveAction[];
  outlets: Outlet[];
  photos: PhotoEvidence[];
  staff: StaffDirectoryEntry[];
  actor: UserProfile;
  canManageOps: boolean;
  isSuperAdmin: boolean;
  onRefresh: () => Promise<void>;
}

export function CorrectiveActionsView({
  actions,
  outlets,
  photos,
  staff,
  actor,
  canManageOps,
  isSuperAdmin,
  onRefresh,
}: CorrectiveActionsViewProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [activeAction, setActiveAction] = useState<CorrectiveAction | null>(null);
  const [remarks, setRemarks] = useState('');
  const [nextStatus, setNextStatus] = useState<ActionStatus>('in_progress');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<CorrectiveAction | null>(null);

  const [newForm, setNewForm] = useState({
    outletId: '',
    categoryName: '',
    problemDescription: '',
    requiredAction: '',
    responsiblePerson: '',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    priority: 'high' as RiskLevel,
  });

  const evidenceInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return actions.filter((a) => {
      const overdue = isOverdue(a.dueDate, a.status);
      if (statusFilter === 'overdue' && !overdue) return false;
      if (statusFilter !== 'all' && statusFilter !== 'overdue' && a.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && a.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        a.actionRef.toLowerCase().includes(q) ||
        a.outletName.toLowerCase().includes(q) ||
        a.problemDescription.toLowerCase().includes(q) ||
        (a.responsiblePerson || '').toLowerCase().includes(q)
      );
    });
  }, [actions, search, statusFilter, priorityFilter]);

  const overdueCount = actions.filter((a) => isOverdue(a.dueDate, a.status)).length;
  const pendingVerifCount = actions.filter((a) => a.status === 'pending_verification').length;
  const closedCount = actions.filter((a) => a.status === 'closed' || a.status === 'completed').length;

  const openDetail = (a: CorrectiveAction) => {
    setActiveAction(a);
    setRemarks(a.completionRemarks || '');
    setNextStatus(a.status);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const outlet = outlets.find((o) => o.id === newForm.outletId);
    if (!outlet || !newForm.problemDescription.trim() || !newForm.requiredAction.trim()) {
      showToast('Please fill out all required fields.', 'error');
      return;
    }
    setSaving(true);
    try {
      const aRef = generateRef('CA', actions.length + 1);
      await createCorrectiveAction(
        {
          actionRef: aRef,
          outletId: outlet.id,
          outletCode: outlet.outletCode,
          outletName: outlet.outletName,
          region: outlet.region,
          categoryName: newForm.categoryName,
          problemDescription: newForm.problemDescription.trim(),
          requiredAction: newForm.requiredAction.trim(),
          responsiblePerson: newForm.responsiblePerson.trim() || outlet.managerName || '',
          assignedBy: actor.displayName,
          dateAssigned: new Date().toISOString().slice(0, 10),
          dueDate: newForm.dueDate,
          priority: newForm.priority,
          status: 'open',
          beforePhotoIds: [],
          completionPhotoIds: [],
        },
        actor
      );
      showToast(`Assigned corrective action ${aRef}.`);
      setCreateOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEvidenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeAction) return;
    setUploading(true);
    try {
      const up = await uploadEvidencePhoto(file, `${activeAction.outletId}/actions/${activeAction.id}`);
      const photoDoc = await createPhotoEvidence(
        {
          outletId: activeAction.outletId,
          visitId: activeAction.visitId,
          inspectionId: activeAction.inspectionId,
          actionId: activeAction.id,
          photoType: 'completion',
          description: `Completion evidence for ${activeAction.actionRef}`,
          storagePath: up.storagePath,
          downloadUrl: up.downloadUrl,
          fileName: up.fileName,
          contentType: up.contentType,
          sizeBytes: up.sizeBytes,
        },
        actor
      );
      const updatedIds = [...(activeAction.completionPhotoIds || []), photoDoc.id].slice(0, 10);
      await updateCorrectiveAction(
        activeAction.id,
        {
          completionPhotoIds: updatedIds,
          status: activeAction.status === 'open' ? 'in_progress' : activeAction.status,
        },
        actor,
        activeAction.actionRef
      );
      setActiveAction({ ...activeAction, completionPhotoIds: updatedIds });
      showToast('Uploaded completion evidence photo.');
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleUpdateAction = async (overrideStatus?: ActionStatus) => {
    if (!activeAction) return;
    const statusToSave = overrideStatus || nextStatus;
    setSaving(true);
    try {
      const patch: Partial<CorrectiveAction> = {
        status: statusToSave,
        completionRemarks: remarks.trim(),
      };
      if (statusToSave === 'closed') {
        patch.verifiedBy = actor.displayName;
        patch.verifiedById = actor.uid;
        patch.closureDate = new Date().toISOString().slice(0, 10);
      }
      await updateCorrectiveAction(activeAction.id, patch, actor, activeAction.actionRef);
      showToast(
        statusToSave === 'closed'
          ? `Verified and closed ${activeAction.actionRef}.`
          : `Updated ${activeAction.actionRef}.`
      );
      setActiveAction(null);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteCorrectiveAction(confirmDelete, actor);
      showToast(`Deleted ${confirmDelete.actionRef}.`);
      setConfirmDelete(null);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const activeCompletionPhotos = useMemo(() => {
    if (!activeAction) return [];
    const ids = new Set(activeAction.completionPhotoIds || []);
    return photos.filter((p) => ids.has(p.id) || (p.actionId === activeAction.id && p.photoType === 'completion'));
  }, [activeAction, photos]);

  const activeBeforePhotos = useMemo(() => {
    if (!activeAction) return [];
    const ids = new Set(activeAction.beforePhotoIds || []);
    return photos.filter((p) => ids.has(p.id));
  }, [activeAction, photos]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Corrective Action Tracker
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Assign actions, upload completion evidence, and verify closure with overdue monitoring.
          </p>
        </div>
        {canManageOps && (
          <button
            onClick={() => {
              setNewForm({ ...newForm, outletId: outlets[0]?.id || '' });
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            New Corrective Action
          </button>
        )}
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Total Actions</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1">{actions.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Overdue</p>
          <p className={`font-mono tabular-nums text-2xl font-semibold mt-1 ${overdueCount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
            {overdueCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Pending Verification</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-teal-700 mt-1">{pendingVerifCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500 font-medium">Completed / Closed</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">{closedCount}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by ref, outlet, problem, or owner…"
            className="w-full h-9 pl-9 pr-3 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-[#0D9488]"
          />
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-md bg-white"
          >
            <option value="all">All Status</option>
            <option value="overdue">Overdue Only</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="pending_verification">Pending Verification</option>
            <option value="closed">Closed</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium border border-slate-200 rounded-md bg-white"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No corrective actions match your filters.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-3 px-4 font-medium">Action Ref & Requirement</th>
                  <th className="py-3 px-4 font-medium">Outlet</th>
                  <th className="py-3 px-4 font-medium">Owner</th>
                  <th className="py-3 px-4 font-medium">Due Date</th>
                  <th className="py-3 px-4 font-medium">Priority</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((a) => {
                  const overdue = isOverdue(a.dueDate, a.status);
                  return (
                    <tr
                      key={a.id}
                      className={`transition-colors ${overdue ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-3 px-4 max-w-md">
                        <p className="font-mono text-xs text-[#0D9488] font-medium">
                          {a.actionRef}
                          {a.findingRef && <span className="text-slate-400 ml-2">({a.findingRef})</span>}
                        </p>
                        <p className="font-medium text-slate-900 mt-0.5 leading-snug">{a.requiredAction}</p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">{a.problemDescription}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-800">{a.outletName}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-slate-700">{a.responsiblePerson || '—'}</td>
                      <td className={`py-3 px-4 whitespace-nowrap font-mono tabular-nums text-xs ${overdue ? 'text-red-700 font-semibold' : 'text-slate-700'}`}>
                        {formatDateShort(a.dueDate)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <SeverityText severity={a.priority} />
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusText status={a.status} overdue={overdue} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => openDetail(a)}
                            className="px-3 py-1.5 text-xs font-medium text-[#0F2744] border border-slate-300 bg-white rounded hover:bg-slate-50 cursor-pointer"
                          >
                            {a.status === 'closed' ? 'View' : 'Update'}
                          </button>
                          {isSuperAdmin && (
                            <button
                              onClick={() => setConfirmDelete(a)}
                              className="p-1.5 text-slate-400 hover:text-red-700 cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Update / Verify Action Drawer Modal */}
      {activeAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg my-auto overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs text-[#0D9488] font-medium">{activeAction.actionRef}</p>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  {activeAction.outletName}
                </h2>
              </div>
              <button onClick={() => setActiveAction(null)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto text-sm">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-b border-slate-100 pb-4">
                <div>
                  <p className="text-slate-500">Assigned By</p>
                  <p className="font-medium text-slate-900 mt-0.5">{activeAction.assignedBy || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Responsible</p>
                  <p className="font-medium text-slate-900 mt-0.5">{activeAction.responsiblePerson || '—'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Due Date</p>
                  <p className="font-mono font-medium text-slate-900 mt-0.5">{formatDateShort(activeAction.dueDate)}</p>
                </div>
                <div>
                  <p className="text-slate-500">Status</p>
                  <div className="mt-0.5">
                    <StatusText status={activeAction.status} overdue={isOverdue(activeAction.dueDate, activeAction.status)} />
                  </div>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-slate-500 mb-1">Problem Description</p>
                <p className="text-slate-800">{activeAction.problemDescription}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 mb-1">Required Corrective Action</p>
                <p className="text-slate-900 font-medium">{activeAction.requiredAction}</p>
              </div>

              {/* Before & Completion Evidence */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <p className="text-xs font-medium text-slate-700 mb-2">Before Evidence ({activeBeforePhotos.length})</p>
                  {activeBeforePhotos.length === 0 ? (
                    <p className="text-xs text-slate-400">No before photo linked.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {activeBeforePhotos.map((p) => (
                        <img key={p.id} src={p.downloadUrl} alt="Before" referrerPolicy="no-referrer" className="w-full aspect-[4/3] object-cover rounded border border-slate-200" />
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-medium text-slate-700">Completion Evidence ({activeCompletionPhotos.length})</p>
                    {activeAction.status !== 'closed' && (
                      <>
                        <input ref={evidenceInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleEvidenceUpload} />
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => evidenceInputRef.current?.click()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0D9488] hover:text-[#0F766E] cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          {uploading ? 'Uploading…' : 'Upload Photo'}
                        </button>
                      </>
                    )}
                  </div>
                  {activeCompletionPhotos.length === 0 ? (
                    <p className="text-xs text-slate-400">No completion photo uploaded yet.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {activeCompletionPhotos.map((p) => (
                        <img key={p.id} src={p.downloadUrl} alt="Completion" referrerPolicy="no-referrer" className="w-full aspect-[4/3] object-cover rounded border border-slate-200" />
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Completion Remarks</label>
                <textarea
                  rows={3}
                  disabled={activeAction.status === 'closed' && !isSuperAdmin}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Describe the remedial work completed…"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>

              {activeAction.status !== 'closed' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Update Status</label>
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as ActionStatus)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    <option value="in_progress">In Progress</option>
                    <option value="pending_verification">Submit for Verification</option>
                    {canManageOps && <option value="completed">Completed</option>}
                    {canManageOps && <option value="closed">Verified & Closed</option>}
                  </select>
                </div>
              )}

              {activeAction.verifiedBy && (
                <div className="pt-2 border-t border-slate-100 text-xs text-emerald-700">
                  Verified & closed by {activeAction.verifiedBy} on {formatDateShort(activeAction.closureDate)}.
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2">
              <button onClick={() => setActiveAction(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-md bg-white">
                Close
              </button>
              {activeAction.status !== 'closed' && (
                <>
                  <button
                    disabled={saving}
                    onClick={() => handleUpdateAction()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Save Update
                  </button>
                  {canManageOps && (
                    <button
                      disabled={saving}
                      onClick={() => handleUpdateAction('closed')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify & Close
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Action Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
          <form onSubmit={handleCreate} className="w-full max-w-lg bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">Assign Corrective Action</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Outlet *</label>
                <select required value={newForm.outletId} onChange={(e) => setNewForm({ ...newForm, outletId: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="">Select outlet…</option>
                  {outlets.map((o) => <option key={o.id} value={o.id}>{o.outletCode} — {o.outletName}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Problem Description *</label>
                <textarea required rows={2} value={newForm.problemDescription} onChange={(e) => setNewForm({ ...newForm, problemDescription: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Required Corrective Action *</label>
                <textarea required rows={2} value={newForm.requiredAction} onChange={(e) => setNewForm({ ...newForm, requiredAction: e.target.value })} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Responsible Person</label>
                  <input list="action-staff" value={newForm.responsiblePerson} onChange={(e) => setNewForm({ ...newForm, responsiblePerson: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md" />
                  <datalist id="action-staff">
                    {staff.map((s) => <option key={s.uid} value={s.displayName} />)}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Due Date *</label>
                  <input type="date" required value={newForm.dueDate} onChange={(e) => setNewForm({ ...newForm, dueDate: e.target.value })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                <select value={newForm.priority} onChange={(e) => setNewForm({ ...newForm, priority: e.target.value as RiskLevel })} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white">
                  <option value="critical">Critical</option>
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md bg-white">Cancel</button>
              <button type="submit" disabled={saving} className="px-4 py-2 text-sm font-medium text-white bg-[#0F2744] rounded-md disabled:opacity-60">
                {saving ? 'Saving…' : 'Assign Action'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Corrective Action"
        description={`Delete ${confirmDelete?.actionRef}?`}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
