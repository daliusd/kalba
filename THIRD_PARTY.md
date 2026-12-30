# Third-party material and licences

The site's own code is GPL-3.0-or-later (see `LICENSE`), because it contains and links GPL code from Piper and
espeak-ng. Everything below belongs to its authors.

## In this repository

| Path | What | Licence |
|---|---|---|
| `python/kirtis/` | [kirtis](https://github.com/Algiras/kirtis) at commit `c9fa9d5`, unmodified. © Algimantas Krasauskas | MIT (`python/kirtis/LICENSE`) |
| `python/piper_tts/` | the Lithuanian phonemizer of [piper1-gpl](https://github.com/OHF-Voice/piper1-gpl) at commit `cb32f9b`. The files are unmodified; `__init__.py` is ours | GPL-3.0 (`COPYING`); word lists CC BY 4.0, see `lithuanian/LICENSE` and `SOURCE` |
| `python/piper_accented.py`, `python/lt-stress-fixes.json` | from [lithuanian-tts-research](https://github.com/daliusd/lithuanian-tts-research), unmodified | MIT |
| `src/engine/espeak/espeak.{mjs,wasm}` | [espeak-ng](https://github.com/espeak-ng/espeak-ng) at commit `724808c`, compiled by `tools/espeak/build.sh` with `tools/espeak/bridge.c`, with its Lithuanian data | GPL-3.0-or-later |

## Downloaded by the browser from [daliusd/kalba-web](https://huggingface.co/daliusd/kalba-web)

| File | What | Licence |
|---|---|---|
| `accent.q4.onnx`, `accent.vocab.json` | [kristijonas/banano-kirtis-v2](https://huggingface.co/kristijonas/banano-kirtis-v2), made smaller: 4-bit weights, vocabulary cut to Lithuanian (`tools/export_accent_model.py`) | CC BY 4.0 |
| `lexicon.tsv.gz` | kirtis's lexicon, compiled from [lt-stressed-corpus](https://huggingface.co/datasets/meldynamics/lt-stressed-corpus) (CC BY / BY-SA 4.0), English Wiktionary through [kaikki.org](https://kaikki.org/dictionary/Lithuanian/) (CC BY-SA 4.0) and [g2p-lt-lexicon](https://huggingface.co/datasets/svogunas/g2p-lt-lexicon) (CC BY 4.0) | CC BY-SA 4.0 |
| `sau.onnx` | the [SAU voice](https://huggingface.co/daliusd/lt_LT-sau-medium) with an extra input for sound lengths (`tools/export_voice.py`); weights unchanged | NewGenLTU OpenRAIL-D 1.0: use restrictions apply, and published audio must be labelled as AI-generated |

## npm packages shipped to the browser

Pyodide (MPL-2.0, with CPython under the PSF licence), ONNX Runtime Web (MIT), React (MIT).
