"use client";

import { Eye, FileText, Pencil, Trash2 } from "lucide-react";
import { Pill, SheetButton } from "@/components/admin/Sheet";
import type { AdminDocument } from "@/services/documentService";

/** One document in the grid, with labelled View, Edit and Delete buttons. */
export function DocumentCard({ document, disabled, onView, onEdit, onDelete }: { document: AdminDocument; disabled: boolean; onView: () => void; onEdit: () => void; onDelete: () => void }) {
  const updated = new Date(document.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <article className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md">
      <button type="button" onClick={onView} className="flex flex-1 items-start gap-3 rounded-t-xl p-4 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
          <FileText className="h-5 w-5" />
        </span>
        <span className="min-w-0">
          <span className="line-clamp-2 break-words font-semibold text-slate-900">{document.title}</span>
          <span className="mt-0.5 block text-xs text-slate-500">Updated {updated}</span>
          <span className="mt-2 flex flex-wrap gap-1.5">
            {document.country && <Pill tone="blue">{document.country.name}</Pill>}
            {document.visaCategory && <Pill tone="purple">{document.visaCategory.name}</Pill>}
            {!document.country && !document.visaCategory && <Pill tone="gray">General</Pill>}
          </span>
        </span>
      </button>
      <div className="flex gap-2 border-t border-slate-100 p-3">
        <SheetButton onClick={onView} className="flex-1 py-1.5">
          <Eye className="h-3.5 w-3.5" /> View
        </SheetButton>
        <SheetButton tone="success" onClick={onEdit} disabled={disabled} className="flex-1 py-1.5">
          <Pencil className="h-3.5 w-3.5" /> Edit
        </SheetButton>
        <SheetButton tone="danger" onClick={onDelete} disabled={disabled} className="flex-1 py-1.5">
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </SheetButton>
      </div>
    </article>
  );
}
