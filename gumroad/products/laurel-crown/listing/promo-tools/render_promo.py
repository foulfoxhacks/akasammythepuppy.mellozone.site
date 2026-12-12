# Renders transparent promo shots of the crown. blender -b LaurelCrown.blend -P render_promo.py -- <out_dir>
import bpy, math, os, sys
from mathutils import Vector

OUT = sys.argv[sys.argv.index("--") + 1]
os.makedirs(OUT, exist_ok=True)
sc = bpy.context.scene
for o in [o for o in sc.objects if o.type in ('CAMERA', 'LIGHT')]:
    bpy.data.objects.remove(o)
crown = bpy.data.objects["LaurelCrown"]

# world: studio HDRI for metal reflections, hidden behind transparent film
hdri = os.path.join(os.path.dirname(bpy.app.binary_path), "4.2", "datafiles", "studiolights", "world", "studio.exr")
w = bpy.data.worlds.new("Promo"); sc.world = w; w.use_nodes = True
nt = w.node_tree; env = nt.nodes.new("ShaderNodeTexEnvironment"); env.image = bpy.data.images.load(hdri)
nt.links.new(env.outputs[0], nt.nodes["Background"].inputs[0]); nt.nodes["Background"].inputs[1].default_value = 1.2
for loc, e, size in (((0.35, -0.45, 0.55), 40, 0.5), ((-0.5, -0.1, 0.35), 18, 0.6), ((0.0, 0.5, 0.4), 30, 0.4)):
    L = bpy.data.objects.new("L", bpy.data.lights.new("L", 'AREA')); L.data.energy = e; L.data.size = size
    L.location = loc; L.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); sc.collection.objects.link(L)

cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam")); sc.collection.objects.link(cam); sc.camera = cam
cam.data.lens = 70

sc.render.engine = 'CYCLES'
sc.cycles.samples = 96; sc.cycles.use_denoising = True
cp = bpy.context.preferences.addons["cycles"].preferences
for api in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
    try:
        cp.compute_device_type = api; cp.get_devices()
        devs = [d for d in cp.devices if d.type == api]
        if devs:
            for d in devs: d.use = True
            sc.cycles.device = 'GPU'; print("GPU", api); break
    except Exception:
        pass
sc.render.film_transparent = True
sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Punchy'

mat = crown.data.materials[0]; nodes = mat.node_tree.nodes; links = mat.node_tree.links
bsdf = nodes["Principled BSDF"]

# rainbow helper: hue from angle around the ring
tc = nodes.new("ShaderNodeTexCoord"); sep = nodes.new("ShaderNodeSeparateXYZ")
at = nodes.new("ShaderNodeMath"); at.operation = 'ARCTAN2'
mp = nodes.new("ShaderNodeMapRange"); mp.inputs[1].default_value = -math.pi; mp.inputs[2].default_value = math.pi
hsv = nodes.new("ShaderNodeCombineColor"); hsv.mode = 'HSV'; hsv.inputs[1].default_value = 0.72; hsv.inputs[2].default_value = 1.0
links.new(tc.outputs["Object"], sep.inputs[0]); links.new(sep.outputs[0], at.inputs[0]); links.new(sep.outputs[1], at.inputs[1])
links.new(at.outputs[0], mp.inputs[0]); links.new(mp.outputs[0], hsv.inputs[0])

def setup(color=None, rainbow=False, glow=0.0):
    for l in list(bsdf.inputs["Base Color"].links): links.remove(l)
    for l in list(bsdf.inputs["Emission Color"].links): links.remove(l)
    if rainbow:
        links.new(hsv.outputs[0], bsdf.inputs["Base Color"]); links.new(hsv.outputs[0], bsdf.inputs["Emission Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*color, 1); bsdf.inputs["Emission Color"].default_value = (*color, 1)
    bsdf.inputs["Emission Strength"].default_value = glow

def shot(name, cam_loc, res=(1800, 1350), target=(0, 0, -0.005)):
    cam.location = cam_loc
    cam.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)

GOLD = (1.0, 0.71, 0.29)
GLOW_ONLY = "--glow-only" in sys.argv   # re-render just the glow shots
hero = (0.30, -0.42, 0.24)
if not GLOW_ONLY:
    setup(GOLD); shot("hero_gold", hero); shot("top_gold", (0.0, -0.06, 0.62), (1400, 1400), (0, 0, 0))
    shot("side_gold", (0.55, -0.12, 0.08), (1800, 1000))
    variants = {"rose": (1.0, 0.42, 0.62), "violet": (0.62, 0.38, 1.0), "emerald": (0.30, 0.95, 0.55),
                "sapphire": (0.30, 0.58, 1.0), "silver": (0.92, 0.93, 0.97)}
    for n, c in variants.items():
        setup(c); shot("var_" + n, hero, (1200, 900))
    setup(rainbow=True); shot("rainbow", hero)
setup(GOLD, glow=0.55); shot("glow_gold", hero)
setup(rainbow=True, glow=0.5); shot("glow_rainbow", hero)
print("PROMO_DONE")
