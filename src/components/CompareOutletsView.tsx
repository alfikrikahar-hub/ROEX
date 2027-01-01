import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from 'recharts';
import { FileDown } from 'lucide-react';
import {
  CorrectiveAction,
  Finding,
  InspectionTemplate,
  OutletInspection,
  SiteVisit,
} from '../types';
import { exportManagementTablePdf } from '../lib/exportUtils';
import { GradeText, ScoreText } from './StatusText';

interface CompareOutletsViewProps {
  visits: SiteVisit[];
  inspections: OutletInspection[];
  findings: Finding[];
  actions: CorrectiveAction[];
  template: InspectionTemplate;
  companyName?: string;
}

export function CompareOutletsView({
  visits,
  inspections,
  findings,
  actions,
  template,
  companyName,
}: CompareOutletsViewProps) {
  const [visitFilter, setVisitFilter] = useState('all');

  const checklistCats = useMemo(
    () => template.categories.filter((c) => c.type === 'checklist'),
    [template]
  );

  const scopedInspections = useMemo(() => {
    return inspections.filter((i) => {
      if (i.grade === 'Pending') return false;
      if (visitFilter !== 'all' && i.visitId !== visitFilter) return false;
      return true;
    });
  }, [inspections, visitFilter]);

  const rows = useMemo(() => {
    return scopedInspections
      .map((insp) => {
        const critical = findings.filter(
          (f) => f.outletId === insp.outletId && f.severity === 'critical' && f.status !== 'closed'
        ).length;
        const openActions = actions.filter(
          (a) => a.outletId === insp.outletId && a.status !== 'closed' && a.status !== 'completed'
        ).length;
        return {
          ...insp,
          openCritical: Math.max(critical, insp.criticalFindingsCount || 0),
          openActions,
        };
      })
      .sort((a, b) => b.overallScore - a.overallScore);
  }, [scopedInspections, findings, actions]);

  const handleExportPdf = () => {
    exportManagementTablePdf({
      title: 'Multi-Outlet Comparison Report',
      subtitle:
        visitFilter === 'all'
          ? 'All scored inspections across outlets'
          : `Filtered by Visit: ${visits.find((v) => v.id === visitFilter)?.visitRef || visitFilter}`,
      headers: ['Rank', 'Code', 'Outlet', 'Visit Ref', 'Score', 'Grade', 'Non-Compliant', 'Critical', 'Open Actions'],
      rows: rows.map((r, idx) => [
        idx + 1,
        r.outletCode,
        r.outletName,
        r.visitRef,
        `${r.overallScore.toFixed(1)}%`,
        r.grade,
        r.nonCompliantCount || 0,
        r.openCritical,
        r.openActions,
      ]),
      filename: 'Outlet_Comparison_Report.pdf',
      companyName,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Multi-Outlet Comparison
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Compare audit scores, category performance, critical issues, and open actions side by side.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={visitFilter}
            onChange={(e) => setVisitFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-200 rounded-md"
          >
            <option value="all">All Scored Inspections</option>
            {visits.map((v) => (
              <option key={v.id} value={v.id}>
                {v.visitRef} — {v.title}
              </option>
            ))}
          </select>
          <button
            onClick={handleExportPdf}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Ranking Chart */}
      <div className="bg-white border border-slate-200 rounded-lg p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 mb-3">
          Outlet Ranking Chart
        </h2>
        {rows.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-sm text-slate-500">
            No scored inspections available for comparison yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={rows} margin={{ top: 8, right: 16, left: -10, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="outletCode" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#64748B' }} />
              <Tooltip
                formatter={(value) => [`${value ?? 0}%`, 'Audit Score']}
                contentStyle={{ fontSize: 12, borderRadius: 6, borderColor: '#E2E8F0' }}
              />
              <Bar dataKey="overallScore" radius={[4, 4, 0, 0]} maxBarSize={48}>
                {rows.map((r, idx) => (
                  <Cell
                    key={idx}
                    fill={
                      r.overallScore >= 90
                        ? '#059669'
                        : r.overallScore >= 80
                          ? '#0D9488'
                          : r.overallScore >= 70
                            ? '#D97706'
                            : '#DC2626'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Summary Comparison Matrix */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Outlet Summary Comparison Table
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                <th className="py-2.5 px-4 font-medium w-12">Rank</th>
                <th className="py-2.5 px-4 font-medium">Outlet</th>
                <th className="py-2.5 px-4 font-medium">Visit Ref</th>
                <th className="py-2.5 px-4 font-medium text-right">Score</th>
                <th className="py-2.5 px-4 font-medium">Grade</th>
                <th className="py-2.5 px-4 font-medium text-right">Non-Comp</th>
                <th className="py-2.5 px-4 font-medium text-right">Critical</th>
                <th className="py-2.5 px-4 font-medium text-right">Open Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, idx) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono text-xs text-slate-500">#{idx + 1}</td>
                  <td className="py-3 px-4 font-medium text-slate-900">
                    {r.outletName}{' '}
                    <span className="font-mono text-xs text-slate-500 font-normal">({r.outletCode})</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">{r.visitRef}</td>
                  <td className="py-3 px-4 text-right"><ScoreText score={r.overallScore} /></td>
                  <td className="py-3 px-4"><GradeText grade={r.grade} /></td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">{r.nonCompliantCount || 0}</td>
                  <td className={`py-3 px-4 text-right font-mono tabular-nums text-xs ${r.openCritical > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'}`}>
                    {r.openCritical}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">{r.openActions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Category-by-Category Matrix */}
      {rows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Category Performance Matrix (A–K)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium sticky left-0 bg-slate-50 min-w-[200px]">Category</th>
                  {rows.map((r) => (
                    <th key={r.id} className="py-2.5 px-3 font-mono font-medium text-right whitespace-nowrap">
                      {r.outletCode}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {checklistCats.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-slate-800 sticky left-0 bg-white">
                      {cat.code}. {cat.name}
                    </td>
                    {rows.map((r) => {
                      const val = r.categoryScores?.[cat.id];
                      const color =
                        val === undefined
                          ? 'text-slate-400'
                          : val >= 90
                            ? 'text-emerald-700 font-semibold'
                            : val >= 80
                              ? 'text-teal-700 font-medium'
                              : val >= 70
                                ? 'text-amber-700 font-medium'
                                : 'text-red-700 font-semibold';
                      return (
                        <td key={r.id} className={`py-2.5 px-3 text-right font-mono tabular-nums ${color}`}>
                          {val !== undefined ? `${val.toFixed(0)}%` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
