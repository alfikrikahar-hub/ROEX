import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Save,
  Lock,
  Camera,
  Upload,
  FileDown,
  Printer,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Plus,
  Trash2,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import {
  ChecklistItemDef,
  CorrectiveAction,
  Finding,
  InspectionTemplate,
  ManagementNotes,
  OutletInspection,
  PhotoEvidence,
  ResponseOption,
  RiskLevel,
  SalesMetrics,
  StaffDirectoryEntry,
  UserProfile,
} from '../types';
import {
  acknowledgeInspection,
  createAuditReportRecord,
  createCorrectiveAction,
  createFinding,
  createPhotoEvidence,
  deletePhotoEvidence,
  fetchInspectionResponses,
  fetchPhotoEvidence,
  saveInspectionDraft,
} from '../services/firestoreService';
import { calculateInspectionScore, formatDateShort, generateRef, getResponseScore } from '../lib/scoring';
import { deleteEvidenceFile, uploadEvidencePhoto } from '../lib/imageUpload';
import { exportInspectionPdf } from '../lib/exportUtils';
import { RESPONSE_SHORT_LABELS } from '../constants/defaultTemplate';
import { getFriendlyErrorMessage } from '../lib/firebase';
import { useToast } from '../contexts/ToastContext';
import { GradeText, ScoreText, StatusText } from './StatusText';
import { ConfirmDialog } from './ConfirmDialog';

interface InspectionFormViewProps {
  inspection: OutletInspection;
  siblingInspections: OutletInspection[];
  template: InspectionTemplate;
  staff: StaffDirectoryEntry[];
  findings: Finding[];
  actions: CorrectiveAction[];
  actor: UserProfile;
  canManageOps: boolean;
  companyName?: string;
  currencySymbol?: string;
  onBack: () => void;
  onSwitchInspection: (insp: OutletInspection) => void;
  onRefresh: () => Promise<void>;
}

interface DraftItemState {
  response: ResponseOption;
  notes: string;
  riskLevel: RiskLevel;
  recommendation: string;
  responsiblePerson: string;
  responsibleUserId: string;
  targetDate: string;
  photoIds: string[];
}

const DEFAULT_SALES: SalesMetrics = {
  monthlyTarget: 0,
  mtdSales: 0,
  previousMonthSales: 0,
  salesAchievementPct: 0,
  dailySalesAverage: 0,
  transactionCount: 0,
  averageTransactionValue: 0,
  salesGrowthPct: 0,
  observations: '',
};

const DEFAULT_MGMT: ManagementNotes = {
  storeManagerLeadership: '',
  operationalChallenges: '',
  businessOpportunities: '',
  localCompetition: '',
  improvementInitiatives: '',
  trainingNeeds: '',
  managementSupportRequired: '',
};

const RESPONSE_BUTTONS: { value: ResponseOption; label: string; activeCls: string }[] = [
  { value: 'compliant', label: 'Compliant', activeCls: 'bg-emerald-700 text-white border-emerald-700' },
  { value: 'minor', label: 'Minor Impr.', activeCls: 'bg-teal-700 text-white border-teal-700' },
  { value: 'major', label: 'Major Impr.', activeCls: 'bg-amber-600 text-white border-amber-600' },
  { value: 'non_compliant', label: 'Non-Compliant', activeCls: 'bg-red-700 text-white border-red-700' },
  { value: 'na', label: 'N/A', activeCls: 'bg-slate-600 text-white border-slate-600' },
];

export function InspectionFormView({
  inspection,
  siblingInspections,
  template,
  staff,
  findings,
  actions,
  actor,
  canManageOps,
  companyName,
  currencySymbol = 'RM',
  onBack,
  onSwitchInspection,
  onRefresh,
}: InspectionFormViewProps) {
  const { showToast } = useToast();
  const draftKey = `roe_draft_${inspection.id}`;

  const [loading, setLoading] = useState(true);
  const [activeCatId, setActiveCatId] = useState<string>(template.categories[0]?.id || 'cat_a');
  const [responses, setResponses] = useState<Record<string, DraftItemState>>({});
  const [sales, setSales] = useState<SalesMetrics>(inspection.salesMetrics || DEFAULT_SALES);
  const [mgmt, setMgmt] = useState<ManagementNotes>(inspection.managementNotes || DEFAULT_MGMT);
  const [positiveObservations, setPositiveObservations] = useState(inspection.positiveObservations || '');
  const [improvementAreas, setImprovementAreas] = useState(inspection.improvementAreas || '');
  const [recommendations, setRecommendations] = useState(inspection.recommendations || '');
  const [inspectorRemarks, setInspectorRemarks] = useState(inspection.inspectorRemarks || '');
  const [acknowledgement, setAcknowledgement] = useState(inspection.managerAcknowledgement || '');
  const [photos, setPhotos] = useState<PhotoEvidence[]>([]);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [uploadingItem, setUploadingItem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [offlineDraftAvailable, setOfflineDraftAvailable] = useState(false);
  const [loggingItem, setLoggingItem] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const pendingPhotoTargetRef = useRef<{ itemId: string; catId: string } | null>(null);

  const isLocked = inspection.locked || inspection.status === 'submitted';
  const canEdit = canManageOps && (!isLocked || actor.role === 'super_admin');
  const isOutletMgr = actor.role === 'outlet_manager';

  const inspFindings = useMemo(
    () => findings.filter((f) => f.inspectionId === inspection.id),
    [findings, inspection.id]
  );
  const inspActions = useMemo(
    () => actions.filter((a) => a.inspectionId === inspection.id),
    [actions, inspection.id]
  );

  // Load saved responses & photos from Firestore
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setSales(inspection.salesMetrics || DEFAULT_SALES);
    setMgmt(inspection.managementNotes || DEFAULT_MGMT);
    setPositiveObservations(inspection.positiveObservations || '');
    setImprovementAreas(inspection.improvementAreas || '');
    setRecommendations(inspection.recommendations || '');
    setInspectorRemarks(inspection.inspectorRemarks || '');
    setAcknowledgement(inspection.managerAcknowledgement || '');
    setActiveCatId(template.categories[0]?.id || 'cat_a');

    Promise.all([
      fetchInspectionResponses(inspection.id),
      fetchPhotoEvidence(actor, { inspectionId: inspection.id }),
    ])
      .then(([respList, photoList]) => {
        if (!mounted) return;
        const map: Record<string, DraftItemState> = {};
        for (const r of respList) {
          map[r.itemId] = {
            response: r.response,
            notes: r.notes || '',
            riskLevel: r.riskLevel || 'low',
            recommendation: r.recommendation || '',
            responsiblePerson: r.responsiblePerson || '',
            responsibleUserId: r.responsibleUserId || '',
            targetDate: r.targetDate || '',
            photoIds: r.photoIds || [],
          };
        }
        setResponses(map);
        setPhotos(photoList);
        // Check local offline recovery draft
        try {
          const cached = localStorage.getItem(draftKey);
          if (cached && !inspection.locked) {
            setOfflineDraftAvailable(true);
          } else {
            setOfflineDraftAvailable(false);
          }
        } catch {
          // ignore storage errors
        }
      })
      .catch((err) => {
        showToast(getFriendlyErrorMessage(err), 'error');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [inspection.id]);

  // Save offline-friendly draft to localStorage (debounced, zero Firestore quota cost)
  useEffect(() => {
    if (loading || !canEdit || isLocked) return;
    const timer = setTimeout(() => {
      try {
        if (Object.keys(responses).length === 0) return;
        localStorage.setItem(
          draftKey,
          JSON.stringify({
            responses,
            sales,
            mgmt,
            positiveObservations,
            improvementAreas,
            recommendations,
            inspectorRemarks,
            savedAt: new Date().toISOString(),
          })
        );
      } catch {
        // ignore quota errors
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [responses, sales, mgmt, positiveObservations, improvementAreas, recommendations, inspectorRemarks, loading, canEdit, isLocked, draftKey]);

  const restoreOfflineDraft = () => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.responses) setResponses(parsed.responses);
      if (parsed.sales) setSales(parsed.sales);
      if (parsed.mgmt) setMgmt(parsed.mgmt);
      if (typeof parsed.positiveObservations === 'string') setPositiveObservations(parsed.positiveObservations);
      if (typeof parsed.improvementAreas === 'string') setImprovementAreas(parsed.improvementAreas);
      if (typeof parsed.recommendations === 'string') setRecommendations(parsed.recommendations);
      if (typeof parsed.inspectorRemarks === 'string') setInspectorRemarks(parsed.inspectorRemarks);
      setOfflineDraftAvailable(false);
      showToast('Recovered unsaved local draft.', 'info');
    } catch {
      showToast('Could not parse local draft.', 'error');
    }
  };

  // Live Score Calculation
  const computed = useMemo(() => {
    return calculateInspectionScore(
      template.categories,
      responses,
      template.scoringValues,
      template.thresholds,
      false
    );
  }, [template, responses]);

  const updateSalesField = (field: keyof SalesMetrics, value: string) => {
    setSales((prev) => {
      const next = { ...prev };
      if (field === 'observations') {
        next.observations = value;
      } else {
        (next[field] as number) = Number(value) || 0;
      }
      // Auto-derive KPIs
      next.salesAchievementPct =
        next.monthlyTarget > 0 ? Number(((next.mtdSales / next.monthlyTarget) * 100).toFixed(1)) : 0;
      const dayOfMonth = Math.max(1, new Date().getDate());
      next.dailySalesAverage = Number((next.mtdSales / dayOfMonth).toFixed(2));
      next.averageTransactionValue =
        next.transactionCount > 0 ? Number((next.mtdSales / next.transactionCount).toFixed(2)) : 0;
      next.salesGrowthPct =
        next.previousMonthSales > 0
          ? Number((((next.mtdSales - next.previousMonthSales) / next.previousMonthSales) * 100).toFixed(1))
          : 0;
      return next;
    });
  };

  const setItemResponse = (item: ChecklistItemDef, response: ResponseOption) => {
    if (!canEdit) return;
    setResponses((prev) => {
      const cur = prev[item.id];
      const defaultRisk: RiskLevel =
        response === 'non_compliant'
          ? item.critical
            ? 'critical'
            : 'high'
          : response === 'major'
            ? 'high'
            : response === 'minor'
              ? 'medium'
              : 'low';
      return {
        ...prev,
        [item.id]: {
          response,
          notes: cur?.notes || '',
          riskLevel: cur?.response === response ? cur.riskLevel : defaultRisk,
          recommendation: cur?.recommendation || '',
          responsiblePerson: cur?.responsiblePerson || '',
          responsibleUserId: cur?.responsibleUserId || '',
          targetDate: cur?.targetDate || '',
          photoIds: cur?.photoIds || [],
        },
      };
    });
    if (response === 'non_compliant' || response === 'major') {
      setExpandedItems((prev) => ({ ...prev, [item.id]: true }));
    }
  };

  const updateItemField = (itemId: string, field: keyof DraftItemState, val: string) => {
    setResponses((prev) => {
      const cur = prev[itemId];
      if (!cur) return prev;
      return { ...prev, [itemId]: { ...cur, [field]: val } };
    });
  };

  const handlePhotoUploadTrigger = (itemId: string, catId: string, useCamera: boolean) => {
    pendingPhotoTargetRef.current = { itemId, catId };
    if (useCamera) cameraInputRef.current?.click();
    else fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    const target = pendingPhotoTargetRef.current;
    if (!files.length || !target) return;

    setUploadingItem(target.itemId);
    try {
      const uploadedIds: string[] = [];
      for (const file of files.slice(0, 4)) {
        const up = await uploadEvidencePhoto(file, `${inspection.outletId}/${inspection.id}`);
        const photoDoc = await createPhotoEvidence(
          {
            outletId: inspection.outletId,
            visitId: inspection.visitId,
            inspectionId: inspection.id,
            itemId: target.itemId,
            photoType: 'inspection',
            description: `Inspection evidence for item ${target.itemId}`,
            storagePath: up.storagePath,
            downloadUrl: up.downloadUrl,
            fileName: up.fileName,
            contentType: up.contentType,
            sizeBytes: up.sizeBytes,
          },
          actor
        );
        setPhotos((prev) => [...prev, photoDoc]);
        uploadedIds.push(photoDoc.id);
      }

      setResponses((prev) => {
        const cur = prev[target.itemId] || {
          response: 'minor' as ResponseOption,
          notes: '',
          riskLevel: 'medium' as RiskLevel,
          recommendation: '',
          responsiblePerson: '',
          responsibleUserId: '',
          targetDate: '',
          photoIds: [],
        };
        return {
          ...prev,
          [target.itemId]: {
            ...cur,
            photoIds: [...cur.photoIds, ...uploadedIds].slice(0, 10),
          },
        };
      });
      showToast(`Uploaded ${uploadedIds.length} photo(s) to cloud storage.`);
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setUploadingItem(null);
    }
  };

  const handleDeletePhoto = async (photo: PhotoEvidence) => {
    try {
      await deletePhotoEvidence(photo.id);
      await deleteEvidenceFile(photo.storagePath);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      if (photo.itemId) {
        setResponses((prev) => {
          const cur = prev[photo.itemId!];
          if (!cur) return prev;
          return {
            ...prev,
            [photo.itemId!]: {
              ...cur,
              photoIds: cur.photoIds.filter((id) => id !== photo.id),
            },
          };
        });
      }
      showToast('Removed photo evidence.');
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleLogFindingAndAction = async (item: ChecklistItemDef, catId: string, catName: string) => {
    const r = responses[item.id];
    if (!r) return;
    setLoggingItem(item.id);
    try {
      const fRef = generateRef('FND');
      const desc = r.notes.trim() || `${item.text} — rated ${RESPONSE_SHORT_LABELS[r.response]}`;
      const due = r.targetDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      const findingId = await createFinding(
        {
          findingRef: fRef,
          visitId: inspection.visitId,
          visitRef: inspection.visitRef,
          inspectionId: inspection.id,
          inspectionRef: inspection.inspectionRef,
          outletId: inspection.outletId,
          outletCode: inspection.outletCode,
          outletName: inspection.outletName,
          region: inspection.region,
          categoryId: catId,
          categoryName: catName,
          itemId: item.id,
          description: desc,
          severity: r.riskLevel,
          recommendation: r.recommendation || `Rectify ${item.text.toLowerCase()} to meet standard.`,
          responsiblePerson: r.responsiblePerson || 'Outlet Manager',
          responsibleUserId: r.responsibleUserId || '',
          targetDate: due,
          status: 'open',
          photoIds: r.photoIds || [],
        },
        actor
      );
      await createCorrectiveAction(
        {
          actionRef: generateRef('CA'),
          findingId,
          findingRef: fRef,
          visitId: inspection.visitId,
          inspectionId: inspection.id,
          outletId: inspection.outletId,
          outletCode: inspection.outletCode,
          outletName: inspection.outletName,
          region: inspection.region,
          categoryName: catName,
          problemDescription: desc,
          requiredAction: r.recommendation || `Correct ${item.text.toLowerCase()} and upload completion photo.`,
          responsiblePerson: r.responsiblePerson || 'Outlet Manager',
          responsibleUserId: r.responsibleUserId || '',
          assignedBy: actor.displayName,
          dateAssigned: new Date().toISOString().slice(0, 10),
          dueDate: due,
          priority: r.riskLevel,
          status: 'open',
          beforePhotoIds: r.photoIds || [],
          completionPhotoIds: [],
        },
        actor
      );
      showToast(`Logged finding ${fRef} and linked corrective action.`);
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setLoggingItem(null);
    }
  };

  const buildResponsePayloads = () => {
    const out: {
      inspectionId: string;
      visitId: string;
      outletId: string;
      categoryId: string;
      categoryName: string;
      itemId: string;
      itemText: string;
      response: ResponseOption;
      score: number;
      notes: string;
      riskLevel: RiskLevel;
      recommendation: string;
      responsiblePerson: string;
      responsibleUserId: string;
      targetDate: string;
      photoIds: string[];
    }[] = [];

    for (const cat of template.categories) {
      if (cat.type !== 'checklist') continue;
      for (const item of cat.items) {
        const r = responses[item.id];
        if (!r) continue;
        out.push({
          inspectionId: inspection.id,
          visitId: inspection.visitId,
          outletId: inspection.outletId,
          categoryId: cat.id,
          categoryName: cat.name,
          itemId: item.id,
          itemText: item.text,
          response: r.response,
          score: getResponseScore(r.response, template.scoringValues),
          notes: r.notes,
          riskLevel: r.riskLevel,
          recommendation: r.recommendation,
          responsiblePerson: r.responsiblePerson,
          responsibleUserId: r.responsibleUserId,
          targetDate: r.targetDate,
          photoIds: r.photoIds,
        });
      }
    }
    return out;
  };

  const handleSave = async (submit = false) => {
    if (submit) setSubmitting(true);
    else setSaving(true);
    try {
      await saveInspectionDraft({
        inspection,
        responses: buildResponsePayloads(),
        computed: {
          ...computed,
          salesMetrics: sales,
          managementNotes: mgmt,
          positiveObservations,
          improvementAreas,
          recommendations,
          inspectorRemarks,
        },
        submit,
        actor,
      });

      if (submit) {
        await createAuditReportRecord(
          {
            reportRef: `RPT-${inspection.inspectionRef.replace(/^INS-/, '')}`,
            reportType: 'outlet_inspection',
            title: `${inspection.outletName} — Audit Report`,
            visitId: inspection.visitId,
            inspectionId: inspection.id,
            outletId: inspection.outletId,
            outletName: inspection.outletName,
            region: inspection.region,
            overallScore: computed.overallScore,
            grade: computed.grade,
            criticalCount: computed.criticalFindingsCount,
          },
          actor
        );
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // ignore
        }
        setConfirmSubmit(false);
        showToast(`Submitted ${inspection.inspectionRef} (Score: ${computed.overallScore.toFixed(1)}%).`);
      } else {
        showToast('Draft saved to cloud database.');
      }
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    } finally {
      setSaving(false);
      setSubmitting(false);
    }
  };

  const handleAcknowledge = async () => {
    if (!acknowledgement.trim()) {
      showToast('Please enter acknowledgement remarks.', 'error');
      return;
    }
    try {
      await acknowledgeInspection(inspection, acknowledgement.trim(), actor);
      showToast('Outlet manager acknowledgement recorded.');
      await onRefresh();
    } catch (err) {
      showToast(getFriendlyErrorMessage(err), 'error');
    }
  };

  const handleExportPdf = () => {
    exportInspectionPdf({
      inspection: {
        ...inspection,
        ...computed,
        positiveObservations,
        improvementAreas,
        recommendations,
        inspectorRemarks,
        managerAcknowledgement: acknowledgement,
      },
      categories: template.categories,
      findings: inspFindings,
      actions: inspActions,
      companyName,
    });
    showToast('Downloaded inspection PDF report.');
  };

  const activeCategory =
    template.categories.find((c) => c.id === activeCatId) || template.categories[0];

  const completionPct =
    computed.totalItems > 0 ? Math.round((computed.answeredItems / computed.totalItems) * 100) : 0;

  return (
    <div className="space-y-4 pb-12">
      {/* Hidden File Inputs for Camera & Gallery */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleFileChange}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Top Navigation & Multi-Outlet Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 mb-1.5 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {inspection.visitRef}
          </button>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono font-semibold text-[#0D9488]">{inspection.inspectionRef}</span>
            <span className="text-slate-300">·</span>
            <StatusText status={inspection.status} />
            {isLocked && (
              <>
                <span className="text-slate-300">·</span>
                <span className="inline-flex items-center gap-1 text-slate-600 font-medium">
                  <Lock className="h-3 w-3" /> Locked
                </span>
              </>
            )}
          </div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight">
            {inspection.outletName}{' '}
            <span className="font-mono text-sm text-slate-500 font-normal">({inspection.outletCode})</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {formatDateShort(inspection.visitDate)} · {inspection.startTime || '09:00'} · Inspector: {inspection.inspectorName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
          {canEdit && (
            <>
              <button
                onClick={() => handleSave(false)}
                disabled={saving || submitting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F2744] bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Saving…' : 'Save Draft'}
              </button>
              {!isLocked && (
                <button
                  onClick={() => setConfirmSubmit(true)}
                  disabled={saving || submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Submit Audit
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Multi-Outlet Quick Switcher */}
      {siblingInspections.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-print">
          <span className="text-xs text-slate-500 mr-1 shrink-0">Visit outlets:</span>
          {siblingInspections.map((sib) => {
            const active = sib.id === inspection.id;
            return (
              <button
                key={sib.id}
                onClick={() => onSwitchInspection(sib)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#0F2744] text-white border-[#0F2744]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {sib.outletCode} · {sib.grade === 'Pending' ? 'Draft' : `${sib.overallScore.toFixed(0)}%`}
              </button>
            );
          })}
        </div>
      )}

      {/* Offline Draft Recovery Banner */}
      {offlineDraftAvailable && (
        <div className="bg-teal-50 border border-teal-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print">
          <span className="text-teal-900">
            An unsaved local draft from a previous session was found for this outlet.
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={restoreOfflineDraft}
              className="inline-flex items-center gap-1 font-semibold text-teal-800 hover:text-teal-950 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" /> Restore Draft
            </button>
            <button
              onClick={() => {
                localStorage.removeItem(draftKey);
                setOfflineDraftAvailable(false);
              }}
              className="text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Compact Sticky Score Summary Strip (well under 15% mobile height) */}
      <div className="bg-white border border-slate-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-5">
          <div>
            <p className="text-[11px] text-slate-500 font-medium">Live Score</p>
            <div className="text-xl leading-tight">
              <ScoreText score={computed.overallScore} grade={computed.grade} />
            </div>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-medium">Classification</p>
            <GradeText grade={computed.grade} />
          </div>
          <div>
            <p className="text-[11px] text-slate-500 font-medium">Progress</p>
            <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
              {computed.answeredItems}/{computed.totalItems} ({completionPct}%)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
          <span className="text-emerald-700 font-medium">Compliant: {computed.compliantCount}</span>
          <span className="text-teal-700 font-medium">Minor: {computed.minorCount}</span>
          <span className="text-amber-700 font-medium">Major: {computed.majorCount}</span>
          <span className="text-red-700 font-medium">Non-Comp: {computed.nonCompliantCount}</span>
          <span className="text-slate-500">N/A: {computed.naCount}</span>
          {computed.criticalFindingsCount > 0 && (
            <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5" />
              {computed.criticalFindingsCount} Critical
            </span>
          )}
        </div>
      </div>

      {/* Category Tabs + Active Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Category Selector */}
        <aside className="lg:col-span-3 no-print">
          <div className="bg-white border border-slate-200 rounded-lg p-2 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
            {template.categories.map((cat) => {
              const catScore = computed.categoryScores[cat.id];
              const isSelected = activeCatId === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => setActiveCatId(cat.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-md text-left transition-colors whitespace-nowrap lg:whitespace-normal shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-[#0F2744] text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">
                    <span className="font-mono opacity-75 mr-1.5">{cat.code}.</span>
                    {cat.name}
                  </span>
                  {cat.type === 'checklist' && catScore !== undefined && (
                    <span className={`font-mono tabular-nums shrink-0 ${isSelected ? 'text-teal-200' : 'text-slate-500'}`}>
                      {catScore.toFixed(0)}%
                    </span>
                  )}
                </button>
              );
            })}
            <button
              onClick={() => setActiveCatId('summary')}
              className={`flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-md text-left transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeCatId === 'summary'
                  ? 'bg-[#0F2744] text-white'
                  : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span>Summary & Sign-Off</span>
            </button>
          </div>
        </aside>

        {/* Active Category Content */}
        <div className="lg:col-span-9 space-y-4">
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
              Loading inspection checklist…
            </div>
          ) : activeCatId === 'summary' ? (
            <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Summary Observations & Acknowledgement
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Included directly in the exported PDF and printable site visit summary report.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Key Positive Observations</label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={positiveObservations}
                    onChange={(e) => setPositiveObservations(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Areas Requiring Improvement</label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={improvementAreas}
                    onChange={(e) => setImprovementAreas(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Management Recommendations</label>
                  <textarea
                    rows={3}
                    disabled={!canEdit}
                    value={recommendations}
                    onChange={(e) => setRecommendations(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488] disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Inspector Final Remarks</label>
                  <textarea
                    rows={2}
                    disabled={!canEdit}
                    value={inspectorRemarks}
                    onChange={(e) => setInspectorRemarks(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488] disabled:bg-slate-50"
                  />
                </div>

                {/* Outlet Manager Acknowledgement */}
                <div className="pt-4 border-t border-slate-200">
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Outlet Manager Acknowledgement
                  </label>
                  {inspection.acknowledgedBy && (
                    <p className="text-xs text-emerald-700 mb-2">
                      Acknowledged by {inspection.acknowledgedBy} on {formatDateShort(inspection.acknowledgedAt)}
                    </p>
                  )}
                  <textarea
                    rows={2}
                    disabled={!isOutletMgr && !canEdit}
                    value={acknowledgement}
                    onChange={(e) => setAcknowledgement(e.target.value)}
                    placeholder="Confirm receipt of inspection findings and action deadlines…"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488] disabled:bg-slate-50"
                  />
                  {isOutletMgr && isLocked && (
                    <button
                      onClick={handleAcknowledge}
                      className="mt-2 px-4 py-2 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-md cursor-pointer"
                    >
                      Submit Acknowledgement
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : activeCategory.type === 'sales' ? (
            /* Category D: Sales Performance */
            <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  D. Sales Performance
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Manual POS entry ({currencySymbol}). Achievement, daily average, ATV, and growth calculate automatically.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Sales Target ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canEdit}
                    value={sales.monthlyTarget || ''}
                    onChange={(e) => updateSalesField('monthlyTarget', e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Month-to-Date Sales ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canEdit}
                    value={sales.mtdSales || ''}
                    onChange={(e) => updateSalesField('mtdSales', e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Previous Month Sales ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={!canEdit}
                    value={sales.previousMonthSales || ''}
                    onChange={(e) => updateSalesField('previousMonthSales', e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Transaction Count</label>
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={sales.transactionCount || ''}
                    onChange={(e) => updateSalesField('transactionCount', e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-50"
                  />
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  <p className="text-[11px] text-slate-500">Sales Achievement</p>
                  <p className="font-mono tabular-nums text-lg font-semibold text-slate-900">
                    {sales.salesAchievementPct.toFixed(1)}%
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  <p className="text-[11px] text-slate-500">Daily Sales Average</p>
                  <p className="font-mono tabular-nums text-lg font-semibold text-slate-900">
                    {currencySymbol} {sales.dailySalesAverage.toLocaleString()}
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  <p className="text-[11px] text-slate-500">Avg Transaction Value (ATV)</p>
                  <p className="font-mono tabular-nums text-lg font-semibold text-slate-900">
                    {currencySymbol} {sales.averageTransactionValue.toFixed(2)}
                  </p>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                  <p className="text-[11px] text-slate-500">Sales Growth vs Prev. Month</p>
                  <p className={`font-mono tabular-nums text-lg font-semibold ${sales.salesGrowthPct >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                    {sales.salesGrowthPct >= 0 ? '+' : ''}{sales.salesGrowthPct.toFixed(1)}%
                  </p>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sales Performance Observations</label>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={sales.observations}
                  onChange={(e) => updateSalesField('observations', e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md disabled:bg-slate-50"
                />
              </div>
            </div>
          ) : activeCategory.type === 'management' ? (
            /* Category L: Store Management & Improvement */
            <div className="bg-white border border-slate-200 rounded-lg p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  L. Store Management & Improvement
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Qualitative leadership assessment, opportunities, and management support requirements.
                </p>
              </div>
              {(
                [
                  ['storeManagerLeadership', 'Store manager leadership'],
                  ['operationalChallenges', 'Operational challenges'],
                  ['businessOpportunities', 'Business opportunities'],
                  ['localCompetition', 'Local competition observations'],
                  ['improvementInitiatives', 'Improvement initiatives'],
                  ['trainingNeeds', 'Training needs'],
                  ['managementSupportRequired', 'Management support required'],
                ] as [keyof ManagementNotes, string][]
              ).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                  <textarea
                    rows={2}
                    disabled={!canEdit}
                    value={mgmt[field]}
                    onChange={(e) => setMgmt({ ...mgmt, [field]: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#0D9488] disabled:bg-slate-50"
                  />
                </div>
              ))}
            </div>
          ) : (
            /* Standard Checklist Categories (A, B, C, E, F, G, H, I, J, K) */
            <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    {activeCategory.code}. {activeCategory.name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {activeCategory.items.length} checkpoints · Category score:{' '}
                    <span className="font-mono font-semibold text-slate-800">
                      {computed.categoryScores[activeCategory.id] !== undefined
                        ? `${computed.categoryScores[activeCategory.id].toFixed(1)}%`
                        : 'Pending'}
                    </span>
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {activeCategory.items.map((item, idx) => {
                  const state = responses[item.id];
                  const isExpanded = Boolean(expandedItems[item.id]);
                  const itemPhotos = photos.filter((p) => p.itemId === item.id);
                  const alreadyLogged = inspFindings.some((f) => f.itemId === item.id);

                  return (
                    <div key={item.id} className="p-4 sm:px-5 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900">
                            <span className="font-mono text-xs text-slate-400 mr-2">{idx + 1}.</span>
                            {item.text}
                            {item.critical && (
                              <span className="ml-2 text-[11px] font-medium text-red-700">
                                Critical checkpoint
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {itemPhotos.length > 0 && (
                            <span className="text-xs text-teal-700 font-medium tabular-nums">
                              {itemPhotos.length} photo{itemPhotos.length > 1 ? 's' : ''}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedItems((prev) => ({ ...prev, [item.id]: !isExpanded }))
                            }
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                          >
                            Details
                            {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>

                      {/* Touch-Friendly 5-Option Response Bar */}
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                        {RESPONSE_BUTTONS.map((btn) => {
                          const selected = state?.response === btn.value;
                          return (
                            <button
                              key={btn.value}
                              type="button"
                              disabled={!canEdit}
                              onClick={() => setItemResponse(item, btn.value)}
                              className={`min-h-[40px] sm:min-h-[36px] px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:cursor-default ${
                                selected
                                  ? btn.activeCls
                                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                              }`}
                            >
                              {btn.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Expanded Notes, Risk, Evidence & Action */}
                      {isExpanded && (
                        <div className="mt-2 pt-3 border-t border-slate-100 space-y-3 bg-slate-50/70 -mx-4 sm:-mx-5 px-4 sm:px-5 pb-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Observation Notes
                              </label>
                              <textarea
                                rows={2}
                                disabled={!canEdit}
                                value={state?.notes || ''}
                                onChange={(e) => {
                                  if (!state) setItemResponse(item, 'minor');
                                  updateItemField(item.id, 'notes', e.target.value);
                                }}
                                placeholder="Document specific condition, location, or quantity observed…"
                                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white disabled:bg-slate-50"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Risk Classification
                              </label>
                              <select
                                disabled={!canEdit}
                                value={state?.riskLevel || 'low'}
                                onChange={(e) => updateItemField(item.id, 'riskLevel', e.target.value)}
                                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                              >
                                <option value="low">Low</option>
                                <option value="medium">Medium</option>
                                <option value="high">High</option>
                                <option value="critical">Critical</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Target Completion Date
                              </label>
                              <input
                                type="date"
                                disabled={!canEdit}
                                value={state?.targetDate || ''}
                                onChange={(e) => updateItemField(item.id, 'targetDate', e.target.value)}
                                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Corrective Action Recommendation
                              </label>
                              <input
                                type="text"
                                disabled={!canEdit}
                                value={state?.recommendation || ''}
                                onChange={(e) => updateItemField(item.id, 'recommendation', e.target.value)}
                                placeholder="Required remedial step…"
                                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Responsible Person
                              </label>
                              <input
                                list={`staff-list-${item.id}`}
                                disabled={!canEdit}
                                value={state?.responsiblePerson || ''}
                                onChange={(e) => {
                                  const match = staff.find((s) => s.displayName === e.target.value);
                                  updateItemField(item.id, 'responsiblePerson', e.target.value);
                                  if (match) updateItemField(item.id, 'responsibleUserId', match.uid);
                                }}
                                placeholder="e.g., Outlet Manager"
                                className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-md bg-white"
                              />
                              <datalist id={`staff-list-${item.id}`}>
                                {staff.map((s) => (
                                  <option key={s.uid} value={s.displayName} />
                                ))}
                              </datalist>
                            </div>
                          </div>

                          {/* Photos & Finding Link Controls */}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {canEdit && (
                              <>
                                <button
                                  type="button"
                                  disabled={uploadingItem === item.id}
                                  onClick={() => handlePhotoUploadTrigger(item.id, activeCategory.id, true)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-60"
                                >
                                  <Camera className="h-3.5 w-3.5" />
                                  {uploadingItem === item.id ? 'Uploading…' : 'Take Photo'}
                                </button>
                                <button
                                  type="button"
                                  disabled={uploadingItem === item.id}
                                  onClick={() => handlePhotoUploadTrigger(item.id, activeCategory.id, false)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-60"
                                >
                                  <Upload className="h-3.5 w-3.5" />
                                  Upload Gallery
                                </button>
                              </>
                            )}
                            {canManageOps && state && state.response !== 'compliant' && state.response !== 'na' && (
                              <button
                                type="button"
                                disabled={loggingItem === item.id}
                                onClick={() => handleLogFindingAndAction(item, activeCategory.id, activeCategory.name)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0D9488] hover:bg-[#0F766E] rounded-md cursor-pointer disabled:opacity-60"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {alreadyLogged ? 'Log Another Finding' : 'Log Finding & Action'}
                              </button>
                            )}
                          </div>

                          {/* Photo Thumbnails */}
                          {itemPhotos.length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                              {itemPhotos.map((p) => (
                                <div key={p.id} className="relative group rounded-md overflow-hidden border border-slate-200 bg-white aspect-[4/3]">
                                  <img
                                    src={p.downloadUrl}
                                    alt={p.description || 'Evidence photo'}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                  {canEdit && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePhoto(p)}
                                      className="absolute top-1 right-1 p-1 rounded bg-slate-900/75 text-white hover:bg-red-700 cursor-pointer"
                                      aria-label="Remove photo"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmSubmit}
        title="Submit & Lock Outlet Inspection"
        description={`Submit ${inspection.inspectionRef} for ${inspection.outletName} with a score of ${computed.overallScore.toFixed(1)}% (${computed.grade})? Submitted inspections are locked from accidental overwrites and recorded in the audit trail.`}
        confirmLabel="Submit Inspection"
        busy={submitting}
        onConfirm={() => handleSave(true)}
        onCancel={() => setConfirmSubmit(false)}
      />
    </div>
  );
}
