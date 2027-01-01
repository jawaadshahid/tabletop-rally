"""Makes the Garage Shed's pictures for phones, which show about half the detail of a large screen.

    blender -b -P art/garage/phone_pictures.py

Run it after scripts/compress-models.mjs has written garage-pictures.glb. That file says how wide each picture is to be on a phone.
The ones that are to be smaller are shrunk here, and the rest are copied as they are, into garage-pictures-phone.glb.
"""
import hashlib
import json
import os
import struct
import tempfile

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "src", "assets", "garage")
QUALITY = 86        # as in export_garage.py


def pixels_of(data, folder):
    """A picture's stored numbers, 0 to 1, with no colour management."""
    path = os.path.join(folder, "in.webp")
    with open(path, "wb") as f:
        f.write(data)
    image = bpy.data.images.load(path, check_existing=False)
    image.colorspace_settings.is_data = True
    image.alpha_mode = "CHANNEL_PACKED"
    w, h = image.size
    out = np.empty(w * h * image.channels, np.float32)
    image.pixels.foreach_get(out)
    out = out.reshape(h, w, image.channels)
    bpy.data.images.remove(image)
    return out if out.shape[2] == 4 else np.dstack([out[:, :, :3], np.ones((h, w), np.float32)])


def webp(rgba, folder):
    h, w, _ = rgba.shape
    clear = bool(rgba[:, :, 3].min() < 1)
    image = bpy.data.images.new("_phone", w, h, alpha=clear)
    image.colorspace_settings.is_data = True
    image.alpha_mode = "CHANNEL_PACKED"
    image.pixels.foreach_set((np.rint(np.clip(rgba, 0, 1) * 255) / 255).astype(np.float32).ravel())
    image.file_format = "WEBP"
    path = image.filepath_raw = os.path.join(folder, "out.webp")
    image.save(quality=QUALITY)
    bpy.data.images.remove(image)
    with open(path, "rb") as f:
        return f.read()


def shrink(rgba, times, kind):
    """Each dot the average of the ones it stands for: light for a colour, direction for a relief."""
    h, w, _ = rgba.shape
    rgb, alpha = rgba[:, :, :3].astype(np.float64), rgba[:, :, 3:].astype(np.float64)
    if kind == "colour":
        rgb = np.where(rgb <= .04045, rgb / 12.92, ((rgb + .055) / 1.055) ** 2.4)
    average = lambda a: a.reshape(h // times, times, w // times, times, -1).mean(axis=(1, 3))
    small = average(alpha)
    rgb = average(rgb * alpha) / np.maximum(small, 1e-6)
    if kind == "colour":
        rgb = np.where(rgb <= .0031308, rgb * 12.92, 1.055 * np.maximum(rgb, 1e-9) ** (1 / 2.4) - .055)
    if kind == "relief":
        way = rgb * 2 - 1
        rgb = way / np.maximum(np.linalg.norm(way, axis=2, keepdims=True), 1e-6) / 2 + .5
    return np.dstack([rgb, small])


def main():
    with open(os.path.join(OUT, "garage-pictures.glb"), "rb") as f:
        data = f.read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc, blob = json.loads(data[20:20 + length]), data[20 + length + 8:]
    source = lambda index: doc["textures"][index].get("source", doc["textures"][index].get("extensions", {}).get("EXT_texture_webp", {}).get("source"))
    colours = {source(m["pbrMetallicRoughness"]["baseColorTexture"]["index"]) for m in doc["materials"]}
    out, views = bytearray(), []
    with tempfile.TemporaryDirectory() as folder:
        for index, image in enumerate(doc["images"]):
            view = doc["bufferViews"][image["bufferView"]]
            picture = bytes(blob[view["byteOffset"]:view["byteOffset"] + view["byteLength"]])
            # So that npm test can tell when a picture has changed since.
            image["extras"] = {"from": hashlib.sha256(picture).hexdigest()[:16], "phone": image["extras"]["phone"]}
            rgba = pixels_of(picture, folder)
            times = rgba.shape[1] // image["extras"]["phone"]
            if times > 1:
                kind = "colour" if index in colours else "relief" if image["name"].endswith("-nrm") else "surface"
                picture = webp(shrink(rgba, times, kind), folder)
                print(f"{image['name']}: {rgba.shape[1]} to {rgba.shape[1] // times}, {kind}, {view['byteLength'] // 1000} to {len(picture) // 1000} kB")
            image["bufferView"] = len(views)
            views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(picture)})
            out += picture + b"\0" * (-len(picture) % 4)
    doc["bufferViews"], doc["buffers"] = views, [{"byteLength": len(out)}]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path = os.path.join(OUT, "garage-pictures-phone.glb")
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
    print(f"garage-pictures.glb {len(data) / 1e6:.2f} MB, for phones {os.path.getsize(path) / 1e6:.2f} MB")


main()
