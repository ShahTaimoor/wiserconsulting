"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Globe2, Pencil, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { CountryCount, LoadPart, University, universityService } from "@/services/universityService";
import { csvToUniversityRows, universityTemplateCsv } from "@/utils/universityCsv";
import { EmptyRow, Pill, SheetButton, SheetMessage, SheetPagination, SheetProgress, SheetRetry, SheetTable, SheetToolbar, Td, Th, Thead, Tr, sheetInput } from "@/components/admin/Sheet";
import { ConfirmDialog } from "@/components/tourist-visa/ConfirmDialog";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import UniversityFormModal from "./UniversityFormModal";

const PAGE_SIZE = 50;
// Small enough for one request (the server takes at most 100 KB at a time).
const IMPORT_PART = 40;
const dash = (value: number | null) => (value ? String(value) : "-");

export default function UniversityList({ countries, version, onChanged }: { countries: CountryCount[]; version: number; onChanged: () => void }) {
  const [mode, setMode] = useState<"mine" | "world">("mine");
  const [rows, setRows] = useState<University[]>([]);
  const [total, setTotal] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const mineTotal = useMemo(() => countries.reduce((sum, c) => sum + c.ready, 0), [countries]);
  const worldTotal = useMemo(() => countries.reduce((sum, c) => sum + (c.total - c.ready), 0), [countries]);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim());
  const [country, setCountry] = useState("");
  const [editing, setEditing] = useState<University | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [deleting, setDeleting] = useState<University | null>(null);
  const [askWorld, setAskWorld] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const world = mode === "world";
  const start = (page - 1) * PAGE_SIZE;

  // The server sends one page at a time, narrowed by country and name.
  useEffect(() => {
    const t = localStorage.getItem("token");
    if (!t) return;
    let stale = false;
    setListLoading(true);
    universityService
      .getPage(t, { world, country, q, page })
      .then((result) => {
        if (stale) return;
        // The last row of the last page was removed: go back to the page that is now last.
        if (result.rows.length === 0 && result.total > 0) return setPage(Math.ceil(result.total / PAGE_SIZE));
        setRows(result.rows);
        setTotal(result.total);
        setListError("");
      })
      .catch((error) => {
        if (stale) return;
        setRows([]);
        setTotal(0);
        setListError(error instanceof Error ? error.message : "Could not load the list");
      })
      .finally(() => !stale && setListLoading(false));
    return () => {
      stale = true;
    };
  }, [world, country, q, page, version, attempt]);

  const retry = useCallback(() => {
    universityService.refresh();
    setAttempt((value) => value + 1);
  }, []);

  const token = () => {
    const value = localStorage.getItem("token");
    if (!value) toast.error("Please log in again");
    return value;
  };

  const remove = async (u: University) => {
    setDeleting(null);
    const t = token();
    if (!t) return;
    try {
      await universityService.remove(u._id, t);
      toast.success("University deleted");
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete");
    }
  };

  /** Runs a loader one part at a time and shows how far it has got. */
  const loadInParts = async (kind: "starter" | "world", part: (t: string, offset: number) => Promise<LoadPart>, label: string) => {
    const t = token();
    if (!t) return;
    setBusy(kind);
    setProgress(0);
    try {
      let offset = 0;
      let added = 0;
      let updated = 0;
      let skipped = 0;
      for (;;) {
        const result = await part(t, offset);
        added += result.added;
        skipped += result.skipped;
        updated += result.updated ?? 0;
        offset = result.next;
        setProgress(result.total ? Math.min(100, Math.round((offset / result.total) * 100)) : 100);
        if (result.done) break;
      }
      setProgress(100);
      await new Promise((resolve) => setTimeout(resolve, 400));
      toast.success(`${added} ${label} added${updated ? `, ${updated} world-list entries got requirements` : ""}${skipped ? `, ${skipped} were already in the list` : ""}`);
      if (kind === "world") switchTo("world");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the list");
    } finally {
      // Also after a failure: the parts before it were saved.
      onChanged();
      setBusy("");
      setProgress(null);
    }
  };

  const loadStarter = () => loadInParts("starter", (t, offset) => universityService.loadStarter(t, offset), "universities");
  const loadWorld = () => {
    setAskWorld(false);
    return loadInParts("world", (t, offset) => universityService.loadWorld(t, offset), "world-list universities");
  };

  const switchTo = (next: "mine" | "world") => {
    setMode(next);
    setCountry("");
    setPage(1);
    setRows([]);
    setTotal(0);
  };

  const importFile = async (file: File) => {
    const t = token();
    if (!t) return;
    setBusy("import");
    setReport("");
    try {
      const { rows, ignored } = csvToUniversityRows(await file.text());
      if (rows.length === 0) throw new Error("The file has no rows. Use the template: first row is the column names.");
      let added = 0;
      let updated = 0;
      setProgress(0);
      for (let i = 0; i < rows.length; i += IMPORT_PART) {
        try {
          const result = await universityService.importRows(rows.slice(i, i + IMPORT_PART), t);
          added += result.added;
          updated += result.updated;
        } catch (error) {
          // The server counts rows inside one part; show the row number of the sheet (row 1 is the header).
          const message = error instanceof Error ? error.message : "Import failed";
          const numbered = message.replace(/body\.rows\.(\d+)\./g, (_, n) => `row ${i + Number(n) + 2}, `);
          throw new Error(`${numbered}${i > 0 ? ` (the first ${i} rows were saved)` : ""}`);
        }
        setProgress(Math.min(100, Math.round(((i + IMPORT_PART) / rows.length) * 100)));
      }
      toast.success(`Import finished: ${added} added, ${updated} updated`);
      setReport(ignored.length ? `Columns not used: ${ignored.join(", ")}` : "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    } finally {
      onChanged();
      setProgress(null);
      setBusy("");
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob(["﻿" + universityTemplateCsv()], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "universities-template.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      {mineTotal === 0 && (
        <SheetMessage kind="info">
          The list is empty, so the finder has nothing to match. Add universities one by one, import your own sheet, or load the starter list (estimates, every entry marked &quot;to verify&quot;).
        </SheetMessage>
      )}
      {report && <SheetMessage kind="info">{report}</SheetMessage>}
      {listError && <SheetRetry message={listError} onRetry={retry} />}

      <div className="mb-2 inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-xs font-semibold">
        <button type="button" onClick={() => switchTo("mine")} className={`rounded px-3 py-1 ${!world ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
          My list ({mineTotal.toLocaleString()})
        </button>
        <button type="button" onClick={() => switchTo("world")} className={`rounded px-3 py-1 ${world ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
          World list ({worldTotal.toLocaleString()})
        </button>
      </div>

      <SheetToolbar>
        <input className={`${sheetInput} w-48`} placeholder="Search university..." value={search} onChange={(e) => {
          setSearch(e.target.value);
          setPage(1);
        }} />
        <select className={sheetInput} value={country} onChange={(e) => {
          setCountry(e.target.value);
          setPage(1);
        }} aria-label="Country">
          <option value="">All countries</option>
          {countries
            .filter((c) => (world ? c.total - c.ready > 0 : c.ready > 0))
            .map((c) => (
              <option key={c.country} value={c.country}>
                {c.country} ({world ? c.total - c.ready : c.ready})
              </option>
            ))}
        </select>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <SheetButton onClick={loadStarter} disabled={busy !== ""}>
            <Sparkles className="h-3.5 w-3.5" /> Load starter list
          </SheetButton>
          <SheetButton onClick={() => setAskWorld(true)} disabled={busy !== ""}>
            <Globe2 className="h-3.5 w-3.5" /> Load world list
          </SheetButton>
          <SheetButton onClick={downloadTemplate}>
            <Download className="h-3.5 w-3.5" /> CSV template
          </SheetButton>
          <SheetButton onClick={() => fileInput.current?.click()} disabled={busy !== ""}>
            <Upload className="h-3.5 w-3.5" /> {busy === "import" ? "Importing..." : "Import CSV"}
          </SheetButton>
          <SheetButton
            tone="success"
            onClick={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" /> Add university
          </SheetButton>
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </div>
      </SheetToolbar>

      <SheetTable
        toolbar
        count={total}
        unit="universities"
        minWidth={900}
        footer={<SheetPagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} disabled={listLoading} />}
      >
        <Thead>
          <Th>University</Th>
          <Th>Country</Th>
          <Th>FSc %</Th>
          <Th>IELTS</Th>
          <Th>TOEFL</Th>
          <Th>Scholarship</Th>
          <Th>Status</Th>
          <Th>Actions</Th>
        </Thead>
        <tbody>
          {rows.length === 0 || listLoading ? (
            <EmptyRow colSpan={8}>
              {listLoading ? "Loading..." : listError ? "Could not load." : world && worldTotal === 0 ? "The world list is not loaded yet. Press “Load world list”." : q || country ? "No universities match this search." : "No universities to show."}
            </EmptyRow>
          ) : (
            rows.map((u, index) => (
              <Tr key={u._id} n={start + index + 1} muted={!u.isActive}>
                <Td>
                  <div className="font-semibold">{u.name}</div>
                  {u.city && <div className="text-xs text-slate-500">{u.city}</div>}
                </Td>
                <Td>{u.country}</Td>
                <Td>{dash(u.minFscPercent)}</Td>
                <Td>{dash(u.minIelts)}</Td>
                <Td>{dash(u.minToefl)}</Td>
                <Td>{u.scholarshipAvailable ? <Pill tone="green">{u.scholarshipPercent ? `${u.scholarshipPercent}%` : "Yes"}</Pill> : <span className="text-slate-400">-</span>}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    {!u.isActive && <Pill tone="gray">Hidden</Pill>}
                    {u.requirementsUnknown && <Pill tone="gray">No requirements</Pill>}
                    {!u.requirementsUnknown && u.needsVerification && <Pill tone="yellow">To verify</Pill>}
                    {u.isActive && !u.needsVerification && !u.requirementsUnknown && <Pill tone="green">Ready</Pill>}
                  </div>
                </Td>
                <Td>
                  <div className="flex gap-1.5">
                    <SheetButton
                      onClick={() => {
                        setEditing(u);
                        setFormOpen(true);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </SheetButton>
                    <SheetButton tone="danger" onClick={() => setDeleting(u)} aria-label={`Delete ${u.name}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </SheetButton>
                  </div>
                </Td>
              </Tr>
            ))
          )}
        </tbody>
      </SheetTable>

      {progress !== null && <SheetProgress progress={progress} label="Loading universities..." />}

      <ConfirmDialog
        open={deleting !== null}
        title="Delete university?"
        description={deleting ? `${deleting.name} (${deleting.country}) will be removed from the list.` : ""}
        cancelLabel="Keep"
        confirmLabel="Delete"
        tone="destructive"
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove(deleting)}
      />
      <ConfirmDialog
        open={askWorld}
        title="Load the world list?"
        description="10,000+ universities with name and website only, no requirements. This takes a few minutes at most."
        cancelLabel="Cancel"
        confirmLabel="Load"
        onCancel={() => setAskWorld(false)}
        onConfirm={loadWorld}
      />

      {formOpen && <UniversityFormModal university={editing} onClose={() => setFormOpen(false)} onSaved={onChanged} />}
    </>
  );
}
