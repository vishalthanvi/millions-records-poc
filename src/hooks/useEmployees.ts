import { useEffect, useReducer, useRef, useState } from "react";
import type { TEmployee } from "../types/Employee";
import { fetchEmployees, fetchTotal } from "./employeeApi";

const CHUNK_SIZE = 100;
const MAX_CHUNKS = 300;
const FETCH_DELAY_MS = 80;

const chunks = new Map<string, Array<TEmployee>>();
const totals = new Map<string, number>();
const inFlight = new Map<
  string,
  { promise: Promise<void>; controller: AbortController }
>();

const chunkKey = (query: string, chunk: number) => `${query}\u0000${chunk}`;

const loadChunk = (query: string, chunk: number) => {
  const key = chunkKey(query, chunk);
  const pending = inFlight.get(key);
  if (pending) return pending.promise;

  const controller = new AbortController();
  const promise = fetchEmployees(
    query,
    chunk * CHUNK_SIZE,
    CHUNK_SIZE,
    controller.signal,
  )
    .then((items) => {
      if (chunks.size >= MAX_CHUNKS) chunks.delete(chunks.keys().next().value!);
      chunks.set(key, items);
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, { promise, controller });
  return promise;
};

// Reading refreshes the entry, so recently viewed chunks are evicted last.
const getCached = (query: string, index: number): TEmployee | undefined => {
  const key = chunkKey(query, Math.floor(index / CHUNK_SIZE));
  const chunk = chunks.get(key);
  if (!chunk) return undefined;
  chunks.delete(key);
  chunks.set(key, chunk);
  return chunk[index % CHUNK_SIZE];
};

// Rows still loading are undefined. Fetching waits until the range has been
// stable briefly, and requests for chunks that scrolled out of range are aborted.
export const useEmployees = (query: string, start: number, end: number) => {
  const [error, setError] = useState<string | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (totals.has(query)) return;
    fetchTotal(query).then(
      (total) => {
        totals.set(query, total);
        if (alive.current) rerender();
      },
      (e: Error) => alive.current && setError(e.message),
    );
  }, [query]);

  useEffect(() => {
    if (end <= start) return;
    const timer = setTimeout(() => {
      const needed = new Set<string>();
      const from = Math.floor(start / CHUNK_SIZE);
      const to = Math.floor((end - 1) / CHUNK_SIZE);
      for (let c = from; c <= to; c++) needed.add(chunkKey(query, c));

      for (const [key, { controller }] of inFlight) {
        if (!needed.has(key)) controller.abort();
      }
      for (let c = from; c <= to; c++) {
        if (chunks.has(chunkKey(query, c))) continue;
        loadChunk(query, c).then(
          () => alive.current && rerender(),
          (e: Error) => {
            if (e.name !== "AbortError" && alive.current) setError(e.message);
          },
        );
      }
    }, FETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query, start, end]);

  const rows: Array<TEmployee | undefined> = [];
  for (let i = start; i < end; i++) rows.push(getCached(query, i));
  return { total: totals.get(query) ?? 0, error, rows };
};
