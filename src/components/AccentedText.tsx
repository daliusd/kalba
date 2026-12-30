import type { Segment } from '../engine/types';
import { isWord } from '../lib/segments';

type Props = { segments: Segment[]; selected: number | null; onSelect: (index: number) => void };

export default function AccentedText({ segments, selected, onSelect }: Props) {
  return (
    <p className="accented" lang="lt">
      {segments.map((s, i) =>
        isWord(s) ? (
          <button
            key={i}
            id={`word-${i}`}
            type="button"
            className={`word${s.unsure ? ' word-unsure' : ''}`}
            aria-pressed={i === selected}
            title={s.unsure ? 'Patikrinkite: kirčiuoklė neužtikrinta' : undefined}
            onClick={() => onSelect(i)}
          >
            {s.form}
          </button>
        ) : (
          s
        ),
      )}
    </p>
  );
}
