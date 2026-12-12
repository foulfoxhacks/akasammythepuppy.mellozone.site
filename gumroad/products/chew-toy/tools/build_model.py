"""Builds ChewToy.blend + ChewToy.fbx (plush bone, rubber ring, nubby ball).

Usage: blender -b --factory-startup -P build_model.py -- <VRChat-ChewToy folder>
All sizes in metres. Long axis = X (across the mouth), height = Z, thickness = Y.
"""
import sys, math, bmesh, bpy
from pathlib import Path
from mathutils import Vector

OUT = Path(sys.argv[sys.argv.index("--") + 1])
(OUT / "Models" / "Source").mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0


def material(name, rgba, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = rough
    return m


def panel_uvs(obj, width):
    """Plush-style UVs: two flat sewn panels (front / back) projected along Y.
    The polka-dot texture tiles, so panels may overlap in UV space; the back panel is
    mirrored and offset so it shows different dots. ~920 px across the toy width."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.verify()
    k = 0.9 / width
    for f in bm.faces:
        front = f.normal.y < 0  # Blender front view looks along +Y, so front faces point -Y
        for l in f.loops:
            x, z = l.vert.co.x, l.vert.co.z
            l[uv].uv = (x * k + 0.5, z * k + 0.5) if front else (-x * k + 0.25, z * k + 0.05)
    bm.to_mesh(obj.data)
    bm.free()


def finish(obj, mat, target_faces=None, panels_width=None):
    """Apply modifiers, optional quad remesh, smooth shade, UV unwrap, assign material."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if target_faces:
        try:
            bpy.ops.object.quadriflow_remesh(target_faces=target_faces, use_preserve_sharp=False,
                                             use_mesh_symmetry=True, seed=3)
        except Exception as e:  # fallback keeps the build working
            print("quadriflow failed, decimating instead:", e)
            mod = obj.modifiers.new("dec", 'DECIMATE')
            mod.ratio = min(1.0, target_faces * 2 / max(1, len(obj.data.polygons)))
            bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.ops.object.shade_smooth()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode='OBJECT')
    if panels_width:
        panel_uvs(obj, panels_width)
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)


def bone(mat):
    """Plush bone from metaballs -> mesh, flattened like a stuffed toy."""
    mb = bpy.data.metaballs.new("BoneMeta")
    mb.resolution = 0.0035
    mb.threshold = 0.6
    shaft = mb.elements.new(type='CAPSULE')
    shaft.co = (0, 0, 0); shaft.radius = 0.034; shaft.size_x = 0.03
    for sx in (-1, 1):
        for sz in (-1, 1):
            e = mb.elements.new(type='BALL')
            e.co = (sx * 0.05, 0, sz * 0.02); e.radius = 0.032
    meta = bpy.data.objects.new("BoneMeta", mb)
    scene.collection.objects.link(meta)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(meta.evaluated_get(dg))
    mesh.name = "ChewToy_Bone"
    bpy.data.objects.remove(meta)
    obj = bpy.data.objects.new("ChewToy_Bone", mesh)
    scene.collection.objects.link(obj)
    # centre on the bounding box (the bite point), then scale to a fixed plush size:
    # 14 cm long, 7.5 cm tall, 3.6 cm thick (pillow-flat front/back)
    bb = [Vector(c) for c in obj.bound_box]
    lo = Vector([min(v[i] for v in bb) for i in range(3)])
    hi = Vector([max(v[i] for v in bb) for i in range(3)])
    size = hi - lo
    M = __import__("mathutils").Matrix
    mesh.transform(M.Diagonal((0.14 / size.x, 0.036 / size.y, 0.075 / size.z, 1.0))
                   @ M.Translation(-(lo + hi) / 2))
    finish(obj, mat, target_faces=900, panels_width=0.14)
    return obj


def ring(mat):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.042, minor_radius=0.012,
                                     major_segments=40, minor_segments=12,
                                     rotation=(math.pi / 2, 0, 0))
    obj = bpy.context.active_object
    obj.name = obj.data.name = "ChewToy_Ring"
    # moulded rubber ridges around the ring
    for v in obj.data.vertices:
        ang = math.atan2(v.co.z, v.co.x)
        centre = Vector((math.cos(ang) * 0.042, v.co.y, math.sin(ang) * 0.042))
        off = v.co - centre
        off *= 1 + 0.09 * max(0, math.cos(ang * 20))
        v.co = centre + off
    finish(obj, mat)
    return obj


def nub_ball(mat):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=0.032)
    obj = bpy.context.active_object
    obj.name = obj.data.name = "ChewToy_NubBall"
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1.0)
    nubs = [v.co.normalized() for v in bm.verts]
    bm.free()
    for v in obj.data.vertices:
        d = v.co.normalized()
        bump = max(max(0.0, d.dot(n)) for n in nubs)
        bump = max(0.0, (bump - 0.93) / 0.07) ** 2
        v.co = d * 0.032 * (1 + 0.22 * bump)
    finish(obj, mat)
    return obj


plush = material("ChewToy_Plush", (0.95, 0.96, 0.97, 1), 0.9)
rubber = material("ChewToy_Rubber", (0.15, 0.62, 0.85, 1), 0.45)
nubm = material("ChewToy_Nub", (0.95, 0.45, 0.20, 1), 0.5)

objs = [bone(plush), ring(rubber), nub_ball(nubm)]
for i, o in enumerate(objs):  # spread out in the .blend for viewing; FBX keeps them at origin
    o.location = (0, 0, 0)
for o in objs:
    print(o.name, "tris:", sum(len(p.vertices) - 2 for p in o.data.polygons),
          "dims:", tuple(round(d, 3) for d in o.dimensions))

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "Models" / "Source" / "ChewToy.blend"))
bpy.ops.export_scene.fbx(
    filepath=str(OUT / "Models" / "ChewToy.fbx"),
    object_types={'MESH'}, use_selection=False,
    apply_unit_scale=True, apply_scale_options='FBX_SCALE_UNITS',
    axis_forward='-Z', axis_up='Y', bake_space_transform=True,
    mesh_smooth_type='FACE', use_mesh_modifiers=True, add_leaf_bones=False,
    path_mode='STRIP', embed_textures=False)
print("EXPORT OK")
