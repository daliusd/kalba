"""Runs kirtis and Piper's Lithuanian phonemizer for the page. Works in Pyodide and in ordinary Python.

The neural model runs outside Python, asynchronously, while kirtis asks for its predictions with a plain
call. So a text is accented in two passes: `plan()` runs kirtis with empty predictions only to learn which
tokens it wants, the caller computes them, and `accent()` runs it again with the answers.
"""
import json
import math
import re
import sys
import types
import unicodedata
from bisect import bisect_left
from pathlib import Path

from kirtis.backends.banano import stress_distribution
from kirtis.engine import KirtisEngine
from kirtis.morphology import describe_pos_lt
from kirtis.phonology import (apply_stress, match_case, should_skip_stress, stress_of, strip_kirtis, valid_stress_cells,
                              word_key)

HERE = Path(__file__).parent
MAX_TOKENS = 90  # BananoBackend splits longer sentences the same way
UNSURE_BELOW = 0.98  # with the neural model; on reviewed text this marks 7% of the words, which hold two thirds of the errors
MARK_ORDER = "\u0300\u0301\u0303"
WORD = re.compile(r"[^\W\d_]+(?:[\u0300-\u036f]+[^\W\d_]*)*")  # the words of kirtis's TOKEN_RE


class FileLexicon:
    """kirtis's MorphLexicon.lookup() over a sorted text file instead of SQLite, which Pyodide lacks.

    One word per line: word TAB is_homograph TAB total_count TAB default_form TAB default_lemma TAB variants JSON.
    tools/build_lexicon.py writes it."""

    def __init__(self, data: bytes):
        lines = data.split(b"\n")
        if lines and not lines[-1]:
            lines.pop()
        self.lines = lines
        self.cache = {}

    def lookup(self, word):
        key = word_key(word)
        if not key:
            return None
        if key not in self.cache:
            self.cache[key] = self._find(key.encode() + b"\t")
        return self.cache[key]

    def _find(self, prefix):
        i = bisect_left(self.lines, prefix)
        if i == len(self.lines) or not self.lines[i].startswith(prefix):
            return None
        _, homograph, count, form, lemma, variants = self.lines[i].decode().split("\t")
        return {"is_homograph": homograph == "1", "total_count": int(count), "default_form": form,
                "default_lemma": lemma, "variants": json.loads(variants)}


class Predictions:
    """Stands in for both kirtis backends: hands out predictions computed elsewhere, and notes missing ones."""

    parsed_labels = []  # no morphological tagger: kirtis then skips the steps that need one

    def __init__(self):
        self.known, self.missing = {}, []

    def predict_tokens(self, tokens):
        out = []
        for start in range(0, len(tokens), MAX_TOKENS):
            chunk = tuple(tokens[start:start + MAX_TOKENS])
            if chunk not in self.known:
                self.missing.append(chunk)
            rows = self.known.get(chunk) or [None] * len(chunk)
            for token, probs in zip(chunk, rows):
                d = {"pos_label": "X", "pos_conf": 0.0, "pos_probs": []}
                if probs is None or not token[0].isalpha():
                    d |= {"no_stress_prob": 1.0, "stress_probs": {}}
                else:
                    d |= stress_distribution(token, probs)
                out.append(d)
        return out


def softmax(row):
    top = max(row)
    exps = [math.exp(x - top) for x in row]
    total = sum(exps)
    return [x / total for x in exps]


class Kalba:
    def __init__(self, lexicon: bytes):
        fixes = json.loads((HERE / "lt-stress-fixes.json").read_text(encoding="utf-8"))
        self.lexicon = FileLexicon(lexicon)
        self.predictions = Predictions()
        self.neural = KirtisEngine(mode="ensemble", user_lexicon=fixes)
        self.neural._litlat = self.neural._banano = self.predictions
        self.neural._resolved_mode = "ensemble"
        self.simple = KirtisEngine(mode="lexicon", user_lexicon=fixes)
        self.neural.morph_lexicon = self.simple.morph_lexicon = self.lexicon
        self.simple._ensure_backends()
        self.phonemizer = None

    # ---- stress

    def plan(self, text):
        """Token lists the model has to see before accent(neural=True). JSON: [[token, ...], ...]"""
        self.predictions.known, self.predictions.missing = {}, []
        self.neural.accentuate(text)
        return json.dumps(list(dict.fromkeys(self.predictions.missing)), ensure_ascii=False)

    def add_logits(self, tokens_json, logits):
        """`logits`: one row per token, None where the model did not see the token (text too long)."""
        self.predictions.known[tuple(json.loads(tokens_json))] = [r and softmax(r) for r in logits]

    def accent(self, text, neural):
        """JSON list of segments: a string (spaces, punctuation, numbers) or a word with its possible stresses."""
        text = unicodedata.normalize("NFC", text)
        result = (self.neural if neural else self.simple).accentuate(text)
        out, at = [], 0
        written = [m.group() for m in WORD.finditer(text)]
        written = written if len(written) == len(result.tokens) else [""] * len(result.tokens)
        for token, original in zip(result.tokens, written):
            start = result.text.index(token.kirtis, at)
            if start > at:
                out.append(result.text[at:start])
            at = start + len(token.kirtis)
            out.append(self._word(token, original, UNSURE_BELOW if neural else 0.95))
        if at < len(result.text):
            out.append(result.text[at:])
        return json.dumps(out, ensure_ascii=False)

    def _word(self, token, original, sure_from):
        word, form, sure = token.word, token.kirtis, token.confidence
        by_user = stress_of(original) is not None and strip_kirtis(original) == word
        if by_user:
            form = unicodedata.normalize("NFC", original)
        likely, seen = [], set()

        def add(kirtis, prob, note):
            if kirtis not in seen and kirtis != word:
                seen.add(kirtis)
                likely.append({"form": kirtis, "prob": prob, "note": note})

        entry = self.lexicon.lookup(word)
        # kirtis's curated homographs name the right lemma; their glosses are in English, so not shown
        lemmas = {v["kirtis"]: v["lemma"] for v in token.variants if v.get("lemma")}
        notes = {}
        for v in (entry or {}).get("variants", []):
            shown = match_case(word, v["form"])
            notes[shown] = describe(v, lemmas.get(shown) or v.get("lemma") or "")
        for v in token.variants:
            add(v["kirtis"], v["prob"], notes.get(v["kirtis"]) or v.get("lemma") or "")
        add(form, None, notes.get(form, ""))
        for kirtis, note in notes.items():
            add(kirtis, None, note)
        likely.sort(key=lambda v: v["form"] != form)
        cells = sorted(valid_stress_cells(word), key=lambda c: (c[0], MARK_ORDER.index(c[1])))
        others = [f for c in cells if (f := match_case(word, apply_stress(word, *c))) not in seen]
        # a word kirtis leaves bare on purpose (a name, an abbreviation) is a guess worth checking too
        bare = stress_of(form) is None and bool(cells) and not should_skip_stress(word)
        return {"word": word, "form": form, "likely": likely, "others": others,
                "unsure": not by_user and bool(token.ambiguous or sure < sure_from or bare)}

    # ---- speech

    def start_phonemizer(self, get_phonemes):
        """`get_phonemes(text)` returns espeak-ng's clauses as "phonemes TAB terminator TAB 0|1" lines."""
        bridge = types.ModuleType("piper_tts.espeakbridge")
        bridge.initialize = lambda data_dir: None
        bridge.set_voice = lambda voice: None  # the bridge is built for Lithuanian only
        bridge.get_phonemes = lambda text: [
            (p, t, end == "1") for p, t, end in (line.split("\t") for line in get_phonemes(text).splitlines())]
        sys.modules["piper_tts.espeakbridge"] = bridge
        import piper_tts
        piper_tts.espeakbridge = bridge
        import piper_accented
        self.phonemizer = piper_accented.AccentAwarePhonemizer(tune=True)

    def speech(self, text):
        """Inputs of the voice, one per sentence. JSON: [{"ids": [...], "scale": [...]}, ...]"""
        import piper_accented
        from piper_tts.const import PAD
        from piper_tts.phoneme_ids import DEFAULT_PHONEME_ID_MAP, phonemes_to_ids
        id_map = {**DEFAULT_PHONEME_ID_MAP, "ˋ": [166]}
        symbol = {ids[0]: ph for ph, ids in id_map.items() if len(ids) == 1}
        pad = id_map[PAD][0]
        out = []
        for phonemes in self.phonemizer.phonemize(unicodedata.normalize("NFC", text)):
            ids = phonemes_to_ids(phonemes, id_map)
            # as Session.run() in piper_accented.add_duration_control
            where = [k for k, x in enumerate(ids) if x != pad]
            factors = piper_accented.duration_factors("".join(symbol.get(ids[k], "?") for k in where))
            scale = [1.0] * len(ids)
            for k, x in zip(where, factors):
                scale[k] = x
                if k + 1 < len(ids) and ids[k + 1] == pad:
                    scale[k + 1] = x
            out.append({"ids": ids, "scale": scale})
        return json.dumps(out)


def describe(variant, lemma):
    """„kilm. vns.“ and the lemma, from the reading of this form that carries the most grammar."""
    sigs = variant.get("sigs") or []
    detailed = [s for s in sigs if s[1].get("Case")] or sigs
    grammar = "; ".join(dict.fromkeys(describe_pos_lt(s[0], s[1]) for s in detailed[:2] if s[0] != "X"))
    return ", ".join(p for p in (lemma, grammar) if p)
