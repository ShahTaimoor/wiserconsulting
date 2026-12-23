const { z } = require("zod");
const { ALLOWED_CURRENCIES } = require("../config/touristVisaRates");

// GBP is the base of the exchange rates, so it is not in their list.
const CURRENCIES = ["GBP", ...ALLOWED_CURRENCIES];

const emptyToNull = (value) => (value === "" || value === null || value === undefined ? null : typeof value === "string" ? Number(value.trim()) : value);
const mark = z.preprocess(emptyToNull, z.number().min(0).max(100000).nullable());
const percent = z.preprocess(emptyToNull, z.number().min(0).max(100).nullable());

// A list may arrive as an array or as one text with ";" or new lines between items (a spreadsheet cell).
const list = z.preprocess(
  (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === "string") return value.split(/[;\n]/);
    return [];
  },
  z.array(z.string().trim()).transform((items) => items.filter(Boolean)).pipe(z.array(z.string().max(300)).max(40)),
);

const text = (max = 500) => z.string().trim().max(max).optional().default("");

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
  }, "Links must start with http:// or https://")
  .optional()
  .default("");
const flag = z.preprocess((value) => (typeof value === "string" ? ["true", "yes", "1", "y"].includes(value.trim().toLowerCase()) : value), z.boolean());

const currencyCode = z.preprocess((value) => (typeof value === "string" ? value.trim().toUpperCase() : value), z.enum(["", ...CURRENCIES]));
const money = z.preprocess((value) => emptyToNull(typeof value === "string" ? value.replace(/,/g, "") : value), z.number().min(0).max(1e10).nullable());

const universityShape = {
  name: z.string().trim().min(1, "University name is required").max(200),
  country: z.string().trim().min(1, "Country is required").max(100),
  city: text(100),
  website: link,
  applyUrl: link,
  fields: list,
  minFscPercent: percent.optional().default(null),
  minIelts: mark.optional().default(null),
  minToefl: mark.optional().default(null),
  minPte: mark.optional().default(null),
  minDuolingo: mark.optional().default(null),
  minOxford: mark.optional().default(null),
  tuitionPerYear: text(100),
  tuitionAmount: money.optional().default(null),
  tuitionCurrency: currencyCode.optional().default(""),
  foundationRequired: flag.optional(),
  scholarshipAvailable: flag.optional().default(false),
  scholarshipName: text(200),
  scholarshipPercent: percent.optional().default(null),
  scholarshipMinFscPercent: percent.optional().default(null),
  scholarshipMinIelts: mark.optional().default(null),
  scholarshipDetails: text(1000),
  scholarshipUrl: link,
  applyDeadline: text(100),
  applyDocuments: list,
  applySteps: list,
  notes: text(1000),
  needsVerification: flag.optional().default(false),
  requirementsUnknown: flag.optional().default(false),
  isActive: flag.optional().default(true),
};

// An edit or an imported row changes only what was sent. `.partial()` is not enough: the defaults above would still be filled in and
// would wipe the stored values of every field that was left out. `required` keys are checked even when they are missing.
const onlySent = (required = []) =>
  z.any().transform((input, ctx) => {
    const sent = Object.keys(universityShape).filter((key) => required.includes(key) || (input && Object.prototype.hasOwnProperty.call(input, key)));
    const parsed = z.object(Object.fromEntries(sent.map((key) => [key, universityShape[key]]))).safeParse(input ?? {});
    if (parsed.success) return parsed.data;
    parsed.error.issues.forEach((issue) => ctx.addIssue({ code: "custom", path: issue.path, message: issue.message }));
    return z.NEVER;
  });

// An empty spreadsheet cell means "leave it as it is".
const dropBlank = (row) =>
  row && typeof row === "object" ? Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null && String(value).trim() !== "")) : row;

const idParams = z.object({ id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id") });
const page = z.coerce.number().int().min(1).max(100000).default(1);

const createUniversitySchema = z.object({ body: z.object(universityShape) });
const updateUniversitySchema = z.object({ params: idParams.optional(), body: onlySent() });
const removeUniversitySchema = z.object({ params: idParams });

const importUniversitiesSchema = z.object({
  body: z.object({
    rows: z.array(z.preprocess(dropBlank, onlySent(["name", "country"]))).min(1, "No rows to import").max(200, "Import 200 rows at a time"),
  }),
});

const listSchema = z.object({
  query: z.object({
    world: z.enum(["true", "false"]).default("false"),
    country: z.string().trim().max(100).default(""),
    q: z.string().trim().max(100).default(""),
    page,
  }),
});

const loadPartSchema = z.object({
  body: z.preprocess(
    (value) => value ?? {},
    z.object({ offset: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(1000).optional() }),
  ),
});

const testScore = z.preprocess(emptyToNull, z.number().min(0).max(1000).nullable().optional());
// The marks and budget of one student, used for a search and for the report. Nothing of it is stored.
const studentShape = {
    fscPercent: z.coerce.number().min(0, "FSc percentage must be 0 to 100").max(100, "FSc percentage must be 0 to 100"),
    tests: z
      .object({ ielts: testScore, toefl: testScore, pte: testScore, duolingo: testScore, oxford: testScore })
      .partial()
      .optional()
      .default({}),
    country: z.string().trim().max(100).optional().default(""),
    field: z.string().trim().max(100).optional().default(""),
    maxBudget: money.optional(),
    budgetCurrency: z.enum(CURRENCIES).default("PKR"),
};

const matchSchema = z.object({
  body: z.object({
    ...studentShape,
    includeNotEligible: z.boolean().optional().default(false),
    includeUnknown: z.boolean().optional().default(false),
    // to turn the page of one result group; without it the first page of every group is sent
    status: z.enum(["eligible", "needs_test", "close", "check_official", "not_eligible"]).optional(),
    page,
  }),
});

const reportSchema = z.object({
  body: z.object({
    ...studentShape,
    studentName: z.string().trim().max(100).optional().default(""),
    ids: z.array(z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id")).min(1, "Select a university").max(10, "Select at most 10 universities"),
  }),
});

module.exports = {
  createUniversitySchema,
  updateUniversitySchema,
  removeUniversitySchema,
  importUniversitiesSchema,
  matchSchema,
  reportSchema,
  listSchema,
  loadPartSchema,
};
