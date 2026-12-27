# How the employee explorer works

Keep the app running beside this guide. By the end, you should be able to explain how a scrollbar can represent ten million employees while the page contains only a few dozen rows.

Start with the [README](README.md) for setup. If you already have `data/employees.csv`, run `npm run dev` and open the URL Vite prints. **Generating data again overwrites the CSV.** All the exercises below work with an existing dataset.

## 1. Find your way around

Three programs share the work. The generator runs once in Node.js. The server runs in Node.js while Vite is running. React runs in the browser. A variable in one program is invisible to the others. The CSV connects the first two programs, and HTTP connects the last two.

```text
npm run generate
    └── scripts/generate-csv.mjs → data/employees.csv
                                        ↑ reads
npm run dev → vite.config.ts → server/csvApi.ts
                                  ↑ requests  ↓ JSON or CSV
Browser → index.html → main.tsx → App.tsx
                                   ├── search input → useDebounce
                                   ├── useEmployees ↔ employeeApi
                                   ├── VirtualTable → reports a range back to App
                                   └── ExportButton → ProgressBar
```

**Reading tip.** Open a linked source file and search for the function name in bold. Pause before each worked example and predict the result.

| If you want to understand… | Start here |
|---|---|
| Where a record comes from | [Generator](scripts/generate-csv.mjs) and [employee types](src/types/Employee.ts) |
| Why the first rows appear | [App](src/App.tsx), [useEmployees](src/hooks/useEmployees.ts), [HTTP client](src/hooks/employeeApi.ts) |
| How the server jumps to a row | [CSV API](server/csvApi.ts), especially `buildIndex` and `readRows` |
| Why the scrollbar works | [VirtualTable](src/components/VirtualTable.tsx) and [table styles](src/components/VirtualTable.module.scss) |
| Why typing waits before searching | [useDebounce](src/hooks/useDebounce.ts) and `searchMatches` in the API |
| Where a download goes | [ExportButton](src/components/ExportButton.tsx) and [ProgressBar](src/components/ProgressBar.tsx) |

## 2. Follow one employee from disk to screen

Here is the header and first employee from the local sample.

```csv
id,firstName,lastName,age,city,salary,status,createdAt
1,Nikita,Crist,22,New Haven,227018,In Office,2025-11-07T01:19:44.731Z
```

### Writing the file

In [generate-csv.mjs](scripts/generate-csv.mjs), `process.argv[2]` is the first argument after the script name. For `npm run generate -- 100000`, npm forwards `100000` to Node. `Number` converts that text to a number. The `??` operator supplies 10 million when the argument is missing. The underscores in `10_000_000` are for readability.

1. **mkdirSync** ensures the directory exists. **createWriteStream** opens the destination and the script writes the header once.
2. **faker.seed(42)** makes the sequence repeatable with the same generator and dependency version. A fixed `REF_DATE` keeps generated dates independent of today's date.
3. The loop assigns IDs starting at 1. Faker supplies names, ages from 20 to 60, cities, salaries from 50,000 to 300,000, one of three statuses, and a date within the previous five years relative to the reference date. **toISOString** produces UTC text.
4. **esc** converts each value to text. A comma, quote or newline requires enclosing quotes. A quote inside the field becomes two quotes. For example, `Hill, West` becomes `"Hill, West"`. **map(esc)** applies this rule to each field and **join(",")** builds a line.
5. The script groups 5,000 rows per write and flushes the final partial group too. When **write** returns false, the stream has accepted that batch but needs time to catch up. `await once(out, "drain")` pauses production. This flow control is called **backpressure**.
6. **end** announces that no more bytes are coming. Waiting for **finish** ensures all writes have been handed to the underlying system before printing the count.

### The same value has different types along the way

| Field | CSV text | Server JSON | React value |
|---|---|---|---|
| id | `1` | number `1` | number `1` |
| salary | `227018` | number `227018` | number formatted for the user's locale |
| createdAt | ISO text | string | `Date` formatted in local time |
| status | In Office | string | a label with a colored badge |

[TEmployee](src/types/Employee.ts) describes one employee in React. `TStatus` is a union, so TypeScript accepts exactly three status strings. Types help the editor catch mistakes during development. The app does no runtime schema validation of incoming rows.

**Try it.** Open `/api/employees?offset=0&limit=1` on the same host as the app. Find `createdAt` in the response and compare it with the displayed date. The trailing `Z` means UTC. Converting it to local time can change the calendar day.

## 3. Start React and follow the first render

[index.html](index.html) supplies an empty `div` with ID `root` and loads [main.tsx](src/main.tsx). **createRoot** connects React to that element. The `!` in `getElementById('root')!` tells TypeScript the element exists. **render** mounts `App` inside `StrictMode`. Development checks can run rendering and effect setup more than once. You may see duplicate initial requests in development.

A **component** is a function that describes the UI. **Props** are inputs from its parent. **State** is information React remembers between renders. An **effect** runs after React commits a render and can synchronize with something outside React, such as a timer or HTTP request.

Follow [App.tsx](src/App.tsx) in this order.

1. **App** starts with empty `search` text and a range of `{ start: 0, end: 0 }`. The input is controlled because its `value` comes from state and `onChange` calls `setSearch`.
2. **useDebounce** receives trimmed text. **useEmployees** receives the resulting query and range. On a cold start it returns zero records and an empty array. Zero can mean that the count is still loading.
3. After rendering, the count effect calls **fetchTotal**. The response supplies `total`. The hook caches it and requests another render.
4. **VirtualTable** now knows the possible scroll distance. It measures its viewport, calculates which rows it needs and calls **onRangeChange**.
5. **useCallback** keeps that callback's identity stable. The functional update `setRange(r => ...)` compares against the previous range and reuses the same object when both boundaries match. This avoids unnecessary updates between parent and child.
6. **useEmployees** now has a nonempty range. It returns missing rows as `undefined` while it schedules a fetch. The table shows animated gray placeholders. When data arrives, a new render replaces them with cells.

The central feedback loop is worth memorizing. **The table asks for positions. The hook supplies data. App connects them.** A scroll event can trigger the same loop again.

## 4. Understand the network boundary

In [employeeApi.ts](src/hooks/employeeApi.ts), **request** builds `URLSearchParams`, selects the search route only for a nonempty query, passes an optional cancellation signal to `fetch`, checks `res.ok`, and reads JSON. HTTP errors such as 404 still produce a response, so checking the status matters.

**fetchTotal** asks for just one row and keeps the count. **fetchEmployees** asks for a page and converts each date string using `new Date(...)`. `Omit<TEmployee, "createdAt"> & { createdAt: string }` means “reuse the employee fields but describe the wire date as text.” A `Promise` represents a result that will become available later. `await` suspends the current async function while other work can continue.

| Request | What comes back |
|---|---|
| `GET /api/employees?offset=0&limit=1` | Dataset count and first row |
| `GET /api/employees?offset=100&limit=100` | Count and IDs 101 through 200 in the generated file |
| `GET /api/employees/search?q=Working%20from%20home&offset=0&limit=2` | Matching count and up to two matches |
| `GET /api/employees/export` | Entire CSV attachment |
| `GET /api/employees/export/progress?id=…` | Transfer status or `null` if unknown |

In [vite.config.ts](vite.config.ts), **react()** sets up React support and **csvApi()** installs a custom Vite plugin. In [csvApi.ts](server/csvApi.ts), **configureServer** and **configurePreviewServer** both register **handler**. This is middleware, a function that can answer an incoming request or call `next()` to let Vite handle it.

The handler parses the URL, handles progress separately, then checks for the CSV on data routes. Missing data returns 404. Listing and search use a zero-based `offset` and a default `limit` of 50, capped at 500. An empty search uses the ordinary listing logic. JSON errors can return 500 before headers are sent. A failed stream with headers already sent must be terminated because the server cannot replace a partially sent CSV with a new JSON response.

## 5. Find a row without reading the whole file every time

An **index** here is a list of byte positions in the CSV. A byte is a unit of file storage. Employee names vary in length, so multiplying a row number by an assumed row size would land in unpredictable places.

**buildIndex** scans the file once on the first listing or search. `indexPromise ??= buildIndex()` stores the pending work immediately so concurrent requests can share it. Each buffer contains bytes. Byte 10 represents a line feed. `pos` counts bytes from earlier buffers, `i` is the position inside this one, and `atLineStart` remembers whether a new line is beginning across buffer boundaries.

The header occupies line zero. At each data row divisible by `BLOCK` (1,000), the server saves `pos + i`. Ten million rows therefore need 10,000 starting positions. The result also includes file size and a count calculated from line feeds minus the header.

### Worked example — offset 998, limit 5

**readRows** uses a half-open interval `[998, 1003)`. Include the start and stop just before the end. This makes the length `1003 - 998 = 5`.

```text
Block 0 holds positions    0 ... 999    → take 998 and 999
Block 1 holds positions 1000 ... 1999   → take 1000, 1001 and 1002
Generated employee IDs                   → 999, 1000, 1001, 1002, 1003
```

`firstBlock = floor(998 / 1000) = 0`. The last requested position is `end - 1`, so `lastBlock = floor(1002 / 1000) = 1`. The server opens the file, reads from the beginning of block 0 to the beginning of block 2, decodes UTF-8, splits lines, slices out five, and converts only those five to objects. The final block uses file size as its end. A `finally` block closes the handle even if a read fails.

**parseLine** walks characters with a `quoted` flag. Commas separate fields only outside quotes. Two adjacent quotes inside a quoted field add a single literal quote. **toEmployee** unpacks the fields in header order and converts ID, age and salary with `Number`.

**Check your understanding.** Why use `end - 1`? For `[900, 1000)`, the last position is 999. Using 1000 would cause an unnecessary read of the next block.

## 6. See how the browser remembers rows

Open [useEmployees.ts](src/hooks/useEmployees.ts). A **chunk** is a group of 100 employees fetched by the browser. A **block** is a group of 1,000 rows indexed on disk. They solve different problems and can have different sizes.

| Map | Key | Value | Lifetime |
|---|---|---|---|
| `totals` | Query | Record count | Until page reload or module reset |
| `chunks` | Query and chunk number | Up to 100 employees | Up to 300 chunks across queries |
| `inFlight` | Same as chunks | Pending promise and cancellation controller | Until the request settles |

These maps live outside the hook, so they survive component renders. **chunkKey** joins a query and a chunk number with a null character separator. Chunk zero for a search contains different people from chunk zero for the full table.

**getCached** divides the position by 100 and rounds down to find the chunk. The remainder gives the position within it. For position 237, look in chunk 2 at slot 37. Reading a chunk deletes and reinserts it, moving it to the newest end of the Map. When **loadChunk** needs space, it evicts the oldest key. This is a least recently used cache with room for up to 30,000 employees.

**loadChunk** first checks `inFlight`. Two callers needing the same chunk share a promise. Otherwise it creates an `AbortController`, requests rows at `chunk * 100`, stores the data in `.then`, and removes the pending entry in `.finally` whether the request succeeded or failed.

### Read the three effects inside useEmployees

1. The first effect sets `alive.current` while mounted and clears it on unmount. A `useRef` stores a mutable value without triggering a render.
2. The second loads a count when the query changes and the count is missing. Updating a plain Map does not notify React. The `useReducer` counter increments solely to request another render.
3. The third waits 80 ms after the range settles. Its cleanup cancels the previous timer. It builds a `Set` of required keys, aborts obsolete chunk requests, skips cached chunks and starts missing ones. A deliberate `AbortError` is ignored. Other failures set `error`.

The final loop returns exactly one slot per requested position, including gaps. If missing rows were removed, later employees would shift upward and appear in the wrong places.

**Predict the requests.** For `[95, 108)`, the first chunk is `floor(95 / 100) = 0` and the last is `floor(107 / 100) = 1`. With an empty cache, the browser requests offsets 0 and 100. A move to `[102, 115)` can reuse chunk 1.

## 7. Make a small table look ten million rows tall

[VirtualTable.tsx](src/components/VirtualTable.tsx) implements **virtualization**, which means creating UI elements only for a moving window of records. TanStack Table supplies the row and cell model. The component itself calculates the window.

### Measure the available space

`scrollRef` points to the scrollable element. **useLayoutEffect** calls **update** before paint to replace the starting estimate of 600 px with `clientHeight`. A **ResizeObserver** repeats the measurement when the element changes size. Cleanup calls `disconnect()`. The body gets the viewport height minus a 40 px header, with at least one 40 px row.

Assume a 600 px viewport. The body is 560 px, so 14 rows fit. The `onScroll` handler copies the browser's `scrollTop` into state.

### Ordinary scrolling

For a small dataset, imagine `scrollTop = 405` px.

```text
start  = floor(405 / 40) = 10
offset = 10 × 40 - 405 = -5 px
first  = max(0, 10 - 5) = 5
last   = min(total, 10 + 14 + 5 + 1) = 30 for a large enough total
```

The first visible employee has index 10 and is clipped by 5 px. The component requests `[5, 30)`, or 25 rows. **Overscan** adds five extra rows on each side to cover nearby scrolling. The extra one accounts for a partially visible row. The effect calls `onRangeChange(first, last)` whenever these boundaries change.

### Scaled scrolling

Ten million rows at 40 px would require a 400,000,000 px element. Browser layout engines have height limits. This app caps its spacer at 10,000,000 px and switches to proportional positioning above 250,000 rows.

```text
maxScroll = 10,000,000 - 560 = 9,999,440
halfway   = 4,999,720 / 9,999,440 = 0.5
start     = floor(0.5 × (10,000,000 - 14)) = 4,999,993
```

Subtracting the 14 visible rows lets the final viewport end at the last record. In scaled mode the pixel offset is zero. Large scroll steps can skip many records. The scrollbar is useful for jumping long distances.

### Render the cells

- **windowData** uses `useMemo` to reuse its calculation while its dependencies are unchanged. `rows: data` renames the incoming prop. `data[i - rowsStart]` converts an absolute index to an array slot. A missing slot gets `PLACEHOLDER`, whose ID is -1. Real generated IDs start at 1.
- **tableFeatures({})** creates the feature configuration. **columns** declares data keys, headers and custom cell functions. **useTable** combines them with the small window. **getRowModel** produces the rows, **getHeaderGroups** supplies headers and **getAllCells** supplies each row's cells. **FlexRender** renders the configured header or cell.
- `COLUMN_WIDTHS` gives both headers and cells matching widths. **reduce** sums them for the inner container. `statusClass` maps every allowed status to a badge style. Salary uses `toLocaleString` and dates use `toLocaleDateString`.
- [Table SCSS](src/components/VirtualTable.module.scss) makes the header and window sticky. The tall spacer creates scroll distance. Each row is absolutely positioned. `translateY((first - start + i) * ROW_HEIGHT + offset)` places it relative to the window. In the ordinary example, local row 5 sits at `-5 px`.
- A negative ID selects the animated `skeleton` instead of rendering dummy values. The `shimmer` keyframes move a gradient. Single-line cells and fixed row heights keep the positioning math consistent.

**Try it.** In DevTools, inspect the table body and expand the sticky window. Scroll far down and inspect again. The employee IDs change while the number of row elements stays close to the visible count plus overscan.

## 8. Follow a search from keystroke to disk

Type `Working from home`. The input updates on every key. [useDebounce](src/hooks/useDebounce.ts) starts a 300 ms timer and clears the previous one whenever the value changes. Only a pause commits the new query. The generic `<T>` means this hook can preserve the type of any input value. The 80 ms chunk timer from chapter 6 is separate.

In App, `key={query}` tells React to mount a fresh table when the committed query changes. This resets its scroll position. The parent and the module-level caches remain. The HTTP client now requests the search endpoint.

### How searchMatches finds records

1. **searchMatches** checks a server Map for the query. It stores promises so simultaneous requests can share a scan. At five entries it evicts the earliest inserted key. Reading an entry does not refresh its order here.
2. A new search lowercases the query and streams the file in chunks of roughly 1 MiB (`1 << 20` bytes). A chunk can end halfway through a name.
3. **scan** finds the last complete newline. `rest` keeps any unfinished line and `Buffer.concat` joins it to the next chunk. `base` tracks the absolute file position where the combined buffer begins. The final call handles leftover bytes.
4. The code decodes with `latin1` so one byte corresponds to one string position. It lowercases the text and uses `indexOf` to find a match, then locates its surrounding newline boundaries. A start position of zero identifies the header. Advancing to the next line counts a matching employee only once.
5. `starts` and `lengths` store byte ranges. **readMatches** visits only the requested matches, reads each range, decodes it as UTF-8 and calls `toEmployee`. The length of `starts` gives the matching count.

**Try it.** Search for `office`. Both “In Office” and “Out of office” can appear because the server searches substrings across the entire raw line. A number can match an ID, salary or date. A full name typed with a space may miss because the CSV separates first and last names with a comma.

**Cost to remember.** A new search scans the whole file. A common term can produce millions of offsets and lengths. Five cached searches can still occupy substantial server memory. The byte-preserving search technique can also miss accented or other non-ASCII text.

## 9. Follow an export from click to Downloads

Open [ExportButton.tsx](src/components/ExportButton.tsx), [ProgressBar.tsx](src/components/ProgressBar.tsx) and the export branch of [csvApi.ts](server/csvApi.ts). There are two independent HTTP conversations.

```text
Browser download manager ── GET /api/employees/export?id=…&date=… ──→ CSV stream
React effect             ── GET /api/employees/export/progress?id=… → small JSON updates
```

**ExportButton** starts in `idle`. Its `ExportState` union describes the values available in each phase. During `saving` the button is disabled, `done` includes elapsed seconds, and `error` includes a message.

1. **exportAll** creates 16 random bytes. Each becomes two hexadecimal digits, producing a 32-character ID. This connects the download with its progress requests. The date calculation adjusts for the local timezone before taking the first ten characters of an ISO string.
2. The function creates an anchor, sets its URL and `download` filename, then calls `click()`. This puts the browser in charge of saving `employees_YYYY-MM-DD.csv`. The URL carries no search query. Every export includes the header and every employee.
3. The server reads file size using `statSync`. `Content-Disposition` suggests the attachment filename, `Content-Length` reports byte count, and `Content-Type` identifies CSV. The server accepts a date-shaped string and falls back to a UTC date when missing or malformed.
4. **pipeline** connects `createReadStream` to the HTTP response with backpressure. The export bypasses indexing and row conversion. Without a valid tracking ID the file still downloads, with no progress entry.
5. For tracked downloads, the `transfers` Map stores a percentage. The server divides `file.bytesRead` by file size, multiplies by 100 and rounds down. It caps this estimate at 99 until the pipeline succeeds. **performance.now** measures server elapsed milliseconds. Dividing by 1,000 and using `toFixed(2)` gives seconds with two decimals. A failure marks the entry as failed. Cleanup removes the final entry after five minutes.
6. The effect watches `activeId`. **poll** checks status immediately, then schedules another check 250 ms after each unfinished response. An early `null` can mean the download request has yet to arrive. Forty missing responses trigger a warning. Effect cleanup cancels the timer and aborts the status request. The browser owns the separate file transfer.
7. **ProgressBar** receives a label and percentage as props. It renders a native `progress` element, an accessible status label and a numeric percentage. It performs no network work. [Progress styles](src/components/ProgressBar.module.scss) size the bar and [button styles](src/components/ExportButton.module.scss) handle disabled and error states.

**What does 100% prove?** The server finished writing its response. The app cannot confirm a successful disk save, measure time spent in a save dialog, or force a browser notification. Check Downloads for the final outcome. A fast local transfer can finish between polls and jump straight to 100%.

## 10. Understand the supporting files

| File | What to look for |
|---|---|
| [package.json](package.json) | Scripts and dependency ranges. React and TanStack run in the app. Vite, TypeScript, Sass, ESLint and Faker support development, builds and generation. |
| [package-lock.json](package-lock.json) | Resolved dependency versions used by `npm ci`. |
| [tsconfig.json](tsconfig.json) | References the [browser](tsconfig.app.json) and [Node](tsconfig.node.json) compiler configurations. `npm run build` runs `tsc -b` before Vite bundles the app. |
| [eslint.config.js](eslint.config.js) | Checks JavaScript, TypeScript and React hook patterns with `npm run lint`. Linting cannot verify calculated results or browser behavior. |
| [index.css](src/index.css) | Global body layout, font and background. |
| [App.module.scss](src/App.module.scss) | Centers the page. A two-column grid lets the search input grow alongside the button. The status spans both columns. CSS Modules give imported class names local scope. |
| [.gitignore](.gitignore) | Check which generated and local files Git excludes before sharing the project. |

`npm run preview` serves the built app using Vite's preview hook. Copying only `dist/` to a static host leaves the API unavailable. Both Vite modes need the CSV on the server.

## 11. Debugging lab

Open DevTools, select **Network**, filter by `employees`, then reload. Use **Sources** in the browser for React breakpoints. For `server/csvApi.ts`, use a Node debugger attached to Vite. A browser breakpoint cannot pause code running in the server process.

| Experiment | Where to pause or look | Expected observation |
|---|---|---|
| Reload at the top | `fetchTotal` and `loadChunk` | A count request with limit 1, followed by a page request with limit 100. |
| Scroll quickly and stop | The timer inside `useEmployees` | The final stable range determines the requested chunks. |
| Return to a nearby row | `getCached` | A cached array can supply the employee without another page request. |
| Type several letters quickly | `useDebounce` cleanup | Earlier timers are cleared before the query commits. |
| Resize the window | `update` in `VirtualTable` | The measured height and requested range can change. |
| Export during a search | Downloads and the progress endpoint | The file contains all records. Allow enough free disk space before trying this. |

### A small API test you can run without changing files

On the app page, open the browser console. This requests five rows across a block boundary. It assumes at least 1,003 generated employees.

```js
const response = await fetch("/api/employees?offset=998&limit=5")
const page = await response.json()
console.table(page.items)
console.assert(page.items.map(row => row.id).join(",") === "999,1000,1001,1002,1003")
```

If this passes but the UI shows the wrong employee, inspect `rowsStart`, `first` and the chunk lookup. If the response itself is wrong, inspect `readRows` and the file index first.

### What can go wrong?

- **Missing file or stale positions.** Generate the CSV if absent. After replacing it, restart Vite and reload the browser. The index, search results and client cache otherwise refer to old data.
- **Unexpected CSV counts.** The index expects one physical line per employee and a trailing newline. The field parser understands quoted commas, but the line-based index cannot handle multiline quoted fields. A missing final newline can undercount rows.
- **Search feels slow.** A cold search can pay for both initial indexing and a full search scan. Canceling a browser request does not automatically stop a server scan. The browser's totals Map has no eviction limit.
- **An error stays visible.** The current hook stores errors without explicitly clearing them on later success. Count requests also lack cancellation. These are useful improvements to practice.
- **The app looks empty.** Inspect the status and JSON of the count request first. A pending request, a failed request and a successful zero-match query need different fixes.

## 12. Check yourself

Answer these before expanding the solutions.

1. Why would rendering only 25 rows still be expensive if the browser downloaded all ten million employees as JSON?
2. Which employee ID appears first for an unfiltered request with offset 300? What changes during a search?
3. If a row is 40 px tall, at what total does proportional scrolling first activate?
4. Why might a repeated search be fast even after a browser reload?
5. What would you change to add a new employee field?

<details>
<summary>Show answers</summary>

1. Virtualization limits DOM work. Downloading and parsing the entire dataset would still cost bandwidth, CPU time and memory. Paging limits that work.
2. ID 301. During a search the offset counts matching rows, so the ID depends on which rows matched.
3. 250,001 rows. At exactly 250,000 rows the height equals the cap. The condition uses a strict greater-than comparison.
4. A reload clears the browser's module caches. The running server can still hold the matching byte positions for that query.
5. Update the generator header and values, the field order and conversion in `toEmployee`, the `TEmployee` type, and the table columns and widths. Check the HTTP conversion if the field needs special parsing. Regenerate data only when ready to replace the file, restart Vite and reload. The raw CSV export automatically includes the field.

</details>

**Final exercise.** Explain the app aloud using four numbers. The server indexes every **1,000** rows, the browser requests **100** rows per chunk, the table adds **5** overscan rows per side, and export checks progress roughly every **250 ms**. Find each constant in the source and explain what changing it would cost.
