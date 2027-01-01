import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Save, Shield } from 'lucide-react';
import {
  AppSettings,
  AuditLog,
  ChecklistCategoryDef,
  InspectionTemplate,
  Outlet,
  UserProfile,
  UserRole,
} from '../types';
import {
  adminUpdateUser,
  clearOperationalData,
  fetchAllUsers,
  fetchAuditLogs,
  saveAppSettings,
  saveInspectionTemplate,
} from '../services/firestoreService';
import { ALL_REGIONS_LABEL, REGIONS, ROLE_LABELS } from '../constants/defaultTemplate';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsViewProps {
  template: InspectionTemplate;
  settings: AppSettings | null;
  outlets: Outlet[];
  actor: UserProfile;
  isSuperAdmin: boolean;
  onRefresh: () => Promise<void>;
}

export function SettingsView({
  template,
  settings,
  outlets,
  actor,
  isSuperAdmin,
  onRefresh,
}: SettingsViewProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'template' | 'users' | 'general' | 'audit'>(
    isSuperAdmin ? 'template' : 'audit'
  );

  // Template editor state
  const [tplName, setTplName] = useState(template.name);
  const [categories, setCategories] = useState<ChecklistCategoryDef[]>(template.categories);
  const [selectedCatId, setSelectedCatId] = useState(template.categories[0]?.id || 'cat_a');
  const [newItemText, setNewItemText] = useState('');
  const [newItemCritical, setNewItemCritical] = useState(false);
  const [scoringValues, setScoringValues] = useState(template.scoringValues);
  const [thresholds, setThresholds] = useState(template.thresholds);
  const [savingTpl, setSavingTpl] = useState(false);

  // Users
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // General settings
  const [companyName, setCompanyName] = useState(settings?.companyName || 'Retail Operations Excellence');
  const [currencyCode, setCurrencyCode] = useState(settings?.currencyCode || 'MYR');
  const [currencySymbol, setCurrencySymbol] = useState(settings?.currencySymbol || 'RM');
  const [auditDays, setAuditDays] = useState(String(settings?.auditFrequencyDays || 30));
  const [savingSettings, setSavingSettings] = useState(false);

  // Audit logs
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Clear operational data
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearingData, setClearingData] = useState(false);

  useEffect(() => {
    setTplName(template.name);
    setCategories(template.categories);
    setScoringValues(template.scoringValues);
    setThresholds(template.thresholds);
  }, [template]);

  useEffect(() => {
    if (tab === 'users' && isSuperAdmin) {
      setLoadingUsers(true);
      fetchAllUsers()
        .then(setUsers)
        .catch((err) => showToast(getFriendlyErrorMessage(err), 'error'))
        .finally(() => setLoadingUsers(false));
    }
    if (tab === 'audit') {
      setLoadingLogs(true);
      fetchAuditLogs(60)
        .then(setLogs)
        .catch((err) => showToast(getFriendlyErrorMessage(err), 'error'))
        .finally(() => setLoadingLogs(false));
    }
  }, [tab, isSuperAdmin]);

  const activeCat = categories.find((c) => c.id === selectedCatId) || categories[0];

  const handleAddItem = () => {
    if (!newItemText.trim() || !activeCat || activeCat.type !== 'checklist') return;
    const itemId = `${activeCat.code.toLowerCase()}_${Date.now().toString(36).slice(-4)}`;
    setCategories((prev) =>
      prev.map((c) =>
        c.id === activeCat.id
          ? { ...c, items: [...c.items, { id: itemId, text: newItemText.trim(), critical: newItemCritical }] }
          : c
      )
    );
    setNewItemText('');
    setNewItemCritical(false);
  };

  const handleRemoveItem = (catId: string, itemId: string) => {
    setCategories((prev) =>
      prev.map((c) =>
        c.id === catId ? { ...c, items: c.items.filter((it) => it.id !== itemId) } : c
      )
    );
  };

  const handleSaveTemplate = async () => {
    setSavingTpl(true);
    try {
      await saveInspectionTemplate(
        {
          name: tplName.trim() || template.name,
          description: template.description,
          version: (template.version || 1) + 1,
          isActive: true,
          categories,
          scoringValues,
          thresholds,
          updatedBy: actor.uid,
        },
        template.id,
        actor
      );
      showToast(`Saved template v${(template.version || 1) + 1}.`);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingTpl(false);
    }
  };

  const handleUserRoleUpdate = async (u: UserProfile, role: UserRole) => {
    try {
      const nextRegion = role === 'super_admin' ? ALL_REGIONS_LABEL : u.assignedRegion || 'Central';
      const nextOutlets =
        role === 'super_admin' ? outlets.map((o) => o.id).slice(0, 25) : u.assignedOutletIds;
      await adminUpdateUser(
        u.uid,
        {
          role,
          displayName: u.displayName,
          assignedRegion: nextRegion,
          assignedOutletIds: nextOutlets,
          isActive: u.isActive,
        },
        actor
      );
      setUsers((prev) =>
        prev.map((x) =>
          x.uid === u.uid
            ? { ...x, role, assignedRegion: nextRegion, assignedOutletIds: nextOutlets }
            : x
        )
      );
      showToast(
        role === 'super_admin'
          ? `Updated ${u.displayName} to ${ROLE_LABELS[role]} (${ALL_REGIONS_LABEL}, all outlets).`
          : `Updated ${u.displayName} to ${ROLE_LABELS[role]}.`
      );
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleToggleOutletAssign = async (u: UserProfile, outletId: string) => {
    const exists = u.assignedOutletIds.includes(outletId);
    const next = exists
      ? u.assignedOutletIds.filter((id) => id !== outletId)
      : [...u.assignedOutletIds, outletId].slice(0, 25);
    try {
      await adminUpdateUser(u.uid, { assignedOutletIds: next, displayName: u.displayName, role: u.role, isActive: u.isActive }, actor);
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, assignedOutletIds: next } : x)));
      showToast(`Updated outlet assignments for ${u.displayName}.`);
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveAppSettings(
        {
          companyName: companyName.trim(),
          currencyCode: currencyCode.trim().toUpperCase(),
          currencySymbol: currencySymbol.trim(),
          defaultScoringValues: scoringValues,
          defaultThresholds: thresholds,
          auditFrequencyDays: Number(auditDays) || 30,
          updatedBy: actor.uid,
        },
        actor
      );
      showToast('Organization settings saved.');
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearOperationalData = async () => {
    setClearingData(true);
    try {
      const removed = await clearOperationalData(actor);
      showToast(`Removed ${removed} record(s) from the workspace.`);
      setConfirmClearOpen(false);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setClearingData(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
          Administration & Settings
        </h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Configure inspection templates, scoring rules, user roles, and review the immutable audit trail.
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
        {isSuperAdmin && (
          <>
            <button onClick={() => setTab('template')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${tab === 'template' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              Inspection Templates
            </button>
            <button onClick={() => setTab('users')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${tab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              User Management
            </button>
            <button onClick={() => setTab('general')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${tab === 'general' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              General Settings
            </button>
          </>
        )}
        <button onClick={() => setTab('audit')} className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${tab === 'audit' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
          Audit Trail
        </button>
      </div>

      {!isSuperAdmin && tab !== 'audit' && (
        <div className="bg-white border border-slate-200 rounded-lg p-6 flex items-center gap-3 text-sm text-slate-600">
          <Shield className="h-5 w-5 text-slate-400 shrink-0" />
          Only Super Admin accounts can modify templates, users, or global settings.
        </div>
      )}

      {/* Template Editor */}
      {tab === 'template' && isSuperAdmin && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex-1 max-w-md">
                <label className="block text-xs font-medium text-slate-700 mb-1">Template Name (v{template.version})</label>
                <input
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <button
                onClick={handleSaveTemplate}
                disabled={savingTpl}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md cursor-pointer disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {savingTpl ? 'Saving…' : 'Save Template'}
              </button>
            </div>

            {/* Scoring Values */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-3 border-t border-slate-100">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Compliant pts</label>
                <input type="number" value={scoringValues.compliant} onChange={(e) => setScoringValues({ ...scoringValues, compliant: Number(e.target.value) })} className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Minor Impr. pts</label>
                <input type="number" value={scoringValues.minor} onChange={(e) => setScoringValues({ ...scoringValues, minor: Number(e.target.value) })} className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Major Impr. pts</label>
                <input type="number" value={scoringValues.major} onChange={(e) => setScoringValues({ ...scoringValues, major: Number(e.target.value) })} className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Non-Comp. pts</label>
                <input type="number" value={scoringValues.non_compliant} onChange={(e) => setScoringValues({ ...scoringValues, non_compliant: Number(e.target.value) })} className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Excellent ≥ %</label>
                <input type="number" value={thresholds.excellent} onChange={(e) => setThresholds({ ...thresholds, excellent: Number(e.target.value) })} className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Good ≥ %</label>
                <input type="number" value={thresholds.good} onChange={(e) => setThresholds({ ...thresholds, good: Number(e.target.value) })} className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded" />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Needs Impr. ≥ %</label>
                <input type="number" value={thresholds.needsImprovement} onChange={(e) => setThresholds({ ...thresholds, needsImprovement: Number(e.target.value) })} className="w-full h-8 px-2 text-xs font-mono border border-slate-300 rounded" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-2 space-y-1">
              {categories.filter((c) => c.type === 'checklist').map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedCatId(c.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-md cursor-pointer ${
                    selectedCatId === c.id ? 'bg-[#0F2744] text-white' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{c.code}. {c.name}</span>
                  <span className="font-mono opacity-75">{c.items.length}</span>
                </button>
              ))}
            </div>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              {activeCat && (
                <>
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    {activeCat.code}. {activeCat.name} ({activeCat.items.length} checkpoints)
                  </h3>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                    {activeCat.items.map((it) => (
                      <div key={it.id} className="px-3 py-2.5 flex items-center justify-between gap-2 text-sm">
                        <span className="text-slate-800">
                          {it.text}
                          {it.critical && <span className="ml-2 text-xs text-red-700 font-medium">Critical</span>}
                        </span>
                        <button
                          onClick={() => handleRemoveItem(activeCat.id, it.id)}
                          className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2 pt-2">
                    <input
                      value={newItemText}
                      onChange={(e) => setNewItemText(e.target.value)}
                      placeholder="Add new checklist checkpoint…"
                      className="flex-1 h-9 px-3 text-sm border border-slate-300 rounded-md"
                    />
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 px-2">
                      <input type="checkbox" checked={newItemCritical} onChange={(e) => setNewItemCritical(e.target.checked)} />
                      Critical
                    </label>
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="inline-flex items-center gap-1.5 px-3.5 h-9 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-md cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Item
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* User Management */}
      {tab === 'users' && isSuperAdmin && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {loadingUsers ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading user accounts…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                    <th className="py-3 px-4 font-medium">User</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Region</th>
                    <th className="py-3 px-4 font-medium">Assigned Outlets</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.uid} className="align-top">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{u.displayName}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={u.role}
                          onChange={(e) => handleUserRoleUpdate(u, e.target.value as UserRole)}
                          className="h-8 px-2 text-xs border border-slate-300 rounded bg-white"
                        >
                          {Object.entries(ROLE_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>{label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {u.role === 'super_admin' ? (
                          <span className="inline-block py-1.5 font-medium text-[#0F2744]">
                            {ALL_REGIONS_LABEL}
                          </span>
                        ) : (
                          <select
                            value={u.assignedRegion || 'Central'}
                            onChange={async (e) => {
                              await adminUpdateUser(u.uid, { assignedRegion: e.target.value, displayName: u.displayName, role: u.role, isActive: u.isActive }, actor);
                              setUsers((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, assignedRegion: e.target.value } : x)));
                            }}
                            className="h-8 px-2 text-xs border border-slate-200 rounded bg-white"
                          >
                            {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                          </select>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {u.role === 'super_admin' ? (
                          <div className="space-y-1.5 max-w-md">
                            <p className="text-xs font-medium text-[#0F766E]">
                              All outlets assigned automatically ({outlets.length})
                            </p>
                            {outlets.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {outlets.map((o) => (
                                  <span
                                    key={o.id}
                                    className="px-2 py-1 text-[11px] font-mono rounded border bg-[#0D9488] text-white border-[#0D9488]"
                                  >
                                    {o.outletCode}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 max-w-md">
                            {outlets.map((o) => {
                              const assigned = u.assignedOutletIds.includes(o.id);
                              return (
                                <button
                                  key={o.id}
                                  type="button"
                                  onClick={() => handleToggleOutletAssign(u, o.id)}
                                  className={`px-2 py-1 text-[11px] font-mono rounded border cursor-pointer ${
                                    assigned
                                      ? 'bg-[#0D9488] text-white border-[#0D9488]'
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                  }`}
                                >
                                  {o.outletCode}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* General Settings */}
      {tab === 'general' && isSuperAdmin && (
        <div className="space-y-5 max-w-xl">
          <form onSubmit={handleSaveGeneral} className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Organization Name</label>
              <input required value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="w-full h-9 px-3 text-sm border border-slate-300 rounded-md" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Currency Code</label>
                <input value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value)} className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-md" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Currency Symbol</label>
                <input value={currencySymbol} onChange={(e) => setCurrencySymbol(e.target.value)} className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-md" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Audit Cycle (Days)</label>
              <input type="number" min={1} value={auditDays} onChange={(e) => setAuditDays(e.target.value)} className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-md" />
            </div>
            <button type="submit" disabled={savingSettings} className="px-4 py-2 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md disabled:opacity-60 cursor-pointer">
              {savingSettings ? 'Saving…' : 'Save Settings'}
            </button>
          </form>

          <div className="bg-white border border-red-200 rounded-lg p-6 space-y-3">
            <h3 className="font-display text-sm font-semibold text-red-800">
              Clear Operational Data
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Permanently delete all outlets, site visits, outlet inspections, checklist responses,
              findings, corrective actions, photo records, and report entries from Cloud Firestore.
              User accounts, inspection templates, and the audit trail are preserved.
            </p>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-red-700 hover:bg-red-800 rounded-md cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All Data
            </button>
          </div>
        </div>
      )}

      {/* Audit Trail */}
      {tab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          {loadingLogs ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading audit trail…</div>
          ) : logs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No audit trail entries recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {logs.map((log) => (
                <div key={log.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                  <div>
                    <span className="font-mono text-xs text-[#0D9488] mr-2 uppercase">{log.action}</span>
                    <span className="text-slate-900">{log.summary}</span>
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">
                    {log.actorName || 'User'} · {ROLE_LABELS[log.actorRole || ''] || log.actorRole || ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmClearOpen}
        title="Clear All Operational Data"
        description="This permanently removes all outlets, site visits, inspections, findings, corrective actions, and reports from your database. User accounts, inspection templates, and the audit trail will remain intact."
        confirmLabel="Clear All Data"
        destructive
        busy={clearingData}
        onConfirm={handleClearOperationalData}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}
