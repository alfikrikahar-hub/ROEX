export type UserRole =
  | 'super_admin'
  | 'retail_ops_manager'
  | 'area_manager'
  | 'outlet_manager'
  | 'management';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  assignedRegion?: string;
  assignedOutletIds: string[];
  phone?: string;
  jobTitle?: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffDirectoryEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  assignedRegion?: string;
  jobTitle?: string;
  isActive: boolean;
  updatedAt?: unknown;
}

export interface Outlet {
  id: string;
  outletCode: string;
  outletName: string;
  region: string;
  state: string;
  address: string;
  managerName?: string;
  contactNumber?: string;
  storeFormat: string;
  status: 'active' | 'inactive';
  openingDate?: string;
  storeSizeSqft: number;
  areaManagerId?: string;
  areaManagerName?: string;
  outletManagerId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type VisitStatus = 'draft' | 'in_progress' | 'submitted';

export interface SiteVisit {
  id: string;
  visitRef: string;
  title: string;
  visitDate: string;
  startTime?: string;
  endTime?: string;
  inspectorId: string;
  inspectorName: string;
  region?: string;
  outletIds: string[];
  outletCount: number;
  completedCount: number;
  averageScore: number;
  status: VisitStatus;
  overallRemarks?: string;
  submittedAt?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AuditGrade =
  | 'Excellent'
  | 'Good'
  | 'Needs Improvement'
  | 'Unsatisfactory'
  | 'Pending';

export interface SalesMetrics {
  monthlyTarget: number;
  mtdSales: number;
  previousMonthSales: number;
  salesAchievementPct: number;
  dailySalesAverage: number;
  transactionCount: number;
  averageTransactionValue: number;
  salesGrowthPct: number;
  observations: string;
}

export interface ManagementNotes {
  storeManagerLeadership: string;
  operationalChallenges: string;
  businessOpportunities: string;
  localCompetition: string;
  improvementInitiatives: string;
  trainingNeeds: string;
  managementSupportRequired: string;
}

export interface OutletInspection {
  id: string;
  inspectionRef: string;
  visitId: string;
  visitRef: string;
  outletId: string;
  outletCode: string;
  outletName: string;
  region?: string;
  state?: string;
  visitDate: string;
  startTime?: string;
  endTime?: string;
  inspectorId: string;
  inspectorName: string;
  status: VisitStatus;
  overallScore: number;
  grade: AuditGrade;
  categoryScores?: Record<string, number>;
  totalItems?: number;
  answeredItems?: number;
  applicableItems?: number;
  compliantCount?: number;
  minorCount?: number;
  majorCount?: number;
  nonCompliantCount?: number;
  naCount?: number;
  criticalFindingsCount?: number;
  salesMetrics?: SalesMetrics;
  managementNotes?: ManagementNotes;
  positiveObservations?: string;
  improvementAreas?: string;
  recommendations?: string;
  inspectorRemarks?: string;
  managerAcknowledgement?: string;
  acknowledgedBy?: string;
  acknowledgedAt?: string;
  templateId?: string;
  templateVersion?: number;
  locked: boolean;
  submittedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ResponseOption = 'compliant' | 'minor' | 'major' | 'non_compliant' | 'na';
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type ActionStatus =
  | 'open'
  | 'in_progress'
  | 'pending_verification'
  | 'completed'
  | 'closed';

export interface ChecklistItemDef {
  id: string;
  text: string;
  critical?: boolean;
}

export interface ChecklistCategoryDef {
  id: string;
  code: string;
  name: string;
  type: 'checklist' | 'sales' | 'management';
  weight: number;
  items: ChecklistItemDef[];
}

export interface ScoringValues {
  compliant: number;
  minor: number;
  major: number;
  non_compliant: number;
}

export interface GradeThresholds {
  excellent: number;
  good: number;
  needsImprovement: number;
}

export interface InspectionTemplate {
  id: string;
  name: string;
  description?: string;
  version: number;
  isActive: boolean;
  categories: ChecklistCategoryDef[];
  scoringValues: ScoringValues;
  categoryWeights?: Record<string, number>;
  thresholds: GradeThresholds;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InspectionResponse {
  id: string;
  inspectionId: string;
  visitId: string;
  outletId: string;
  categoryId: string;
  categoryName: string;
  itemId: string;
  itemText: string;
  response: ResponseOption;
  score: number;
  notes?: string;
  riskLevel: RiskLevel;
  recommendation?: string;
  responsiblePerson?: string;
  responsibleUserId?: string;
  targetDate?: string;
  photoIds?: string[];
  updatedBy: string;
  updatedAt?: unknown;
}

export interface Finding {
  id: string;
  findingRef: string;
  visitId?: string;
  visitRef?: string;
  inspectionId?: string;
  inspectionRef?: string;
  outletId: string;
  outletCode?: string;
  outletName: string;
  region?: string;
  categoryId?: string;
  categoryName?: string;
  itemId?: string;
  description: string;
  severity: RiskLevel;
  rootCause?: string;
  recommendation?: string;
  responsiblePerson?: string;
  responsibleUserId?: string;
  targetDate?: string;
  status: ActionStatus;
  photoIds?: string[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CorrectiveAction {
  id: string;
  actionRef: string;
  findingId?: string;
  findingRef?: string;
  visitId?: string;
  inspectionId?: string;
  outletId: string;
  outletCode?: string;
  outletName: string;
  region?: string;
  categoryName?: string;
  problemDescription: string;
  requiredAction: string;
  responsiblePerson?: string;
  responsibleUserId?: string;
  assignedBy?: string;
  assignedById: string;
  dateAssigned?: string;
  dueDate: string;
  priority: RiskLevel;
  status: ActionStatus;
  completionRemarks?: string;
  beforePhotoIds?: string[];
  completionPhotoIds?: string[];
  verifiedBy?: string;
  verifiedById?: string;
  closureDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PhotoType = 'inspection' | 'before' | 'after' | 'completion';

export interface PhotoEvidence {
  id: string;
  outletId: string;
  visitId?: string;
  inspectionId?: string;
  itemId?: string;
  findingId?: string;
  actionId?: string;
  photoType: PhotoType;
  description?: string;
  storagePath: string;
  downloadUrl: string;
  fileName?: string;
  contentType?: string;
  sizeBytes?: number;
  uploadedBy: string;
  uploadedByName?: string;
  createdAt?: unknown;
}

export type ReportType =
  | 'site_visit'
  | 'outlet_inspection'
  | 'monthly'
  | 'regional'
  | 'comparison'
  | 'overdue_actions'
  | 'critical_issues';

export interface AuditReport {
  id: string;
  reportRef: string;
  reportType: ReportType;
  title: string;
  visitId?: string;
  inspectionId?: string;
  outletId?: string;
  outletName?: string;
  region?: string;
  overallScore?: number;
  grade?: string;
  criticalCount?: number;
  generatedBy: string;
  generatedByName?: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  entityType: string;
  entityId: string;
  entityRef?: string;
  action: string;
  summary: string;
  actorId: string;
  actorName?: string;
  actorRole?: string;
  createdAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'critical_finding' | 'overdue_action' | 'action_submitted' | 'visit_submitted' | 'info';
  entityType?: string;
  entityId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AppSettings {
  id: string;
  companyName: string;
  currencyCode: string;
  currencySymbol: string;
  defaultScoringValues: ScoringValues;
  defaultThresholds: GradeThresholds;
  auditFrequencyDays?: number;
  updatedBy: string;
  updatedAt?: unknown;
}

export type AppView =
  | 'dashboard'
  | 'visits'
  | 'visit_detail'
  | 'inspection'
  | 'outlets'
  | 'findings'
  | 'actions'
  | 'compare'
  | 'reports'
  | 'photos'
  | 'settings';
