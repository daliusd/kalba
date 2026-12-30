/** Where the models are. The revision is pinned, so a cached file never goes stale. */
const REPO = 'daliusd/kalba-web';
const REVISION = '87033a123fb0b53f0bd6b927d597dbecc5e3716a';
const LOCAL = import.meta.env.VITE_MODELS_URL as string | undefined;

export const modelUrl = (file: string) =>
  LOCAL ? `${LOCAL}/${file}` : `https://huggingface.co/${REPO}/resolve/${REVISION}/${file}`;

export const MODEL_CACHE = `kalba-models-${REVISION}`;

/** Bytes, for the progress bar: Hugging Face's CDN does not always send a length. */
export const SIZES: Record<string, number> = {
  'accent.q4.onnx': 222_104_898,
  'accent.vocab.json': 509_855,
  'lexicon.tsv.gz': 5_326_141,
  'sau.onnx': 63_516_119,
};

export const SAMPLE_RATE = 22_050;
/** Chosen by ear for SAU in lithuanian-tts-research: noise, pace, noise of the sound lengths. */
export const VOICE = { noise: 0.667, length: 1.1, noiseW: 0.5 };
