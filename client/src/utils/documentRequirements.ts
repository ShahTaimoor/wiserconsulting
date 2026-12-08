/**
 * Document Requirements (admin): the pure rules behind the pages. No React and no network, so they are unit tested with
 * `node --test`. The server enforces every rule again; here they decide what the page offers.
 */

import { checklistFromConfig, FILE_TYPES, SYSTEM_SLOTS } from "../shared/tourist-visa/checklist.js";
import { config } from "../shared/tourist-visa/engine.js";
import type { ChecklistFileType, ChecklistGroup, ChecklistItem, ChecklistPreset, ChecklistRequired } from "../shared/tourist-visa/checklist.js";

export type ChecklistState = "draft" | "published" | "archived";

/** The same limits as the server's (backend/config/touristVisaChecklists.js). */
export const LIMITS = Object.freeze({
  label: 150,
  help: 600,
  expiryText: 300,
  groupLabel: 80,
  visaTypeLabel: 60,
  keyLength: 30,
  activeItems: 40,
  totalItems: 100,
  groups: 10,
  maxFiles: 10,
});

export const FILE_TYPE_CHOICES: ReadonlyArray<ChecklistFileType> = FILE_TYPES;

/** The document slots of today's form: the server never removes them (they can be archived). */
export const FORM_SLOTS: ReadonlySet<string> = new Set(checklistFromConfig(config).items.map((item) => item.key));

// ------------------------------------------------------------------ the draft as the editor holds it

/** One item on the page. `uid` identifies the card; `key` is missing until the server has made one. */
export interface EditorItem {
  uid: string;
  key?: string;
  label: string;
  help: string;
  required: ChecklistRequired;
  showWhen: ChecklistPreset[];
  requiredWhen: ChecklistPreset[];
  expiryNotice: { on: boolean; text: string };
  fileTypes: ChecklistFileType[];
  maxFiles: number;
  group: string | null;
  archived: boolean;
  system: boolean;
}

export interface EditorDraft {
  groups: ChecklistGroup[];
  items: EditorItem[];
}

export interface Section {
  /** null = the items that are in no group. */
  group: ChecklistGroup | null;
  items: EditorItem[];
}

/** The page's order: each group in turn, then the items in no group. */
export function sectionsOf(draft: EditorDraft): Section[] {
  const known = new Set(draft.groups.map((group) => group.key));
  const sections: Section[] = draft.groups.map((group) => ({ group, items: draft.items.filter((item) => item.group === group.key) }));
  sections.push({ group: null, items: draft.items.filter((item) => item.group === null || !known.has(item.group)) });
  return sections;
}

/** The items in the order they are shown, which is the order that is saved. */
const inPageOrder = (draft: EditorDraft): EditorDraft => ({ ...draft, items: sectionsOf(draft).flatMap((section) => section.items) });

export function toEditorDraft(stored: { groups: ChecklistGroup[]; items: ChecklistItem[] }): EditorDraft {
  const items = [...stored.items]
    .sort((a, b) => a.order - b.order)
    .map((item) => ({
      uid: item.key,
      key: item.key,
      label: item.label,
      help: item.help ?? "",
      required: item.required,
      showWhen: [...(item.showWhen ?? [])],
      requiredWhen: [...(item.requiredWhen ?? [])],
      expiryNotice: { on: Boolean(item.expiryNotice?.on), text: item.expiryNotice?.text ?? "" },
      fileTypes: [...item.fileTypes],
      maxFiles: item.maxFiles,
      group: item.group ?? null,
      archived: Boolean(item.archived),
      system: Boolean(item.system),
    }));
  return inPageOrder({ groups: stored.groups.map(({ key, label }) => ({ key, label })), items });
}

/** The body of "save draft": only what an administrator chooses, in the order shown. The server refuses any other field. */
export function buildSavePayload(revision: number, draft: EditorDraft) {
  const ordered = inPageOrder(draft);
  return {
    revision,
    groups: ordered.groups.map(({ key, label }) => ({ key, label })),
    items: ordered.items.map((item) => ({
      ...(item.key ? { key: item.key } : {}),
      label: item.label,
      help: item.help,
      required: item.required,
      showWhen: item.showWhen,
      requiredWhen: item.requiredWhen,
      expiryNotice: { on: item.expiryNotice.on, text: item.expiryNotice.text },
      fileTypes: FILE_TYPE_CHOICES.filter((type) => item.fileTypes.includes(type)),
      maxFiles: item.maxFiles,
      group: item.group,
      archived: item.archived,
    })),
  };
}

export type SavePayload = ReturnType<typeof buildSavePayload>;

export const sameDraft = (a: EditorDraft, b: EditorDraft): boolean => JSON.stringify(buildSavePayload(0, a)) === JSON.stringify(buildSavePayload(0, b));

// ------------------------------------------------------------------ editing

export const updateItem = (draft: EditorDraft, uid: string, change: Partial<EditorItem>): EditorDraft => ({
  ...draft,
  items: draft.items.map((item) => (item.uid === uid ? { ...item, ...change } : item)),
});

const swap = <T>(list: T[], a: number, b: number): T[] => {
  const next = [...list];
  [next[a], next[b]] = [next[b], next[a]];
  return next;
};

/** The neighbour a move would change places with: the one above (-1) or below (1) in the same section. */
function neighbour(draft: EditorDraft, uid: string, step: -1 | 1): EditorItem | undefined {
  const section = sectionsOf(draft).find((s) => s.items.some((item) => item.uid === uid));
  if (!section) return undefined;
  return section.items[section.items.findIndex((item) => item.uid === uid) + step];
}

export const canMove = (draft: EditorDraft, uid: string, step: -1 | 1): boolean => neighbour(draft, uid, step) !== undefined;

export function moveItem(draft: EditorDraft, uid: string, step: -1 | 1): EditorDraft {
  const other = neighbour(draft, uid, step);
  if (!other) return draft;
  const ordered = inPageOrder(draft);
  return { ...ordered, items: swap(ordered.items, ordered.items.findIndex((i) => i.uid === uid), ordered.items.findIndex((i) => i.uid === other.uid)) };
}

/** Puts an item into a group (or none), at the end of it. */
export function setItemGroup(draft: EditorDraft, uid: string, group: string | null): EditorDraft {
  const item = draft.items.find((i) => i.uid === uid);
  if (!item || item.group === group) return draft;
  return inPageOrder({ ...draft, items: [...draft.items.filter((i) => i.uid !== uid), { ...item, group }] });
}

export function moveGroup(draft: EditorDraft, key: string, step: -1 | 1): EditorDraft {
  const at = draft.groups.findIndex((group) => group.key === key);
  if (at === -1 || at + step < 0 || at + step >= draft.groups.length) return draft;
  return inPageOrder({ ...draft, groups: swap(draft.groups, at, at + step) });
}

export const canAddItem = (draft: EditorDraft): boolean =>
  draft.items.length < LIMITS.totalItems && draft.items.filter((item) => !item.archived).length < LIMITS.activeItems;

export function addItem(draft: EditorDraft, group: string | null): EditorDraft {
  if (!canAddItem(draft)) return draft;
  const used = draft.items.map((item) => Number(/^new-(\d+)$/.exec(item.uid)?.[1] ?? 0));
  const item: EditorItem = {
    uid: `new-${Math.max(0, ...used) + 1}`,
    label: "",
    help: "",
    required: "required",
    showWhen: [],
    requiredWhen: [],
    expiryNotice: { on: false, text: "" },
    fileTypes: [...FILE_TYPE_CHOICES],
    maxFiles: 1,
    group,
    archived: false,
    system: false,
  };
  return inPageOrder({ ...draft, items: [...draft.items, item] });
}

/** Only an item that has never been saved can be taken away again. A saved one is archived instead. */
export function removeNewItem(draft: EditorDraft, uid: string): EditorDraft {
  return { ...draft, items: draft.items.filter((item) => item.uid !== uid || Boolean(item.key)) };
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

/** `base` made unique with letters (keys may hold lower-case letters only). */
function uniqueKey(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 0; ; n += 1) {
    const suffix = (n >= 26 ? LETTERS[Math.floor(n / 26) - 1] : "") + LETTERS[n % 26];
    const candidate = base.slice(0, LIMITS.keyLength - suffix.length) + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

export function addGroup(draft: EditorDraft): EditorDraft {
  if (draft.groups.length >= LIMITS.groups) return draft;
  const key = uniqueKey("group", new Set(draft.groups.map((group) => group.key)));
  return { ...draft, groups: [...draft.groups, { key, label: "" }] };
}

export const renameGroup = (draft: EditorDraft, key: string, label: string): EditorDraft => ({
  ...draft,
  groups: draft.groups.map((group) => (group.key === key ? { ...group, label } : group)),
});

export const canRemoveGroup = (draft: EditorDraft, key: string): boolean => !draft.items.some((item) => item.group === key);

export const removeGroup = (draft: EditorDraft, key: string): EditorDraft =>
  canRemoveGroup(draft, key) ? { ...draft, groups: draft.groups.filter((group) => group.key !== key) } : draft;

// ------------------------------------------------------------------ what is locked

export interface ItemLocks {
  locked: boolean;
  /** Why, in words; empty when nothing is locked. */
  reason: string;
  /** Required / Optional cannot be changed. */
  requiredFixed: boolean;
  canArchive: boolean;
  canRemove: boolean;
  /** PDF stays ticked. */
  pdfFixed: boolean;
}

export function itemLocks(item: Pick<EditorItem, "key" | "system" | "required">): ItemLocks {
  const system = item.system || (item.key !== undefined && SYSTEM_SLOTS.includes(item.key));
  const ofTodaysForm = item.key !== undefined && FORM_SLOTS.has(item.key);
  let reason = "";
  if (system) reason = "The passport and bank statement items are always required. They cannot be removed or archived, and PDF stays allowed.";
  else if (ofTodaysForm) reason = "Part of today's UK form: it cannot be removed. It can be archived.";
  return {
    locked: system || ofTodaysForm,
    reason,
    // A conditional item stays as it is: this page cannot write conditions, so changing it would lose the condition for good.
    requiredFixed: system || item.required === "when",
    canArchive: !system,
    canRemove: item.key === undefined,
    pdfFixed: system,
  };
}

/** Whether this file type's box can be changed: never the last one left, and never PDF on the passport and bank statement. */
export function canToggleFileType(item: Pick<EditorItem, "key" | "system" | "required" | "fileTypes">, type: ChecklistFileType): boolean {
  const ticked = item.fileTypes.includes(type);
  if (ticked && type === "pdf" && itemLocks(item).pdfFixed) return false;
  return !(ticked && item.fileTypes.length === 1);
}

export function toggleFileType(item: Pick<EditorItem, "key" | "system" | "required" | "fileTypes">, type: ChecklistFileType): ChecklistFileType[] {
  if (!canToggleFileType(item, type)) return item.fileTypes;
  const next = item.fileTypes.includes(type) ? item.fileTypes.filter((t) => t !== type) : [...item.fileTypes, type];
  return FILE_TYPE_CHOICES.filter((t) => next.includes(t));
}

const CONDITION_WORDS: Record<ChecklistPreset, string> = {
  married: "married or in a civil partnership",
  has_children: "has children",
  employed: "employed",
  self_employed: "self-employed",
  someone_pays: "someone else is paying",
};

/** The conditions of an item in words (they are shown, not edited). */
export function conditionNotes(item: Pick<EditorItem, "showWhen" | "requiredWhen">): string[] {
  const words = (names: ChecklistPreset[]) => names.map((name) => CONDITION_WORDS[name] ?? name).join(" or ");
  const notes: string[] = [];
  if (item.showWhen.length) notes.push(`Asked for only when the applicant is: ${words(item.showWhen)}.`);
  if (item.requiredWhen.length) notes.push(`Required only when the applicant is: ${words(item.requiredWhen)}.`);
  return notes;
}

// ------------------------------------------------------------------ bands

export type BandTone = "required" | "optional" | "conditional" | "expiry" | "locked" | "draft" | "published" | "archived";

export interface BandSpec {
  text: string;
  tone: BandTone;
}

export function statusBand(state: ChecklistState): BandSpec {
  const text = { draft: "Draft", published: "Published", archived: "Archived" }[state];
  return { text, tone: state };
}

export function itemBands(item: Pick<EditorItem, "key" | "system" | "required" | "expiryNotice" | "archived">): BandSpec[] {
  const bands: BandSpec[] = [];
  if (item.required === "required") bands.push({ text: "Required", tone: "required" });
  else if (item.required === "optional") bands.push({ text: "Optional", tone: "optional" });
  else bands.push({ text: "Required in some cases", tone: "conditional" });
  if (item.expiryNotice.on) bands.push({ text: "Expiry check", tone: "expiry" });
  if (itemLocks(item).locked) bands.push({ text: "Locked", tone: "locked" });
  if (item.archived) bands.push({ text: "Archived", tone: "archived" });
  return bands;
}

// ------------------------------------------------------------------ the list page

export const UK = Object.freeze({ countryCode: "GB", visaTypeKey: "tourist" });

/** The seed button is offered while there is no UK tourist checklist (an archived one counts: it can be restored). */
export const needsUkSeed = (checklists: ReadonlyArray<{ countryCode: string; visaTypeKey: string }>): boolean =>
  !checklists.some((row) => row.countryCode === UK.countryCode && row.visaTypeKey === UK.visaTypeKey);

export const versionText = (publishedVersion: number | null): string => (publishedVersion ? `Version ${publishedVersion}` : "Not published yet");

const plain = (text: string) => text.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().trim();

/** Countries whose name holds the typed text, or whose code is it. Names that start with it come first. */
export function searchCountries<T extends { code: string; name: string }>(countries: ReadonlyArray<T>, query: string): T[] {
  const wanted = plain(query);
  if (!wanted) return [...countries];
  const rank = (country: T) => {
    const name = plain(country.name);
    if (country.code.toLowerCase() === wanted) return 0;
    if (name.startsWith(wanted)) return 1;
    return name.includes(wanted) ? 2 : -1;
  };
  return countries
    .map((country) => ({ country, score: rank(country) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.country);
}

/** The key of a new visa type, made from its label: lower-case letters, not one already used. */
export function visaTypeKeyFrom(label: string, existing: ReadonlyArray<string>): string {
  const letters = plain(label).replace(/[^a-z]/g, "").slice(0, LIMITS.keyLength);
  return uniqueKey(letters || "type", new Set(existing));
}

// ------------------------------------------------------------------ errors

export interface FailureInput {
  status: number;
  code?: string;
  message?: string;
  closed?: boolean;
  problems?: string[];
}

export interface Problem {
  kind: "closed" | "signedOut" | "conflict" | "error";
  text: string;
  details: string[];
}

/** Codes that mean the checklist is no longer as this page shows it. */
const STALE_CODES = new Set(["CHECKLIST_REVISION_CONFLICT", "CHECKLIST_ARCHIVED", "CHECKLIST_NOT_ARCHIVED", "CHECKLIST_NOT_PUBLISHED"]);

const FIELD_WORDS: Record<string, string> = {
  label: "name",
  help: "help text",
  expiryNotice: "expiry notice",
  fileTypes: "file types",
  maxFiles: "number of files",
  required: "required or optional",
  group: "group",
};

/** "body.items.2.label: Required" (a schema refusal) -> "Document 3 (“Name”), name: Required". Other text is kept. */
export function readableProblem(text: string, sent?: SavePayload): string {
  const match = /^body\.(items|groups)\.(\d+)(?:\.([A-Za-z]+))?[^:]*: (.*)$/.exec(text);
  if (!match) return text.replace(/^body\.[A-Za-z.0-9]*: /, "");
  const [, list, index, field, message] = match;
  const at = Number(index);
  const name = (list === "items" ? sent?.items[at]?.label : sent?.groups[at]?.label)?.trim();
  const what = `${list === "items" ? "Document" : "Group"} ${at + 1}${name ? ` (“${name}”)` : ""}`;
  return `${what}${field ? `, ${FIELD_WORDS[field] ?? field}` : ""}: ${message}`;
}

/** What to tell the administrator about a failed request. `sent` is the draft that was being saved, if any. */
export function describeFailure(failure: FailureInput, sent?: SavePayload): Problem {
  const { status, code, message = "" } = failure;
  const say = (kind: Problem["kind"], text: string, details: string[] = []): Problem => ({ kind, text, details });

  if (failure.closed) return say("closed", "This feature is switched off.");
  if (status === 401) return say("signedOut", "Your session has ended. Sign in again in another tab, then try once more.");
  if (code && STALE_CODES.has(code)) {
    const reason = code === "CHECKLIST_REVISION_CONFLICT" ? [] : [message].filter(Boolean);
    return say("conflict", "Someone else changed this checklist. Reload it to see the latest version.", reason);
  }
  if (status === 0) return say("error", "We couldn't reach the server. Check your internet connection and try again.");
  if (status === 403) return say("error", "You do not have permission to manage document requirements.");
  if (status === 413) return say("error", "This checklist is too large to save in one request. Shorten some help texts.");
  if (status === 429) return say("error", "Too many requests. Please wait a few minutes and try again.");
  if (status === 503) return say("error", "Checklist changes cannot be saved at the moment. This is a setup problem on our side.");
  if (status >= 500) return say("error", "Something went wrong on our side. Please try again in a moment.");

  // A refusal: the server's own reason, which is written in plain words.
  const all = (failure.problems ?? []).map((text) => readableProblem(text, sent));
  const text = code === "CHECKLIST_INVALID_REQUEST" ? "Some of the details are not accepted." : message || "The request was not accepted.";
  return say("error", text, all.filter((detail) => detail !== text));
}

// ------------------------------------------------------------------ history

const ACTION_WORDS: Record<string, string> = {
  create: "Created",
  seed: "Created from today's UK form",
  save: "Draft saved",
  publish: "Published",
  unpublish: "Unpublished",
  archive: "Archived",
  restore: "Restored",
  duplicate: "Copied from another checklist",
};

export const actionText = (action: string): string => ACTION_WORDS[action] ?? action;

/** The change log's summary in words. `names` maps item keys to the labels they have now. */
export function historyDetail(action: string, summary: string, names: ReadonlyMap<string, string>): string[] {
  if (action === "seed") return [summary];
  if (action === "duplicate") return [summary.replace(/ \([0-9a-f]{24}\)$/i, "")];
  if (action !== "save") return summary ? [summary.charAt(0).toUpperCase() + summary.slice(1)] : [];

  const name = (key: string) => (names.has(key) ? `“${names.get(key)}”` : "a removed document");
  const lines: string[] = [];
  let reordered = false;
  for (const part of summary.split(/\. (?=added: |removed: |changed: |groups changed|no change)/)) {
    const list = /^(added|removed): (.*)$/.exec(part);
    if (list) {
      lines.push(`${list[1] === "added" ? "Added" : "Removed"}: ${list[2].split(", ").map(name).join(", ")}`);
    } else if (part.startsWith("changed: ")) {
      const changed: string[] = [];
      for (const entry of part.slice("changed: ".length).split("; ")) {
        const match = /^([a-z]+) \((.*)\)$/.exec(entry);
        if (!match) continue;
        const fields = match[2].split(", ");
        if (fields.includes("order")) reordered = true;
        const others = fields.filter((field) => field !== "order").map((field) => FIELD_WORDS[field] ?? field);
        if (others.length) changed.push(`${name(match[1])} (${others.join(", ")})`);
      }
      if (changed.length) lines.push(`Changed: ${changed.join("; ")}`);
    } else if (part === "groups changed") {
      lines.push("Groups changed");
    } else if (part === "no change") {
      lines.push("Saved with no change");
    }
  }
  if (reordered) lines.push("Order changed");
  return lines;
}
