import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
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

function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k as keyof T] = v as T[keyof T];
    }
  }
  return out;
}

function mapDocs<T>(snap: { docs: { id: string; data: () => Record<string, unknown> }[] }): T[] {
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as unknown as T);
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
    await addDoc(
      collection(db, 'auditLogs'),
      stripUndefined({
        ...params,
        summary: params.summary.slice(0, 1000),
        createdAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Audit log write failed:', err);
  }
}

export async function fetchAuditLogs(maxCount = 50): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(maxCount));
    const snap = await getDocs(q);
    return mapDocs<AuditLog>(snap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

// ---------- Users & Staff Directory ----------
export async function fetchAllUsers(): Promise<UserProfile[]> {
  try {
    const q = query(collection(db, 'users'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

export async function fetchStaffDirectory(): Promise<StaffDirectoryEntry[]> {
  try {
    const q = query(collection(db, 'staffDirectory'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffDirectoryEntry);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'staffDirectory');
  }
}

export async function adminUpdateUser(
  uid: string,
  updates: Partial<Pick<UserProfile, 'role' | 'assignedRegion' | 'assignedOutletIds' | 'jobTitle' | 'isActive' | 'phone' | 'displayName'>>,
  actor: UserProfile
): Promise<void> {
  try {
    const isPromotingToSuperAdmin = updates.role === 'super_admin';
    const normalizedUpdates = isPromotingToSuperAdmin
      ? {
          ...updates,
          assignedRegion: 'All Regions',
          assignedOutletIds: updates.assignedOutletIds?.slice(0, 25),
        }
      : updates;
    const batch = writeBatch(db);
    const userRef = doc(db, 'users', uid);
    batch.update(
      userRef,
      stripUndefined({
        ...normalizedUpdates,
        updatedAt: serverTimestamp(),
      })
    );
    const staffRef = doc(db, 'staffDirectory', uid);
    batch.set(
      staffRef,
      stripUndefined({
        uid,
        displayName: normalizedUpdates.displayName || 'User',
        role: normalizedUpdates.role || 'outlet_manager',
        assignedRegion: normalizedUpdates.assignedRegion,
        jobTitle: normalizedUpdates.jobTitle,
        isActive: normalizedUpdates.isActive ?? true,
        updatedAt: serverTimestamp(),
      }),
      { merge: true }
    );
    await batch.commit();
    await recordAuditLog({
      entityType: 'user',
      entityId: uid,
      action: 'role_updated',
      summary: `Updated user access (${normalizedUpdates.role || 'profile'}) by ${actor.displayName}`,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function syncSuperAdminAssignments(
  actor: UserProfile,
  outlets: Outlet[]
): Promise<{ profileChanged: boolean; updatedOutlets: Outlet[] }> {
  if (actor.role !== 'super_admin') {
    return { profileChanged: false, updatedOutlets: outlets };
  }

  const targetOutletIds = outlets.map((o) => o.id).slice(0, 25);
  const currentSorted = [...(actor.assignedOutletIds || [])].slice(0, 25).sort();
  const targetSorted = [...targetOutletIds].sort();
  const outletsMismatch =
    currentSorted.length !== targetSorted.length ||
    currentSorted.some((id, idx) => id !== targetSorted[idx]);
  const regionMismatch = actor.assignedRegion !== 'All Regions';

  const outletsMissingAreaManager = outlets.filter((o) => !o.areaManagerId);
  let profileChanged = false;
  let updatedOutlets = outlets;

  try {
    if (outletsMismatch || regionMismatch || outletsMissingAreaManager.length > 0) {
      const batch = writeBatch(db);
      if (outletsMismatch || regionMismatch) {
        batch.update(doc(db, 'users', actor.uid), {
          assignedRegion: 'All Regions',
          assignedOutletIds: targetOutletIds,
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'staffDirectory', actor.uid),
          {
            uid: actor.uid,
            displayName: actor.displayName,
            role: actor.role,
            assignedRegion: 'All Regions',
            jobTitle: actor.jobTitle || 'Head of Retail Operations',
            isActive: actor.isActive,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        profileChanged = true;
      }

      if (outletsMissingAreaManager.length > 0) {
        outletsMissingAreaManager.slice(0, 200).forEach((o) => {
          batch.update(doc(db, 'outlets', o.id), {
            areaManagerId: actor.uid,
            areaManagerName: actor.displayName,
            updatedAt: serverTimestamp(),
          });
        });
        updatedOutlets = outlets.map((o) =>
          !o.areaManagerId
            ? { ...o, areaManagerId: actor.uid, areaManagerName: actor.displayName }
            : o
        );
      }

      await batch.commit();
    }
  } catch (err) {
    console.warn('Super Admin assignment sync skipped:', err);
  }

  return { profileChanged, updatedOutlets };
}

// ---------- Settings ----------
export async function fetchAppSettings(): Promise<AppSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'app'));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as AppSettings;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/app');
  }
}

export async function saveAppSettings(
  data: Omit<AppSettings, 'id' | 'updatedAt'>,
  actor: UserProfile
): Promise<void> {
  try {
    const existing = await getDoc(doc(db, 'settings', 'app'));
    if (existing.exists()) {
      await updateDoc(
        doc(db, 'settings', 'app'),
        stripUndefined({
          companyName: data.companyName,
          currencyCode: data.currencyCode,
          currencySymbol: data.currencySymbol,
          defaultScoringValues: data.defaultScoringValues,
          defaultThresholds: data.defaultThresholds,
          auditFrequencyDays: data.auditFrequencyDays ?? 30,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await setDoc(
        doc(db, 'settings', 'app'),
        stripUndefined({
          companyName: data.companyName,
          currencyCode: data.currencyCode,
          currencySymbol: data.currencySymbol,
          defaultScoringValues: data.defaultScoringValues,
          defaultThresholds: data.defaultThresholds,
          auditFrequencyDays: data.auditFrequencyDays ?? 30,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        })
      );
    }
    await recordAuditLog({
      entityType: 'settings',
      entityId: 'app',
      action: 'updated',
      summary: `Updated organization settings (${data.companyName}, ${data.currencyCode})`,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/app');
  }
}

// ---------- Inspection Templates ----------
export async function fetchActiveTemplate(): Promise<InspectionTemplate | null> {
  try {
    const q = query(collection(db, 'inspectionTemplates'), where('isActive', '==', true), limit(5));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const docs = mapDocs<InspectionTemplate>(snap);
    return docs.sort((a, b) => b.version - a.version)[0];
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'inspectionTemplates');
  }
}

export async function fetchAllTemplates(): Promise<InspectionTemplate[]> {
  try {
    const q = query(collection(db, 'inspectionTemplates'), limit(20));
    const snap = await getDocs(q);
    return mapDocs<InspectionTemplate>(snap).sort((a, b) => b.version - a.version);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'inspectionTemplates');
  }
}

export function buildLocalFallbackTemplate(): InspectionTemplate {
  return {
    id: 'default_v1',
    name: 'Standard Retail Operations Audit Checklist',
    description: 'Comprehensive 12-category retail store inspection covering A–L operational pillars.',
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
  try {
    if (existingId && existingId !== 'default_v1') {
      await updateDoc(
        doc(db, 'inspectionTemplates', existingId),
        stripUndefined({
          name: template.name,
          description: template.description || '',
          version: template.version,
          isActive: template.isActive,
          categories: template.categories,
          scoringValues: template.scoringValues,
          categoryWeights: template.categoryWeights || {},
          thresholds: template.thresholds,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        })
      );
      await recordAuditLog({
        entityType: 'template',
        entityId: existingId,
        action: 'updated',
        summary: `Updated inspection template "${template.name}" to v${template.version}`,
        actorId: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
      });
      return existingId;
    } else {
      const ref = doc(db, 'inspectionTemplates', 'default_v1');
      const snap = await getDoc(ref);
      const payload = stripUndefined({
        name: template.name,
        description: template.description || '',
        version: template.version,
        isActive: template.isActive,
        categories: template.categories,
        scoringValues: template.scoringValues,
        categoryWeights: template.categoryWeights || {},
        thresholds: template.thresholds,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
      if (snap.exists()) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
      }
      await recordAuditLog({
        entityType: 'template',
        entityId: ref.id,
        action: 'saved',
        summary: `Saved inspection template "${template.name}" v${template.version}`,
        actorId: actor.uid,
        actorName: actor.displayName,
        actorRole: actor.role,
      });
      return ref.id;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'inspectionTemplates');
  }
}

// ---------- Outlets ----------
export async function fetchOutlets(user: UserProfile): Promise<Outlet[]> {
  try {
    let q;
    if (user.role === 'outlet_manager') {
      q = query(
        collection(db, 'outlets'),
        where('outletManagerId', '==', user.uid),
        limit(50)
      );
    } else {
      q = query(collection(db, 'outlets'), limit(200));
    }
    const snap = await getDocs(q);
    return mapDocs<Outlet>(snap).sort((a, b) => a.outletCode.localeCompare(b.outletCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'outlets');
  }
}

export async function createOutlet(
  data: Omit<Outlet, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  try {
    const areaManagerId =
      data.areaManagerId || (actor.role === 'super_admin' ? actor.uid : '');
    const areaManagerName =
      data.areaManagerName || (actor.role === 'super_admin' ? actor.displayName : '');
    const docRef = await addDoc(
      collection(db, 'outlets'),
      stripUndefined({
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
        areaManagerId,
        areaManagerName,
        outletManagerId: data.outletManagerId || '',
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    if (actor.role === 'super_admin') {
      const nextOutletIds = Array.from(
        new Set([...(actor.assignedOutletIds || []), docRef.id])
      ).slice(0, 25);
      await updateDoc(doc(db, 'users', actor.uid), {
        assignedRegion: 'All Regions',
        assignedOutletIds: nextOutletIds,
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      entityType: 'outlet',
      entityId: docRef.id,
      entityRef: data.outletCode,
      action: 'created',
      summary: `Added outlet ${data.outletCode} — ${data.outletName}`,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'outlets');
  }
}

export async function updateOutlet(
  outletId: string,
  data: Partial<Omit<Outlet, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'outlets', outletId),
      stripUndefined({
        ...data,
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `outlets/${outletId}`);
  }
}

export async function deleteOutlet(outlet: Outlet, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'outlets', outlet.id));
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
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `outlets/${outlet.id}`);
  }
}

// ---------- Site Visits ----------
export async function fetchSiteVisits(user: UserProfile): Promise<SiteVisit[]> {
  if (user.role === 'outlet_manager') return [];
  try {
    const q = query(collection(db, 'siteVisits'), limit(150));
    const snap = await getDocs(q);
    return mapDocs<SiteVisit>(snap).sort((a, b) => (b.visitDate || '').localeCompare(a.visitDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'siteVisits');
  }
}

export async function fetchSiteVisit(visitId: string): Promise<SiteVisit | null> {
  try {
    const snap = await getDoc(doc(db, 'siteVisits', visitId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() } as SiteVisit;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `siteVisits/${visitId}`);
  }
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
  try {
    const visitDocRef = doc(collection(db, 'siteVisits'));
    const batch = writeBatch(db);
    const outletIds = params.outlets.map((o) => o.id).slice(0, 25);

    batch.set(
      visitDocRef,
      stripUndefined({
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    params.outlets.slice(0, 25).forEach((outlet, idx) => {
      const inspRef = doc(collection(db, 'outletInspections'));
      const letter = String.fromCharCode(65 + (idx % 26));
      batch.set(
        inspRef,
        stripUndefined({
          inspectionRef: `INS-${params.visitRef.replace(/^RV-/, '')}-${letter}`,
          visitId: visitDocRef.id,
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    await batch.commit();

    await recordAuditLog({
      entityType: 'site_visit',
      entityId: visitDocRef.id,
      entityRef: params.visitRef,
      action: 'created',
      summary: `Created multi-outlet visit ${params.visitRef} with ${outletIds.length} outlet(s)`,
      actorId: params.actor.uid,
      actorName: params.actor.displayName,
      actorRole: params.actor.role,
    });

    return visitDocRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'siteVisits');
  }
}

export async function addOutletToVisit(
  visit: SiteVisit,
  outlet: Outlet,
  existingCount: number,
  templateId: string,
  templateVersion: number,
  actor: UserProfile
): Promise<string> {
  try {
    if (visit.outletIds.includes(outlet.id)) {
      throw new Error('This outlet is already part of the site visit.');
    }
    if (visit.outletIds.length >= 25) {
      throw new Error('Maximum of 25 outlets per site visit session.');
    }
    const batch = writeBatch(db);
    const inspRef = doc(collection(db, 'outletInspections'));
    const suffix = String.fromCharCode(65 + (existingCount % 26)) + (existingCount >= 26 ? existingCount : '');
    batch.set(
      inspRef,
      stripUndefined({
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    const newOutletIds = [...visit.outletIds, outlet.id];
    batch.update(doc(db, 'siteVisits', visit.id), {
      outletIds: newOutletIds,
      outletCount: newOutletIds.length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return inspRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `siteVisits/${visit.id}`);
  }
}

export async function removeOutletFromVisit(
  visit: SiteVisit,
  inspection: OutletInspection,
  actor: UserProfile
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'outletInspections', inspection.id));
    const newOutletIds = visit.outletIds.filter((id) => id !== inspection.outletId);
    batch.update(doc(db, 'siteVisits', visit.id), {
      outletIds: newOutletIds,
      outletCount: newOutletIds.length,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `siteVisits/${visit.id}`);
  }
}

export async function submitSiteVisit(
  visit: SiteVisit,
  inspections: OutletInspection[],
  overallRemarks: string,
  actor: UserProfile
): Promise<void> {
  try {
    const scored = inspections.filter((i) => i.status === 'submitted' || (i.applicableItems || 0) > 0);
    const avg =
      scored.length > 0
        ? Number((scored.reduce((sum, i) => sum + i.overallScore, 0) / scored.length).toFixed(1))
        : 0;
    const completedCount = inspections.filter((i) => i.status === 'submitted').length;
    const nowTime = new Date().toTimeString().slice(0, 5);
    await updateDoc(doc(db, 'siteVisits', visit.id), {
      status: 'submitted',
      endTime: nowTime,
      completedCount,
      averageScore: avg,
      overallRemarks: overallRemarks.slice(0, 2000),
      submittedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `siteVisits/${visit.id}`);
  }
}

export async function deleteSiteVisit(visit: SiteVisit, actor: UserProfile): Promise<void> {
  try {
    const inspSnap = await getDocs(
      query(collection(db, 'outletInspections'), where('visitId', '==', visit.id), limit(30))
    );
    const batch = writeBatch(db);
    inspSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'siteVisits', visit.id));
    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `siteVisits/${visit.id}`);
  }
}

// ---------- Outlet Inspections ----------
export async function fetchAllInspections(user: UserProfile): Promise<OutletInspection[]> {
  try {
    let q;
    if (user.role === 'outlet_manager') {
      if (!user.assignedOutletIds.length) return [];
      q = query(
        collection(db, 'outletInspections'),
        where('outletId', 'in', user.assignedOutletIds.slice(0, 10)),
        limit(100)
      );
    } else {
      q = query(collection(db, 'outletInspections'), limit(250));
    }
    const snap = await getDocs(q);
    return mapDocs<OutletInspection>(snap).sort((a, b) => (b.visitDate || '').localeCompare(a.visitDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'outletInspections');
  }
}

export async function fetchInspectionsByVisit(visitId: string): Promise<OutletInspection[]> {
  try {
    const q = query(
      collection(db, 'outletInspections'),
      where('visitId', '==', visitId),
      limit(30)
    );
    const snap = await getDocs(q);
    return mapDocs<OutletInspection>(snap).sort((a, b) =>
      a.inspectionRef.localeCompare(b.inspectionRef)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'outletInspections');
  }
}

export async function fetchInspectionResponses(inspectionId: string): Promise<InspectionResponse[]> {
  try {
    const q = query(
      collection(db, 'inspectionResponses'),
      where('inspectionId', '==', inspectionId),
      limit(200)
    );
    const snap = await getDocs(q);
    return mapDocs<InspectionResponse>(snap);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'inspectionResponses');
  }
}

export async function saveInspectionDraft(params: {
  inspection: OutletInspection;
  responses: Omit<InspectionResponse, 'id' | 'updatedAt' | 'updatedBy'>[];
  computed: Partial<OutletInspection>;
  submit?: boolean;
  actor: UserProfile;
}): Promise<void> {
  try {
    const { inspection, responses, computed, submit, actor } = params;
    const batch = writeBatch(db);

    for (const resp of responses) {
      const respDocId = `${inspection.id}_${resp.itemId}`;
      const respRef = doc(db, 'inspectionResponses', respDocId);
      batch.set(
        respRef,
        stripUndefined({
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
          updatedAt: serverTimestamp(),
        })
      );
    }

    const nowTime = new Date().toTimeString().slice(0, 5);
    const inspectionPatch = stripUndefined({
      startTime: inspection.startTime || nowTime,
      endTime: submit ? nowTime : inspection.endTime || '',
      status: submit ? 'submitted' : 'in_progress',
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
      criticalFindingsCount: computed.criticalFindingsCount ?? inspection.criticalFindingsCount ?? 0,
      salesMetrics: computed.salesMetrics ?? inspection.salesMetrics,
      managementNotes: computed.managementNotes ?? inspection.managementNotes,
      positiveObservations: (computed.positiveObservations ?? inspection.positiveObservations ?? '').slice(0, 2000),
      improvementAreas: (computed.improvementAreas ?? inspection.improvementAreas ?? '').slice(0, 2000),
      recommendations: (computed.recommendations ?? inspection.recommendations ?? '').slice(0, 2000),
      inspectorRemarks: (computed.inspectorRemarks ?? inspection.inspectorRemarks ?? '').slice(0, 2000),
      locked: submit ? true : inspection.locked,
      submittedAt: submit ? new Date().toISOString() : inspection.submittedAt,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'outletInspections', inspection.id), inspectionPatch);
    await batch.commit();

    // Update parent site visit summary stats
    try {
      const siblingInspections = await fetchInspectionsByVisit(inspection.visitId);
      const completedCount = siblingInspections.filter((i) => i.status === 'submitted').length;
      const scored = siblingInspections.filter((i) => (i.applicableItems || 0) > 0);
      const avg =
        scored.length > 0
          ? Number((scored.reduce((s, i) => s + i.overallScore, 0) / scored.length).toFixed(1))
          : 0;
      await updateDoc(doc(db, 'siteVisits', inspection.visitId), {
        completedCount,
        averageScore: avg,
        updatedAt: serverTimestamp(),
      });
    } catch (syncErr) {
      console.warn('Visit summary sync skipped:', syncErr);
    }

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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `outletInspections/${params.inspection.id}`);
  }
}

export async function acknowledgeInspection(
  inspection: OutletInspection,
  acknowledgement: string,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(doc(db, 'outletInspections', inspection.id), {
      managerAcknowledgement: acknowledgement.slice(0, 1000),
      acknowledgedBy: actor.displayName,
      acknowledgedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `outletInspections/${inspection.id}`);
  }
}

// ---------- Findings ----------
export async function fetchFindings(user: UserProfile): Promise<Finding[]> {
  try {
    let q;
    if (user.role === 'outlet_manager') {
      if (!user.assignedOutletIds.length) return [];
      q = query(
        collection(db, 'findings'),
        where('outletId', 'in', user.assignedOutletIds.slice(0, 10)),
        limit(150)
      );
    } else {
      q = query(collection(db, 'findings'), limit(250));
    }
    const snap = await getDocs(q);
    return mapDocs<Finding>(snap).sort((a, b) => (b.findingRef || '').localeCompare(a.findingRef || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'findings');
  }
}

export async function createFinding(
  data: Omit<Finding, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  try {
    const docRef = await addDoc(
      collection(db, 'findings'),
      stripUndefined({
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await recordAuditLog({
      entityType: 'finding',
      entityId: docRef.id,
      entityRef: data.findingRef,
      action: 'created',
      summary: `Logged ${data.severity} finding ${data.findingRef} at ${data.outletName}`,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'findings');
  }
}

export async function updateFinding(
  findingId: string,
  updates: Partial<Pick<Finding, 'description' | 'severity' | 'rootCause' | 'recommendation' | 'responsiblePerson' | 'responsibleUserId' | 'targetDate' | 'status' | 'photoIds'>>,
  actor: UserProfile
): Promise<void> {
  try {
    await updateDoc(
      doc(db, 'findings', findingId),
      stripUndefined({
        ...updates,
        updatedAt: serverTimestamp(),
      })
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `findings/${findingId}`);
  }
}

export async function deleteFinding(finding: Finding, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'findings', finding.id));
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
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `findings/${finding.id}`);
  }
}

// ---------- Corrective Actions ----------
export async function fetchCorrectiveActions(user: UserProfile): Promise<CorrectiveAction[]> {
  try {
    let q;
    if (user.role === 'outlet_manager') {
      if (!user.assignedOutletIds.length) return [];
      q = query(
        collection(db, 'correctiveActions'),
        where('outletId', 'in', user.assignedOutletIds.slice(0, 10)),
        limit(150)
      );
    } else {
      q = query(collection(db, 'correctiveActions'), limit(250));
    }
    const snap = await getDocs(q);
    return mapDocs<CorrectiveAction>(snap).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'correctiveActions');
  }
}

export async function createCorrectiveAction(
  data: Omit<CorrectiveAction, 'id' | 'assignedById' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  try {
    const docRef = await addDoc(
      collection(db, 'correctiveActions'),
      stripUndefined({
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
        dateAssigned: data.dateAssigned || new Date().toISOString().slice(0, 10),
        dueDate: data.dueDate,
        priority: data.priority,
        status: data.status || 'open',
        completionRemarks: '',
        beforePhotoIds: (data.beforePhotoIds || []).slice(0, 10),
        completionPhotoIds: [],
        verifiedBy: '',
        verifiedById: '',
        closureDate: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await recordAuditLog({
      entityType: 'corrective_action',
      entityId: docRef.id,
      entityRef: data.actionRef,
      action: 'created',
      summary: `Assigned corrective action ${data.actionRef} to ${data.responsiblePerson || data.outletName}`,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: actor.role,
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'correctiveActions');
  }
}

export async function updateCorrectiveAction(
  actionId: string,
  updates: Partial<CorrectiveAction>,
  actor: UserProfile,
  actionRef?: string
): Promise<void> {
  try {
    const payload = stripUndefined({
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
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'correctiveActions', actionId), payload);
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `correctiveActions/${actionId}`);
  }
}

export async function deleteCorrectiveAction(action: CorrectiveAction, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'correctiveActions', action.id));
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
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `correctiveActions/${action.id}`);
  }
}

// ---------- Photo Evidence ----------
export async function fetchPhotoEvidence(
  user: UserProfile,
  filters?: { inspectionId?: string; outletId?: string; actionId?: string }
): Promise<PhotoEvidence[]> {
  try {
    if (filters?.inspectionId) {
      const q = query(
        collection(db, 'photoEvidence'),
        where('inspectionId', '==', filters.inspectionId),
        limit(100)
      );
      return mapDocs<PhotoEvidence>(await getDocs(q));
    }
    if (filters?.actionId) {
      const q = query(
        collection(db, 'photoEvidence'),
        where('actionId', '==', filters.actionId),
        limit(50)
      );
      return mapDocs<PhotoEvidence>(await getDocs(q));
    }
    if (user.role === 'outlet_manager') {
      if (!user.assignedOutletIds.length) return [];
      const q = query(
        collection(db, 'photoEvidence'),
        where('outletId', 'in', user.assignedOutletIds.slice(0, 10)),
        limit(100)
      );
      return mapDocs<PhotoEvidence>(await getDocs(q));
    }
    const q = query(collection(db, 'photoEvidence'), limit(150));
    return mapDocs<PhotoEvidence>(await getDocs(q));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'photoEvidence');
  }
}

export async function createPhotoEvidence(
  data: Omit<PhotoEvidence, 'id' | 'uploadedBy' | 'uploadedByName' | 'createdAt'>,
  actor: UserProfile
): Promise<PhotoEvidence> {
  try {
    const docRef = await addDoc(
      collection(db, 'photoEvidence'),
      stripUndefined({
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
        createdAt: serverTimestamp(),
      })
    );
    return {
      id: docRef.id,
      ...data,
      uploadedBy: actor.uid,
      uploadedByName: actor.displayName,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'photoEvidence');
  }
}

export async function deletePhotoEvidence(photoId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'photoEvidence', photoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `photoEvidence/${photoId}`);
  }
}

// ---------- Reports ----------
export async function fetchAuditReports(user: UserProfile): Promise<AuditReport[]> {
  try {
    let q;
    if (user.role === 'outlet_manager') {
      if (!user.assignedOutletIds.length) return [];
      q = query(
        collection(db, 'auditReports'),
        where('outletId', 'in', user.assignedOutletIds.slice(0, 10)),
        limit(50)
      );
    } else {
      q = query(collection(db, 'auditReports'), limit(100));
    }
    return mapDocs<AuditReport>(await getDocs(q));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditReports');
  }
}

export async function createAuditReportRecord(
  data: Omit<AuditReport, 'id' | 'generatedBy' | 'generatedByName' | 'createdAt'>,
  actor: UserProfile
): Promise<string> {
  try {
    const docRef = await addDoc(
      collection(db, 'auditReports'),
      stripUndefined({
        ...data,
        generatedBy: actor.uid,
        generatedByName: actor.displayName,
        createdAt: serverTimestamp(),
      })
    );
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'auditReports');
  }
}

// ---------- Notifications ----------
export async function fetchMyNotifications(uid: string): Promise<AppNotification[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', uid),
      limit(30)
    );
    return mapDocs<AppNotification>(await getDocs(q));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

// ---------- Workspace Data Reset (Super Admin Only) ----------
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
  try {
    for (const colName of collectionsToClear) {
      let hasMore = true;
      while (hasMore) {
        const snap = await getDocs(query(collection(db, colName), limit(200)));
        if (snap.empty) {
          hasMore = false;
          break;
        }
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
        deletedTotal += snap.size;
        if (snap.size < 200) hasMore = false;
      }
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
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'workspace');
  }
}
