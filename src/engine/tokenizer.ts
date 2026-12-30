/** Scores of XLM-RoBERTa's SentencePiece unigram model, cut to the pieces Lithuanian uses; the id is the index. */
export type Vocab = { pieces: string[]; scores: number[] };

const BOS = 0;
const EOS = 2;
const UNK = 3;
const MAX_IDS = 256; // the length kirtis truncates at

export class Tokenizer {
  private ids = new Map<string, number>();
  private longest = 1;
  private unkScore: number;

  constructor(private vocab: Vocab) {
    vocab.pieces.forEach((piece, id) => {
      this.ids.set(piece, id);
      this.longest = Math.max(this.longest, piece.length);
    });
    this.unkScore = vocab.scores.reduce((a, b) => Math.min(a, b), 0) - 10;
  }

  /** The best-scoring split of one word (Viterbi). */
  word(word: string): number[] {
    const chars = [...('▁' + word.normalize('NFKC'))];
    const n = chars.length;
    const score = new Array<number>(n + 1).fill(-Infinity);
    const from = new Array<number>(n + 1).fill(0);
    const id = new Array<number>(n + 1).fill(UNK);
    score[0] = 0;
    for (let i = 0; i < n; i++) {
      let piece = '';
      for (let j = i + 1; j <= n && piece.length < this.longest; j++) {
        piece += chars[j - 1];
        const known = this.ids.get(piece);
        if (known === undefined && j > i + 1) continue;
        const s = score[i] + (known === undefined ? this.unkScore : this.vocab.scores[known]);
        if (s > score[j]) {
          score[j] = s;
          from[j] = i;
          id[j] = known ?? UNK;
        }
      }
    }
    const out: number[] = [];
    for (let j = n; j > 0; j = from[j]) {
      if (id[j] !== UNK || out[0] !== UNK) out.unshift(id[j]); // neighbouring unknowns count as one
    }
    return out;
  }

  /** Model input for a sentence, and where each word's first piece is (-1: cut off). */
  encode(words: string[]): { ids: number[]; first: number[] } {
    const ids = [BOS];
    const first: number[] = [];
    for (const word of words) {
      first.push(ids.length < MAX_IDS - 1 ? ids.length : -1);
      ids.push(...this.word(word));
    }
    ids.length = Math.min(ids.length, MAX_IDS - 1);
    ids.push(EOS);
    return { ids, first };
  }
}
