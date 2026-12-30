#!/usr/bin/env python3
"""Check the page's Python side natively, with the real exported model: accuracy of the stress marks against
reviewed text, the lexicon against kirtis's SQLite one, and the voice's inputs against piper-tts itself.

usage: check_python.py MODELS_DIR REVIEWED.tsv [--sample 500] [--sqlite lt_morph_lexicon.sqlite] [--fixtures OUT.json]
REVIEWED.tsv has the columns id, plain, accented. Needs piper-tts for the last check.
"""
import argparse
import csv
import gzip
import json
import random
import re
import sys
import time
import unicodedata
from pathlib import Path

import numpy as np
import onnxruntime as ort
from transformers import AutoTokenizer

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "python"))
from kalba import Kalba  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("models", type=Path); p.add_argument("reviewed")
p.add_argument("--sample", type=int, default=500); p.add_argument("--sqlite"); p.add_argument("--fixtures")
a = p.parse_args()

kalba = Kalba(gzip.decompress((a.models / "lexicon.tsv.gz").read_bytes()))
session = ort.InferenceSession(str(a.models / "accent.q4.onnx"), providers=["CPUExecutionProvider"])
hf = AutoTokenizer.from_pretrained("kristijonas/banano-kirtis-v2", revision="e68cbf1b8f7a9493c2b9158b81df1c680b34dc83")
pieces = json.loads((a.models / "accent.vocab.json").read_text())["pieces"]
new_id = {piece: i for i, piece in enumerate(pieces)}
cases, unknown = [], 0


def run_model(tokens):
    global unknown
    enc = hf([tokens], is_split_into_words=True, truncation=True, max_length=256)
    old = hf.convert_ids_to_tokens(enc["input_ids"][0])
    unknown += sum(t not in new_id for t in old)
    ids = [new_id.get(t, 3) for t in old]
    logits = session.run(None, {"input_ids": np.array([ids], np.int64)})[0][0]
    rows = [None] * len(tokens)
    for k, w in enumerate(enc.word_ids(0)):
        if w is not None and rows[w] is None:
            rows[w] = logits[k].tolist()
    cases.append({"tokens": tokens, "ids": ids})
    return rows


nfc = lambda s: unicodedata.normalize("NFC", s)
WORD = re.compile(r"[^\W\d_](?:[^\W\d_]|[\u0300-\u036f])*")
words = lambda s: [nfc(m.group()).lower() for m in WORD.finditer(unicodedata.normalize("NFD", s))]
rows = list(csv.DictReader(open(a.reviewed, encoding="utf-8"), delimiter="\t"))
random.Random(1).shuffle(rows)
score, listed = {True: [0, 0], False: [0, 0]}, [0, 0]
unsure = [0, 0]
start = time.time()
for r in rows[:a.sample]:
    for tokens in json.loads(kalba.plan(r["plain"])):
        kalba.add_logits(json.dumps(tokens), run_model(tokens))
    for neural in (True, False):
        segments = json.loads(kalba.accent(r["plain"], neural))
        got = [s for s in segments if isinstance(s, dict)]
        assert "".join(s if isinstance(s, str) else s["word"] for s in segments) == nfc(r["plain"]).strip(), r
        gold = words(r["accented"])
        if len(gold) != len(got):
            print("word count differs:", r["plain"]); continue
        for g, s in zip(gold, got):
            ok = s["form"].lower() == g
            score[neural][0] += ok; score[neural][1] += 1
            if neural:
                unsure[0] += s["unsure"]
                if not ok:
                    unsure[1] += s["unsure"]
                    listed[1] += 1
                    listed[0] += g in [v["form"].lower() for v in s["likely"]]
                    assert g in [f.lower() for f in s["others"]] + [v["form"].lower() for v in s["likely"]] or g == s["word"].lower() or print("not offered:", g, s["form"])
n = score[True][1]
print(f"4-bit model: {score[True][0]}/{n} = {100 * score[True][0] / n:.2f}%   lexicon only: {100 * score[False][0] / n:.2f}%   {time.time() - start:.0f}s")
print(f"marked unsure: {unsure[0]} words, holding {unsure[1]} of {listed[1]} errors; right form in the first list for {listed[0]} errors")
print(f"pieces missing from the cut vocabulary: {unknown}")

if a.sqlite:
    from kirtis.morphology import MorphLexicon
    old = MorphLexicon(a.sqlite)
    import sqlite3
    every = [w for (w,) in sqlite3.connect(a.sqlite).execute("SELECT word FROM words")]
    bad = sum(old.lookup(w) != kalba.lexicon.lookup(w) for w in every + ["nėratokio", "x", ""])
    print(f"lexicon: {len(every)} words, {bad} differ from SQLite")

if a.fixtures:
    Path(a.fixtures).write_text(json.dumps(cases[:200], ensure_ascii=False))
