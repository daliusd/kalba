#!/usr/bin/env python3
"""Turn kirtis's SQLite lexicon (`kirtis corpus-build --download`) into the sorted text file kalba.py reads.

usage: build_lexicon.py ~/.cache/kirtis/lt_morph_lexicon.sqlite OUT/lexicon.tsv.gz
"""
import gzip
import sqlite3
import sys

rows = sqlite3.connect(sys.argv[1]).execute(
    "SELECT word, is_homograph, total_count, default_form, default_lemma, variants_json FROM words")
lines = []
for word, homograph, count, form, lemma, variants in rows:
    fields = [word, str(homograph), str(count), form, lemma, variants]
    assert not any("\t" in f or "\n" in f for f in fields), word
    lines.append("\t".join(fields).encode())
lines.sort(key=lambda line: line.split(b"\t")[0] + b"\t")
with gzip.GzipFile(sys.argv[2], "wb", compresslevel=9, mtime=0) as f:
    f.write(b"\n".join(lines) + b"\n")
print(len(lines), "words")
