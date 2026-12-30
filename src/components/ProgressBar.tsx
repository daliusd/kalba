import type { Progress } from '../engine/types';

const mb = (bytes: number) => Math.round(bytes / 1e6);

export default function ProgressBar({ label, loaded, total }: Progress) {
  const download = total > 100_000;
  return (
    <div className="progress" role="status">
      <span>
        {label}
        {total > 0 && (download ? `: ${mb(loaded)} iš ${mb(total)} MB` : `: ${loaded + 1} iš ${total}`)}…
      </span>
      {total > 0 ? <progress value={loaded} max={total} /> : <progress />}
    </div>
  );
}
