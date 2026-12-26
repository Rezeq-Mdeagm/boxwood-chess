"""Buttons, panels, tokens and the logo, seen from straight above. Run: python scripts/art/parts.py NAME... --out FOLDER (or "all")"""
import argparse
import math
import sys

sys.path.insert(0, __file__.rsplit("/", 1)[0])
import bpy  # noqa: E402
import kit  # noqa: E402
from mathutils import Vector  # noqa: E402

parser = argparse.ArgumentParser()
parser.add_argument("names", nargs="+")
parser.add_argument("--out", required=True)
parser.add_argument("--samples", type=int, default=96)
parser.add_argument("--scale", type=float, default=1.0)
options = parser.parse_args()


def studio(width, height, pixels, lamp=1.0, color="#ffd6a0"):
    """A dark room with one warm lamp at the upper left and a cooler one behind, as in the scene.

    Nothing bright hangs straight above: flat varnish would mirror it into the camera and turn the wood milky.
    """
    tall = round(pixels * height / width)
    kit.new_scene(round(pixels * options.scale), round(tall * options.scale), options.samples, transparent=True, exposure=0.1)
    kit.set_world("#1b2422", 0.35)
    size = max(width, height) / 6
    kit.area((-width * 0.7 - 2.5, height * 0.9 + 4.2, 5.2 * size + 1.6), (0, 0, 0), color, 1500 * lamp * size**1.5, 1.6)
    kit.area((width * 0.75 + 2, height * 0.3 + 2.5, 4.4 * size + 1), (0, 0, 0), "#ffe6c4", 560 * lamp * size**1.5, 3.0)
    kit.area((width * 0.7 + 1, -height * 0.9 - 4, 3.2 * size + 1), (0, 0, 0), "#9fc2ff", 260 * lamp * size**1.5, 3.0)
    kit.flat_camera(width, height)


def finish(name, sky=(0.0, 0.0), size=(6.0, 6.0), strength=1.0, color="#ffefcf"):
    """Hangs a bright cloth over the metal only, so brass has something to mirror, and draws the part."""
    metal = bpy.data.collections.new("metal")
    for thing in list(bpy.context.scene.collection.objects):
        materials = [m for m in getattr(thing.data, "materials", []) if m]
        surface = materials[0].node_tree.nodes.get("Principled BSDF") if materials else None
        if surface and surface.inputs["Metallic"].default_value > 0.5:
            metal.objects.link(thing)
    if len(metal.objects):
        cloth = kit.area((sky[0], sky[1], 6.0), (sky[0], sky[1], 0), color, 3.1 * strength * size[0] * size[1], size[0], size[1])
        cloth.light_linking.receiver_collection = metal
    kit.render(f"{options.out}/{name}.png")


def rounded(width, height, radius, steps=14):
    """The outline of a rectangle with round corners, anticlockwise."""
    points = []
    for cx, cy, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for step in range(steps + 1):
            angle = math.radians(start + 90 * step / steps)
            points.append((cx * (width / 2 - radius) + radius * math.cos(angle), cy * (height / 2 - radius) + radius * math.sin(angle)))
    return points


def slab(width, height, radius, profile, material, z=0.0, hole=None, cap=True):
    """A block with a shaped edge. `profile` lists (how far in from the edge, height), from the outside to the middle."""
    rings = []
    for inset, level in profile:
        rings.append([(x, y, z + level) for x, y in rounded(width - inset * 2, height - inset * 2, max(0.004, radius - inset))])
    points = [point for ring in rings for point in ring]
    count = len(rings[0])
    faces = []
    for ring in range(len(rings) - 1):
        for index in range(count):
            a, b = ring * count + index, ring * count + (index + 1) % count
            faces.append((a, b, b + count, a + count))
    if cap:
        faces.append(tuple(range((len(rings) - 1) * count, len(rings) * count)))
    mesh = bpy.data.meshes.new("slab")
    mesh.from_pydata(points, [], faces)
    mesh.validate()
    thing = kit.put(mesh, material)
    for polygon in thing.data.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4
    # Keep the flat top flat, and the turned edge smooth.
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    bpy.ops.object.shade_auto_smooth(angle=math.radians(35))
    thing.select_set(False)
    return thing


def plate(corners, radius, height, material, z=0.0, bevel=0.03):
    """A flat piece of metal of any shape, with rounded corners and edges."""
    outline = []
    count = len(corners)
    for index in range(count):
        before, here, after = (Vector(corners[(index + step) % count]) for step in (-1, 0, 1))
        to_before, to_after = (before - here).normalized(), (after - here).normalized()
        reach = min(radius, (before - here).length / 2, (after - here).length / 2)
        start, end = here + to_before * reach, here + to_after * reach
        for step in range(9):
            t = step / 8
            outline.append((1 - t) ** 2 * start + 2 * t * (1 - t) * here + t * t * end)
    curve = bpy.data.curves.new("plate", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    line = curve.splines.new("POLY")
    line.points.add(len(outline) - 1)
    for point, spot in zip(line.points, outline):
        point.co = (spot.x, spot.y, 0, 1)
    line.use_cyclic_u = True
    curve.extrude = height / 2 - bevel / 2
    curve.bevel_depth = bevel
    curve.bevel_resolution = 4
    curve.offset = -bevel
    curve.materials.append(material)
    thing = bpy.data.objects.new("plate", curve)
    thing.location = (0, 0, z + height / 2)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def quarter(inset, height, steps=8, start=0.0, base=0.0):
    """A rounded edge that climbs `height` while going `inset` inward."""
    return [(start + inset * (1 - math.cos(math.pi / 2 * i / steps)), base + height * math.sin(math.pi / 2 * i / steps)) for i in range(steps + 1)]


def boxwood(seed=0.0):
    return kit.wood("boxwood", "#efc88c", "#ad7434", "X", seed=seed, size=0.55, rough=0.36, coat=0.35, contrast=0.9)


def walnut(seed=0.0):
    return kit.wood("walnut", "#6b3d21", "#27130a", "X", seed=seed, size=0.55, rough=0.36, coat=0.32, contrast=0.95)


def screw(x, y, z, material, size=0.085, turn=0.6):
    kit.lathe([(0, 0.05), (size * 0.55, 0.048), (size * 0.85, 0.03), (size, 0.0)], material, (x, y, z), around=40)
    kit.box((size * 1.5, size * 0.24, 0.03), kit.plain("slot", "#2a1a08", 0.6), (x, y, z + 0.045), bevel=0.004, rotation=(0, 0, turn))


# ---- The parts. Each is drawn with a little empty space around it, for its shadow in the page. ----


def plank(material, trim, name):
    """A long button: a wooden block with a brass band set into its edge."""
    studio(6.0, 1.6, 900)
    material, trim = material(), trim()
    edge = quarter(0.1, 0.24) + [(0.175, 0.24), (0.185, 0.222), (0.255, 0.222), (0.265, 0.24), (0.28, 0.24)]
    slab(5.86, 1.46, 0.3, edge, material)
    if trim:
        slab(5.86 - 0.37, 1.46 - 0.37, 0.3 - 0.185, [(0, 0.2), (0.005, 0.244), (0.015, 0.253), (0.055, 0.253), (0.065, 0.244), (0.07, 0.2)], trim, cap=False)
    finish(name, (0, 0.5), (8, 3.2), 0.95)


def gold():
    """The one button that starts something: a cast brass plate."""
    studio(6.0, 1.6, 900)
    metal = kit.brass("gold", "#e9b44c", 0.3, worn=0.32)
    edge = quarter(0.12, 0.26) + [(0.17, 0.262), (0.2, 0.225), (0.24, 0.22), (0.27, 0.25), (0.34, 0.262)]
    slab(5.86, 1.46, 0.3, edge, metal)
    # The cloth hangs a little toward the top, so the plate shines there and deepens slightly toward the bottom.
    # It has to stay bright everywhere, because dark words are engraved on it.
    finish("gold", (0, 0.75), (9, 4.3), 1.12)


def tile(name, material, trim=None, height=0.2):
    """A small square block for choices."""
    studio(2.4, 2.4, 420)
    material, trim = material(), trim and trim()
    slab(2.3, 2.3, 0.3, quarter(0.12, height) + [(0.2, height)], material)
    if trim:
        slab(2.3 - 0.3, 2.3 - 0.3, 0.2, [(0, height - 0.04), (0.005, height + 0.004), (0.02, height + 0.014), (0.07, height + 0.014), (0.085, height + 0.004), (0.09, height - 0.04)], trim, cap=False)
    finish(name, (0, 0.4), (4, 3), 0.95)


def tile_gold():
    """The chosen option: a small cast plate."""
    studio(2.4, 2.4, 420)
    metal = kit.brass("gold", "#e9b44c", 0.3, worn=0.3)
    slab(2.3, 2.3, 0.3, quarter(0.1, 0.22) + [(0.13, 0.222), (0.155, 0.19), (0.19, 0.186), (0.215, 0.212), (0.27, 0.222)], metal)
    finish("tile-gold", (0, 0.7), (4.6, 4.9), 1.1)


def nameplate():
    """An engraved plate. The page draws its two screws, so that they stay round at any size."""
    studio(6.0, 1.3, 900)
    metal = kit.brass("gold", "#ecbb58", 0.28, worn=0.25)
    slab(5.88, 1.18, 0.16, quarter(0.05, 0.12) + [(0.075, 0.121), (0.09, 0.105), (0.11, 0.105), (0.125, 0.121), (0.16, 0.122)], metal)
    finish("nameplate", (0, 0.9), (9, 2.6), 1.12)


def medal():
    """A round plate for a number: a rating, a streak, a best score."""
    studio(2.6, 2.6, 460)
    metal = kit.brass("gold", "#edb74e", 0.25, worn=0.3)
    outline = [(1.22, 0.0), (1.235, 0.08), (1.22, 0.15), (1.17, 0.19), (1.1, 0.19), (1.05, 0.15), (1.0, 0.14), (0.95, 0.165), (0.925, 0.165), (0.9, 0.14), (0.8, 0.12), (0, 0.115)]
    kit.lathe(outline, metal, around=180)
    for step in range(40):
        angle = 2 * math.pi * step / 40
        kit.sphere(0.042, metal, (1.135 * math.cos(angle), 1.135 * math.sin(angle), 0.19), 16)
    finish("medal", (0, 1.25), (4.4, 3.2), 1.12)


def shelf():
    """The front of a shelf, for the bottom of the screen. It has no ends, so it can be as wide as it needs to be."""
    studio(6.0, 2.0, 900)
    wood = walnut(11)
    metal = kit.brass("trim", "#e0a941", 0.24, worn=0.3)
    kit.box((9, 2.4, 0.2), wood, (0, -0.42, -0.1), bevel=0.05)
    kit.box((9, 0.26, 0.26), wood, (0, 0.82, 0.0), bevel=0.09, segments=6)
    kit.box((9, 0.075, 0.06), metal, (0, 0.61, 0.0), bevel=0.02, segments=4)
    finish("shelf", (0, 1.0), (10, 2.4), 1.0)


def frame():
    """The edge of a panel: walnut moulding with a brass line and a bracket on every corner."""
    side = 7.2
    studio(side, side, 760)
    metal = kit.brass("brass", "#e0a941", 0.26, worn=0.4)
    width = 0.62
    profile = quarter(0.13, 0.3) + [(0.24, 0.31), (0.3, 0.27), (0.38, 0.24), (0.47, 0.235), (0.55, 0.19), (0.6, 0.1), (width, 0.0)]
    edge = slab(side - 0.08, side - 0.08, 0.42, profile, walnut(5), cap=False)
    edge.data.materials.append(kit.wood("upright", "#6b3d21", "#27130a", "Y", seed=6, size=0.55, rough=0.36, coat=0.32, contrast=0.95))
    for polygon in edge.data.polygons:
        polygon.material_index = 1 if abs(polygon.center.x) > abs(polygon.center.y) else 0
    line = 0.27
    slab(side - 0.08 - line * 2, side - 0.08 - line * 2, 0.42 - line, [(0, 0.2), (0.004, 0.285), (0.012, 0.293), (0.032, 0.293), (0.04, 0.285), (0.044, 0.2)], metal, cap=False)
    reach = side / 2 - 0.035
    long, wide = 1.5, 0.52
    for sx in (-1, 1):
        for sy in (-1, 1):
            shape = [(0, 0), (long, 0), (long, wide * 0.62), (long - 0.16, wide), (wide + 0.13, wide), (wide, wide + 0.13), (wide, long - 0.16), (wide * 0.62, long), (0, long)]
            plate([(sx * (reach - x), sy * (reach - y)) for x, y in shape], 0.16, 0.07, metal, 0.29)
            for dx, dy in ((0.27, 0.27), (1.2, 0.25), (0.25, 1.2)):
                screw(sx * (reach - dx), sy * (reach - dy), 0.355, metal, 0.095, turn=0.5 + dx * 2.1 + sx)
    finish("frame", (-1.2, 1.6), (7.5, 7.5), 0.8)


def token(name="token"):
    """A round button: a turned walnut draughtsman with a brass rim."""
    studio(2.4, 2.4, 420)
    wood = walnut(8)
    metal = kit.brass("brass", "#dba845", 0.22)
    outline = [(1.14, 0.0), (1.15, 0.1), (1.13, 0.19), (1.08, 0.25), (1.0, 0.27), (0.93, 0.25), (0.89, 0.2)]
    kit.lathe(outline, metal, around=160)
    kit.lathe([(0.9, 0.16), (0.88, 0.2), (0.84, 0.22), (0.72, 0.2), (0.4, 0.17), (0, 0.16)], wood, around=160)
    finish(name, (-0.3, 0.7), (3, 2.2), 1.1)


def logo():
    """The name of the game, cut from boxwood and leaning back, on an ebony plate with a brass edge."""
    width, height = 12.4, 3.5
    studio(width, height, 1500, lamp=0.85, color="#ffe9c4")
    font = bpy.data.fonts.load(f"{kit.WORK}/Besley-900.ttf")
    face = kit.wood("letters", "#f7c763", "#a8661b", "X", seed=2, size=0.42, rough=0.34, coat=0.3, contrast=0.8)
    back = kit.wood("back", "#4a2917", "#180b05", "X", seed=7, size=0.6, rough=0.3, coat=0.5)
    metal = kit.brass("brass", "#eab54a", 0.24, worn=0.2)

    def letters(grow, depth, bevel, material, z):
        text = bpy.data.curves.new("text", "FONT")
        text.body = "Boxwood"
        text.font = font
        text.size = 2.85
        text.align_x = "CENTER"
        text.align_y = "CENTER"
        text.space_character = 1.06
        text.offset = grow
        text.extrude = depth
        text.bevel_depth = bevel
        text.bevel_resolution = 6
        text.resolution_u = 24
        lean = math.radians(-24)
        thing = bpy.data.objects.new("text", text)
        thing.rotation_euler = (lean, 0, 0)
        # Each layer stands in front of the one behind it, along the way the letters lean.
        thing.location = (0, -math.sin(lean) * z - 0.08, math.cos(lean) * z)
        text.materials.append(material)
        bpy.context.scene.collection.objects.link(thing)
        return thing

    letters(0.155, 0.1, 0.035, metal, 0.0)
    letters(0.1, 0.16, 0.03, back, 0.2)
    letters(-0.03, 0.2, 0.075, face, 0.55)
    # The plate leans, so it mirrors what hangs in front of the upper edge.
    finish("logo", (0, 6.2), (16, 5), 1.0)


# Materials belong to a scene, and every part starts a new one, so the parts call for theirs once it is there.
PARTS = {
    "plank-dark": lambda: plank(lambda: walnut(1), lambda: kit.brass("trim", "#d9a441", 0.24), "plank-dark"),
    "plank-light": lambda: plank(lambda: boxwood(3), lambda: kit.wood("trim", "#4a2a18", "#1c0e07", "X", rough=0.3, coat=0.5), "plank-light"),
    "plank-red": lambda: plank(lambda: kit.wood("lacquer", "#86200f", "#3d0a05", "X", seed=4, size=0.55, rough=0.26, coat=0.7, contrast=0.8), lambda: kit.brass("trim", "#e0ab45", 0.24), "plank-red"),
    "gold": gold,
    "tile-gold": tile_gold,
    "nameplate": nameplate,
    "medal": medal,
    "shelf": shelf,
    "tile-light": lambda: tile("tile-light", lambda: boxwood(4)),
    "tile-dark": lambda: tile("tile-dark", lambda: walnut(3)),
    "tile-on": lambda: tile("tile-on", lambda: boxwood(6), lambda: kit.brass("trim", "#e7b24b", 0.2)),
    "frame": frame,
    "token": token,
    "logo": logo,
}
for part in list(PARTS) if options.names == ["all"] else options.names:
    PARTS[part]()
