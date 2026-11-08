"""Pack the 3D models the village uses into one file, so that the page fetches them in one request.

The models come from the KayKit Medieval Hexagon Pack by Kay Lousberg (CC0):
https://kaylousberg.itch.io/kaykit-medieval-hexagon

    python tools/pack_kit.py <the pack's Assets/gltf folder>

Writes frontend/src/art/kit.glb. Every model keeps the name of its file;
all of them share the pack's single texture.
"""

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
    *[f"tiles/roads/hex_road_{letter}" for letter in "ABFLM"],
    *[f"tiles/rivers/{name}" for name in ["hex_river_A", "hex_river_B", "hex_river_crossing_B"]],
    *[f"buildings/{color}/building_{kind}_{color}" for kind in DEPARTMENTS for color in COLORS],
    "buildings/blue/building_church_blue",
    "buildings/yellow/building_windmill_yellow",
    *[f"buildings/neutral/building_{name}" for name in ["bridge_A", "grain", "stage_A", "dirt"]],
    "buildings/neutral/fence_wood_straight",
    *[f"decoration/nature/tree_single_{letter}" for letter in "AB"],
    *[f"decoration/nature/hills_{letter}_trees" for letter in "ABC"],
    *[f"decoration/nature/mountain_{letter}_grass_trees" for letter in "ABC"],
    *[f"decoration/nature/rock_single_{letter}" for letter in "ABCDE"],
    *[f"decoration/nature/{name}" for name in ["cloud_big", "cloud_small"]],
    *[f"decoration/props/{name}" for name in ["tent", "barrel", "sack", "resource_lumber", "crate_B_small", "pallet", "wheelbarrow", "bucket_water"]],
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
        "asset": {"version": "2.0", "generator": "ayon-village tools/pack_kit.py"},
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
    OUTPUT.write_bytes(
        struct.pack("<4sII", b"glTF", 2, length)
        + struct.pack("<I4s", len(text), b"JSON")
        + text
        + struct.pack("<I4s", len(binary), b"BIN\0")
        + binary
    )
    print(f"{len(MODELS)} models, {length // 1024} kB -> {OUTPUT}")


if __name__ == "__main__":
    pack(Path(sys.argv[1]))
