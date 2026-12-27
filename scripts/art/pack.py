"""Turns the finished renders into small images for the app. Run: python scripts/art/pack.py RENDERS public/menu

Also draws the two things that need no render: the weave that gives baize its texture, and a tiny soft copy of
every scene that is on the screen before the real one arrives.
"""
import base64
import io
import os
import sys

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

source, target = sys.argv[1], sys.argv[2]
os.makedirs(target, exist_ok=True)

def on_shadow(image, room, drop, blur, strength):
    """Adds `room` around a part and draws its shadow there, so the browser never has to."""
    big = Image.new("RGBA", (image.width + room * 2, image.height + room * 2))
    dark = Image.new("RGBA", big.size, (18, 9, 2, 0))
    shape = Image.new("L", big.size)
    shape.paste(image.getchannel("A"), (room, room + drop))
    dark.putalpha(shape.filter(ImageFilter.GaussianBlur(blur)).point(lambda a: round(a * strength)))
    big.alpha_composite(dark)
    big.alpha_composite(image, (room, room))
    return big


# name: (room around it, how far the shadow falls, blur, strength)
SHADOWS = {
    "plank": (26, 9, 7, 0.6),
    "plank-red": (26, 9, 7, 0.6),
    "gold": (26, 9, 7, 0.6),
    "tile": (18, 6, 5, 0.55),
    "tile-gold": (18, 6, 5, 0.55),
    "token": (20, 7, 6, 0.6),
    "medal": (24, 7, 7, 0.6),
    "frame": (36, 11, 10, 0.62),
    "nameplate": (20, 7, 6, 0.55),
    "logo": (24, 12, 9, 0.6),
}

# name: (folder, width in the app, quality)
IMAGES = {
    "tall-night": ("", 960, 74),
    "wide-night": ("", 2048, 72),
    "tall-day": ("", 960, 74),
    "wide-day": ("", 2048, 72),
    "logo": ("parts", 1080, 84),
    "plank": ("parts", 900, 80),
    "plank-red": ("parts", 900, 76),
    "gold": ("parts", 900, 82),
    "tile": ("parts", 300, 80),
    "tile-gold": ("parts", 300, 82),
    "token": ("parts", 260, 84),
    "medal": ("parts", 340, 84),
    "frame": ("parts", 760, 84),
    "nameplate": ("parts", 720, 82),
    "shelf": ("parts", 900, 78),
    **{f"level-{level}": ("figures", 480, 84) for level in range(1, 9)},
    "computer": ("figures", 230, 84),
    "people": ("figures", 330, 84),
    "facing": ("figures", 300, 84),
    "facing-large": ("figures", 660, 82),
    "puzzles": ("figures", 170, 84),
    "learn": ("figures", 290, 84),
    "trophy": ("figures", 330, 84),
    "king-w": ("figures", 210, 84),
    "king-b": ("figures", 210, 84),
    "white-won": ("figures", 520, 84),
    "black-won": ("figures", 520, 84),
    "draw": ("figures", 520, 84),
}
BRIGHTER = {"gold": 1.06, "tile-gold": 1.06, "nameplate": 1.05, "medal": 1.1}
TRIMMED = ("learn", "trophy", "king-w", "king-b", "computer", "people", "facing", "facing-large", "puzzles", "white-won", "black-won", "draw")
RENDERED_AS = {"plank": "plank-dark", "tile": "tile-dark", "facing-large": "facing"}

total = 0
for name, (folder, width, quality) in IMAGES.items():
    path = os.path.join(source, folder, f"{RENDERED_AS.get(name, name)}.png")
    if not os.path.exists(path):
        print("missing", path)
        continue
    image = Image.open(path)
    image = image.convert("RGBA" if image.mode == "RGBA" else "RGB")
    if name in TRIMMED:
        # No empty edges, so the page can stand the piece exactly on something.
        image = image.crop(image.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox())
    if image.width != width:
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
    if name in BRIGHTER:
        # A little more light and color in the brass, so it glows and dark words on it are easy to read.
        lit = ImageEnhance.Color(ImageEnhance.Brightness(image.convert("RGB")).enhance(BRIGHTER[name])).enhance(1.3)
        image = Image.merge("RGBA", (*lit.split(), image.getchannel("A")))
    if name in SHADOWS:
        image = on_shadow(image, *SHADOWS[name])
    out = os.path.join(target, f"{name}.webp")
    image.save(out, "WEBP", quality=quality, method=6, alpha_quality=90)
    total += os.path.getsize(out)
    print(f"{name:12} {image.width}x{image.height} {os.path.getsize(out) / 1024:.0f} KB")

# The characters. Two scenes go with the menu pictures, the portraits get a folder of their own.
FACES = "pawn scarf crown glasses music wizard gentleman party bear cat pirate chef flower helmet astronaut snowman horse unicorn robot tower bishop queen king crystal".split()
faces = os.path.join(source, "faces")
if os.path.isdir(faces):
    for name, width in (("friends", 330), ("pals", 260), ("podium", 460)):
        image = Image.open(os.path.join(faces, f"{name}.png")).convert("RGBA")
        image = image.crop(image.getchannel("A").point(lambda a: 255 if a > 40 else 0).getbbox())
        image = image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
        image.save(os.path.join(target, f"{name}.webp"), "WEBP", quality=84, method=6, alpha_quality=90)
        print(f"{name:12} {image.width}x{image.height}")
    os.makedirs(os.path.join(target, "../faces"), exist_ok=True)
    size = 0
    for name in FACES:
        image = Image.open(os.path.join(faces, f"{name}.png")).convert("RGBA").resize((240, 240), Image.LANCZOS)
        out = os.path.join(target, "../faces", f"{name}.webp")
        image.save(out, "WEBP", quality=82, method=6, alpha_quality=85)
        size += os.path.getsize(out)
    print("faces", round(size / 1024), "KB")
if "--faces" in sys.argv:
    sys.exit()

# Baize: short fibers in every direction, as a gray cloth that is blended over whatever color lies below.
random = np.random.default_rng(3)
size = 180
tile = np.zeros((size, size))
for angle in range(0, 180, 30):
    noise = random.normal(size=(size, size))
    wave = np.fft.fft2(noise)
    fy, fx = np.meshgrid(np.fft.fftfreq(size), np.fft.fftfreq(size), indexing="ij")
    along = fx * np.cos(np.radians(angle)) + fy * np.sin(np.radians(angle))
    across = -fx * np.sin(np.radians(angle)) + fy * np.cos(np.radians(angle))
    tile += np.real(np.fft.ifft2(wave * np.exp(-((along / 0.09) ** 2) - (across / 0.42) ** 2) * (np.hypot(fx, fy) > 0.045)))
tile = tile / tile.std()
felt = Image.fromarray(np.clip(128 + tile * 7.5, 0, 255).astype(np.uint8)).convert("RGB")
felt.save(os.path.join(target, "felt.webp"), "WEBP", quality=34, method=6)
print("felt", round(os.path.getsize(os.path.join(target, "felt.webp")) / 1024, 1), "KB")

# The soft copies are small enough to live inside the stylesheet.
rules = ["/* Written by scripts/art/pack.py. Tiny soft copies of the scenes, on the screen before the real ones. */"]
for name in ("tall-night", "wide-night", "tall-day", "wide-day"):
    path = os.path.join(source, f"{name}.png")
    if not os.path.exists(path):
        continue
    image = Image.open(path).convert("RGB")
    image = image.resize((90, 180) if name.startswith("tall") else (192, 120), Image.LANCZOS).filter(ImageFilter.GaussianBlur(4.6))
    held = io.BytesIO()
    image.save(held, "WEBP", quality=88, method=6)
    rules.append(f".soft[data-scene='{name}'] {{\n  background-image: url('data:image/webp;base64,{base64.b64encode(held.getvalue()).decode()}');\n}}")
if len(rules) > 1:
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../src/menu/soft-scenes.css"), "w") as file:
        file.write("\n\n".join(rules) + "\n")
print("total", round(total / 1024), "KB")
