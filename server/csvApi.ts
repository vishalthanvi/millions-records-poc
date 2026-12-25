import { createReadStream, existsSync, statSync } from "node:fs";
import { open } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

const CSV_PATH = "data/employees.csv";
const BLOCK = 1000;
const MAX_LIMIT = 500;

type Index = { total: number; offsets: Array<number>; size: number };

const buildIndex = (): Promise<Index> =>
  new Promise((resolve, reject) => {
    const size = statSync(CSV_PATH).size;
    const offsets: Array<number> = [];
    let pos = 0;
    let line = 0; // 0 is the header
    let atLineStart = true;

    createReadStream(CSV_PATH)
      .on("data", (chunk) => {
        const buf = chunk as Buffer;
        for (let i = 0; i < buf.length; i++) {
          if (atLineStart) {
            const row = line - 1;
            if (row >= 0 && row % BLOCK === 0) offsets.push(pos + i);
            atLineStart = false;
          }
          if (buf[i] === 10) {
            line++;
            atLineStart = true;
          }
        }
        pos += buf.length;
      })
      .on("end", () => resolve({ total: Math.max(line - 1, 0), offsets, size }))
      .on("error", reject);
  });

const parseLine = (line: string): Array<string> => {
  const out: Array<string> = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
};

const toEmployee = (line: string) => {
  const [id, firstName, lastName, age, city, salary, status, createdAt] =
    parseLine(line);
  return {
    id: Number(id),
    firstName,
    lastName,
    age: Number(age),
    city,
    salary: Number(salary),
    status,
    createdAt,
  };
};

// Byte ranges of matching lines per query, kept so paging through results
// doesn't rescan the file. Only offsets are stored, not the line text.
type Matches = { starts: Array<number>; lengths: Array<number> };
const SEARCH_CACHE_LIMIT = 5;
const searchCache = new Map<string, Promise<Matches>>();

const searchMatches = (query: string): Promise<Matches> => {
  const cached = searchCache.get(query);
  if (cached) return cached;

  const needle = query.toLowerCase();
  const p = new Promise<Matches>((resolve, reject) => {
    const starts: Array<number> = [];
    const lengths: Array<number> = [];
    let rest: Buffer = Buffer.alloc(0);
    let base = 0; // file offset of rest[0]

    // Searches the complete lines in buf; returns how many bytes were consumed.
    const scan = (buf: Buffer, final: boolean) => {
      const used = final ? buf.length : buf.lastIndexOf(10) + 1;
      if (used <= 0) return 0;

      // latin1 keeps one char per byte, so string offsets equal byte offsets.
      const lower = buf.toString("latin1", 0, used).toLowerCase();
      let pos = 0;
      while ((pos = lower.indexOf(needle, pos)) !== -1) {
        const start = lower.lastIndexOf("\n", pos) + 1;
        let end = lower.indexOf("\n", pos);
        if (end === -1 || end > used) end = used;
        if (base + start > 0) {
          starts.push(base + start);
          lengths.push(end - start);
        }
        pos = end + 1;
      }
      return used;
    };
    createReadStream(CSV_PATH, { highWaterMark: 1 << 20 })
      .on("data", (chunk) => {
        const buf = Buffer.concat([rest, chunk as Buffer]);
        const used = scan(buf, false);
        rest = buf.subarray(used);
        base += used;
      })
      .on("end", () => {
        scan(rest, true);
        resolve({ starts, lengths });
      })
      .on("error", reject);
  });

  if (searchCache.size >= SEARCH_CACHE_LIMIT) {
    searchCache.delete(searchCache.keys().next().value!);
  }
  searchCache.set(query, p);
  return p;
};

const readMatches = async (m: Matches, offset: number, limit: number) => {
  const end = Math.min(offset + limit, m.starts.length);
  const handle = await open(CSV_PATH, "r");
  try {
    const items = [];
    for (let i = offset; i < end; i++) {
      const buf = Buffer.alloc(m.lengths[i]);
      await handle.read(buf, 0, buf.length, m.starts[i]);
      items.push(toEmployee(buf.toString("utf8")));
    }
    return items;
  } finally {
    await handle.close();
  }
};
const readRows = async (index: Index, offset: number, limit: number) => {
  const end = Math.min(offset + limit, index.total);
  if (offset >= end) return [];

  const firstBlock = Math.floor(offset / BLOCK);
  const lastBlock = Math.floor((end - 1) / BLOCK);
  const from = index.offsets[firstBlock];
  const to = index.offsets[lastBlock + 1] ?? index.size;

  const handle = await open(CSV_PATH, "r");
  try {
    const buf = Buffer.alloc(to - from);
    await handle.read(buf, 0, buf.length, from);
    const lines = buf.toString("utf8").split("\n");
    return lines
      .slice(offset - firstBlock * BLOCK, end - firstBlock * BLOCK)
      .map(toEmployee);
  } finally {
    await handle.close();
  }
};

export const csvApi = (): Plugin => {
  let indexPromise: Promise<Index> | null = null;

  const handler = async (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => {
    const url = new URL(req.url ?? "", "http://localhost");
    const isSearch = url.pathname === "/api/employees/search";
    if (url.pathname !== "/api/employees" && !isSearch) return next();

    res.setHeader("Content-Type", "application/json");
    if (!existsSync(CSV_PATH)) {
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'Run "npm run generate" first.' }));
      return;
    }

    try {
      indexPromise ??= buildIndex();
      const index = await indexPromise;
      const offset = Math.max(Number(url.searchParams.get("offset")) || 0, 0);
      const limit = Math.min(
        Math.max(Number(url.searchParams.get("limit")) || 50, 1),
        MAX_LIMIT,
      );
      if (isSearch) {
        const q = (url.searchParams.get("q") ?? "").trim();
        if (!q) {
          res.end(
            JSON.stringify({
              total: index.total,
              items: await readRows(index, offset, limit),
            }),
          );
          return;
        }
        const matches = await searchMatches(q);
        res.end(
          JSON.stringify({
            total: matches.starts.length,
            items: await readMatches(matches, offset, limit),
          }),
        );
        return;
      }

      const items = await readRows(index, offset, limit);
      res.end(JSON.stringify({ total: index.total, items }));
    } catch (e) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: String(e) }));
    }
  };

  return {
    name: "csv-api",
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  };
};

