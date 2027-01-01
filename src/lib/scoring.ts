import {
  AuditGrade,
  ChecklistCategoryDef,
  GradeThresholds,
  InspectionResponse,
  ResponseOption,
  ScoringValues,
} from '../types';
import { DEFAULT_SCORING_VALUES, DEFAULT_THRESHOLDS } from '../constants/defaultTemplate';

export function getResponseScore(
  response: ResponseOption,
  scoringValues: ScoringValues = DEFAULT_SCORING_VALUES
): number {
  switch (response) {
    case 'compliant':
      return scoringValues.compliant;
    case 'minor':
      return scoringValues.minor;
    case 'major':
      return scoringValues.major;
    case 'non_compliant':
      return scoringValues.non_compliant;
    case 'na':
    default:
      return 0;
  }
}

export function getAuditGrade(
  score: number,
  answeredApplicable: number,
  thresholds: GradeThresholds = DEFAULT_THRESHOLDS
): AuditGrade {
  if (answeredApplicable === 0) return 'Pending';
  if (score >= thresholds.excellent) return 'Excellent';
  if (score >= thresholds.good) return 'Good';
  if (score >= thresholds.needsImprovement) return 'Needs Improvement';
  return 'Unsatisfactory';
}

export interface CalculatedAuditScore {
  overallScore: number;
  grade: AuditGrade;
  categoryScores: Record<string, number>;
  totalItems: number;
  answeredItems: number;
  applicableItems: number;
  compliantCount: number;
  minorCount: number;
  majorCount: number;
  nonCompliantCount: number;
  naCount: number;
  criticalFindingsCount: number;
}

export function calculateInspectionScore(
  categories: ChecklistCategoryDef[],
  responsesByItemId: Record<string, Pick<InspectionResponse, 'response' | 'riskLevel'>>,
  scoringValues: ScoringValues = DEFAULT_SCORING_VALUES,
  thresholds: GradeThresholds = DEFAULT_THRESHOLDS,
  useCategoryWeights = false
): CalculatedAuditScore {
  let totalItems = 0;
  let answeredItems = 0;
  let applicableItems = 0;
  let totalEarned = 0;
  let totalMax = 0;
  let compliantCount = 0;
  let minorCount = 0;
  let majorCount = 0;
  let nonCompliantCount = 0;
  let naCount = 0;
  let criticalFindingsCount = 0;

  const categoryScores: Record<string, number> = {};
  let weightedSum = 0;
  let weightTotal = 0;

  const maxPerItem = Math.max(scoringValues.compliant, 100);

  for (const cat of categories) {
    if (cat.type !== 'checklist') continue;
    let catEarned = 0;
    let catMax = 0;

    for (const item of cat.items) {
      totalItems += 1;
      const resp = responsesByItemId[item.id];
      if (!resp) continue;

      answeredItems += 1;
      if (resp.response === 'na') {
        naCount += 1;
        continue;
      }

      applicableItems += 1;
      const pts = getResponseScore(resp.response, scoringValues);
      catEarned += pts;
      catMax += maxPerItem;
      totalEarned += pts;
      totalMax += maxPerItem;

      if (resp.response === 'compliant') compliantCount += 1;
      else if (resp.response === 'minor') minorCount += 1;
      else if (resp.response === 'major') majorCount += 1;
      else if (resp.response === 'non_compliant') nonCompliantCount += 1;

      if (
        resp.riskLevel === 'critical' &&
        (resp.response === 'non_compliant' || resp.response === 'major' || resp.response === 'minor')
      ) {
        criticalFindingsCount += 1;
      } else if (item.critical && resp.response === 'non_compliant') {
        criticalFindingsCount += 1;
      }
    }

    if (catMax > 0) {
      const catPct = Number(((catEarned / catMax) * 100).toFixed(1));
      categoryScores[cat.id] = catPct;
      if (useCategoryWeights && cat.weight > 0) {
        weightedSum += catPct * cat.weight;
        weightTotal += cat.weight;
      }
    }
  }

  let overallScore = 0;
  if (useCategoryWeights && weightTotal > 0) {
    overallScore = Number((weightedSum / weightTotal).toFixed(1));
  } else if (totalMax > 0) {
    overallScore = Number(((totalEarned / totalMax) * 100).toFixed(1));
  }

  return {
    overallScore,
    grade: getAuditGrade(overallScore, applicableItems, thresholds),
    categoryScores,
    totalItems,
    answeredItems,
    applicableItems,
    compliantCount,
    minorCount,
    majorCount,
    nonCompliantCount,
    naCount,
    criticalFindingsCount,
  };
}

export function isOverdue(dueDate: string | undefined, status: string): boolean {
  if (!dueDate || status === 'closed' || status === 'completed') return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(`${dueDate}T00:00:00`);
  return !Number.isNaN(due.getTime()) && due < today;
}

export function formatCurrency(amount: number, symbol = 'RM'): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `${symbol} ${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDateShort(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function generateRef(prefix: string, seq?: number): string {
  const year = new Date().getFullYear();
  const suffix =
    typeof seq === 'number'
      ? String(seq).padStart(3, '0')
      : String(Math.floor(100 + Math.random() * 900));
  return `${prefix}-${year}-${suffix}`;
}
