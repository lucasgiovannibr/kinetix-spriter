"""
Moldes de OUTFIT para a IA: outfits de jogador do cliente local, parados, nas 4 direções (N, L, S, O),
completos (base + addon 1 + addon 2) e já pintados pela máscara de cor com cores neutras.
Uso só local (o usuário pediu, 2026-12-08): a IA repinta o molde com o tema pedido, mantendo pose,
proporção e perspectiva do cliente. Não publicar.

  python tools/client_ref/moldes_outfit.py → referencias-cliente/moldes/outfit/<Nome>/{N,L,S,O}.png (64×64)
"""
import os
import re
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(__file__))
import extract as X  # noqa: E402
from tibia_assets import frame  # noqa: E402

OUT = os.path.join(X.OUT, "moldes", "outfit")
DIRS = ["N", "L", "S", "O"]
# cores das 4 regiões da máscara (cabeça, corpo, pernas, pés), variando por outfit para a IA não
# herdar sempre a mesma combinação
SCHEMES = [
    ((150, 100, 50), (150, 40, 40), (60, 70, 130), (90, 60, 35)),
    ((90, 60, 35), (50, 90, 150), (120, 110, 90), (70, 50, 30)),
    ((200, 160, 80), (70, 120, 60), (110, 80, 50), (60, 45, 30)),
    ((60, 50, 45), (120, 60, 140), (70, 70, 80), (100, 70, 40)),
]


def tint(grey, mask, scheme):
    """Fórmula do cliente: pixel cinza × cor escolhida, na região marcada pela máscara."""
    g, m = grey.load(), mask.load() if mask else None
    out = grey.copy()
    o = out.load()
    for y in range(grey.height):
        for x in range(grey.width):
            r, gg, b, a = g[x, y]
            if not a or not m:
                continue
            mr, mg, mb, ma = m[x, y]
            if not ma:
                continue
            c = None
            if mr > 200 and mg > 200 and mb < 60: c = scheme[0]   # amarelo: cabeça
            elif mr > 200 and mg < 60 and mb < 60: c = scheme[1]  # vermelho: corpo
            elif mg > 200 and mr < 60 and mb < 60: c = scheme[2]  # verde: pernas
            elif mb > 200 and mr < 60 and mg < 60: c = scheme[3]  # azul: pés
            if c:
                o[x, y] = (r * c[0] // 255, gg * c[1] // 255, b * c[2] // 255, a)
    return out


# manequim: só o corpo (sem addons), todas as regiões no mesmo cinza; a IA veste o que o texto pedir
NEUTRAL = ((175, 175, 175),) * 4


def compose(a, di, group, phase, scheme, addons=True):
    img = Image.new("RGBA", (64, 64))
    for y in range(3 if addons else 1):  # base, addon 1, addon 2
        grey = frame(X.SP, a, x=di, y=y, phase=phase, group=group)
        if grey is None:
            continue
        mask = frame(X.SP, a, x=di, y=y, layer=1, phase=phase, group=group)
        part = tint(grey.convert("RGBA"), mask.convert("RGBA") if mask else None, scheme)
        img.alpha_composite(part, (64 - part.width, 64 - part.height))
    return img


def compose_mask(a, di, addons=True):
    """Máscara de cor (cabeça/corpo/pernas/pés) do outfit parado, base + addons, no mesmo enquadramento."""
    img = Image.new("RGBA", (64, 64))
    for y in range(3 if addons else 1):
        grey = frame(X.SP, a, x=di, y=y, phase=0, group=0)
        mask = frame(X.SP, a, x=di, y=y, layer=1, phase=0, group=0)
        if grey is None or mask is None:
            continue
        g, m = grey.convert("RGBA"), mask.convert("RGBA")
        # só onde a peça tem pixel (a máscara de baixo fica coberta pelo addon de cima)
        part = Image.new("RGBA", m.size)
        gp, mp, pp = g.load(), m.load(), part.load()
        for yy in range(m.height):
            for xx in range(m.width):
                if gp[xx, yy][3]:
                    r, gg, b, aa = mp[xx, yy]
                    pp[xx, yy] = (r, gg, b, 255) if aa else (0, 0, 0, 255)
        img.alpha_composite(part, (64 - part.width, 64 - part.height))
    return img


def main_mask():
    """--mascara: outfit/<Nome>/mask_{N,L,S,O}.png (preto = sem região: contorno, pele, detalhes fixos)."""
    txt = open(os.path.join(X.CANARY, "data", "XML", "outfits.xml"), encoding="utf8").read()
    looks = [(int(l), n) for t, l, n in re.findall(r'type="(\d)" looktype="(\d+)" name="([^"]+)"', txt) if t == "0"]
    for look, name in looks[:28]:
        a = X.APPS["outfit"].get(look)
        if not a:
            continue
        d = os.path.join(OUT, name.replace(" ", "_"))
        os.makedirs(d, exist_ok=True)
        for di, dn in enumerate(DIRS):
            compose_mask(a, di).save(os.path.join(d, f"mask_{dn}.png"))
    print("máscaras em", OUT)


def main_neutral():
    """--neutro: manequins em referencias-cliente/moldes/outfit_neutro/<Nome>/ (mesmo formato dos moldes)."""
    out = os.path.join(X.OUT, "moldes", "outfit_neutro")
    txt = open(os.path.join(X.CANARY, "data", "XML", "outfits.xml"), encoding="utf8").read()
    looks = [(int(l), n) for t, l, n in re.findall(r'type="(\d)" looktype="(\d+)" name="([^"]+)"', txt) if t == "0"]
    for look, name in looks[:28]:
        a = X.APPS["outfit"].get(look)
        if not a:
            continue
        d = os.path.join(out, name.replace(" ", "_"))
        os.makedirs(os.path.join(d, "walk"), exist_ok=True)
        for di, dn in enumerate(DIRS):
            compose(a, di, 0, 0, NEUTRAL, False).save(os.path.join(d, f"{dn}.png"))
            for ph in range(8):
                compose(a, di, 1, ph, NEUTRAL, False).save(os.path.join(d, "walk", f"{dn}_{ph}.png"))
    print("manequins em", out)


def main():
    txt = open(os.path.join(X.CANARY, "data", "XML", "outfits.xml"), encoding="utf8").read()
    looks = [(int(l), n) for t, l, n in re.findall(r'type="(\d)" looktype="(\d+)" name="([^"]+)"', txt) if t == "0"]
    n = 0
    for k, (look, name) in enumerate(looks[:28]):
        a = X.APPS["outfit"].get(look)
        if not a:
            continue
        d = os.path.join(OUT, name.replace(" ", "_"))
        os.makedirs(d, exist_ok=True)
        os.makedirs(os.path.join(d, "walk"), exist_ok=True)
        for di, dn in enumerate(DIRS):
            compose(a, di, 0, 0, SCHEMES[k % 4]).save(os.path.join(d, f"{dn}.png"))
            # andar: grupo 1 do cliente, 8 fases (mesmas cores do parado, para a transferência casar)
            for ph in range(8):
                compose(a, di, 1, ph, SCHEMES[k % 4]).save(os.path.join(d, "walk", f"{dn}_{ph}.png"))
        n += 1
    print(n, "outfits em", OUT)


if __name__ == "__main__":
    main_mask() if "--mascara" in sys.argv else main_neutral() if "--neutro" in sys.argv else main()
