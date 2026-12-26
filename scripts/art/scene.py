"""The table behind the menus. Run: python scripts/art/scene.py --view tall --time night --scale 0.4 --out FILE"""
import argparse
import math
import random
import sys

sys.path.insert(0, __file__.rsplit("/", 1)[0])
import kit  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument("--view", choices=["tall", "wide"], default="tall")
parser.add_argument("--time", choices=["night", "day"], default="night")
parser.add_argument("--scale", type=float, default=0.4)
parser.add_argument("--samples", type=int, default=48)
parser.add_argument("--out", required=True)
options = parser.parse_args()

SIZES = {"tall": (960, 1920), "wide": (2048, 1280)}
width, height = (round(side * options.scale) for side in SIZES[options.view])
night = options.time == "night"
kit.new_scene(width, height, options.samples, exposure=0.0)
kit.set_world("#0b1a18" if night else "#cfdcdc", 0.35 if night else 0.5)
random.seed(4)

boxwood = [kit.wood(f"boxwood{i}", "#e6bf84", "#94602c", "Z", seed=i * 1.7 + 0.4, rough=0.3, coat=0.6) for i in range(5)]
ebony = [kit.wood(f"ebony{i}", "#3a2218", "#120805", "Z", seed=i * 2.3, rough=0.26, coat=0.7) for i in range(5)]
light_square = [kit.wood(f"maple{i}", "#e2c294", "#b98c56", "Y", seed=i * 1.3, rough=0.3, coat=0.5, contrast=0.8) for i in range(4)]
dark_square = [kit.wood(f"walnut{i}", "#8a5530", "#43230f", "Y", seed=i * 1.9 + 9, rough=0.3, coat=0.5) for i in range(4)]
frame = kit.wood("frame", "#6b3d20", "#2a1409", "X", seed=3, rough=0.3, coat=0.6)
side_frame = kit.wood("frame-side", "#6b3d20", "#2a1409", "Y", seed=6, rough=0.3, coat=0.6)
brass = kit.brass()
eye = kit.plain("eye", "#140c08", 0.15, coat=1)

# The board: 64 separate tiles, so every edge catches a little light.
for file in range(8):
    for rank in range(8):
        tile = (light_square if (file + rank) % 2 else dark_square)[(file * 3 + rank * 5) % 4]
        kit.box((0.988, 0.988, 0.2), tile, (file - 3.5, rank - 3.5, -0.1), bevel=0.014, segments=2)
for side in (-1, 1):
    kit.box((9.9, 0.86, 0.34), frame, (0, side * 4.47, -0.13), bevel=0.07, segments=4)
    kit.box((0.86, 8.1, 0.34), side_frame, (side * 4.47, 0, -0.13), bevel=0.07, segments=4)
    kit.box((8.62, 0.05, 0.02), brass, (0, side * 4.28, 0.041), bevel=0.006)
    kit.box((0.05, 8.62, 0.02), brass, (side * 4.28, 0, 0.041), bevel=0.006)
# Green baize at night. In the morning the board stands on an oak table.
table = kit.felt("baize", "#2c6b50", "#123527", 0.8) if night else kit.wood("oak", "#dcb680", "#9f7140", "X", seed=5, size=0.45, rough=0.4, coat=0.2)
kit.box((60, 60, 1), table, (0, 0, -0.8), bevel=0)

at = lambda name: ("abcdefgh".index(name[0]) - 3.5, int(name[1]) - 4.5, 0)
place = lambda kind, name, army, turn=0.0: kit.piece(kind, army[(ord(name[0]) * 3 + int(name[1])) % 5], at(name), turn, eye=eye)

# A game in progress. Boxwood is near, ebony waits in the dark.
RIGHT = math.pi
place("k", "e2", boxwood, 0.35)
place("n", "d1", boxwood, RIGHT - 0.75)
place("p", "f3", boxwood)
if options.view == "tall":
    place("p", "c3", boxwood)
place("b", "g1", boxwood, 0.5)
place("q", "f5", ebony)
place("n", "c5", ebony, -0.6)
for name in ("a7", "b6", "d6", "e6", "g7", "h6"):
    place("p", name, ebony)
for kind, name in (("r", "a8"), ("b", "c8"), ("k", "e8"), ("b", "f8"), ("r", "h8")):
    place(kind, name, ebony, 0.4)

if night:
    # A lamp from the upper left, moonlight from behind on the right, and a room full of small lights far away.
    kit.area((-5.2, -4.4, 6.4), (0.2, -1.8, 0.7), "#ffb870", 980, 1.3)
    kit.area((6.0, 6.5, 5.2), (0.4, -1.0, 0.9), "#86b8ff", 760, 2.2)
    kit.area((3.5, -9.5, 2.6), (0.4, -2.0, 0.7), "#ffcf9a", 110, 4.0)
    kit.box((90, 1, 60), kit.plain("wall", "#12302a", 0.9), (0, 36, 12), bevel=0)
    # Far away and far out of focus, each bulb becomes a soft disc. They hang in loose strings, not in rows.
    tall = options.view == "tall"
    spread = 5.6 if tall else 15
    for index in range(22 if tall else 40):
        x = random.uniform(-spread, spread) + 0.6
        z = random.uniform(0.5, 4.6 if tall else 5.4)
        warm = random.random() < 0.82
        color = random.choice(["#ff8a22", "#ffa63c", "#ff7a14"]) if warm else random.choice(["#3fa98e", "#5f92dc"])
        bulb = kit.sphere(random.uniform(0.1, 0.24), kit.glow("bulb", color, random.uniform(10, 62)), (x, random.uniform(19, 33), z), 12)
        # They are seen, and mirrored in the varnish, but don't light the table.
        bulb.visible_diffuse = bulb.visible_shadow = bulb.visible_transmission = False
else:
    # Morning sun from the left, and a garden far away behind a window, all in soft discs of light.
    kit.sun((0.72, 0.5, -0.66), "#ffdcaa", 3.7, 0.014)
    kit.area((-7, -4, 6), (0, 0, 0.4), "#dcebff", 380, 5)
    kit.area((5, 7, 6), (0, 0, 0.6), "#fff0cf", 320, 3)
    tall = options.view == "tall"
    garden = kit.Nodes("garden")
    height_up = garden.add("ShaderNodeSeparateXYZ")
    garden.link(garden.mapped((1, 1, 1)), height_up.inputs[0])
    leaves = garden.ramp(garden.noise(garden.mapped((0.16, 1, 0.22)), 1.0, 3.0), 0.35, 0.7)
    greens = garden.mix(leaves, kit.srgb("#5f8a55"), kit.srgb("#b9cf93"))
    garden.link(garden.mix(garden.ramp(height_up.outputs[2], -9.5, 0.5), greens, kit.srgb("#eef4e6")), garden.surface.inputs["Emission Color"])
    garden.set(Base_Color=(0, 0, 0, 1), Emission_Strength=0.95)
    garden.surface.inputs["Specular IOR Level"].default_value = 0
    wall = kit.box((90, 1, 60), garden.material, (0, 36, 12), bevel=0)
    spread = 5.6 if tall else 15
    for index in range(30 if tall else 64):
        x = random.uniform(-spread, spread) + 0.6
        z = random.uniform(0.4, 5.2 if tall else 5.8)
        color = random.choice(["#fff2c2", "#f4f7d0", "#ffe39a", "#dff0b8", "#ffffff"])
        spot = kit.sphere(random.uniform(0.12, 0.34), kit.glow("spot", color, random.uniform(3, 11)), (x, random.uniform(20, 33), z), 12)
        spot.visible_diffuse = spot.visible_shadow = spot.visible_transmission = False
    wall.visible_diffuse = wall.visible_shadow = False

focus = (0.5, -2.5, 1.0)
if options.view == "tall":
    kit.camera((-1.0, -11.6, 2.45), (0.12, -1.7, 1.12), lens=49, focus=focus, fstop=0.2, shift=(0.0, -0.18))
else:
    kit.camera((-1.7, -9.6, 1.9), (0.35, -1.5, 1.1), lens=52, focus=focus, fstop=0.2, shift=(-0.25, -0.02))
kit.render(options.out)
