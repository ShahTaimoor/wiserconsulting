"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { SheetButton, SheetLoading, SheetPage } from "@/components/admin/Sheet";
import { ChecklistList } from "@/components/admin/document-requirements/ChecklistList";
import { CountryTypeForm } from "@/components/admin/document-requirements/CountryTypeForm";
import { ProblemNotice, SwitchedOffNotice } from "@/components/admin/document-requirements/Notices";
import { ConfirmDialog } from "@/components/tourist-visa/ConfirmDialog";
import { useChecklistList } from "@/hooks/useDocumentRequirements";
import type { ChecklistSummary } from "@/services/documentRequirementsService";
import { needsUkSeed } from "@/utils/documentRequirements";

type Panel = { kind: "create" } | { kind: "duplicate"; row: ChecklistSummary } | null;

/** Document Requirements (/admin/document-requirements): every document checklist, by country and visa type. */
export default function DocumentRequirementsPage() {
  const list = useChecklistList();
  const [panel, setPanel] = useState<Panel>(null);
  const [archiving, setArchiving] = useState<ChecklistSummary | null>(null);
  const data = list.data;
  const failed = data?.problem ?? null;
  const ready = !list.loading && data !== null && failed === null;
  const typeName = (key: string) => data?.types.find((type) => type.key === key)?.label ?? key;

  return (
    <SheetPage
      title="Document Requirements"
      subtitle="The documents asked for, by country and visa type. Applicants do not see these checklists yet."
      actions={
        ready && (
          <>
            {needsUkSeed(data.checklists) && (
              <SheetButton tone="primary" disabled={list.busy} onClick={() => void list.seedUk()} className="min-h-9">
                Create the UK checklist
              </SheetButton>
            )}
            <SheetButton tone="success" onClick={() => setPanel({ kind: "create" })} className="min-h-9">
              <Plus className="h-3.5 w-3.5" aria-hidden /> Create checklist
            </SheetButton>
          </>
        )
      }
    >
      {list.loading && <SheetLoading />}

      {!list.loading && failed?.kind === "closed" && <SwitchedOffNotice />}
      {!list.loading && failed && failed.kind !== "closed" && (
        <ProblemNotice problem={failed}>
          <SheetButton onClick={list.reload} className="mt-2 min-h-9">
            Try again
          </SheetButton>
        </ProblemNotice>
      )}

      {ready && (
        <>
          {list.problem && <ProblemNotice problem={list.problem} onReload={list.reload} />}
          {panel && (
            <CountryTypeForm
              key={panel.kind === "duplicate" ? panel.row.id : "create"}
              title={panel.kind === "create" ? "Create a checklist" : `Duplicate ${panel.row.countryName}, ${typeName(panel.row.visaTypeKey)}`}
              submitLabel={panel.kind === "create" ? "Create" : "Duplicate"}
              types={data.types}
              busy={list.busy}
              onAddType={list.addVisaType}
              onCancel={() => setPanel(null)}
              onSubmit={(country, type) => void (panel.kind === "create" ? list.create(country, type) : list.duplicate(panel.row.id, country, type))}
            />
          )}
          <ChecklistList
            rows={data.checklists}
            typeName={typeName}
            busy={list.busy}
            onDuplicate={(row) => setPanel({ kind: "duplicate", row })}
            onArchive={setArchiving}
            onRestore={(row) => void list.restore(row)}
          />
        </>
      )}

      <ConfirmDialog
        open={archiving !== null}
        title="Archive this checklist?"
        description={archiving ? `${archiving.countryName}, ${typeName(archiving.visaTypeKey)}. Nothing is deleted, and you can restore it later.` : ""}
        cancelLabel="Cancel"
        confirmLabel="Archive"
        tone="destructive"
        onCancel={() => setArchiving(null)}
        onConfirm={() => {
          if (archiving) void list.archive(archiving);
          setArchiving(null);
        }}
      />
    </SheetPage>
  );
}
