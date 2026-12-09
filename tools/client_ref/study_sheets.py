"""Pranchas de estudo ampliadas (estudo local): paredes por material, árvores, móveis, pisos em repetição, criaturas."""
import os, sys, re, random
sys.path.insert(0, os.path.dirname(__file__))
import extract as X
from PIL import Image, ImageDraw
from tibia_assets import frame
random.seed(3)
OBJ, SP, APPS = X.OBJ, X.SP, X.APPS

def grid(cells, file, scale=4, cols=6, cell=64, bg=None):
    cw = cell * scale + 8
    rows = (len(cells) + cols - 1) // cols
    out = Image.new("RGBA", (cols * cw, rows * (cw + 12)), (30, 30, 34, 255))
    d = ImageDraw.Draw(out)
    grass = X.item_img(4515)
    for k, (img, cap) in enumerate(cells):
        if img is None: continue
        tile = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
        if bg:
            for y in range(0, cell, 32):
                for x in range(0, cell, 32): tile.alpha_composite(grass, (x, y))
        tile.alpha_composite(img, (cell - img.width, cell - img.height))
        x, y = (k % cols) * cw, (k // cols) * (cw + 12)
        out.alpha_composite(tile.resize((cell * scale, cell * scale), Image.NEAREST), (x, y))
        d.text((x, y + cell * scale + 1), cap[:28], fill=(230, 220, 160, 255))
    out.save(os.path.join(X.OUT, file)); print(file)

# 1) paredes: 6 materiais × (H, V, canto, poste, porta fechada H, porta aberta H)
root = X.parse_xml(os.path.join(X.RME, "brushs", "walls.xml"))
cells = []
for name in ["stone wall", "brick wall", "wooden wall", "framework wall", "marble wall", "bamboo wall"]:
    b = next((b for b in root.iter("brush") if b.get("name") == name), None)
    if b is None: continue
    pieces, doors = {}, {}
    for w in b.findall("wall"):
        it = sorted([(int(i.get("id")), int(i.get("chance") or 1)) for i in w.findall("item")], key=lambda t: -t[1])
        if it: pieces[w.get("type")] = it[0][0]
        for dr in w.findall("door"):
            doors.setdefault((w.get("type"), dr.get("type"), dr.get("open")), int(dr.get("id")))
    for t in ("horizontal", "vertical", "corner", "pole"):
        cells.append((X.item_img(pieces[t]) if t in pieces else None, f"{name}: {t}"))
    for key, lab in ((("horizontal", "normal", "false"), "porta H"), (("horizontal", "normal", "true"), "porta H aberta")):
        cells.append((X.item_img(doors[key]) if key in doors else None, f"{name}: {lab}"))
grid(cells, "estudo-paredes.png", scale=4, cols=6)

# 2) árvores / arbustos / pedras grandes (doodads de 64×64)
def ids(file):
    r = X.parse_xml(os.path.join(X.RME, "brushs", file))
    return [int(i.get("id")) for i in r.iter("item") if (i.get("id") or "").isdigit()]
tr = [i for i in dict.fromkeys(ids("trees.xml")) if X.item_img(i) is not None and X.item_img(i).size == (64, 64)]
grid([(X.item_img(i), f"{i} {X.name_of(i)}") for i in tr[::max(1, len(tr) // 18)][:18]], "estudo-arvores.png", scale=3, bg=True)

# 3) móveis/decoração 64×64 e 32×32 do market "decoração"
dec = [i for i, a in OBJ.items() if a["flags"].get("market", {}).get("category") == 5]
random.shuffle(dec)
grid([(X.item_img(i), f"{i} {X.name_of(i)}") for i in dec[:24]], "estudo-moveis.png", scale=3, bg=True)

# 4) pisos repetidos 3×3 (como aparecem no jogo) — 6 pisos
gr = X.parse_xml(os.path.join(X.RME, "brushs", "grounds.xml"))
cells = []
for name in ["grass", "sand", "cave", "dark cobblestone", "ice", "lava"]:
    b = next((b for b in gr.iter("brush") if b.get("name") == name and b.findall("item")), None)
    if b is None: continue
    its = [int(i.get("id")) for i in b.findall("item") if X.item_img(int(i.get("id"))) is not None and X.item_img(int(i.get("id"))).size == (32, 32)]
    if not its: continue
    big = Image.new("RGBA", (96, 96))
    for y in range(3):
        for x in range(3):
            big.alpha_composite(X.item_img(its[(x * 7 + y * 3) % len(its)]), (x * 32, y * 32))
    cells.append((big, name))
grid(cells, "estudo-pisos.png", scale=3, cols=3, cell=96)

# 5) criaturas: 4 direções de 6 monstros
looks = []
for dp, _, fs in os.walk(os.path.join(X.CANARY, "data-otservbr-global", "monster")):
    for f in fs:
        if f.endswith(".lua"):
            t = open(os.path.join(dp, f), encoding="utf8", errors="replace").read()
            m, n = re.search(r"lookType\s*=\s*(\d+)", t), re.search(r'createMonsterType\("([^"]+)"\)', t)
            if m and n and int(m.group(1)) in APPS["outfit"]:
                looks.append((n.group(1), int(m.group(1))))
want = ["Dragon", "Orc", "Rat", "Demon", "Cyclops", "Wolf", "Troll", "Minotaur", "Skeleton"]
pick = [l for l in looks if l[0] in want][:6]
cells = []
for n, l in pick:
    for dd, lab in enumerate("NLSO"):
        cells.append((frame(SP, APPS["outfit"][l], x=dd), f"{n} {lab}"))
grid(cells, "estudo-criaturas.png", scale=3, cols=8, bg=True)
