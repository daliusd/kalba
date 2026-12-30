const NOTE = 'AI-generated speech: SAU voice, kalba.ffff.lt';

/** 16-bit mono WAV. A comment in the file says the speech is synthetic, as the voice's licence asks. */
export function wav(samples: Float32Array, rate: number): Blob {
  const note = NOTE.padEnd(NOTE.length + 2 - (NOTE.length % 2), '\0');
  const dataBytes = samples.length * 2;
  const listBytes = 12 + note.length;
  const view = new DataView(new ArrayBuffer(44 + dataBytes + 8 + listBytes));
  let at = 0;
  const text = (s: string) => [...s].forEach((c) => view.setUint8(at++, c.charCodeAt(0)));
  const u32 = (n: number) => (view.setUint32(at, n, true), (at += 4));
  const u16 = (n: number) => (view.setUint16(at, n, true), (at += 2));
  text('RIFF');
  u32(view.byteLength - 8);
  text('WAVEfmt ');
  u32(16);
  u16(1);
  u16(1);
  u32(rate);
  u32(rate * 2);
  u16(2);
  u16(16);
  text('data');
  u32(dataBytes);
  for (const x of samples) {
    view.setInt16(at, Math.max(-1, Math.min(1, x)) * 32767, true);
    at += 2;
  }
  text('LIST');
  u32(listBytes);
  text('INFOICMT');
  u32(note.length);
  text(note);
  return new Blob([view.buffer], { type: 'audio/wav' });
}
