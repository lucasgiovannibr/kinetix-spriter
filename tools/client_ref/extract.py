"""
Gera pranchas de REFERÊNCIA (estudo local) a partir do cliente Tibia novo + dados do Canary e do Remere's.

  python tools/client_ref/extract.py

Saída: referencias-cliente/*.png  e  referencias-cliente/medidas.json
NÃO distribuir: as sprites pertencem à CipSoft. Servem só para entender formatos, tamanhos e encaixes.
"""
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
from tibia_assets import Sprites, frame, load_appearances, load_item_names  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OT = os.path.abspath(os.path.join(ROOT, ".."))
THINGS = os.path.join(OT, "CLIENTES", "otclient", "data", "things", "1540")
CANARY = os.path.join(OT, "meu-server", "canary", "canary-main")
RME = os.path.join(OT, "meu-server", "map-editor", "remeres-map-editor", "data", "materials")
OUT = os.path.join(ROOT, "referencias-cliente")
os.makedirs(OUT, exist_ok=True)

BG = (58, 66, 54, 255)
SCALE = 2

print("lendo appearances…")
APPS, SHEETS = load_appearances(THINGS)
SP = Sprites(THINGS, SHEETS)
OBJ = APPS["object"]
NAMES = load_item_names(os.path.join(CANARY, "data", "items", "items.xml"))
MEASURES = {}


def name_of(i):
    return NAMES.get(i) or OBJ.get(i, {}).get("name") or ""


def item_img(i, **kw):
    a = OBJ.get(i)
    return frame(SP, a, **kw) if a else None


def bbox_stats(img):
    """Medidas úteis: caixa ocupada, nº de cores, % de pixels de contorno escuro."""
    if img is None:
        return None
    a = img.getchannel("A")
    bb = a.getbbox()
    if not bb:
        return None
    px = [p for p in img.get_flattened_data() if p[3] > 0] if hasattr(img, "get_flattened_data") else [p for p in img.getdata() if p[3] > 0]
    colors = len(set(p[:3] for p in px))
    semi = sum(1 for p in px if p[3] < 255)
    dark = sum(1 for p in px if max(p[:3]) < 50)
    return {"w": img.width, "h": img.height, "bbox": bb, "bw": bb[2] - bb[0], "bh": bb[3] - bb[1],
            "colors": colors, "pixels": len(px), "semi_alpha": semi, "dark_pct": round(100 * dark / len(px), 1)}


def sheet(rows, file, cell=64, label_h=22):
    """rows: lista de (titulo, [(img, legenda), ...]). Cada célula tem cell×cell px (×SCALE)."""
    cw = cell * SCALE + 6
    maxn = max((len(r[1]) for r in rows), default=1)
    title_w = 150
    W = title_w + maxn * cw + 8
    H = sum(cell * SCALE + label_h + 8 for _ in rows) + 8
    im = Image.new("RGBA", (W, H), BG)
    d = ImageDraw.Draw(im)
    y = 8
    for title, cells in rows:
        d.text((6, y + 4), title[:24], fill=(230, 220, 160, 255))
        for k, (img, cap) in enumerate(cells):
            x = title_w + k * cw
            # grade do tile: célula 64×64 com o tile-base 32×32 no canto inferior direito
            d.rectangle([x, y, x + cell * SCALE - 1, y + cell * SCALE - 1], outline=(70, 80, 66, 255))
            d.rectangle([x + (cell - 32) * SCALE, y + (cell - 32) * SCALE, x + cell * SCALE - 1, y + cell * SCALE - 1], outline=(96, 110, 90, 255))
            if img is not None:
                big = img.resize((img.width * SCALE, img.height * SCALE), Image.NEAREST)
                # ancorado embaixo-direita, como o cliente desenha
                im.alpha_composite(big, (x + cell * SCALE - big.width, y + cell * SCALE - big.height))
            d.text((x, y + cell * SCALE + 3), str(cap)[:20], fill=(200, 200, 200, 255))
        y += cell * SCALE + label_h + 8
    im.save(os.path.join(OUT, file))
    print("  ", file)


# ---------------- paredes (Remere's walls.xml) ----------------
WALL_ORDER = ["pole", "horizontal", "vertical", "corner", "north end", "south end", "east end", "west end",
              "north T", "south T", "east T", "west T", "intersection",
              "northwest diagonal", "northeast diagonal", "southwest diagonal", "southeast diagonal"]
DOOR_ORDER = [("normal", False), ("normal", True), ("locked", False), ("quest", False), ("magic", False),
              ("window", None), ("hatch_window", False), ("archway", None)]


def parse_xml(path):
    txt = open(path, encoding="utf8", errors="replace").read()
    txt = re.sub(r"&(?!amp;|lt;|gt;|quot;|apos;|#)", "&amp;", txt)
    return ET.fromstring(txt)


def walls():
    root = parse_xml(os.path.join(RME, "brushs", "walls.xml"))
    rows_pieces, rows_doors = [], []
    m = defaultdict(list)
    for b in root.iter("brush"):
        if b.get("type") != "wall":
            continue
        name = b.get("name")
        pieces, doors = {}, {}
        for w in b.findall("wall"):
            t = w.get("type")
            items = [(int(it.get("id")), int(it.get("chance") or "1")) for it in w.findall("item")]
            items.sort(key=lambda x: -x[1])
            if items:
                pieces[t] = items[0][0]
            for dr in w.findall("door"):
                key = (dr.get("type"), dr.get("open") == "true" if dr.get("open") else None, t)
                doors.setdefault(key, int(dr.get("id")))
        cells = [(item_img(pieces[t]) if t in pieces else None, t) for t in WALL_ORDER if t in pieces]
        if len(cells) >= 3:
            rows_pieces.append((name, cells))
            for t in WALL_ORDER:
                if t in pieces:
                    st = bbox_stats(item_img(pieces[t]))
                    if st:
                        m[t].append(st)
        dcells = []
        for orient in ("horizontal", "vertical"):
            for dt, op in DOOR_ORDER:
                i = doors.get((dt, op, orient))
                if i:
                    dcells.append((item_img(i), f"{orient[0].upper()} {dt}{' aberta' if op else ''}"))
        if len(dcells) >= 4:
            rows_doors.append((name, dcells))
    sheet(rows_pieces[:40], "paredes-pecas.png")
    sheet(rows_doors[:30], "paredes-portas.png")
    MEASURES["paredes"] = summarize(m)


# ---------------- pisos e bordas ----------------
EDGE_ORDER = ["n", "e", "s", "w", "cnw", "cne", "csw", "cse", "dnw", "dne", "dsw", "dse"]


def grounds():
    broot = parse_xml(os.path.join(RME, "borders", "borders.xml"))
    borders = {}
    for b in broot.iter("border"):
        borders[b.get("id")] = {e.get("edge"): int(e.get("item")) for e in b.findall("borderitem")}
    root = parse_xml(os.path.join(RME, "brushs", "grounds.xml"))
    rows, m = [], defaultdict(list)
    for b in root.iter("brush"):
        if b.get("type") != "ground":
            continue
        items = [(int(it.get("id")), int(it.get("chance") or "1")) for it in b.findall("item")]
        if not items:
            continue
        items.sort(key=lambda x: -x[1])
        cells = [(item_img(i), f"piso {i}") for i, _ in items[:4]]
        bd = b.find("border")
        if bd is not None and bd.get("id") in borders:
            e = borders[bd.get("id")]
            cells += [(item_img(e[k]), k) for k in EDGE_ORDER if k in e]
            for k in EDGE_ORDER:
                if k in e:
                    st = bbox_stats(item_img(e[k]))
                    if st:
                        m["borda_" + k].append(st)
        for i, _ in items[:1]:
            st = bbox_stats(item_img(i))
            if st:
                m["piso"].append(st)
        if len(cells) > 4:
            rows.append((b.get("name"), cells))
    sheet(rows[:40], "pisos-bordas.png", cell=32)
    MEASURES["pisos"] = summarize(m)


# ---------------- itens por categoria do market ----------------
CATS = {1: "armaduras", 2: "amuletos", 3: "botas", 4: "containers", 5: "decoracao", 6: "comida", 7: "capacetes",
        8: "calcas", 10: "pocoes", 11: "aneis", 12: "runas", 13: "escudos", 14: "ferramentas", 15: "valiosos",
        16: "municao", 17: "machados", 18: "clavas", 19: "distancia", 20: "espadas", 21: "varinhas",
        24: "produtos-criaturas", 28: "mochilas"}


def items():
    by = defaultdict(list)
    for i, a in OBJ.items():
        c = a["flags"].get("market", {}).get("category")
        if c in CATS:
            by[c].append(i)
    rows, m = [], defaultdict(list)
    for c, label in CATS.items():
        ids = sorted(by[c])
        step = max(1, len(ids) // 14)
        pick = ids[::step][:14]
        rows.append((f"{label} ({len(ids)})", [(item_img(i), name_of(i)) for i in pick]))
        for i in ids:
            st = bbox_stats(item_img(i))
            if st:
                m[label].append(st)
    sheet(rows, "itens-por-categoria.png", cell=32, label_h=12)
    MEASURES["itens"] = summarize(m)


def stackables():
    rows = []
    for i in (3031, 3035, 3043, 3447, 3446, 3277, 3029, 3030, 3032, 3033, 3026, 3028, 6558, 3725):
        a = OBJ.get(i)
        if not a or not a["flags"].get("cumulative"):
            continue
        g = a["groups"][0]["info"]
        cells = []
        for k in range(g["pw"] * g["ph"]):
            cells.append((frame(SP, a, x=k % g["pw"], y=k // g["pw"]), ["1", "2", "3", "4", "5", "10", "25", "50"][k] if k < 8 else k))
        rows.append((name_of(i), cells))
    sheet(rows, "empilhaveis.png", cell=32, label_h=12)


def lights():
    ids = [i for i, a in OBJ.items() if a["flags"].get("light") and a["flags"].get("unmove") and not a["flags"].get("bank")]
    ids.sort()
    step = max(1, len(ids) // 60)
    pick = ids[::step][:60]
    rows = []
    for r in range(0, len(pick), 12):
        rows.append(("luzes", [(item_img(i), f"{i} L{OBJ[i]['flags']['light'][0]}") for i in pick[r : r + 12]]))
    sheet(rows, "luminarias.png")
    MEASURES["luzes"] = {"total": len(ids), "intensidades": Counter(OBJ[i]["flags"]["light"][0] for i in ids).most_common(8)}


# ---------------- outfits, montarias, monstros ----------------
def outfit_cells(look, frames_walk=True):
    a = APPS["outfit"].get(look)
    if not a:
        return []
    cells = [(frame(SP, a, x=d), ["N", "L", "S", "O"][d]) for d in range(4)]
    if frames_walk and len(a["groups"]) > 1:
        g = a["groups"][1]["info"]
        for p in range(min(g["phases"], 8)):
            cells.append((frame(SP, a, x=2, phase=p, group=1), f"andar {p + 1}"))
    return cells


def outfits():
    txt = open(os.path.join(CANARY, "data", "XML", "outfits.xml"), encoding="utf8").read()
    looks = [(int(l), n) for l, n in re.findall(r'looktype="(\d+)" name="([^"]+)"', txt)][:16]
    rows = [(n, outfit_cells(l)) for l, n in looks]
    sheet(rows, "outfits.png")
    txt = open(os.path.join(CANARY, "data", "XML", "mounts.xml"), encoding="utf8").read()
    mounts = [(int(c), n) for c, n in re.findall(r'clientid="(\d+)" name="([^"]+)"', txt)][::12][:16]
    sheet([(n, outfit_cells(c)) for c, n in mounts], "montarias.png")
    a = APPS["outfit"][looks[0][0]]
    MEASURES["outfit_exemplo"] = [{k: g["info"][k] for k in ("pw", "ph", "pd", "layers", "phases")} | {"grupo": g["fixed"]} for g in a["groups"]]


def monsters():
    base = os.path.join(CANARY, "data-otservbr-global", "monster")
    found = []
    for dirpath, _, files in os.walk(base):
        for f in files:
            if not f.endswith(".lua"):
                continue
            t = open(os.path.join(dirpath, f), encoding="utf8", errors="replace").read()
            mt = re.search(r"lookType\s*=\s*(\d+)", t)
            mn = re.search(r'Game\.createMonsterType\("([^"]+)"\)', t)
            if mt and mn and int(mt.group(1)) > 0:
                found.append((os.path.basename(dirpath), mn.group(1), int(mt.group(1))))
    found.sort()
    by = defaultdict(list)
    for fam, n, l in found:
        by[fam].append((n, l))
    rows, m = [], defaultdict(list)
    for fam, lst in sorted(by.items()):
        pick = lst[:: max(1, len(lst) // 10)][:10]
        rows.append((fam, [(frame(SP, APPS["outfit"][l], x=2), n) for n, l in pick if l in APPS["outfit"]]))
        for n, l in lst:
            if l in APPS["outfit"]:
                st = bbox_stats(frame(SP, APPS["outfit"][l], x=2))
                if st:
                    m["monstro_" + ("64" if st["w"] == 64 else "32")].append(st)
    sheet(rows, "monstros.png", label_h=12)
    MEASURES["monstros"] = summarize(m)


def summarize(m):
    out = {}
    for k, lst in m.items():
        n = len(lst)
        avg = lambda key: round(sum(s[key] for s in lst) / n, 1)  # noqa: E731
        out[k] = {"n": n, "tamanhos": Counter(f"{s['w']}x{s['h']}" for s in lst).most_common(3),
                  "bbox_w_medio": avg("bw"), "bbox_h_medio": avg("bh"), "cores_medias": avg("colors"),
                  "pct_escuro": avg("dark_pct"), "com_semi_alpha": sum(1 for s in lst if s["semi_alpha"]),
                  "bbox_exemplo": lst[0]["bbox"]}
    return out


if __name__ == "__main__":
    for fn in (walls, grounds, items, stackables, lights, outfits, monsters):
        print(fn.__name__)
        fn()
    json.dump(MEASURES, open(os.path.join(OUT, "medidas.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print("ok ->", OUT)
