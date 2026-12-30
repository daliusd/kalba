// Puts into public/ what the worker loads by address: Pyodide, ONNX Runtime's WebAssembly, and python/ as a tar.
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const from = (...p) => join(root, 'node_modules', ...p);
const to = (...p) => join(root, 'public', ...p);

function copy(source, target, names) {
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  for (const name of names) copyFileSync(join(source, name), join(target, name));
}
copy(from('pyodide'), to('pyodide'), [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'python_stdlib.zip',
  'pyodide-lock.json',
]);
copy(from('onnxruntime-web', 'dist'), to('ort'), [
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
]);

/** A minimal ustar archive: names under 100 bytes, no owners, no times, so the result is reproducible. */
function tar(dir) {
  const blocks = [];
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !f.parentPath.includes('__pycache__') && !f.name.startsWith('.'))
    .map((f) => join(f.parentPath, f.name))
    .sort();
  for (const file of files) {
    const name = relative(dir, file);
    if (Buffer.byteLength(name) > 100) throw new Error(`name too long for tar: ${name}`);
    const data = readFileSync(file);
    const header = Buffer.alloc(512);
    header.write(name, 0);
    header.write('0000644\0', 100);
    header.write('0000000\0', 108);
    header.write('0000000\0', 116);
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('00000000000\0', 136);
    header.write('        ', 148);
    header.write('0', 156);
    header.write('ustar\x0000', 257);
    header.write(`${header.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(header, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}
writeFileSync(to('python.tar'), tar(join(root, 'python')));
