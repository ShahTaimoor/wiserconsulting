/**
 * The University Finder report: the universities an admin picked for one student, on the shared PDF page (utils/pdf/documentBuilder.js).
 * Pure: it is given the matching results and returns the file.
 */
const { DocumentBuilder } = require("./pdf/documentBuilder");
const { normalizePdfText, unsupportedIn } = require("./pdf/pdfText");
const { LETTER_PAGE, BRAND } = require("../config/touristVisaPdf");

const ESTIMATE = "This is an estimate. The university makes the final decision, so always check the official site.";

const STATUS = {
  eligible: "Can apply now",
  needs_test: "FSc is enough, an English test is needed",
  close: "Close, a little short",
  check_official: "Requirements not added yet: check the official site",
  not_eligible: "Cannot apply at present",
};

/** Characters the fonts cannot print would show as empty boxes, so they are left out. */
function printable(value) {
  const text = normalizePdfText(value);
  const missing = new Set(unsupportedIn(text, ["Sans", "SansBold"]));
  return missing.size ? [...text].filter((char) => !missing.has(char.codePointAt(0))).join("") : text;
}

function requirements(u) {
  if (u.requirementsUnknown) return "Not added yet";
  const parts = [["FSc", u.minFscPercent, "%"], ["IELTS", u.minIelts], ["TOEFL", u.minToefl], ["PTE", u.minPte], ["Duolingo", u.minDuolingo], ["Oxford", u.minOxford]]
    .filter(([, value]) => value)
    .map(([label, value, unit = ""]) => `${label} ${value}${unit}`);
  return parts.length ? parts.join(", ") : "No set requirement";
}

function scholarship(result) {
  const s = result.scholarship;
  if (result.status === "check_official") return "Not known";
  if (!s.available) return "No scholarship in our list";
  const name = `${s.name || "Scholarship"}${s.percent ? ` (${s.percent}% of tuition)` : ""}`;
  if (result.options.withScholarship) return `${name}: qualifies on these marks`;
  return `${name}: ${s.needsIelts ? `needs IELTS ${s.minIelts} to check` : "does not qualify on these marks"}`;
}

function tuition(result) {
  const u = result.university;
  const text = u.tuitionPerYear || (u.tuitionAmount ? `${u.tuitionCurrency} ${u.tuitionAmount.toLocaleString("en-US")}` : "");
  if (!text) return "Not added: check the official site";
  const { budget } = result;
  if (budget.amount === undefined) return `${text} per year`;
  return `${text} per year (about ${budget.currency} ${budget.amount.toLocaleString("en-US")}; ${budget.state === "within" ? "within" : "above"} the budget)`;
}

async function buildUniversityReport({ studentName, student, results }) {
  const name = printable(studentName);
  const pdf = new DocumentBuilder({ reference: "", applicantName: name || "University report", info: { Title: "University report" } });
  const width = pdf.geometry.contentWidth;
  const left = pdf.geometry.left;

  // A long value continues on the next page instead of running off this one.
  const write = (value, { font = "Sans", size = 10, color = BRAND.ink, gap = 3 } = {}) => {
    let rest = printable(value);
    while (rest) {
      pdf.ensureSpace(pdf.lineHeight({ font, size }) * 2);
      const { head, tail } = pdf.splitToFit(rest, pdf.remaining(), { font, size, width });
      pdf.y += pdf.text(head, left, pdf.y, { font, size, color, width });
      rest = tail;
      if (rest) pdf.newPage();
    }
    pdf.y += gap;
  };
  const row = (label, value) => value && write(`${label}: ${value}`);

  write("University report", { font: "SansBold", size: 20, color: BRAND.greenDeep, gap: 6 });
  if (name) write(`Student: ${name}`, { size: 11 });
  const tests = Object.entries(student.tests || {}).filter(([, value]) => value);
  write(`Marks: FSc ${student.fscPercent}%${tests.length ? `, ${tests.map(([key, value]) => `${key.toUpperCase()} ${value}`).join(", ")}` : ", no English test yet"}`);
  write(ESTIMATE, { size: 9, color: BRAND.muted, gap: 10 });

  results.forEach((result, index) => {
    const u = result.university;
    // Keep a heading together with its first lines.
    pdf.ensureSpace(90);
    pdf.rule(pdf.y, { color: BRAND.rule });
    pdf.y += 8;
    write(`${index + 1}. ${u.name}`, { font: "SansBold", size: 13, color: BRAND.greenDeep });
    write([u.city, u.country].filter(Boolean).join(", "), { size: 9, color: BRAND.muted });
    row("Result", STATUS[result.status]);
    if (result.reasons.length) row("Why", result.reasons.join("; "));
    if (result.foundationRequired) row("Note", "A foundation year (or similar) is needed before the degree.");
    row("Requirements", requirements(u));
    row("Without scholarship", result.options.withoutScholarship ? "Can apply" : "Not possible yet");
    row("With scholarship", scholarship(result));
    row("Scholarship details", result.scholarship.details);
    row("Scholarship page", result.scholarship.url);
    row("Tuition", tuition(result));
    row("Deadline", u.applyDeadline);
    row("Documents", (u.applyDocuments || []).join("; "));
    (u.applySteps || []).forEach((step, i) => write(`${i === 0 ? "Steps: " : ""}${i + 1}. ${step}`, { gap: 1 }));
    row("Website", u.website);
    row("Apply", u.applyUrl && u.applyUrl !== u.website ? u.applyUrl : "");
    row("Notes", u.notes);
    if (u.needsVerification) write("These details are not yet verified on the official site.", { size: 9, color: BRAND.accentDeep });
    pdf.y += 6;
  });

  return pdf.finish();
}

module.exports = { buildUniversityReport };
