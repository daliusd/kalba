#!/usr/bin/env python3
"""Shrink kristijonas/banano-kirtis-v2 (2.2 GB) to a model a browser can download (about 250 MB).

Three steps:
  1. Cut XLM-RoBERTa's 250,002-piece vocabulary to the pieces Lithuanian text uses. The tokenizer picks
     the best-scoring split, so dropping pieces that no split used does not change any other split.
  2. Store the embeddings as int8, one scale per piece.
  3. Store the encoder's weights in 4 bits (MatMulNBits, blocks of 32).

Writes accent.q4.onnx and accent.vocab.json ({"pieces": [...], "scores": [...]}, the id is the index).

  uv venv .venv && uv pip install --python .venv -r tools/requirements.txt
  .venv/bin/python tools/export_accent_model.py --lexicon ~/.cache/kirtis/lt_morph_lexicon.sqlite --out models/
"""
import argparse
import json
import os
import re
import sqlite3
import tempfile

import numpy as np
import onnx
import pyarrow.parquet as pq
import torch
from huggingface_hub import hf_hub_download
from onnx import TensorProto, helper, numpy_helper
from onnxruntime.quantization.matmul_nbits_quantizer import MatMulNBitsQuantizer
from transformers import AutoModelForTokenClassification, AutoTokenizer

MODEL = "kristijonas/banano-kirtis-v2"
REVISION = "e68cbf1b8f7a9493c2b9158b81df1c680b34dc83"
CORPUS = "meldynamics/lt-stressed-corpus"
PLAIN_PIECE = re.compile(r"▁?[a-ząčęėįšųūž0-9.,!?:;()\"'„“”‘’«»–—…%€$&/+=@#*-]{0,3}", re.I)


def corpus_words(lexicon):
    words = {w for (w,) in sqlite3.connect(lexicon).execute("SELECT word FROM words")}
    path = hf_hub_download(CORPUS, "data/default/train.parquet", repo_type="dataset")
    table = pq.read_table(path, columns=["original_text"])
    for text in table["original_text"].to_pylist():
        words.update(re.findall(r"\w+|[^\w\s]", text))
    return sorted(words | {w.capitalize() for w in words} | {w.upper() for w in words} | {w.lower() for w in words})


def kept_ids(tokenizer, words):
    pieces = json.loads(tokenizer.backend_tokenizer.to_str())["model"]["vocab"]
    keep = {0, 1, 2, 3}
    keep.update(i for i, (p, _) in enumerate(pieces) if PLAIN_PIECE.fullmatch(p))
    for start in range(0, len(words), 20000):
        enc = tokenizer([[w] for w in words[start:start + 20000]], is_split_into_words=True, add_special_tokens=False)
        for ids in enc["input_ids"]:
            keep.update(ids)
    keep = sorted(i for i in keep if i < len(pieces) and pieces[i][0] != "<mask>")
    assert keep[:4] == [0, 1, 2, 3]
    return keep, pieces


def quantize_embedding(model, rows):
    """Replace Gather(float table) with int8 rows times their scales."""
    g = model.graph
    init = next(i for i in g.initializer if len(i.dims) == 2 and i.dims[0] == rows)
    node = next(n for n in g.node if n.op_type == "Gather" and n.input[0] == init.name)
    table = numpy_helper.to_array(init)
    scale = np.maximum(np.abs(table).max(axis=1, keepdims=True) / 127, 1e-12).astype(np.float32)
    g.initializer.remove(init)
    g.initializer.append(numpy_helper.from_array(np.round(table / scale).astype(np.int8), "emb_int8"))
    g.initializer.append(numpy_helper.from_array(scale, "emb_scale"))
    at = list(g.node).index(node)
    ids, out = node.input[1], node.output[0]
    g.node.remove(node)
    for k, new in enumerate([
        helper.make_node("Gather", ["emb_int8", ids], ["emb_row_int8"]),
        helper.make_node("Cast", ["emb_row_int8"], ["emb_row"], to=TensorProto.FLOAT),
        helper.make_node("Gather", ["emb_scale", ids], ["emb_row_scale"]),
        helper.make_node("Mul", ["emb_row", "emb_row_scale"], [out]),
    ]):
        g.node.insert(at + k, new)


class Logits(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.model = model

    def forward(self, input_ids):
        return self.model(input_ids=input_ids, attention_mask=torch.ones_like(input_ids)).logits


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--lexicon", required=True, help="kirtis's lt_morph_lexicon.sqlite")
    p.add_argument("--out", required=True)
    a = p.parse_args()
    os.makedirs(a.out, exist_ok=True)

    tokenizer = AutoTokenizer.from_pretrained(MODEL, revision=REVISION)
    words = corpus_words(os.path.expanduser(a.lexicon))
    keep, pieces = kept_ids(tokenizer, words)
    print(f"{len(words)} word forms use {len(keep)} of {len(pieces)} pieces")
    with open(os.path.join(a.out, "accent.vocab.json"), "w", encoding="utf-8") as f:
        json.dump({"pieces": [pieces[i][0] for i in keep], "scores": [round(pieces[i][1], 4) for i in keep]},
                  f, ensure_ascii=False, separators=(",", ":"))

    model = AutoModelForTokenClassification.from_pretrained(MODEL, revision=REVISION, attn_implementation="eager")
    model = model.float().eval()
    table = model.get_input_embeddings().weight.detach()[keep].clone()
    model.set_input_embeddings(torch.nn.Embedding.from_pretrained(table, padding_idx=1))

    with tempfile.TemporaryDirectory() as tmp:
        fp32 = os.path.join(tmp, "fp32.onnx")
        torch.onnx.export(Logits(model), (torch.tensor([[0, 5, 6, 7, 2]]),), fp32, dynamo=False, opset_version=17,
                          input_names=["input_ids"], output_names=["logits"],
                          dynamic_axes={"input_ids": {1: "seq"}, "logits": {1: "seq"}})
        graph = onnx.load(fp32)
    quantize_embedding(graph, len(keep))
    # accuracy_level 4 lets the CPU kernels compute in int8, which is much faster in WASM
    quantizer = MatMulNBitsQuantizer(graph, bits=4, block_size=32, is_symmetric=True, accuracy_level=4)
    quantizer.process()
    path = os.path.join(a.out, "accent.q4.onnx")
    onnx.save(quantizer.model.model, path)
    print(path, round(os.path.getsize(path) / 1e6, 1), "MB")


if __name__ == "__main__":
    main()
