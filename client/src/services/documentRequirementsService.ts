/**
 * The admin checklist API (/api/tourist-visa/admin/...). Every change that names a checklist sends the revision it is
 * based on, and resolves to the checklist as it now is, with its new revision.
 */

import { isFeatureClosed, request, type ApiBody } from "./touristVisaService";
import type { ChecklistGroup, ChecklistItem } from "../shared/tourist-visa/checklist.js";
import type { ChecklistState, SavePayload } from "../utils/documentRequirements";

export interface VisaType {
  key: string;
  label: string;
  order: number;
  archived: boolean;
}

export interface ChecklistSummary {
  id: string;
  countryCode: string;
  countryName: string;
  visaTypeKey: string;
  state: ChecklistState;
  revision: number;
  publishedVersion: number | null;
  activeItems: number;
  publishable: boolean;
  updatedAt: string;
}

export interface ChecklistDetail extends ChecklistSummary {
  draft: { groups: ChecklistGroup[]; items: ChecklistItem[] };
  versions: Array<{ version: number; publishedAt: string }>;
}

export interface HistoryRow {
  id: string;
  action: string;
  at: string;
  summary: string;
  admin: { id: string; name: string } | null;
}

export class ChecklistApiError extends Error {
  status: number;
  code?: string;
  closed: boolean;
  problems: string[];

  constructor(status: number, message: string, { code, closed = false, problems = [] }: { code?: string; closed?: boolean; problems?: string[] } = {}) {
    super(message);
    this.name = "ChecklistApiError";
    this.status = status;
    this.code = code;
    this.closed = closed;
    this.problems = problems;
  }
}

/** The server's problem list as plain strings (it sends { message } objects, or strings for the form's own check). */
function problemTexts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => (typeof entry === "string" ? entry : typeof entry?.message === "string" ? entry.message : ""))
    .filter(Boolean);
}

type Method = "GET" | "POST" | "PUT" | "PATCH";

async function call<T>(token: string, method: Method, path: string, body?: unknown): Promise<T> {
  let answer: { status: number; json: ApiBody | null };
  try {
    answer = await request(`/admin${path}`, method, token, body);
  } catch {
    throw new ChecklistApiError(0, "Unable to reach the server.");
  }
  const { status, json } = answer;
  const envelope = json as (ApiBody & { data?: unknown; problems?: unknown }) | null;
  if (status < 200 || status >= 300) {
    throw new ChecklistApiError(status, typeof envelope?.message === "string" ? envelope.message : "", {
      code: typeof envelope?.code === "string" ? envelope.code : undefined,
      closed: isFeatureClosed(status, envelope),
      problems: problemTexts(envelope?.problems),
    });
  }
  if (envelope?.data === undefined) throw new ChecklistApiError(502, "The server sent an unexpected response.");
  return envelope.data as T;
}

const one = (id: string) => `/checklists/${encodeURIComponent(id)}`;

export const documentRequirementsService = {
  listVisaTypes: (token: string) => call<VisaType[]>(token, "GET", "/visa-types"),
  createVisaType: (token: string, key: string, label: string) => call<VisaType>(token, "POST", "/visa-types", { key, label }),

  list: (token: string) => call<ChecklistSummary[]>(token, "GET", "/checklists"),
  get: (token: string, id: string) => call<ChecklistDetail>(token, "GET", one(id)),
  history: (token: string, id: string) => call<HistoryRow[]>(token, "GET", `${one(id)}/history`),

  create: (token: string, countryCode: string, visaTypeKey: string) => call<ChecklistDetail>(token, "POST", "/checklists", { countryCode, visaTypeKey }),
  seedUk: (token: string) => call<{ created: boolean; checklist: ChecklistDetail }>(token, "POST", "/checklists/seed-uk"),
  duplicate: (token: string, id: string, countryCode: string, visaTypeKey: string) =>
    call<ChecklistDetail>(token, "POST", `${one(id)}/duplicate`, { countryCode, visaTypeKey }),

  saveDraft: (token: string, id: string, payload: SavePayload) => call<ChecklistDetail>(token, "PUT", `${one(id)}/draft`, payload),
  publish: (token: string, id: string, revision: number) => call<ChecklistDetail>(token, "POST", `${one(id)}/publish`, { revision }),
  unpublish: (token: string, id: string, revision: number) => call<ChecklistDetail>(token, "POST", `${one(id)}/unpublish`, { revision }),
  archive: (token: string, id: string, revision: number) => call<ChecklistDetail>(token, "POST", `${one(id)}/archive`, { revision }),
  restore: (token: string, id: string, revision: number) => call<ChecklistDetail>(token, "POST", `${one(id)}/restore`, { revision }),
};
