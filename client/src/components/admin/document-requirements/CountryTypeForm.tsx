"use client";

import { useId, useState } from "react";
import { SheetButton, sheetInput } from "@/components/admin/Sheet";
import type { VisaType } from "@/services/documentRequirementsService";
import { LIMITS } from "@/utils/documentRequirements";
import { CountryPicker } from "./CountryPicker";

const ADD = "+add";

/** Country and visa type of a new checklist (made new, or copied from another). A visa type can be added here. */
export function CountryTypeForm({
  title,
  submitLabel,
  types,
  busy,
  onSubmit,
  onAddType,
  onCancel,
}: {
  title: string;
  submitLabel: string;
  types: VisaType[];
  busy: boolean;
  onSubmit: (countryCode: string, visaTypeKey: string) => void;
  onAddType: (label: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const id = useId();
  const [country, setCountry] = useState("");
  const [type, setType] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const adding = type === ADD;

  const addType = async () => {
    const key = await onAddType(newLabel);
    if (!key) return;
    setType(key);
    setNewLabel("");
  };

  return (
    <form
      aria-label={title}
      onSubmit={(event) => {
        event.preventDefault();
        if (country && type && !adding) onSubmit(country, type);
      }}
      className="mb-4 rounded-lg border border-slate-300 bg-slate-50 p-3"
    >
      <h2 className="mb-3 text-sm font-bold text-slate-900">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <CountryPicker value={country} onChange={setCountry} disabled={busy} />
        <div className="min-w-0">
          <label htmlFor={`${id}-type`} className="mb-1 block text-sm font-medium text-slate-700">
            Visa type
          </label>
          <select id={`${id}-type`} value={type} disabled={busy} onChange={(event) => setType(event.target.value)} className={`${sheetInput} w-full`}>
            <option value="">Choose a visa type</option>
            {types.filter((t) => !t.archived).map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
            <option value={ADD}>Add a new visa type…</option>
          </select>
          {adding && (
            <div className="mt-2 flex flex-wrap gap-2">
              <input
                aria-label="Name of the new visa type"
                value={newLabel}
                maxLength={LIMITS.visaTypeLabel}
                onChange={(event) => setNewLabel(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  if (newLabel.trim()) void addType();
                }}
                placeholder="Name of the visa type"
                className={`${sheetInput} min-w-0 flex-1`}
              />
              <SheetButton disabled={busy || !newLabel.trim()} onClick={() => void addType()} className="min-h-9">
                Add
              </SheetButton>
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <SheetButton type="submit" tone="success" disabled={busy || !country || !type || adding} className="min-h-9">
          {submitLabel}
        </SheetButton>
        <SheetButton onClick={onCancel} className="min-h-9">
          Cancel
        </SheetButton>
      </div>
    </form>
  );
}
