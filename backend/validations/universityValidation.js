const { z } = require("zod");

const emptyToNull = (value) => (value === "" || value === null || value === undefined ? null : typeof value === "string" ? Number(value.trim()) : value);
const mark = z.preprocess(emptyToNull, z.number().min(0).max(100000).nullable());
const percent = z.preprocess(emptyToNull, z.number().min(0).max(100).nullable());

// A list may arrive as an array or as one text with ";" or new lines between items (a spreadsheet cell).
const list = z.preprocess(
  (value) => (typeof value === "string" ? value.split(/[;\n]/) : value),
  z.array(z.string().trim()).transform((items) => items.filter(Boolean)).pipe(z.array(z.string().max(300)).max(60)),
);

const text = (max = 500) => z.string().trim().max(max);

// A link must be empty or an http(s) address. Anything else (javascript:, data:, ...) is refused, so a stored link can never run code when it is clicked.
const link = z
  .string()
  .trim()
  .max(300)
  .refine((value) => {
    if (value === "") return true;
    try {
      const protocol = new URL(value).protocol;
      return protocol === "https:" || protocol === "http:";
    } catch {
      return false;
    }
  }, "Links must start with http:// or https://");
const flag = z.preprocess((value) => (typeof value === "string" ? ["true", "yes", "1", "y"].includes(value.trim().toLowerCase()) : value), z.boolean());

// The highest score each English test can give, so a typing mistake (IELTS 65 for 6.5) is refused.
const TEST_MAX = { ielts: 9, toefl: 120, pte: 90, duolingo: 160, oxford: 170 };
const upTo = (max, label) => z.preprocess(emptyToNull, z.number().min(0).max(max, `${label} cannot be more than ${max}`).nullable());
const LEVELS = ["Bachelor", "Master", "PhD"];
const levelName = (value) => LEVELS.find((level) => level.toLowerCase() === value.toLowerCase()) || value;
const levels = list.pipe(z.array(z.string().transform(levelName).pipe(z.enum(LEVELS, "Level must be Bachelor, Master or PhD"))));

// No defaults here on purpose: the model supplies them for new entries, and a field that was not sent is left as it is.
const shape = {
  name: z.string().trim().min(1, "University name is required").max(200),
  country: z.string().trim().min(1, "Country is required").max(100),
  city: text(100),
  website: link,
  applyUrl: link,
  fields: list,
  levels,
  programs: list,
  minFscPercent: percent,
  minAlevelPercent: percent,
  minCgpaMaster: upTo(4, "CGPA"),
  minCgpaPhd: upTo(4, "CGPA"),
  foundationRequired: flag,
  minIelts: upTo(TEST_MAX.ielts, "IELTS"),
  minToefl: upTo(TEST_MAX.toefl, "TOEFL"),
  minPte: upTo(TEST_MAX.pte, "PTE"),
  minDuolingo: upTo(TEST_MAX.duolingo, "Duolingo"),
  minOxford: upTo(TEST_MAX.oxford, "Oxford test"),
  intakes: list,
  maxStudyGap: upTo(50, "Study gap"),
  tuitionUsd: mark,
  tuitionPerYear: text(100),
  scholarshipAvailable: flag,
  scholarshipName: text(200),
  scholarshipPercent: percent,
  scholarshipMinFscPercent: percent,
  scholarshipMinIelts: upTo(TEST_MAX.ielts, "IELTS"),
  scholarshipMinToefl: upTo(TEST_MAX.toefl, "TOEFL"),
  scholarshipMinPte: upTo(TEST_MAX.pte, "PTE"),
  scholarshipDetails: text(1000),
  scholarshipUrl: link,
  applyDeadline: text(100),
  applyDocuments: list,
  applySteps: list,
  notes: text(1000),
  needsVerification: flag,
  requirementsUnknown: flag,
  isActive: flag,
};
const optionalShape = Object.fromEntries(Object.entries(shape).map(([key, schema]) => [key, key === "name" || key === "country" ? schema : schema.optional()]));

const createUniversitySchema = z.object({ body: z.object(optionalShape) });
const updateUniversitySchema = z.object({ body: z.object(optionalShape).partial() });

// An empty spreadsheet cell means "leave it as it is", not "clear it".
const importRow = z.preprocess(
  (row) => (row && typeof row === "object" ? Object.fromEntries(Object.entries(row).filter(([, value]) => !(typeof value === "string" && value.trim() === ""))) : row),
  z.object(optionalShape),
);
const importUniversitiesSchema = z.object({
  body: z.object({ rows: z.array(importRow).min(1, "No rows to import").max(200, "Import 200 rows at a time"), dryRun: z.boolean().optional() }),
});

const studentScore = (key, label) => upTo(TEST_MAX[key], label).optional();
const optionalNumber = (max, label) => upTo(max, label).optional();
const matchSchema = z.object({
  body: z
    .object({
      level: z.enum(LEVELS).optional().default("Bachelor"),
      qualification: z.enum(["fsc", "alevel"]).optional().default("fsc"),
      fscPercent: z.preprocess(emptyToNull, z.number().min(0, "Percentage must be 0 to 100").max(100, "Percentage must be 0 to 100").nullable()).optional(),
      cgpa: optionalNumber(4, "CGPA"),
      tests: z
        .object({ ielts: studentScore("ielts", "IELTS"), toefl: studentScore("toefl", "TOEFL"), pte: studentScore("pte", "PTE"), duolingo: studentScore("duolingo", "Duolingo"), oxford: studentScore("oxford", "Oxford test") })
        .partial()
        .optional()
        .default({}),
      country: z.string().trim().max(100).optional().default(""),
      field: z.string().trim().max(100).optional().default(""),
      program: z.string().trim().max(100).optional().default(""),
      intake: z.string().trim().max(50).optional().default(""),
      budgetUsd: optionalNumber(1000000, "Budget"),
      studyGap: optionalNumber(50, "Study gap"),
      includeNotEligible: z.boolean().optional().default(false),
      includeUnknown: z.boolean().optional().default(false),
    })
    .refine((body) => (body.level === "Bachelor" ? body.fscPercent != null : body.cgpa != null), "Enter the percentage (Bachelor) or the CGPA (Master, PhD)"),
});

const bulkSchema = z.object({
  body: z.object({ ids: z.array(z.string().regex(/^[0-9a-fA-F]{24}$/)).min(1, "Select at least one university").max(1000), action: z.enum(["verify", "delete"]) }),
});

const saveSearchSchema = z.object({
  body: z.object({
    studentName: z.string().trim().min(1, "Enter the student's name").max(100),
    criteria: matchSchema.shape.body,
    eligibleCount: z.number().int().min(0),
  }),
});

module.exports = { createUniversitySchema, updateUniversitySchema, importUniversitiesSchema, matchSchema, bulkSchema, saveSearchSchema };
