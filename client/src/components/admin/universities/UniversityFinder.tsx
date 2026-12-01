"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { ExternalLink, Loader2, Printer, Save, Search, Trash2 } from "lucide-react";
import { CountryCount, MatchRequest, MatchResult, MatchStatus, SavedSearch, StudyLevel, TestKey, University, universityService } from "@/services/universityService";
import { PrintReport } from "./PrintReport";
import { EmptyRow, Pill, SheetButton, SheetTable, Td, Th, Thead, Tr, sheetInput } from "@/components/admin/Sheet";

const SHOW_STEP = 20;

const TESTS: { key: TestKey; label: string; hint: string; max: number }[] = [
  { key: "ielts", label: "IELTS", hint: "overall, e.g. 6.5", max: 9 },
  { key: "toefl", label: "TOEFL iBT", hint: "e.g. 90", max: 120 },
  { key: "pte", label: "PTE", hint: "e.g. 58", max: 90 },
  { key: "duolingo", label: "Duolingo", hint: "e.g. 115", max: 160 },
  { key: "oxford", label: "Oxford test", hint: "score", max: 170 },
];

const SECTIONS: { status: MatchStatus; title: string; note: string }[] = [
  { status: "eligible", title: "Can apply now", note: "Meets the marks and English requirements." },
  { status: "foundation", title: "Can apply through a foundation year", note: "Marks and English are enough, but a foundation year usually comes first." },
  { status: "needs_test", title: "Marks are enough, English test needed", note: "The student has no score in a test this university accepts yet." },
  { status: "close", title: "Close, a little short", note: "A small shortfall. A retake or a better foundation could fix it." },
  { status: "incomplete", title: "Requirement missing in your list: check before applying", note: "The requirement needed for this student has not been added, so nothing is claimed." },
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
  const remarks = [...(result.status === "eligible" ? [] : result.reasons), ...(result.notes ?? [])];
  return (
    <div className="grid gap-4 text-sm md:grid-cols-3">
      {remarks.length > 0 && <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 md:col-span-3">{remarks.join(". ")}.</p>}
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
                : s.needsTest
                  ? `Needs a score in ${s.tests?.join(" or ")} to check.`
                  : s.needsCheck
                    ? "Its marks rule is for FSc. Check on the scholarship page."
                    : `Does not qualify${s.minFscPercent ? `: needs FSc ${s.minFscPercent}%` : ""}${s.tests?.length ? `${s.minFscPercent ? " and" : ": needs"} ${s.tests.join(" or ")}` : ""}.`}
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
  const [level, setLevel] = useState<StudyLevel>("Bachelor");
  const [qualification, setQualification] = useState<"fsc" | "alevel">("fsc");
  const [cgpa, setCgpa] = useState("");
  const [program, setProgram] = useState("");
  const [intake, setIntake] = useState("");
  const [budget, setBudget] = useState("");
  const [gap, setGap] = useState("");
  const [shown, setShown] = useState<Partial<Record<MatchStatus, number>>>({});
  const [lastRequest, setLastRequest] = useState<MatchRequest | null>(null);
  const [saved, setSaved] = useState<SavedSearch[]>([]);
  const [printing, setPrinting] = useState(false);
  const [scores, setScores] = useState<Record<TestKey, string>>({ ielts: "", toefl: "", pte: "", duolingo: "", oxford: "" });
  const [country, setCountry] = useState("");
  const [field, setField] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [showUnknown, setShowUnknown] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<MatchResult[] | null>(null);
  const [asked, setAsked] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const readyTotal = useMemo(() => countries.reduce((sum, c) => sum + c.ready, 0), [countries]);

  const bachelor = level === "Bachelor";

  const loadSaved = async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    try {
      setSaved(await universityService.searches(token));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load saved searches");
    }
  };
  useEffect(() => {
    void loadSaved();
  }, []);

  // The report is rendered first, then the browser's print window opens (it can also save a PDF).
  useEffect(() => {
    if (!printing) return;
    window.print();
    setPrinting(false);
  }, [printing]);

  const find = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = localStorage.getItem("token");
    if (!token) return toast.error("Please log in again");
    const optional = (value: string) => (value.trim() === "" ? null : Number(value));
    const tests: Partial<Record<TestKey, number | null>> = {};
    for (const { key } of TESTS) {
      if (scores[key].trim()) tests[key] = Number(scores[key]);
    }
    // The limits of each number are set on its input, and the server checks them again.
    const request: MatchRequest = {
      level,
      qualification,
      fscPercent: bachelor ? optional(fsc) : null,
      cgpa: bachelor ? null : optional(cgpa),
      tests,
      country,
      field,
      program: program.trim(),
      intake: intake.trim(),
      budgetUsd: optional(budget),
      studyGap: optional(gap),
      includeNotEligible: showAll,
      includeUnknown: showUnknown,
    };
    setLoading(true);
    try {
      setResults(await universityService.match(request, token));
      setLastRequest(request);
      setAsked(studentName.trim());
      setOpen(null);
      setShown({});
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not search");
    } finally {
      setLoading(false);
    }
  };

  const saveSearch = async () => {
    const token = localStorage.getItem("token");
    if (!token || !lastRequest || !results) return;
    if (!asked) return toast.error("Enter the student name and press Find again, then save");
    try {
      await universityService.saveSearch({ studentName: asked, criteria: lastRequest, eligibleCount: results.filter((r) => r.status === "eligible").length }, token);
      toast.success("Search saved");
      await loadSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save");
    }
  };

  /** Puts a saved student's marks back into the form. Pressing Find then uses the list as it is today. */
  const applySaved = (item: SavedSearch) => {
    const q = item.criteria;
    const text = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));
    setStudentName(item.studentName);
    setLevel(q.level ?? "Bachelor");
    setQualification(q.qualification ?? "fsc");
    setFsc(text(q.fscPercent));
    setCgpa(text(q.cgpa));
    setScores({ ielts: text(q.tests.ielts), toefl: text(q.tests.toefl), pte: text(q.tests.pte), duolingo: text(q.tests.duolingo), oxford: text(q.tests.oxford) });
    setCountry(q.country ?? "");
    setField(q.field ?? "");
    setProgram(q.program ?? "");
    setIntake(q.intake ?? "");
    setBudget(text(q.budgetUsd));
    setGap(text(q.studyGap));
    setShowAll(Boolean(q.includeNotEligible));
    setShowUnknown(Boolean(q.includeUnknown));
    setResults(null);
    toast.success("Marks filled in. Press Find universities.");
  };

  const removeSaved = async (item: SavedSearch) => {
    const token = localStorage.getItem("token");
    if (!token || !window.confirm(`Delete the saved search for ${item.studentName}?`)) return;
    try {
      await universityService.removeSearch(item._id, token);
      await loadSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete");
    }
  };

  const counts = (status: MatchStatus) => results?.filter((r) => r.status === status).length ?? 0;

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
            <span className="mb-1 block text-xs font-semibold text-slate-600">Study level</span>
            <select className={`${sheetInput} w-full`} value={level} onChange={(e) => setLevel(e.target.value as StudyLevel)}>
              <option value="Bachelor">Bachelor</option>
              <option value="Master">Master</option>
              <option value="PhD">PhD</option>
            </select>
          </label>
          {bachelor ? (
            <>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">Qualification</span>
                <select className={`${sheetInput} w-full`} value={qualification} onChange={(e) => setQualification(e.target.value as "fsc" | "alevel")}>
                  <option value="fsc">FSc</option>
                  <option value="alevel">A-Level</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600">{qualification === "fsc" ? "FSc" : "A-Level"} percentage *</span>
                <input className={`${sheetInput} w-full`} type="number" min={0} max={100} step="any" placeholder="e.g. 78.5" value={fsc} onChange={(e) => setFsc(e.target.value)} required />
              </label>
            </>
          ) : (
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">CGPA (out of 4) *</span>
              <input className={`${sheetInput} w-full`} type="number" min={0} max={4} step="any" placeholder="e.g. 3.2" value={cgpa} onChange={(e) => setCgpa(e.target.value)} required />
            </label>
          )}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Program / course (optional)</span>
            <input className={`${sheetInput} w-full`} placeholder="e.g. Computer Science" maxLength={100} value={program} onChange={(e) => setProgram(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Intake (optional)</span>
            <input className={`${sheetInput} w-full`} placeholder="e.g. September" maxLength={50} value={intake} onChange={(e) => setIntake(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Yearly budget in USD (optional)</span>
            <input className={`${sheetInput} w-full`} type="number" min={0} max={1000000} step="any" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Study gap in years (optional)</span>
            <input className={`${sheetInput} w-full`} type="number" min={0} max={50} step="any" value={gap} onChange={(e) => setGap(e.target.value)} />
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
        <div className="border-y border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-600">English test scores (fill the ones the student has taken)</div>
        <div className="grid grid-cols-2 gap-3 p-3 sm:grid-cols-3 lg:grid-cols-5">
          {TESTS.map(({ key, label, hint, max }) => (
            <label key={key} className="block">
              <span className="mb-1 block text-xs font-semibold text-slate-600">{label}</span>
              <input className={`${sheetInput} w-full`} type="number" min={0} max={max} step="any" inputMode="decimal" placeholder={hint} value={scores[key]} onChange={(e) => setScores((prev) => ({ ...prev, [key]: e.target.value }))} />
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

      {saved.length > 0 && (
        <details className="mb-5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-700">Saved searches ({saved.length})</summary>
          <ul className="mt-2 max-h-60 divide-y divide-slate-100 overflow-y-auto">
            {saved.map((item) => (
              <li key={item._id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span>
                  <span className="font-medium">{item.studentName}</span>
                  <span className="text-xs text-slate-500">
                    {" "}
                    · {item.criteria.level ?? "Bachelor"} · {item.eligibleCount} eligible · {new Date(item.createdAt).toLocaleDateString("en-GB")}
                    {item.createdBy ? ` · ${item.createdBy}` : ""}
                  </span>
                </span>
                <span className="flex gap-1.5">
                  <SheetButton onClick={() => applySaved(item)}>Use</SheetButton>
                  <SheetButton tone="danger" onClick={() => removeSaved(item)} aria-label={`Delete saved search for ${item.studentName}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </SheetButton>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {results && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-slate-800">{asked ? `Results for ${asked}` : "Results"}:</span>
            <Pill tone="green">{counts("eligible")} can apply</Pill>
            <Pill tone="blue">{results.filter((r) => r.options.withScholarship).length} with scholarship</Pill>
            <Pill tone="yellow">{counts("needs_test")} need an English test</Pill>
            <Pill tone="purple">{counts("close")} close</Pill>
            {counts("foundation") > 0 && <Pill tone="blue">{counts("foundation")} via foundation</Pill>}
            {counts("incomplete") > 0 && <Pill tone="gray">{counts("incomplete")} missing requirements</Pill>}
            {showUnknown && <Pill tone="gray">{counts("check_official")} to check on their site</Pill>}
            <span className="ml-auto flex gap-2">
              <SheetButton onClick={saveSearch}>
                <Save className="h-3.5 w-3.5" /> Save search
              </SheetButton>
              <SheetButton onClick={() => setPrinting(true)} disabled={results.length === 0}>
                <Printer className="h-3.5 w-3.5" /> Print / PDF
              </SheetButton>
            </span>
          </div>

          {results.length === 0 ? (
            <SheetTable count={0} unit="universities">
              <Thead>
                <Th>University</Th>
              </Thead>
              <tbody>
                <EmptyRow colSpan={1}>{readyTotal === 0 ? "The list is empty. Open the University list tab and add or load universities first." : lastRequest?.level !== "Bachelor" ? `No university in your list is marked as offering ${lastRequest?.level}. Add the study level and CGPA on the University list tab.` : "No university matches these marks. Try another country or tick “also show universities the student cannot apply to”."}</EmptyRow>
              </tbody>
            </SheetTable>
          ) : (
            SECTIONS.map(({ status, title, note }) => {
              const rows = results.filter((r) => r.status === status);
              if (rows.length === 0) return null;
              return (
                <div key={status} className="mb-5">
                  <h3 className="text-sm font-bold text-slate-800">
                    {title} <span className="font-normal text-slate-500">({rows.length})</span>
                  </h3>
                  <p className="mb-1.5 text-xs text-slate-500">{note}</p>
                  <SheetTable count={rows.length} unit="universities" minWidth={860}>
                    <Thead>
                      <Th>University</Th>
                      <Th>Country</Th>
                      <Th>Requirements</Th>
                      <Th>Without scholarship</Th>
                      <Th>With scholarship</Th>
                      <Th>Details</Th>
                    </Thead>
                    <tbody>
                      {rows.slice(0, shown[status] ?? SHOW_STEP).map((r, index) => {
                        const id = r.university._id;
                        return (
                          <Fragment key={id}>
                            <Tr n={index + 1}>
                              <Td>
                                <div className="font-semibold">{r.university.name}</div>
                                {r.university.website && (
                                  <a href={r.university.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline">
                                    Website <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                                {r.university.needsVerification && <div className="mt-0.5"><Pill tone="yellow">Verify on official site</Pill></div>}
                              </Td>
                              <Td>{r.university.country}</Td>
                              <Td className="text-xs">{requirements(r.university)}</Td>
                              <Td>{r.status === "check_official" ? <Pill tone="gray">Unknown</Pill> : r.options.withoutScholarship ? <Pill tone="green">Yes</Pill> : <Pill tone="gray">No</Pill>}</Td>
                              <Td>
                                {r.status === "check_official" || !r.scholarship.available ? <span className="text-slate-400">-</span> : r.options.withScholarship ? <Pill tone="green">{r.scholarship.percent ? `Yes, ${r.scholarship.percent}%` : "Yes"}</Pill> : <Pill tone="yellow">{r.scholarship.needsTest ? "Needs test score" : r.scholarship.needsCheck ? "Check on site" : "Not qualified"}</Pill>}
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
                  {rows.length > (shown[status] ?? SHOW_STEP) && (
                    <SheetButton className="mt-2" onClick={() => setShown((now) => ({ ...now, [status]: (now[status] ?? SHOW_STEP) + SHOW_STEP }))}>
                      Show more ({rows.length - (shown[status] ?? SHOW_STEP)} left)
                    </SheetButton>
                  )}
                </div>
              );
            })
          )}
          <p className="text-xs text-slate-500">This is an estimate from the list kept here. The university makes the final decision, so always check the official site.</p>
        </>
      )}

      {printing && results && createPortal(<PrintReport student={asked} request={lastRequest} sections={SECTIONS} results={results} />, document.body)}
    </>
  );
}
