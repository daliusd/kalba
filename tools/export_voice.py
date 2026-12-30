#!/usr/bin/env python3
"""Add the dur_scale input to the SAU voice: a factor on the length of every phoneme id.

It is what `piper_accented.py --tune-circumflex` does each time it starts; the browser gets it done already.
Weights are not changed. usage: export_voice.py lt_LT-sau-medium.onnx OUT/sau.onnx
"""
import sys

import onnx

model = onnx.load(sys.argv[1])
g = model.graph
i = next(i for i, n in enumerate(g.node) if n.op_type == "Ceil")  # lengths in frames, before rounding up
g.node.insert(i, onnx.helper.make_node("Mul", [g.node[i].input[0], "dur_scale"], ["w_scaled"]))
g.node[i + 1].input[0] = "w_scaled"
g.input.append(onnx.helper.make_tensor_value_info("dur_scale", onnx.TensorProto.FLOAT, [1, 1, None]))
onnx.checker.check_model(model)
onnx.save(model, sys.argv[2])
print([(x.name, [d.dim_param or d.dim_value for d in x.type.tensor_type.shape.dim]) for x in g.input])
