import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ChecklistCategoryDef,
  CorrectiveAction,
  Finding,
  OutletInspection,
  SiteVisit,
} from '../types';
import { formatDateShort } from './scoring';
import { SEVERITY_LABELS, STATUS_LABELS } from '../constants/defaultTemplate';

export function exportToCsv(filename: string, headers: string[], rows: (string | number | undefined)[][]): void {
  const escapeCell = (val: string | number | undefined) => {
    const str = val === undefined || val === null ? '' : String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportInspectionPdf(params: {
  inspection: OutletInspection;
  categories: ChecklistCategoryDef[];
  findings: Finding[];
  actions: CorrectiveAction[];
  companyName?: string;
}): void {
  const { inspection, categories, findings, actions, companyName = 'Retail Operations Excellence' } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Navy header bar
  doc.setFillColor(15, 39, 68);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(companyName, 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Site Visit Inspection Summary Report  |  ${inspection.inspectionRef}`, 14, 22);
  doc.text(`Generated: ${new Date().toLocaleDateString('en-GB')}`, 196, 22, { align: 'right' });

  // Meta grid
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  autoTable(doc, {
    startY: 42,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    body: [
      ['Outlet', `${inspection.outletCode} — ${inspection.outletName}`, 'Visit Reference', inspection.visitRef],
      ['Region / State', `${inspection.region || '—'} / ${inspection.state || '—'}`, 'Visit Date', formatDateShort(inspection.visitDate)],
      ['Inspector', inspection.inspectorName, 'Audit Window', `${inspection.startTime || '—'} – ${inspection.endTime || '—'}`],
      ['Overall Score', `${inspection.overallScore.toFixed(1)}% (${inspection.grade})`, 'Critical Findings', String(inspection.criticalFindingsCount || 0)],
    ],
  });

  // Category scores table
  const catRows = categories
    .filter((c) => c.type === 'checklist')
    .map((c) => {
      const score = inspection.categoryScores?.[c.id];
      return [
        c.code,
        c.name,
        score !== undefined ? `${score.toFixed(1)}%` : 'N/A',
        score === undefined ? 'Pending' : score >= 90 ? 'Excellent' : score >= 80 ? 'Good' : score >= 70 ? 'Needs Improvement' : 'Unsatisfactory',
      ];
    });

  const afterMetaY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Category Performance Breakdown', 14, afterMetaY);

  autoTable(doc, {
    startY: afterMetaY + 3,
    head: [['Code', 'Category', 'Score', 'Rating']],
    body: catRows,
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 39, 68], textColor: [255, 255, 255] },
    columnStyles: { 0: { cellWidth: 16 }, 2: { halign: 'right', cellWidth: 24 }, 3: { cellWidth: 38 } },
  });

  // Observations & Remarks
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (y > 240) { doc.addPage(); y = 20; }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Summary Observations & Recommendations', 14, y);
  autoTable(doc, {
    startY: y + 3,
    styles: { fontSize: 8.5, cellPadding: 3 },
    body: [
      ['Positive Observations', inspection.positiveObservations || '—'],
      ['Areas Requiring Improvement', inspection.improvementAreas || '—'],
      ['Management Recommendations', inspection.recommendations || '—'],
      ['Inspector Remarks', inspection.inspectorRemarks || '—'],
      ['Outlet Manager Acknowledgement', inspection.managerAcknowledgement ? `${inspection.managerAcknowledgement} (${inspection.acknowledgedBy || ''})` : 'Pending acknowledgement'],
    ],
    columnStyles: { 0: { cellWidth: 55, fontStyle: 'bold', fillColor: [248, 250, 252] } },
  });

  // Findings table
  if (findings.length > 0) {
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    if (y > 235) { doc.addPage(); y = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Findings Register', 14, y);
    autoTable(doc, {
      startY: y + 3,
      head: [['Ref', 'Category', 'Description', 'Severity', 'Status', 'Target Date']],
      body: findings.map((f) => [
        f.findingRef,
        f.categoryName || '—',
        f.description,
        SEVERITY_LABELS[f.severity] || f.severity,
        STATUS_LABELS[f.status] || f.status,
        formatDateShort(f.targetDate),
      ]),
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [13, 148, 136], textColor: [255, 255, 255] },
    });
  }

  // Corrective Actions
  if (actions.length > 0) {
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    if (y > 235) { doc.addPage(); y = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Corrective Action Plan', 14, y);
    autoTable(doc, {
      startY: y + 3,
      head: [['Action Ref', 'Required Action', 'Responsible', 'Due Date', 'Priority', 'Status']],
      body: actions.map((a) => [
        a.actionRef,
        a.requiredAction,
        a.responsiblePerson || '—',
        formatDateShort(a.dueDate),
        SEVERITY_LABELS[a.priority] || a.priority,
        STATUS_LABELS[a.status] || a.status,
      ]),
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [15, 39, 68], textColor: [255, 255, 255] },
    });
  }

  doc.save(`${inspection.inspectionRef}_${inspection.outletCode}.pdf`);
}

export function exportVisitPdf(params: {
  visit: SiteVisit;
  inspections: OutletInspection[];
  findings: Finding[];
  actions: CorrectiveAction[];
  companyName?: string;
}): void {
  const { visit, inspections, findings, actions, companyName = 'Retail Operations Excellence' } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 39, 68);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(companyName, 14, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Multi-Outlet Site Visit Report  |  ${visit.visitRef}`, 14, 22);
  doc.text(formatDateShort(visit.visitDate), 196, 22, { align: 'right' });

  autoTable(doc, {
    startY: 42,
    styles: { fontSize: 9, cellPadding: 3 },
    body: [
      ['Visit Title', visit.title, 'Inspector', visit.inspectorName],
      ['Region', visit.region || 'All Regions', 'Status', STATUS_LABELS[visit.status] || visit.status],
      ['Outlets Covered', `${visit.completedCount} / ${inspections.length} Completed`, 'Average Score', `${visit.averageScore.toFixed(1)}%`],
    ],
  });

  const y1 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Outlet Inspection Comparison', 14, y1);

  autoTable(doc, {
    startY: y1 + 3,
    head: [['Ref', 'Outlet', 'Status', 'Score', 'Grade', 'Critical Findings']],
    body: inspections.map((i) => [
      i.inspectionRef,
      `${i.outletCode} ${i.outletName}`,
      STATUS_LABELS[i.status] || i.status,
      `${i.overallScore.toFixed(1)}%`,
      i.grade,
      String(i.criticalFindingsCount || 0),
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 39, 68], textColor: [255, 255, 255] },
  });

  if (findings.length > 0) {
    const y2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Findings Summary', 14, y2);
    autoTable(doc, {
      startY: y2 + 3,
      head: [['Ref', 'Outlet', 'Category', 'Description', 'Severity', 'Status']],
      body: findings.map((f) => [
        f.findingRef,
        f.outletName,
        f.categoryName || '—',
        f.description,
        SEVERITY_LABELS[f.severity] || f.severity,
        STATUS_LABELS[f.status] || f.status,
      ]),
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [13, 148, 136], textColor: [255, 255, 255] },
    });
  }

  if (actions.length > 0) {
    const y3 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Corrective Actions Assigned', 14, y3);
    autoTable(doc, {
      startY: y3 + 3,
      head: [['Action Ref', 'Outlet', 'Action Required', 'Owner', 'Due Date', 'Status']],
      body: actions.map((a) => [
        a.actionRef,
        a.outletName,
        a.requiredAction,
        a.responsiblePerson || '—',
        formatDateShort(a.dueDate),
        STATUS_LABELS[a.status] || a.status,
      ]),
      styles: { fontSize: 8, cellPadding: 2.2 },
      headStyles: { fillColor: [15, 39, 68], textColor: [255, 255, 255] },
    });
  }

  doc.save(`${visit.visitRef}_Summary_Report.pdf`);
}

export function exportManagementTablePdf(params: {
  title: string;
  subtitle: string;
  headers: string[];
  rows: (string | number)[][];
  filename: string;
  companyName?: string;
}): void {
  const { title, subtitle, headers, rows, filename, companyName = 'Retail Operations Excellence' } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  doc.setFillColor(15, 39, 68);
  doc.rect(0, 0, 297, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`${companyName} — ${title}`, 14, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle, 14, 21);
  doc.text(`Exported ${new Date().toLocaleDateString('en-GB')}`, 283, 21, { align: 'right' });

  autoTable(doc, {
    startY: 36,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 39, 68], textColor: [255, 255, 255] },
  });

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}
