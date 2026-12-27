# Browsing millions of employee records

This React and TypeScript proof of concept demonstrates how to scroll through and search millions of rows without loading the entire dataset into the browser. A Vite plugin reads a local CSV file, and the virtualized table renders only the visible rows and a small buffer.

For a guided walkthrough of the code, worked examples and debugging exercises, read the [project guide](PROJECT_GUIDE.md).

## Run locally

Use Node.js 24 and npm. Run the commands below from the project root.

**If you already have `data/employees.csv`, skip the generation step to keep it.** Each run of the generator replaces the file.

```sh
npm ci
npm run generate -- 100000
npm run dev
```

Open the local URL printed by Vite (usually <http://localhost:5173>). No separate database or API server is required.

## Try the demo

1. Check the record count beside **Employees**. With the quick start dataset, it should show 100,000 records.
2. Drag the table scrollbar near the bottom. The employee IDs should jump toward the end of the dataset.
3. Search for `Working from home` and pause briefly. The count updates to show matching records. Clear the search to return to all employees.
4. To see how much data the browser requests, open the **Network** tab in developer tools, filter by `employees`, and scroll again. Inspect the `offset` and `limit` parameters and the rows returned in `items`.

## Test with 10 million rows

Stop Vite with Ctrl+C before replacing the CSV. Run the generator without a row count to use its default of 10 million synthetic employees. Allow about 1 GB of free disk space.

```sh
npm run generate
npm run dev
```

For a different size, pass a row count, for example `npm run generate -- 1000000` for one million rows. Restart Vite after regenerating so it rebuilds the row index and clears cached searches.

The first request can take longer while the server indexes the CSV. Each new search scans the full file for a substring across the raw rows. The server caches up to five searches, so repeating a recent query can be faster.

## Export all records

Click **Export all (CSV)** to download the entire dataset, even when a search is active. The browser manages the download and suggests `employees_YYYY-MM-DD.csv` using your local date. Check **Downloads** for the saved file. Browser settings control download notifications and the destination folder.

The progress bar tracks the server transfer. At 100%, the app shows how long the server took to send the file. The browser handles the final save and reports any disk errors.

The `GET /api/employees/export` endpoint streams the original CSV, including its header. The browser can write chunks to disk without collecting all rows in memory.

## Preview a production build

With the CSV in place, run both commands from the project root.

```sh
npm run build
npm run preview
```

Open the preview URL printed by Vite. Both the development and preview servers provide the CSV API. Serving the `dist/` directory alone will leave the table without a data source.
