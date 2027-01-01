import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import {
  CorrectiveAction,
  Finding,
  Outlet,
  OutletInspection,
  SiteVisit,
} from '../types';
import { REGIONS, SEVERITY_LABELS, STATUS_LABELS } from '../constants/defaultTemplate';
import { exportManagementTablePdf, exportToCsv } from '../lib/exportUtils';
import { formatDateShort, isOverdue } from '../lib/scoring';
import { useToast } from '../contexts/ToastContext';

interface ReportsViewProps {
  outlets: Outlet[];
  visits: SiteVisit[];
  inspections: OutletInspection[];
  findings: Finding[];
  actions: CorrectiveAction[];
  companyName?: string;
}

type ReportTab =
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'regional'
  | 'comparison'
  | 'outstanding'
  | 'critical';

const REPORT_TABS: { id: ReportTab; label: string; desc: string }[] = [
  { id: 'daily', label: 'Daily Visit Report', desc: 'All site visits and outlet audits recorded by date.' },
  { id: 'weekly', label: 'Weekly Operations', desc: 'Rolling 7-day operational visit and score summary.' },
  { id: 'monthly', label: 'Monthly Outlet Audit', desc: 'Outlet-level audit scores, grades, and critical counts.' },
  { id: 'regional', label: 'Regional Performance', desc: 'Average compliance and open issues rolled up by region.' },
  { id: 'comparison', label: 'Outlet Comparison', desc: 'Ranked comparison across scored outlets.' },
  { id: 'outstanding', label: 'Outstanding Actions', desc: 'Unclosed corrective actions with overdue flags.' },
  { id: 'critical', label: 'Critical Issues', desc: 'All critical and high severity findings across stores.' },
];

export function ReportsView({
  outlets,
  visits,
  inspections,
  findings,
  actions,
  companyName,
}: ReportsViewProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<ReportTab>('monthly');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [regionFilter, setRegionFilter] = useState('all');
  const [outletFilter, setOutletFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const inRange = (d?: string) => {
    if (!d) return true;
    const iso = d.slice(0, 10);
    if (dateFrom && iso < dateFrom) return false;
    if (dateTo && iso > dateTo) return false;
    return true;
  };

  const reportData = useMemo((): { headers: string[]; rows: (string | number)[][]; title: string } => {
    const tabMeta = REPORT_TABS.find((t) => t.id === activeTab)!;
    const weekAgoIso = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

    if (activeTab === 'daily' || activeTab === 'weekly') {
      const filteredVisits = visits.filter((v) => {
        if (activeTab === 'weekly' && (v.visitDate || '') < weekAgoIso) return false;
        if (!inRange(v.visitDate)) return false;
        if (regionFilter !== 'all' && v.region !== regionFilter) return false;
        if (outletFilter !== 'all' && !v.outletIds.includes(outletFilter)) return false;
        return true;
      });
      return {
        title: tabMeta.label,
        headers: ['Visit Ref', 'Title', 'Date', 'Region', 'Inspector', 'Outlets', 'Completed', 'Avg Score', 'Status'],
        rows: filteredVisits.map((v) => [
          v.visitRef,
          v.title,
          formatDateShort(v.visitDate),
          v.region || '—',
          v.inspectorName,
          v.outletCount,
          v.completedCount,
          `${v.averageScore.toFixed(1)}%`,
          STATUS_LABELS[v.status] || v.status,
        ]),
      };
    }

    if (activeTab === 'regional') {
      const map = new Map<string, { outlets: number; insps: number; sum: number; critical: number; openActions: number }>();
      outlets.forEach((o) => {
        if (regionFilter !== 'all' && o.region !== regionFilter) return;
        const cur = map.get(o.region) || { outlets: 0, insps: 0, sum: 0, critical: 0, openActions: 0 };
        cur.outlets += 1;
        map.set(o.region, cur);
      });
      inspections.forEach((i) => {
        if (i.grade === 'Pending' || !inRange(i.visitDate)) return;
        const reg = i.region || 'Unknown';
        if (regionFilter !== 'all' && reg !== regionFilter) return;
        const cur = map.get(reg) || { outlets: 0, insps: 0, sum: 0, critical: 0, openActions: 0 };
        cur.insps += 1;
        cur.sum += i.overallScore;
        map.set(reg, cur);
      });
      findings.forEach((f) => {
        if (f.status === 'closed' || f.severity !== 'critical') return;
        const reg = f.region || 'Unknown';
        if (regionFilter !== 'all' && reg !== regionFilter) return;
        const cur = map.get(reg) || { outlets: 0, insps: 0, sum: 0, critical: 0, openActions: 0 };
        cur.critical += 1;
        map.set(reg, cur);
      });
      actions.forEach((a) => {
        if (a.status === 'closed' || a.status === 'completed') return;
        const reg = a.region || 'Unknown';
        if (regionFilter !== 'all' && reg !== regionFilter) return;
        const cur = map.get(reg) || { outlets: 0, insps: 0, sum: 0, critical: 0, openActions: 0 };
        cur.openActions += 1;
        map.set(reg, cur);
      });
      return {
        title: tabMeta.label,
        headers: ['Region', 'Total Outlets', 'Scored Audits', 'Average Score', 'Critical Findings', 'Open Actions'],
        rows: Array.from(map.entries()).map(([reg, v]) => [
          reg,
          v.outlets,
          v.insps,
          v.insps > 0 ? `${(v.sum / v.insps).toFixed(1)}%` : '—',
          v.critical,
          v.openActions,
        ]),
      };
    }

    if (activeTab === 'outstanding') {
      const list = actions.filter((a) => {
        if (a.status === 'closed' || a.status === 'completed') return false;
        if (regionFilter !== 'all' && a.region !== regionFilter) return false;
        if (outletFilter !== 'all' && a.outletId !== outletFilter) return false;
        if (severityFilter !== 'all' && a.priority !== severityFilter) return false;
        if (statusFilter !== 'all' && a.status !== statusFilter) return false;
        return true;
      });
      return {
        title: tabMeta.label,
        headers: ['Action Ref', 'Outlet', 'Region', 'Required Action', 'Owner', 'Due Date', 'Priority', 'Status'],
        rows: list.map((a) => [
          a.actionRef,
          a.outletName,
          a.region || '—',
          a.requiredAction,
          a.responsiblePerson || '—',
          formatDateShort(a.dueDate),
          SEVERITY_LABELS[a.priority] || a.priority,
          isOverdue(a.dueDate, a.status) ? 'OVERDUE' : STATUS_LABELS[a.status] || a.status,
        ]),
      };
    }

    if (activeTab === 'critical') {
      const list = findings.filter((f) => {
        if (f.severity !== 'critical' && f.severity !== 'high') return false;
        if (regionFilter !== 'all' && f.region !== regionFilter) return false;
        if (outletFilter !== 'all' && f.outletId !== outletFilter) return false;
        if (severityFilter !== 'all' && f.severity !== severityFilter) return false;
        if (statusFilter !== 'all' && f.status !== statusFilter) return false;
        return true;
      });
      return {
        title: tabMeta.label,
        headers: ['Finding Ref', 'Outlet', 'Category', 'Description', 'Severity', 'Owner', 'Target Date', 'Status'],
        rows: list.map((f) => [
          f.findingRef,
          f.outletName,
          f.categoryName || '—',
          f.description,
          SEVERITY_LABELS[f.severity] || f.severity,
          f.responsiblePerson || '—',
          formatDateShort(f.targetDate),
          STATUS_LABELS[f.status] || f.status,
        ]),
      };
    }

    // Monthly & Comparison
    const list = inspections
      .filter((i) => {
        if (activeTab === 'comparison' && i.grade === 'Pending') return false;
        if (!inRange(i.visitDate)) return false;
        if (regionFilter !== 'all' && i.region !== regionFilter) return false;
        if (outletFilter !== 'all' && i.outletId !== outletFilter) return false;
        return true;
      })
      .sort((a, b) => (activeTab === 'comparison' ? b.overallScore - a.overallScore : (b.visitDate || '').localeCompare(a.visitDate || '')));

    return {
      title: tabMeta.label,
      headers: ['Inspection Ref', 'Visit Ref', 'Outlet', 'Region', 'Date', 'Inspector', 'Score', 'Grade', 'Non-Comp', 'Critical', 'Status'],
      rows: list.map((i) => [
        i.inspectionRef,
        i.visitRef,
        `${i.outletCode} ${i.outletName}`,
        i.region || '—',
        formatDateShort(i.visitDate),
        i.inspectorName,
        i.grade === 'Pending' ? '—' : `${i.overallScore.toFixed(1)}%`,
        i.grade,
        i.nonCompliantCount || 0,
        i.criticalFindingsCount || 0,
        STATUS_LABELS[i.status] || i.status,
      ]),
    };
  }, [activeTab, outlets, visits, inspections, findings, actions, dateFrom, dateTo, regionFilter, outletFilter, severityFilter, statusFilter]);

  const handleExportPdf = () => {
    exportManagementTablePdf({
      title: reportData.title,
      subtitle: `${reportData.rows.length} record(s) · Region: ${regionFilter} · Date: ${dateFrom || 'Start'} to ${dateTo || 'Present'}`,
      headers: reportData.headers,
      rows: reportData.rows,
      filename: `${reportData.title.replace(/\s+/g, '_')}.pdf`,
      companyName,
    });
    showToast(`Exported ${reportData.title} PDF.`);
  };

  const handleExportCsv = () => {
    exportToCsv(
      `${reportData.title.replace(/\s+/g, '_')}.csv`,
      reportData.headers,
      reportData.rows
    );
    showToast(`Exported ${reportData.title} CSV.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
            Management Reports & Exports
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Generate filtered operations, audit, and compliance reports in PDF and Excel-compatible CSV formats.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleExportCsv}
            disabled={reportData.rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            onClick={handleExportPdf}
            disabled={reportData.rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0F2744] hover:bg-[#16375E] rounded-md cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            Export PDF
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Report Type Selector */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto no-print">
        {REPORT_TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === t.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5 no-print">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="h-9 px-2.5 text-xs border border-slate-200 rounded-md"
        />
        <span className="text-xs text-slate-400">to</span>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="h-9 px-2.5 text-xs border border-slate-200 rounded-md"
        />
        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
        >
          <option value="all">All Regions</option>
          {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select
          value={outletFilter}
          onChange={(e) => setOutletFilter(e.target.value)}
          className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
        >
          <option value="all">All Outlets</option>
          {outlets.map((o) => <option key={o.id} value={o.id}>{o.outletName}</option>)}
        </select>
        {(activeTab === 'outstanding' || activeTab === 'critical') && (
          <>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-9 px-3 text-xs border border-slate-200 rounded-md bg-white"
            >
              <option value="all">All Status</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="pending_verification">Pending Verification</option>
              <option value="closed">Closed</option>
            </select>
          </>
        )}
      </div>

      {/* Report Output Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">{reportData.title}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {REPORT_TABS.find((t) => t.id === activeTab)?.desc} · {reportData.rows.length} record(s)
            </p>
          </div>
        </div>
        {reportData.rows.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No records available for this report and filter selection.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                  {reportData.headers.map((h) => (
                    <th key={h} className="py-2.5 px-3 font-medium whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportData.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2.5 px-3 text-slate-800 whitespace-nowrap tabular-nums max-w-xs truncate">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
