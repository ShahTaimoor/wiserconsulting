/** The shared helper for calling the backend: token, plain error messages, and retries only where repeating is safe. */
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";
const UNREACHABLE = "Cannot reach the server. Check that the backend is running and try again.";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const running = new Map<string, Promise<unknown>>();

export interface ApiOptions {
  token?: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Safe to send again, and safe to share with an identical request already on its way. True for GET. */
  repeatable?: boolean;
  /** A file is wanted, not JSON data. */
  file?: boolean;
}

async function send<T>(path: string, { token, method = "GET", body, file }: ApiOptions, repeatable: boolean): Promise<T> {
  let response: Response | undefined;
  for (let attempt = 0; attempt < 3 && !response; attempt += 1) {
    try {
      response = await fetch(`${API_URL}${path}`, {
        method,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        cache: "no-store",
      });
    } catch {
      if (!repeatable || attempt === 2) throw new Error(UNREACHABLE);
      await wait(1200 * (attempt + 1));
    }
  }
  if (!response) throw new Error(UNREACHABLE);
  if (file && response.ok) return (await response.blob()) as T;
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = Array.isArray(json?.errors) && json.errors[0]?.message ? `: ${json.errors[0].message}` : "";
    throw new Error((json?.message || "Request failed") + detail);
  }
  return json.data as T;
}

export function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const repeatable = options.repeatable ?? (options.method ?? "GET") === "GET";
  if (!repeatable) return send<T>(path, options, false);
  const key = `${options.method ?? "GET"} ${path} ${options.token ?? ""} ${JSON.stringify(options.body ?? null)}`;
  const same = running.get(key);
  if (same) return same as Promise<T>;
  const request = send<T>(path, options, true).finally(() => running.delete(key));
  running.set(key, request);
  return request;
}
