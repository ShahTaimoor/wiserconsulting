"use client";

import type { FormEvent, ReactNode } from "react";
import { Loader2, X } from "lucide-react";
import { useScrollLock } from "@/hooks/useScrollLock";

/**
 * Shared add/edit dialog for admin pages. Render it only while it is open.
 *
 * Usage:
 *   <FormModal title="Add Country" saving={saving} onClose={close} onSubmit={save}>
 *     <FormField label="Name"><input className={sheetInput} /></FormField>
 *   </FormModal>
 */
export function FormModal({
  title,
  saving,
  submitLabel = "Save",
  wide = false,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  saving: boolean;
  submitLabel?: string;
  wide?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  useScrollLock();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-label={title} className={`flex max-h-[90vh] w-full ${wide ? "max-w-3xl" : "max-w-xl"} flex-col overflow-hidden rounded-xl bg-white shadow-2xl`}>
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-bold text-gray-800">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200">
            <X className="h-4 w-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-6">{children}</div>
          <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
            <button type="button" onClick={onClose} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm text-white hover:bg-emerald-700 disabled:bg-gray-400">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
      {label}
      {children}
    </label>
  );
}
