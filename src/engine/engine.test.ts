// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { loadPyodide } from 'pyodide';
import { beforeAll, describe, expect, it } from 'vitest';
import createEspeak from './espeak/espeak.mjs';
import { Tokenizer } from './tokenizer';
import type { Segment, Word } from './types';

describe('Tokenizer', () => {
  const pieces = ['<s>', '<pad>', '</s>', '<unk>', '▁', '▁na', 'mo', '▁namo', 'm', 'o', '.'];
  const tokenizer = new Tokenizer({ pieces, scores: [0, 0, 0, 0, -3, -5, -5, -7, -8, -8, -4] });

  it('takes the best-scoring split', () => expect(tokenizer.word('namo')).toEqual([7]));
  it('joins neighbouring unknown letters', () => expect(tokenizer.word('xym')).toEqual([4, 3, 8]));
  it('says where each word starts', () =>
    expect(tokenizer.encode(['namo', '.'])).toEqual({ ids: [0, 7, 4, 10, 2], first: [1, 2] }));
  it('cuts what the model cannot take', () => {
    const { ids, first } = tokenizer.encode(Array(300).fill('namo'));
    expect(ids).toHaveLength(256);
    expect(ids.at(-1)).toBe(2);
    expect(first[253]).toBe(254);
    expect(first[254]).toBe(-1);
  });
});

/** The real Python code in Pyodide and the real espeak-ng, with a two-word lexicon and no neural model. */
describe('kalba.py', () => {
  type Kalba = Record<'plan' | 'accent' | 'speech' | 'add_logits' | 'start_phonemizer', (...args: unknown[]) => string>;
  let kalba: Kalba;
  let toPy: (x: unknown) => unknown;

  beforeAll(async () => {
    const pyodide = await loadPyodide();
    toPy = (x) => pyodide.toPy(x);
    const root = join(import.meta.dirname, '../../python');
    for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (!f.isFile() || f.parentPath.includes('__pycache__')) continue;
      const dir = join('/app', relative(root, f.parentPath));
      pyodide.FS.mkdirTree(dir);
      pyodide.FS.writeFile(join(dir, f.name), readFileSync(join(f.parentPath, f.name)));
    }
    const variant = (form: string, lemma: string, count: number, sig: string) =>
      `{"form":"${form}","lemma":"${lemma}","count":${count},"sigs":[${sig}]}`;
    const lexicon = [
      `lango\t0\t9\tlángo\tlangas\t[${variant('lángo', 'langas', 9, '["NOUN",{"Case":"Gen","Number":"Sing"},9]')}]`,
      `namo\t1\t10\tnamõ\tnamo\t[${variant('namõ', 'namo', 7, '["ADV",{},7]')},${variant('nãmo', 'namas', 3, '["NOUN",{"Case":"Gen","Number":"Sing"},3]')}]`,
    ].join('\n');
    kalba = pyodide.runPython(`
import sys
sys.path.insert(0, "/app")
from kalba import Kalba
lambda text: Kalba(text.encode())
`)(lexicon);
    const espeak = await createEspeak();
    expect(espeak.ccall('bridge_init', 'number', ['string', 'string'], ['/espeak-ng-data', 'lt'])).toBe(0);
    kalba.start_phonemizer((t: unknown) => espeak.ccall('bridge_phonemes', 'string', ['string'], [t]));
  }, 60000);

  const accent = (text: string, neural = false): Segment[] => JSON.parse(kalba.accent(text, neural));
  const words = (segments: Segment[]) => segments.filter((s): s is Word => typeof s !== 'string');

  it('returns the text in order, with choices for each word', () => {
    const segments = accent('Namo, 2 lango!\n\nNamo.');
    expect(segments.map((s) => (typeof s === 'string' ? s : s.word)).join('')).toBe('Namo, 2 lango!\n\nNamo.');
    const [namo, lango] = words(segments);
    expect(namo.likely.map((c) => c.form)).toEqual(['Namõ', 'Nãmo']);
    expect(namo.likely[1].note).toBe('namas, daiktavardis vns. kilm.');
    expect(namo.unsure).toBe(true);
    expect(lango).toMatchObject({ form: 'lángo', unsure: false });
    expect(lango.others).toContain('langõ');
  });

  it('keeps the stress marks the user wrote', () => {
    const [namo] = words(accent('nãmo lango'));
    expect(namo).toMatchObject({ word: 'namo', form: 'nãmo', unsure: false });
  });

  it('asks for predictions, then uses them', () => {
    const [tokens] = JSON.parse(kalba.plan('Namo lango.'));
    expect(tokens).toEqual(['Namo', 'lango', '.']);
    // class = 1 + syllable * 3 + accent; put all weight on the first syllable's third accent (tilde)
    const row = Array.from({ length: 40 }, (_, i) => (i === 3 ? 20 : 0));
    kalba.add_logits(JSON.stringify(tokens), toPy([row, undefined, row]));
    expect(words(accent('Namo lango.', true))[0].form).toBe('Nãmo');
  });

  it('gives the voice different input for namõ and nãmo, one per sentence', () => {
    const [a] = JSON.parse(kalba.speech('namõ.'));
    const [b, c] = JSON.parse(kalba.speech('nãmo. Kar̃tas.'));
    expect(a.ids).not.toEqual(b.ids);
    expect(a.ids[0]).toBe(1);
    expect(a.ids.at(-1)).toBe(2);
    expect(c.scale).toHaveLength(c.ids.length);
    expect(Math.max(...c.scale)).toBe(1.8); // the r̃ is held longer
  });
});
