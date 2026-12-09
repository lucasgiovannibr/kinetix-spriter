"""
Leitor dos assets do cliente Tibia novo (protobuf appearances.dat + sprite sheets .bmp.lzma).
Uso só para ESTUDO local: as sprites são da CipSoft e não podem ser redistribuídas.
"""
import json
import lzma
import os
import re
from functools import lru_cache

from PIL import Image

SHEET = 384
SPRITE_SIZES = {0: (32, 32), 1: (32, 64), 2: (64, 32), 3: (64, 64)}


# ---------------- protobuf mínimo ----------------
def _varint(b, i):
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 0x7F) << s
        if c < 0x80:
            return r, i
        s += 7


def fields(b):
    """Itera (numero_campo, tipo, valor) de uma mensagem protobuf."""
    i, n = 0, len(b)
    while i < n:
        key, i = _varint(b, i)
        f, t = key >> 3, key & 7
        if t == 0:
            v, i = _varint(b, i)
        elif t == 2:
            ln, i = _varint(b, i)
            v = b[i : i + ln]
            i += ln
        elif t == 5:
            v = int.from_bytes(b[i : i + 4], "little")
            i += 4
        elif t == 1:
            v = int.from_bytes(b[i : i + 8], "little")
            i += 8
        else:
            raise ValueError(f"wire type {t}")
        yield f, t, v


def packed(v, t):
    if t == 0:
        return [v]
    out, i = [], 0
    while i < len(v):
        x, i = _varint(v, i)
        out.append(x)
    return out


def sub(v):
    return {f: val for f, _, val in fields(v)}


FLAG_BOOL = {2: "clip", 3: "bottom", 4: "top", 5: "container", 6: "cumulative", 7: "usable", 12: "liquidpool",
             13: "unpass", 14: "unmove", 15: "unsight", 16: "avoid", 18: "take", 19: "liquidcontainer", 20: "hang",
             22: "rotate", 24: "dont_hide", 25: "translucent", 28: "lying_object", 29: "animate_always",
             32: "fullbank", 42: "corpse", 45: "ammo"}


def parse_flags(b):
    fl = {}
    for f, t, v in fields(b):
        if f in FLAG_BOOL:
            fl[FLAG_BOOL[f]] = bool(v)
        elif f == 1:
            fl["bank"] = sub(v).get(1, 0)
        elif f == 21:
            fl["hook"] = sub(v).get(1, 0)
        elif f == 23:
            d = sub(v)
            fl["light"] = (d.get(1, 0), d.get(2, 0))
        elif f == 26:
            d = sub(v)
            fl["shift"] = (d.get(1, 0), d.get(2, 0))
        elif f == 27:
            fl["elevation"] = sub(v).get(1, 0)
        elif f == 30:
            fl["automap"] = sub(v).get(1, 0)
        elif f == 34:
            fl["clothes"] = sub(v).get(1, 0)
        elif f == 36:
            d = {}
            for ff, tt, vv in fields(v):
                if ff == 1:
                    d["category"] = vv
                elif ff == 4:
                    d["name"] = vv.decode("utf8", "replace")
            fl["market"] = d
        elif f == 64:
            fl["weapon_type"] = v
        elif f == 70:
            fl["hook_south"] = bool(v)
        elif f == 71:
            fl["hook_east"] = bool(v)
    return fl


def parse_sprite_info(b):
    si = {"pw": 1, "ph": 1, "pd": 1, "layers": 1, "ids": [], "phases": 1, "bbox": []}
    for f, t, v in fields(b):
        if f == 1:
            si["pw"] = v
        elif f == 2:
            si["ph"] = v
        elif f == 3:
            si["pd"] = v
        elif f == 4:
            si["layers"] = v
        elif f == 5:
            si["ids"] += packed(v, t)
        elif f == 6:
            si["phases"] = max(1, sum(1 for ff, _, _ in fields(v) if ff == 6))
        elif f == 7:
            si["bounding_square"] = v
        elif f == 9:
            d = sub(v)
            si["bbox"].append((d.get(1, 0), d.get(2, 0), d.get(3, 0), d.get(4, 0)))
    return si


def parse_appearance(b):
    a = {"id": 0, "groups": [], "flags": {}, "name": ""}
    for f, t, v in fields(b):
        if f == 1:
            a["id"] = v
        elif f == 2:
            g = {"fixed": 0, "info": None}
            for ff, tt, vv in fields(v):
                if ff == 1:
                    g["fixed"] = vv
                elif ff == 3:
                    g["info"] = parse_sprite_info(vv)
            a["groups"].append(g)
        elif f == 3:
            a["flags"] = parse_flags(v)
        elif f == 4:
            a["name"] = v.decode("utf8", "replace")
    return a


def load_appearances(things_dir):
    cat = json.load(open(os.path.join(things_dir, "catalog-content.json"), encoding="utf8"))
    app_file = next(c["file"] for c in cat if c["type"] == "appearances")
    data = open(os.path.join(things_dir, app_file), "rb").read()
    out = {"object": {}, "outfit": {}, "effect": {}, "missile": {}}
    kinds = {1: "object", 2: "outfit", 3: "effect", 4: "missile"}
    for f, t, v in fields(data):
        if f in kinds:
            a = parse_appearance(v)
            out[kinds[f]][a["id"]] = a
    sheets = sorted(
        [(c["firstspriteid"], c["lastspriteid"], c["spritetype"], c["file"]) for c in cat if c["type"] == "sprite"]
    )
    return out, sheets


# ---------------- sprite sheets ----------------
class Sprites:
    def __init__(self, things_dir, sheets):
        self.dir = things_dir
        self.sheets = sheets
        self.firsts = [s[0] for s in sheets]

    @lru_cache(maxsize=256)
    def _sheet(self, file):
        b = open(os.path.join(self.dir, file), "rb").read()
        i = 0
        while b[i] == 0:
            i += 1
        i += 5  # 0x70 0x0A 0xFA 0x80 0x24
        while b[i] & 0x80:
            i += 1
        i += 1
        props = b[i]
        dict_size = int.from_bytes(b[i + 1 : i + 5], "little")
        i += 5 + 8
        lc, rem = props % 9, props // 9
        lp, pb = rem % 5, rem // 5
        dec = lzma.LZMADecompressor(
            format=lzma.FORMAT_RAW,
            filters=[{"id": lzma.FILTER_LZMA1, "dict_size": dict_size, "lc": lc, "lp": lp, "pb": pb}],
        )
        raw = dec.decompress(b[i:])
        off = int.from_bytes(raw[10:14], "little")
        img = Image.frombuffer("RGBA", (SHEET, SHEET), raw[off : off + SHEET * SHEET * 4], "raw", "BGRA", 0, -1)
        img = img.copy()
        # magenta = transparente
        px = img.load()
        data = img.getdata()
        img.putdata([(0, 0, 0, 0) if (r, g, b_) == (255, 0, 255) else (r, g, b_, a) for r, g, b_, a in data])
        return img

    def get(self, sid):
        if sid <= 0:
            return None
        import bisect

        k = bisect.bisect_right(self.firsts, sid) - 1
        if k < 0:
            return None
        first, last, stype, file = self.sheets[k]
        if sid > last:
            return None
        w, h = SPRITE_SIZES.get(stype, (32, 32))
        cols = SHEET // w
        off = sid - first
        x, y = (off % cols) * w, (off // cols) * h
        return self._sheet(file).crop((x, y, x + w, y + h))


def sprite_index(si, x=0, y=0, z=0, layer=0, phase=0):
    return ((((phase % si["phases"]) * si["pd"] + z) * si["ph"] + y) * si["pw"] + x) * si["layers"] + layer


def frame(sprites, app, x=0, y=0, z=0, layer=0, phase=0, group=0):
    if not app["groups"]:
        return None
    g = app["groups"][min(group, len(app["groups"]) - 1)]["info"]
    if not g or not g["ids"]:
        return None
    i = sprite_index(g, x, y, z, layer, phase)
    if i >= len(g["ids"]):
        return None
    return sprites.get(g["ids"][i])


# ---------------- dados do servidor / editor ----------------
def load_item_names(items_xml):
    names = {}
    if not os.path.exists(items_xml):
        return names
    txt = open(items_xml, encoding="utf8", errors="replace").read()
    for m in re.finditer(r'<item\s+(?:id="(\d+)"|fromid="(\d+)"\s+toid="(\d+)")[^>]*?name="([^"]*)"', txt):
        if m.group(1):
            names[int(m.group(1))] = m.group(4)
        else:
            for k in range(int(m.group(2)), int(m.group(3)) + 1):
                names[k] = m.group(4)
    return names
