/// <reference lib="webworker" />
/* Everything heavy happens here: Python (kirtis and Piper's phonemizer) in Pyodide, espeak-ng, and the two
   neural networks in ONNX Runtime. The page only sends text and gets segments or sound back. */
import * as ort from 'onnxruntime-web/webgpu';
import createEspeak from './espeak/espeak.mjs';
import espeakWasm from './espeak/espeak.wasm?url';
import { VOICE } from './config';
import { download } from './download';
import { Tokenizer } from './tokenizer';
import type { Mode, Progress, Request, Response, Segment } from './types';

type Report = (p: Progress) => void;
type Kalba = {
  plan(text: string): string;
  add_logits(tokens: string, logits: unknown): void;
  accent(text: string, neural: boolean): string;
  start_phonemizer(getPhonemes: (text: string) => string): void;
  speech(text: string): string;
};
type Accenter = { session: ort.InferenceSession; tokenizer: Tokenizer; device: string };

const base = new URL(import.meta.env.BASE_URL, self.location.origin).href;
ort.env.wasm.wasmPaths = `${base}ort/`;

/** Starts once; a failed start may be tried again. */
function once<T>(start: (report: Report) => Promise<T>) {
  let running: Promise<T> | null = null;
  return (report: Report) =>
    (running ??= start(report).catch((error) => {
      running = null;
      throw error;
    }));
}

const python = once(async (report) => {
  report({ label: 'Kirčiavimo taisyklės', loaded: 0, total: 0 });
  const [{ loadPyodide }, lexicon, code] = await Promise.all([
    import(/* @vite-ignore */ `${base}pyodide/pyodide.mjs`) as Promise<typeof import('pyodide')>,
    download('lexicon.tsv.gz', 'Kirčiuotas žodynas', report),
    fetch(`${base}python.tar`).then((r) => {
      if (!r.ok) throw new Error(`python.tar: ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  const pyodide = await loadPyodide({ indexURL: `${base}pyodide/` });
  pyodide.unpackArchive(code, 'tar', { extractDir: '/home/pyodide/app' });
  const start = pyodide.runPython(`
import sys, gzip
sys.path.insert(0, "/home/pyodide/app")
from kalba import Kalba
lambda data: Kalba(gzip.decompress(data.to_bytes()))
`);
  return { pyodide, kalba: start(lexicon) as Kalba };
});

const accenter = once(async (report): Promise<Accenter> => {
  const vocab = await download('accent.vocab.json', 'Kirčiavimo modelis', () => {});
  const model = await download('accent.q4.onnx', 'Kirčiavimo modelis', report);
  report({ label: 'Paleidžiamas kirčiavimo modelis', loaded: 0, total: 0 });
  const tokenizer = new Tokenizer(JSON.parse(new TextDecoder().decode(vocab)));
  if (await hasGpu()) {
    try {
      const session = await ort.InferenceSession.create(model, { executionProviders: ['webgpu'] });
      await run(session, tokenizer.encode(['Labas', '.']).ids); // some drivers only fail when used
      return { session, tokenizer, device: 'GPU' };
    } catch (error) {
      console.warn('WebGPU failed, using the CPU', error);
    }
  }
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  return { session, tokenizer, device: 'CPU' };
});

const voice = once(async (report) => {
  const model = await download('sau.onnx', 'Balsas SAU', report);
  const { kalba } = await python(report);
  const espeak = await createEspeak({ locateFile: () => espeakWasm });
  if (espeak.ccall('bridge_init', 'number', ['string', 'string'], ['/espeak-ng-data', 'lt']) !== 0) {
    throw new Error('espeak-ng nepasileido');
  }
  kalba.start_phonemizer((text) => espeak.ccall('bridge_phonemes', 'string', ['string'], [text]) as string);
  // The CPU is faster than real time here, and gives the same sound on every machine.
  return ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
});

async function hasGpu(): Promise<boolean> {
  try {
    return (await (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu?.requestAdapter()) != null;
  } catch {
    return false;
  }
}

async function run(session: ort.InferenceSession, ids: number[]) {
  const input = new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]);
  const { logits } = await session.run({ input_ids: input });
  const data = (await logits.getData()) as Float32Array;
  const width = logits.dims[2];
  logits.dispose();
  return (at: number) => Array.from(data.subarray(at * width, (at + 1) * width));
}

async function accent(text: string, mode: Mode, report: Report): Promise<{ segments: Segment[]; device: string }> {
  const { pyodide, kalba } = await python(report);
  let device = 'CPU';
  if (mode === 'precise') {
    const model = await accenter(report);
    device = model.device;
    const sentences: string[][] = JSON.parse(kalba.plan(text));
    for (const [n, tokens] of sentences.entries()) {
      report({ label: 'Kirčiuojama', loaded: n, total: sentences.length });
      const { ids, first } = model.tokenizer.encode(tokens);
      const row = await run(model.session, ids);
      const logits = pyodide.toPy(first.map((at) => (at < 0 ? undefined : row(at))));
      kalba.add_logits(JSON.stringify(tokens), logits);
      logits.destroy();
    }
  }
  return { segments: JSON.parse(kalba.accent(text, mode === 'precise')), device };
}

async function speak(text: string, pace: number, report: Report, send: (samples: Float32Array, n: number, of: number) => void) {
  const session = await voice(report);
  const { kalba } = await python(report);
  const sentences: { ids: number[]; scale: number[] }[] = JSON.parse(kalba.speech(text));
  for (const [n, { ids, scale }] of sentences.entries()) {
    report({ label: 'Įgarsinama', loaded: n, total: sentences.length });
    const { output } = await session.run({
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor('float32', Float32Array.of(VOICE.noise, VOICE.length / pace, VOICE.noiseW), [3]),
      dur_scale: new ort.Tensor('float32', Float32Array.from(scale), [1, 1, scale.length]),
    });
    send(Float32Array.from(output.data as Float32Array), n, sentences.length);
  }
}

const post = (message: Response, transfer: Transferable[] = []) => self.postMessage(message, { transfer });

// One request at a time: both sessions and Python are shared.
let queue: Promise<void> = Promise.resolve();
self.onmessage = ({ data }: MessageEvent<Request>) => {
  queue = queue.then(() => handle(data));
};

async function handle(request: Request) {
  const { id } = request;
  const report: Report = (progress) => post({ id, type: 'progress', progress });
  try {
    if (request.type === 'accent') {
      post({ id, type: 'accented', ...(await accent(request.text, request.mode, report)) });
    } else {
      await speak(request.text, request.pace, report, (samples, index, count) =>
        post({ id, type: 'audio', samples, index, count }, [samples.buffer]),
      );
      post({ id, type: 'spoken' });
    }
  } catch (error) {
    console.error(error);
    post({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
