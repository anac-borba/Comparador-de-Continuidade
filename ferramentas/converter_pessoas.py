"""Converte o modelo Selfie Segmentation do MediaPipe (Apache 2.0) para modelos/pessoas.bin.

O arquivo de entrada vem do pacote npm @mediapipe/selfie_segmentation. Uso:
    pip install tflite numpy
    python ferramentas/converter_pessoas.py selfie_segmentation.tflite modelos/pessoas.bin
"""
import json
import struct
import sys

import numpy as np
import tflite

modelo = tflite.Model.GetRootAsModel(open(sys.argv[1], "rb").read(), 0)
grafo = modelo.Subgraphs(0)
nomes = {v: k for k, v in vars(tflite.BuiltinOperator).items() if isinstance(v, int)}
pesos, blocos, ops = {}, [], []
origem, usados = {}, 0


def opcoes(op, classe):
    o = classe()
    tabela = op.BuiltinOptions()
    o.Init(tabela.Bytes, tabela.Pos)
    return o


def peso(i):
    global usados
    i = origem.get(i, i)
    if i not in pesos:
        t = grafo.Tensors(i)
        dados = modelo.Buffers(t.Buffer()).DataAsNumpy()
        v = np.frombuffer(dados.tobytes(), np.float16 if t.Type() == tflite.TensorType.FLOAT16 else np.float32).astype(np.float16)
        pesos[i] = [usados, int(v.size)]
        usados += v.size
        blocos.append(v)
    return pesos[i]


for k in range(grafo.OperatorsLength()):
    op = grafo.Operators(k)
    tipo = nomes[modelo.OperatorCodes(op.OpcodeIndex()).BuiltinCode()]
    e, s = [int(x) for x in op.InputsAsNumpy()], int(op.Outputs(0))
    if tipo == "DEQUANTIZE":
        origem[s] = e[0]
        continue
    forma = [int(x) for x in grafo.Tensors(s).ShapeAsNumpy()][1:]
    d = {"t": tipo, "e": e[:1], "s": s, "f": forma}
    if tipo in ("CONV_2D", "DEPTHWISE_CONV_2D"):
        o = opcoes(op, tflite.Conv2DOptions if tipo == "CONV_2D" else tflite.DepthwiseConv2DOptions)
        nucleo = grafo.Tensors(e[1]).ShapeAsNumpy()
        assert o.FusedActivationFunction() == 0 and o.DilationHFactor() == 1, (o.FusedActivationFunction(), o.DilationHFactor())
        assert o.Padding() == tflite.Padding.SAME or nucleo[1] == 1, list(nucleo)
        d.update(k=int(nucleo[1]), p=o.StrideH(), w=peso(e[1]), b=peso(e[2]))
    elif tipo in ("ADD", "MUL"):
        d["e"] = e
    elif tipo == "RESIZE_BILINEAR":
        o = opcoes(op, tflite.ResizeBilinearOptions)
        d.update(c=bool(o.AlignCorners()), m=bool(o.HalfPixelCenters()))
    elif tipo == "CUSTOM":
        d.update(t="TRANSPOSTA", w=peso(e[1]), b=peso(e[2]))
    ops.append(d)

cabeca = json.dumps({"entrada": int(grafo.Inputs(0)), "saida": int(grafo.Outputs(0)), "ops": ops}, separators=(",", ":")).encode()
cabeca += b" " * (-len(cabeca) % 2)
with open(sys.argv[2], "wb") as f:
    f.write(struct.pack("<I", len(cabeca)) + cabeca + np.concatenate(blocos).tobytes())
