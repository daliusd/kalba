import type { Mode, Progress, Request, Response, Segment } from './types';

type Handler = (response: Response) => void;
type Unsent = Request extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never;

let worker: Worker | null = null;
let nextId = 1;
const handlers = new Map<number, Handler>();

function start(): Worker {
  const started = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  started.onmessage = ({ data }: MessageEvent<Response>) => handlers.get(data.id)?.(data);
  started.onerror = (event) => {
    // The worker itself died, most likely out of memory: fail what waits and start afresh next time.
    const waiting = [...handlers];
    handlers.clear();
    worker = null;
    for (const [id, handler] of waiting) handler({ id, type: 'error', message: event.message || 'Pritrūko atminties' });
  };
  return started;
}

function request(message: Unsent, onResponse: Handler): Promise<Response> {
  worker ??= start();
  const id = nextId++;
  return new Promise((resolve, reject) => {
    handlers.set(id, (response) => {
      onResponse(response);
      if (response.type === 'error') reject(new Error(response.message));
      else if (response.type === 'accented' || response.type === 'spoken') resolve(response);
      else return;
      handlers.delete(id);
    });
    worker!.postMessage({ ...message, id });
  });
}

export async function accent(
  text: string,
  mode: Mode,
  onProgress: (p: Progress) => void,
): Promise<{ segments: Segment[]; device: string }> {
  const response = await request({ type: 'accent', text, mode }, (r) => r.type === 'progress' && onProgress(r.progress));
  if (response.type !== 'accented') throw new Error('Netikėtas atsakymas');
  return response;
}

/** Resolves with the whole recording. */
export async function speak(text: string, pace: number, onProgress: (p: Progress) => void): Promise<Float32Array> {
  const chunks: Float32Array[] = [];
  await request({ type: 'speak', text, pace }, (r) => {
    if (r.type === 'progress') onProgress(r.progress);
    if (r.type === 'audio') chunks.push(r.samples);
  });
  const all = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}
