"""Turn the CC BY model "F1 2021 McLaren MCL35M" by Excalibur into Hamilton's car.

The body textures are replaced by two channels: red holds the bare carbon, green marks where
paint goes. All logos and lettering are removed. The website then paints the car in its own
colours (components/replay/CarModel.tsx).

Run:  python scripts/paint_hamilton.py <downloaded.glb> <out.glb>
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as nd

BODY = {1, 3}  # the two textures that carry the livery
PARTS = {0, 2, 4}  # small parts: keep the shapes, take out bright colours and lettering


def disc(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def livery(img):
    a = np.asarray(img.convert("RGB")).astype(float) / 255
    colourful = (a.max(2) - a.min(2) > 0.22) | (a.mean(2) > 0.3)
    filled = nd.binary_closing(np.pad(colourful, 16), disc(8))[16:-16, 16:-16]  # dark lettering inside painted panels
    painted = nd.binary_opening(filled, disc(7))  # loose lettering on bare carbon
    painted = nd.binary_dilation(painted, disc(2)) & filled
    blobs, _ = nd.label(painted)
    painted &= (np.bincount(blobs.ravel()) > 2200)[blobs]  # leftover specks
    carbon = np.where(colourful, 0.1, np.minimum(a.mean(2), 0.16))
    mask = nd.gaussian_filter(painted.astype(float), 0.8)
    return Image.fromarray((np.dstack([carbon, mask, np.zeros_like(mask)]) * 255).astype(np.uint8))


def quiet(img):
    a = np.asarray(img.convert("RGB")).astype(float) / 255
    grey = np.minimum(a.mean(2), 0.34)
    red = (a[..., 0] > 0.5) & (a[..., 1] < 0.25)  # the rear light stays red
    return Image.fromarray((np.where(red[..., None], a, grey[..., None]) * 255).astype(np.uint8))


def main(src, out):
    raw = open(src, "rb").read()
    n = struct.unpack("<I", raw[12:16])[0]
    doc, data = json.loads(raw[20:20 + n]), bytearray(raw[28 + n:])
    for i, im in enumerate(doc["images"]):
        if i not in BODY | PARTS:
            continue
        v = doc["bufferViews"][im["bufferView"]]
        o = v.get("byteOffset", 0)
        new = (livery if i in BODY else quiet)(Image.open(io.BytesIO(bytes(data[o:o + v["byteLength"]]))))
        buf = io.BytesIO()
        new.save(buf, "PNG")
        data += b"\0" * (-len(data) % 4)
        doc["bufferViews"].append({"buffer": 0, "byteOffset": len(data), "byteLength": buf.tell()})
        im["bufferView"], im["mimeType"] = len(doc["bufferViews"]) - 1, "image/png"
        data += buf.getvalue()
    data += b"\0" * (-len(data) % 4)
    doc["buffers"][0]["byteLength"] = len(data)
    head = json.dumps(doc).encode()
    head += b" " * (-len(head) % 4)
    with open(out, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(data)))
        f.write(struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(data), b"BIN\0") + data)


if __name__ == "__main__":
    main(*sys.argv[1:3])
