import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2, ArrowRight, X, Check } from 'lucide-react';
import { InspectionTemplate, Outlet, SiteVisit, UserProfile } from '../types';
import { REGIONS } from '../constants/defaultTemplate';
import { createSiteVisitWithOutlets, deleteSiteVisit } from '../services/firestoreService';
import { formatDateShort, generateRef } from '../lib/scoring';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';
import { ScoreText, StatusText } from './StatusText';
import { ConfirmDialog } from './ConfirmDialog';

interface SiteVisitsViewProps {
  visits: SiteVisit[];
  outlets: Outlet[];
  template: InspectionTemplate;
  actor: UserProfile;
  canManageOps: boolean;
  isSuperAdmin: boolean;
  openCreateTrigger?: number;
  onOpenVisit: (visit: SiteVisit) => void;
  onRefresh: () => Promise<void>;
  onCreatedVisit: (visitId: string) => void;
}

export function SiteVisitsView({
  visits,
  outlets,
  template,
  actor,
  canManageOps,
  isSuperAdmin,
  openCreateTrigger,
  onOpenVisit,
  onRefresh,
  onCreatedVisit,
}: SiteVisitsViewProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('09:00');
  const [region, setRegion] = useState('Central');
  const [overallRemarks, setOverallRemarks] = useState('');
  const [selectedOutletIds, setSelectedOutletIds] = useState<string[]>([]);
  const [outletSearch, setOutletSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<SiteVisit | null>(null);
  const [deleting, setDeleting] = useState(false);

  React.useEffect(() => {
    if (openCreateTrigger && openCreateTrigger > 0 && canManageOps) {
      openCreateModal();
    }
  }, [openCreateTrigger, canManageOps]);

  const openCreateModal = () => {
    setTitle('');
    setVisitDate(new Date().toISOString().slice(0, 10));
    setStartTime('09:00');
    setRegion('Central');
    setOverallRemarks('');
    setSelectedOutletIds([]);
    setOutletSearch('');
    setModalOpen(true);
  };

  const activeOutlets = useMemo(
    () => outlets.filter((o) => o.status === 'active'),
    [outlets]
  );

  const filteredPickerOutlets = useMemo(() => {
    const q = outletSearch.trim().toLowerCase();
    return activeOutlets.filter((o) => {
      if (!q) return true;
      return (
        o.outletCode.toLowerCase().includes(q) ||
        o.outletName.toLowerCase().includes(q) ||
        o.region.toLowerCase().includes(q) ||
        o.state.toLowerCase().includes(q)
      );
    });
  }, [activeOutlets, outletSearch]);

  const toggleOutlet = (id: string) => {
    setSelectedOutletIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < 25
          ? [...prev, id]
          : prev
    );
  };

  const filteredVisits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visits.filter((v) => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (regionFilter !== 'all' && v.region !== regionFilter) return false;
      if (!q) return true;
      return (
        v.visitRef.toLowerCase().includes(q) ||
        v.title.toLowerCase().includes(q) ||
        v.inspectorName.toLowerCase().includes(q)
      );
    });
  }, [visits, search, statusFilter, regionFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      showToast('Please enter a visit title.', 'error');
      return;
    }
    if (selectedOutletIds.length === 0) {
      showToast('Select at least one outlet to include in this site visit.', 'error');
      return;
    }
    setCreating(true);
    try {
      const selectedOutlets = activeOutlets.filter((o) => selectedOutletIds.includes(o.id));
      const visitRef = generateRef('RV', visits.length + 1);
      const visitId = await createSiteVisitWithOutlets({
        visitRef,
        title: title.trim(),
        visitDate,
        startTime,
        region,
        overallRemarks,
        outlets: selectedOutlets,
        templateId: template.id,
        templateVersion: template.version,
        actor,
      });
      showToast(`Created ${visitRef} with ${selectedOutlets.length} outlet(s).`);
      setModalOpen(false);
      await onRefresh();
      onCreatedVisit(visitId);
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteSiteVisit(confirmDelete, actor);
      showToast(`Deleted visit ${confirmDelete.visitRef}.`);
      setConfirmDelete(null);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Multi-Outlet Site Visits
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Schedule a single visit session covering multiple retail outlets, each with an independent audit score.
          </p>
        </div>
        {canManageOps && (
          <button
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            New Site Visit
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by reference, title, or inspector…"
            className="w-full h-9 pl-9 pr-3 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-[#0D9488]"
          />
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
          >
            <option value="all">All Regions</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
          >
            <option value="all">All Status</option>
            <option value="in_progress">In Progress</option>
            <option value="submitted">Submitted</option>
            <option value="draft">Draft</option>
          </select>
        </div>
      </div>

      {/* Visits Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {filteredVisits.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 mb-3">
              {visits.length === 0
                ? 'No site visits recorded yet. Create a visit session to inspect one or more outlets.'
                : 'No site visits match your current filters.'}
            </p>
            {canManageOps && visits.length === 0 && (
              <button
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] rounded-md hover:bg-[#16375E]"
              >
                <Plus className="h-4 w-4" />
                Create First Site Visit
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-3 px-4 font-medium">Reference & Title</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Inspector</th>
                  <th className="py-3 px-4 font-medium">Progress</th>
                  <th className="py-3 px-4 font-medium text-right">Avg Score</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVisits.map((v) => {
                  const pct = v.outletCount > 0 ? Math.round((v.completedCount / v.outletCount) * 100) : 0;
                  return (
                    <tr
                      key={v.id}
                      onClick={() => onOpenVisit(v)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4">
                        <p className="font-mono text-xs text-[#0D9488] font-medium">{v.visitRef}</p>
                        <p className="font-medium text-slate-900">{v.title}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-700 tabular-nums whitespace-nowrap">
                        {formatDateShort(v.visitDate)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <p>{v.inspectorName}</p>
                        <p className="text-xs text-slate-500">{v.region || '—'}</p>
                      </td>
                      <td className="py-3 px-4 min-w-[140px]">
                        <div className="flex items-center justify-between text-xs text-slate-600 mb-1 tabular-nums">
                          <span>{v.completedCount} / {v.outletCount} outlets</span>
                          <span>{pct}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full bg-[#0D9488]" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <ScoreText score={v.averageScore} grade={v.averageScore === 0 && v.completedCount === 0 ? 'Pending' : undefined} />
                      </td>
                      <td className="py-3 px-4">
                        <StatusText status={v.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => onOpenVisit(v)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#0F2744] hover:text-[#0D9488] cursor-pointer"
                          >
                            Open
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                          {(isSuperAdmin || (canManageOps && v.status !== 'submitted' && v.createdBy === actor.uid)) && (
                            <button
                              onClick={() => setConfirmDelete(v)}
                              className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                              title="Delete visit"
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

      {/* Create Multi-Outlet Visit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg my-auto overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Create Multi-Outlet Site Visit
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Each selected outlet receives an independent inspection record and score.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[72vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Visit Session Title *</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Central Region Weekly Compliance Round"
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Visit Date *</label>
                  <input
                    type="date"
                    required
                    value={visitDate}
                    onChange={(e) => setVisitDate(e.target.value)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Primary Region</label>
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                  >
                    {REGIONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Inspector</label>
                  <input
                    disabled
                    value={actor.displayName}
                    className="w-full h-9 px-3 text-sm border border-slate-200 bg-slate-50 text-slate-600 rounded-md"
                  />
                </div>
              </div>

              {/* Outlet Multi-Picker */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    Select Outlets to Inspect ({selectedOutletIds.length} selected, max 25) *
                  </label>
                  {activeOutlets.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedOutletIds(
                          selectedOutletIds.length === activeOutlets.slice(0, 25).length
                            ? []
                            : activeOutlets.slice(0, 25).map((o) => o.id)
                        )
                      }
                      className="text-xs font-medium text-[#0D9488] hover:text-[#0F766E] cursor-pointer"
                    >
                      {selectedOutletIds.length === activeOutlets.slice(0, 25).length ? 'Clear all' : 'Select all active'}
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={outletSearch}
                  onChange={(e) => setOutletSearch(e.target.value)}
                  placeholder="Filter outlets…"
                  className="w-full h-8 px-3 text-xs border border-slate-200 rounded-md mb-2 focus:outline-none focus:border-[#0D9488]"
                />
                {activeOutlets.length === 0 ? (
                  <p className="text-xs text-amber-700 border border-amber-200 bg-amber-50 rounded-md p-3">
                    No active outlets found. Please add outlets in the Outlet Directory first.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100">
                    {filteredPickerOutlets.map((o) => {
                      const checked = selectedOutletIds.includes(o.id);
                      return (
                        <button
                          type="button"
                          key={o.id}
                          onClick={() => toggleOutlet(o.id)}
                          className={`w-full px-3 py-2.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                            checked ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div>
                            <p className="text-sm font-medium text-slate-900">
                              <span className="font-mono text-xs text-slate-500 mr-2">{o.outletCode}</span>
                              {o.outletName}
                            </p>
                            <p className="text-xs text-slate-500">{o.region} · {o.state} · {o.storeFormat}</p>
                          </div>
                          <span
                            className={`h-5 w-5 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#0D9488] border-[#0D9488] text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Visit Notes / Objectives</label>
                <textarea
                  rows={2}
                  value={overallRemarks}
                  onChange={(e) => setOverallRemarks(e.target.value)}
                  placeholder="Optional agenda or focus areas for this visit round…"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488]"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || selectedOutletIds.length === 0}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md disabled:opacity-60"
              >
                {creating ? 'Creating…' : `Start Visit (${selectedOutletIds.length} Outlets)`}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Site Visit"
        description={`Delete "${confirmDelete?.visitRef} — ${confirmDelete?.title}" and its associated outlet inspection records?`}
        confirmLabel="Delete Visit"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
