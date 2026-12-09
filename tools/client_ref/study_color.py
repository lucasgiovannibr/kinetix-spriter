"""
Estudo de COR das sprites do cliente (só leitura, estudo local). Complementa study.py.

  python tools/client_ref/study_color.py

Mede, por categoria:
- contorno: preto/neutro x tingido com a cor do material; claro no lado da luz (sel-out); espessura
- hue-shift: as sombras "esfriam" (vão para azul/roxo) e as luzes "esquentam" (vão para amarelo)?
- saturação das sombras x luzes
- brilho especular (pontinhos quase brancos)
Grava referencias-cliente/estudo-cor.json.
"""
import colorsys
import json
import os
import random
import re
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from tibia_assets import frame  # noqa: E402
import extract as X  # noqa: E402
import study as S  # noqa: E402

random.seed(2)


def hsv(c):
    return colorsys.rgb_to_hsv(c[0] / 255, c[1] / 255, c[2] / 255)


def hue_dist(a, b):
    """distância angular em graus, com sinal (b - a), em [-180, 180]"""
    d = (b - a) * 360
    return (d + 180) % 360 - 180


def toward(h_from, h_to, target):
    """>0 se h_to está mais perto do alvo que h_from (em graus)"""
    return abs(hue_dist(h_from, target / 360)) - abs(hue_dist(h_to, target / 360))


def analyze(img):
    if img is None:
        return None
    w, h = img.size
    px = img.load()
    op = lambda x, y: 0 <= x < w and 0 <= y < h and px[x, y][3] > 0  # noqa: E731
    pts = [(x, y) for y in range(h) for x in range(w) if op(x, y)]
    if len(pts) < 30:
        return None
    eset = {p for p in pts if not (op(p[0] - 1, p[1]) and op(p[0] + 1, p[1]) and op(p[0], p[1] - 1) and op(p[0], p[1] + 1))}
    if len(eset) == len(pts):
        return None
    L = {p: S.lum(px[p]) for p in pts}

    # --- contorno
    edge = list(eset)
    dark_edge = [p for p in edge if L[p] < 80]
    tinted = [p for p in dark_edge if hsv(px[p])[1] > 0.25 and max(px[p][:3]) >= 25]
    pure_black = [p for p in edge if max(px[p][:3]) < 12]
    # mesmo matiz do vizinho interno? (contorno = versão escura do material)
    same_hue = 0
    same_n = 0
    for p in tinted:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (p[0] + dx, p[1] + dy)
            if q in L and q not in eset:
                hq = hsv(px[q])
                if hq[1] > 0.2:
                    same_n += 1
                    if abs(hue_dist(hsv(px[p])[0], hq[0])) < 30:
                        same_hue += 1
                break
    # sel-out: contorno do lado da luz (NO) mais claro que do lado da sombra (SE)
    nw = [L[p] for p in edge if not op(p[0] - 1, p[1]) or not op(p[0], p[1] - 1)]
    se = [L[p] for p in edge if not op(p[0] + 1, p[1]) or not op(p[0], p[1] + 1)]
    selout = (sum(nw) / len(nw) - sum(se) / len(se)) if nw and se else 0
    # espessura: pixel de contorno escuro cujo vizinho interno também é quase tão escuro
    thick = 0
    for p in dark_edge:
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            q = (p[0] + dx, p[1] + dy)
            if q in L and q not in eset:
                if L[q] < L[p] + 15:
                    thick += 1
                break

    # --- rampas e hue-shift (só pixels internos, cores saturadas)
    inner = [p for p in pts if p not in eset]
    colors = Counter(px[p][:3] for p in inner)
    groups = defaultdict(list)
    for c, n in colors.items():
        hh, ss, vv = hsv(c)
        if ss < 0.2 or vv < 0.12:
            continue
        groups[int(hh * 12)].append((S.lum(c), c, n))
    shifts = []
    for g in groups.values():
        if len(g) < 4 or sum(n for _, _, n in g) < 25:
            continue
        g.sort()
        k = max(1, len(g) // 4)
        darks = [c for _, c, _ in g[:k]]
        lights = [c for _, c, _ in g[-k:]]
        hd = sum(hsv(c)[0] for c in darks) / k  # ok: grupos de 30° não cruzam o 0 na média
        hl = sum(hsv(c)[0] for c in lights) / k
        sd = sum(hsv(c)[1] for c in darks) / k
        sl = sum(hsv(c)[1] for c in lights) / k
        shifts.append({
            "graus": abs(hue_dist(hd, hl)),
            "sombra_esfria": toward(hl, hd, 240),   # sombra mais perto do azul que a luz
            "luz_esquenta": toward(hd, hl, 60),     # luz mais perto do amarelo que a sombra
            "sat_sombra_menos_luz": sd - sl,
        })
    # especular: poucos pixels quase brancos dentro
    spec = [p for p in inner if L[p] > 225 and hsv(px[p])[1] < 0.2]
    return {
        "contorno_escuro_pct": 100 * len(dark_edge) / len(edge),
        "contorno_preto_puro_pct": 100 * len(pure_black) / len(edge),
        "contorno_tingido_pct": 100 * len(tinted) / max(1, len(dark_edge)),
        "tingido_mesmo_matiz_pct": 100 * same_hue / max(1, same_n),
        "selout_no_menos_se": selout,
        "contorno_grosso_pct": 100 * thick / max(1, len(dark_edge)),
        "shifts": shifts,
        "especular_px": len(spec),
    }


def summarize(stats):
    stats = [s for s in stats if s]
    if not stats:
        return {}
    n = len(stats)
    out = {"n": n}
    for k in ("contorno_escuro_pct", "contorno_preto_puro_pct", "contorno_tingido_pct", "tingido_mesmo_matiz_pct",
              "selout_no_menos_se", "contorno_grosso_pct"):
        out[k] = round(sum(s[k] for s in stats) / n, 1)
    sh = [x for s in stats for x in s["shifts"]]
    if sh:
        out["rampas_medidas"] = len(sh)
        out["hue_shift_medio_graus"] = round(sum(x["graus"] for x in sh) / len(sh), 1)
        out["sombra_esfria_pct"] = round(100 * sum(1 for x in sh if x["sombra_esfria"] > 3) / len(sh))
        out["luz_esquenta_pct"] = round(100 * sum(1 for x in sh if x["luz_esquenta"] > 3) / len(sh))
        out["sem_shift_pct"] = round(100 * sum(1 for x in sh if x["graus"] < 5) / len(sh))
        out["sombra_mais_saturada_pct"] = round(100 * sum(1 for x in sh if x["sat_sombra_menos_luz"] > 0.03) / len(sh))
    out["com_especular_pct"] = round(100 * sum(1 for s in stats if 0 < s["especular_px"] <= 12) / n)
    return out


def main():
    groups = {}
    root = X.parse_xml(os.path.join(X.RME, "brushs", "walls.xml"))
    groups["paredes"] = S.sample({int(i.get("id")) for b in root.iter("brush") for w in b.findall("wall") for i in w.findall("item")})

    def doodad_ids(file):
        r = X.parse_xml(os.path.join(X.RME, "brushs", file))
        return {int(i.get("id")) for i in r.iter("item") if i.get("id", "").isdigit()}
    groups["arvores"] = S.sample(doodad_ids("trees.xml"))
    groups["pedras"] = S.sample(doodad_ids("stones.xml"))
    for c, label in X.CATS.items():
        groups["item_" + label] = S.sample([i for i, a in X.OBJ.items() if a["flags"].get("market", {}).get("category") == c])
    res = {}
    for g, ids in groups.items():
        res[g] = summarize([analyze(X.item_img(i)) for i in ids if i in X.OBJ])
        print(g, res[g], flush=True)
    looks = set()
    for dp, _, fs in os.walk(os.path.join(X.CANARY, "data-otservbr-global", "monster")):
        for f in fs:
            if f.endswith(".lua"):
                m = re.search(r"lookType\s*=\s*(\d+)", open(os.path.join(dp, f), encoding="utf8", errors="replace").read())
                if m and int(m.group(1)) in X.APPS["outfit"]:
                    looks.add(int(m.group(1)))
    res["criaturas"] = summarize([analyze(frame(X.SP, X.APPS["outfit"][l], x=2)) for l in S.sample(looks)])
    print("criaturas", res["criaturas"])
    json.dump(res, open(os.path.join(X.OUT, "estudo-cor.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
