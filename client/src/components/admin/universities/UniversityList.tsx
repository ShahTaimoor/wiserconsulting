"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Download, Globe2, Pencil, Plus, Sparkles, Trash2, Upload } from "lucide-react";
import { CountryCount, LoadPart, University, universityService } from "@/services/universityService";
import { csvToUniversityRows, universitiesToCsv, universityTemplateCsv } from "@/utils/universityCsv";
import { ConfirmDialog } from "@/components/tourist-visa/ConfirmDialog";
import { countryService } from "@/services/countryService";
import { EmptyRow, Pill, SheetButton, SheetMessage, SheetTable, SheetToolbar, Td, Th, Thead, Tr, sheetInput } from "@/components/admin/Sheet";
import UniversityFormModal from "./UniversityFormModal";

const PAGE_SIZE = 50;
const dash = (value: number | null) => (value ? String(value) : "-");

type StatusFilter = "" | "verify" | "ready" | "hidden" | "unknown";
const STATUS: Record<Exclude<StatusFilter, "">, (u: University) => boolean> = {
  verify: (u) => !u.requirementsUnknown && u.needsVerification,
  ready: (u) => u.isActive && !u.needsVerification && !u.requirementsUnknown,
  hidden: (u) => !u.isActive,
  unknown: (u) => u.requirementsUnknown,
};

type SortKey = "name" | "country" | "minFscPercent" | "minIelts" | "minToefl" | "minPte" | "minDuolingo";
const COLUMNS: [SortKey, string][] = [["name", "University"], ["country", "Country"], ["minFscPercent", "FSc %"], ["minIelts", "IELTS"], ["minToefl", "TOEFL"], ["minPte", "PTE"], ["minDuolingo", "Duolingo"]];

function saveFile(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export default function UniversityList({ universities, countries, onChanged }: { universities: University[]; countries: CountryCount[]; onChanged: () => void }) {
  const [mode, setMode] = useState<"mine" | "world">("mine");
  const [worldRows, setWorldRows] = useState<University[]>([]);
  const [worldFound, setWorldFound] = useState(0);
  const [worldLoading, setWorldLoading] = useState(false);
  const worldTotal = useMemo(() => countries.reduce((sum, c) => sum + (c.total - c.ready), 0), [countries]);
  const [search, setSearch] = useState("");
  const [country, setCountry] = useState("");
  const [editing, setEditing] = useState<University | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [report, setReport] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const fileInput = useRef<HTMLInputElement>(null);

  const world = mode === "world";
  const [status, setStatus] = useState<StatusFilter>("");
  const [sort, setSort] = useState<{ key: SortKey; up: boolean } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; destructive?: boolean; run: () => void } | null>(null);
  const [adminCountries, setAdminCountries] = useState<string[]>([]);
  useEffect(() => {
    countryService.getAll().then((rows) => setAdminCountries(rows.map((row) => row.name))).catch(() => setAdminCountries([]));
  }, []);
  // The countries from the Countries page come first, then any other country already used here.
  const countryNames = [...new Set([...adminCountries, ...countries.map((c) => c.country)])];

  const mine = universities.filter(
    (u) => (!country || u.country === country) && (!status || STATUS[status](u)) && (!search.trim() || `${u.name} ${u.city} ${u.country}`.toLowerCase().includes(search.trim().toLowerCase())),
  );
  if (sort) {
    // Empty values stay at the end in both directions.
    mine.sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      const order = typeof x === "number" ? x - (y as number) : String(x).localeCompare(String(y));
      return sort.up ? order : -order;
    });
  }
  // My list is cut into pages here; the world list is too big, so the server sends one page at a time.
  const total = world ? worldFound : mine.length;

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * PAGE_SIZE;
  const visible = world ? worldRows : mine.slice(start, start + PAGE_SIZE);
  // Back to the first page whenever the search, the country or the list changes.
  useEffect(() => setPage(1), [search, country, mode, status]);
  // A selection never reaches rows that the filters now hide.
  useEffect(() => setSelected(new Set()), [search, country, mode, status]);

  const token = () => {
    const value = localStorage.getItem("token");
    if (!value) toast.error("Please log in again");
    return value;
  };

  const remove = (u: University) =>
    setConfirm({
      title: "Delete university?",
      description: `"${u.name}" will be permanently deleted.`,
      label: "Delete",
      destructive: true,
      run: async () => {
        const t = token();
        if (!t) return;
        try {
          await universityService.remove(u._id, t);
          toast.success("University deleted");
          onChanged();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Could not delete");
        }
      },
    });

  const bulk = (action: "verify" | "delete") => {
    const ids = [...selected];
    setConfirm({
      title: action === "delete" ? `Delete ${ids.length} universities?` : `Mark ${ids.length} universities as verified?`,
      description: action === "delete" ? "They will be permanently deleted." : "Do this only after checking their requirements on the official websites. Entries without requirements are skipped.",
      label: action === "delete" ? "Delete" : "Mark verified",
      destructive: action === "delete",
      run: async () => {
        const t = token();
        if (!t) return;
        try {
          let changed = 0;
          for (let i = 0; i < ids.length; i += 1000) changed += (await universityService.bulk(ids.slice(i, i + 1000), action, t)).changed;
          toast.success(`${changed} ${action === "delete" ? "deleted" : "marked as verified"}`);
          setSelected(new Set());
          onChanged();
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Could not finish");
        }
      },
    });
  };

  const toggleSelected = (ids: string[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  /** Runs a loader one part at a time and shows how far it has got. */
  const loadInParts = async (kind: "starter" | "world", part: (t: string, offset: number) => Promise<LoadPart>, label: string) => {
    const t = token();
    if (!t) return;
    setBusy(kind);
    setProgress(0);
    try {
      let offset = 0;
      let added = 0;
      let skipped = 0;
      for (;;) {
        const result = await part(t, offset);
        added += result.added;
        skipped += result.skipped;
        offset = result.next;
        setProgress(result.total ? Math.min(100, Math.round((offset / result.total) * 100)) : 100);
        if (result.done) break;
      }
      setProgress(100);
      await new Promise((resolve) => setTimeout(resolve, 400));
      toast.success(`${added} ${label} added${skipped ? `, ${skipped} were already in the list` : ""}`);
      onChanged();
      if (kind === "world") setMode("world");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the list");
    } finally {
      setBusy("");
      setProgress(null);
    }
  };

  const loadStarter = () => loadInParts("starter", (t, offset) => universityService.loadStarter(t, offset), "universities");
  const loadWorld = () => {
    if (!window.confirm("Load the world list of 10,000+ universities (name and website only, no requirements)? This takes about a minute.")) return;
    return loadInParts("world", (t, offset) => universityService.loadWorld(t, offset), "world-list universities");
  };

  // The world list is too big to load whole: the server sends one page of it at a time, narrowed by country and name.
  useEffect(() => {
    if (!world) return;
    const t = localStorage.getItem("token");
    if (!t) return;
    let stale = false;
    setWorldLoading(true);
    const timer = setTimeout(() => {
      universityService
        .getWorld(t, { country, q: search.trim(), page: current, pageSize: PAGE_SIZE })
        .then((result) => {
          if (stale) return;
          setWorldRows(result.rows);
          setWorldFound(result.total);
        })
        .catch((error) => !stale && toast.error(error instanceof Error ? error.message : "Could not load the world list"))
        .finally(() => !stale && setWorldLoading(false));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [world, country, search, current, universities]);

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
      // Every part is checked before anything is saved, so one bad row stops the whole file.
      for (let i = 0; i < rows.length; i += 100) {
        try {
          await universityService.importRows(rows.slice(i, i + 100), t, true);
        } catch (error) {
          throw new Error(`Nothing was imported. Rows ${i + 2}-${Math.min(i + 101, rows.length + 1)}: ${error instanceof Error ? error.message : "invalid"}`);
        }
      }
      for (let i = 0; i < rows.length; i += 100) {
        const result = await universityService.importRows(rows.slice(i, i + 100), t);
        added += result.added;
        updated += result.updated;
      }
      toast.success(`Import finished: ${added} added, ${updated} updated`);
      setReport(ignored.length ? `Columns not used: ${ignored.join(", ")}` : "");
      onChanged();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Import failed");
    } finally {
      setBusy("");
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const downloadTemplate = () => saveFile("universities-template.csv", universityTemplateCsv());

  return (
    <>
      {universities.length === 0 && (
        <SheetMessage kind="info">
          The list is empty, so the finder has nothing to match. Add universities one by one, import your own sheet, or load the starter list (estimates for many countries, all marked &quot;to verify&quot;).
        </SheetMessage>
      )}
      {report && <SheetMessage kind="info">{report}</SheetMessage>}

      <div className="mb-2 inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-xs font-semibold">
        <button type="button" onClick={() => setMode("mine")} className={`rounded px-3 py-1 ${!world ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
          My list ({universities.length})
        </button>
        <button type="button" onClick={() => setMode("world")} className={`rounded px-3 py-1 ${world ? "bg-emerald-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
          World list ({worldTotal.toLocaleString()})
        </button>
      </div>

      <SheetToolbar>
        <input className={`${sheetInput} w-48`} placeholder="Search university..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={sheetInput} value={country} onChange={(e) => setCountry(e.target.value)} aria-label="Country">
          <option value="">All countries</option>
          {countries
            .filter((c) => (world ? c.total - c.ready > 0 : c.ready > 0))
            .map((c) => (
              <option key={c.country} value={c.country}>
                {c.country} ({world ? c.total - c.ready : c.ready})
              </option>
            ))}
        </select>
        {!world && (
          <select className={sheetInput} value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)} aria-label="Status">
            <option value="">Any status</option>
            <option value="verify">To verify</option>
            <option value="ready">Ready</option>
            <option value="hidden">Hidden</option>
            <option value="unknown">No requirements</option>
          </select>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!world && (
            <SheetButton onClick={() => saveFile("universities.csv", universitiesToCsv(mine))} disabled={mine.length === 0}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </SheetButton>
          )}
          <SheetButton onClick={loadStarter} disabled={busy !== ""}>
            <Sparkles className="h-3.5 w-3.5" /> Load starter list
          </SheetButton>
          <SheetButton onClick={loadWorld} disabled={busy !== ""}>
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

      {!world && mine.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-x border-slate-300 bg-white px-3 py-2 text-xs text-slate-600">
          <SheetButton onClick={() => toggleSelected(mine.map((u) => u._id), true)}>Select all {mine.length}</SheetButton>
          {selected.size > 0 && (
            <>
              <span className="font-semibold">{selected.size} selected</span>
              <SheetButton tone="success" onClick={() => bulk("verify")}>Mark verified</SheetButton>
              <SheetButton tone="danger" onClick={() => bulk("delete")}>Delete selected</SheetButton>
              <SheetButton onClick={() => setSelected(new Set())}>Clear</SheetButton>
            </>
          )}
        </div>
      )}

      <SheetTable
        toolbar
        count={total}
        unit="universities"
        minWidth={900}
        footer={
          <div className="flex flex-wrap items-center gap-3">
            {total > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span>
                  {start + 1}-{Math.min(start + PAGE_SIZE, total)} of {total.toLocaleString()}
                </span>
                <button type="button" onClick={() => setPage(current - 1)} disabled={current <= 1} aria-label="Previous page" className="rounded border border-slate-300 bg-white p-0.5 hover:bg-slate-100 disabled:opacity-40">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="font-semibold">
                  Page {current} / {pageCount}
                </span>
                <button type="button" onClick={() => setPage(current + 1)} disabled={current >= pageCount} aria-label="Next page" className="rounded border border-slate-300 bg-white p-0.5 hover:bg-slate-100 disabled:opacity-40">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </span>
            )}
          </div>
        }
      >
        <Thead>
          {!world && (
            <Th className="w-8">
              <input type="checkbox" aria-label="Select this page" className="accent-emerald-600" checked={visible.length > 0 && visible.every((u) => selected.has(u._id))} onChange={(e) => toggleSelected(visible.map((u) => u._id), e.target.checked)} />
            </Th>
          )}
          {COLUMNS.map(([key, label]) => (
            <Th key={key}>
              {world ? (
                label
              ) : (
                <button type="button" className="uppercase hover:text-emerald-700" onClick={() => setSort((now) => ({ key, up: now?.key === key ? !now.up : true }))}>
                  {label} {sort?.key === key ? (sort.up ? "▲" : "▼") : ""}
                </button>
              )}
            </Th>
          ))}
          <Th>Scholarship</Th>
          <Th>Status</Th>
          <Th>Actions</Th>
        </Thead>
        <tbody>
          {visible.length === 0 ? (
            <EmptyRow colSpan={world ? 10 : 11}>{world ? (worldLoading ? "Loading..." : worldTotal === 0 ? "The world list is not loaded yet. Press “Load world list”." : "No universities match this search.") : "No universities to show."}</EmptyRow>
          ) : (
            visible.map((u, index) => (
              <Tr key={u._id} n={start + index + 1} muted={!u.isActive}>
                {!world && (
                  <Td>
                    <input type="checkbox" aria-label={`Select ${u.name}`} className="accent-emerald-600" checked={selected.has(u._id)} onChange={(e) => toggleSelected([u._id], e.target.checked)} />
                  </Td>
                )}
                <Td>
                  <div className="font-semibold">{u.name}</div>
                  {u.city && <div className="text-xs text-slate-500">{u.city}</div>}
                </Td>
                <Td>{u.country}</Td>
                <Td>{dash(u.minFscPercent)}</Td>
                <Td>{dash(u.minIelts)}</Td>
                <Td>{dash(u.minToefl)}</Td>
                <Td>{dash(u.minPte)}</Td>
                <Td>{dash(u.minDuolingo)}</Td>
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
                    <SheetButton tone="danger" onClick={() => remove(u)} aria-label={`Delete ${u.name}`}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </SheetButton>
                  </div>
                </Td>
              </Tr>
            ))
          )}
        </tbody>
      </SheetTable>

      {progress !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="status" aria-live="polite">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 text-center shadow-2xl">
            <p className="text-4xl font-bold tabular-nums text-emerald-600">{progress}%</p>
            <p className="mt-1 text-sm font-semibold text-slate-800">Loading universities...</p>
            <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div className="h-full rounded-full bg-emerald-500 transition-all duration-300" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-3 text-xs text-slate-500">Please wait, do not close this page.</p>
          </div>
        </div>
      )}

      {formOpen && <UniversityFormModal university={editing} countryNames={countryNames} onClose={() => setFormOpen(false)} onSaved={onChanged} />}

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        description={confirm?.description ?? ""}
        cancelLabel="Cancel"
        confirmLabel={confirm?.label ?? "OK"}
        tone={confirm?.destructive ? "destructive" : "default"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          confirm?.run();
          setConfirm(null);
        }}
      />
    </>
  );
}
