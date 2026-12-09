"""
Moldes para a IA: sprites oficiais 32×32 por categoria, tiradas do cliente local.
Uso só local (o usuário pediu, 2026-12-08): a IA repinta o molde com o tema pedido,
mantendo pose, tamanho, contorno e nível de detalhe do cliente. Não publicar.

  python tools/client_ref/moldes.py   → referencias-cliente/moldes/<categoria>/<nome>.png
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import extract as X  # noqa: E402
from wiki_refs import REFS, find_id  # noqa: E402

CATS = {
    "helmet": REFS["capacetes"], "armor": REFS["armaduras"], "shield": REFS["escudos"], "legs": REFS["calcas"],
    "book": REFS["spellbooks"], "boots": REFS["botas"], "quiver": REFS["aljavas"], "axe": REFS["machados"],
    "club": REFS["clavas"], "sword": REFS["espadas"], "rod": REFS["rods"], "wand": REFS["wands"],
    "arrow": REFS["municao"], "fist": REFS["punhos"],
    # Arbalest fica de fora: é a única besta desenhada espelhada
    "crossbow": ["Crossbow", "Crossbow of Destruction", "Crude Umbral Crossbow", "Grand Sanguine Crossbow",
                 "Moonsilver Crossbow", "Stellar Moonsilver Crossbow"],
    "bow": ["Bow", "Elvish Bow", "Composite Hornbow", "Yol's Bow", "Bow of Destruction", "Warsinger Bow",
            "Living Vine Bow", "Soulpiercer"],
}

# Clássicos do cliente: formas "limpas", boas para pedidos comuns (os itens novos da lista do
# usuário são muito exóticos: com 4 moldes Norcferatu, a "armadura de placas" virou caveira).
CLASSICOS = {
    "armor": ["Plate Armor", "Knight Armor", "Golden Armor", "Magic Plate Armor", "Crown Armor", "Dragon Scale Mail",
              "Demon Armor", "Leather Armor", "Chain Armor", "Brass Armor", "Blue Robe", "Paladin Armor", "Dwarven Armor"],
    "helmet": ["Steel Helmet", "Crown Helmet", "Warrior Helmet", "Royal Helmet", "Demon Helmet", "Golden Helmet",
               "Leather Helmet", "Viking Helmet", "Dwarven Helmet", "Horned Helmet", "Winged Helmet", "Crusader Helmet"],
    "legs": ["Plate Legs", "Knight Legs", "Crown Legs", "Leather Legs", "Chain Legs", "Brass Legs", "Dwarven Legs", "Blue Legs"],
    "boots": ["Leather Boots", "Steel Boots", "Boots of Haste", "Golden Boots", "Crocodile Boots", "Pirate Boots"],  # Fur Boots: escuro demais, a IA achatava
    "shield": ["Wooden Shield", "Steel Shield", "Dragon Shield", "Tower Shield", "Crown Shield", "Demon Shield",
               "Great Shield", "Guardian Shield", "Dwarven Shield", "Plate Shield", "Vampire Shield", "Phoenix Shield"],
    "sword": ["Longsword", "Broadsword", "Giant Sword", "Magic Sword", "Fire Sword", "Bright Sword", "Serpent Sword",
              "Spike Sword", "Two Handed Sword", "Sabre", "Crystal Sword", "Ice Rapier"],
    "axe": ["Axe", "Battle Axe", "Knight Axe", "Fire Axe", "Double Axe", "Barbarian Axe", "Dwarven Axe", "Naginata"],
    "book": ["Spellbook", "Spellbook of Enlightenment", "Spellbook of Warding", "Spellbook of Mind Control",
             "Spellbook of Lost Souls", "Spellbook of Dark Mysteries", "Brown Book",  # Book of Necromantic Rituals: tem forma de cetro, a IA desenhava um cetro
             "Black Book", "Orange Book", "Green Book", "Blue Book"],
    "club": ["Mace", "War Hammer", "Thunder Hammer", "Morning Star", "Battle Hammer", "Clerical Mace", "Dragon Hammer"],
}
for k, v in CLASSICOS.items():
    CATS[k] = v + CATS[k]

OUT = os.path.join(X.OUT, "moldes")
if __name__ == "__main__":
    for cat, names in CATS.items():
        # categorias com clássicos: os itens novos (exóticos) vão para extra/, fora do sorteio;
        # com eles, metade dos capacetes saía com formas estranhas (Nimbus Hat, Prismatic…)
        base = os.path.join(OUT, cat)
        os.makedirs(os.path.join(base, "extra"), exist_ok=True)
        for f in os.listdir(base):
            if f.endswith(".png"):
                os.remove(os.path.join(base, f))
        n = 0
        for name in names:
            i = find_id(name)
            img = X.item_img(i) if i else None
            if img is None or img.width > 32 or img.height > 32:
                print("pulei", name)
                continue
            extra = cat in CLASSICOS and name not in CLASSICOS[cat]
            img.save(os.path.join(OUT, cat, "extra" if extra else "", name.replace("'", "").replace(" ", "_") + ".png"))
            n += 1
        print(cat, n)
