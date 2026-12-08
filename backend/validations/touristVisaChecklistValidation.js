/**
 * What the admin checklist routes accept. Every object is strict: a field that is not named here (role, key of a new
 * visa type's owner, questionId, system ...) refuses the whole request. Rules that need the stored data are in the service.
 */

const { z } = require("zod");
const { FILE_TYPES, REQUIRED_VALUES, PRESET_NAMES } = require("../shared/tourist-visa/checklist");
const countries = require("../shared/tourist-visa/countries.json");
const { CHECKLIST_LIMITS: MAX } = require("../config/touristVisaChecklists");

const COUNTRY_CODES = new Set(countries.map((country) => country.code));

// Plain text on one line: no angle brackets, control characters, line separators or direction overrides.
const NOT_PLAIN = /[<>\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;
const plain = (max) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters`)
    .refine((value) => !NOT_PLAIN.test(value), "Plain text only: no < or >, line breaks or control characters");
const requiredPlain = (max) => plain(max).refine((value) => value.length > 0, "Required");

const key = z.string().regex(/^[a-z]+$/, "Lower-case letters only").max(MAX.keyLength);
const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "Not a valid id");
const countryCode = z.string().refine((value) => COUNTRY_CODES.has(value), "Not a known country code");
const revision = z.number().int().min(1);

const unique = (values) => new Set(values).size === values.length;
const presets = z.array(z.enum(PRESET_NAMES)).refine(unique, "The same condition twice");

const group = z.strictObject({ key, label: requiredPlain(MAX.groupLabel) });

const item = z.strictObject({
  key: key.optional(), // left out for a new item: the server makes it
  label: requiredPlain(MAX.label),
  help: plain(MAX.help),
  required: z.enum(REQUIRED_VALUES),
  showWhen: presets,
  requiredWhen: presets,
  expiryNotice: z.strictObject({ on: z.boolean(), text: plain(MAX.expiryText) }),
  fileTypes: z.array(z.enum(FILE_TYPES)).min(1, "Choose at least one file type").refine(unique, "The same file type twice"),
  maxFiles: z.number().int().min(1).max(MAX.maxFiles),
  group: key.nullable(),
  archived: z.boolean(),
});

const noInput = z.strictObject({}).optional();
const idParams = z.object({ id: objectId });

const createVisaTypeSchema = z.object({
  body: z.strictObject({ key, label: requiredPlain(MAX.visaTypeLabel), order: z.number().int().min(0).max(1000).optional() }),
});

const updateVisaTypeSchema = z.object({
  params: z.object({ key }),
  body: z
    .strictObject({
      label: requiredPlain(MAX.visaTypeLabel).optional(),
      order: z.number().int().min(0).max(1000).optional(),
      archived: z.boolean().optional(),
    })
    .refine((body) => Object.keys(body).length > 0, "Nothing to change"),
});

const checklistIdSchema = z.object({ params: idParams });
const createChecklistSchema = z.object({ body: z.strictObject({ countryCode, visaTypeKey: key }) });
const duplicateChecklistSchema = z.object({ params: idParams, body: z.strictObject({ countryCode, visaTypeKey: key }) });
const saveDraftSchema = z.object({
  params: idParams,
  body: z.strictObject({
    revision,
    groups: z.array(group).max(MAX.groups),
    items: z.array(item).max(MAX.totalItems),
  }),
});
// Publish, unpublish, archive and restore: only the revision the caller is looking at.
const revisionSchema = z.object({ params: idParams, body: z.strictObject({ revision }) });
// The seed takes no fields at all.
const seedSchema = z.object({ body: noInput });
const versionSchema = z.object({
  params: z.object({ id: objectId, version: z.string().regex(/^[1-9]\d{0,5}$/, "Not a version number") }),
});

module.exports = {
  createVisaTypeSchema,
  updateVisaTypeSchema,
  checklistIdSchema,
  createChecklistSchema,
  duplicateChecklistSchema,
  saveDraftSchema,
  revisionSchema,
  seedSchema,
  versionSchema,
};
