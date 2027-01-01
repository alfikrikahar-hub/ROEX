import React, { useMemo, useState } from 'react';
import { Plus, Search, Pencil, Trash2, X, Power } from 'lucide-react';
import { Outlet, StaffDirectoryEntry, UserProfile } from '../types';
import { REGIONS, STATES_BY_REGION, STORE_FORMATS } from '../constants/defaultTemplate';
import { createOutlet, deleteOutlet, updateOutlet } from '../services/firestoreService';
import { useToast } from '../contexts/ToastContext';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { StatusText } from './StatusText';
import { ConfirmDialog } from './ConfirmDialog';

interface OutletsViewProps {
  outlets: Outlet[];
  staff: StaffDirectoryEntry[];
  actor: UserProfile;
  canManageOps: boolean;
  isSuperAdmin: boolean;
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM = {
  outletCode: '',
  outletName: '',
  region: 'Central',
  state: 'Kuala Lumpur',
  address: '',
  managerName: '',
  contactNumber: '',
  storeFormat: 'Standard Retail',
  status: 'active' as 'active' | 'inactive',
  openingDate: '',
  storeSizeSqft: '2500',
  areaManagerId: '',
  areaManagerName: '',
  outletManagerId: '',
};

export function OutletsView({
  outlets,
  staff,
  actor,
  canManageOps,
  isSuperAdmin,
  onRefresh,
}: OutletsViewProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Outlet | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Outlet | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return outlets.filter((o) => {
      if (regionFilter !== 'all' && o.region !== regionFilter) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.outletCode.toLowerCase().includes(q) ||
        o.outletName.toLowerCase().includes(q) ||
        o.state.toLowerCase().includes(q) ||
        (o.managerName || '').toLowerCase().includes(q)
      );
    });
  }, [outlets, search, regionFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      areaManagerId: actor.uid,
      areaManagerName: actor.displayName,
    });
    setModalOpen(true);
  };

  const openEdit = (o: Outlet) => {
    setEditing(o);
    setForm({
      outletCode: o.outletCode,
      outletName: o.outletName,
      region: o.region,
      state: o.state,
      address: o.address,
      managerName: o.managerName || '',
      contactNumber: o.contactNumber || '',
      storeFormat: o.storeFormat,
      status: o.status,
      openingDate: o.openingDate || '',
      storeSizeSqft: String(o.storeSizeSqft || 0),
      areaManagerId: o.areaManagerId || '',
      areaManagerName: o.areaManagerName || '',
      outletManagerId: o.outletManagerId || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.outletCode.trim() || !form.outletName.trim() || !form.address.trim()) {
      showToast('Outlet code, name, and address are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        outletCode: form.outletCode.trim().toUpperCase(),
        outletName: form.outletName.trim(),
        region: form.region,
        state: form.state,
        address: form.address.trim(),
        managerName: form.managerName.trim(),
        contactNumber: form.contactNumber.trim(),
        storeFormat: form.storeFormat,
        status: form.status,
        openingDate: form.openingDate,
        storeSizeSqft: Number(form.storeSizeSqft) || 0,
        areaManagerId: form.areaManagerId || (isSuperAdmin ? actor.uid : ''),
        areaManagerName: form.areaManagerName || (isSuperAdmin ? actor.displayName : ''),
        outletManagerId: form.outletManagerId,
      };
      if (editing) {
        await updateOutlet(editing.id, payload, actor);
        showToast(`Updated ${payload.outletCode} — ${payload.outletName}`);
      } else {
        await createOutlet(payload, actor);
        showToast(`Added outlet ${payload.outletCode} — ${payload.outletName}`);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (o: Outlet) => {
    const next = o.status === 'active' ? 'inactive' : 'active';
    try {
      await updateOutlet(o.id, { status: next }, actor);
      showToast(`${o.outletName} marked ${next}.`);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      await deleteOutlet(confirmDelete, actor);
      showToast(`Deleted outlet ${confirmDelete.outletCode}.`);
      setConfirmDelete(null);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const stateOptions = STATES_BY_REGION[form.region] || ['Kuala Lumpur', 'Selangor'];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Outlet Directory
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {outlets.length} registered retail outlet{outlets.length === 1 ? '' : 's'} across all regions.
          </p>
        </div>
        {canManageOps && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add Outlet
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
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by code, outlet name, state, or manager…"
            className="w-full h-9 pl-9 pr-3 text-sm border border-slate-200 rounded-md focus:outline-none focus:border-[#0D9488]"
          />
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={regionFilter}
            onChange={(e) => {
              setRegionFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter region"
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
          >
            <option value="all">All Regions</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
              setPage(1);
            }}
            aria-label="Filter status"
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md"
          >
            <option value="all">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {paged.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm text-slate-600 mb-3">
              {outlets.length === 0
                ? 'No outlets registered yet.'
                : 'No outlets match your current search or filter.'}
            </p>
            {canManageOps && outlets.length === 0 && (
              <button
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] rounded-md hover:bg-[#16375E]"
              >
                <Plus className="h-4 w-4" />
                Add First Outlet
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-3 px-4 font-medium">Outlet</th>
                  <th className="py-3 px-4 font-medium">Region / State</th>
                  <th className="py-3 px-4 font-medium">Format</th>
                  <th className="py-3 px-4 font-medium">Outlet Manager</th>
                  <th className="py-3 px-4 font-medium text-right">Size (sq ft)</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  {canManageOps && <th className="py-3 px-4 font-medium text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-900">{o.outletName}</p>
                      <p className="font-mono text-xs text-slate-500">{o.outletCode}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <p>{o.region}</p>
                      <p className="text-xs text-slate-500">{o.state}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{o.storeFormat}</td>
                    <td className="py-3 px-4 text-slate-700">
                      <p>{o.managerName || '—'}</p>
                      <p className="text-xs text-slate-500">{o.contactNumber || ''}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {Number(o.storeSizeSqft || 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <StatusText status={o.status} />
                    </td>
                    {canManageOps && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => openEdit(o)}
                            className="p-1.5 text-slate-500 hover:text-[#0F2744] rounded cursor-pointer"
                            title="Edit outlet"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => toggleStatus(o)}
                            className="p-1.5 text-slate-500 hover:text-amber-700 rounded cursor-pointer"
                            title={o.status === 'active' ? 'Deactivate' : 'Activate'}
                          >
                            <Power className="h-4 w-4" />
                          </button>
                          {isSuperAdmin && (
                            <button
                              onClick={() => setConfirmDelete(o)}
                              className="p-1.5 text-slate-500 hover:text-red-700 rounded cursor-pointer"
                              title="Delete outlet"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              Page {page} of {totalPages} ({filtered.length} outlets)
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                disabled={page === totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-2.5 py-1 border border-slate-200 rounded disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg my-auto overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editing ? 'Edit Outlet' : 'Register New Outlet'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Outlet Code *</label>
                <input
                  required
                  value={form.outletCode}
                  onChange={(e) => setForm({ ...form, outletCode: e.target.value })}
                  placeholder="KL-001"
                  className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Outlet Name *</label>
                <input
                  required
                  value={form.outletName}
                  onChange={(e) => setForm({ ...form, outletName: e.target.value })}
                  placeholder="Pavilion KL Flagship"
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Region *</label>
                <select
                  value={form.region}
                  onChange={(e) => {
                    const nextReg = e.target.value;
                    setForm({
                      ...form,
                      region: nextReg,
                      state: STATES_BY_REGION[nextReg]?.[0] || '',
                    });
                  }}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">State *</label>
                <select
                  value={form.state}
                  onChange={(e) => setForm({ ...form, state: e.target.value })}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {stateOptions.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Address *</label>
                <textarea
                  required
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Outlet Manager Name</label>
                <input
                  value={form.managerName}
                  onChange={(e) => setForm({ ...form, managerName: e.target.value })}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Contact Number</label>
                <input
                  value={form.contactNumber}
                  onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                  placeholder="+60 3-XXXX XXXX"
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Store Format</label>
                <select
                  value={form.storeFormat}
                  onChange={(e) => setForm({ ...form, storeFormat: e.target.value })}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  {STORE_FORMATS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Operating Status</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as 'active' | 'inactive' })}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Opening Date</label>
                <input
                  type="date"
                  value={form.openingDate}
                  onChange={(e) => setForm({ ...form, openingDate: e.target.value })}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Store Size (sq ft)</label>
                <input
                  type="number"
                  min={0}
                  value={form.storeSizeSqft}
                  onChange={(e) => setForm({ ...form, storeSizeSqft: e.target.value })}
                  className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Area Manager</label>
                <select
                  value={form.areaManagerId}
                  onChange={(e) => {
                    const selected = staff.find((s) => s.uid === e.target.value);
                    setForm({
                      ...form,
                      areaManagerId: e.target.value,
                      areaManagerName: selected?.displayName || '',
                    });
                  }}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Select Area Manager</option>
                  {staff.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Link Outlet Manager Account</label>
                <select
                  value={form.outletManagerId}
                  onChange={(e) => setForm({ ...form, outletManagerId: e.target.value })}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md bg-white"
                >
                  <option value="">Unlinked</option>
                  {staff.map((s) => (
                    <option key={s.uid} value={s.uid}>
                      {s.displayName}
                    </option>
                  ))}
                </select>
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
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md disabled:opacity-60"
              >
                {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Outlet'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title="Delete Outlet"
        description={`Are you sure you want to permanently remove "${confirmDelete?.outletName}"? Existing inspection records will remain in the audit history.`}
        confirmLabel="Delete Outlet"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
