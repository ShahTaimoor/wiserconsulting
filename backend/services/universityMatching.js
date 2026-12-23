/**
 * University Finder: pure matching, no database. Given a student's marks and a list of universities it says, for each one,
 * whether the student can apply, with or without a scholarship, and why not when they cannot.
 */

// test key -> [university field, label]
const TESTS = {
  ielts: ["minIelts", "IELTS"],
  toefl: ["minToefl", "TOEFL"],
  pte: ["minPte", "PTE"],
  duolingo: ["minDuolingo", "Duolingo"],
  oxford: ["minOxford", "Oxford"],
};

const has = (value) => typeof value === "number" && Number.isFinite(value) && value > 0;
const sameText = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

/** A shortfall small enough that a retake or a little more work could fix it. */
function isClose(testKey, gap, required) {
  if (testKey === "ielts") return gap <= 0.5;
  return gap <= required * 0.1;
}

function matchesFilters(university, { country, field }) {
  if (country && !sameText(university.country, country)) return false;
  if (field) {
    const wanted = String(field).trim().toLowerCase();
    const offered = (university.fields || []).map((item) => String(item).toLowerCase());
    if (offered.length > 0 && !offered.some((item) => item.includes(wanted) || wanted.includes(item))) return false;
  }
  return true;
}

function checkFsc(university, fscPercent) {
  const required = university.minFscPercent;
  if (!has(required)) return { required: null, ok: true, gap: 0 };
  const gap = Math.max(0, required - fscPercent);
  return { required, ok: gap === 0, gap };
}

function checkEnglish(university, scores) {
  const wanted = Object.keys(TESTS).filter((key) => has(university[TESTS[key][0]]));
  if (wanted.length === 0) return { state: "not_required", ok: true, accepted: [], close: false };

  const accepted = wanted.map((key) => ({ test: TESTS[key][1], key, required: university[TESTS[key][0]] }));
  const given = accepted.filter((item) => has(scores[item.key]));
  if (given.length === 0) return { state: "missing", ok: false, accepted, close: false };

  const passed = given.find((item) => scores[item.key] >= item.required);
  if (passed) return { state: "passed", ok: true, accepted, via: passed.test, close: false };

  const close = given.some((item) => isClose(item.key, item.required - scores[item.key], item.required));
  return { state: "failed", ok: false, accepted, close };
}

function checkScholarship(university, fscPercent, scores) {
  if (!university.scholarshipAvailable) return { available: false, qualifies: false };
  const base = {
    available: true,
    name: university.scholarshipName || "",
    percent: has(university.scholarshipPercent) ? university.scholarshipPercent : null,
    details: university.scholarshipDetails || "",
    url: university.scholarshipUrl || "",
  };
  let qualifies = true;
  let unknown = false;
  if (has(university.scholarshipMinFscPercent) && fscPercent < university.scholarshipMinFscPercent) qualifies = false;
  if (has(university.scholarshipMinIelts)) {
    if (!has(scores.ielts)) unknown = true;
    else if (scores.ielts < university.scholarshipMinIelts) qualifies = false;
  }
  return {
    ...base,
    minFscPercent: has(university.scholarshipMinFscPercent) ? university.scholarshipMinFscPercent : null,
    minIelts: has(university.scholarshipMinIelts) ? university.scholarshipMinIelts : null,
    qualifies: qualifies && !unknown,
    needsIelts: qualifies && unknown,
  };
}

/** An entry that was never marked is read from its notes (the starter list says it there). */
function needsFoundation(university) {
  if (typeof university.foundationRequired === "boolean") return university.foundationRequired;
  return /foundation year|studienkolleg/i.test(university.notes || "");
}

/** The yearly tuition as { amount, currency }: the number fields, or a text of exactly the form "GBP 18,000". */
function tuitionOf(university) {
  if (has(university.tuitionAmount) && university.tuitionCurrency) return { amount: university.tuitionAmount, currency: university.tuitionCurrency };
  const found = /^\s*([A-Z]{3})\s*(\d[\d,]*)\s*$/.exec(university.tuitionPerYear || "");
  return found ? { amount: Number(found[2].replace(/,/g, "")), currency: found[1] } : null;
}

/** Tuition against the budget. `rates` is units of each currency per 1 GBP; the same currency needs none. */
function checkBudget(university, { maxBudget, budgetCurrency }, rates) {
  if (!has(maxBudget)) return { state: "not_asked" };
  const tuition = tuitionOf(university);
  if (!tuition) return { state: "unknown" };
  let amount = tuition.amount;
  if (tuition.currency !== budgetCurrency) {
    const per = (code) => (code === "GBP" ? 1 : rates && rates[code]);
    if (!per(tuition.currency) || !per(budgetCurrency)) return { state: "unknown" };
    amount = (tuition.amount / per(tuition.currency)) * per(budgetCurrency);
  }
  return { state: amount <= maxBudget ? "within" : "over", amount: Math.round(amount), currency: budgetCurrency };
}

/** One university against one student. */
function evaluate(university, student, rates) {
  return { ...evaluateMarks(university, student), foundationRequired: needsFoundation(university), budget: checkBudget(university, student, rates) };
}

function evaluateMarks(university, student) {
  if (university.requirementsUnknown) {
    // From the world list: nothing is known about the entry requirements, so nothing is claimed.
    return {
      university,
      status: "check_official",
      reasons: ["Requirements are not added yet. Check the official website."],
      fsc: { required: null, ok: false, gap: 0 },
      english: { state: "unknown", ok: false, accepted: [], close: false },
      scholarship: { available: false, qualifies: false },
      options: { withoutScholarship: false, withScholarship: false },
    };
  }
  const fscPercent = Number(student.fscPercent);
  const scores = student.tests || {};
  const fsc = checkFsc(university, fscPercent);
  const english = checkEnglish(university, scores);
  const scholarship = checkScholarship(university, fscPercent, scores);

  const reasons = [];
  if (!fsc.ok) reasons.push(`FSc ${fsc.required}% needed, student has ${fscPercent}%`);
  if (english.state === "missing") reasons.push(`English test needed: ${english.accepted.map((item) => `${item.test} ${item.required}`).join(" or ")}`);
  if (english.state === "failed") reasons.push(`English score is below ${english.accepted.map((item) => `${item.test} ${item.required}`).join(" / ")}`);

  let status;
  if (fsc.ok && english.ok) status = "eligible";
  else if (fsc.ok && english.state === "missing") status = "needs_test";
  else if (fsc.gap <= 5 && (english.ok || english.close || english.state === "missing")) status = "close";
  else status = "not_eligible";

  const canApply = status === "eligible";
  return {
    university,
    status,
    reasons,
    fsc,
    english,
    scholarship,
    // the two ways the student can go ahead
    options: {
      withoutScholarship: canApply,
      withScholarship: canApply && scholarship.available && scholarship.qualifies,
    },
  };
}

const ORDER = { eligible: 0, needs_test: 1, close: 2, check_official: 3, not_eligible: 4 };

/** The universities that suit the student, best first. `includeNotEligible` also returns the ones they cannot apply to. */
function matchUniversities(universities, student, { includeNotEligible = false, includeUnknown = false, rates } = {}) {
  const results = universities
    .filter((university) => university.isActive !== false && matchesFilters(university, student))
    .map((university) => evaluate(university, student, rates))
    .filter((result) => result.budget.state !== "over")
    .filter((result) => (result.status === "check_official" ? includeUnknown : includeNotEligible || result.status !== "not_eligible"));

  results.sort((a, b) => {
    if (ORDER[a.status] !== ORDER[b.status]) return ORDER[a.status] - ORDER[b.status];
    if (a.options.withScholarship !== b.options.withScholarship) return a.options.withScholarship ? -1 : 1;
    // with a budget, the ones known to fit come before the ones whose tuition is not known
    const unknownA = a.budget.state === "unknown";
    if (unknownA !== (b.budget.state === "unknown")) return unknownA ? 1 : -1;
    return String(a.university.name).localeCompare(String(b.university.name));
  });
  return results;
}

const PAGE_SIZE = 50;

/**
 * Cuts the results into their groups, 50 rows each. With `status` only that group is returned, at the page asked for;
 * without it every group that has rows is returned at its first page. The counts are always for all results.
 */
function pageResults(results, { status, page = 1, size = PAGE_SIZE } = {}) {
  const counts = Object.fromEntries(Object.keys(ORDER).map((key) => [key, 0]));
  let withScholarship = 0;
  let tuitionUnknown = 0;
  for (const result of results) {
    counts[result.status] += 1;
    if (result.options.withScholarship) withScholarship += 1;
    if (result.budget?.state === "unknown") tuitionUnknown += 1;
  }
  const sections = {};
  for (const key of status ? [status] : Object.keys(ORDER)) {
    if (!status && counts[key] === 0) continue;
    const last = Math.max(1, Math.ceil(counts[key] / size));
    const current = status ? Math.min(Math.max(1, page), last) : 1;
    sections[key] = { page: current, rows: results.filter((result) => result.status === key).slice((current - 1) * size, current * size) };
  }
  return { total: results.length, counts, withScholarship, tuitionUnknown, pageSize: size, sections };
}

module.exports = { TESTS, PAGE_SIZE, tuitionOf, evaluate, matchUniversities, matchesFilters, pageResults };
