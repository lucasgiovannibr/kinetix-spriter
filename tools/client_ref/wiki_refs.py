"""
Referências de equipamentos escolhidas pelo usuário (lista do TibiaWiki), tiradas do cliente local.
Só para estudo local: as sprites são da CipSoft.

  python tools/client_ref/wiki_refs.py

Grava em referencias-cliente/wiki-itens/:
  <categoria>.png      prancha ampliada 6× (fundo do jogo + grade de 1 px por pixel)
  medidas.json         tamanho, ocupação, cores, contorno, luz por item
"""
import json
import os
import sys

from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(__file__))
import extract as X  # noqa: E402
from study import analyze  # noqa: E402

REFS = {
    "capacetes": ["Zaoan Helmet", "Visage of the End Days", "The Epic Wisdom", "Stag Helmet", "Shroud of Despair",
                  "Prismatic Helmet", "Norcferatu Skullguard", "Moonsilver Trail Hood", "Moonsilver Strike Helm",
                  "Moonsilver Spirit Mask", "Moonsilver Nimbus Hat", "Moonsilver Battle Visor"],
    "armaduras": ["Soulshroud", "Soulshell", "Soulmantle", "Soulgarb", "Skullcracker Armor", "Robe of the Underworld",
                  "Norcferatu Tuskplate", "Norcferatu Bonecloak", "Norcferatu Bloodhide"],
    "escudos": ["Lion Shield", "Soulbastion", "Shield of Corruption", "Ornate Shield", "Mastermind Shield", "Blessed Shield"],
    "calcas": ["Demon Legs", "Dragon Scale Legs", "Golden Legs", "Legs of Enlightenment", "Norcferatu Bloodstrider",
               "Norcferatu Thornwraps", "Sanguine Greaves", "Sanguine Trousers"],
    "spellbooks": ["Verdant Ratbook", "Stag Spellbook", "Spellbook of Ancient Arcana", "Eldritch Tome"],
    "botas": ["Corrupted Moonsilver Footwraps", "Corrupted Moonsilver Sabatons", "Frostflower Boots", "Gnomish Footwraps",
              "Pair of Soulwalkers", "Sanguine Galoshes", "Soulsoles", "Yalahari Footwraps"],
    "aljavas": ["Verdant Rat Quiver", "Dusk Rat Quiver", "Red Quiver", "Candy-Coated Quiver"],
    "machados": ["Chopper of Destruction", "Demonwing Axe", "Falcon Battleaxe", "Grand Sanguine Hatchet", "Phantasmal Axe",
                 "Plague Bite", "Souleater", "Stellar Moonsilver Chopper"],
    "clavas": ["Stellar Moonsilver Mace", "Stellar Moonsilver Crusher", "Soulmaimer", "Soulcrusher", "Sanguine Cudgel"],
    "espadas": ["The Calamity", "Soulcutter", "Slayer of Destruction", "Siphoning Inferniarch Slayer",
                "Siphoning Inferniarch Blade", "Moonsilver Claymore"],
    "rods": ["Stellar Moonsilver Sceptre", "Underworld Rod", "Soulhexer", "Sanguine Rod", "Rod of Destruction", "Grand Sanguine Rod"],
    "wands": ["Wand of Voodoo", "Wand of Draconia", "Wand of Destruction", "Stellar Moonsilver Channeler", "Falcon Wand"],
    "distancia": ["Arbalest", "Crossbow of Destruction", "Crude Umbral Crossbow", "Grand Sanguine Crossbow",
                  "Moonsilver Crossbow", "Stellar Moonsilver Crossbow", "Soulpiercer"],
    "municao": ["Firestorm Arrow", "Diamond Arrow", "Terrastorm Arrow", "Arrow"],
    "punhos": ["Stellar Moonsilver Katar", "Umbral Master Katar", "Sanguine Claws", "Rending Inferniarch Claws",
               "Moonsilver Katar", "Fists of Enlightenment"],
}

OUT = os.path.join(X.OUT, "wiki-itens")
K = 6


def find_id(name):
    want = name.lower()
    hits = [i for i, n in X.NAMES.items() if n and n.lower() == want and i in X.OBJ]
    return min(hits) if hits else None


def main():
    os.makedirs(OUT, exist_ok=True)
    medidas, faltando = {}, []
    for cat, names in REFS.items():
        cells = []
        for n in names:
            i = find_id(n)
            img = X.item_img(i) if i else None
            if img is None:
                faltando.append(n)
                continue
            cells.append((n, i, img))
            m = analyze(img) or {}
            m.update(X.bbox_stats(img) if hasattr(X, "bbox_stats") else {})
            m["id"] = i
            medidas.setdefault(cat, {})[n] = m
        if not cells:
            continue
        cw = 32 * K + 16
        sheet = Image.new("RGBA", (cw * len(cells), cw + 28), X.BG)
        d = ImageDraw.Draw(sheet)
        for c, (n, i, img) in enumerate(cells):
            big = img.resize((img.width * K, img.height * K), Image.NEAREST)
            ox = c * cw + 8 + (32 * K - big.width)
            oy = 8 + (32 * K - big.height)
            sheet.alpha_composite(big, (max(0, ox), max(0, oy)))
            for g in range(0, 33):  # grade fina para contar pixels
                d.line([(c * cw + 8 + g * K, 8), (c * cw + 8 + g * K, 8 + 32 * K)], fill=(0, 0, 0, 40))
                d.line([(c * cw + 8, 8 + g * K), (c * cw + 8 + 32 * K, 8 + g * K)], fill=(0, 0, 0, 40))
            d.text((c * cw + 8, cw + 6), f"{n[:28]} ({i})", fill=(230, 230, 230, 255))
        sheet.save(os.path.join(OUT, f"{cat}.png"))
        print(cat, len(cells), "itens")
    json.dump({"medidas": medidas, "nao_encontrados": faltando}, open(os.path.join(OUT, "medidas.json"), "w", encoding="utf8"),
              ensure_ascii=False, indent=1)
    print("não encontrados:", faltando)


if __name__ == "__main__":
    main()
