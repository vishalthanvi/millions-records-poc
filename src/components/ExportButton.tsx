import { useEffect, useState } from "react";
import ProgressBar from "./ProgressBar";
import styles from "./ExportButton.module.scss";

const endpoint = "/api/employees/export";

type ExportState =
  | { phase: "idle" }
  | { phase: "saving"; id: string; percent: number }
  | { phase: "done"; seconds: string }
  | { phase: "error"; message: string };

export default function ExportButton() {
  const [state, setState] = useState<ExportState>({ phase: "idle" });
  const saving = state.phase === "saving";
  const activeId = saving ? state.id : null;

  function exportAll() {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, "0")).join("");
    const now = new Date();
    const date = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString().slice(0, 10);
    const link = document.createElement("a");
    link.href = `${endpoint}?id=${id}&date=${date}`;
    link.download = `employees_${date}.csv`;
    link.click();
    setState({ phase: "saving", id, percent: 0 });
  }

  useEffect(() => {
    if (!activeId) return;
    const id = activeId;
    const controller = new AbortController();
    let timer: number;
    let missing = 0;

    async function poll() {
      try {
        const response = await fetch(`${endpoint}/progress?id=${id}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const progress = await response.json();
        if (controller.signal.aborted) return;
        if (progress?.failed) {
          setState({ phase: "error", message: "Transfer interrupted. Check Downloads." });
          return;
        }
        if (progress?.percent === 100) {
          setState({ phase: "done", seconds: progress.seconds });
          return;
        }
        if (progress) {
          setState({ phase: "saving", id, percent: progress.percent });
        } else if (++missing >= 40) {
          throw new Error();
        }
        timer = window.setTimeout(poll, 250);
      } catch {
        if (!controller.signal.aborted) {
          setState({ phase: "error", message: "Progress unavailable. Check Downloads." });
        }
      }
    }

    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [activeId]);

  return (
    <>
      <button className={styles.button} onClick={exportAll} disabled={saving}>
        {saving ? "Exporting…" : "Export all (CSV)"}
      </button>
      <div className={styles.status}>
        {saving && <ProgressBar label="Exporting all records" percent={state.percent} />}
        {state.phase === "done" && (
          <ProgressBar label={`Sent to browser in ${state.seconds} s`} percent={100} />
        )}
        {state.phase === "error" && <span role="alert">{state.message}</span>}
      </div>
    </>
  );
}
