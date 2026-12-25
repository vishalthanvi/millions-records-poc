import styles from "./ProgressBar.module.scss";

type Props = {
  label: string;
  percent: number;
};

export default function ProgressBar({ label, percent }: Props) {
  return (
    <div className={styles.container}>
      <span role="status">{label}</span>
      <progress aria-label="CSV export" max={100} value={percent} />
      <span>{percent}%</span>
    </div>
  );
}
