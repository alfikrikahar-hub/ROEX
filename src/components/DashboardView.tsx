import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { Plus, AlertTriangle, ArrowRight } from 'lucide-react';
import {
  AppView,
  CorrectiveAction,
  Finding,
  InspectionTemplate,
  Outlet,
  OutletInspection,
  SiteVisit,
} from '../types';
import { REGIONS, STATUS_LABELS } from '../constants/defaultTemplate';
import { isOverdue } from '../lib/scoring';
import { GradeText, ScoreText } from './StatusText';

interface DashboardViewProps {
  outlets: Outlet[];
  visits: SiteVisit[];
  inspections: OutletInspection[];
  findings: Finding[];
  actions: CorrectiveAction[];
  template: InspectionTemplate;
  canManageOps: boolean;
  onNavigate: (view: AppView) => void;
  onOpenInspection: (insp: OutletInspection) => void;
}

const CHART_NAVY = '#0F2744';
const CHART_TEAL = '#0D9488';
const CHART_AMBER = '#D97706';
const CHART_RED = '#DC2626';
const CHART_SLATE = '#64748B';
const CHART_EMERALD = '#059669';

export function DashboardView({
  outlets,
  visits,
  inspections,
  findings,
  actions,
  template,
  canManageOps,
  onNavigate,
  onOpenInspection,
}: DashboardViewProps) {
  const [regionFilter, setRegionFilter] = useState('all');
  const [outletFilter, setOutletFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const filteredOutlets = useMemo(() => {
    return outlets.filter((o) => {
      if (regionFilter !== 'all' && o.region !== regionFilter) return false;
      if (outletFilter !== 'all' && o.id !== outletFilter) return false;
      return true;
    });
  }, [outlets, regionFilter, outletFilter]);

  const filteredOutletIds = useMemo(
    () => new Set(filteredOutlets.map((o) => o.id)),
    [filteredOutlets]
  );

  const inDateRange = (dateStr?: string) => {
    if (!dateStr) return true;
    const d = dateStr.slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const filteredVisits = useMemo(() => {
    return visits.filter((v) => {
      if (regionFilter !== 'all' && v.region && v.region !== regionFilter) return false;
      if (outletFilter !== 'all' && !v.outletIds.includes(outletFilter)) return false;
      if (!inDateRange(v.visitDate)) return false;
      return true;
    });
  }, [visits, regionFilter, outletFilter, dateFrom, dateTo]);

  const filteredInspections = useMemo(() => {
    return inspections.filter((i) => {
      if (!filteredOutletIds.has(i.outletId) && (regionFilter !== 'all' || outletFilter !== 'all')) {
        return false;
      }
      if (!inDateRange(i.visitDate)) return false;
      return true;
    });
  }, [inspections, filteredOutletIds, regionFilter, outletFilter, dateFrom, dateTo]);

  const filteredFindings = useMemo(() => {
    return findings.filter((f) => {
      if (!filteredOutletIds.has(f.outletId) && (regionFilter !== 'all' || outletFilter !== 'all')) {
        return false;
      }
      if (dateFrom && f.targetDate && f.targetDate < dateFrom) return false;
      if (dateTo && f.targetDate && f.targetDate > dateTo) return false;
      return true;
    });
  }, [findings, filteredOutletIds, regionFilter, outletFilter, dateFrom, dateTo]);

  const filteredActions = useMemo(() => {
    return actions.filter((a) => {
      if (!filteredOutletIds.has(a.outletId) && (regionFilter !== 'all' || outletFilter !== 'all')) {
        return false;
      }
      return true;
    });
  }, [actions, filteredOutletIds, regionFilter, outletFilter]);

  const kpis = useMemo(() => {
    const nowMonth = new Date().toISOString().slice(0, 7);
    const visitsThisMonth = filteredVisits.filter((v) => v.visitDate?.startsWith(nowMonth)).length;
    const completedVisits = filteredVisits.filter((v) => v.status === 'submitted').length;
    const pendingVisits = filteredVisits.filter((v) => v.status !== 'submitted').length;

    const scoredInsps = filteredInspections.filter((i) => i.grade !== 'Pending' && (i.applicableItems || 0) > 0 || i.status === 'submitted');
    const avgScore =
      scoredInsps.length > 0
        ? scoredInsps.reduce((sum, i) => sum + i.overallScore, 0) / scoredInsps.length
        : 0;

    const outletsAttentionSet = new Set<string>();
    scoredInsps.forEach((i) => {
      if (i.overallScore < 80 || (i.criticalFindingsCount || 0) > 0) {
        outletsAttentionSet.add(i.outletId);
      }
    });
    filteredFindings.forEach((f) => {
      if (f.severity === 'critical' && f.status !== 'closed') {
        outletsAttentionSet.add(f.outletId);
      }
    });

    const criticalFindings = filteredFindings.filter(
      (f) => f.severity === 'critical' && f.status !== 'closed'
    ).length;

    const outstandingActions = filteredActions.filter(
      (a) => a.status !== 'closed' && a.status !== 'completed'
    ).length;
    const overdueActions = filteredActions.filter((a) => isOverdue(a.dueDate, a.status)).length;
    const completedActions = filteredActions.filter(
      (a) => a.status === 'closed' || a.status === 'completed'
    ).length;
    const completionRate =
      filteredActions.length > 0 ? (completedActions / filteredActions.length) * 100 : 0;

    return {
      totalOutlets: filteredOutlets.filter((o) => o.status === 'active').length,
      visitsThisMonth,
      completedVisits,
      pendingVisits,
      avgScore,
      outletsRequiringAttention: outletsAttentionSet.size,
      criticalFindings,
      outstandingActions,
      overdueActions,
      completionRate,
    };
  }, [filteredOutlets, filteredVisits, filteredInspections, filteredFindings, filteredActions]);

  // 1. Monthly site visit trend
  const monthlyTrendData = useMemo(() => {
    const map = new Map<string, { month: string; visits: number; avgScore: number; sum: number; count: number }>();
    for (const v of filteredVisits) {
      const m = (v.visitDate || '').slice(0, 7);
      if (!m) continue;
      const cur = map.get(m) || { month: m, visits: 0, avgScore: 0, sum: 0, count: 0 };
      cur.visits += 1;
      if (v.averageScore > 0) {
        cur.sum += v.averageScore;
        cur.count += 1;
      }
      map.set(m, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((item) => ({
        month: item.month,
        visits: item.visits,
        avgScore: item.count > 0 ? Number((item.sum / item.count).toFixed(1)) : 0,
      }));
  }, [filteredVisits]);

  // 2. Outlet audit score comparison & Ranking
  const outletScoreData = useMemo(() => {
    const byOutlet = new Map<string, { name: string; code: string; sum: number; count: number; critical: number; latest?: OutletInspection }>();
    for (const i of filteredInspections) {
      if (i.grade === 'Pending') continue;
      const cur = byOutlet.get(i.outletId) || {
        name: i.outletName,
        code: i.outletCode,
        sum: 0,
        count: 0,
        critical: 0,
        latest: i,
      };
      cur.sum += i.overallScore;
      cur.count += 1;
      cur.critical += i.criticalFindingsCount || 0;
      if (!cur.latest || (i.visitDate || '') > (cur.latest.visitDate || '')) {
        cur.latest = i;
      }
      byOutlet.set(i.outletId, cur);
    }
    return Array.from(byOutlet.entries())
      .map(([outletId, v]) => ({
        outletId,
        code: v.code,
        name: v.name.length > 18 ? `${v.name.slice(0, 17)}…` : v.name,
        fullName: v.name,
        score: Number((v.sum / v.count).toFixed(1)),
        critical: v.critical,
        latest: v.latest,
        grade:
          v.sum / v.count >= 90
            ? 'Excellent'
            : v.sum / v.count >= 80
              ? 'Good'
              : v.sum / v.count >= 70
                ? 'Needs Improvement'
                : 'Unsatisfactory',
      }))
      .sort((a, b) => b.score - a.score);
  }, [filteredInspections]);

  // 3. Inspection category performance
  const categoryPerfData = useMemo(() => {
    const checklistCats = template.categories.filter((c) => c.type === 'checklist');
    return checklistCats
      .map((cat) => {
        const vals: number[] = [];
        for (const i of filteredInspections) {
          const score = i.categoryScores?.[cat.id];
          if (typeof score === 'number') vals.push(score);
        }
        const avg = vals.length > 0 ? Number((vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1)) : 0;
        return {
          code: cat.code,
          category: `${cat.code}. ${cat.name.length > 22 ? cat.name.slice(0, 21) + '…' : cat.name}`,
          score: avg,
        };
      })
      .filter((c) => c.score > 0);
  }, [filteredInspections, template]);

  // 4. Corrective action status breakdown
  const actionStatusData = useMemo(() => {
    const counts: Record<string, number> = {
      open: 0,
      in_progress: 0,
      pending_verification: 0,
      completed: 0,
      closed: 0,
    };
    for (const a of filteredActions) {
      counts[a.status] = (counts[a.status] || 0) + 1;
    }
    const colors: Record<string, string> = {
      open: CHART_AMBER,
      in_progress: CHART_TEAL,
      pending_verification: '#0284C7',
      completed: CHART_EMERALD,
      closed: CHART_NAVY,
    };
    return Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([status, value]) => ({
        name: STATUS_LABELS[status] || status,
        value,
        color: colors[status] || CHART_SLATE,
      }));
  }, [filteredActions]);

  // 6. Critical findings by outlet
  const criticalByOutletData = useMemo(() => {
    const map = new Map<string, { name: string; critical: number; high: number }>();
    for (const f of filteredFindings) {
      if (f.status === 'closed') continue;
      if (f.severity !== 'critical' && f.severity !== 'high') continue;
      const cur = map.get(f.outletId) || {
        name: f.outletCode || f.outletName.slice(0, 12),
        critical: 0,
        high: 0,
      };
      if (f.severity === 'critical') cur.critical += 1;
      else cur.high += 1;
      map.set(f.outletId, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.critical - a.critical || b.high - a.high);
  }, [filteredFindings]);

  const activeCriticalFindings = useMemo(
    () => filteredFindings.filter((f) => f.severity === 'critical' && f.status !== 'closed').slice(0, 5),
    [filteredFindings]
  );

  // Empty State for new workspace
  if (outlets.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="relative h-44 sm:h-52 bg-[#0F2744]">
          <img
            src="/src/assets/images/report_cover_retail_1798808189520.jpg"
            alt="Contemporary retail store aisle overview"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#091729]/85 via-[#0F2744]/40 to-transparent flex items-end p-6 sm:p-8">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                Welcome to Retail Operations Excellence
              </h1>
              <p className="text-sm text-slate-200 mt-1 max-w-2xl">
                Your workspace is connected and ready. Add your first retail outlet to begin
                multi-outlet site visits, audits, scoring, and corrective action tracking.
              </p>
            </div>
          </div>
        </div>
        <div className="p-6 sm:p-8 flex flex-wrap items-center gap-3">
          {canManageOps ? (
            <button
              onClick={() => onNavigate('outlets')}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add First Outlet
            </button>
          ) : (
            <p className="text-sm text-slate-600">
              No outlets are currently assigned to your account. Contact your Super Admin to assign
              your outlet access.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Operations Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Consolidated audit performance, compliance status, and corrective action tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={regionFilter}
            onChange={(e) => {
              setRegionFilter(e.target.value);
              setOutletFilter('all');
            }}
            aria-label="Filter by region"
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
          >
            <option value="all">All Regions</option>
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            value={outletFilter}
            onChange={(e) => setOutletFilter(e.target.value)}
            aria-label="Filter by outlet"
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0D9488]/30 focus:border-[#0D9488]"
          >
            <option value="all">All Outlets</option>
            {outlets
              .filter((o) => regionFilter === 'all' || o.region === regionFilter)
              .map((o) => (
                <option key={o.id} value={o.id}>
                  {o.outletCode} — {o.outletName}
                </option>
              ))}
          </select>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Date from"
            className="h-9 px-2.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#0D9488]"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Date to"
            className="h-9 px-2.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#0D9488]"
          />
          {(regionFilter !== 'all' || outletFilter !== 'all' || dateFrom || dateTo) && (
            <button
              onClick={() => {
                setRegionFilter('all');
                setOutletFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
              className="h-9 px-3 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid (10 metrics in 2 clean rows, flat hairline border) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <KpiCard label="Total Outlets" value={String(kpis.totalOutlets)} sub="Active stores" />
        <KpiCard label="Visits This Month" value={String(kpis.visitsThisMonth)} sub="Scheduled & logged" />
        <KpiCard label="Completed Visits" value={String(kpis.completedVisits)} sub="Submitted reports" tone="emerald" />
        <KpiCard label="Pending Visits" value={String(kpis.pendingVisits)} sub="Draft or in progress" tone="teal" />
        <KpiCard
          label="Avg Audit Score"
          value={kpis.avgScore > 0 ? `${kpis.avgScore.toFixed(1)}%` : '—'}
          sub={kpis.avgScore >= 90 ? 'Excellent' : kpis.avgScore >= 80 ? 'Good' : kpis.avgScore >= 70 ? 'Needs Improvement' : kpis.avgScore > 0 ? 'Unsatisfactory' : 'No scores yet'}
          tone={kpis.avgScore >= 80 ? 'emerald' : kpis.avgScore >= 70 ? 'amber' : kpis.avgScore > 0 ? 'red' : 'default'}
        />
        <KpiCard
          label="Needs Attention"
          value={String(kpis.outletsRequiringAttention)}
          sub="Score < 80% or critical"
          tone={kpis.outletsRequiringAttention > 0 ? 'amber' : 'default'}
        />
        <KpiCard
          label="Critical Findings"
          value={String(kpis.criticalFindings)}
          sub="Open high-risk items"
          tone={kpis.criticalFindings > 0 ? 'red' : 'emerald'}
        />
        <KpiCard
          label="Outstanding Actions"
          value={String(kpis.outstandingActions)}
          sub="Awaiting closure"
          tone="default"
        />
        <KpiCard
          label="Overdue Actions"
          value={String(kpis.overdueActions)}
          sub="Past due date"
          tone={kpis.overdueActions > 0 ? 'red' : 'emerald'}
        />
        <KpiCard
          label="Action Completion"
          value={`${kpis.completionRate.toFixed(0)}%`}
          sub="Verified & closed"
          tone={kpis.completionRate >= 80 ? 'emerald' : 'teal'}
        />
      </div>

      {/* Critical Findings Alert Banner (Always visible regardless of overall score) */}
      {activeCriticalFindings.length > 0 && (
        <section className="bg-white border border-red-200 rounded-lg p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-red-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <h2 className="font-display text-sm font-semibold">
                Critical Safety & Compliance Findings ({activeCriticalFindings.length})
              </h2>
            </div>
            <button
              onClick={() => onNavigate('findings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-red-800 hover:text-red-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Findings Register
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {activeCriticalFindings.map((f) => (
              <div key={f.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
                <div className="min-w-0">
                  <span className="font-mono text-xs text-red-700 mr-2">{f.findingRef}</span>
                  <span className="font-medium text-slate-900">{f.outletName}</span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-700">{f.description}</span>
                </div>
                <div className="text-xs text-slate-500 shrink-0 tabular-nums">
                  {f.responsiblePerson || 'Unassigned'} · Due {f.targetDate || '—'}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Charts Row 1: Monthly Trend & Outlet Score Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Monthly Site Visit Trend" subtitle="Visits conducted and average score by month">
          {monthlyTrendData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={monthlyTrendData} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11, fill: '#0D9488' }} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#E2E8F0' }} />
                <Line yAxisId="left" type="monotone" dataKey="visits" name="Visits" stroke={CHART_NAVY} strokeWidth={2.5} dot={{ r: 4 }} />
                <Line yAxisId="right" type="monotone" dataKey="avgScore" name="Avg Score (%)" stroke={CHART_TEAL} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChartMessage message="Log site visits to view monthly trends." />
          )}
        </ChartCard>

        <ChartCard title="Outlet Audit Score Comparison" subtitle="Average compliance percentage per outlet">
          {outletScoreData.length > 0 ? (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={outletScoreData} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#64748B' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                <Tooltip
                  formatter={(value) => [`${value ?? 0}%`, 'Audit Score']}
                  contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#E2E8F0' }}
                />
                <Bar dataKey="score" name="Score (%)" radius={[4, 4, 0, 0]} maxBarSize={44}>
                  {outletScoreData.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.score >= 90
                          ? CHART_EMERALD
                          : entry.score >= 80
                            ? CHART_TEAL
                            : entry.score >= 70
                              ? CHART_AMBER
                              : CHART_RED
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChartMessage message="Complete outlet inspections to compare scores." />
          )}
        </ChartCard>
      </div>

      {/* Charts Row 2: Category Performance & Corrective Action Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7">
          <ChartCard title="Inspection Category Performance" subtitle="Average score across operational categories A–K">
            {categoryPerfData.length > 0 ? (
              <ResponsiveContainer width="100%" height={290}>
                <BarChart data={categoryPerfData} layout="vertical" margin={{ top: 4, right: 24, left: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis type="category" dataKey="category" width={175} tick={{ fontSize: 11, fill: '#334155' }} />
                  <Tooltip
                    formatter={(value) => [`${value ?? 0}%`, 'Avg Score']}
                    contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#E2E8F0' }}
                  />
                  <Bar dataKey="score" fill={CHART_NAVY} radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartMessage message="Category breakdowns appear after checklist responses are saved." />
            )}
          </ChartCard>
        </div>

        <div className="lg:col-span-5">
          <ChartCard title="Corrective Action Status" subtitle="Distribution across action lifecycle stages">
            {actionStatusData.length > 0 ? (
              <div className="flex flex-col sm:flex-row items-center gap-4 h-[290px]">
                <div className="w-full sm:w-3/5 h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={actionStatusData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={2}
                      >
                        {actionStatusData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#E2E8F0' }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="w-full sm:w-2/5 space-y-2.5 text-xs">
                  {actionStatusData.map((item) => (
                    <div key={item.name} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-slate-700 truncate">
                        <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                        {item.name}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-slate-900">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyChartMessage message="No corrective actions created yet." />
            )}
          </ChartCard>
        </div>
      </div>

      {/* Charts Row 3: Outlet Ranking Table & Critical Findings by Outlet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Outlet Ranking by Audit Score
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Select any outlet row to open its latest inspection</p>
            </div>
            <button
              onClick={() => onNavigate('compare')}
              className="text-xs font-medium text-[#0D9488] hover:text-[#0F766E] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Compare Outlets
            </button>
          </div>
          {outletScoreData.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                    <th className="py-2.5 px-4 font-medium w-12">Rank</th>
                    <th className="py-2.5 px-4 font-medium">Outlet</th>
                    <th className="py-2.5 px-4 font-medium text-right">Score</th>
                    <th className="py-2.5 px-4 font-medium">Classification</th>
                    <th className="py-2.5 px-4 font-medium text-right">Critical</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {outletScoreData.map((row, idx) => (
                    <tr
                      key={row.outletId}
                      onClick={() => row.latest && onOpenInspection(row.latest)}
                      className="hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500">
                        #{idx + 1}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{row.fullName}</p>
                        <p className="font-mono text-xs text-slate-500">{row.code}</p>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <ScoreText score={row.score} />
                      </td>
                      <td className="py-3 px-4">
                        <GradeText grade={row.grade} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        <span className={row.critical > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'}>
                          {row.critical}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8">
              <EmptyChartMessage message="Rankings appear once outlet inspections are scored." />
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <ChartCard title="Critical & High Findings by Outlet" subtitle="Open unresolved findings requiring priority action">
            {criticalByOutletData.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={criticalByOutletData} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#E2E8F0' }} />
                  <Bar dataKey="critical" name="Critical" fill={CHART_RED} radius={[3, 3, 0, 0]} maxBarSize={32} />
                  <Bar dataKey="high" name="High" fill={CHART_AMBER} radius={[3, 3, 0, 0]} maxBarSize={32} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyChartMessage message="No open critical or high findings." />
            )}
          </ChartCard>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: string;
  sub: string;
  tone?: 'default' | 'emerald' | 'teal' | 'amber' | 'red';
}) {
  const valColor =
    tone === 'emerald'
      ? 'text-emerald-700'
      : tone === 'teal'
        ? 'text-teal-700'
        : tone === 'amber'
          ? 'text-amber-700'
          : tone === 'red'
            ? 'text-red-700'
            : 'text-slate-900';

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
      <p className={`font-mono tabular-nums text-2xl font-semibold mt-1.5 ${valColor}`}>{value}</p>
      <p className="text-xs text-slate-500 mt-1 truncate">{sub}</p>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 h-full">
      <div className="mb-3">
        <h3 className="font-display text-sm font-semibold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

function EmptyChartMessage({ message }: { message: string }) {
  return (
    <div className="h-[220px] flex items-center justify-center text-sm text-slate-500 text-center px-4">
      {message}
    </div>
  );
}
