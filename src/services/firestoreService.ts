import {
  AppNotification,
  AppSettings,
  AuditLog,
  AuditReport,
  CorrectiveAction,
  Finding,
  InspectionResponse,
  InspectionTemplate,
  Outlet,
  OutletInspection,
  PhotoEvidence,
  SiteVisit,
  StaffDirectoryEntry,
  UserProfile,
} from '../types';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_SCORING_VALUES,
  DEFAULT_THRESHOLDS,
} from '../constants/defaultTemplate';
import { DEFAULT_LOCAL_PROFILE } from '../contexts/AuthContext';
import { handleFirestoreError, OperationType } from '../lib/firebase';

const STORAGE_PREFIX = 'roe_local_v1_';

function storageKey(colName: string): string {
  return `${STORAGE_PREFIX}${colName}`;
}

function genId(prefix = 'doc'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function readCollection<T>(colName: string): T[] {
  try {
    const raw = localStorage.getItem(storageKey(colName));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeCollection<T>(colName: string, items: T[]): void {
  try {
    localStorage.setItem(storageKey(colName), JSON.stringify(items));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colName);
  }
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k as keyof T] = v as T[keyof T];
    }
  }
  return out;
}

function ensureDefaultUser(): void {
  const users = readCollection<UserProfile>('users');
  if (users.length === 0) {
    writeCollection<UserProfile>('users', [DEFAULT_LOCAL_PROFILE]);
  }
  const staff = readCollection<StaffDirectoryEntry>('staffDirectory');
  if (staff.length === 0) {
    writeCollection<StaffDirectoryEntry>('staffDirectory', [
      {
        uid: DEFAULT_LOCAL_PROFILE.uid,
        displayName: DEFAULT_LOCAL_PROFILE.displayName,
        role: DEFAULT_LOCAL_PROFILE.role,
        assignedRegion: DEFAULT_LOCAL_PROFILE.assignedRegion,
        jobTitle: DEFAULT_LOCAL_PROFILE.jobTitle,
        isActive: true,
      },
    ]);
  }
}

// ---------- Audit Logs ----------
export async function recordAuditLog(params: {
  entityType: string;
  entityId: string;
  entityRef?: string;
  action: string;
  summary: string;
  actorId: string;
  actorName?: string;
  actorRole?: string;
}): Promise<void> {
  try {
    const logs = readCollection<AuditLog>('auditLogs');
    const entry = stripUndefined({
      id: genId('log'),
      ...params,
      summary: params.summary.slice(0, 1000),
      createdAt: new Date().toISOString(),
    }) as AuditLog;
    logs.unshift(entry);
    writeCollection('auditLogs', logs.slice(0, 500));
  } catch (err) {
    console.warn('Audit log write failed:', err);
  }
}

export async function fetchAuditLogs(maxCount = 50): Promise<AuditLog[]> {
  return readCollection<AuditLog>('auditLogs').slice(0, maxCount);
}

// ---------- Users & Staff Directory ----------
export async function fetchAllUsers(): Promise<UserProfile[]> {
  ensureDefaultUser();
  return readCollection<UserProfile>('users');
}

export async function fetchStaffDirectory(): Promise<StaffDirectoryEntry[]> {
  ensureDefaultUser();
  return readCollection<StaffDirectoryEntry>('staffDirectory');
}

export async function adminUpdateUser(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      'role' | 'assignedRegion' | 'assignedOutletIds' | 'jobTitle' | 'isActive' | 'phone' | 'displayName'
    >
  >,
  actor: UserProfile
): Promise<void> {
  ensureDefaultUser();
  const users = readCollection<UserProfile>('users');
  const updatedUsers = users.map((u) =>
    u.uid === uid ? { ...u, ...stripUndefined(updates), updatedAt: new Date().toISOString() } : u
  );
  writeCollection('users', updatedUsers);

  const staff = readCollection<StaffDirectoryEntry>('staffDirectory');
  const exists = staff.some((s) => s.uid === uid);
  const entry: StaffDirectoryEntry = {
    uid,
    displayName: updates.displayName || 'User',
    role: updates.role || 'outlet_manager',
    assignedRegion: updates.assignedRegion,
    jobTitle: updates.jobTitle,
    isActive: updates.isActive ?? true,
  };
  writeCollection(
    'staffDirectory',
    exists ? staff.map((s) => (s.uid === uid ? { ...s, ...entry } : s)) : [...staff, entry]
  );

  await recordAuditLog({
    entityType: 'user',
    entityId: uid,
    action: 'role_updated',
    summary: `Updated user access (${updates.role || 'profile'}) by ${actor.displayName}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

// ---------- Settings ----------
export async function fetchAppSettings(): Promise<AppSettings | null> {
  const list = readCollection<AppSettings>('settings');
  return list.find((s) => s.id === 'app') || null;
}

export async function saveAppSettings(
  data: Omit<AppSettings, 'id' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  const next: AppSettings = {
    id: 'app',
    companyName: data.companyName,
    currencyCode: data.currencyCode,
    currencySymbol: data.currencySymbol,
    defaultScoringValues: data.defaultScoringValues,
    defaultThresholds: data.defaultThresholds,
    auditFrequencyDays: data.auditFrequencyDays ?? 30,
    updatedBy: actor.uid,
    updatedAt: new Date().toISOString(),
  };
  writeCollection('settings', [next]);
  await recordAuditLog({
    entityType: 'settings',
    entityId: 'app',
    action: 'updated',
    summary: `Updated organization settings (${data.companyName}, ${data.currencyCode})`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

// ---------- Inspection Templates ----------
export async function fetchActiveTemplate(): Promise<InspectionTemplate | null> {
  const list = readCollection<InspectionTemplate>('inspectionTemplates').filter((t) => t.isActive);
  if (list.length === 0) return null;
  return list.sort((a, b) => b.version - a.version)[0];
}

export async function fetchAllTemplates(): Promise<InspectionTemplate[]> {
  return readCollection<InspectionTemplate>('inspectionTemplates').sort(
    (a, b) => b.version - a.version
  );
}

export function buildLocalFallbackTemplate(): InspectionTemplate {
  return {
    id: 'default_v1',
    name: 'Standard Retail Operations Audit Checklist',
    description:
      'Comprehensive 12-category retail store inspection covering A–L operational pillars.',
    version: 1,
    isActive: true,
    categories: DEFAULT_CATEGORIES,
    scoringValues: DEFAULT_SCORING_VALUES,
    thresholds: DEFAULT_THRESHOLDS,
    updatedBy: 'system',
  };
}

export async function saveInspectionTemplate(
  template: Omit<InspectionTemplate, 'id' | 'createdAt' | 'updatedAt'>,
  existingId: string | undefined,
  actor: UserProfile
): Promise<string> {
  const list = readCollection<InspectionTemplate>('inspectionTemplates');
  const id = existingId && existingId !== 'default_v1' ? existingId : 'default_v1';
  const now = new Date().toISOString();
  const saved: InspectionTemplate = {
    id,
    name: template.name,
    description: template.description || '',
    version: template.version,
    isActive: template.isActive,
    categories: template.categories,
    scoringValues: template.scoringValues,
    categoryWeights: template.categoryWeights || {},
    thresholds: template.thresholds,
    updatedBy: actor.uid,
    createdAt: list.find((t) => t.id === id)?.createdAt || now,
    updatedAt: now,
  };
  const next = list.some((t) => t.id === id)
    ? list.map((t) => (t.id === id ? saved : t))
    : [...list, saved];
  writeCollection('inspectionTemplates', next);

  await recordAuditLog({
    entityType: 'template',
    entityId: id,
    action: 'saved',
    summary: `Saved inspection template "${template.name}" v${template.version}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
  return id;
}

// ---------- Outlets ----------
export async function fetchOutlets(user: UserProfile): Promise<Outlet[]> {
  let list = readCollection<Outlet>('outlets');
  if (user.role === 'outlet_manager') {
    list = list.filter((o) => o.outletManagerId === user.uid);
  }
  return list.sort((a, b) => a.outletCode.localeCompare(b.outletCode));
}

export async function createOutlet(
  data: Omit<Outlet, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const list = readCollection<Outlet>('outlets');
  const id = genId('outlet');
  const now = new Date().toISOString();
  const outlet: Outlet = {
    id,
    outletCode: data.outletCode.trim().toUpperCase(),
    outletName: data.outletName.trim(),
    region: data.region,
    state: data.state,
    address: data.address.trim(),
    managerName: data.managerName?.trim() || '',
    contactNumber: data.contactNumber?.trim() || '',
    storeFormat: data.storeFormat,
    status: data.status,
    openingDate: data.openingDate || '',
    storeSizeSqft: Number(data.storeSizeSqft) || 0,
    areaManagerId: data.areaManagerId || '',
    areaManagerName: data.areaManagerName || '',
    outletManagerId: data.outletManagerId || '',
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  };
  writeCollection('outlets', [...list, outlet]);

  await recordAuditLog({
    entityType: 'outlet',
    entityId: id,
    entityRef: data.outletCode,
    action: 'created',
    summary: `Added outlet ${data.outletCode} — ${data.outletName}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
  return id;
}

export async function updateOutlet(
  outletId: string,
  data: Partial<Omit<Outlet, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  actor: UserProfile
): Promise<void> {
  const list = readCollection<Outlet>('outlets');
  const next = list.map((o) =>
    o.id === outletId ? { ...o, ...stripUndefined(data), updatedAt: new Date().toISOString() } : o
  );
  writeCollection('outlets', next);

  await recordAuditLog({
    entityType: 'outlet',
    entityId: outletId,
    entityRef: data.outletCode,
    action: 'updated',
    summary: `Updated outlet ${data.outletName || outletId}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

export async function deleteOutlet(outlet: Outlet, actor: UserProfile): Promise<void> {
  const list = readCollection<Outlet>('outlets').filter((o) => o.id !== outlet.id);
  writeCollection('outlets', list);

  await recordAuditLog({
    entityType: 'outlet',
    entityId: outlet.id,
    entityRef: outlet.outletCode,
    action: 'deleted',
    summary: `Deleted outlet ${outlet.outletCode} — ${outlet.outletName}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

// ---------- Site Visits ----------
export async function fetchSiteVisits(user: UserProfile): Promise<SiteVisit[]> {
  if (user.role === 'outlet_manager') return [];
  return readCollection<SiteVisit>('siteVisits').sort((a, b) =>
    (b.visitDate || '').localeCompare(a.visitDate || '')
  );
}

export async function fetchSiteVisit(visitId: string): Promise<SiteVisit | null> {
  return readCollection<SiteVisit>('siteVisits').find((v) => v.id === visitId) || null;
}

export async function createSiteVisitWithOutlets(params: {
  visitRef: string;
  title: string;
  visitDate: string;
  startTime: string;
  region: string;
  overallRemarks: string;
  outlets: Outlet[];
  templateId: string;
  templateVersion: number;
  actor: UserProfile;
}): Promise<string> {
  const now = new Date().toISOString();
  const visitId = genId('visit');
  const outletIds = params.outlets.map((o) => o.id).slice(0, 25);

  const visit: SiteVisit = {
    id: visitId,
    visitRef: params.visitRef,
    title: params.title.trim(),
    visitDate: params.visitDate,
    startTime: params.startTime || '09:00',
    endTime: '',
    inspectorId: params.actor.uid,
    inspectorName: params.actor.displayName,
    region: params.region || params.outlets[0]?.region || 'Central',
    outletIds,
    outletCount: outletIds.length,
    completedCount: 0,
    averageScore: 0,
    status: 'in_progress',
    overallRemarks: params.overallRemarks || '',
    createdBy: params.actor.uid,
    createdAt: now,
    updatedAt: now,
  };

  const newInspections: OutletInspection[] = params.outlets.slice(0, 25).map((outlet, idx) => {
    const letter = String.fromCharCode(65 + (idx % 26));
    return {
      id: genId('insp'),
      inspectionRef: `INS-${params.visitRef.replace(/^RV-/, '')}-${letter}`,
      visitId,
      visitRef: params.visitRef,
      outletId: outlet.id,
      outletCode: outlet.outletCode,
      outletName: outlet.outletName,
      region: outlet.region,
      state: outlet.state,
      visitDate: params.visitDate,
      startTime: params.startTime || '09:00',
      endTime: '',
      inspectorId: params.actor.uid,
      inspectorName: params.actor.displayName,
      status: 'draft',
      overallScore: 0,
      grade: 'Pending',
      categoryScores: {},
      totalItems: 0,
      answeredItems: 0,
      applicableItems: 0,
      compliantCount: 0,
      minorCount: 0,
      majorCount: 0,
      nonCompliantCount: 0,
      naCount: 0,
      criticalFindingsCount: 0,
      templateId: params.templateId,
      templateVersion: params.templateVersion,
      locked: false,
      createdAt: now,
      updatedAt: now,
    };
  });

  writeCollection('siteVisits', [...readCollection<SiteVisit>('siteVisits'), visit]);
  writeCollection('outletInspections', [
    ...readCollection<OutletInspection>('outletInspections'),
    ...newInspections,
  ]);

  await recordAuditLog({
    entityType: 'site_visit',
    entityId: visitId,
    entityRef: params.visitRef,
    action: 'created',
    summary: `Created multi-outlet visit ${params.visitRef} with ${outletIds.length} outlet(s)`,
    actorId: params.actor.uid,
    actorName: params.actor.displayName,
    actorRole: params.actor.role,
  });

  return visitId;
}

export async function addOutletToVisit(
  visit: SiteVisit,
  outlet: Outlet,
  existingCount: number,
  templateId: string,
  templateVersion: number,
  actor: UserProfile
): Promise<string> {
  if (visit.outletIds.includes(outlet.id)) {
    throw new Error('This outlet is already part of the site visit.');
  }
  if (visit.outletIds.length >= 25) {
    throw new Error('Maximum of 25 outlets per site visit session.');
  }
  const now = new Date().toISOString();
  const inspId = genId('insp');
  const suffix =
    String.fromCharCode(65 + (existingCount % 26)) + (existingCount >= 26 ? existingCount : '');
  const insp: OutletInspection = {
    id: inspId,
    inspectionRef: `INS-${visit.visitRef.replace(/^RV-/, '')}-${suffix}`,
    visitId: visit.id,
    visitRef: visit.visitRef,
    outletId: outlet.id,
    outletCode: outlet.outletCode,
    outletName: outlet.outletName,
    region: outlet.region,
    state: outlet.state,
    visitDate: visit.visitDate,
    startTime: visit.startTime || '09:00',
    endTime: '',
    inspectorId: actor.uid,
    inspectorName: actor.displayName,
    status: 'draft',
    overallScore: 0,
    grade: 'Pending',
    categoryScores: {},
    totalItems: 0,
    answeredItems: 0,
    applicableItems: 0,
    compliantCount: 0,
    minorCount: 0,
    majorCount: 0,
    nonCompliantCount: 0,
    naCount: 0,
    criticalFindingsCount: 0,
    templateId,
    templateVersion,
    locked: false,
    createdAt: now,
    updatedAt: now,
  };

  writeCollection('outletInspections', [
    ...readCollection<OutletInspection>('outletInspections'),
    insp,
  ]);

  const newOutletIds = [...visit.outletIds, outlet.id];
  const visits = readCollection<SiteVisit>('siteVisits').map((v) =>
    v.id === visit.id
      ? { ...v, outletIds: newOutletIds, outletCount: newOutletIds.length, updatedAt: now }
      : v
  );
  writeCollection('siteVisits', visits);

  return inspId;
}

export async function removeOutletFromVisit(
  visit: SiteVisit,
  inspection: OutletInspection,
  actor: UserProfile
): Promise<void> {
  writeCollection(
    'outletInspections',
    readCollection<OutletInspection>('outletInspections').filter((i) => i.id !== inspection.id)
  );
  const newOutletIds = visit.outletIds.filter((id) => id !== inspection.outletId);
  writeCollection(
    'siteVisits',
    readCollection<SiteVisit>('siteVisits').map((v) =>
      v.id === visit.id
        ? {
            ...v,
            outletIds: newOutletIds,
            outletCount: newOutletIds.length,
            updatedAt: new Date().toISOString(),
          }
        : v
    )
  );

  await recordAuditLog({
    entityType: 'site_visit',
    entityId: visit.id,
    entityRef: visit.visitRef,
    action: 'outlet_removed',
    summary: `Removed ${inspection.outletName} from visit ${visit.visitRef}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

export async function submitSiteVisit(
  visit: SiteVisit,
  inspections: OutletInspection[],
  overallRemarks: string,
  actor: UserProfile
): Promise<void> {
  const scored = inspections.filter((i) => i.status === 'submitted' || (i.applicableItems || 0) > 0);
  const avg =
    scored.length > 0
      ? Number((scored.reduce((sum, i) => sum + i.overallScore, 0) / scored.length).toFixed(1))
      : 0;
  const completedCount = inspections.filter((i) => i.status === 'submitted').length;
  const nowTime = new Date().toTimeString().slice(0, 5);
  const nowIso = new Date().toISOString();

  writeCollection(
    'siteVisits',
    readCollection<SiteVisit>('siteVisits').map((v) =>
      v.id === visit.id
        ? {
            ...v,
            status: 'submitted' as const,
            endTime: nowTime,
            completedCount,
            averageScore: avg,
            overallRemarks: overallRemarks.slice(0, 2000),
            submittedAt: nowIso,
            updatedAt: nowIso,
          }
        : v
    )
  );

  await recordAuditLog({
    entityType: 'site_visit',
    entityId: visit.id,
    entityRef: visit.visitRef,
    action: 'submitted',
    summary: `Submitted visit report ${visit.visitRef} (${completedCount}/${inspections.length} outlets, avg ${avg}%)`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

export async function deleteSiteVisit(visit: SiteVisit, actor: UserProfile): Promise<void> {
  writeCollection(
    'outletInspections',
    readCollection<OutletInspection>('outletInspections').filter((i) => i.visitId !== visit.id)
  );
  writeCollection(
    'siteVisits',
    readCollection<SiteVisit>('siteVisits').filter((v) => v.id !== visit.id)
  );

  await recordAuditLog({
    entityType: 'site_visit',
    entityId: visit.id,
    entityRef: visit.visitRef,
    action: 'deleted',
    summary: `Deleted site visit ${visit.visitRef}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

// ---------- Outlet Inspections ----------
export async function fetchAllInspections(user: UserProfile): Promise<OutletInspection[]> {
  let list = readCollection<OutletInspection>('outletInspections');
  if (user.role === 'outlet_manager') {
    if (!user.assignedOutletIds.length) return [];
    list = list.filter((i) => user.assignedOutletIds.includes(i.outletId));
  }
  return list.sort((a, b) => (b.visitDate || '').localeCompare(a.visitDate || ''));
}

export async function fetchInspectionsByVisit(visitId: string): Promise<OutletInspection[]> {
  return readCollection<OutletInspection>('outletInspections')
    .filter((i) => i.visitId === visitId)
    .sort((a, b) => a.inspectionRef.localeCompare(b.inspectionRef));
}

export async function fetchInspectionResponses(
  inspectionId: string
): Promise<InspectionResponse[]> {
  return readCollection<InspectionResponse>('inspectionResponses').filter(
    (r) => r.inspectionId === inspectionId
  );
}

export async function saveInspectionDraft(params: {
  inspection: OutletInspection;
  responses: Omit<InspectionResponse, 'id' | 'updatedAt' | 'updatedBy'>[];
  computed: Partial<OutletInspection>;
  submit?: boolean;
  actor: UserProfile;
}): Promise<void> {
  const { inspection, responses, computed, submit, actor } = params;
  const nowIso = new Date().toISOString();

  const existingResponses = readCollection<InspectionResponse>('inspectionResponses');
  const map = new Map<string, InspectionResponse>();
  existingResponses.forEach((r) => map.set(r.id, r));

  for (const resp of responses) {
    const respDocId = `${inspection.id}_${resp.itemId}`;
    map.set(respDocId, {
      id: respDocId,
      inspectionId: resp.inspectionId,
      visitId: resp.visitId,
      outletId: resp.outletId,
      categoryId: resp.categoryId,
      categoryName: resp.categoryName,
      itemId: resp.itemId,
      itemText: resp.itemText,
      response: resp.response,
      score: resp.score,
      notes: (resp.notes || '').slice(0, 1500),
      riskLevel: resp.riskLevel,
      recommendation: (resp.recommendation || '').slice(0, 1000),
      responsiblePerson: (resp.responsiblePerson || '').slice(0, 120),
      responsibleUserId: resp.responsibleUserId || '',
      targetDate: resp.targetDate || '',
      photoIds: (resp.photoIds || []).slice(0, 10),
      updatedBy: actor.uid,
      updatedAt: nowIso,
    });
  }
  writeCollection('inspectionResponses', Array.from(map.values()));

  const nowTime = new Date().toTimeString().slice(0, 5);
  const nextInspections = readCollection<OutletInspection>('outletInspections').map((item) => {
    if (item.id !== inspection.id) return item;
    return {
      ...item,
      startTime: inspection.startTime || nowTime,
      endTime: submit ? nowTime : inspection.endTime || '',
      status: submit ? ('submitted' as const) : ('in_progress' as const),
      overallScore: computed.overallScore ?? inspection.overallScore,
      grade: computed.grade ?? inspection.grade,
      categoryScores: computed.categoryScores ?? inspection.categoryScores ?? {},
      totalItems: computed.totalItems ?? inspection.totalItems ?? 0,
      answeredItems: computed.answeredItems ?? inspection.answeredItems ?? 0,
      applicableItems: computed.applicableItems ?? inspection.applicableItems ?? 0,
      compliantCount: computed.compliantCount ?? inspection.compliantCount ?? 0,
      minorCount: computed.minorCount ?? inspection.minorCount ?? 0,
      majorCount: computed.majorCount ?? inspection.majorCount ?? 0,
      nonCompliantCount: computed.nonCompliantCount ?? inspection.nonCompliantCount ?? 0,
      naCount: computed.naCount ?? inspection.naCount ?? 0,
      criticalFindingsCount:
        computed.criticalFindingsCount ?? inspection.criticalFindingsCount ?? 0,
      salesMetrics: computed.salesMetrics ?? inspection.salesMetrics,
      managementNotes: computed.managementNotes ?? inspection.managementNotes,
      positiveObservations: (
        computed.positiveObservations ??
        inspection.positiveObservations ??
        ''
      ).slice(0, 2000),
      improvementAreas: (computed.improvementAreas ?? inspection.improvementAreas ?? '').slice(
        0,
        2000
      ),
      recommendations: (computed.recommendations ?? inspection.recommendations ?? '').slice(
        0,
        2000
      ),
      inspectorRemarks: (computed.inspectorRemarks ?? inspection.inspectorRemarks ?? '').slice(
        0,
        2000
      ),
      locked: submit ? true : inspection.locked,
      submittedAt: submit ? nowIso : inspection.submittedAt,
      updatedAt: nowIso,
    };
  });
  writeCollection('outletInspections', nextInspections);

  // Sync parent site visit summary
  const siblingInspections = nextInspections.filter((i) => i.visitId === inspection.visitId);
  const completedCount = siblingInspections.filter((i) => i.status === 'submitted').length;
  const scored = siblingInspections.filter((i) => (i.applicableItems || 0) > 0);
  const avg =
    scored.length > 0
      ? Number((scored.reduce((s, i) => s + i.overallScore, 0) / scored.length).toFixed(1))
      : 0;
  writeCollection(
    'siteVisits',
    readCollection<SiteVisit>('siteVisits').map((v) =>
      v.id === inspection.visitId
        ? { ...v, completedCount, averageScore: avg, updatedAt: nowIso }
        : v
    )
  );

  if (submit) {
    await recordAuditLog({
      entityType: 'outlet_inspection',
      entityId: inspection.id,
      entityRef: inspection.inspectionRef,
      action: 'submitted',
      summary: `Submitted inspection ${inspection.inspectionRef} for ${inspection.outletName} (Score: ${computed.overallScore ?? inspection.overallScore}%)`,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
    });
  }
}

export async function acknowledgeInspection(
  inspection: OutletInspection,
  acknowledgement: string,
  actor: UserProfile
): Promise<void> {
  const nowIso = new Date().toISOString();
  writeCollection(
    'outletInspections',
    readCollection<OutletInspection>('outletInspections').map((i) =>
      i.id === inspection.id
        ? {
            ...i,
            managerAcknowledgement: acknowledgement.slice(0, 1000),
            acknowledgedBy: actor.displayName,
            acknowledgedAt: nowIso,
            updatedAt: nowIso,
          }
        : i
    )
  );

  await recordAuditLog({
    entityType: 'outlet_inspection',
    entityId: inspection.id,
    entityRef: inspection.inspectionRef,
    action: 'acknowledged',
    summary: `Outlet Manager ${actor.displayName} acknowledged ${inspection.inspectionRef}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

// ---------- Findings ----------
export async function fetchFindings(user: UserProfile): Promise<Finding[]> {
  let list = readCollection<Finding>('findings');
  if (user.role === 'outlet_manager') {
    if (!user.assignedOutletIds.length) return [];
    list = list.filter((f) => user.assignedOutletIds.includes(f.outletId));
  }
  return list.sort((a, b) => (b.findingRef || '').localeCompare(a.findingRef || ''));
}

export async function createFinding(
  data: Omit<Finding, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = genId('find');
  const now = new Date().toISOString();
  const finding: Finding = {
    id,
    findingRef: data.findingRef,
    visitId: data.visitId || '',
    visitRef: data.visitRef || '',
    inspectionId: data.inspectionId || '',
    inspectionRef: data.inspectionRef || '',
    outletId: data.outletId,
    outletCode: data.outletCode || '',
    outletName: data.outletName,
    region: data.region || '',
    categoryId: data.categoryId || '',
    categoryName: data.categoryName || '',
    itemId: data.itemId || '',
    description: data.description.slice(0, 2000),
    severity: data.severity,
    rootCause: (data.rootCause || '').slice(0, 1000),
    recommendation: (data.recommendation || '').slice(0, 1000),
    responsiblePerson: (data.responsiblePerson || '').slice(0, 120),
    responsibleUserId: data.responsibleUserId || '',
    targetDate: data.targetDate || '',
    status: data.status || 'open',
    photoIds: (data.photoIds || []).slice(0, 10),
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  };
  writeCollection('findings', [...readCollection<Finding>('findings'), finding]);

  await recordAuditLog({
    entityType: 'finding',
    entityId: id,
    entityRef: data.findingRef,
    action: 'created',
    summary: `Logged ${data.severity} finding ${data.findingRef} at ${data.outletName}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
  return id;
}

export async function updateFinding(
  findingId: string,
  updates: Partial<
    Pick<
      Finding,
      | 'description'
      | 'severity'
      | 'rootCause'
      | 'recommendation'
      | 'responsiblePerson'
      | 'responsibleUserId'
      | 'targetDate'
      | 'status'
      | 'photoIds'
    >
  >,
  actor: UserProfile
): Promise<void> {
  writeCollection(
    'findings',
    readCollection<Finding>('findings').map((f) =>
      f.id === findingId ? { ...f, ...stripUndefined(updates), updatedAt: new Date().toISOString() } : f
    )
  );
  await recordAuditLog({
    entityType: 'finding',
    entityId: findingId,
    action: 'updated',
    summary: `Updated finding status to ${updates.status || 'modified'}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

export async function deleteFinding(finding: Finding, actor: UserProfile): Promise<void> {
  writeCollection(
    'findings',
    readCollection<Finding>('findings').filter((f) => f.id !== finding.id)
  );
  await recordAuditLog({
    entityType: 'finding',
    entityId: finding.id,
    entityRef: finding.findingRef,
    action: 'deleted',
    summary: `Deleted finding ${finding.findingRef}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

// ---------- Corrective Actions ----------
export async function fetchCorrectiveActions(user: UserProfile): Promise<CorrectiveAction[]> {
  let list = readCollection<CorrectiveAction>('correctiveActions');
  if (user.role === 'outlet_manager') {
    if (!user.assignedOutletIds.length) return [];
    list = list.filter((a) => user.assignedOutletIds.includes(a.outletId));
  }
  return list.sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
}

export async function createCorrectiveAction(
  data: Omit<CorrectiveAction, 'id' | 'assignedById' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = genId('act');
  const now = new Date().toISOString();
  const action: CorrectiveAction = {
    id,
    actionRef: data.actionRef,
    findingId: data.findingId || '',
    findingRef: data.findingRef || '',
    visitId: data.visitId || '',
    inspectionId: data.inspectionId || '',
    outletId: data.outletId,
    outletCode: data.outletCode || '',
    outletName: data.outletName,
    region: data.region || '',
    categoryName: data.categoryName || '',
    problemDescription: data.problemDescription.slice(0, 2000),
    requiredAction: data.requiredAction.slice(0, 2000),
    responsiblePerson: (data.responsiblePerson || '').slice(0, 120),
    responsibleUserId: data.responsibleUserId || '',
    assignedBy: actor.displayName,
    assignedById: actor.uid,
    dateAssigned: data.dateAssigned || now.slice(0, 10),
    dueDate: data.dueDate,
    priority: data.priority,
    status: data.status || 'open',
    completionRemarks: '',
    beforePhotoIds: (data.beforePhotoIds || []).slice(0, 10),
    completionPhotoIds: [],
    verifiedBy: '',
    verifiedById: '',
    closureDate: '',
    createdAt: now,
    updatedAt: now,
  };
  writeCollection('correctiveActions', [
    ...readCollection<CorrectiveAction>('correctiveActions'),
    action,
  ]);

  await recordAuditLog({
    entityType: 'corrective_action',
    entityId: id,
    entityRef: data.actionRef,
    action: 'created',
    summary: `Assigned corrective action ${data.actionRef} to ${data.responsiblePerson || data.outletName}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
  return id;
}

export async function updateCorrectiveAction(
  actionId: string,
  updates: Partial<CorrectiveAction>,
  actor: UserProfile,
  actionRef?: string
): Promise<void> {
  const patch = stripUndefined({
    problemDescription: updates.problemDescription,
    requiredAction: updates.requiredAction,
    responsiblePerson: updates.responsiblePerson,
    responsibleUserId: updates.responsibleUserId,
    dueDate: updates.dueDate,
    priority: updates.priority,
    status: updates.status,
    completionRemarks: updates.completionRemarks,
    beforePhotoIds: updates.beforePhotoIds,
    completionPhotoIds: updates.completionPhotoIds,
    verifiedBy: updates.verifiedBy,
    verifiedById: updates.verifiedById,
    closureDate: updates.closureDate,
    updatedAt: new Date().toISOString(),
  });
  writeCollection(
    'correctiveActions',
    readCollection<CorrectiveAction>('correctiveActions').map((a) =>
      a.id === actionId ? { ...a, ...patch } : a
    )
  );
  await recordAuditLog({
    entityType: 'corrective_action',
    entityId: actionId,
    entityRef: actionRef,
    action: updates.status === 'closed' ? 'closed' : 'updated',
    summary: `Updated action ${actionRef || actionId} status to ${updates.status || 'updated'}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

export async function deleteCorrectiveAction(
  action: CorrectiveAction,
  actor: UserProfile
): Promise<void> {
  writeCollection(
    'correctiveActions',
    readCollection<CorrectiveAction>('correctiveActions').filter((a) => a.id !== action.id)
  );
  await recordAuditLog({
    entityType: 'corrective_action',
    entityId: action.id,
    entityRef: action.actionRef,
    action: 'deleted',
    summary: `Deleted corrective action ${action.actionRef}`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
}

// ---------- Photo Evidence ----------
export async function fetchPhotoEvidence(
  user: UserProfile,
  filters?: { inspectionId?: string; outletId?: string; actionId?: string }
): Promise<PhotoEvidence[]> {
  let list = readCollection<PhotoEvidence>('photoEvidence');
  if (filters?.inspectionId) {
    return list.filter((p) => p.inspectionId === filters.inspectionId);
  }
  if (filters?.actionId) {
    return list.filter((p) => p.actionId === filters.actionId);
  }
  if (user.role === 'outlet_manager') {
    if (!user.assignedOutletIds.length) return [];
    list = list.filter((p) => user.assignedOutletIds.includes(p.outletId));
  }
  return list;
}

export async function createPhotoEvidence(
  data: Omit<PhotoEvidence, 'id' | 'uploadedBy' | 'uploadedByName' | 'createdAt'>,
  actor: UserProfile
): Promise<PhotoEvidence> {
  const photo: PhotoEvidence = {
    id: genId('photo'),
    outletId: data.outletId,
    visitId: data.visitId || '',
    inspectionId: data.inspectionId || '',
    itemId: data.itemId || '',
    findingId: data.findingId || '',
    actionId: data.actionId || '',
    photoType: data.photoType,
    description: (data.description || '').slice(0, 500),
    storagePath: data.storagePath,
    downloadUrl: data.downloadUrl,
    fileName: (data.fileName || '').slice(0, 200),
    contentType: data.contentType || 'image/jpeg',
    sizeBytes: data.sizeBytes || 0,
    uploadedBy: actor.uid,
    uploadedByName: actor.displayName,
    createdAt: new Date().toISOString(),
  };
  writeCollection('photoEvidence', [...readCollection<PhotoEvidence>('photoEvidence'), photo]);
  return photo;
}

export async function deletePhotoEvidence(photoId: string): Promise<void> {
  writeCollection(
    'photoEvidence',
    readCollection<PhotoEvidence>('photoEvidence').filter((p) => p.id !== photoId)
  );
}

// ---------- Reports ----------
export async function fetchAuditReports(user: UserProfile): Promise<AuditReport[]> {
  let list = readCollection<AuditReport>('auditReports');
  if (user.role === 'outlet_manager') {
    if (!user.assignedOutletIds.length) return [];
    list = list.filter((r) => !!r.outletId && user.assignedOutletIds.includes(r.outletId));
  }
  return list;
}

export async function createAuditReportRecord(
  data: Omit<AuditReport, 'id' | 'generatedBy' | 'generatedByName' | 'createdAt'>,
  actor: UserProfile
): Promise<string> {
  const id = genId('rpt');
  const report: AuditReport = {
    id,
    ...data,
    generatedBy: actor.uid,
    generatedByName: actor.displayName,
    createdAt: new Date().toISOString(),
  };
  writeCollection('auditReports', [...readCollection<AuditReport>('auditReports'), report]);
  return id;
}

// ---------- Notifications ----------
export async function fetchMyNotifications(uid: string): Promise<AppNotification[]> {
  return readCollection<AppNotification>('notifications').filter((n) => n.userId === uid);
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  writeCollection(
    'notifications',
    readCollection<AppNotification>('notifications').map((n) =>
      n.id === notificationId ? { ...n, read: true } : n
    )
  );
}

// ---------- Workspace Data Reset ----------
export async function clearOperationalData(actor: UserProfile): Promise<number> {
  const collectionsToClear = [
    'outlets',
    'siteVisits',
    'outletInspections',
    'inspectionResponses',
    'findings',
    'correctiveActions',
    'photoEvidence',
    'auditReports',
  ];

  let deletedTotal = 0;
  for (const colName of collectionsToClear) {
    const items = readCollection<unknown>(colName);
    deletedTotal += items.length;
    localStorage.removeItem(storageKey(colName));
  }

  await recordAuditLog({
    entityType: 'workspace',
    entityId: 'reset',
    action: 'data_cleared',
    summary: `Cleared ${deletedTotal} operational records across outlets, visits, inspections, findings, actions, photos, and reports.`,
    actorId: actor.uid,
    actorName: actor.displayName,
    actorRole: actor.role,
  });
  return deletedTotal;
}
