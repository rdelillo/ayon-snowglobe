"""Make the Rodin pieces of the snow globe lighter, with nothing lost to the eye.

    python tools/slim_rodin.py

Rewrites every .glb of frontend/src/art/rodin that is not slim yet:
- the picture of metal and roughness goes: the snow globe draws every piece matte (art/rodin.ts);
- normals are stored on signed bytes and texture coordinates on unsigned shorts, both normalized
  (KHR_mesh_quantization, as in kit.glb); positions stay as they are;
- vertices that are then the same are stored once.
"""

import array
import json
import struct
from pathlib import Path

FOLDER = Path(__file__).parent.parent / "frontend" / "src" / "art" / "rodin"


def pad(data: bytes, filler: bytes = b"\0") -> bytes:
    return data + filler * (-len(data) % 4)


def slim(path: Path) -> None:
    data = path.read_bytes()
    (length,) = struct.unpack_from("<I", data, 12)
    document = json.loads(data[20 : 20 + length])
    old = data[20 + length + 8 :]
    if "KHR_mesh_quantization" in document.get("extensionsUsed", []):
        return
    accessors, old_views = document["accessors"], document["bufferViews"]
    binary, views = bytearray(), []

    def read(index: int, code: str) -> array.array:
        accessor = accessors[index]
        start = old_views[accessor["bufferView"]].get("byteOffset", 0) + accessor.get("byteOffset", 0)
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[accessor["type"]]
        return array.array(code, old[start : start + accessor["count"] * width * array.array(code).itemsize])

    def keep(raw: bytes, view: dict) -> int:
        # Add a view of `raw` to the new buffer, each starting on four bytes; return its index.
        views.append({**view, "buffer": 0, "byteOffset": len(binary), "byteLength": len(raw)})
        binary.extend(pad(raw))
        return len(views) - 1

    # Meshes of one file may share their vertices (a mill and its sails): each set of vertices is rewritten once.
    primitives = [primitive for mesh in document["meshes"] for primitive in mesh["primitives"]]
    renumbered = {}
    for primitive in primitives:
        at = primitive["attributes"]
        key = (at["POSITION"], at["NORMAL"], at["TEXCOORD_0"])
        if key in renumbered:
            continue
        positions, normals, coordinates = read(key[0], "f"), read(key[1], "f"), read(key[2], "f")
        assert all(-0.001 <= value <= 1.001 for value in coordinates), f"{path.name}: texture coordinates outside the picture"
        seen, order = {}, []
        new_positions, new_normals, new_coordinates = array.array("f"), array.array("b"), array.array("H")
        for nth in range(accessors[key[0]]["count"]):
            position = tuple(positions[nth * 3 : nth * 3 + 3])
            normal = tuple(round(max(-1.0, min(1.0, value)) * 127) for value in normals[nth * 3 : nth * 3 + 3])
            coordinate = tuple(round(max(0.0, min(1.0, value)) * 65535) for value in coordinates[nth * 2 : nth * 2 + 2])
            vertex = (position, normal, coordinate)
            if vertex not in seen:
                seen[vertex] = len(seen)
                new_positions.extend(position)
                new_normals.extend((*normal, 0))
                new_coordinates.extend(coordinate)
            order.append(seen[vertex])
        renumbered[key] = order
        for index, view, changes in [
            (key[0], keep(new_positions.tobytes(), {"target": 34962}), {}),
            (key[1], keep(new_normals.tobytes(), {"byteStride": 4, "target": 34962}), {"componentType": 5120, "normalized": True}),
            (key[2], keep(new_coordinates.tobytes(), {"target": 34962}), {"componentType": 5123, "normalized": True}),
        ]:
            accessors[index].update(bufferView=view, count=len(seen), **changes)
            accessors[index].pop("byteOffset", None)
        for index in key[1:]:
            accessors[index].pop("min", None)
            accessors[index].pop("max", None)
    done = set()
    for primitive in primitives:
        at, index = primitive["attributes"], primitive["indices"]
        if index in done:
            continue
        done.add(index)
        order = renumbered[(at["POSITION"], at["NORMAL"], at["TEXCOORD_0"])]
        corners = [order[corner] for corner in read(index, {5123: "H", 5125: "I"}[accessors[index]["componentType"]])]
        small = max(corners) < 65536
        accessors[index].update(bufferView=keep(array.array("H" if small else "I", corners).tobytes(), {"target": 34963}), componentType=5123 if small else 5125)
        accessors[index].pop("byteOffset", None)

    # The pictures, as they were, but for the one of metal and roughness, which nothing draws.
    for material in document["materials"]:
        material["pbrMetallicRoughness"].pop("metallicRoughnessTexture", None)
    drawn = sorted({texture["index"] for material in document["materials"] for texture in [material.get("normalTexture"), material["pbrMetallicRoughness"].get("baseColorTexture")] if texture})
    for material in document["materials"]:
        for texture in [material.get("normalTexture"), material["pbrMetallicRoughness"].get("baseColorTexture")]:
            if texture:
                texture["index"] = drawn.index(texture["index"])
    document["textures"] = [document["textures"][index] for index in drawn]
    sources = [texture["source"] for texture in document["textures"]]
    images = []
    for texture in document["textures"]:
        image = document["images"][texture["source"]]
        view = old_views[image["bufferView"]]
        images.append({**image, "bufferView": keep(old[view.get("byteOffset", 0) : view.get("byteOffset", 0) + view["byteLength"]], {})})
        texture["source"] = len(images) - 1
    assert len(set(sources)) == len(sources)
    document["images"] = images

    document["bufferViews"] = views
    document["buffers"] = [{"byteLength": len(binary)}]
    document["extensionsUsed"] = document["extensionsRequired"] = ["KHR_mesh_quantization"]
    text = pad(json.dumps(document, separators=(",", ":")).encode(), b" ")
    chunks = struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(binary), 0x004E4942) + bytes(binary)
    path.write_bytes(struct.pack("<III", 0x46546C67, 2, 12 + len(chunks)) + chunks)
    print(f"{path.name}: {len(data) // 1024} kB -> {path.stat().st_size // 1024} kB")


if __name__ == "__main__":
    before = sum(path.stat().st_size for path in FOLDER.glob("*.glb"))
    for path in sorted(FOLDER.glob("*.glb")):
        slim(path)
    print(f"{before // 1024} kB -> {sum(path.stat().st_size for path in FOLDER.glob('*.glb')) // 1024} kB")
