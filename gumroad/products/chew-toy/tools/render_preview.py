"""Renders a quick preview of ChewToy.blend: blender -b <blend> -P render_preview.py -- <out.png>"""
import sys, math, bpy
out = sys.argv[sys.argv.index("--") + 1]
s = bpy.context.scene
for i, name in enumerate(["ChewToy_Bone", "ChewToy_Ring", "ChewToy_NubBall"]):
    bpy.data.objects[name].location.x = (i - 1) * 0.16
cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
s.collection.objects.link(cam); s.camera = cam
cam.location = (0.0, -0.75, 0.3); cam.rotation_euler = (math.radians(68), 0, 0)
s.render.engine = 'BLENDER_WORKBENCH'
s.display.shading.color_type = 'MATERIAL'; s.display.shading.light = 'STUDIO'
s.render.resolution_x, s.render.resolution_y = 1000, 450
s.render.filepath = out
bpy.ops.render.render(write_still=True)
