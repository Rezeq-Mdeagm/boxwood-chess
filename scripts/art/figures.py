"""The figures in the menus: eight opponents, the pieces on the main menu and the kings at the end of a game.

Run: python scripts/art/figures.py NAME... --out FOLDER (or "all")
"""
import argparse
import math
import sys

sys.path.insert(0, __file__.rsplit("/", 1)[0])
import bpy  # noqa: E402
import kit  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument("names", nargs="+")
parser.add_argument("--out", required=True)
parser.add_argument("--samples", type=int, default=128)
parser.add_argument("--scale", type=float, default=1.0)
options = parser.parse_args()


# How tall the pawn is.
PAWN = 1.0


def stage(width, height, key=1.0, glass=False, shiny=False):
    """A dark room with a warm lamp on the left, a cool one behind on the right, and two tall windows to mirror."""
    kit.new_scene(round(width * options.scale), round(height * options.scale), options.samples, transparent=True, exposure=0.15, bounces=12 if glass else 8)
    if glass:
        kit.set_sky("#04102c", "#9ec4ff", "#1b3f8f", 1.0)
    elif shiny:
        kit.set_sky("#10151b", "#c3cfda", "#39444f", 0.85)
    else:
        kit.set_world("#26323a", 0.55)
    kit.area((-3.4, -3.2, 4.6), (0, 0, 0.9), "#ffd09a", 330 * key, 1.1)
    kit.area((3.3, 2.6, 3.4), (0, 0, 1.0), "#9cc4ff", 420 * key, 1.4)
    kit.area((-2.6, 3.4, 2.6), (0, 0, 1.0), "#ffb56b", 210 * key, 1.4)
    kit.area((2.6, -4.6, 1.6), (0, 0, 0.9), "#fff1dc", 70 * key, 1.2, 3.4)
    kit.area((0, -0.4, 6.0), (0, 0, 0), "#fff4e2", 90 * key, 1.6)


def look(width, height, top, low=-0.36, distance=11.0, rise=1.6, middle=0.0):
    """Frames everything from `low` to `top`, from a little above."""
    center = (top + low) / 2
    tall = (top - low) * 1.04
    lens = 24.0 * distance / tall
    return kit.camera((middle, -distance, center + rise), (middle, 0, center), lens=lens)


def pedestal(material, ring, top=0.0, radius=0.74):
    """A turned foot with a brass ring, for the figure to stand on."""
    height = 0.3
    kit.lathe([(0.0, top), (radius - 0.08, top), (radius - 0.03, top - 0.012), (radius, top - 0.045), (radius, top - 0.085)], material, around=160)
    kit.lathe([(radius, top - 0.085), (radius + 0.03, top - 0.095), (radius + 0.036, top - 0.12), (radius + 0.03, top - 0.145), (radius, top - 0.155)], ring, around=160)
    kit.lathe([(radius, top - 0.155), (radius + 0.02, top - 0.17), (radius + 0.09, top - 0.215), (radius + 0.11, top - 0.26), (radius + 0.1, top - height), (0, top - height)], material, around=160)


def walnut(seed=1.0):
    return kit.wood("foot", "#6d4124", "#26120a", "X", seed=seed, size=1.1, rough=0.3, coat=0.5)


def opponent(kind, make, turn=0.0, scale=1.0, foot=None, eye="#120b08", key=1.0, glass=False, shiny=False):
    """The foot has the same size and place for everyone, so only the figure changes when you look through them."""
    width, height = 440, 600
    stage(width, height, key, glass, shiny)
    material = make()
    ring = kit.brass("ring", "#e0a941", 0.2, worn=0.3)
    pedestal(foot() if foot else walnut(), ring)
    kit.piece(kind, material, (0, 0, 0), turn, scale=scale, eye=kit.plain("eye", eye, 0.12, coat=1))
    look(width, height, 2.03)
    kit.render(f"{options.out}/{NAME}.png")


def crystal():
    """Clear blue stone, with a little light of its own so that it never looks dull."""
    material = kit.glass("crystal", "#5b9dff", 0.02, 1.0)
    surface = material.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Emission Color"].default_value = kit.srgb("#2f6dff")
    surface.inputs["Emission Strength"].default_value = 0.035
    return material


def obsidian():
    """Black stone with veins of gold."""
    n = kit.Nodes("obsidian")
    vector = n.mapped((1, 1, 1), (4.1, 2.2, 0.7))
    bent = n.noise(vector, 1.9, 6.0, 0.6, 1.7)
    vein = n.math("SUBTRACT", 1.0, n.ramp(n.math("ABSOLUTE", n.math("SUBTRACT", bent, 0.5)), 0.0, 0.03))
    vein = n.math("MULTIPLY", vein, n.ramp(n.noise(vector, 1.2, 2.0), 0.4, 0.62))
    n.link(n.mix(vein, kit.srgb("#121014"), kit.srgb("#f0b64a")), n.surface.inputs["Base Color"])
    n.link(vein, n.surface.inputs["Metallic"])
    n.set(Roughness=0.16, Coat_Weight=0.8, Coat_Roughness=0.04)
    return n.material


def mode_computer():
    width, height = 360, 420
    stage(width, height, shiny=True)
    kit.piece("n", kit.steel("steel", "#a9b6c4", 0.2), (0, 0, 0), -0.25, eye=kit.glow("eye", "#ffb03a", 9))
    look(width, height, 1.52, low=-0.12)
    kit.render(f"{options.out}/computer.png")


def mode_people():
    width, height = 480, 420
    stage(width, height)
    light = kit.wood("light", "#ecc386", "#a0672c", "Z", seed=0.6, rough=0.3, coat=0.5)
    dark = kit.wood("dark", "#4a2b1c", "#170a06", "Z", seed=2.3, rough=0.24, coat=0.7)
    kit.piece("k", dark, (0.42, 0.42, 0), 0.4)
    kit.piece("q", light, (-0.4, -0.05, 0), 0.0)
    look(width, height, 1.98, low=-0.12, middle=0.03)
    kit.render(f"{options.out}/people.png")


def mode_facing():
    """For two players at one device: a light and a dark knight, nose to nose."""
    width, height = 560, 420
    stage(width, height)
    light = kit.wood("light", "#ecc386", "#a0672c", "Z", seed=0.6, rough=0.3, coat=0.5)
    dark = kit.wood("dark", "#4a2b1c", "#170a06", "Z", seed=2.3, rough=0.24, coat=0.7)
    kit.piece("n", light, (-0.375, -0.03, 0), math.pi + 0.2, eye=kit.plain("eye", "#120b08", 0.12, coat=1))
    kit.piece("n", dark, (0.375, 0.03, 0), -0.2, eye=kit.plain("eye2", "#f0d9a8", 0.2, coat=1))
    look(width, height, 1.52, low=-0.12)
    kit.render(f"{options.out}/facing.png")


def mode_puzzles():
    width, height = 360, 420
    stage(width, height, glass=True)
    kit.piece("q", crystal(), (0, 0, 0), 0.2)
    look(width, height, 1.78, low=-0.12)
    kit.render(f"{options.out}/puzzles.png")


def book(size, cover, pages, ring, base, turn):
    """A leather book lying flat, with its spine to the front."""
    wide, deep, high = size
    across, along = math.cos(turn), math.sin(turn)
    spin = (0, 0, turn)

    def at(x, y, z):
        return (base[0] + x * across - y * along, base[1] + x * along + y * across, base[2] + z)

    for z in (0.02, high - 0.02):
        kit.box((wide, deep, 0.04), cover, at(0, 0, z), 0.014, rotation=spin)
    kit.box((wide, 0.1, high), cover, at(0, -deep / 2 + 0.03, high / 2), 0.045, 6, rotation=spin)
    kit.box((wide - 0.08, deep - 0.1, high - 0.07), pages, at(0, 0.01, high / 2), 0.004, rotation=spin)
    for x in (-0.36, -0.29, 0.29, 0.36):
        kit.box((0.022, 0.112, high + 0.012), ring, at(x * wide, -deep / 2 + 0.03, high / 2), 0.01, rotation=spin)


def mode_learn():
    """A pawn that has done its reading."""
    width, height = 480, 480
    stage(width, height, 1.1)
    gold = kit.brass("bands", "#e2ab48", 0.24)
    pages = kit.wood("pages", "#f6ebd0", "#cdb98c", "X", seed=4.0, size=0.5, rough=0.8, coat=0.0)
    leather = lambda name, color: kit.plain(name, color, 0.4, coat=0.35)  # noqa: E731
    book((1.62, 1.16, 0.3), leather("green", "#1c5a3c"), pages, gold, (0.02, 0, 0), 0.16)
    book((1.46, 1.06, 0.25), leather("red", "#8a241d"), pages, gold, (-0.04, 0, 0.3), -0.13)
    kit.piece("p", kit.wood("light", "#ecc386", "#a0672c", "Z", seed=0.6, rough=0.3, coat=0.5), (0, 0, 0.55), 0.0, 1.0)
    cap = kit.plain("cap", "#20262e", 0.55, coat=0.15)
    top = 0.55 + PAWN
    tip = (0.05, 0.02, -0.03)
    kit.lathe([(0.0, -0.05), (0.2, -0.05), (0.205, -0.17), (0.19, -0.17), (0.18, -0.06), (0, -0.06)], cap, (0, 0, top))
    kit.box((0.62, 0.62, 0.035), cap, (0, 0, top - 0.035), 0.01, rotation=(tip[0], tip[1], math.radians(38)))
    kit.sphere(0.03, gold, (0, 0, top - 0.005))
    kit.box((0.34, 0.016, 0.014), gold, (0.17, -0.1, top - 0.012), 0.005, rotation=(0, 0.03, math.radians(-31)))
    kit.lathe([(0.0, 0.0), (0.014, 0.0), (0.016, -0.12), (0.03, -0.14), (0.04, -0.27), (0, -0.27)], gold, (0.31, -0.19, top - 0.02), 24)
    look(width, height, top + 0.06, low=-0.12)
    kit.render(f"{options.out}/learn.png")


def trophy():
    width, height = 520, 520
    stage(width, height, shiny=True)
    # The bowl mirrors whatever stands in front of it, so give it two bright windows to show.
    kit.area((-2.6, -4.4, 1.9), (0, 0, 0.9), "#ffe2b0", 190, 1.3, 3.0)
    kit.area((2.0, -5.0, 1.2), (0, 0, 0.9), "#ffd9a0", 90, 0.8, 2.6)
    gold = kit.brass("gold", "#f6c25a", 0.27, worn=0.12)
    pedestal(walnut(5.0), kit.brass("ring", "#e2ab48", 0.24), radius=0.46)
    cup = [(0, 0), (0.33, 0), (0.345, 0.02), (0.335, 0.05), (0.24, 0.09), (0.11, 0.17), (0.075, 0.27), (0.08, 0.33), (0.135, 0.36), (0.145, 0.39), (0.135, 0.42)]
    cup += [(0.085, 0.45), (0.12, 0.49), (0.3, 0.57), (0.43, 0.72), (0.5, 0.92), (0.525, 1.16), (0.53, 1.36), (0.565, 1.39), (0.57, 1.42), (0.555, 1.44)]
    cup += [(0.5, 1.42), (0.485, 1.16), (0.44, 0.9), (0.34, 0.72), (0.2, 0.62), (0, 0.6)]
    kit.lathe(cup, gold, around=160)
    kit.lathe([(0.52, 1.18), (0.54, 1.19), (0.545, 1.205), (0.54, 1.22), (0.52, 1.23)], gold, around=160)
    for side in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.25, minor_radius=0.034, major_segments=72, minor_segments=20, location=(side * 0.63, 0, 1.02), rotation=(math.pi / 2, 0, 0))
        ring = bpy.context.active_object
        ring.scale = (0.86, 1.12, 1)
        bpy.ops.object.shade_smooth()
        ring.data.materials.append(gold)
    look(width, height, 1.5, low=-0.36)
    kit.render(f"{options.out}/trophy.png")


def lone_king(name, light, dark, seed):
    """One king of either army, for the screens where two players meet."""
    width, height = 320, 560
    stage(width, height, 1.05)
    kit.piece("k", kit.wood(name, light, dark, "Z", seed=seed, rough=0.27, coat=0.6), (0, 0, 0), 0.28 if name == "king-w" else -0.28)
    look(width, height, 1.98, low=-0.1)
    kit.render(f"{options.out}/{name}.png")


def ending(name, standing, fallen):
    """One king stands, the other lies on the board. For a draw both stand."""
    width, height = 620, 460
    stage(width, height, 1.1)
    woods = {
        "white": kit.wood("light", "#ecc386", "#a0672c", "Z", seed=0.6, rough=0.3, coat=0.5),
        "black": kit.wood("dark", "#4a2b1c", "#170a06", "Z", seed=2.3, rough=0.24, coat=0.7),
    }
    kit.piece("k", woods[standing], (-0.42 if fallen else -0.52, 0.12, 0), 0.25)
    if fallen:
        # A king lying down rests on the edge of its foot and on its crown.
        for part in kit.piece("k", woods[fallen], (0, 0, 0), 0.0):
            part.rotation_mode = "XYZ"
            part.rotation_euler = (0, math.radians(82), math.radians(-24))
            part.location = (-0.05, -0.62, 0.43)
    else:
        kit.piece("k", woods["black"], (0.52, 0.12, 0), -0.25)
    look(width, height, 1.98, low=-0.2, middle=0.3 if fallen else 0.0)
    kit.render(f"{options.out}/{name}.png")


FIGURES = {
    "level-1": lambda: opponent("p", lambda: kit.wood("beech", "#f3d3a0", "#b98046", "Z", seed=0.4, rough=0.4, coat=0.25), scale=1.22),
    "level-2": lambda: opponent("n", lambda: kit.wood("cherry", "#c4673a", "#6a2813", "Z", seed=2.4, rough=0.3, coat=0.5), -0.35, 1.1),
    "level-3": lambda: opponent("b", lambda: kit.marble("marble", "#f1ede4", "#85878d", 1.2), 0.5, 1.06),
    "level-4": lambda: opponent("r", lambda: kit.marble("serpentine", "#2a6e4e", "#a9d3b4", 3.1, dark_stone=True), scale=1.2),
    "level-5": lambda: opponent("n", lambda: kit.steel("steel", "#b4c0cc", 0.18), -0.35, 1.18, eye="#101418", shiny=True),
    "level-6": lambda: opponent("q", lambda: kit.brass("gold", "#f4bd52", 0.17, worn=0.2), scale=1.04, shiny=True),
    "level-7": lambda: opponent("k", obsidian, 0.3, 1.02, foot=obsidian, shiny=True),
    "level-8": lambda: opponent("k", crystal, 0.3, 1.02, foot=obsidian, glass=True, key=1.15),
    "computer": mode_computer,
    "people": mode_people,
    "facing": mode_facing,
    "puzzles": mode_puzzles,
    "learn": mode_learn,
    "trophy": trophy,
    "king-w": lambda: lone_king("king-w", "#ecc386", "#a0672c", 0.6),
    "king-b": lambda: lone_king("king-b", "#4f2e1e", "#1b0c07", 2.3),
    "white-won": lambda: ending("white-won", "white", "black"),
    "black-won": lambda: ending("black-won", "black", "white"),
    "draw": lambda: ending("draw", "white", None),
}
for NAME in list(FIGURES) if options.names == ["all"] else options.names:
    FIGURES[NAME]()
