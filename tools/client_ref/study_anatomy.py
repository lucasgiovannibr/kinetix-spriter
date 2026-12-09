"""
Estudo de anatomia e animação (só leitura, estudo local) — complementa study.py / study_color.py.

  python -W ignore tools/client_ref/study_anatomy.py

Mede: outfits de jogador (caixa por direção, pés/cabeça, balanço do andar, máscara de cor, addons,
montado), monstros (classes de tamanho, fases, durações), montarias, efeitos mágicos, mísseis,
cadáveres e itens animados. Grava referencias-cliente/estudo-anatomia.json.
"""
import json
import os
import re
import statistics as st
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(__file__))
import tibia_assets as T  # noqa: E402

_orig = T.parse_sprite_info


def parse_sprite_info(b):
    si = _orig(b)
    for f, t, v in T.fields(b):
        if f == 6:
            anim = {"durations": [], "loop_type": 0, "sync": False, "random_start": False}
            for ff, tt, vv in T.fields(v):
                if ff == 6:
                    d = T.sub(vv)
                    anim["durations"].append((d.get(1, 0), d.get(2, 0)))
                elif ff == 2:
                    anim["sync"] = bool(vv)
                elif ff == 3:
                    anim["random_start"] = bool(vv)
                elif ff == 4:
                    anim["loop_type"] = vv
            si["anim"] = anim
    return si


T.parse_sprite_info = parse_sprite_info
import extract as X  # noqa: E402

APPS, SP, OBJ, OUT, CANARY = X.APPS, X.SP, X.OBJ, X.OUT, X.CANARY
DIRS = ["N", "L", "S", "O"]
R = {}


def q(lst, nd=1):
    if not lst:
        return None
    s = sorted(lst)
    p = lambda k: s[min(len(s) - 1, int(k * (len(s) - 1)))]  # noqa: E731
    return {"n": len(s), "min": s[0], "p10": p(.1), "mediana": p(.5), "p90": p(.9), "max": s[-1],
            "media": round(st.mean(s), nd)}


def bbox(img):
    if img is None:
        return None
    return img.getchannel("A").getbbox()


def opaque(img):
    return sum(1 for p in img.getdata() if p[3] > 0)


def group(a, fixed):
    for g in a["groups"]:
        if g["fixed"] == fixed and g["info"]:
            return g["info"]
    return a["groups"][0]["info"] if a["groups"] else None


def dur_ms(info):
    an = info.get("anim") if info else None
    if not an or not an["durations"]:
        return None
    return [round((a + b) / 2) for a, b in an["durations"]]


def frame(a, **kw):
    return T.frame(SP, a, **kw)


# ---------------- outfits de jogador ----------------
def player_outfits():
    txt = open(os.path.join(CANARY, "data", "XML", "outfits.xml"), encoding="utf8").read()
    looks = sorted({int(l) for l in re.findall(r'looktype="(\d+)"', txt)})
    per_dir = defaultdict(lambda: defaultdict(list))
    bob, walkph, idleph, walkdur, mask, addon_px, mount_dy, canvas, gray = ([] for _ in range(9))
    mask_parts = defaultdict(list)
    sym = []
    for l in looks:
        a = APPS["outfit"].get(l)
        if not a:
            continue
        idle, walk = group(a, 0), (a["groups"][1]["info"] if len(a["groups"]) > 1 else None)
        idleph.append(idle["phases"])
        if walk:
            walkph.append(walk["phases"])
            d = dur_ms(walk)
            if d:
                walkdur += d
        for d in range(4):
            img = frame(a, x=d)
            bb = bbox(img)
            if not bb:
                continue
            canvas.append(f"{img.size[0]}x{img.size[1]}")
            w, h = img.size
            pd = per_dir[DIRS[d]]
            pd["larg"].append(bb[2] - bb[0])
            pd["alt"].append(bb[3] - bb[1])
            pd["topo_cabeca_y"].append(bb[1])
            pd["pes_y"].append(bb[3] - 1)
            pd["esq_x"].append(bb[0])
            pd["dir_x"].append(bb[2] - 1)
            pd["px_fora_do_tile_br"].append(
                round(100 * sum(1 for y in range(h) for x in range(w)
                                if img.getpixel((x, y))[3] and (x < w - 32 or y < h - 32)) / max(1, opaque(img))))
        # L e O espelhados?
        e, o = frame(a, x=1), frame(a, x=3)
        if e and o:
            from PIL import ImageOps
            m = ImageOps.mirror(o)
            same = sum(1 for p, r in zip(e.getdata(), m.getdata()) if (p[3] > 0) == (r[3] > 0))
            sym.append(round(100 * same / (e.size[0] * e.size[1]), 1))
        # balanço do andar (direção S)
        if walk:
            tops = [bbox(frame(a, x=2, phase=p, group=1)) for p in range(walk["phases"])]
            tops = [t[1] for t in tops if t]
            if tops:
                bob.append(max(tops) - min(tops))
        # máscara de cor (camada 1) e tons de cinza (camada 0)
        if idle["layers"] >= 2:
            base, mk = frame(a, x=2), frame(a, x=2, layer=1)
            if base and mk:
                n = opaque(base)
                cnt = Counter()
                for p, k in zip(base.getdata(), mk.getdata()):
                    if p[3] == 0:
                        continue
                    r, g, b, al = k
                    if al == 0:
                        cnt["fixo"] += 1
                        continue
                    key = {(1, 1, 0): "cabeca(amarelo)", (1, 0, 0): "corpo(vermelho)", (0, 1, 0): "pernas(verde)",
                           (0, 0, 1): "pes(azul)"}.get((r > 127, g > 127, b > 127), "outro")
                    cnt[key] += 1
                    gray.append(round(max(p[:3]) - min(p[:3])))
                for k2, v in cnt.items():
                    mask_parts[k2].append(round(100 * v / max(1, n)))
                mask.append(round(100 * (n - cnt["fixo"]) / max(1, n)))
        # addons: pixels extras nas camadas y=1,2
        if idle["ph"] >= 3:
            for y in (1, 2):
                ad = frame(a, x=2, y=y)
                if ad:
                    addon_px.append(opaque(ad))
        # montado (z=1): quanto o boneco sobe
        if idle["pd"] >= 2:
            b0, b1 = bbox(frame(a, x=2)), bbox(frame(a, x=2, z=1))
            if b0 and b1:
                mount_dy.append(b0[3] - b1[3])
    R["outfit_jogador"] = {
        "n": len(idleph), "canvas": Counter(canvas).most_common(3),
        "por_direcao": {d: {k: q(v) for k, v in vals.items()} for d, vals in per_dir.items()},
        "fases_parado": Counter(idleph).most_common(), "fases_andar": Counter(walkph).most_common(),
        "duracao_fase_andar_ms": q(walkdur, 0), "balanco_andar_px": Counter(bob).most_common(),
        "L_vs_O_espelhado_pct_alpha_igual": q(sym),
        "mascara_pct_pixels_tingiveis": q(mask), "mascara_por_parte_pct": {k: q(v) for k, v in mask_parts.items()},
        "saturacao_rgb_em_area_tingivel(max-min)": q(gray),
        "addon_pixels_por_camada": q(addon_px), "montado_dy_pes": Counter(mount_dy).most_common(5),
    }


# ---------------- monstros ----------------
def monsters():
    base = os.path.join(CANARY, "data-otservbr-global", "monster")
    seen = {}
    for dp, _, files in os.walk(base):
        for f in files:
            if f.endswith(".lua"):
                t = open(os.path.join(dp, f), encoding="utf8", errors="replace").read()
                mt = re.search(r"lookType\s*=\s*(\d+)", t)
                if mt and int(mt.group(1)) > 0:
                    seen[int(mt.group(1))] = os.path.basename(dp)
    size = defaultdict(lambda: defaultdict(list))
    ph_idle, ph_walk, dur, dirs4, layers, fam_size = [], [], [], [], Counter(), defaultdict(Counter)
    for l, fam in seen.items():
        a = APPS["outfit"].get(l)
        if not a:
            continue
        img = frame(a, x=2)
        bb = bbox(img)
        if not bb:
            continue
        cls = f"{img.size[0]}x{img.size[1]}"
        w, h = bb[2] - bb[0], bb[3] - bb[1]
        tier = "pequeno(<=32)" if max(w, h) <= 32 else ("medio(33-48)" if max(w, h) <= 48 else "grande(>48)")
        size[cls]["larg"].append(w)
        size[cls]["alt"].append(h)
        size[cls]["pes_y"].append(bb[3] - 1)
        size[cls]["dir_x"].append(bb[2] - 1)
        fam_size[fam][tier] += 1
        g0 = group(a, 0)
        ph_idle.append(g0["phases"])
        dirs4.append(g0["pw"])
        layers[g0["layers"]] += 1
        if len(a["groups"]) > 1:
            g1 = a["groups"][1]["info"]
            ph_walk.append(g1["phases"])
            d = dur_ms(g1)
            if d:
                dur += d
    R["monstros"] = {
        "n": len(ph_idle), "por_canvas": {c: {k: q(v) for k, v in d.items()} for c, d in size.items()},
        "fases_parado": Counter(ph_idle).most_common(6), "fases_andar": Counter(ph_walk).most_common(6),
        "duracao_fase_andar_ms": q(dur, 0), "direcoes": Counter(dirs4).most_common(), "camadas": layers.most_common(),
        "tamanho_por_familia": {f: dict(c) for f, c in sorted(fam_size.items())},
    }


def mounts():
    txt = open(os.path.join(CANARY, "data", "XML", "mounts.xml"), encoding="utf8").read()
    ids = [int(c) for c in re.findall(r'clientid="(\d+)"', txt)]
    w, h, py, ph = [], [], [], []
    for c in ids:
        a = APPS["outfit"].get(c)
        if not a:
            continue
        for d in (1, 2):
            bb = bbox(frame(a, x=d))
            if bb:
                w.append(bb[2] - bb[0]); h.append(bb[3] - bb[1]); py.append(bb[3] - 1)
        if len(a["groups"]) > 1:
            ph.append(a["groups"][1]["info"]["phases"])
    R["montarias"] = {"n": len(ids), "larg": q(w), "alt": q(h), "pes_y": q(py), "fases_andar": Counter(ph).most_common(4)}


def effects(kind):
    sizes, w, h, ph, dur, pat, semi, cols = Counter(), [], [], [], [], Counter(), 0, []
    n = 0
    for a in APPS[kind].values():
        g = group(a, 0)
        if not g or not g["ids"]:
            continue
        n += 1
        pat[f"{g['pw']}x{g['ph']}"] += 1
        ph.append(g["phases"])
        d = dur_ms(g)
        if d:
            dur += d
        mid = g["phases"] // 2
        img = T.frame(SP, a, x=g["pw"] // 2, y=g["ph"] // 2, phase=mid)
        bb = bbox(img)
        if not bb:
            continue
        sizes[f"{img.size[0]}x{img.size[1]}"] += 1
        w.append(bb[2] - bb[0]); h.append(bb[3] - bb[1])
        px = [p for p in img.getdata() if p[3] > 0]
        semi += any(p[3] < 255 for p in px)
        cols.append(len({p[:3] for p in px}))
    R[kind] = {"n": n, "canvas": sizes.most_common(4), "padrao_direcoes": pat.most_common(4), "larg": q(w), "alt": q(h),
               "fases": Counter(ph).most_common(8), "duracao_fase_ms": q(dur, 0), "com_semi_alpha": semi, "cores": q(cols)}


def objects():
    corpse_w, corpse_h, anim_ph, anim_dur, anim_kind = [], [], Counter(), [], Counter()
    for i, a in OBJ.items():
        g = group(a, 0)
        if not g or not g["ids"]:
            continue
        fl = a["flags"]
        if fl.get("corpse"):
            bb = bbox(T.frame(SP, a))
            if bb:
                corpse_w.append(bb[2] - bb[0]); corpse_h.append(bb[3] - bb[1])
        if g["phases"] > 1:
            anim_ph[g["phases"]] += 1
            d = dur_ms(g)
            if d:
                anim_dur += d
            k = "piso" if fl.get("bank") else ("item_pegavel" if fl.get("take") else ("luz" if fl.get("light") else "outro"))
            anim_kind[k] += 1
    R["cadaveres"] = {"larg": q(corpse_w), "alt": q(corpse_h)}
    R["objetos_animados"] = {"fases": anim_ph.most_common(10), "duracao_fase_ms": q(anim_dur, 0), "tipo": dict(anim_kind)}


def items():
    """Caixa ocupada e cores por categoria do market (faixas p10–p90 para o QA do gerador)."""
    by = defaultdict(lambda: defaultdict(list))
    for i, a in OBJ.items():
        c = a["flags"].get("market", {}).get("category")
        if c not in X.CATS:
            continue
        img = T.frame(SP, a)
        bb = bbox(img)
        if not img or img.size != (32, 32) or not bb:
            continue
        d = by[X.CATS[c]]
        d["larg"].append(bb[2] - bb[0])
        d["alt"].append(bb[3] - bb[1])
        d["base_y"].append(bb[3] - 1)
        d["cores"].append(len({p[:3] for p in img.getdata() if p[3]}))
    R["itens"] = {c: {k: q(v) for k, v in d.items()} for c, d in sorted(by.items())}


def merge_existing(fns):
    out = os.path.join(OUT, "estudo-anatomia.json")
    if os.path.exists(out):
        R.update(json.load(open(out, encoding="utf8")))
    for fn in fns:
        fn()
    json.dump(R, open(out, "w", encoding="utf8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    if sys.argv[1:] == ["itens"]:
        merge_existing([items])
        sys.exit()
    for fn in (player_outfits, monsters, mounts, lambda: effects("effect"), lambda: effects("missile"), objects, items):
        fn()
        print("ok", getattr(fn, "__name__", "efeito"))
    out = os.path.join(OUT, "estudo-anatomia.json")
    json.dump(R, open(out, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(json.dumps(R, ensure_ascii=False)[:200], "\n->", out)
