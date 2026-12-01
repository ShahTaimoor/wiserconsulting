import type { MatchRequest, MatchResult, MatchStatus } from "@/services/universityService";

/** The result of one search as a plain page for printing or saving as PDF. It is the only thing on paper. */
export function PrintReport({ student, request, sections, results }: { student: string; request: MatchRequest | null; sections: { status: MatchStatus; title: string }[]; results: MatchResult[] }) {
  const marks = !request
    ? ""
    : [
        request.level,
        request.cgpa != null ? `CGPA ${request.cgpa}` : `${request.qualification === "alevel" ? "A-Level" : "FSc"} ${request.fscPercent}%`,
        ...Object.entries(request.tests).map(([test, score]) => `${test.toUpperCase()} ${score}`),
      ].join(" · ");

  return (
    <div id="print-report" className="hidden p-4 text-black print:block">
      <style>{"@media print { body > *:not(#print-report) { display: none !important; } }"}</style>
      <h1 className="text-xl font-bold">University options{student ? ` for ${student}` : ""}</h1>
      <p className="text-sm">
        {marks} · {new Date().toLocaleDateString("en-GB")}
      </p>
      {sections.map(({ status, title }) => {
        const rows = results.filter((r) => r.status === status);
        if (rows.length === 0) return null;
        return (
          <section key={status} className="mt-4">
            <h2 className="text-sm font-bold">
              {title} ({rows.length})
            </h2>
            <table className="mt-1 w-full border-collapse text-left text-xs">
              <tbody>
                {rows.map((r) => (
                  <tr key={r.university._id} className="break-inside-avoid border-b border-gray-300 align-top">
                    <td className="w-2/5 py-1 pr-2">{r.university.name}</td>
                    <td className="py-1 pr-2">{r.university.country}</td>
                    <td className="py-1 pr-2">{r.university.tuitionPerYear}</td>
                    <td className="py-1">{r.options.withScholarship ? "Scholarship possible" : r.university.needsVerification ? "Not yet verified" : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
      <p className="mt-4 text-xs">This is an estimate. The university makes the final decision, so always check the official website.</p>
    </div>
  );
}
