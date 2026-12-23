"use client";

import { Fragment, useMemo, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, FileDown, Loader2, Search } from "lucide-react";
import { downloadBlob } from "@/utils/fileDownload";
import { CURRENCIES, CountryCount, MatchRequest, MatchResponse, MatchResult, MatchStatus, TestKey, University, universityService } from "@/services/universityService";
import { EmptyRow, Pill, SheetButton, SheetPagination, SheetRetry, SheetTable, Td, Th, Thead, Tr, sheetInput } from "@/components/admin/Sheet";

const TESTS: { key: TestKey; label: string; hint: string }[] = [
  { key: "ielts", label: "IELTS", hint: "overall, e.g. 6.5" },
  { key: "toefl", label: "TOEFL iBT", hint: "e.g. 90" },
  { key: "pte", label: "PTE", hint: "e.g. 58" },
  { key: "duolingo", label: "Duolingo", hint: "e.g. 115" },
  { key: "oxford", label: "Oxford test", hint: "score" },
];

const MAX_PICKED = 10;

const SECTIONS: { status: MatchStatus; title: string; note: string }[] = [
  { status: "eligible", title: "Can apply now", note: "Meets the FSc and English requirements." },
  { status: "needs_test", title: "FSc is enough, English test needed", note: "The student has no score in a test this university accepts yet." },
  { status: "close", title: "Close, a little short", note: "A small shortfall. A retake or a better foundation could fix it." },
  { status: "check_official", title: "Requirements not added yet: check the official site", note: "From the world list. Nothing is known about their entry requirements, so they are not counted as eligible." },
  { status: "not_eligible", title: "Cannot apply", note: "Does not meet the requirements." },
];

function requirements(u: University) {
  const parts = [
    u.minFscPercent ? `FSc ${u.minFscPercent}%` : "",
    u.minIelts ? `IELTS ${u.minIelts}` : "",
    u.minToefl ? `TOEFL ${u.minToefl}` : "",
    u.minPte ? `PTE ${u.minPte}` : "",
    u.minDuolingo ? `Duolingo ${u.minDuolingo}` : "",
    u.minOxford ? `Oxford ${u.minOxford}` : "",
  ].filter(Boolean);
  if (u.requirementsUnknown) return "Not added yet";
  return parts.length ? parts.join(" · ") : "No set requirement";
}

function ApplyFlow({ result }: { result: MatchResult }) {
  const u = result.university;
  const s = result.scholarship;
  const link = u.applyUrl || u.website;
  return (
    <div className="grid gap-4 text-sm md:grid-cols-3">
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-500">Without scholarship</p>
        {result.options.withoutScholarship ? <p className="text-slate-700">Can apply and pay the full fee{u.tuitionPerYear ? ` (${u.tuitionPerYear} per year)` : ""}.</p> : <p className="text-slate-500">Not possible yet: {result.reasons.join("; ") || "requirements not met"}.</p>}
      </div>
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-500">With scholarship</p>
        {!s.available ? (
          <p className="text-slate-500">This university has no scholarship in the list.</p>
        ) : (
          <div className="space-y-1 text-slate-700">
            <p>
              {s.name || "Scholarship"}
              {s.percent ? ` covers ${s.percent}% of tuition` : ""}.
            </p>
            <p className={s.qualifies ? "font-semibold text-emerald-700" : "text-amber-700"}>
              {s.qualifies
                ? "The student qualifies on the marks entered."
                : s.needsIelts
                  ? `Needs an IELTS score of ${s.minIelts} or more to check.`
                  : `Does not qualify${s.minFscPercent ? `: needs FSc ${s.minFscPercent}%` : ""}${s.minIelts ? `${s.minFscPercent ? " and" : ": needs"} IELTS ${s.minIelts}` : ""}.`}
            </p>
            {s.details && <p className="text-xs text-slate-500">{s.details}</p>}
            {s.url && (
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
                Scholarship page <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}
      </div>
      <div>
        <p className="mb-1 text-xs font-bold uppercase tracking-wider text-slate-500">How to apply</p>
        <div className="space-y-1 text-slate-700">
          {u.applyDeadline && <p>Deadline: {u.applyDeadline}</p>}
          {u.applyDocuments.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">Documents</p>
              <ul className="list-disc pl-5">{u.applyDocuments.map((d) => <li key={d}>{d}</li>)}</ul>
            </div>
          )}
          {u.applySteps.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">Steps</p>
              <ol className="list-decimal pl-5">{u.applySteps.map((d) => <li key={d}>{d}</li>)}</ol>
            </div>
          )}
          {!u.applyDeadline && u.applyDocuments.length === 0 && u.applySteps.length === 0 && <p className="text-slate-500">No steps added yet. Use the official link.</p>}
          {link && (
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline">
              Official apply page <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {u.notes && <p className="text-xs text-slate-500">{u.notes}</p>}
        </div>
      </div>
    </div>
  );
}

export default function UniversityFinder({ countries }: { countries: CountryCount[] }) {
  const [studentName, setStudentName] = useState("");
  const [fsc, setFsc] = useState("");
  const [scores, setScores] = useState<Record<TestKey, string>>({ ielts: "", toefl: "", pte: "", duolingo: "", oxford: "" });
  const [country, setCountry] = useState("");
  const [maxBudget, setMaxBudget] = useState("");
  const [budgetCurrency, setBudgetCurrency] = useState("PKR");
  const [picked, setPicked] = useState<string[]>([]);
  const [making, setMaking] = useState(false);
  const [field, setField] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [showUnknown, setShowUnknown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<MatchResponse | null>(null);
  // The marks of the search on screen, used to turn its pages. Kept in the page only; nothing is stored.
  const [criteria, setCriteria] = useState<MatchRequest | null>(null);
  const [turning, setTurning] = useState(false);
  const [error, setError] = useState<{ message: string; retry: () => void } | null>(null);
  const [asked, setAsked] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const readyTotal = useMemo(() => countries.reduce((sum, c) => sum + c.ready, 0), [countries]);

  const search = async (request: MatchRequest, name: string) => {
    const token = localStorage.getItem("token");
    if (!token) return toast.error("Please log in again");
    setLoading(true);
    setError(null);
    try {
      setResults(await universityService.match(request, token));
      setCriteria(request);
      setAsked(name);
      // A selection belongs to one search.
      setPicked([]);
      setOpen(null);
    } catch (err) {
      // Older results would look like the answer to the new marks, so they are removed.
      setResults(null);
      setError({ message: err instanceof Error ? err.message : "Could not search", retry: () => search(request, name) });
    } finally {
      setLoading(false);
    }
  };

  const turnPage = async (status: MatchStatus, page: number) => {
    const token = localStorage.getItem("token");
    if (!token || !criteria) return toast.error("Please log in again");
    setTurning(true);
    setError(null);
    try {
      const next = await universityService.match({ ...criteria, status, page }, token);
      setResults((prev) => (prev ? { ...prev, sections: { ...prev.sections, [status]: next.sections[status] } } : next));
      setOpen(null);
    } catch (err) {
      setError({ message: err instanceof Error ? err.message : "Could not load the page", retry: () => turnPage(status, page) });
    } finally {
      setTurning(false);
    }
  };

  const find = (event: React.FormEvent) => {
    event.preventDefault();
    const percentage = Number(fsc);
    if (fsc.trim() === "" || !Number.isFinite(percentage) || percentage < 0 || percentage > 100) return toast.error("Enter the FSc percentage (0 to 100)");
    const tests: Partial<Record<TestKey, number | null>> = {};
    for (const { key, label } of TESTS) {
      const raw = scores[key].trim();
      if (!raw) continue;
      const value = Number(raw);
      if (!Number.isFinite(value) || value < 0) return toast.error(`${label} score is not a number`);
      tests[key] = value;
    }
    const budget = maxBudget.trim() === "" ? undefined : Number(maxBudget);
    if (budget !== undefined && (!Number.isFinite(budget) || budget <= 0)) return toast.error("Enter the budget as a number above 0");
    search({ maxBudget: budget, budgetCurrency, fscPercent: percentage, tests, country, field: field.trim(), includeNotEligible: showAll, includeUnknown: showUnknown }, studentName.trim());
  };

  const toggle = (id: string) => setPicked((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));

  const downloadReport = async () => {
    const token = localStorage.getItem("token");
    if (!token || !criteria) return toast.error("Please log in again");
    setMaking(true);
    try {
      const { fscPercent, tests, maxBudget: budget, budgetCurrency: currency } = criteria;
      const file = await universityService.report({ fscPercent, tests, maxBudget: budget, budgetCurrency: currency, studentName: asked, ids: picked }, token);
      downloadBlob(file, `${asked.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Student"}-University-Report.pdf`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not make the PDF");
    } finally {
      setMaking(false);
    }
  };

  return (
    <>
      <form onSubmit={find} className="mb-5 rounded-lg border border-slate-300 bg-white">
        <div className="border-b border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-600">Student marks</div>
        <div className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Student name (optional)</span>
            <input className={`${sheetInput} w-full`} value={studentName} onChange={(e) => setStudentName(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">FSc percentage *</span>
            <input className={`${sheetInput} w-full`} type="number" min={0} max={100} step="any" inputMode="decimal" placeholder="e.g. 78.5" value={fsc} onChange={(e) => setFsc(e.target.value)} required />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Country (optional)</span>
            <select className={`${sheetInput} w-full`} value={country} onChange={(e) => setCountry(e.target.value)}>
              <option value="">Any country</option>
              {countries.map((c) => (
                <option key={c.country} value={c.country}>
                  {c.country} ({c.total})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Field of study (optional)</span>
            <input className={`${sheetInput} w-full`} placeholder="e.g. Engineering" value={field} onChange={(e) => setField(e.target.value)} />
          </label>
        </div>
        <div className="grid gap-3 px-3 pb-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Tuition budget per year (optional)</span>
            <input className={`${sheetInput} w-full`} type="number" min={0} step="any" inputMode="decimal" placeholder="e.g. 4000000" value={maxBudget} onChange={(e) => setMaxBudget(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Budget currency</span>
            <select className={`${sheetInput} w-full`} value={budgetCurrency} onChange={(e) => setBudgetCurrency(e.target.value)}>
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="border-y border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-600">English test scores (fill the ones the student has taken)</div>
        <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 lg:grid-cols-5">
          {TESTS.map(({ key, label, hint }) => (
            <label key={key} className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
              <input className={`${sheetInput} w-full`} type="number" min={0} step="any" inputMode="decimal" placeholder={hint} value={scores[key]} onChange={(e) => setScores((prev) => ({ ...prev, [key]: e.target.value }))} />
            </label>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-300 bg-slate-50 px-3 py-2.5">
          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
              Also show universities the student cannot apply to
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={showUnknown} onChange={(e) => setShowUnknown(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
              Also show world-list universities with no requirements added (links only; pick a country)
            </label>
          </div>
          <SheetButton type="submit" tone="success" disabled={loading} className="px-4 py-1.5 text-sm">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find universities
          </SheetButton>
        </div>
      </form>

      {error && <SheetRetry message={error.message} onRetry={error.retry} />}

      {results && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-slate-800">{asked ? `Results for ${asked}` : "Results"}:</span>
            <Pill tone="green">{results.counts.eligible} can apply</Pill>
            <Pill tone="blue">{results.withScholarship} with scholarship</Pill>
            <Pill tone="yellow">{results.counts.needs_test} need an English test</Pill>
            <Pill tone="purple">{results.counts.close} close</Pill>
            {criteria?.includeUnknown && <Pill tone="gray">{results.counts.check_official} to check on their site</Pill>}
          </div>
          {results.unknownTotal > results.unknownShown && (
            <p className="mb-3 text-xs text-amber-700">
              Only the first {results.unknownShown} of {results.unknownTotal.toLocaleString()} world-list universities are included. Pick a country, or search them in the University list tab.
            </p>
          )}

          {criteria?.maxBudget && (
            <p className="mb-3 text-xs text-amber-700">
              {results.ratesUnavailable ? "Exchange rates are not available now, so only tuition in the budget's own currency was compared. " : ""}
              {results.tuitionUnknown > 0 ? `${results.tuitionUnknown} universities have no tuition to compare; they are kept and listed last.` : ""}
            </p>
          )}

          {results.total > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <SheetButton tone="dark" onClick={downloadReport} disabled={making || picked.length === 0}>
                {making ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />} PDF report
              </SheetButton>
              <span>
                {picked.length} of {MAX_PICKED} selected
              </span>
              {picked.length > 0 && <SheetButton onClick={() => setPicked([])}>Clear</SheetButton>}
            </div>
          )}

          {results.total === 0 ? (
            <SheetTable count={0} unit="universities">
              <Thead>
                <Th>University</Th>
              </Thead>
              <tbody>
                <EmptyRow colSpan={1}>{readyTotal === 0 ? "The list is empty. Open the University list tab and add or load universities first." : "No university matches these marks. Try another country or tick “also show universities the student cannot apply to”."}</EmptyRow>
              </tbody>
            </SheetTable>
          ) : (
            SECTIONS.map(({ status, title, note }) => {
              const section = results.sections[status];
              if (!section || section.rows.length === 0) return null;
              const { rows, page } = section;
              const total = results.counts[status];
              return (
                <div key={status} className="mb-5">
                  <h3 className="text-sm font-bold text-slate-800">
                    {title} <span className="font-normal text-slate-500">({total})</span>
                  </h3>
                  <p className="mb-1.5 text-xs text-slate-500">{note}</p>
                  <SheetTable
                    count={total}
                    unit="universities"
                    minWidth={860}
                    footer={<SheetPagination page={page} pageSize={results.pageSize} total={total} onPage={(next) => turnPage(status, next)} disabled={turning} />}
                  >
                    <Thead>
                      <Th>University</Th>
                      <Th>Country</Th>
                      <Th>Requirements</Th>
                      <Th>Without scholarship</Th>
                      <Th>With scholarship</Th>
                      <Th>Details</Th>
                    </Thead>
                    <tbody>
                      {rows.map((r, index) => {
                        const id = r.university._id;
                        return (
                          <Fragment key={id}>
                            <Tr n={(page - 1) * results.pageSize + index + 1}>
                              <Td>
                                <label className="flex items-start gap-2 font-semibold">
                                  <input
                                    type="checkbox"
                                    className="mt-0.5 h-4 w-4 accent-emerald-600"
                                    checked={picked.includes(id)}
                                    disabled={!picked.includes(id) && picked.length >= MAX_PICKED}
                                    onChange={() => toggle(id)}
                                  />
                                  {r.university.name}
                                </label>
                                {r.university.website && (
                                  <a href={r.university.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline">
                                    Website <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                                {r.foundationRequired && <div className="mt-0.5"><Pill tone="purple">Foundation year first</Pill></div>}
                                {r.university.needsVerification && <div className="mt-0.5"><Pill tone="yellow">Verify on official site</Pill></div>}
                              </Td>
                              <Td>{r.university.country}</Td>
                              <Td className="text-xs">
                                {requirements(r.university)}
                                {r.budget.amount !== undefined && (
                                  <div className="mt-0.5 font-semibold text-emerald-700">
                                    Tuition about {r.budget.currency} {r.budget.amount.toLocaleString()}
                                  </div>
                                )}
                                {r.budget.state === "unknown" && <div className="mt-0.5 text-slate-500">Tuition not added</div>}
                              </Td>
                              <Td>{r.status === "check_official" ? <Pill tone="gray">Unknown</Pill> : r.options.withoutScholarship ? <Pill tone="green">Yes</Pill> : <Pill tone="gray">No</Pill>}</Td>
                              <Td>
                                {r.status === "check_official" || !r.scholarship.available ? <span className="text-slate-400">-</span> : r.options.withScholarship ? <Pill tone="green">{r.scholarship.percent ? `Yes, ${r.scholarship.percent}%` : "Yes"}</Pill> : <Pill tone="yellow">{r.scholarship.needsIelts ? "Needs IELTS" : "Not qualified"}</Pill>}
                              </Td>
                              <Td>
                                <SheetButton onClick={() => setOpen(open === id ? null : id)}>{open === id ? "Hide" : "Apply flow"}</SheetButton>
                              </Td>
                            </Tr>
                            {open === id && (
                              <tr>
                                <td colSpan={7} className="border border-slate-300 bg-emerald-50/40 px-4 py-3">
                                  <ApplyFlow result={r} />
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </SheetTable>
                </div>
              );
            })
          )}
          <p className="text-xs text-slate-500">This is an estimate. The university makes the final decision, so always check the official site.</p>
        </>
      )}
    </>
  );
}
