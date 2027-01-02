"""Makes the smaller pictures that phones download: python3 art/phone_pictures.py garden writes into src/assets/garden/.
Rooms: living, garden, beach, bedroom, kitchen, bathroom, games, office, nursery, supermarket. Name none and it makes them all.

Run it after scripts/compress-models.mjs has written the room's <room>-pictures.glb, and after every bake of its light.

<room>-pictures-phone.glb   the room's materials. <room>-pictures.glb says how wide each is to be on a phone, and which part of it the
                            room uses, if that is all a phone needs. The rest are copied as they are.
<room>-shade-phone.webp     where the sun arrives
living-lightmap-phone.webp  the Living Room's baked light. The other rooms' is no larger than this on any screen."""
import hashlib
import io
import json
import os
import struct
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, "..", "src", "assets")
# What is baked: its name, how many dots across it is on a phone, what it stands for, and how well it is kept. On larger screens the shade
# is 4096 across (the Beach's 3072), and the Living Room's light 3072.
SHADE = ("shade", 2048, "surface", 80)
# For each room, that and how well its smaller materials are kept: no worse than its art script keeps the full ones.
ROOMS = {"living": ([("lightmap", 2048, "light", 92), ("shade", 2048, "surface", 90)], 90), **{room: ([SHADE], 84) for room in ("garden", "beach", "bedroom", "kitchen", "bathroom", "games", "office", "nursery", "supermarket")}}
LEVELS, TOP = 40, 10        # lightLevels and lightTop in src/garage/room-light.ts, which say how the light is stored


def resized(rgb, wide, high, kind):
    """A picture with its dots drawn together as what they stand for: light, for a colour or the baked light, or direction, for a relief."""
    a = rgb.astype(np.float32) / 255
    if kind == "colour":
        a = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
    if kind == "light":
        a = np.exp2(a * np.log2(1 + LEVELS * TOP)) - 1
    a = np.stack([np.asarray(Image.fromarray(a[:, :, k].astype(np.float32)).resize((wide, high), Image.Resampling.LANCZOS)) for k in range(3)], -1).astype(np.float64)
    if kind == "colour":
        a = np.maximum(a, 0)
        a = np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055)
    if kind == "light":
        a = np.log2(np.maximum(a, 0) + 1) / np.log2(1 + LEVELS * TOP)
    if kind == "relief":
        way = a * 2 - 1
        a = way / np.maximum(np.linalg.norm(way, axis=2, keepdims=True), 1e-6) / 2 + .5
    return np.rint(np.clip(a, 0, 1) * 255).astype(np.uint8)


def webp(rgb, **how):
    out = io.BytesIO()
    Image.fromarray(rgb).save(out, "WEBP", method=6, **how)
    return out.getvalue()


def dots(data):
    image = Image.open(io.BytesIO(data))
    assert image.mode == "RGB", "expected a picture without see-through parts"
    return np.asarray(image)


def mark(data):
    """So that npm test can tell when a picture has changed since."""
    return hashlib.sha256(data).hexdigest()[:16]


def path_of(room, name):
    return os.path.join(ASSETS, room, f"{room}-{name}")


def load(room, name):
    with open(path_of(room, name), "rb") as f:
        return f.read()


def baked(room):
    """The baked pictures, smaller. Gives back what each was made from."""
    marks = {}
    for what, wide, kind, quality in ROOMS[room][0]:
        name, full = f"{room}-{what}", load(room, what + ".webp")
        small = webp(resized(dots(full), wide, wide, kind), quality=quality)
        with open(path_of(room, what + "-phone.webp"), "wb") as f:
            f.write(small)
        marks[name] = mark(full)
        print(f"{name}: to {wide}, {len(full) // 1000} to {len(small) // 1000} kB")
    return marks


def main(room):
    data = load(room, "pictures.glb")
    length = struct.unpack_from("<I", data, 12)[0]
    doc, blob = json.loads(data[20:20 + length]), data[20 + length + 8:]
    source = lambda index: doc["textures"][index]["extensions"]["EXT_texture_webp"]["source"]
    maps = [m["pbrMetallicRoughness"]["baseColorTexture"] for m in doc["materials"]]
    colours = {source(m["index"]) for m in maps}
    out, views = bytearray(), []
    for index, image in enumerate(doc["images"]):
        view, name = doc["bufferViews"][image["bufferView"]], image["name"]
        picture = bytes(blob[view["byteOffset"]:view["byteOffset"] + view["byteLength"]])
        image["extras"]["from"] = mark(picture)
        rgb = dots(picture)
        high, wide, _ = rgb.shape
        phone, part = image["extras"]["phone"], image["extras"].get("part")
        if part:
            # Cut out as it is, dot for dot. Its material says where in the whole picture it was: living-render.ts reads it from there.
            assert phone == wide and index in colours, "a part is of a colour, at its full size"
            x, y, w, h = part
            size = len(picture)
            picture = webp(rgb[y:y + h, x:x + w], quality=96)
            for m in maps:
                if source(m["index"]) == index:
                    m["extensions"] = {"KHR_texture_transform": {"offset": [-x / w, -y / h], "scale": [wide / w, high / h]}}
            doc["extensionsUsed"] = sorted({*doc["extensionsUsed"], "KHR_texture_transform"})
            print(f"{name}: {w} x {h} of {wide} x {high}, {size // 1000} to {len(picture) // 1000} kB")
        elif phone < wide:
            kind = "colour" if index in colours else "relief" if name.endswith("-nrm") else "surface"
            size = len(picture)
            picture = webp(resized(rgb, phone, round(high * phone / wide), kind), quality=ROOMS[room][1])
            print(f"{name}: {wide} to {phone}, {kind}, {size // 1000} to {len(picture) // 1000} kB")
        image["bufferView"] = len(views)
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(picture)})
        out += picture + b"\0" * (-len(picture) % 4)
    doc["bufferViews"], doc["buffers"] = views, [{"byteLength": len(out)}]
    doc["asset"]["extras"] = baked(room)
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path = path_of(room, "pictures-phone.glb")
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
    print(f"{room}-pictures.glb {len(data) / 1e6:.2f} MB, for phones {os.path.getsize(path) / 1e6:.2f} MB")


for room in sys.argv[1:] or ROOMS:
    main(room)
