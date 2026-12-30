import type { Segment, Word } from '../engine/types';

export const isWord = (s: Segment): s is Word => typeof s !== 'string';

export const toText = (segments: Segment[]) => segments.map((s) => (isWord(s) ? s.form : s)).join('');

const key = (word: string) => word.toLowerCase();

export const countSame = (segments: Segment[], word: string) =>
  segments.filter((s) => isWord(s) && key(s.word) === key(word)).length;

/** Gives `form` the capital letters of `word`; stress marks are not letters. */
export function matchCase(word: string, form: string): string {
  if (word.length > 1 && word === word.toUpperCase()) return form.toUpperCase();
  return word[0] === word[0].toLowerCase() ? form.toLowerCase() : form[0].toUpperCase() + form.slice(1).toLowerCase();
}

/** Sets the stress of the word at `index`, or of every word spelled the same. A chosen form is no longer unsure. */
export function setForm(segments: Segment[], index: number, form: string, everywhere: boolean): Segment[] {
  const target = segments[index];
  if (!isWord(target)) return segments;
  return segments.map((s, i) => {
    if (i === index) return { ...target, form, unsure: false };
    if (!everywhere || !isWord(s) || key(s.word) !== key(target.word)) return s;
    return { ...s, form: matchCase(s.word, form), unsure: false };
  });
}

/** The next unsure word after `from`, going round to the start. -1 if there is none. */
export function nextUnsure(segments: Segment[], from: number): number {
  for (let k = 1; k <= segments.length; k++) {
    const i = (from + k + segments.length) % segments.length;
    const s = segments[i];
    if (isWord(s) && s.unsure) return i;
  }
  return -1;
}
