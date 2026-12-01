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

function matchesFilters(university, { country, field, program: wantedProgram }) {
  if (country && !sameText(university.country, country)) return false;
  const program = String(wantedProgram || "").trim().toLowerCase();
  // A university whose courses are not added yet stays in the results.
  if (program && (university.programs || []).length > 0 && !containsText(university.programs, program)) return false;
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

const containsText = (list, wanted) => list.some((item) => String(item).toLowerCase().includes(wanted));

function offersLevel(university, level) {
  const offered = university.levels || [];
  return offered.length === 0 ? level === "Bachelor" : offered.includes(level);
}

/** The marks requirement that fits what the student has: FSc or A-Level percentage, or a CGPA for Master and PhD. */
function checkMarks(university, student) {
  const level = student.level || "Bachelor";
  if (level === "Bachelor") {
    const alevel = student.qualification === "alevel";
    const required = alevel ? university.minAlevelPercent : university.minFscPercent;
    const label = alevel ? "A-Level" : "FSc";
    const percent = Number(student.fscPercent);
    // An FSc requirement says nothing about A-Levels, so that is "unknown", never "passed".
    if (!has(required)) return { required: null, ok: !alevel || !has(university.minFscPercent), unknown: alevel && has(university.minFscPercent), gap: 0, label };
    const gap = Math.max(0, required - percent);
    return { required, ok: gap === 0, gap, label, close: gap <= 5, reason: `${label} ${required}% needed, student has ${percent}%` };
  }
  const required = level === "PhD" ? university.minCgpaPhd : university.minCgpaMaster;
  const cgpa = Number(student.cgpa);
  if (!has(required)) return { required: null, ok: false, unknown: true, gap: 0, label: "CGPA" };
  const gap = Math.max(0, required - cgpa);
  return { required, ok: gap === 0, gap, label: "CGPA", close: gap <= 0.3, reason: `CGPA ${required} needed, student has ${cgpa}` };
}

/** Budget, intake and study gap. A limit the university has not given is never held against the student. */
function checkLimits(university, student) {
  const reasons = [];
  const notes = [];
  if (has(student.budgetUsd)) {
    if (!has(university.tuitionUsd)) notes.push("Tuition is not added, so the budget could not be checked");
    else if (university.tuitionUsd > student.budgetUsd) reasons.push(`Tuition USD ${university.tuitionUsd} is above the budget of USD ${student.budgetUsd}`);
  }
  if (student.intake) {
    const intakes = (university.intakes || []).map((item) => String(item).toLowerCase());
    if (intakes.length === 0) notes.push("Intakes are not added yet");
    else if (!containsText(intakes, String(student.intake).trim().toLowerCase())) reasons.push(`No ${student.intake} intake`);
  }
  // 0 years is a real limit ("no gap accepted"), so it is compared as it is.
  if (typeof university.maxStudyGap === "number" && has(student.studyGap) && student.studyGap > university.maxStudyGap) {
    reasons.push(`Accepts a study gap of up to ${university.maxStudyGap} years`);
  }
  return { reasons, notes };
}

const needsFoundation = (university, student) =>
  (student.level || "Bachelor") === "Bachelor" && student.qualification !== "alevel" && (university.foundationRequired || /needs a foundation year/i.test(university.notes || ""));

const SCHOLARSHIP_TESTS = [
  ["ielts", "scholarshipMinIelts"],
  ["toefl", "scholarshipMinToefl"],
  ["pte", "scholarshipMinPte"],
];

function checkScholarship(university, student) {
  const scores = student.tests || {};
  const bachelorFsc = (student.level || "Bachelor") === "Bachelor" && student.qualification !== "alevel";
  if (!university.scholarshipAvailable) return { available: false, qualifies: false };
  const base = {
    available: true,
    name: university.scholarshipName || "",
    percent: has(university.scholarshipPercent) ? university.scholarshipPercent : null,
    details: university.scholarshipDetails || "",
    url: university.scholarshipUrl || "",
  };
  let qualifies = true;
  let needsCheck = false;
  if (has(university.scholarshipMinFscPercent)) {
    if (!bachelorFsc) needsCheck = true;
    else if (Number(student.fscPercent) < university.scholarshipMinFscPercent) qualifies = false;
  }
  // Any one of the tests the scholarship names is enough.
  const wanted = SCHOLARSHIP_TESTS.filter(([, field]) => has(university[field]));
  let needsTest = false;
  if (wanted.length > 0) {
    const given = wanted.filter(([key]) => has(scores[key]));
    if (given.length === 0) needsTest = true;
    else if (!given.some(([key, field]) => scores[key] >= university[field])) qualifies = false;
  }
  return {
    ...base,
    minFscPercent: has(university.scholarshipMinFscPercent) ? university.scholarshipMinFscPercent : null,
    minIelts: has(university.scholarshipMinIelts) ? university.scholarshipMinIelts : null,
    tests: wanted.map(([key, field]) => `${TESTS[key][1]} ${university[field]}`),
    qualifies: qualifies && !needsTest && !needsCheck,
    needsTest: qualifies && needsTest,
    needsCheck: qualifies && needsCheck,
  };
}

/** One university against one student. */
function evaluate(university, student) {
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
  const marks = checkMarks(university, student);
  const english = checkEnglish(university, student.tests || {});
  const scholarship = checkScholarship(university, student);
  const limits = checkLimits(university, student);
  const nothingKnown = marks.required === null && english.state === "not_required";

  const reasons = [];
  if (!marks.ok && marks.reason) reasons.push(marks.reason);
  if (nothingKnown) reasons.push("No entry requirements are added yet");
  else if (marks.unknown) reasons.push(`No ${marks.label} requirement is added yet`);
  if (english.state === "missing") reasons.push(`English test needed: ${english.accepted.map((item) => `${item.test} ${item.required}`).join(" or ")}`);
  if (english.state === "failed") reasons.push(`English score is below ${english.accepted.map((item) => `${item.test} ${item.required}`).join(" / ")}`);
  reasons.push(...limits.reasons);

  const englishFixable = english.ok || english.close || english.state === "missing";
  let status;
  if (limits.reasons.length > 0) status = "not_eligible";
  else if (nothingKnown || marks.unknown) status = "incomplete";
  else if (marks.ok && english.ok) status = needsFoundation(university, student) ? "foundation" : "eligible";
  else if (marks.ok && english.state === "missing") status = "needs_test";
  else if ((marks.ok || marks.close) && englishFixable) status = "close";
  else status = "not_eligible";
  if (status === "foundation") reasons.push("A foundation year is usually needed first");

  const canApply = status === "eligible" || status === "foundation";
  return {
    university,
    status,
    reasons,
    notes: limits.notes,
    fsc: { required: marks.required, ok: marks.ok, gap: marks.gap },
    english,
    scholarship,
    // the two ways the student can go ahead
    options: {
      withoutScholarship: canApply,
      withScholarship: canApply && scholarship.available && scholarship.qualifies,
    },
  };
}

const ORDER = { eligible: 0, foundation: 1, needs_test: 2, close: 3, incomplete: 4, check_official: 5, not_eligible: 6 };

/** The universities that suit the student, best first. `includeNotEligible` also returns the ones they cannot apply to. */
function matchUniversities(universities, student, { includeNotEligible = false, includeUnknown = false } = {}) {
  const results = universities
    .filter((university) => university.isActive !== false && matchesFilters(university, student))
    // A world-list entry says nothing about levels, so it is not dropped for them.
    .filter((university) => university.requirementsUnknown || offersLevel(university, student.level || "Bachelor"))
    .map((university) => evaluate(university, student))
    .filter((result) => (result.status === "check_official" ? includeUnknown : includeNotEligible || result.status !== "not_eligible"));

  results.sort((a, b) => {
    if (ORDER[a.status] !== ORDER[b.status]) return ORDER[a.status] - ORDER[b.status];
    if (a.options.withScholarship !== b.options.withScholarship) return a.options.withScholarship ? -1 : 1;
    return String(a.university.name).localeCompare(String(b.university.name));
  });
  return results;
}

module.exports = { TESTS, evaluate, matchUniversities, matchesFilters };
