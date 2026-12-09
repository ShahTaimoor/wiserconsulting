"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { SheetButton, SheetLoading, SheetPage } from "@/components/admin/Sheet";
import { Band } from "@/components/admin/document-requirements/Band";
import { CountryTypeForm } from "@/components/admin/document-requirements/CountryTypeForm";
import { DraftEditor } from "@/components/admin/document-requirements/DraftEditor";
import { HistoryPanel } from "@/components/admin/document-requirements/HistoryPanel";
import { ProblemNotice, SwitchedOffNotice } from "@/components/admin/document-requirements/Notices";
import { ConfirmDialog } from "@/components/tourist-visa/ConfirmDialog";
import { UnsavedChangesDialog } from "@/components/tourist-visa/UnsavedChangesDialog";
import { useChecklistEditor } from "@/hooks/useDocumentRequirements";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { statusBand, versionText } from "@/utils/documentRequirements";
import { allowedActions, isDirty } from "@/utils/documentRequirementsEditor";

const CONFIRM = {
  publish: { title: "Publish this checklist?", description: "A new version is made from the saved draft. A published version can never be edited or deleted.", label: "Publish" },
  unpublish: { title: "Unpublish this checklist?", description: "It goes back to being a draft. Its published versions are kept.", label: "Unpublish" },
  archive: { title: "Archive this checklist?", description: "Nothing is deleted, and you can restore it later.", label: "Archive" },
  reload: { title: "Reload and discard your changes?", description: "Your unsaved changes will be lost. Copy any text you want to keep before reloading.", label: "Discard and reload" },
} as const;

const BACK = (
  <Link href="/admin/document-requirements" className="mb-2 inline-flex min-h-9 items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900">
    <ChevronLeft className="h-4 w-4" aria-hidden /> All checklists
  </Link>
);

/** One checklist (/admin/document-requirements/[id]): its draft, what can be done with it, and its history. */
export default function ChecklistEditorPage() {
  const { id } = useParams<{ id: string }>();
  const editor = useChecklistEditor(id);
  const { state } = editor;
  const [tab, setTab] = useState<"documents" | "history">("documents");
  const [asking, setAsking] = useState<keyof typeof CONFIRM | null>(null);
  const [duplicating, setDuplicating] = useState(false);
  const dirty = isDirty(state);
  const { leaveDialog } = useUnsavedChangesGuard(dirty);
  const allowed = allowedActions(state);
  const { saved, draft } = state;

  if (state.status === "loading") return <SheetLoading />;
  if (state.status === "failed" || !saved || !draft) {
    return (
      <>
        {BACK}
        {state.problem?.kind === "closed" ? (
          <SwitchedOffNotice />
        ) : (
          state.problem && (
            <ProblemNotice problem={state.problem}>
              <SheetButton onClick={editor.reload} className="mt-2 min-h-9">
                Try again
              </SheetButton>
            </ProblemNotice>
          )
        )}
      </>
    );
  }

  const typeName = editor.types.find((type) => type.key === saved.visaTypeKey)?.label ?? saved.visaTypeKey;
  const names = new Map(saved.draft.items.map((item) => [item.key, item.label]));
  const reload = () => (dirty ? setAsking("reload") : editor.reload());
  const confirm = () => {
    if (asking === "publish") editor.publish();
    if (asking === "unpublish") editor.unpublish();
    if (asking === "archive") editor.archive();
    if (asking === "reload") editor.reload();
    setAsking(null);
  };

  return (
    <>
      {BACK}
      <SheetPage title={`${saved.countryName}: ${typeName}`} subtitle={`${versionText(saved.publishedVersion)} · ${draft.items.filter((item) => !item.archived).length} documents`}>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Band {...statusBand(saved.state)} />
          <span role="status" className="text-xs font-medium text-slate-600">
            {state.busy ? "Working..." : dirty ? "Unsaved changes" : "All changes saved"}
          </span>
        </div>

        <div className="mb-3 flex flex-wrap gap-2" role="toolbar" aria-label="Checklist actions">
          <SheetButton tone="success" disabled={!allowed.save} onClick={editor.save} className="min-h-9">
            Save draft
          </SheetButton>
          <SheetButton tone="primary" disabled={!allowed.publish} onClick={() => setAsking("publish")} className="min-h-9">
            Publish
          </SheetButton>
          <SheetButton disabled={!allowed.unpublish} onClick={() => setAsking("unpublish")} className="min-h-9">
            Unpublish
          </SheetButton>
          {saved.state === "archived" ? (
            <SheetButton disabled={!allowed.restore} onClick={editor.restore} className="min-h-9">
              Restore
            </SheetButton>
          ) : (
            <SheetButton tone="danger" disabled={!allowed.archive} onClick={() => setAsking("archive")} className="min-h-9">
              Archive
            </SheetButton>
          )}
          <SheetButton disabled={!allowed.duplicate} onClick={() => setDuplicating(true)} className="min-h-9">
            Duplicate
          </SheetButton>
        </div>

        {state.problem && <ProblemNotice problem={state.problem} onReload={reload} />}
        {state.notice && (
          <p role="status" className="mb-3 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            {state.notice}
          </p>
        )}
        {saved.state === "archived" && <p className="mb-3 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">This checklist is archived. Restore it to make changes.</p>}
        {!saved.publishable && saved.state !== "archived" && (
          <p className="mb-3 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">This country can be prepared as a draft. Only the United Kingdom can be published for now.</p>
        )}
        {dirty && <p className="mb-3 text-xs text-slate-600">Save the draft before publishing, unpublishing, archiving or duplicating.</p>}

        {duplicating && (
          <CountryTypeForm
            title="Duplicate this checklist"
            submitLabel="Duplicate"
            types={editor.types}
            busy={Boolean(state.busy)}
            onAddType={editor.addVisaType}
            onCancel={() => setDuplicating(false)}
            onSubmit={editor.duplicate}
          />
        )}

        <div role="tablist" aria-label="Checklist" className="mb-3 flex gap-1 border-b border-slate-300">
          {(["documents", "history"] as const).map((name) => (
            <button
              key={name}
              type="button"
              role="tab"
              aria-selected={tab === name}
              onClick={() => setTab(name)}
              className={`-mb-px min-h-10 border-b-2 px-3 text-sm font-semibold ${tab === name ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-600 hover:text-slate-900"}`}
            >
              {name === "documents" ? "Documents" : "History"}
            </button>
          ))}
        </div>

        <div role="tabpanel">
          {/* Kept on the page while History is shown, so that what is open stays open. */}
          <div hidden={tab !== "documents"}>
            <DraftEditor draft={draft} editable={allowed.edit} onEdit={editor.edit} />
          </div>
          {tab === "history" && <HistoryPanel id={saved.id} revision={saved.revision} names={names} />}
        </div>
      </SheetPage>

      <ConfirmDialog
        open={asking !== null}
        title={asking ? CONFIRM[asking].title : ""}
        description={asking ? CONFIRM[asking].description : ""}
        cancelLabel="Cancel"
        confirmLabel={asking ? CONFIRM[asking].label : "OK"}
        tone={asking === "publish" ? "default" : "destructive"}
        onCancel={() => setAsking(null)}
        onConfirm={confirm}
      />
      <UnsavedChangesDialog {...leaveDialog} description="You have unsaved changes to this checklist. If you leave now, they will be lost." />
    </>
  );
}
