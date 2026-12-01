/** Shared list / create / update / delete calls for admin-only resources. */
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api";

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("No authentication token found - please log in again");

  const response = await fetch(`${API_URL}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json?.message || "Request failed");
  return json.data as T;
}

export function adminCrud<Item, Input>(resource: string) {
  return {
    getAll: () => request<Item[]>(resource),
    get: (id: string) => request<Item>(`${resource}/${id}`),
    create: (input: Input) => request<Item>(resource, "POST", input),
    update: (id: string, input: Partial<Input>) => request<Item>(`${resource}/${id}`, "PUT", input),
    remove: (id: string) => request<void>(`${resource}/${id}`, "DELETE"),
  };
}
