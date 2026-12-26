"""Shared parts for the menu artwork: the game's own 3D pieces, wood, brass and felt, and a camera with a real lens.

Needs Blender as a Python module (pip install bpy, Python 3.13) and the unpacked pieces. build.sh runs everything.
"""
import json
import math
import os

import bpy
import numpy as np
from mathutils import Vector

WORK = os.environ.get("ART_WORK", "art-work")
_meshes = {}


def srgb(hex_color, alpha=1.0):
    """A #rrggbb color as the linear numbers Blender works with."""
    value = [int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in value) + (alpha,)


def new_scene(width, height, samples=96, transparent=False, look="AgX - Medium High Contrast", exposure=0.0, bounces=8):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _meshes.clear()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.device = "CPU"
    cycles.samples = samples
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = 0.02
    cycles.use_denoising = True
    cycles.max_bounces = bounces
    cycles.diffuse_bounces = 4
    cycles.glossy_bounces = 4
    cycles.transmission_bounces = bounces
    cycles.sample_clamp_indirect = 6
    cycles.caustics_reflective = False
    cycles.caustics_refractive = False
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = look
    scene.view_settings.exposure = exposure
    world = bpy.data.worlds.new("world")
    scene.world = world
    world.use_nodes = True
    return scene


def set_world(color, strength):
    nodes = bpy.context.scene.world.node_tree.nodes
    background = next((node for node in nodes if node.type == "BACKGROUND"), None)
    if background is None:
        tree = bpy.context.scene.world.node_tree
        background = tree.nodes.new("ShaderNodeBackground")
        output = tree.nodes.new("ShaderNodeOutputWorld")
        tree.links.new(background.outputs[0], output.inputs[0])
    background.inputs[0].default_value = srgb(color)
    background.inputs[1].default_value = strength


def set_sky(low, horizon, high, strength):
    """A room that is dark below, bright around the middle and dimmer above: what metal and glass need to mirror."""
    tree = bpy.context.scene.world.node_tree
    tree.nodes.clear()
    coordinates = tree.nodes.new("ShaderNodeTexCoord")
    split = tree.nodes.new("ShaderNodeSeparateXYZ")
    ramp = tree.nodes.new("ShaderNodeValToRGB")
    half = tree.nodes.new("ShaderNodeMath")
    half.operation = "MULTIPLY_ADD"
    half.inputs[1].default_value = half.inputs[2].default_value = 0.5
    ramp.color_ramp.elements[0].color = srgb(low)
    ramp.color_ramp.elements[0].position = 0.36
    ramp.color_ramp.elements[1].color = srgb(high)
    ramp.color_ramp.elements[1].position = 0.92
    for position, color in ((0.47, low), (0.53, horizon), (0.66, horizon)):
        ramp.color_ramp.elements.new(position).color = srgb(color)
    background = tree.nodes.new("ShaderNodeBackground")
    background.inputs[1].default_value = strength
    output = tree.nodes.new("ShaderNodeOutputWorld")
    tree.links.new(coordinates.outputs["Generated"], split.inputs[0])
    tree.links.new(split.outputs[2], half.inputs[0])
    tree.links.new(half.outputs[0], ramp.inputs[0])
    tree.links.new(ramp.outputs[0], background.inputs[0])
    tree.links.new(background.outputs[0], output.inputs[0])


# ---- Materials ----


class Nodes:
    """A few shortcuts for building a material's node tree."""

    def __init__(self, name):
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.output = self.add("ShaderNodeOutputMaterial")
        self.surface = self.add("ShaderNodeBsdfPrincipled", name="Principled BSDF")
        self.link(self.surface.outputs[0], self.output.inputs[0])

    def add(self, kind, **settings):
        node = self.tree.nodes.new(kind)
        for key, value in settings.items():
            setattr(node, key, value)
        return node

    def link(self, a, b):
        self.tree.links.new(a, b)

    def set(self, **values):
        for key, value in values.items():
            self.surface.inputs[key.replace("_", " ")].default_value = value

    def math(self, operation, a, b=None, clamp=False):
        node = self.add("ShaderNodeMath", operation=operation, use_clamp=clamp)
        for index, value in enumerate((a, b)):
            if value is None:
                continue
            if isinstance(value, (int, float)):
                node.inputs[index].default_value = value
            else:
                self.link(value, node.inputs[index])
        return node.outputs[0]

    def ramp(self, value, low, high):
        """0 below `low`, 1 above `high`."""
        node = self.add("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        node.inputs["From Min"].default_value = low
        node.inputs["From Max"].default_value = high
        self.link(value, node.inputs["Value"])
        return node.outputs["Result"]

    def noise(self, vector, scale, detail=4.0, roughness=0.55, distortion=0.0):
        node = self.add("ShaderNodeTexNoise")
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = roughness
        node.inputs["Distortion"].default_value = distortion
        self.link(vector, node.inputs["Vector"])
        return node.outputs[0]

    def mapped(self, scale=(1, 1, 1), offset=(0, 0, 0), rotation=(0, 0, 0), source="Object"):
        coordinates = self.add("ShaderNodeTexCoord")
        mapping = self.add("ShaderNodeMapping")
        mapping.inputs["Location"].default_value = offset
        mapping.inputs["Rotation"].default_value = rotation
        mapping.inputs["Scale"].default_value = scale
        self.link(coordinates.outputs[source], mapping.inputs["Vector"])
        return mapping.outputs[0]

    def mix(self, factor, a, b):
        node = self.add("ShaderNodeMix", data_type="RGBA")
        self.link(factor, node.inputs[0])
        for index, value in ((6, a), (7, b)):
            if isinstance(value, tuple):
                node.inputs[index].default_value = value
            else:
                self.link(value, node.inputs[index])
        return node.outputs[2]

    def bump(self, height, strength=0.1, distance=0.01):
        node = self.add("ShaderNodeBump")
        node.inputs["Strength"].default_value = strength
        node.inputs["Distance"].default_value = distance
        self.link(height, node.inputs["Height"])
        self.link(node.outputs[0], self.surface.inputs["Normal"])


def wood(name, light, dark, axis="Z", seed=0.0, size=1.0, rough=0.36, coat=0.45, contrast=1.0, bump=0.12):
    """Wood with growth rings and long fibers. `axis` is the way the grain runs."""
    n = Nodes(name)
    along = {"X": 0, "Y": 1, "Z": 2}[axis]
    stretch = [1.0, 1.0, 1.0]
    stretch[along] = 0.09
    offset = (seed * 3.17, seed * 1.31, seed * 2.23)
    long = n.mapped(tuple(s * size for s in stretch), offset)
    wide = n.mapped(tuple((s if s < 1 else 1.0) * size for s in [0.22 if i == along else 1.0 for i in range(3)]), offset)
    sway = n.noise(wide, 1.6, 2.0)
    rings = n.noise(wide, 4.2, 3.0, 0.5, 1.4)
    band = n.math("PINGPONG", n.math("MULTIPLY", n.math("ADD", rings, sway), 7.0), 1.0)
    band = n.ramp(band, 0.25, 1.0)
    fiber = n.ramp(n.noise(long, 46.0, 5.0, 0.62), 0.44, 0.78)
    fine = n.ramp(n.noise(long, 130.0, 3.0, 0.6), 0.5, 0.85)
    grain = n.math("ADD", n.math("MULTIPLY", band, 0.34 * contrast), n.math("MULTIPLY", fiber, 0.42 * contrast))
    grain = n.math("ADD", grain, n.math("MULTIPLY", fine, 0.24 * contrast), clamp=True)
    n.link(n.mix(grain, srgb(light), srgb(dark)), n.surface.inputs["Base Color"])
    n.link(n.math("ADD", n.math("MULTIPLY", grain, 0.14), rough), n.surface.inputs["Roughness"])
    n.set(Coat_Weight=coat, Coat_Roughness=0.12)
    n.bump(n.math("MULTIPLY", grain, -1.0), bump, 0.006)
    return n.material


def brass(name="brass", color="#d9a441", rough=0.24, worn=0.5):
    n = Nodes(name)
    vector = n.mapped((1, 1, 1))
    cloud = n.ramp(n.noise(vector, 3.0, 5.0, 0.6), 0.35, 0.75)
    scratch = n.noise(n.mapped((1, 26, 6)), 9.0, 4.0, 0.7)
    n.link(n.mix(n.math("MULTIPLY", cloud, worn), srgb(color), srgb("#8a5a1c")), n.surface.inputs["Base Color"])
    n.link(n.math("ADD", n.math("MULTIPLY", scratch, 0.16), rough - 0.06), n.surface.inputs["Roughness"])
    n.set(Metallic=1.0)
    n.bump(scratch, 0.05, 0.004)
    return n.material


def felt(name, color, deep, scale=1.0):
    n = Nodes(name)
    vector = n.mapped((scale, scale, scale))
    fuzz = n.noise(vector, 160.0, 5.0, 0.7)
    patch = n.ramp(n.noise(vector, 1.1, 3.0), 0.3, 0.8)
    speck = n.math("ADD", n.math("MULTIPLY", n.ramp(fuzz, 0.35, 0.7), 0.6), n.math("MULTIPLY", patch, 0.4))
    n.link(n.mix(speck, srgb(deep), srgb(color)), n.surface.inputs["Base Color"])
    n.set(Roughness=0.95, Sheen_Weight=0.6, Sheen_Roughness=0.5)
    n.surface.inputs["Sheen Tint"].default_value = srgb(color)
    n.surface.inputs["Specular IOR Level"].default_value = 0.1
    n.bump(fuzz, 0.35, 0.01)
    return n.material


def marble(name, light, dark, seed=0.0, dark_stone=False):
    n = Nodes(name)
    vector = n.mapped((1, 1, 1), (seed, seed * 2, seed * 3))
    bent = n.noise(vector, 2.1, 6.0, 0.6, 1.6)
    vein = n.math("ABSOLUTE", n.math("SUBTRACT", bent, 0.5))
    vein = n.math("SUBTRACT", 1.0, n.ramp(vein, 0.0, 0.055))
    weight = n.ramp(n.noise(vector, 1.3, 2.0), 0.35, 0.7)
    cloud = n.ramp(n.noise(vector, 3.3, 5.0), 0.3, 0.9)
    factor = n.math("ADD", n.math("MULTIPLY", vein, weight), n.math("MULTIPLY", cloud, 0.16), clamp=True)
    n.link(n.mix(factor, srgb(light), srgb(dark)), n.surface.inputs["Base Color"])
    n.set(Roughness=0.16, Coat_Weight=0.7, Coat_Roughness=0.05)
    if not dark_stone:
        n.set(Subsurface_Weight=0.25, Subsurface_Scale=0.08)
        n.surface.inputs["Subsurface Radius"].default_value = (1.0, 0.8, 0.6)
    return n.material


def steel(name="steel", color="#6c7684", rough=0.24):
    n = Nodes(name)
    scratch = n.noise(n.mapped((14, 14, 1)), 8.0, 4.0, 0.7)
    n.set(Metallic=1.0, Base_Color=srgb(color))
    n.link(n.math("ADD", n.math("MULTIPLY", scratch, 0.14), rough - 0.05), n.surface.inputs["Roughness"])
    return n.material


def glass(name, color, rough=0.02, density=1.4):
    n = Nodes(name)
    n.set(Base_Color=(1, 1, 1, 1), Roughness=rough, IOR=1.47)
    n.surface.inputs["Transmission Weight"].default_value = 1.0
    absorb = n.add("ShaderNodeVolumeAbsorption")
    absorb.inputs["Color"].default_value = srgb(color)
    absorb.inputs["Density"].default_value = density
    n.link(absorb.outputs[0], n.output.inputs["Volume"])
    return n.material


def plain(name, color, rough=0.5, metallic=0.0, coat=0.0):
    n = Nodes(name)
    n.set(Base_Color=srgb(color), Roughness=rough, Metallic=metallic, Coat_Weight=coat, Coat_Roughness=0.1)
    return n.material


def glow(name, color, strength):
    n = Nodes(name)
    n.set(Base_Color=(0, 0, 0, 1), Emission_Color=srgb(color), Emission_Strength=strength)
    return n.material


# ---- Things ----


def put(mesh, material=None, location=(0, 0, 0), rotation=(0, 0, 0), scale=1.0, name=None):
    thing = bpy.data.objects.new(name or mesh.name, mesh)
    thing.location = location
    thing.rotation_euler = rotation
    thing.scale = (scale, scale, scale) if isinstance(scale, (int, float)) else scale
    if material is not None:
        thing.data = mesh if not mesh.materials or mesh.materials[0] == material else mesh.copy()
        thing.data.materials.clear()
        thing.data.materials.append(material)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def _piece_mesh(kind, part):
    key = f"{kind}-{part['kind']}"
    if key in _meshes:
        return _meshes[key]
    points = np.array(part["points"], dtype=np.float64).reshape(-1, 3)
    normals = np.array(part["normals"], dtype=np.float64).reshape(-1, 3)
    turn = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], axis=1)  # The game has height on Y, Blender on Z.
    triangles = np.array(part["triangles"], dtype=np.int64).reshape(-1, 3)
    mesh = bpy.data.meshes.new(key)
    # Blender drops triangles without any area, and crashes on normals for points that no triangle uses.
    corners = points[triangles]
    size = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    triangles = triangles[size > 1e-12]
    used, order = np.unique(triangles, return_inverse=True)
    points, normals, triangles = points[used], normals[used], order.reshape(-1, 3)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    mesh.from_pydata([tuple(p) for p in turn(points).tolist()], [], [tuple(t) for t in triangles.tolist()])
    mesh.validate()
    mesh.shade_smooth()
    mesh.update()
    if len(mesh.vertices) == len(normals):
        mesh.normals_split_custom_set_from_vertices([tuple(n) for n in turn(normals).tolist()])
    _meshes[key] = mesh
    return mesh


_pieces = None


def piece(kind, material, location=(0, 0, 0), turn=0.0, scale=1.0, eye=None, tilt=(0, 0)):
    """One chess piece: p, n, b, r, q or k, standing at `location`."""
    global _pieces
    if _pieces is None:
        with open(f"{WORK}/pieces.json") as file:
            _pieces = json.load(file)
    made = []
    for part in _pieces[kind]:
        accent = part["kind"] == "accent"
        made.append(put(_piece_mesh(kind, part), eye if accent and eye else material, location, (tilt[0], tilt[1], turn), scale))
    return made


def box(size, material, location=(0, 0, 0), bevel=0.02, segments=3, rotation=(0, 0, 0)):
    x, y, z = (side / 2 for side in size)
    mesh = bpy.data.meshes.new("box")
    corners = [(sx * x, sy * y, sz * z) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    mesh.from_pydata(corners, [], faces)
    thing = put(mesh, material, location, rotation)
    if bevel:
        soften = thing.modifiers.new("bevel", "BEVEL")
        soften.width = bevel
        soften.segments = segments
        soften.harden_normals = False
    for polygon in thing.data.polygons:
        polygon.use_smooth = True
    return thing


def sphere(radius, material, location, segments=32):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=segments // 2, radius=radius, location=location)
    ball = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    ball.data.materials.append(material)
    return ball


def lathe(profile, material, location=(0, 0, 0), around=128, scale=1.0):
    """Turns an outline of [radius, height] points, the way the pieces are made."""
    points, faces = [], []
    rows = len(profile)
    for step in range(around):
        angle = 2 * math.pi * step / around
        points += [(r * math.cos(angle), r * math.sin(angle), h) for r, h in profile]
    for step in range(around):
        following = (step + 1) % around
        for row in range(rows - 1):
            a, b = step * rows + row, following * rows + row
            faces.append((a, b, b + 1, a + 1))
    mesh = bpy.data.meshes.new("lathe")
    mesh.from_pydata(points, [], faces)
    mesh.validate()
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    thing = put(mesh, material, location, scale=scale)
    return thing


def area(location, target, color, energy, size, size_y=None):
    data = bpy.data.lights.new("area", "AREA")
    data.color = srgb(color)[:3]
    data.energy = energy
    data.size = size
    if size_y:
        data.shape = "RECTANGLE"
        data.size_y = size_y
    light = bpy.data.objects.new("area", data)
    light.location = location
    light.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(light)
    return light


def sun(direction, color, energy, softness=0.02):
    data = bpy.data.lights.new("sun", "SUN")
    data.color = srgb(color)[:3]
    data.energy = energy
    data.angle = softness
    light = bpy.data.objects.new("sun", data)
    light.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(light)
    return light


def camera(location, target, lens=60.0, focus=None, fstop=None, shift=(0.0, 0.0), blades=0):
    data = bpy.data.cameras.new("camera")
    data.lens = lens
    data.sensor_fit = "VERTICAL"
    data.sensor_height = 24.0
    data.shift_x, data.shift_y = shift
    data.clip_end = 500
    view = bpy.data.objects.new("camera", data)
    view.location = location
    view.rotation_euler = (Vector(target) - Vector(location)).to_track_quat("-Z", "Y").to_euler()
    if fstop:
        data.dof.use_dof = True
        data.dof.focus_distance = (Vector(focus or target) - Vector(location)).length
        data.dof.aperture_fstop = fstop
        data.dof.aperture_blades = blades
    bpy.context.scene.collection.objects.link(view)
    bpy.context.scene.camera = view
    return view


def flat_camera(width, height, distance=20.0, tilt=0.0, center=(0, 0, 0)):
    """Looks straight down without perspective, for parts of the interface."""
    data = bpy.data.cameras.new("flat")
    data.type = "ORTHO"
    data.sensor_fit = "HORIZONTAL"
    data.ortho_scale = width
    view = bpy.data.objects.new("flat", data)
    view.location = (center[0], center[1] - math.sin(tilt) * distance, center[2] + math.cos(tilt) * distance)
    view.rotation_euler = (tilt, 0, 0)
    bpy.context.scene.collection.objects.link(view)
    bpy.context.scene.camera = view
    return view


def render(path):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
