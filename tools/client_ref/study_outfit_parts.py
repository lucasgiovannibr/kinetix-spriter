"""
Anatomia dos outfits de jogador por seção (só leitura, estudo local).

  python -W ignore tools/client_ref/study_outfit_parts.py

Usa a máscara de cor do próprio cliente (camada 1: amarelo = cabeça, vermelho = corpo, verde = pernas,
azul = pés) para separar as seções, e a pele (pixels fora da máscara, na rampa de pele) para achar
rosto, olhos e mãos. Mede tudo nas 4 direções (quadro parado, fase 0, sem addon).

Grava:
  referencias-cliente/estudo-outfit-partes.json
  referencias-cliente/outfit-secoes.png   (original | seções coloridas, 4 direções)
  referencias-cliente/outfit-rostos.png   (cabeças ampliadas 8×, 4 direções)
  referencias-cliente/outfit-olhos.png    (padrões de rosto mais comuns, por direção)
"""
import json
import os
import re
import statistics as st
import sys
from collections import Counter, defaultdict

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import extract as X  # noqa: E402
import tibia_assets as T  # noqa: E402

DIRS = ["N", "L", "S", "O"]  # índice x do padrão no cliente
PART_COLORS = {"cabeca": (255, 220, 0), "corpo": (220, 40, 40), "pernas": (40, 180, 60), "pes": (40, 90, 230),
               "pele": (255, 160, 190), "olho": (0, 255, 255), "contorno": (0, 0, 0), "fixo": (130, 130, 130)}


def is_skin(c):
    r, g, b = c
    return r >= 80 and r > g > b and 55 <= r - b <= 115 and 25 <= g - b <= 70 and r - g <= 60


def is_dark(c, lim=60):
    return max(c) < lim


def components(pts):
    pts = set(pts)
    out = []
    while pts:
        s = pts.pop()
        comp, stack = [s], [s]
        while stack:
            x, y = stack.pop()
            for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                if n in pts:
                    pts.remove(n)
                    comp.append(n)
                    stack.append(n)
        out.append(comp)
    return out


def bb(pts):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def q(lst):
    if not lst:
        return None
    s = sorted(lst)
    p = lambda k: s[min(len(s) - 1, int(k * (len(s) - 1)))]  # noqa: E731
    return {"n": len(s), "p10": p(.1), "mediana": p(.5), "p90": p(.9), "media": round(st.mean(s), 1)}


def analyse(base, mk):
    """Classifica cada pixel opaco e acha rosto/olhos/mãos."""
    w, h = base.size
    B, M = base.load(), mk.load()
    cls = {}
    for y in range(h):
        for x in range(w):
            p = B[x, y]
            if not p[3]:
                continue
            k = M[x, y]
            c = p[:3]
            if k[3]:
                key = {(1, 1, 0): "cabeca", (1, 0, 0): "corpo", (0, 1, 0): "pernas", (0, 0, 1): "pes"}.get(
                    (k[0] > 127, k[1] > 127, k[2] > 127), "fixo")
            elif is_skin(c):
                key = "pele"
            elif is_dark(c, 25):
                key = "contorno"
            else:
                key = "fixo"
            cls[(x, y)] = key
    # rosto = componente de pele (≥ 4 px) que mais encosta na cabeça (máscara amarela) ou no contorno
    # de cima; as outras peles são mãos/braços/pescoço. Olhos = escuros com ≥ 3 vizinhos (8) de pele.
    skin = [p for p, k in cls.items() if k == "pele"]
    head = {p for p, k in cls.items() if k == "cabeca"}
    comps = [c for c in components(skin) if len(c) >= 4]
    face, eyes, hands = None, [], []

    def touch(c):
        return sum((n in head) for x, y in c for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1), (x, y - 2)))

    if comps:
        best = max(comps, key=lambda c: (touch(c), -bb(c)[1]))
        if touch(best) == 0:  # sem cabeça tingível (capacete fixo etc.): a pele mais alta
            best = min(comps, key=lambda c: bb(c)[1])
        face = best
        hands = [c for c in comps if c is not best]
        fx0, fy0, fx1, fy1 = bb(face)
        fs = set(face)
        for y in range(fy0, fy1 + 1):
            for x in range(fx0, fx1 + 1):
                if (x, y) in fs or (x, y) not in cls:
                    continue
                c = B[x, y][:3]
                if not is_dark(c, 70):
                    continue
                around = sum(((x + i, y + j) in fs) for i in (-1, 0, 1) for j in (-1, 0, 1))
                if around >= 3 and fy0 < y < fy1:
                    eyes.append((x, y))
                    cls[(x, y)] = "olho"
    return cls, face, eyes, hands


def face_pattern(base, face, eyes, cls):
    """Rosto em texto: S pele, E olho, # contorno/escuro, o outro, . vazio. Com 1 linha a mais em cima."""
    fx0, fy0, fx1, fy1 = bb(face)
    fs, es = set(face), set(eyes)
    rows = []
    for y in range(fy0, fy1 + 1):
        r = ""
        for x in range(fx0, fx1 + 1):
            if (x, y) in es:
                r += "E"
            elif (x, y) in fs:
                r += "S"
            elif (x, y) not in cls:
                r += "."
            elif is_dark(base.getpixel((x, y))[:3], 40):
                r += "#"
            else:
                r += "o"
        rows.append(r)
    return "/".join(rows)


def main():
    txt = open(os.path.join(X.CANARY, "data", "XML", "outfits.xml"), encoding="utf8").read()
    outs = [(int(t), int(l), n) for t, l, n in re.findall(r'<outfit type="([01])" looktype="(\d+)" name="([^"]*)"', txt)]
    stats = defaultdict(lambda: defaultdict(list))
    patterns = defaultdict(Counter)
    eye_colors = Counter()
    eye_count = defaultdict(Counter)
    no_face = defaultdict(int)
    samples = []  # (nome, [(base, cls, head_box) por direção])
    for sex, look, name in outs:
        a = X.APPS["outfit"].get(look)
        if not a:
            continue
        per = []
        for d in range(4):
            base, mk = T.frame(X.SP, a, x=d), T.frame(X.SP, a, x=d, layer=1)
            if not base or not mk:
                per.append(None)
                continue
            D = DIRS[d]
            S = stats[D]
            cls, face, eyes, hands = analyse(base, mk)
            allp = list(cls)
            if not allp:
                per.append(None)
                continue
            ox0, oy0, ox1, oy1 = bb(allp)
            S["corpo_inteiro_larg"].append(ox1 - ox0 + 1)
            S["corpo_inteiro_alt"].append(oy1 - oy0 + 1)
            for part in ("cabeca", "corpo", "pernas", "pes", "pele", "contorno", "fixo"):
                pts = [p for p, k in cls.items() if k == part]
                S[f"{part}_pct"].append(round(100 * len(pts) / len(allp)))
                if pts and part in ("cabeca", "corpo", "pernas", "pes"):
                    x0, y0, x1, y1 = bb(pts)
                    # relativo aos pés (y) e à borda direita do boneco (x): o cliente ancora embaixo-direita
                    S[f"{part}_topo_y_rel_pes"].append(oy1 - y0)
                    S[f"{part}_base_y_rel_pes"].append(oy1 - y1)
                    S[f"{part}_larg"].append(x1 - x0 + 1)
                    S[f"{part}_alt"].append(y1 - y0 + 1)
                    S[f"{part}_centro_x_rel_dir"].append(round(ox1 - (x0 + x1) / 2, 1))
            if face:
                fx0, fy0, fx1, fy1 = bb(face)
                S["rosto_larg"].append(fx1 - fx0 + 1)
                S["rosto_alt"].append(fy1 - fy0 + 1)
                S["rosto_px"].append(len(face))
                S["rosto_topo_y_rel_topo_boneco"].append(fy0 - oy0)
                S["rosto_y_rel_pes"].append(oy1 - fy1)
                S["rosto_centro_x_rel_dir"].append(round(ox1 - (fx0 + fx1) / 2, 1))
                eye_count[D][len(eyes)] += 1
                for e in eyes:
                    eye_colors[base.getpixel(e)[:3]] += 1
                    S["olho_x_no_rosto"].append(e[0] - fx0)
                    S["olho_y_no_rosto"].append(e[1] - fy0)
                if len(eyes) == 2:
                    S["olhos_distancia_x"].append(abs(eyes[0][0] - eyes[1][0]))
                    S["olhos_mesma_linha"].append(int(eyes[0][1] == eyes[1][1]))
                patterns[D][face_pattern(base, face, eyes, cls)] += 1
                S["maos_qtd"].append(len(hands))
                for hnd in hands:
                    S["mao_px"].append(len(hnd))
            else:
                no_face[D] += 1
            per.append((base, cls, (ox0, oy0, ox1, oy1), face))
        samples.append((name + (" F" if sex == 0 else " M"), per))

    R = {
        "n_outfits": len(samples),
        "por_direcao": {D: {k: q(v) for k, v in sorted(S.items())} for D, S in stats.items()},
        "olhos_por_rosto": {D: c.most_common() for D, c in eye_count.items()},
        "sem_rosto_visivel": dict(no_face),
        "cor_dos_olhos": [(list(c), v) for c, v in eye_colors.most_common(12)],
        "padroes_de_rosto_mais_comuns": {D: [(p, v) for p, v in c.most_common(12)] for D, c in patterns.items()},
    }
    json.dump(R, open(os.path.join(X.OUT, "estudo-outfit-partes.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)

    # prancha 1: seções (original | colorido), recorte 44×44 embaixo-direita (onde fica o boneco), 4×
    pick = [s for s in samples if all(s[1])][:32]
    Z, C = 4, 44
    cw = C * Z
    cols = 2
    sheet = Image.new("RGB", (cols * (8 * cw + 24), ((len(pick) + cols - 1) // cols) * (cw + 6)), (75, 90, 60))
    for i, (name, per) in enumerate(pick):
        ox, oy = (i % cols) * (8 * cw + 24), (i // cols) * (cw + 6)
        for d, (base, cls, _, _) in enumerate(per):
            w, h = base.size
            box = (w - C, h - C, w, h)
            a = base.crop(box).resize((cw, cw), Image.NEAREST)
            sheet.paste(a, (ox + d * 2 * cw, oy), a)
            col = Image.new("RGBA", base.size, (0, 0, 0, 0))
            for p, k in cls.items():
                col.putpixel(p, PART_COLORS[k] + (255,))
            col = col.crop(box).resize((cw, cw), Image.NEAREST)
            sheet.paste(col, (ox + d * 2 * cw + cw, oy), col)
    sheet.save(os.path.join(X.OUT, "outfit-secoes.png"))

    # prancha 2: cabeças a 8× (janela 20×20 no topo do boneco, centrada no rosto)
    Z, win = 8, 20
    pick = [s for s in samples if all(s[1]) and all(p[3] for p in s[1])][:40]
    cell = win * Z
    cols = 2
    sheet = Image.new("RGB", (cols * (4 * cell + 24), ((len(pick) + cols - 1) // cols) * (cell + 6)), (75, 90, 60))
    for i, (name, per) in enumerate(pick):
        ox, oy = (i % cols) * (4 * cell + 24), (i // cols) * (cell + 6)
        for d, (base, cls, box, face) in enumerate(per):
            fx0, fy0, fx1, fy1 = bb(face)
            cx, cy = (fx0 + fx1) // 2, fy0 + 2
            crop = base.crop((cx - win // 2, cy - win // 2, cx + win // 2, cy + win // 2)).resize((cell, cell), Image.NEAREST)
            sheet.paste(crop, (ox + d * cell, oy), crop)
    sheet.save(os.path.join(X.OUT, "outfit-rostos.png"))

    # prancha 3: os 6 padrões de rosto mais comuns por direção, desenhados (pele, olho, contorno)
    Z = 14
    pal = {"S": (234, 188, 137), "E": (0, 0, 0), "#": (40, 25, 15), "o": (150, 150, 150), ".": (75, 90, 60)}
    cellw = 10 * Z
    sheet = Image.new("RGB", (6 * (cellw + 8), 4 * (cellw + 8)), (40, 40, 40))
    for r, D in enumerate(DIRS):
        for c, (p, _) in enumerate(patterns[D].most_common(6)):
            rows = p.split("/")
            img = Image.new("RGB", (cellw, cellw), (75, 90, 60))
            for y, row in enumerate(rows[:10]):
                for x, ch in enumerate(row[:10]):
                    img.paste(pal[ch], (x * Z, y * Z, (x + 1) * Z, (y + 1) * Z))
            sheet.paste(img, (c * (cellw + 8), r * (cellw + 8)))
    sheet.save(os.path.join(X.OUT, "outfit-olhos.png"))
    # prancha 4: anatomia anotada (Citizen M e F), 8×, original | seções, com legenda
    from PIL import ImageDraw
    Z, C = 8, 40
    cw = C * Z
    names = ["N (costas)", "L (leste, 3/4)", "S (frente)", "O (oeste, costas 3/4)"]
    looks = [(128, "Citizen M"), (136, "Citizen F")]
    sheet = Image.new("RGB", (4 * (2 * cw + 16), len(looks) * (cw + 30) + 40), (75, 90, 60))
    dr = ImageDraw.Draw(sheet)
    for r, (look, label) in enumerate(looks):
        a = X.APPS["outfit"][look]
        for d in range(4):
            base, mk = T.frame(X.SP, a, x=d), T.frame(X.SP, a, x=d, layer=1)
            cls, face, eyes, hands = analyse(base, mk)
            w, h = base.size
            box = (w - C, h - C, w, h)
            ox, oy = d * (2 * cw + 16), r * (cw + 30) + 20
            im = base.crop(box).resize((cw, cw), Image.NEAREST)
            sheet.paste(im, (ox, oy), im)
            col = Image.new("RGBA", base.size, (0, 0, 0, 0))
            for p, k in cls.items():
                col.putpixel(p, PART_COLORS[k] + (255,))
            col = col.crop(box).resize((cw, cw), Image.NEAREST)
            sheet.paste(col, (ox + cw, oy), col)
            dr.text((ox + 4, oy - 16), f"{label} - {names[d]}", fill=(255, 255, 255))
    leg = "amarelo=cabeca  vermelho=corpo  verde=pernas  azul=pes  rosa=pele(fixa)  ciano=olho  cinza=fixo  preto=contorno"
    dr.text((6, sheet.size[1] - 18), leg, fill=(255, 255, 255))
    sheet.save(os.path.join(X.OUT, "outfit-anatomia.png"))
    print(json.dumps({k: R[k] for k in ("n_outfits", "olhos_por_rosto", "sem_rosto_visivel", "cor_dos_olhos")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
