import { apiRequest } from "@/lib/apiClient";

/** The currencies the server can compare (GBP and the exchange-rate list). */
export const CURRENCIES = ["PKR", "GBP", "USD", "EUR", "CAD", "AUD", "NZD", "CNY", "JPY", "CHF", "SEK", "NOK", "DKK", "TRY", "MYR", "SGD", "AED", "SAR", "QAR", "KWD", "OMR", "BHD", "INR", "BDT", "LKR", "NPR", "ZAR", "EGP", "KES", "NGN"];

export interface University {
  _id: string;
  name: string;
  country: string;
  city: string;
  website: string;
  applyUrl: string;
  fields: string[];
  minFscPercent: number | null;
  minIelts: number | null;
  minToefl: number | null;
  minPte: number | null;
  minDuolingo: number | null;
  minOxford: number | null;
  tuitionPerYear: string;
  tuitionAmount?: number | null;
  tuitionCurrency?: string;
  foundationRequired?: boolean;
  scholarshipAvailable: boolean;
  scholarshipName: string;
  scholarshipPercent: number | null;
  scholarshipMinFscPercent: number | null;
  scholarshipMinIelts: number | null;
  scholarshipDetails: string;
  scholarshipUrl: string;
  applyDeadline: string;
  applyDocuments: string[];
  applySteps: string[];
  notes: string;
  needsVerification: boolean;
  requirementsUnknown: boolean;
  isActive: boolean;
}

/** What the form sends: every number may be left empty. */
export type UniversityInput = Omit<University, "_id">;

export type TestKey = "ielts" | "toefl" | "pte" | "duolingo" | "oxford";

export interface MatchRequest {
  fscPercent: number;
  tests: Partial<Record<TestKey, number | null>>;
  country?: string;
  field?: string;
  includeNotEligible?: boolean;
  includeUnknown?: boolean;
  maxBudget?: number;
  budgetCurrency?: string;
  status?: MatchStatus;
  page?: number;
}

export type ReportRequest = Pick<MatchRequest, "fscPercent" | "tests" | "maxBudget" | "budgetCurrency"> & { studentName: string; ids: string[] };

export type MatchStatus = "eligible" | "needs_test" | "close" | "check_official" | "not_eligible";

export interface CountryCount {
  country: string;
  total: number;
  ready: number;
}

export interface LoadPart {
  added: number;
  /** Starter list only: world-list entries that got requirements. */
  updated?: number;
  skipped: number;
  total: number;
  next: number;
  done: boolean;
}

export interface MatchResult {
  university: University;
  status: MatchStatus;
  reasons: string[];
  foundationRequired: boolean;
  budget: { state: "not_asked" | "unknown" | "within" | "over"; amount?: number; currency?: string };
  scholarship: {
    available: boolean;
    qualifies: boolean;
    needsIelts?: boolean;
    name?: string;
    percent?: number | null;
    details?: string;
    url?: string;
    minFscPercent?: number | null;
    minIelts?: number | null;
  };
  options: { withoutScholarship: boolean; withScholarship: boolean };
}

export interface UniversityPage {
  rows: University[];
  total: number;
  page: number;
  pageSize: number;
}

export interface MatchResponse {
  total: number;
  counts: Record<MatchStatus, number>;
  withScholarship: number;
  pageSize: number;
  sections: Partial<Record<MatchStatus, { page: number; rows: MatchResult[] }>>;
  unknownTotal: number;
  unknownShown: number;
  tuitionUnknown: number;
  ratesUnavailable: boolean;
}

// What has already been read is kept for a few minutes, so switching a tab or a page does not ask the server again.
const KEEP_MS = 2 * 60 * 1000;
const kept = new Map<string, { at: number; value: Promise<unknown> }>();
const forget = () => kept.clear();

function read<T>(path: string, token: string): Promise<T> {
  const key = `${token} ${path}`;
  const found = kept.get(key);
  if (found && Date.now() - found.at < KEEP_MS) return found.value as Promise<T>;
  const value = apiRequest<T>(`/universities${path}`, { token });
  kept.set(key, { at: Date.now(), value });
  value.catch(() => kept.delete(key));
  return value;
}

/** A change: what was kept is out of date afterwards, also when only part of it was saved. */
function write<T>(path: string, token: string, method: "POST" | "PUT" | "DELETE", body?: unknown, repeatable = false): Promise<T> {
  return apiRequest<T>(`/universities${path}`, { token, method, body, repeatable }).finally(forget);
}

export const universityService = {
  /** Drops what was kept, so the next read asks the server again. */
  refresh: forget,
  /** One page (50) of the list; `world` true for the world list (name and website only). */
  getPage: (token: string, options: { world?: boolean; country?: string; q?: string; page?: number } = {}) => {
    const params = new URLSearchParams({ world: String(Boolean(options.world)), page: String(options.page ?? 1) });
    if (options.country) params.set("country", options.country);
    if (options.q) params.set("q", options.q);
    return read<UniversityPage>(`?${params.toString()}`, token);
  },
  countries: (token: string) => read<CountryCount[]>("/countries", token),
  create: (input: Partial<UniversityInput>, token: string) => write<University>("", token, "POST", input),
  update: (id: string, input: Partial<UniversityInput>, token: string) => write<University>(`/${id}`, token, "PUT", input),
  remove: (id: string, token: string) => write<null>(`/${id}`, token, "DELETE"),
  match: (request: MatchRequest, token: string) => apiRequest<MatchResponse>("/universities/match", { token, method: "POST", body: request, repeatable: true }),
  /** A PDF of the picked universities. */
  report: (request: ReportRequest, token: string) => apiRequest<Blob>("/universities/report", { token, method: "POST", body: request, repeatable: true, file: true }),
  importRows: (rows: Record<string, string>[], token: string) => write<{ added: number; updated: number }>("/import", token, "POST", { rows }, true),
  /** Loads one part of the starter list. Call again with `next` until `done`. */
  loadStarter: (token: string, offset = 0, limit = 40) => write<LoadPart>("/starter", token, "POST", { offset, limit }, true),
  /** Loads one part of the world list (10,000+ universities: name and website only). */
  loadWorld: (token: string, offset = 0, limit = 500) => write<LoadPart>("/world-list", token, "POST", { offset, limit }, true),
};
