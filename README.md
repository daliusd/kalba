# Kalba

Lithuanian text to speech with correct stress, entirely in the browser: paste a text, let
[kirtis](https://github.com/Algiras/kirtis) mark the stress, fix any word with a click, and listen to it in the
[SAU](https://huggingface.co/daliusd/lt_LT-sau-medium) voice. No servers, no accounts: the text never leaves the
visitor's computer.

Made for **https://kalba.ffff.lt** (the site itself is in Lithuanian).

## How it works

Everything heavy runs in one web worker (`src/engine/worker.ts`):

| Step | What runs |
| --- | --- |
| Stress | kirtis in [Pyodide](https://pyodide.org), unmodified, with a 5 MB lexicon |
| Stress model | Banano-kirtis-v2 shrunk from 2.2 GB to 222 MB, in ONNX Runtime Web: on the GPU (WebGPU) if there is one, else on the CPU |
| Phonemes | Piper's Lithuanian phonemizer and `piper_accented.py` in Pyodide, with espeak-ng compiled to WebAssembly |
| Voice | SAU (64 MB) in ONNX Runtime Web, on the CPU |

`python/kalba.py` joins the Python parts. kirtis asks for model predictions with an ordinary call while the model
answers asynchronously, so a text is accented twice: first to learn what kirtis wants predicted, then with the answers.

The models are downloaded from [Hugging Face](https://huggingface.co/daliusd/kalba-web) on first use and kept in the
browser's cache.

### Accuracy

Words marked right in 500 random sentences (about 4,350 words) of the reviewed SAU corpus:

| | Download | Right |
| --- | --- | --- |
| kirtis as installed with Python (two models) | 2.9 GB | 98.2% |
| **Tikslus** (precise), this site | 227 MB | 96.8% and 97.5% on two samples |
| **Lengvas** (light), this site: lexicon only | 5 MB | 89.6% |

The numbers probably flatter all three: some of kirtis's bundled corrections come from reviewing the same corpus.
Words the site marks for checking are about 6–7% of the text and hold about two thirds of the errors.

On an Apple M5 Pro, 500 sentences take 13 s on the GPU and 76 s on the CPU, and 9 s of speech takes 0.3 s. Phones are
not tested; they start with the light mode because the large model may not fit in their memory.

## Development

Requires Node.js 22+.

```sh
npm install
make run     # http://localhost:9876 with hot reload
make test    # tests (Vitest); they run the real Python code and espeak-ng, but not the neural models
make build   # build into ./dist
```

`VITE_MODELS_URL=http://… make run` takes the models from another address, for trying new ones.

### Rebuilding the models and espeak-ng

Only needed when their sources change. `python/` holds copies of upstream files; see [THIRD_PARTY.md](THIRD_PARTY.md)
for the commits.

```sh
uv venv --python 3.12 .venv && uv pip install --python .venv -r tools/requirements.txt
.venv/bin/python tools/export_accent_model.py --lexicon ~/.cache/kirtis/lt_morph_lexicon.sqlite --out models/
.venv/bin/python tools/build_lexicon.py ~/.cache/kirtis/lt_morph_lexicon.sqlite models/lexicon.tsv.gz
.venv/bin/python tools/export_voice.py lt_LT-sau-medium.onnx models/sau.onnx
.venv/bin/python tools/check_python.py models REVIEWED.tsv     # accuracy against reviewed text
tools/espeak/build.sh PIPER_ESPEAK_DATA_DIR                    # needs the Emscripten SDK
```

After uploading new models, put the new Hugging Face commit and the file sizes into `src/engine/config.ts`.

## Deployment

The site is packaged as an nginx Docker image (see `Dockerfile`; tests run during the build) and deployed with
[Kamal](https://kamal-deploy.org):

```sh
make deploy
```

Or run the **Deploy** workflow from the GitHub Actions tab (manual trigger). It needs an `SSH_PRIVATE_KEY` repository
secret holding a key that can reach the server. The **Test** workflow builds the image on every push and checks what
nginx serves.

Configuration lives in `config/deploy.yml`; nginx's in `config/nginx.conf`. The page must be served with the
`Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers set there, or WebAssembly runs on one thread.

## License

[GPL-3.0-or-later](LICENSE), because the site includes Piper's phonemizer and espeak-ng. Models, data and other
parts have their own licences: [THIRD_PARTY.md](THIRD_PARTY.md).
