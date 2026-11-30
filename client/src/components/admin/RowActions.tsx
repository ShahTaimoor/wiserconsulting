"use client";

import { Pencil, Trash2 } from "lucide-react";
import { SheetButton } from "@/components/admin/Sheet";

/** The Hide/Show, Edit and Delete buttons at the end of an admin table row. */
export function RowActions({ isActive, disabled, onToggle, onEdit, onDelete }: { isActive: boolean; disabled: boolean; onToggle: () => void; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex items-center justify-center gap-1.5">
      <SheetButton onClick={onToggle} disabled={disabled} tone={isActive ? "neutral" : "success"}>
        {isActive ? "Hide" : "Show"}
      </SheetButton>
      <SheetButton tone="dark" onClick={onEdit} aria-label="Edit" title="Edit">
        <Pencil className="h-3.5 w-3.5" />
      </SheetButton>
      <SheetButton tone="danger" onClick={onDelete} aria-label="Delete" title="Delete">
        <Trash2 className="h-3.5 w-3.5" />
      </SheetButton>
    </div>
  );
}
