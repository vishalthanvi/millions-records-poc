import { useCallback, useState } from "react";
import ExportButton from "./components/ExportButton";
import VirtualTable from "./components/VirtualTable";
import styles from "./App.module.scss";
import { useDebounce } from "./hooks/useDebounce";
import { useEmployees } from "./hooks/useEmployees";

const App = () => {
  const [search, setSearch] = useState("");
  const query = useDebounce(search.trim());
  const [range, setRange] = useState({ start: 0, end: 0 });
  const { total, error, rows } = useEmployees(query, range.start, range.end);

  const onRangeChange = useCallback(
    (start: number, end: number) =>
      setRange((r) =>
        r.start === start && r.end === end ? r : { start, end },
      ),
    [],
  );

  return (
    <div className={styles.page}>
      <div className={styles.toolbar}>
        <input
          className={styles.search}
          type="search"
          placeholder="Search by name, city, status..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <ExportButton />
      </div>
      <VirtualTable
        key={query}
        total={total}
        error={error}
        rows={rows}
        rowsStart={range.start}
        onRangeChange={onRangeChange}
      />
    </div>
  );
};

export default App;
