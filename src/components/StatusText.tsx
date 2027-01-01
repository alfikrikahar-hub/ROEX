import React from 'react';
import { SEVERITY_LABELS, STATUS_LABELS } from '../constants/defaultTemplate';

export function ScoreText({ score, grade }: { score: number; grade?: string }) {
  const color =
    grade === 'Pending'
      ? 'text-slate-500'
      : score >= 90
        ? 'text-emerald-700'
        : score >= 80
          ? 'text-teal-700'
          : score >= 70
            ? 'text-amber-700'
            : 'text-red-700';

  return (
    <span className={`font-mono tabular-nums font-semibold ${color}`}>
      {grade === 'Pending' ? '—' : `${score.toFixed(1)}%`}
    </span>
  );
}

export function GradeText({ grade }: { grade: string }) {
  const color =
    grade === 'Excellent'
      ? 'text-emerald-700'
      : grade === 'Good'
        ? 'text-teal-700'
        : grade === 'Needs Improvement'
          ? 'text-amber-700'
          : grade === 'Unsatisfactory'
            ? 'text-red-700'
            : 'text-slate-500';
  return <span className={`text-xs font-medium ${color}`}>{grade}</span>;
}

export function StatusText({ status, overdue = false }: { status: string; overdue?: boolean }) {
  if (overdue) {
    return <span className="text-xs font-semibold text-red-700">Overdue</span>;
  }
  const color =
    status === 'submitted' || status === 'closed' || status === 'completed' || status === 'active'
      ? 'text-emerald-700'
      : status === 'in_progress' || status === 'pending_verification'
        ? 'text-teal-700'
        : status === 'open'
          ? 'text-amber-700'
          : 'text-slate-600';
  return <span className={`text-xs font-medium ${color}`}>{STATUS_LABELS[status] || status}</span>;
}

export function SeverityText({ severity }: { severity: string }) {
  const color =
    severity === 'critical'
      ? 'text-red-700 font-semibold'
      : severity === 'high'
        ? 'text-amber-700 font-medium'
        : severity === 'medium'
          ? 'text-slate-700 font-medium'
          : 'text-slate-500';
  return <span className={`text-xs ${color}`}>{SEVERITY_LABELS[severity] || severity}</span>;
}
