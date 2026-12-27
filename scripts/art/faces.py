"""The profile pictures: small chess characters, looking out of a round frame. The app puts the color behind them.
Two scenes with the same characters stand on the main menu and on the leaderboard.

Run: python scripts/art/faces.py NAME... --out FOLDER (or "all")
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
parser.add_argument("--samples", type=int, default=96)
parser.add_argument("--size", type=int, default=320)
options = parser.parse_args()

# The pawn's head: how high its middle is, and how wide.
HEAD, ROUND = 0.803, 0.166


def stage(glass=False, shiny=False, key=1.0):
    kit.new_scene(options.size, options.size, options.samples, transparent=True, exposure=0.3, bounces=12 if glass else 8)
    if glass:
        kit.set_sky("#0a1c44", "#b6d2ff", "#2a55b0", 1.1)
    elif shiny:
        kit.set_sky("#1a2027", "#d3dde6", "#4a5763", 0.95)
    else:
        kit.set_world("#5a6670", 0.7)
    kit.area((-2.6, -3.4, 3.2), (0, 0, 0.9), "#ffe0b8", 210 * key, 1.3)
    kit.area((2.9, 1.9, 2.6), (0, 0, 0.9), "#a9ccff", 250 * key, 1.2)
    kit.area((2.2, -3.6, 1.4), (0, 0, 0.8), "#fff3e2", 60 * key, 1.4, 2.6)


def frame(low, high, middle=0.0, distance=6.0, rise=0.22):
    center = (low + high) / 2
    kit.camera((middle, -distance, center + rise), (middle, 0, center), lens=24.0 * distance / (high - low))


def torus(major, minor, material, location, rotation=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, major_segments=72, minor_segments=20, location=location, rotation=rotation)
    ring = bpy.context.active_object
    ring.scale = scale
    bpy.ops.object.shade_smooth()
    ring.data.materials.append(material)
    return ring


def ball(radius, material, location, scale=(1, 1, 1), rotation=(0, 0, 0)):
    kit.sphere(radius, material, location, 40)
    thing = bpy.context.active_object
    thing.scale = scale
    thing.rotation_euler = rotation
    return thing


def cone(radius, tip, height, material, location, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=64, radius1=radius, radius2=tip, depth=height, location=location, rotation=rotation)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    bpy.context.active_object.data.materials.append(material)
    return bpy.context.active_object


def on_head(across, up, out=1.0):
    """A place on the front of the pawn's head, by its angles."""
    a, b = math.radians(across), math.radians(up)
    r = ROUND * out
    return (r * math.sin(a) * math.cos(b), -r * math.cos(a) * math.cos(b), HEAD + r * math.sin(b))


def eyes(color="#17110d", size=0.0225, across=20, up=6, only=(-1, 1), white=False):
    """Two bright dark beads. The small light in each makes them look at you."""
    bead = kit.plain("bead", color, 0.08, coat=1)
    spark = kit.glow("spark", "#ffffff", 3)
    for side in only:
        x, y, z = on_head(side * across, up, 0.985)
        if white:
            ball(size * 1.75, kit.plain("white", "#fdfbf4", 0.25, coat=0.6), (x, y + 0.012, z), (1, 0.6, 1.12))
            y -= 0.013
        ball(size, bead, (x, y, z), (1, 0.62, 1.2))
        ball(size * 0.27, spark, (x - size * 0.3, y - size * 0.62, z + size * 0.5))


def smile(color="#5a2c17", wide=0.047, up=-16):
    """A thin curved line below the eyes."""
    curve = bpy.data.curves.new("smile", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 0.0052
    curve.bevel_resolution = 4
    line = curve.splines.new("BEZIER")
    line.bezier_points.add(2)
    for point, (x, drop) in zip(line.bezier_points, ((-wide, 0.012), (0, -0.012), (wide, 0.012))):
        across = math.degrees(math.asin(x / ROUND))
        point.co = on_head(across, up + math.degrees(drop / ROUND), 1.0)
        point.handle_left_type = point.handle_right_type = "AUTO"
    thing = bpy.data.objects.new("smile", curve)
    thing.data.materials.append(kit.plain("ink", color, 0.4))
    bpy.context.collection.objects.link(thing)


def beech():
    return kit.wood("beech", "#f1cd97", "#b67c43", "Z", seed=0.4, rough=0.34, coat=0.4)


def dark():
    return kit.wood("ebony", "#5a3624", "#22100a", "Z", seed=2.3, rough=0.24, coat=0.7)


def cherry():
    return kit.wood("cherry", "#c4673a", "#6a2813", "Z", seed=2.4, rough=0.3, coat=0.5)


def pawn(material=None, face=True, high=1.17, low=0.5, **look):
    """A pawn from the shoulders up. Everything else is added by the character."""
    stage()
    kit.piece("p", (material or beech)(), (0, 0, 0))
    if face:
        eyes(**look)
        smile()
    frame(low, high)


def gold():
    return kit.brass("gold", "#f2b94e", 0.2, worn=0.15)


def cloth(name, color, rough=0.75):
    return kit.plain(name, color, rough, coat=0.05)


def plain_pawn():
    pawn(high=1.09, low=0.5)


def scarf():
    pawn(high=1.09, low=0.47)
    red, dull = cloth("red", "#c8322b"), cloth("cream", "#f3e3c4")
    for index, (r, z) in enumerate(((0.158, 0.615), (0.15, 0.655))):
        torus(r, 0.036, red, (0, 0, z), (0.05 if index else -0.04, 0.03, 0), (1, 1, 0.9))
    end = kit.box((0.085, 0.035, 0.2), red, (0.09, -0.185, 0.545), 0.014, rotation=(0.1, 0.1, 0.2))
    del end
    for z in (0.5, 0.54):
        kit.box((0.089, 0.039, 0.016), dull, (0.092, -0.187 - (0.545 - z) * 0.05, z), 0.005, rotation=(0.1, 0.1, 0.2))


def crowned():
    pawn(high=1.2, low=0.52)
    metal = gold()
    kit.lathe([(0.112, 0), (0.118, 0), (0.121, 0.012), (0.118, 0.024), (0.118, 0.07), (0.112, 0.07), (0.11, 0.024)], metal, (0, 0, 0.925))
    for step in range(8):
        a = step * math.pi / 4 + math.pi / 8
        cone(0.036, 0.006, 0.075, metal, (0.114 * math.cos(a), 0.114 * math.sin(a), 1.026))
        ball(0.014, kit.plain("pearl", "#fbf4e6", 0.15, coat=1), (0.114 * math.cos(a), 0.114 * math.sin(a), 1.072))
    for a in (-math.pi / 2, -math.pi / 2 - 0.7, -math.pi / 2 + 0.7):
        ball(0.016, kit.plain("ruby", "#c21d3c", 0.08, coat=1), (0.119 * math.cos(a), 0.119 * math.sin(a), 0.962), (1, 0.7, 1))


def glasses():
    pawn(dark, high=1.09, low=0.5, size=0.02, white=True)
    metal = gold()
    for side in (-1, 1):
        x, y, z = on_head(side * 20.5, 5, 1.13)
        torus(0.05, 0.0062, metal, (x, y, z), (math.pi / 2, 0, side * 0.3))
        kit.box((0.006, 0.19, 0.006), metal, (side * 0.146, -0.07, z + 0.012), 0.002, rotation=(0, 0, side * 0.2))
    kit.box((0.03, 0.006, 0.006), metal, (0, on_head(0, 6, 1.15)[1], HEAD + 0.022), 0.002)


def headphones():
    pawn(cherry, high=1.12, low=0.52)
    shell, pad = kit.plain("shell", "#20242b", 0.3, coat=0.6), kit.plain("pad", "#11151a", 0.8)
    torus(0.19, 0.0135, shell, (0, 0, HEAD + 0.01), (math.pi / 2, 0, 0), (1, 1.03, 1.6))
    for side in (-1, 1):
        cone(0.062, 0.056, 0.045, shell, (side * 0.193, 0, HEAD - 0.005), (0, math.pi / 2 * side, 0))
        torus(0.045, 0.02, pad, (side * 0.17, 0, HEAD - 0.005), (0, math.pi / 2, 0))
        torus(0.04, 0.004, kit.glow("ring", "#2fd0ff", 3.5), (side * 0.2165, 0, HEAD - 0.005), (0, math.pi / 2, 0))


def wizard():
    pawn(high=1.41, low=0.5)
    blue = cloth("blue", "#2b3f9e", 0.7)
    kit.lathe([(0, 0.02), (0.12, 0.02), (0.25, -0.005), (0.262, 0.004), (0.25, 0.014), (0.15, 0.045), (0.125, 0.14), (0.085, 0.27), (0.04, 0.38), (0.012, 0.425), (0, 0.43)], blue, (0, 0, 0.895))
    torus(0.146, 0.012, gold(), (0, 0, 0.947), scale=(1, 1, 1.2))
    star = kit.glow("star", "#ffd968", 1.6)
    for across, z, size in ((-28, 1.03, 0.014), (14, 1.08, 0.017), (-6, 1.17, 0.012), (38, 1.0, 0.011), (-46, 1.12, 0.01)):
        r = 0.125 - (z - 1.03) * 0.31
        a = math.radians(across)
        ball(size, star, (r * math.sin(a), -r * math.cos(a), z), (1, 0.5, 1))


def top_hat():
    pawn(high=1.25, low=0.5)
    black = kit.plain("silk", "#17171c", 0.32, coat=0.5)
    kit.lathe([(0, 0.0), (0.2, 0.0), (0.213, 0.01), (0.206, 0.02), (0.142, 0.026), (0.134, 0.06), (0.136, 0.2), (0.146, 0.24), (0.14, 0.25), (0, 0.25)], black, (0, 0, 0.92))
    kit.lathe([(0.136, 0.03), (0.139, 0.032), (0.138, 0.074), (0.135, 0.076)], cloth("band", "#b2262f", 0.5), (0, 0, 0.92))
    hair = kit.plain("hair", "#3a2114", 0.6)
    for side in (-1, 1):
        ball(0.024, hair, (*on_head(side * 9, -13, 1.03),), (1.7, 0.6, 0.72), (0, side * 0.35, side * 0.2))
        ball(0.013, hair, (*on_head(side * 22, -9, 1.04),), (1.9, 0.6, 0.7), (0, -side * 0.45, side * 0.35))


def party():
    pawn(cherry, high=1.37, low=0.5)
    pink, yellow = cloth("pink", "#ff5c93", 0.5), cloth("yellow", "#ffd23f", 0.5)
    tilt = (0, 0.16, 0)
    cone(0.12, 0.004, 0.33, pink, (0.025, 0, 1.075), tilt)
    for z in (0.965, 1.045, 1.125):
        r = 0.121 * (1 - (z - 0.915) / 0.335)
        torus(r, 0.008, yellow, (0.008 + (z - 0.915) * 0.16, 0, z), tilt, (1, 1, 1.5))
    ball(0.038, yellow, (0.053, 0, 1.243))
    torus(0.114, 0.012, yellow, (0.002, 0, 0.92), tilt)


def bear():
    stage()
    fur, inner, muzzle = cloth("fur", "#8a552f", 0.85), cloth("inner", "#d9a27a", 0.85), cloth("muzzle", "#e7c9a0", 0.85)
    kit.piece("p", fur, (0, 0, 0))
    for side in (-1, 1):
        ball(0.062, fur, (side * 0.118, 0.01, HEAD + 0.132), (1, 0.55, 1))
        ball(0.036, inner, (side * 0.118, -0.024, HEAD + 0.134), (1, 0.4, 1))
    ball(0.068, muzzle, on_head(0, -14, 0.9), (1.08, 0.75, 0.82))
    ball(0.021, kit.plain("nose", "#1c120d", 0.15, coat=1), on_head(0, -5, 1.27), (1.35, 0.8, 0.9))
    eyes(across=24, up=15)
    frame(0.5, 1.11)


def cat():
    stage(key=1.35)
    fur = kit.plain("fur", "#23202a", 0.45, coat=0.25)
    kit.piece("p", fur, (0, 0, 0))
    for side in (-1, 1):
        cone(0.06, 0.004, 0.13, fur, (side * 0.098, 0, HEAD + 0.165), (0, side * 0.36, 0))
        cone(0.036, 0.003, 0.09, cloth("inner", "#d98ba0"), (side * 0.096, -0.034, HEAD + 0.153), (0.1, side * 0.36, 0))
        x, y, z = on_head(side * 22, 8, 0.99)
        ball(0.034, kit.glow("iris", "#9be15a", 0.75), (x, y, z), (1, 0.45, 1))
        ball(0.026, kit.plain("slit", "#0c0a08", 0.1, coat=1), (x, y - 0.012, z), (0.36, 0.3, 1))
        ball(0.0055, kit.glow("spark", "#ffffff", 3), (x - 0.008, y - 0.021, z + 0.012))
        for lift in (-0.35, -0.05, 0.25):
            kit.box((0.115, 0.0028, 0.0028), kit.plain("whisker", "#f4efe6", 0.4), (side * 0.112, on_head(side * 24, -13, 1.1)[1], HEAD - 0.045 + lift * 0.05), 0.001, rotation=(0, -side * lift * 0.6, side * 0.25))
    ball(0.0125, kit.plain("nose", "#e58aa0", 0.35), on_head(0, -9, 1.02), (1.3, 0.7, 0.8))
    frame(0.5, 1.11)


def pirate():
    pawn(high=1.11, low=0.5, only=(1,))
    red, patch = cloth("bandana", "#b8242c"), kit.plain("patch", "#15120f", 0.55)
    kit.lathe([(0, 0.177), (0.06, 0.168), (0.115, 0.138), (0.152, 0.092), (0.17, 0.052), (0.172, 0.034), (0.166, 0.03)], red, (0, 0, HEAD + 0.02))
    torus(0.163, 0.0125, red, (0, 0, HEAD + 0.062), (-0.1, 0, 0), (1, 1, 1.3))
    for across, up in ((-34, 44), (4, 50), (38, 42), (-14, 30), (22, 28)):
        ball(0.0115, cloth("dot", "#fbf3e3"), on_head(across, up, 1.075), (1, 1, 1))
    ball(0.034, red, (0.178, 0.02, HEAD + 0.03), (0.9, 0.9, 0.9))
    x, y, z = on_head(-20, 2, 1.02)
    ball(0.036, patch, (x, y, z), (1.05, 0.3, 1.05), (0, 0, -0.35))
    torus(0.171, 0.0042, patch, (0, 0, HEAD + 0.012), (0.03, 0.2, 0))


def chef():
    pawn(high=1.3, low=0.5)
    white = cloth("linen", "#fbf8f1", 0.8)
    kit.lathe([(0, 0), (0.132, 0), (0.138, 0.008), (0.138, 0.085), (0.132, 0.092), (0, 0.092)], white, (0, 0, 0.92))
    for step in range(9):
        a = step * 2 * math.pi / 9
        ball(0.075, white, (0.105 * math.cos(a), 0.105 * math.sin(a), 1.075), (1, 1, 1.05))
    ball(0.13, white, (0, 0, 1.105), (1, 1, 0.75))


def flower():
    pawn(high=1.25, low=0.5)
    petal, middle, stem = cloth("petal", "#ff86b4", 0.55), cloth("middle", "#ffcf3d", 0.7), cloth("stem", "#3c8a45", 0.6)
    kit.lathe([(0, 0), (0.009, 0), (0.007, 0.1), (0, 0.1)], stem, (0.015, -0.03, 0.955), 20)
    center = (0.015, -0.055, 1.105)
    for step in range(7):
        a = step * 2 * math.pi / 7 + 0.2
        ball(0.04, petal, (center[0] + 0.058 * math.cos(a), center[1] + 0.012, center[2] + 0.058 * math.sin(a)), (1.25, 0.42, 0.82), (0, -a, 0))
    ball(0.032, middle, center, (1, 0.62, 1))
    for side in (-1, 1):
        ball(0.034, stem, (0.015 + side * 0.036, -0.03, 0.992), (1.25, 0.32, 0.5), (0, side * -0.5, 0))
        ball(0.021, cloth("blush", "#ef8d78", 0.8), on_head(side * 37, -12, 0.965), (1, 0.4, 0.75), (0, 0, side * 0.6))


def helmet():
    stage(shiny=True)
    kit.piece("p", beech(), (0, 0, 0))
    steel, hole = kit.steel("steel", "#b9c4cf", 0.2), kit.plain("dark", "#0c0e11", 0.6)
    kit.lathe([(0.185, -0.17), (0.192, -0.165), (0.186, -0.1), (0.187, 0.0), (0.176, 0.09), (0.142, 0.155), (0.085, 0.197), (0, 0.212)], steel, (0, 0, HEAD), 160)
    kit.box((0.252, 0.05, 0.03), hole, (0, -0.166, HEAD + 0.022), 0.012)
    kit.box((0.026, 0.05, 0.2), gold(), (0, -0.176, HEAD - 0.045), 0.008)
    torus(0.189, 0.0075, gold(), (0, 0, HEAD - 0.158))
    for x in (-0.085, -0.055, 0.055, 0.085):
        for z in (-0.055, -0.09):
            ball(0.0085, hole, (x, -math.sqrt(0.187 ** 2 - x * x), HEAD + z), (1, 0.5, 1))
    for side in (-1, 1):
        ball(0.013, kit.glow("look", "#ffe9b8", 1.5), (side * 0.055, -0.168, HEAD + 0.022), (1.2, 0.8, 0.8))
    plume = cloth("plume", "#c92a3a", 0.8)
    for step in range(9):
        t = step / 8
        ball(0.05 - 0.018 * t, plume, (0.0 + 0.2 * t, 0.02, HEAD + 0.235 + 0.075 * math.sin(t * 2.4) - 0.09 * t * t), (1, 0.62, 0.95))
    frame(0.5, 1.19)


def astronaut():
    stage(glass=True, key=1.1)
    suit = kit.plain("suit", "#eef1f5", 0.45, coat=0.3)
    kit.piece("p", beech(), (0, 0, 0))
    eyes()
    smile()
    kit.lathe([(0.12, 0.5), (0.2, 0.5), (0.245, 0.55), (0.25, 0.6), (0.232, 0.632), (0.2, 0.64), (0.19, 0.6)], suit, (0, 0, 0))
    torus(0.206, 0.02, kit.plain("collar", "#f08a24", 0.35, coat=0.6), (0, 0, 0.645))
    bubble = kit.glass("bubble", "#ffffff", 0.0, 0.05)
    bubble.node_tree.nodes.get("Principled BSDF").inputs["IOR"].default_value = 1.04
    kit.sphere(0.262, bubble, (0, 0, HEAD + 0.03), 64)
    # Real glass would keep most of the light out, so the lamps shine right through it.
    helmet_glass = bpy.context.active_object
    helmet_glass.visible_shadow = helmet_glass.visible_diffuse = False
    kit.box((0.03, 0.012, 0.085), kit.glow("shine", "#ffffff", 1.4), (-0.135, -0.205, HEAD + 0.14), 0.006, rotation=(0.45, -0.55, 0.4))
    kit.lathe([(0, 0), (0.005, 0), (0.005, 0.09), (0, 0.09)], suit, (0.14, 0.04, HEAD + 0.24), 16)
    ball(0.016, kit.glow("lamp", "#ff5340", 4), (0.14, 0.04, HEAD + 0.335))
    frame(0.5, 1.2)


def snowman():
    stage()
    snow, coal = kit.plain("snow", "#f7fbff", 0.85), kit.plain("coal", "#15161a", 0.4, coat=0.3)
    ball(0.27, snow, (0, 0, 0.42))
    ball(0.185, snow, (0, 0, HEAD))
    for side in (-1, 1):
        ball(0.0215, coal, on_head(side * 20, 10, 1.1), (1, 0.7, 1.15))
        ball(0.0055, kit.glow("spark", "#ffffff", 3), (side * 0.062 - 0.007, -0.186, HEAD + 0.043))
    cone(0.026, 0.004, 0.13, cloth("carrot", "#f07f22", 0.6), (0.01, -0.235, HEAD - 0.002), (math.pi / 2 + 0.05, 0, 0.12))
    for across in (-26, -13, 0, 13, 26):
        ball(0.0105, coal, on_head(across, -24 - 9 * math.cos(math.radians(across * 3)), 1.1), (1, 0.7, 1))
    for z in (0.52, 0.43):
        ball(0.02, coal, (0, -math.sqrt(0.27 ** 2 - (z - 0.42) ** 2), z), (1, 0.7, 1))
    wool = cloth("wool", "#2f7fd6", 0.9)
    torus(0.15, 0.034, wool, (0, 0, 0.645), scale=(1, 1, 0.9))
    kit.box((0.075, 0.035, 0.17), wool, (0.1, -0.2, 0.56), 0.014, rotation=(0.3, 0.12, 0.25))
    kit.lathe([(0, 0.198), (0.07, 0.186), (0.128, 0.146), (0.156, 0.105), (0.164, 0.08)], wool, (0, 0, HEAD + 0.01))
    torus(0.158, 0.026, cloth("rim", "#f4f7fb", 0.9), (0, 0.004, HEAD + 0.098), (-0.1, 0, 0))
    ball(0.045, cloth("rim", "#f4f7fb", 0.9), (0, 0, HEAD + 0.222))
    frame(0.45, 1.14)


def horse(material, eye, turn=-0.55, extra=None, **light):
    stage(**light)
    kit.piece("n", material(), (0, 0, 0), turn, eye=eye())
    if extra:
        extra(turn)
    frame(0.34, 1.3, 0.035)


def horn(turn):
    # On the forehead, pointing up and forward the way the horse looks.
    bpy.ops.object.empty_add(location=(0, 0, 0), rotation=(0, 0, turn))
    root = bpy.context.active_object
    shape = kit.brass("horn", "#f3c767", 0.2, worn=0.1)
    parts = [cone(0.031, 0.002, 0.25, shape, (-0.2, 0, 1.17), (0, -0.62, 0))]
    for step in range(5):
        t = 0.12 + step * 0.16
        parts.append(torus(0.032 * (1 - t), 0.0042, shape, (-0.2 - math.sin(0.62) * (t - 0.5) * 0.25, 0, 1.17 + math.cos(0.62) * (t - 0.5) * 0.25), (0.25, -0.62, 0)))
    for part in parts:
        part.parent = root


def tower():
    stage()
    stone = kit.marble("serpentine", "#2a6e4e", "#a9d3b4", 3.1, dark_stone=True)
    kit.piece("r", stone, (0, 0, 0), 0.4)
    bead, spark = kit.plain("bead", "#fdfbf4", 0.2, coat=0.8), kit.plain("pupil", "#17110d", 0.08, coat=1)
    for side in (-1, 1):
        x = side * 0.064
        ball(0.032, bead, (x, -0.175, 0.6), (1, 0.55, 1.15))
        ball(0.0175, spark, (x, -0.192, 0.6), (1, 0.55, 1.15))
        ball(0.0045, kit.glow("spark", "#ffffff", 3), (x - 0.006, -0.203, 0.609))
    pole = gold()
    kit.lathe([(0, 0), (0.0085, 0), (0.0085, 0.42), (0, 0.42)], pole, (0, 0, 0.95), 24)
    ball(0.018, pole, (0, 0, 1.375))
    kit.box((0.2, 0.008, 0.12), cloth("flag", "#d8352f", 0.6), (0.105, 0, 1.295), 0.003, rotation=(0, 0.06, 0.12))
    frame(0.45, 1.5, 0.03)


def noble(kind, material, low, high, turn=0.0, **light):
    stage(**light)
    kit.piece(kind, material(), (0, 0, 0), turn)
    frame(low, high)


def obsidian():
    n = kit.Nodes("obsidian")
    vector = n.mapped((1, 1, 1), (4.1, 2.2, 0.7))
    bent = n.noise(vector, 1.9, 6.0, 0.6, 1.7)
    vein = n.math("SUBTRACT", 1.0, n.ramp(n.math("ABSOLUTE", n.math("SUBTRACT", bent, 0.5)), 0.0, 0.035))
    n.link(n.mix(vein, kit.srgb("#19161d"), kit.srgb("#f0b64a")), n.surface.inputs["Base Color"])
    n.link(vein, n.surface.inputs["Metallic"])
    n.set(Roughness=0.16, Coat_Weight=0.8, Coat_Roughness=0.04)
    return n.material


def crystal():
    material = kit.glass("crystal", "#5b9dff", 0.02, 1.0)
    surface = material.node_tree.nodes.get("Principled BSDF")
    surface.inputs["Emission Color"].default_value = kit.srgb("#2f6dff")
    surface.inputs["Emission Strength"].default_value = 0.06
    return material


def someone(location, turn, make, *extras, scale=1.0, **look):
    """A whole pawn with a face, standing anywhere."""
    before = set(bpy.data.objects)
    kit.piece("p", make(), (0, 0, 0))
    eyes(**look)
    smile()
    for extra in extras:
        extra()
    bpy.ops.object.empty_add(location=location, rotation=(0, 0, turn))
    root = bpy.context.active_object
    root.scale = (scale, scale, scale)
    for thing in set(bpy.data.objects) - before - {root}:
        if thing.parent is None:
            thing.parent = root


def neck_scarf(color="#c8322b"):
    red = cloth("red", color)
    for index, (r, z) in enumerate(((0.158, 0.615), (0.15, 0.655))):
        torus(r, 0.036, red, (0, 0, z), (0.05 if index else -0.04, 0.03, 0), (1, 1, 0.9))
    kit.box((0.085, 0.035, 0.2), red, (0.09, -0.185, 0.545), 0.014, rotation=(0.1, 0.1, 0.2))


def small_crown():
    metal = gold()
    kit.lathe([(0.112, 0), (0.118, 0), (0.121, 0.012), (0.118, 0.024), (0.118, 0.07), (0.112, 0.07), (0.11, 0.024)], metal, (0, 0, 0.925))
    for step in range(8):
        a = step * math.pi / 4 + math.pi / 8
        cone(0.036, 0.006, 0.075, metal, (0.114 * math.cos(a), 0.114 * math.sin(a), 1.026))
        ball(0.014, kit.plain("pearl", "#fbf4e6", 0.15, coat=1), (0.114 * math.cos(a), 0.114 * math.sin(a), 1.072))


def round_glasses():
    metal = gold()
    for side in (-1, 1):
        x, y, z = on_head(side * 20.5, 5, 1.13)
        torus(0.05, 0.0062, metal, (x, y, z), (math.pi / 2, 0, side * 0.3))
        kit.box((0.006, 0.19, 0.006), metal, (side * 0.146, -0.07, z + 0.012), 0.002, rotation=(0, 0, side * 0.2))
    kit.box((0.03, 0.006, 0.006), metal, (0, on_head(0, 6, 1.15)[1], HEAD + 0.022), 0.002)


def two_friends():
    """For pages about friends: two pawns next to each other, turned a little toward one another."""
    stage(key=1.1)
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = round(options.size * 1.42), round(options.size * 1.3)
    someone((-0.31, 0, 0), 0.3, beech, neck_scarf)
    someone((0.33, 0.05, 0), -0.3, cherry, round_glasses, size=0.02, white=True)
    frame(-0.1, 1.1, 0.01, rise=0.5)


def two_close_friends():
    """For the main menu, where there is less room: one looks over the other's shoulder."""
    stage(key=1.1)
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = round(options.size * 1.24), round(options.size * 1.36)
    someone((-0.13, 0, 0), 0.14, beech, neck_scarf)
    someone((0.27, 0.5, 0.0), -0.16, cherry, round_glasses, size=0.02, white=True)
    frame(-0.06, 1.2, 0.07, rise=0.5)


def podium():
    stage(shiny=True, key=1.05)
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = round(options.size * 2.05), round(options.size * 1.5)
    wood, edge = kit.wood("foot", "#7a4a2a", "#2c160c", "X", seed=5.0, size=1.1, rough=0.3, coat=0.5), gold()
    for x, high in ((-0.74, 0.34), (0.0, 0.58), (0.74, 0.2)):
        kit.box((0.73, 0.74, high), wood, (x, 0, high / 2), 0.02)
        kit.box((0.742, 0.752, 0.03), edge, (x, 0, high - 0.03), 0.01)
    someone((0, 0, 0.58), 0, lambda: kit.brass("first", "#f5bf55", 0.24, worn=0.1), small_crown)
    someone((-0.74, 0, 0.34), 0.22, lambda: kit.steel("second", "#d3dbe3", 0.24))
    someone((0.74, 0, 0.2), -0.22, lambda: kit.brass("third", "#c97b4a", 0.28, worn=0.2))
    frame(-0.05, 1.76, 0.0, rise=0.7)


FACES = {
    "friends": two_friends,
    "pals": two_close_friends,
    "podium": podium,
    "pawn": plain_pawn,
    "scarf": scarf,
    "crown": crowned,
    "glasses": glasses,
    "music": headphones,
    "wizard": wizard,
    "gentleman": top_hat,
    "party": party,
    "bear": bear,
    "cat": cat,
    "pirate": pirate,
    "chef": chef,
    "flower": flower,
    "helmet": helmet,
    "astronaut": astronaut,
    "snowman": snowman,
    "horse": lambda: horse(cherry, lambda: kit.plain("eye", "#120b08", 0.12, coat=1)),
    "unicorn": lambda: horse(lambda: kit.marble("white", "#fbf8f3", "#c9c3cf", 1.4), lambda: kit.plain("eye", "#3b2a66", 0.1, coat=1), extra=horn),
    "robot": lambda: horse(lambda: kit.steel("steel", "#a9b6c4", 0.2), lambda: kit.glow("eye", "#ff9d2e", 9), shiny=True),
    "tower": tower,
    "bishop": lambda: noble("b", lambda: kit.marble("marble", "#f1ede4", "#85878d", 1.2), 0.72, 1.45, 0.5),
    "queen": lambda: noble("q", gold, 0.86, 1.74, shiny=True),
    "king": lambda: noble("k", obsidian, 1.0, 1.9, 0.3, shiny=True),
    "crystal": lambda: horse(crystal, lambda: kit.glow("eye", "#e8f3ff", 5), glass=True, key=1.3),
}
for name in list(FACES) if options.names == ["all"] else options.names:
    FACES[name]()
    kit.render(f"{options.out}/{name}.png")
