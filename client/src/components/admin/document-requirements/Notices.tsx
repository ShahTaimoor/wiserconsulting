"use client";

import type { ReactNode } from "react";
import { PowerOff } from "lucide-react";
import { SheetButton } from "@/components/admin/Sheet";
import type { Problem } from "@/utils/documentRequirements";

/** Shown when the server answers that the Tourist Visa feature is switched off. Not an error. */
export function SwitchedOffNotice() {
  return (
    <div role="status" className="mx-auto mt-6 max-w-lg rounded-lg border border-slate-300 bg-slate-50 px-5 py-8 text-center">
      <PowerOff className="mx-auto h-6 w-6 text-slate-500" aria-hidden />
      <h2 className="mt-3 text-lg font-semibold text-slate-900">This feature is switched off</h2>
      <p className="mt-1 text-sm text-slate-600">
        Document requirements belong to the Tourist Visa feature, which is turned off on the server. Nothing is wrong, and nothing has been changed.
      </p>
    </div>
  );
}

/** A failed request, in words. After a conflict it offers to reload. */
export function ProblemNotice({ problem, onReload, children }: { problem: Problem; onReload?: () => void; children?: ReactNode }) {
  const conflict = problem.kind === "conflict";
  return (
    <div role="alert" className={`mb-3 rounded-md border px-3 py-2.5 text-sm ${conflict ? "border-amber-400 bg-amber-50 text-amber-900" : "border-red-300 bg-red-50 text-red-800"}`}>
      <p className="font-semibold">{problem.text}</p>
      {problem.details.length > 0 && (
        <ul className="mt-1 list-disc pl-5 [overflow-wrap:anywhere]">
          {problem.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      )}
      {children}
      {conflict && onReload && (
        <SheetButton tone="dark" onClick={onReload} className="mt-2 min-h-9">
          Reload
        </SheetButton>
      )}
    </div>
  );
}
