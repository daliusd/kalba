import { MODEL_CACHE, SIZES, modelUrl } from './config';
import type { Progress } from './types';

/** Fetches a model file once; later visits read it from the browser's cache. */
export async function download(file: string, label: string, report: (p: Progress) => void): Promise<Uint8Array> {
  const url = modelUrl(file);
  const cache = await openCache();
  const cached = await cache?.match(url);
  if (cached) return new Uint8Array(await cached.arrayBuffer());

  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Nepavyko atsisiųsti ${file} (${response.status})`);
  const total = SIZES[file];
  let bytes = new Uint8Array(total);
  let loaded = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (loaded + value.length > bytes.length) {
      const bigger = new Uint8Array((loaded + value.length) * 2);
      bigger.set(bytes.subarray(0, loaded));
      bytes = bigger;
    }
    bytes.set(value, loaded);
    loaded += value.length;
    report({ label, loaded, total });
  }
  // A cut connection can end the stream early without an error; do not keep half a model.
  if (loaded !== total) throw new Error(`${file}: atsisiųsta ${loaded} iš ${total} baitų. Bandykite dar kartą.`);
  try {
    await cache?.put(url, new Response(bytes, { headers: { 'Content-Length': String(loaded) } }));
  } catch {
    // Out of quota: the page works, the next visit downloads again.
  }
  return bytes;
}

async function openCache(): Promise<Cache | null> {
  try {
    for (const name of await caches.keys()) {
      if (name.startsWith('kalba-models-') && name !== MODEL_CACHE) await caches.delete(name);
    }
    return await caches.open(MODEL_CACHE);
  } catch {
    return null; // private mode, or not a secure context
  }
}
