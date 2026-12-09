"use client";

import Link from "next/link";
import { EmptyRow, SheetButton, SheetTable, Td, Th, Thead, Tr } from "@/components/admin/Sheet";
import { checklistHref } from "@/hooks/useDocumentRequirements";
import type { ChecklistSummary } from "@/services/documentRequirementsService";
import { statusBand, versionText } from "@/utils/documentRequirements";
import { formatWhen } from "@/utils/touristVisaAdmin";
import { Band } from "./Band";

interface Props {
  rows: ChecklistSummary[];
  typeName: (key: string) => string;
  busy: boolean;
  onDuplicate: (row: ChecklistSummary) => void;
  onArchive: (row: ChecklistSummary) => void;
  onRestore: (row: ChecklistSummary) => void;
}

function Actions({ row, busy, onDuplicate, onArchive, onRestore }: Omit<Props, "rows" | "typeName"> & { row: ChecklistSummary }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Link href={checklistHref(row.id)} className="inline-flex min-h-9 items-center rounded-md bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-700">
        Open
      </Link>
      <SheetButton disabled={busy} onClick={() => onDuplicate(row)} className="min-h-9">
        Duplicate
      </SheetButton>
      {row.state === "archived" ? (
        <SheetButton disabled={busy} onClick={() => onRestore(row)} className="min-h-9">
          Restore
        </SheetButton>
      ) : (
        <SheetButton tone="danger" disabled={busy} onClick={() => onArchive(row)} className="min-h-9">
          Archive
        </SheetButton>
      )}
    </div>
  );
}

/** All checklists: a table on a wide screen, one card each where the admin area is narrow. */
export function ChecklistList({ rows, typeName, ...actions }: Props) {
  const empty = "No checklists yet.";
  return (
    <>
      <ul className="space-y-2 xl:hidden">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-slate-300 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{row.countryName}</p>
                <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">{typeName(row.visaTypeKey)}</p>
              </div>
              <Band {...statusBand(row.state)} />
            </div>
            <p className="my-2 text-xs text-slate-600">
              {versionText(row.publishedVersion)} · Last change {formatWhen(row.updatedAt)}
            </p>
            <Actions row={row} {...actions} />
          </li>
        ))}
        {rows.length === 0 && <li className="rounded-lg border border-slate-300 bg-white px-3 py-8 text-center text-sm text-slate-500">{empty}</li>}
      </ul>

      <div className="hidden xl:block">
        <SheetTable count={rows.length} unit="checklists">
          <Thead>
            <Th>Country</Th>
            <Th>Visa type</Th>
            <Th>Status</Th>
            <Th>Current version</Th>
            <Th>Last change</Th>
            <Th>Actions</Th>
          </Thead>
          <tbody>
            {rows.map((row, index) => (
              <Tr key={row.id} n={index + 1}>
                <Td className="font-medium">{row.countryName}</Td>
                <Td className="[overflow-wrap:anywhere]">{typeName(row.visaTypeKey)}</Td>
                <Td>
                  <Band {...statusBand(row.state)} />
                </Td>
                <Td>{versionText(row.publishedVersion)}</Td>
                <Td>{formatWhen(row.updatedAt)}</Td>
                <Td>
                  <Actions row={row} {...actions} />
                </Td>
              </Tr>
            ))}
            {rows.length === 0 && <EmptyRow colSpan={6}>{empty}</EmptyRow>}
          </tbody>
        </SheetTable>
      </div>
    </>
  );
}
