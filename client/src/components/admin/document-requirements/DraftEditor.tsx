"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { SheetButton, sheetInput } from "@/components/admin/Sheet";
import {
  addGroup,
  addItem,
  canAddItem,
  canMove,
  canRemoveGroup,
  LIMITS,
  moveGroup,
  moveItem,
  removeGroup,
  removeNewItem,
  renameGroup,
  sectionsOf,
  setItemGroup,
  updateItem,
  type EditorDraft,
} from "@/utils/documentRequirements";
import { ItemCard } from "./ItemCard";

/** The draft: groups with their headings, then the documents that are in no group. */
export function DraftEditor({ draft, editable, onEdit }: { draft: EditorDraft; editable: boolean; onEdit: (change: (draft: EditorDraft) => EditorDraft) => void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (uid: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  // A new document opens by itself: it has no name yet.
  const isOpen = (uid: string, isNew: boolean) => (isNew ? !open.has(uid) : open.has(uid));

  return (
    <div className="space-y-5">
      {sectionsOf(draft).map((section, index) => {
        const group = section.group;
        if (!group && section.items.length === 0 && draft.groups.length > 0 && !editable) return null;
        return (
          <section key={group?.key ?? "none"} aria-label={group ? group.label || `Group ${index + 1}` : "Documents"}>
            {group ? (
              <div className="mb-2 flex flex-wrap items-center gap-2 border-b border-slate-300 pb-2">
                <input
                  aria-label={`Heading of group ${index + 1}`}
                  value={group.label}
                  maxLength={LIMITS.groupLabel}
                  disabled={!editable}
                  placeholder="Group heading"
                  onChange={(event) => onEdit((d) => renameGroup(d, group.key, event.target.value))}
                  // On a phone the heading takes its own line, so that it is not cut off by the buttons.
                  className={`${sheetInput} w-full min-w-0 font-semibold sm:w-auto sm:flex-1`}
                />
                <SheetButton aria-label={`Move group ${index + 1} up`} disabled={!editable || index === 0} onClick={() => onEdit((d) => moveGroup(d, group.key, -1))} className="h-9 w-9 !px-0">
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </SheetButton>
                <SheetButton aria-label={`Move group ${index + 1} down`} disabled={!editable || index === draft.groups.length - 1} onClick={() => onEdit((d) => moveGroup(d, group.key, 1))} className="h-9 w-9 !px-0">
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </SheetButton>
                <SheetButton disabled={!editable || !canRemoveGroup(draft, group.key)} title="Only an empty group can be removed" onClick={() => onEdit((d) => removeGroup(d, group.key))} className="min-h-9">
                  Remove group
                </SheetButton>
              </div>
            ) : (
              draft.groups.length > 0 && <h2 className="mb-2 border-b border-slate-300 pb-2 text-sm font-bold text-slate-700">Not in a group</h2>
            )}

            <ul className="space-y-2">
              {section.items.map((item) => (
                <ItemCard
                  key={item.uid}
                  item={item}
                  groups={draft.groups}
                  open={isOpen(item.uid, !item.key)}
                  editable={editable}
                  canMoveUp={canMove(draft, item.uid, -1)}
                  canMoveDown={canMove(draft, item.uid, 1)}
                  onToggle={() => toggle(item.uid)}
                  onChange={(change) => onEdit((d) => updateItem(d, item.uid, change))}
                  onMove={(step) => onEdit((d) => moveItem(d, item.uid, step))}
                  onGroup={(key) => onEdit((d) => setItemGroup(d, item.uid, key))}
                  onRemove={() => onEdit((d) => removeNewItem(d, item.uid))}
                />
              ))}
            </ul>
            {editable && (
              <SheetButton disabled={!canAddItem(draft)} onClick={() => onEdit((d) => addItem(d, group?.key ?? null))} className="mt-2 min-h-9">
                <Plus className="h-3.5 w-3.5" aria-hidden /> Add document
              </SheetButton>
            )}
          </section>
        );
      })}
      {editable && (
        <SheetButton disabled={draft.groups.length >= LIMITS.groups} onClick={() => onEdit(addGroup)} className="min-h-9">
          <Plus className="h-3.5 w-3.5" aria-hidden /> Add group
        </SheetButton>
      )}
    </div>
  );
}
