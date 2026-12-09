"""
Converte um safetensors fp8 com escala POR CANAL no formato lightx2v (<camada>.weight_scale, [out,1])
para o formato "scaled_fp8" do ComfyUI (<camada>.scale_weight escalar + marcador scaled_fp8).
Sem isso o ComfyUI ignora a escala e a imagem sai ruído puro (09/12, Qwen-Image-Edit 2511).

  python_embeded/python.exe tools/convert_fp8_comfy.py entrada.safetensors saida.safetensors

Grava em fluxo (um tensor por vez), sem carregar o modelo inteiro na RAM.
"""
import json
import struct
import sys

import torch
from safetensors import safe_open

FP8_MAX = 448.0
DT = {torch.float8_e4m3fn: "F8_E4M3", torch.bfloat16: "BF16", torch.float32: "F32", torch.float16: "F16"}


def main(src, dst):
    with safe_open(src, "pt") as f:
        keys = list(f.keys())
        scales = {k[: -len(".weight_scale")] for k in keys if k.endswith(".weight_scale")}
        plan = []  # (nome, função que produz o tensor)
        for k in keys:
            if k.endswith(".weight_scale"):
                continue
            base = k[: -len(".weight")] if k.endswith(".weight") else None
            if base in scales:
                plan.append((k, ("w", base)))
                plan.append((base + ".scale_weight", ("s", base)))
            else:
                plan.append((k, ("copy", k)))
        plan.append(("scaled_fp8", ("marker", None)))

        def shape_dtype(name, how):
            kind, ref = how
            if kind == "copy":
                sl = f.get_slice(ref)
                return sl.get_shape(), sl.get_dtype()
            if kind == "w":
                return f.get_slice(ref + ".weight").get_shape(), "F8_E4M3"
            if kind == "s":
                return [], "F32"
            return [0], "F8_E4M3"

        size = {"F8_E4M3": 1, "BF16": 2, "F16": 2, "F32": 4}
        header, off = {}, 0
        for name, how in plan:
            shp, dt = shape_dtype(name, how)
            n = size[dt]
            for d in shp:
                n *= d
            header[name] = {"dtype": dt, "shape": shp, "data_offsets": [off, off + n]}
            off += n
        hb = json.dumps(header, separators=(",", ":")).encode()
        hb += b" " * (-len(hb) % 8)

        cache = {}
        with open(dst, "wb") as out:
            out.write(struct.pack("<Q", len(hb)))
            out.write(hb)
            for i, (name, (kind, ref)) in enumerate(plan):
                if kind == "copy":
                    t = f.get_tensor(ref)
                elif kind == "w":
                    w = f.get_tensor(ref + ".weight").to(torch.float32) * f.get_tensor(ref + ".weight_scale").to(torch.float32)
                    s = (w.abs().max() / FP8_MAX).clamp(min=1e-12)
                    t = (w / s).clamp(-FP8_MAX, FP8_MAX).to(torch.float8_e4m3fn)
                    cache[ref] = s
                elif kind == "s":
                    t = cache.pop(ref).reshape([]).to(torch.float32)
                else:
                    t = torch.empty([0], dtype=torch.float8_e4m3fn)
                out.write(t.contiguous().reshape(-1).view(torch.uint8).numpy().tobytes() if t.numel() else b"")
                if i % 200 == 0:
                    print(f"{i}/{len(plan)}", flush=True)
    print("ok", dst)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
