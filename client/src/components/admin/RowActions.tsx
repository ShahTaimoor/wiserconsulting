"use client";

import { Eye, Pencil, Trash2 } from "lucide-react";
import { SheetButton } from "@/components/admin/Sheet";

/** The buttons at the end of an admin table row. View and Hide/Show appear only when their handler is given. */
export function RowActions({
  isActive,
  disabled,
  onToggle,
  onView,
  onEdit,
  onDelete,
}: {
  isActive?: boolean;
  disabled: boolean;
  onToggle?: () => void;
  onView?: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center justify-center gap-1.5">
      {onToggle && (
        <SheetButton onClick={onToggle} disabled={disabled} tone={isActive ? "neutral" : "success"}>
          {isActive ? "Hide" : "Show"}
        </SheetButton>
      )}
      {onView && (
        <SheetButton onClick={onView} aria-label="View" title="View">
          <Eye className="h-3.5 w-3.5" />
        </SheetButton>
      )}
      <SheetButton tone="dark" onClick={onEdit} aria-label="Edit" title="Edit">
        <Pencil className="h-3.5 w-3.5" />
      </SheetButton>
      <SheetButton tone="danger" onClick={onDelete} aria-label="Delete" title="Delete">
        <Trash2 className="h-3.5 w-3.5" />
      </SheetButton>
    </div>
  );
}
