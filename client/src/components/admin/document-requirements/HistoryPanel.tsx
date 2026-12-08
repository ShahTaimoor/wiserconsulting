"use client";

import { SheetLoading } from "@/components/admin/Sheet";
import { useChecklistHistory } from "@/hooks/useDocumentRequirements";
import { actionText, historyDetail } from "@/utils/documentRequirements";
import { formatWhen } from "@/utils/touristVisaAdmin";
import { ProblemNotice } from "./Notices";

/** Who changed what, and when: newest first. */
export function HistoryPanel({ id, revision, names }: { id: string; revision: number; names: ReadonlyMap<string, string> }) {
  const { loading, rows, problem } = useChecklistHistory(id, revision);
  if (loading) return <SheetLoading label="Loading history..." />;
  if (problem) return <ProblemNotice problem={problem} />;
  if (rows.length === 0) return <p className="text-sm text-slate-500">Nothing has been recorded yet.</p>;
  return (
    <ol className="space-y-2">
      {rows.map((row) => (
        <li key={row.id} className="rounded-lg border border-slate-300 bg-white p-3 text-sm">
          <p className="font-semibold text-slate-900">{actionText(row.action)}</p>
          <p className="text-xs text-slate-600">
            {row.admin?.name ?? "An administrator"} · {formatWhen(row.at)}
          </p>
          {historyDetail(row.action, row.summary, names).map((line) => (
            <p key={line} className="mt-1 text-xs text-slate-700 [overflow-wrap:anywhere]">
              {line}
            </p>
          ))}
        </li>
      ))}
    </ol>
  );
}
