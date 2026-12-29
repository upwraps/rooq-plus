# Maia-2 ONNX (fp32, MIT, CSSLab) -> dynamic int8 per-channel MatMul/Gemm + fp16 storage of the remaining big fp32 weights.
# usage: python -I quantize-maia2.py in.onnx out.onnx
import sys, onnx, numpy as np
from onnx import numpy_helper, helper, TensorProto
from onnxruntime.quantization import quantize_dynamic, QuantType
src, dst = sys.argv[1], sys.argv[2]
tmp = dst + '.tmp.onnx'
quantize_dynamic(src, tmp, weight_type=QuantType.QInt8, per_channel=True, op_types_to_quantize=['MatMul', 'Gemm'])
m = onnx.load(tmp)
g = m.graph
new_nodes = []
for init in list(g.initializer):
    if init.data_type != TensorProto.FLOAT: continue
    arr = numpy_helper.to_array(init)
    if arr.size < 4096: continue
    name = init.name
    half = numpy_helper.from_array(arr.astype(np.float16), name + '_fp16')
    g.initializer.remove(init)
    g.initializer.append(half)
    new_nodes.append(helper.make_node('Cast', [name + '_fp16'], [name], to=TensorProto.FLOAT, name=name + '_cast'))
for n in reversed(new_nodes): g.node.insert(0, n)
onnx.checker.check_model(m)
onnx.save(m, dst)
import os; os.remove(tmp)
print('wrote', dst, os.path.getsize(dst))
