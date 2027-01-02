"""Blender-side counts for the Kiln gallery review. Only count scene geometry."""
import hashlib
import json
from pathlib import Path
import sys

import bpy


def inspect(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    result = bpy.ops.import_scene.gltf(filepath=str(path))
    if "FINISHED" not in result:
        raise RuntimeError(f"Failed to import {path.name}")
    scene = bpy.context.scene
    rigs = [obj for obj in scene.objects if obj.type == "ARMATURE"]
    helpers = {bone.custom_shape for rig in rigs for bone in rig.pose.bones if bone.custom_shape}
    meshes = [obj for obj in scene.objects if obj.type == "MESH" and obj not in helpers]
    triangles = 0
    for mesh in meshes:
        mesh.data.calc_loop_triangles()
        triangles += len(mesh.data.loop_triangles)
    sheets = [img.name for img in bpy.data.images if img.type == "IMAGE" and img.size[0] > 0]
    clips = [action.name for action in bpy.data.actions]
    bones = sum(len(obj.data.bones) for obj in rigs)
    return {
        "name": path.stem,
        "version": bpy.app.version_string,
        "hash": hashlib.sha256(path.read_bytes()).hexdigest(),
        "helpers": len(helpers),
        "sheets": sheets,
        "clips": clips,
        "found": [triangles, len(sheets), bones, len(clips)],
    }


source, destination = sys.argv[sys.argv.index("--") + 1:]
rows = [inspect(file) for file in sorted(Path(source).glob("*.glb"))]
Path(destination).write_text(json.dumps(rows, indent=2), encoding="utf8")
