"""Pack the 3D models the snow globe uses into one file, so that the page fetches them in one request.

The models come from the KayKit Medieval Hexagon Pack by Kay Lousberg (CC0):
https://kaylousberg.itch.io/kaykit-medieval-hexagon

    python tools/pack_kit.py <the pack's Assets/gltf folder>

Writes frontend/src/art/kit.glb. Every model keeps the name of its file;
all of them share the pack's single texture. The file is then made lighter
(KHR_mesh_quantization): normals on bytes, texture coordinates on 16 bits.

    python tools/pack_kit.py --slim      only makes the existing kit.glb lighter
"""

import array
import json
import struct
import sys
from pathlib import Path

OUTPUT = Path(__file__).parent.parent / "frontend" / "src" / "art" / "kit.glb"
COLORS = ["blue", "red", "green", "yellow"]
# A department gets one of these buildings, in the colour closest to its own.
DEPARTMENTS = ["blacksmith", "lumbermill", "tavern", "market", "home_A", "home_B", "barracks", "archeryrange"]

MODELS = [
    "tiles/base/hex_grass",
    *[f"tiles/roads/hex_road_{letter}" for letter in "ABCDEFGHIJKLM"],
    *[f"tiles/rivers/{name}" for name in ["hex_river_A", "hex_river_A_curvy", "hex_river_B", "hex_river_crossing_B"]],
    *[f"buildings/{color}/building_{kind}_{color}" for kind in DEPARTMENTS for color in COLORS],
    "buildings/blue/building_church_blue",
    "buildings/yellow/building_windmill_yellow",
    *[f"buildings/neutral/building_{name}" for name in ["bridge_A", "grain", "stage_A", "dirt"]],
    "buildings/neutral/fence_wood_straight",
    *[f"decoration/nature/tree_single_{letter}" for letter in "AB"],
    *[f"decoration/nature/hills_{letter}_trees" for letter in "ABC"],
    *[f"decoration/nature/mountain_{letter}_grass_trees" for letter in "ABC"],
    *[f"decoration/nature/rock_single_{letter}" for letter in "ABCDE"],
    *[f"decoration/nature/{name}" for name in ["cloud_big", "cloud_small", "mountain_A_grass"]],
    *[f"decoration/nature/trees_{kind}_{size}" for kind in "AB" for size in ["medium", "large"]],
    *[f"decoration/nature/{name}" for name in ["waterlily_A", "waterlily_B", "waterplant_A", "waterplant_B", "waterplant_C"]],
    *[f"decoration/props/{name}" for name in ["tent", "barrel", "sack", "resource_lumber", "crate_B_small", "pallet", "wheelbarrow", "bucket_water", "bucket_empty", "crate_A_small", "crate_long_A", "resource_stone", "flag_blue", "flag_green", "flag_red", "flag_yellow"]],
]


def pad(data: bytes, filler: bytes = b"\0") -> bytes:
    """glTF wants every chunk to end on a multiple of four bytes."""
    return data + filler * (-len(data) % 4)


def pack(source: Path) -> None:
    texture = (source / "tiles" / "base" / "hexagons_medieval.png").read_bytes()
    binary = pad(texture)
    views = [{"buffer": 0, "byteOffset": 0, "byteLength": len(texture)}]
    accessors, meshes, nodes, roots = [], [], [], []

    for model in MODELS:
        gltf = json.loads((source / f"{model}.gltf").read_text(encoding="utf-8"))
        data = (source / model).with_suffix(".bin").read_bytes()
        offset, first_view, first_accessor = len(binary), len(views), len(accessors)
        binary += pad(data)
        views += [{**view, "byteOffset": view.get("byteOffset", 0) + offset} for view in gltf["bufferViews"]]
        accessors += [{**accessor, "bufferView": accessor["bufferView"] + first_view} for accessor in gltf["accessors"]]
        first_mesh, first_node = len(meshes), len(nodes)
        for mesh in gltf["meshes"]:
            # Each mesh is drawn in one piece, with the shared material.
            (primitive,) = mesh["primitives"]
            attributes = {name: index + first_accessor for name, index in primitive["attributes"].items()}
            meshes.append({"primitives": [{"attributes": attributes, "indices": primitive["indices"] + first_accessor, "material": 0}]})
        # A model with moving parts, like the fan of the windmill, is a node with children.
        for node in gltf["nodes"]:
            children = {"children": [child + first_node for child in node["children"]]} if "children" in node else {}
            nodes.append({**node, "mesh": node["mesh"] + first_mesh, **children})
        roots += [root + first_node for root in gltf["scenes"][0]["nodes"]]

    document = {
        "asset": {"version": "2.0", "generator": "ayon-snowglobe tools/pack_kit.py"},
        "scene": 0,
        "scenes": [{"nodes": roots}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": [{"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 0.5}}],
        "textures": [{"sampler": 0, "source": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987}],
        "images": [{"mimeType": "image/png", "bufferView": 0}],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binary)}],
    }
    text = pad(json.dumps(document, separators=(",", ":")).encode("utf-8"), b" ")
    length = 12 + 8 + len(text) + 8 + len(binary)
    OUTPUT.parent.mkdir(exist_ok=True)
    write(document, binary)
    print(f"{len(MODELS)} models, {length // 1024} kB -> {OUTPUT}")
    slim()


def write(document: dict, binary: bytes) -> None:
    text = pad(json.dumps(document, separators=(",", ":")).encode("utf-8"), b" ")
    binary = pad(binary)
    OUTPUT.write_bytes(
        struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(binary))
        + struct.pack("<I4s", len(text), b"JSON")
        + text
        + struct.pack("<I4s", len(binary), b"BIN\0")
        + binary
    )


def slim() -> None:
    """Store normals on signed bytes and texture coordinates on unsigned shorts, both normalized: a third lighter."""
    data = OUTPUT.read_bytes()
    (length,) = struct.unpack_from("<I", data, 12)
    document = json.loads(data[20 : 20 + length])
    old = data[20 + length + 8 :]
    if "KHR_mesh_quantization" in document.get("extensionsUsed", []):
        print("already slim")
        return
    kinds = {}
    for mesh in document["meshes"]:
        for name, index in mesh["primitives"][0]["attributes"].items():
            kinds[index] = name
    binary, views = bytearray(), []

    def keep(raw: bytes, view: dict) -> int:
        # Add a view of `raw` to the new buffer, each starting on four bytes; return its index.
        views.append({**view, "buffer": 0, "byteOffset": len(binary), "byteLength": len(raw)})
        binary.extend(pad(raw))
        return len(views) - 1

    # The texture first, as it was.
    image_view = document["bufferViews"][document["images"][0]["bufferView"]]
    document["images"][0]["bufferView"] = keep(old[image_view["byteOffset"] : image_view["byteOffset"] + image_view["byteLength"]], {})
    for index, accessor in enumerate(document["accessors"]):
        view = document["bufferViews"][accessor["bufferView"]]
        start = view["byteOffset"] + accessor.get("byteOffset", 0)
        kind = kinds.get(index)
        accessor.pop("byteOffset", None)
        if kind == "NORMAL":
            floats = array.array("f", old[start : start + accessor["count"] * 12])
            packed = array.array("b")
            for nth in range(accessor["count"]):
                packed.extend(round(max(-1.0, min(1.0, value)) * 127) for value in floats[nth * 3 : nth * 3 + 3])
                packed.append(0)
            accessor.update(componentType=5120, normalized=True)
            accessor["bufferView"] = keep(packed.tobytes(), {"byteStride": 4, "target": 34962})
        elif kind == "TEXCOORD_0":
            floats = array.array("f", old[start : start + accessor["count"] * 8])
            packed = array.array("H", (round(max(0.0, min(1.0, value)) * 65535) for value in floats))
            accessor.update(componentType=5123, normalized=True)
            accessor.pop("min", None)
            accessor.pop("max", None)
            accessor["bufferView"] = keep(packed.tobytes(), {"target": 34962})
        else:
            size = {5126: 4, 5123: 2, 5125: 4}[accessor["componentType"]] * {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[accessor["type"]]
            target = 34962 if kind else 34963
            accessor["bufferView"] = keep(old[start : start + accessor["count"] * size], {"target": target})
    document["bufferViews"] = views
    document["buffers"] = [{"byteLength": len(binary)}]
    document["extensionsUsed"] = document["extensionsRequired"] = ["KHR_mesh_quantization"]
    write(document, bytes(binary))
    print(f"{len(data) // 1024} kB -> {OUTPUT.stat().st_size // 1024} kB")


if __name__ == "__main__":
    slim() if sys.argv[1:] == ["--slim"] else pack(Path(sys.argv[1]))
