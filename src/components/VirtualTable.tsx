import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FlexRender,
  tableFeatures,
  useTable,
  type ColumnDef,
} from "@tanstack/react-table";
import styles from "./VirtualTable.module.scss";
import type { TEmployee, TStatus } from "../types/Employee";

const ROW_HEIGHT = 40;
const HEADER_HEIGHT = 40;
const OVERSCAN = 5;
// Browsers cap element height (~17M px in Firefox), so past this the scroll
// position is mapped proportionally onto the record range.
const MAX_SCROLL_HEIGHT = 10_000_000;

const COLUMN_WIDTHS: Record<string, number> = {
  id: 90,
  firstName: 140,
  lastName: 140,
  age: 80,
  city: 180,
  salary: 120,
  status: 170,
  createdAt: 130,
};
const TABLE_WIDTH = Object.values(COLUMN_WIDTHS).reduce((a, b) => a + b, 0);

const statusClass: Record<TStatus, string> = {
  "In Office": styles.inOffice,
  "Out of office": styles.outOfOffice,
  "Working from home": styles.wfh,
};

const PLACEHOLDER: TEmployee = {
  id: -1,
  firstName: "",
  lastName: "",
  age: 0,
  city: "",
  salary: 0,
  status: "In Office",
  createdAt: new Date(0),
};

const features = tableFeatures({});

const columns: Array<ColumnDef<typeof features, TEmployee>> = [
  { accessorKey: "id", header: "ID" },
  { accessorKey: "firstName", header: "First Name" },
  { accessorKey: "lastName", header: "Last Name" },
  { accessorKey: "age", header: "Age" },
  { accessorKey: "city", header: "City" },
  {
    accessorKey: "salary",
    header: "Salary",
    cell: (info) => info.getValue<number>().toLocaleString(),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: (info) => {
      const v = info.getValue<TStatus>();
      return <span className={`${styles.badge} ${statusClass[v]}`}>{v}</span>;
    },
  },
  {
    accessorKey: "createdAt",
    header: "Created At",
    cell: (info) => info.getValue<Date>().toLocaleDateString(),
  },
];

type Props = {
  total: number;
  error: string | null;
  rows: Array<TEmployee | undefined>;
  rowsStart: number;
  onRangeChange: (start: number, end: number) => void;
};

const VirtualTable = ({
  total,
  error,
  rows: data,
  rowsStart,
  onRangeChange,
}: Props) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setViewportHeight(el.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bodyHeight = Math.max(viewportHeight - HEADER_HEIGHT, ROW_HEIGHT);
  const fullHeight = total * ROW_HEIGHT;
  const scrollHeight = Math.min(fullHeight, MAX_SCROLL_HEIGHT);
  const scaled = fullHeight > MAX_SCROLL_HEIGHT;

  let start: number;
  let offset: number;
  if (scaled) {
    const maxScroll = Math.max(scrollHeight - bodyHeight, 1);
    const ratio = Math.min(scrollTop / maxScroll, 1);
    start = Math.floor(ratio * (total - bodyHeight / ROW_HEIGHT));
    offset = 0;
  } else {
    start = Math.floor(scrollTop / ROW_HEIGHT);
    offset = start * ROW_HEIGHT - scrollTop;
  }
  start = Math.max(0, start);

  const first = Math.max(0, start - OVERSCAN);
  const last = Math.min(
    total,
    start + Math.ceil(bodyHeight / ROW_HEIGHT) + OVERSCAN + 1,
  );
  useEffect(() => {
    onRangeChange(first, last);
  }, [first, last, onRangeChange]);

  const windowData = useMemo(() => {
    const out: Array<TEmployee> = [];
    for (let i = first; i < last; i++) {
      out.push(data[i - rowsStart] ?? PLACEHOLDER);
    }
    return out;
  }, [data, rowsStart, first, last]);

  const table = useTable({ features, columns, data: windowData });
  const rows = table.getRowModel().rows;

  return (
    <div className={styles.wrapper}>
      <h1 className={styles.title}>
        Employees<small>{total.toLocaleString()} records</small>
      </h1>
      {error && <p className={styles.error}>{error}</p>}
      <div
        ref={scrollRef}
        className={styles.scroller}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      >
        <div style={{ width: TABLE_WIDTH }}>
          <div className={styles.header} style={{ height: HEADER_HEIGHT }}>
            {table.getHeaderGroups().map((headerGroup) =>
              headerGroup.headers.map((header) => (
                <div
                  key={header.id}
                  className={styles.cell}
                  style={{ width: COLUMN_WIDTHS[header.column.id] }}
                >
                  {header.isPlaceholder ? null : <FlexRender header={header} />}
                </div>
              )),
            )}
          </div>
          <div style={{ height: scrollHeight, position: "relative" }}>
            <div
              className={styles.window}
              style={{ top: HEADER_HEIGHT, height: bodyHeight }}
            >
              {rows.map((row, i) => (
                <div
                  key={row.id}
                  className={styles.row}
                  style={{
                    height: ROW_HEIGHT,
                    transform: `translateY(${(first - start + i) * ROW_HEIGHT + offset}px)`,
                  }}
                >
                  {row.getAllCells().map((cell) => (
                    <div
                      key={cell.id}
                      className={styles.cell}
                      style={{ width: COLUMN_WIDTHS[cell.column.id] }}
                    >
                      {row.original.id < 0 ? (
                        <span className={styles.skeleton} />
                      ) : (
                        <FlexRender cell={cell} />
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VirtualTable;
