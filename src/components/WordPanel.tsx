import type { Word } from '../engine/types';

type Props = {
  word: Word;
  same: number;
  everywhere: boolean;
  onEverywhere: (on: boolean) => void;
  onChoose: (form: string) => void;
  onNext: (() => void) | null;
  onClose: () => void;
};

export default function WordPanel({ word, same, everywhere, onEverywhere, onChoose, onNext, onClose }: Props) {
  const choice = (form: string, note?: string, prob?: number | null) => (
    <button key={form} type="button" className="choice" aria-pressed={form === word.form} onClick={() => onChoose(form)}>
      <span className="choice-form" lang="lt">
        {form}
      </span>
      {(note || prob != null) && (
        <span className="choice-note">
          {note}
          {note && prob != null && ' · '}
          {prob != null && `${Math.round(prob * 100)} %`}
        </span>
      )}
    </button>
  );
  return (
    <section className="panel" aria-label={`Žodžio „${word.word}“ kirtis`}>
      <div className="panel-head">
        <h3>„{word.word}“</h3>
        <button type="button" className="link" onClick={onClose}>
          Uždaryti
        </button>
      </div>
      {word.likely.length > 0 && <div className="choices">{word.likely.map((c) => choice(c.form, c.note, c.prob))}</div>}
      <p className="choices-title">{word.likely.length > 0 ? 'Kiti galimi kirčiai' : 'Galimi kirčiai'}</p>
      <div className="choices">
        {word.others.map((form) => choice(form))}
        <button
          type="button"
          className="choice"
          aria-pressed={word.form === word.word}
          onClick={() => onChoose(word.word)}
        >
          <span className="choice-form">be kirčio</span>
        </button>
      </div>
      <div className="panel-foot">
        {same > 1 && (
          <label>
            <input type="checkbox" checked={everywhere} onChange={(e) => onEverywhere(e.target.checked)} /> Keisti visus
            tokius žodžius ({same})
          </label>
        )}
        {onNext && (
          <button type="button" className="link" onClick={onNext}>
            Kitas abejotinas →
          </button>
        )}
      </div>
    </section>
  );
}
