"use client";

import { useId } from "react";
import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { SheetButton, sheetInput } from "@/components/admin/Sheet";
import type { ChecklistGroup } from "@/shared/tourist-visa/checklist";
import {
  canToggleFileType,
  conditionNotes,
  FILE_TYPE_CHOICES,
  itemBands,
  itemLocks,
  LIMITS,
  toggleFileType,
  type EditorItem,
} from "@/utils/documentRequirements";
import { Band } from "./Band";

const labelClass = "mb-1 block text-sm font-medium text-slate-700";

export interface ItemCardProps {
  item: EditorItem;
  groups: ChecklistGroup[];
  open: boolean;
  editable: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onToggle: () => void;
  onChange: (change: Partial<EditorItem>) => void;
  onMove: (step: -1 | 1) => void;
  onGroup: (group: string | null) => void;
  onRemove: () => void;
}

/** One document of the checklist. Every text is shown as plain text. */
export function ItemCard({ item, groups, open, editable, canMoveUp, canMoveDown, onToggle, onChange, onMove, onGroup, onRemove }: ItemCardProps) {
  const id = useId();
  const locks = itemLocks(item);
  const name = item.label.trim() || "New document";

  return (
    <li data-item={item.key ?? item.uid} className={`rounded-lg border border-slate-300 ${item.archived ? "bg-slate-50" : "bg-white"}`}>
      <div className="flex items-start gap-2 p-2.5">
        <button type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle} className="flex min-w-0 flex-1 items-start gap-2 rounded text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500">
          <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "" : "-rotate-90"}`} aria-hidden />
          <span className="min-w-0">
            <span className={`block text-sm font-semibold [overflow-wrap:anywhere] ${item.archived ? "text-slate-500" : "text-slate-900"}`}>{name}</span>
            <span className="mt-1 flex flex-wrap gap-1">
              {itemBands(item).map((band) => (
                <Band key={band.text} {...band} />
              ))}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 gap-1">
          <SheetButton aria-label={`Move ${name} up`} disabled={!editable || !canMoveUp} onClick={() => onMove(-1)} className="h-9 w-9 !px-0">
            <ArrowUp className="h-4 w-4" aria-hidden />
          </SheetButton>
          <SheetButton aria-label={`Move ${name} down`} disabled={!editable || !canMoveDown} onClick={() => onMove(1)} className="h-9 w-9 !px-0">
            <ArrowDown className="h-4 w-4" aria-hidden />
          </SheetButton>
        </div>
      </div>

      {open && (
        <fieldset id={`${id}-body`} disabled={!editable} className="min-w-0 space-y-3 border-t border-slate-200 p-3">
          {locks.reason && <p className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-xs text-violet-900">{locks.reason}</p>}

          <div>
            <label htmlFor={`${id}-label`} className={labelClass}>
              Name of the document
            </label>
            <input id={`${id}-label`} value={item.label} maxLength={LIMITS.label} onChange={(event) => onChange({ label: event.target.value })} className={`${sheetInput} w-full`} />
          </div>

          <div>
            <label htmlFor={`${id}-help`} className={labelClass}>
              Help text (optional)
            </label>
            {/* One paragraph: the server refuses line breaks. */}
            <textarea id={`${id}-help`} value={item.help} maxLength={LIMITS.help} rows={3} onChange={(event) => onChange({ help: event.target.value.replace(/[\r\n]+/g, " ") })} className={`${sheetInput} w-full`} />
          </div>

          <fieldset disabled={locks.requiredFixed}>
            <legend className={labelClass}>The applicant must upload it</legend>
            <div className="flex flex-wrap gap-4 text-sm text-slate-800">
              {(["required", "optional"] as const).map((value) => (
                <label key={value} className={`inline-flex min-h-9 items-center gap-2 ${locks.requiredFixed ? "opacity-60" : ""}`}>
                  <input type="radio" name={`${id}-required`} checked={item.required === value} onChange={() => onChange({ required: value })} />
                  {value === "required" ? "Required" : "Optional"}
                </label>
              ))}
            </div>
          </fieldset>
          {conditionNotes(item).length > 0 && (
            <div className="text-xs text-slate-600">
              {conditionNotes(item).map((note) => (
                <p key={note}>{note}</p>
              ))}
              <p>Conditions cannot be changed on this page.</p>
            </div>
          )}

          <div>
            <label className="inline-flex min-h-9 items-center gap-2 text-sm text-slate-800">
              <input type="checkbox" checked={item.expiryNotice.on} onChange={(event) => onChange({ expiryNotice: { ...item.expiryNotice, on: event.target.checked } })} />
              Has an expiry notice
            </label>
            {item.expiryNotice.on && (
              <div>
                <label htmlFor={`${id}-expiry`} className={labelClass}>
                  Expiry notice text
                </label>
                <input id={`${id}-expiry`} value={item.expiryNotice.text} maxLength={LIMITS.expiryText} onChange={(event) => onChange({ expiryNotice: { on: true, text: event.target.value } })} className={`${sheetInput} w-full`} />
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <fieldset>
              <legend className={labelClass}>Allowed file types</legend>
              <div className="flex flex-wrap gap-4 text-sm text-slate-800">
                {FILE_TYPE_CHOICES.map((type) => (
                  <label key={type} className={`inline-flex min-h-9 items-center gap-2 ${canToggleFileType(item, type) ? "" : "opacity-60"}`}>
                    <input type="checkbox" value={type} checked={item.fileTypes.includes(type)} disabled={!canToggleFileType(item, type)} onChange={() => onChange({ fileTypes: toggleFileType(item, type) })} />
                    {type.toUpperCase()}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor={`${id}-max`} className={labelClass}>
                Most files
              </label>
              <select id={`${id}-max`} value={item.maxFiles} onChange={(event) => onChange({ maxFiles: Number(event.target.value) })} className={`${sheetInput} w-full`}>
                {Array.from({ length: LIMITS.maxFiles }, (_, index) => index + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {groups.length > 0 && (
            <div>
              <label htmlFor={`${id}-group`} className={labelClass}>
                Group
              </label>
              <select id={`${id}-group`} value={item.group ?? ""} onChange={(event) => onGroup(event.target.value || null)} className={`${sheetInput} w-full`}>
                <option value="">Not in a group</option>
                {groups.map((group, index) => (
                  <option key={group.key} value={group.key}>
                    {group.label.trim() || `Group ${index + 1}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
            {locks.canRemove ? (
              <SheetButton tone="danger" onClick={onRemove} className="min-h-9">
                Remove this new document
              </SheetButton>
            ) : (
              <SheetButton tone={item.archived ? "neutral" : "danger"} disabled={!locks.canArchive} onClick={() => onChange({ archived: !item.archived })} className="min-h-9">
                {item.archived ? "Bring back" : "Archive document"}
              </SheetButton>
            )}
          </div>
        </fieldset>
      )}
    </li>
  );
}
