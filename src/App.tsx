import { useEffect, useState } from 'react';
import AccentedText from './components/AccentedText';
import ProgressBar from './components/ProgressBar';
import WordPanel from './components/WordPanel';
import { accent, speak } from './engine/client';
import { SAMPLE_RATE } from './engine/config';
import type { Mode, Progress, Segment } from './engine/types';
import { countSame, isWord, nextUnsure, setForm, toText } from './lib/segments';
import { usePersistentState } from './lib/storage';
import { wav } from './lib/wav';

const EXAMPLE =
  'Vakare jis grįžo namo ir atsisėdo prie seno namo lango. Kaimynė atnešė sūrio ir paklausė, ar jis klausė naujos dainos.';
const isPhone = () => /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);

export default function App() {
  const [text, setText] = usePersistentState('text', EXAMPLE, (v) => typeof v === 'string');
  const [mode, setMode] = usePersistentState<Mode>('mode', isPhone() ? 'light' : 'precise', (v) =>
    ['precise', 'light'].includes(v as string),
  );
  const [segments, setSegments] = usePersistentState<Segment[]>('segments', [], Array.isArray);
  const [pace, setPace] = usePersistentState('pace', 1, (v) => typeof v === 'number' && v >= 0.7 && v <= 1.4);
  const [selected, setSelected] = useState<number | null>(null);
  const [everywhere, setEverywhere] = useState(false);
  const [busy, setBusy] = useState<'accent' | 'speak' | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [device, setDevice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [audio, setAudio] = useState<{ url: string; of: string } | null>(null);
  useEffect(() => () => void (audio && URL.revokeObjectURL(audio.url)), [audio]);

  // Keep the chosen word clear of the panel that sticks to the bottom (see scroll-margin in styles.css).
  useEffect(() => {
    if (selected !== null) {
      document.getElementById(`word-${selected}`)?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  }, [selected]);

  const accented = toText(segments);
  const unsure = segments.filter((s) => isWord(s) && s.unsure).length;
  const word = selected === null ? undefined : segments[selected];

  async function work(kind: 'accent' | 'speak', job: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    setProgress(null);
    try {
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  }

  const onAccent = () =>
    work('accent', async () => {
      const result = await accent(text, mode, setProgress);
      setSegments(result.segments);
      setDevice(mode === 'precise' ? result.device : null);
      setSelected(null);
      setEverywhere(false);
    });

  const onSpeak = () =>
    work('speak', async () => {
      const samples = await speak(accented, pace, setProgress);
      setAudio({ url: URL.createObjectURL(wav(samples, SAMPLE_RATE)), of: accented });
    });

  function select(index: number) {
    setSelected(index === selected ? null : index);
    setEverywhere(false);
  }

  function goToUnsure() {
    const next = nextUnsure(segments, selected ?? -1);
    if (next < 0) return;
    setSelected(next);
    setEverywhere(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(accented);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Naršyklė neleido kopijuoti.');
    }
  }

  return (
    <div className="container">
      <header className="masthead">
        <p className="kicker">
          <a href="https://ffff.lt">ffff.lt</a> / kalba
        </p>
        <h1>
          Ka<span className="tilde">l</span>ba
        </h1>
        <p className="lede">
          Įklijuokite lietuvišką tekstą, patikrinkite kirčius ir paverskite jį garsu. Viskas vyksta jūsų naršyklėje:
          tekstas niekur nesiunčiamas.
        </p>
      </header>

      <main>
        <section aria-labelledby="step-text">
          <h2 id="step-text">1. Tekstas</h2>
          <textarea
            aria-labelledby="step-text"
            lang="lt"
            rows={7}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Įklijuokite tekstą…"
          />
          {/\d/.test(text) && (
            <p className="hint">
              Skaičius geriau parašyti žodžiais („2 kartus“ → „du kartus“): balsas dažnai suklysta parinkdamas jų galūnes.
            </p>
          )}
          <fieldset>
            <legend>Kirčiavimas</legend>
            <label>
              <input type="radio" name="mode" checked={mode === 'precise'} onChange={() => setMode('precise')} />
              <span>
                <strong>Tikslus</strong>: neuroninis modelis, teisingi apie 97 žodžiai iš 100. Pirmą kartą atsisiunčia
                apie 230 MB.
              </span>
            </label>
            <label>
              <input type="radio" name="mode" checked={mode === 'light'} onChange={() => setMode('light')} />
              <span>
                <strong>Lengvas</strong>: tik žodynas, teisingi apie 90 žodžių iš 100. Atsisiunčia apie 5 MB, tinka
                telefonams.
              </span>
            </label>
          </fieldset>
          <button type="button" className="primary" disabled={busy !== null || !text.trim()} onClick={onAccent}>
            Sukirčiuoti
          </button>
          {busy === 'accent' && <ProgressBar {...(progress ?? { label: 'Ruošiamasi', loaded: 0, total: 0 })} />}
        </section>

        {segments.length > 0 && (
          <section aria-labelledby="step-accents">
            <h2 id="step-accents">2. Kirčiai</h2>
            <p className="hint">
              Spustelėkite žodį, jei jo kirtis neteisingas.{' '}
              {unsure > 0 && (
                <>
                  <span className="word-unsure">Pažymėtus</span> žodžius ({unsure}) verta patikrinti.{' '}
                  <button type="button" className="link" onClick={goToUnsure}>
                    Rodyti abejotiną
                  </button>
                </>
              )}
            </p>
            <AccentedText segments={segments} selected={selected} onSelect={select} />
            {word && isWord(word) && selected !== null && (
              <WordPanel
                word={word}
                same={countSame(segments, word.word)}
                everywhere={everywhere}
                onEverywhere={setEverywhere}
                onChoose={(form) => setSegments(setForm(segments, selected, form, everywhere))}
                onNext={nextUnsure(segments, selected) >= 0 ? goToUnsure : null}
                onClose={() => setSelected(null)}
              />
            )}
            <button type="button" onClick={copy}>
              {copied ? 'Nukopijuota' : 'Kopijuoti sukirčiuotą tekstą'}
            </button>
            {device && <span className="aside">Modelis veikė su {device}.</span>}
          </section>
        )}

        {segments.length > 0 && (
          <section aria-labelledby="step-sound">
            <h2 id="step-sound">3. Garsas</h2>
            <label className="pace">
              Greitis
              <input
                type="range"
                min={0.7}
                max={1.4}
                step={0.1}
                value={pace}
                onChange={(e) => setPace(Number(e.target.value))}
              />
              <output>{pace.toFixed(1).replace('.', ',')}×</output>
            </label>
            <button type="button" className="primary" disabled={busy !== null} onClick={onSpeak}>
              Įgarsinti
            </button>
            {busy === 'speak' && <ProgressBar {...(progress ?? { label: 'Ruošiamasi', loaded: 0, total: 0 })} />}
            {audio && (
              <div className="player">
                <audio controls autoPlay src={audio.url} aria-label="Įgarsintas tekstas" />
                <a href={audio.url} download="kalba.wav">
                  Atsisiųsti WAV
                </a>
                {audio.of !== accented && <p className="hint">Kirčiai pakeisti: įgarsinkite iš naujo.</p>}
              </div>
            )}
            <p className="hint">
              Balsas dirbtinis (DI), ne žmogaus įrašas. Skelbdami garsą viešai, tai nurodykite.{' '}
              <a href="https://huggingface.co/daliusd/lt_LT-sau-medium/blob/main/LICENSE">Balso licencija</a> draudžia kai
              kuriuos naudojimo būdus. Pirmą kartą atsisiunčia apie 64 MB.
            </p>
          </section>
        )}

        {error && (
          <p className="error" role="alert">
            Nepavyko: {error}
            {mode === 'precise' && busy === null && ' Jei įrenginiui trūksta atminties, išbandykite lengvą kirčiavimą.'}
          </p>
        )}
      </main>

      <footer>
        <p>
          Kirčiuoja <a href="https://github.com/Algiras/kirtis">kirtis</a> ir{' '}
          <a href="https://huggingface.co/kristijonas/banano-kirtis-v2">Banano-kirtis-v2</a>, kalba{' '}
          <a href="https://huggingface.co/daliusd/lt_LT-sau-medium">SAU</a> balsas (Piper, espeak-ng). Šaltinio kodas (GPL-3.0),
          autoriai ir licencijos: <a href="https://github.com/daliusd/kalba">GitHub</a>.
        </p>
      </footer>
    </div>
  );
}
