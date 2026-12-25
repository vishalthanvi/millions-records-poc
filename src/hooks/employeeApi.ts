import type { TEmployee } from "../types/Employee";

// Client for the dummy CSV-backed API served by server/csvApi.ts.
type ApiResponse = {
  total: number;
  items: Array<Omit<TEmployee, "createdAt"> & { createdAt: string }>;
};

const request = async (
  query: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
): Promise<ApiResponse> => {
  const params = new URLSearchParams({
    offset: String(offset),
    limit: String(limit),
  });
  if (query) params.set("q", query);
  const path = query ? "/api/employees/search" : "/api/employees";
  const res = await fetch(`${path}?${params}`, { signal });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
};

export const fetchTotal = async (query: string): Promise<number> =>
  (await request(query, 0, 1)).total;

export const fetchEmployees = async (
  query: string,
  offset: number,
  limit: number,
  signal?: AbortSignal,
): Promise<Array<TEmployee>> => {
  
  const { items } = await request(query, offset, limit, signal);
  return items.map((i) => ({ ...i, createdAt: new Date(i.createdAt) }));
};
