"""
Estudo quantitativo do estilo das sprites do cliente (só leitura, estudo local).

  python tools/client_ref/study.py

Mede, por categoria: contorno (onde e de que cor), direção da luz, rampas de tom por material,
pontilhado (dither), tamanho dos "blocos" de cor e contraste. Grava referencias-cliente/estudo.json.
"""
import colorsys
import json
import os
import random
import re
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from tibia_assets import Sprites, frame, load_appearances, load_item_names  # noqa: E402
import extract as X  # reaproveita caminhos e parse dos XML  # noqa: E402

random.seed(1)
APPS, SP, OBJ = X.APPS, X.SP, X.OBJ
OUT = X.OUT


def lum(c):
    return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]


def analyze(img):
    if img is None:
        return None
    w, h = img.size
    px = img.load()
    op = lambda x, y: 0 <= x < w and 0 <= y < h and px[x, y][3] > 0  # noqa: E731
    pts = [(x, y) for y in range(h) for x in range(w) if op(x, y)]
    if len(pts) < 20:
        return None
    full = len(pts) == w * h
    # --- contorno: pixels opacos que tocam transparente
    edge = [(x, y) for x, y in pts if not (op(x - 1, y) and op(x + 1, y) and op(x, y - 1) and op(x, y + 1))]
    inner = [(x, y) for x, y in pts if (x, y) not in set(edge)] if len(pts) < 5000 else []
    eset = set(edge)
    inner = [p for p in pts if p not in eset]
    L = {p: lum(px[p]) for p in pts}
    e_l = sum(L[p] for p in edge) / max(1, len(edge))
    i_l = sum(L[p] for p in inner) / max(1, len(inner))
    # contorno é "da cor do material" (sel-out) ou preto/cinza neutro?
    def sat(c):
        return colorsys.rgb_to_hsv(c[0] / 255, c[1] / 255, c[2] / 255)[1]
    e_black = sum(1 for p in edge if max(px[p][:3]) < 40) / max(1, len(edge))
    e_sat = sum(sat(px[p]) for p in edge) / max(1, len(edge))
    # --- luz: bordas viradas para cima-esquerda vs baixo-direita
    nw = [p for p in edge if not op(p[0] - 1, p[1]) or not op(p[0], p[1] - 1)]
    se = [p for p in edge if not op(p[0] + 1, p[1]) or not op(p[0], p[1] + 1)]
    # usa o pixel 1 para dentro (o contorno em si é escuro dos dois lados)
    def inside(p, dx, dy):
        q = (p[0] + dx, p[1] + dy)
        return L.get(q)
    nw_in = [v for v in (inside(p, 1, 1) for p in nw) if v is not None]
    se_in = [v for v in (inside(p, -1, -1) for p in se) if v is not None]
    light = (sum(nw_in) / len(nw_in) - sum(se_in) / len(se_in)) if nw_in and se_in else 0
    # --- rampas: cores agrupadas por matiz (bins de 20°) e quantos tons por grupo
    colors = Counter(px[p][:3] for p in pts)
    hue_bins = defaultdict(set)
    for c, n in colors.items():
        hh, ss, vv = colorsys.rgb_to_hsv(c[0] / 255, c[1] / 255, c[2] / 255)
        key = "cinza" if ss < 0.12 else int(hh * 18)
        hue_bins[key].add(round(lum(c) / 16))  # tons distintos de luminância (passos de 16)
    main_bins = sorted(hue_bins.items(), key=lambda kv: -len(kv[1]))[:3]
    ramps = [len(v) for _, v in main_bins]
    # --- dither: pixel diferente dos 4 vizinhos mas igual a 2+ diagonais
    dith = 0
    for x, y in inner:
        c = px[x, y][:3]
        if all(op(x + dx, y + dy) and px[x + dx, y + dy][:3] != c for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            diag = sum(1 for dx, dy in ((1, 1), (-1, -1), (1, -1), (-1, 1)) if op(x + dx, y + dy) and px[x + dx, y + dy][:3] == c)
            if diag >= 2:
                dith += 1
    # --- tamanho dos blocos: comprimento médio de corridas da mesma cor (horizontal)
    runs, cur = [], 0
    for y in range(h):
        last = None
        for x in range(w):
            c = px[x, y][:3] if op(x, y) else None
            if c is not None and c == last:
                cur += 1
            else:
                if last is not None:
                    runs.append(cur)
                cur = 1 if c is not None else 0
            last = c
        if last is not None:
            runs.append(cur)
    return {
        "pixels": len(pts), "cores": len(colors), "full": full,
        "contorno_mais_escuro": round(i_l - e_l, 1), "contorno_preto_pct": round(100 * e_black),
        "contorno_saturacao": round(e_sat, 2), "luz_nw_menos_se": round(light, 1),
        "rampas_top3": ramps, "dither_pct": round(100 * dith / max(1, len(inner)), 1),
        "corrida_media": round(sum(runs) / max(1, len(runs)), 2),
        "contraste": round((sum((v - i_l) ** 2 for v in L.values()) / len(L)) ** 0.5, 1),
    }


def avg(stats):
    stats = [s for s in stats if s]
    if not stats:
        return {}
    out = {"n": len(stats)}
    for k in ("cores", "contorno_mais_escuro", "contorno_preto_pct", "contorno_saturacao", "luz_nw_menos_se",
              "dither_pct", "corrida_media", "contraste"):
        out[k] = round(sum(s[k] for s in stats) / len(stats), 2)
    out["tons_por_material"] = round(sum(sum(s["rampas_top3"]) / max(1, len(s["rampas_top3"])) for s in stats) / len(stats), 1)
    out["luz_vem_de_NO_pct"] = round(100 * sum(1 for s in stats if s["luz_nw_menos_se"] > 0) / len(stats))
    return out


def sample(ids, n=150):
    ids = list(ids)
    random.shuffle(ids)
    return ids[:n]


def main():
    groups = {}
    # paredes (Remere's)
    root = X.parse_xml(os.path.join(X.RME, "brushs", "walls.xml"))
    wall_ids = {int(i.get("id")) for b in root.iter("brush") for w in b.findall("wall") for i in w.findall("item")}
    groups["paredes"] = sample(wall_ids)
    # pisos (item principal de cada brush de piso)
    root = X.parse_xml(os.path.join(X.RME, "brushs", "grounds.xml"))
    groups["pisos"] = sample({int(i.get("id")) for b in root.iter("brush") if b.get("type") == "ground" for i in b.findall("item")})
    # árvores e plantas (doodads)
    def doodad_ids(file):
        r = X.parse_xml(os.path.join(X.RME, "brushs", file))
        return {int(i.get("id")) for i in r.iter("item") if i.get("id", "").isdigit()}
    groups["arvores"] = sample(doodad_ids("trees.xml"))
    groups["plantas"] = sample(doodad_ids("plants.xml") | doodad_ids("flowers.xml"))
    groups["pedras"] = sample(doodad_ids("stones.xml"))
    # categorias do market
    for c, label in X.CATS.items():
        groups["item_" + label] = sample([i for i, a in OBJ.items() if a["flags"].get("market", {}).get("category") == c])
    groups["luminarias"] = sample([i for i, a in OBJ.items() if a["flags"].get("light") and a["flags"].get("unmove") and not a["flags"].get("bank")])
    # criaturas (monstros do Canary), direção sul parado
    looks = set()
    for dp, _, fs in os.walk(os.path.join(X.CANARY, "data-otservbr-global", "monster")):
        for f in fs:
            if f.endswith(".lua"):
                m = re.search(r"lookType\s*=\s*(\d+)", open(os.path.join(dp, f), encoding="utf8", errors="replace").read())
                if m and int(m.group(1)) in APPS["outfit"]:
                    looks.add(int(m.group(1)))
    res = {}
    for g, ids in groups.items():
        stats = [analyze(X.item_img(i)) for i in ids if i in OBJ]
        res[g] = avg(stats)
        print(g, res[g])
    stats = [analyze(frame(SP, APPS["outfit"][l], x=2)) for l in sample(looks)]
    res["criaturas"] = avg(stats)
    print("criaturas", res["criaturas"])
    json.dump(res, open(os.path.join(OUT, "estudo.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
