export type Candidate = { form: string; prob: number | null; note: string };

export type Word = {
  word: string;
  form: string;
  /** Forms kirtis or its lexicon knows, the chosen one first. */
  likely: Candidate[];
  /** Every other stress Lithuanian spelling allows for the word. */
  others: string[];
  unsure: boolean;
};

/** Text between words stays a plain string. */
export type Segment = string | Word;

export type Mode = 'precise' | 'light';

export type Progress = { label: string; loaded: number; total: number };

export type Request =
  | { id: number; type: 'accent'; text: string; mode: Mode }
  | { id: number; type: 'speak'; text: string; pace: number };

export type Response =
  | { id: number; type: 'progress'; progress: Progress }
  | { id: number; type: 'accented'; segments: Segment[]; device: string }
  | { id: number; type: 'audio'; samples: Float32Array; index: number; count: number }
  | { id: number; type: 'spoken' }
  | { id: number; type: 'error'; message: string };
