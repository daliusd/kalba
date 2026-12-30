import { describe, expect, it } from 'vitest';
import type { Word } from '../engine/types';
import { countSame, matchCase, nextUnsure, setForm, toText } from './segments';
import { wav } from './wav';

const word = (w: string, form: string, unsure = false): Word => ({ word: w, form, likely: [], others: [], unsure });

describe('segments', () => {
  const text = [word('Namo', 'Namõ', true), ' ir ', word('namo', 'namõ'), ', ', word('lango', 'lángo', true), '.'];

  it('joins to the accented text', () => expect(toText(text)).toBe('Namõ ir namõ, lángo.'));

  it('changes one word, which is then sure', () => {
    const changed = setForm(text, 2, 'nãmo', false);
    expect(toText(changed)).toBe('Namõ ir nãmo, lángo.');
    expect(nextUnsure(setForm(text, 0, 'Nãmo', false), 0)).toBe(4);
  });

  it('changes every word of the same spelling and keeps capitals', () => {
    expect(countSame(text, 'namo')).toBe(2);
    expect(toText(setForm(text, 2, 'nãmo', true))).toBe('Nãmo ir nãmo, lángo.');
    expect(matchCase('NAMO', 'nãmo')).toBe('NÃMO');
    expect(matchCase('Ąžuolo', 'ą́žuolo')).toBe('Ą́žuolo');
  });

  it('goes round to the next unsure word', () => {
    expect(nextUnsure(text, -1)).toBe(0);
    expect(nextUnsure(text, 0)).toBe(4);
    expect(nextUnsure(text, 4)).toBe(0);
    expect(nextUnsure(['.'], -1)).toBe(-1);
  });
});

describe('wav', () => {
  it('writes a header, clipped samples and the AI note', async () => {
    const blob = wav(Float32Array.of(0, 1, -2), 22050);
    const bytes = await new Promise<ArrayBuffer>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(blob);
    });
    const view = new DataView(bytes);
    const ascii = new TextDecoder('latin1').decode(bytes);
    expect(ascii.slice(0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(bytes.byteLength - 8);
    expect(view.getUint32(24, true)).toBe(22050);
    expect([44, 46, 48].map((at) => view.getInt16(at, true))).toEqual([0, 32767, -32767]);
    expect(ascii).toContain('AI-generated');
  });
});
