"""
Pure 3D Procedural Animation in Blender 4.5.15 LTS (EEVEE Next)
"2026 -> 2027: THE ARCHITECT" — Vertical 9:16 Spider-Verse x Nolan 3D Short

Usage:
  blender -b --python build_scene.py -- --mode proof
  blender -b --python build_scene.py -- --mode render
"""

import argparse
import math
import os
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector, Euler

BASE = Path(r"c:\Users\Captain\Desktop\Landing page\blender_2026_short")
QC_DIR = BASE / "qc"
FRAMES_DIR = BASE / "frames"
BLEND_FILE = BASE / "scene_2026_architect.blend"

QC_DIR.mkdir(parents=True, exist_ok=True)
FRAMES_DIR.mkdir(parents=True, exist_ok=True)

FPS = 24
TOTAL_FRAMES = 144  # 6.0s exact punchy pure-3D title sequence
RES_X, RES_Y = 720, 1280  # Crisp vertical 9:16, fast EEVEE Next on laptop GPU


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def set_keyframe_bezier(obj, data_path, frame, value=None):
    if value is not None:
        setattr(obj, data_path, value)
    obj.keyframe_insert(data_path=data_path, frame=frame)


def make_collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def link_to_col(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


# ---------------------------------------------------------------------------
# Procedural Shaders (Spider-Verse Stylized Dark Metallic + Emissive Windows)
# ---------------------------------------------------------------------------
def mat_emissive(name, color, strength=12.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def mat_wet_obsidian():
    mat = bpy.data.materials.new("WetObsidian")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.018, 0.022, 0.055, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.35
    bsdf.inputs["Roughness"].default_value = 0.14
    bsdf.inputs["Coat Weight"].default_value = 0.65
    bsdf.inputs["Coat Roughness"].default_value = 0.08

    # Procedural puddle roughness variation
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6.5
    noise.inputs["Detail"].default_value = 8.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.38
    ramp.color_ramp.elements[0].color = (0.05, 0.05, 0.05, 1.0)
    ramp.color_ramp.elements[1].position = 0.68
    ramp.color_ramp.elements[1].color = (0.42, 0.42, 0.42, 1.0)
    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Roughness"])
    return mat


def mat_skyscraper(name, base_col=(0.025, 0.032, 0.085), win_col=(1.0, 0.68, 0.24), seed=0.0):
    """Procedural dark architectural façade with crisp glowing window grid."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = (*base_col, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.62
    bsdf.inputs["Roughness"].default_value = 0.30

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    # Vertical window rows (Z) x horizontal window columns (X + Y) — works on ALL 4 vertical faces!
    wave_z = nt.nodes.new("ShaderNodeTexWave")
    wave_z.wave_type = "BANDS"
    wave_z.bands_direction = "Z"
    wave_z.inputs["Scale"].default_value = 9.0
    ramp_z = nt.nodes.new("ShaderNodeValToRGB")
    ramp_z.color_ramp.elements[0].position = 0.56
    ramp_z.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_z.color_ramp.elements[1].position = 0.66
    ramp_z.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

    wave_x = nt.nodes.new("ShaderNodeTexWave")
    wave_x.wave_type = "BANDS"
    wave_x.bands_direction = "X"
    wave_x.inputs["Scale"].default_value = 4.5
    ramp_x = nt.nodes.new("ShaderNodeValToRGB")
    ramp_x.color_ramp.elements[0].position = 0.45
    ramp_x.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_x.color_ramp.elements[1].position = 0.58
    ramp_x.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

    mult_grid = nt.nodes.new("ShaderNodeMath")
    mult_grid.operation = "MULTIPLY"

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 12.0
    noise.inputs["Detail"].default_value = 0.0
    ramp_n = nt.nodes.new("ShaderNodeValToRGB")
    ramp_n.color_ramp.elements[0].position = 0.46
    ramp_n.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_n.color_ramp.elements[1].position = 0.58
    ramp_n.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

    mult = nt.nodes.new("ShaderNodeMath")
    mult.operation = "MULTIPLY"

    bsdf.inputs["Emission Color"].default_value = (*win_col, 1.0)
    em_scale = nt.nodes.new("ShaderNodeMath")
    em_scale.operation = "MULTIPLY"
    em_scale.inputs[1].default_value = 3.2

    nt.links.new(tc.outputs["Generated"], wave_z.inputs["Vector"])
    nt.links.new(tc.outputs["Generated"], wave_x.inputs["Vector"])
    nt.links.new(tc.outputs["Generated"], noise.inputs["Vector"])
    nt.links.new(wave_z.outputs["Fac"], ramp_z.inputs["Fac"])
    nt.links.new(wave_x.outputs["Fac"], ramp_x.inputs["Fac"])
    nt.links.new(ramp_z.outputs["Color"], mult_grid.inputs[0])
    nt.links.new(ramp_x.outputs["Color"], mult_grid.inputs[1])
    nt.links.new(noise.outputs["Fac"], ramp_n.inputs["Fac"])
    nt.links.new(mult_grid.outputs["Value"], mult.inputs[0])
    nt.links.new(ramp_n.outputs["Color"], mult.inputs[1])
    nt.links.new(mult.outputs["Value"], em_scale.inputs[0])
    nt.links.new(em_scale.outputs["Value"], bsdf.inputs["Emission Strength"])
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def mat_metal_dark():
    mat = bpy.data.materials.new("DarkMetal")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.04, 0.05, 0.11, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.88
    bsdf.inputs["Roughness"].default_value = 0.24
    return mat


# ---------------------------------------------------------------------------
# World & Lighting (Electric Blue/Indigo + Vivid Magenta + Golden Sunrise)
# ---------------------------------------------------------------------------
def setup_world_and_render(scene):
    scene.render.engine = "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x = RES_X
    scene.render.resolution_y = RES_Y
    scene.render.resolution_percentage = 100
    scene.render.fps = FPS
    scene.frame_start = 1
    scene.frame_end = TOTAL_FRAMES

    # Fast crisp EEVEE Next settings
    scene.eevee.taa_render_samples = 12
    scene.eevee.use_raytracing = False
    scene.eevee.use_gtao = True if hasattr(scene.eevee, "use_gtao") else False

    # Cinematic AgX color management
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Punchy"
    except Exception:
        try:
            scene.view_settings.look = "AgX - High Contrast"
        except Exception:
            pass
    scene.view_settings.exposure = 0.15

    # Gradient indigo-to-magenta sky world
    world = bpy.data.worlds.new("SpiderVerseSky")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = 1.15

    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.36, 0.09, 0.14, 1.0)  # warm horizon magenta-amber
    e_mid = ramp.color_ramp.elements.new(0.16)
    e_mid.color = (0.16, 0.04, 0.18, 1.0)  # deep magenta dusk
    ramp.color_ramp.elements[1].position = 0.48
    ramp.color_ramp.elements[1].color = (0.015, 0.025, 0.095, 1.0)  # electric indigo zenith

    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def setup_compositor(scene):
    scene.use_nodes = True
    nt = scene.node_tree
    nt.nodes.clear()
    rl = nt.nodes.new("CompositorNodeRLayers")
    glare = nt.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.quality = "MEDIUM"
    glare.threshold = 1.3
    glare.size = 7
    glare.mix = -0.35

    lens = nt.nodes.new("CompositorNodeLensdist")
    lens.inputs["Dispersion"].default_value = 0.008  # subtle Spider-Verse RGB fringe!

    comp = nt.nodes.new("CompositorNodeComposite")
    nt.links.new(rl.outputs["Image"], glare.inputs["Image"])
    nt.links.new(glare.outputs["Image"], lens.inputs["Image"])
    nt.links.new(lens.outputs["Image"], comp.inputs["Image"])


# ---------------------------------------------------------------------------
# Scene Assembly
# ---------------------------------------------------------------------------
def build_rooftop(col):
    obsidian = mat_wet_obsidian()
    metal = mat_metal_dark()
    cyan_strip = mat_emissive("CyanStrip", (0.18, 0.78, 1.0), 6.0)
    amber_strip = mat_emissive("AmberStrip", (1.0, 0.62, 0.16), 8.0)

    # Wet obsidian rooftop platform
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, -0.5))
    deck = bpy.context.active_object
    deck.name = "Rooftop_Deck"
    deck.scale = (26.0, 26.0, 1.0)
    deck.data.materials.append(obsidian)
    link_to_col(deck, col)

    # Glowing perimeter edge strips (leading lines toward horizon!)
    for side_x in (-11.8, 11.8):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side_x, 0.0, 0.04))
        s = bpy.context.active_object
        s.scale = (0.14, 24.0, 0.06)
        s.data.materials.append(cyan_strip if side_x < 0 else amber_strip)
        link_to_col(s, col)

    # Diagonal rooftop safety rails in foreground
    for ry in (-6.5,):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, ry, 1.1))
        rail = bpy.context.active_object
        rail.scale = (14.0, 0.07, 0.07)
        rail.data.materials.append(metal)
        link_to_col(rail, col)
        for rx in range(-6, 7, 2):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(rx, ry, 0.55))
            post = bpy.context.active_object
            post.scale = (0.06, 0.06, 1.1)
            post.data.materials.append(metal)
            link_to_col(post, col)


def build_skyline(col):
    rng = random.Random(2026)
    mats = [
        mat_skyscraper("Sky_Amber_0", (0.02, 0.025, 0.07), (1.0, 0.68, 0.22), 1.0),
        mat_skyscraper("Sky_Cyan_1", (0.015, 0.022, 0.068), (0.25, 0.78, 1.0), 2.3),
        mat_skyscraper("Sky_Mag_2", (0.028, 0.020, 0.075), (1.0, 0.30, 0.58), 3.7),
    ]

    # Layered crescent of monumental skyscrapers wrapping around the rear horizon
    for i in range(44):
        ang = rng.uniform(-math.pi * 0.42, math.pi * 0.42)
        dist = rng.uniform(22.0, 62.0)
        bx = math.sin(ang) * dist
        by = math.cos(ang) * dist
        # Keep clear central corridor for the golden sunrise disc!
        if abs(bx) < 6.5 and by > 24.0:
            bx += 9.5 if bx >= 0 else -9.5
        bw = rng.uniform(2.8, 6.2)
        bd = rng.uniform(2.8, 6.0)
        bh = rng.uniform(12.0, 48.0) * (0.75 + (dist / 65.0) * 0.7)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(bx, by, bh * 0.5 - 6.0))
        b = bpy.context.active_object
        b.name = f"Tower_{i:02d}"
        b.scale = (bw, bd, bh)
        b.rotation_euler = (0.0, 0.0, rng.uniform(-0.18, 0.18))
        b.data.materials.append(mats[i % len(mats)])
        link_to_col(b, col)

    # Golden sunrise disc glowing warm molten amber low on horizon (never blowing out title!)
    sun_mat = mat_emissive("SunriseDisc", (1.0, 0.42, 0.09), 6.2)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=10.5, location=(0.0, 74.0, 4.0))
    sun = bpy.context.active_object
    sun.name = "Sunrise_Disc"
    sun.data.materials.append(sun_mat)
    link_to_col(sun, col)
    # Rise gently across the film
    sun.location.z = 2.0
    sun.keyframe_insert(data_path="location", index=2, frame=1)
    sun.location.z = 8.2
    sun.keyframe_insert(data_path="location", index=2, frame=TOTAL_FRAMES)


def build_hero_monolith_and_nodes(col):
    amber_core = mat_emissive("CursorAmber", (1.0, 0.62, 0.15), 24.0)
    cyan_node = mat_emissive("NodeCyan", (0.16, 0.80, 1.0), 14.0)
    mag_node = mat_emissive("NodeMagenta", (1.0, 0.22, 0.58), 12.0)
    metal = mat_metal_dark()

    # Hero glowing vertical cursor monolith ("|" motif!) raised cleanly above rooftop
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 4.6))
    cursor = bpy.context.active_object
    cursor.name = "Hero_Cursor_Monolith"
    cursor.scale = (0.26, 0.20, 2.2)
    bev = cursor.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.06
    bev.segments = 3
    cursor.data.materials.append(amber_core)
    link_to_col(cursor, col)

    # Breathe & ignite
    cursor.scale = (0.20, 0.16, 1.8)
    cursor.keyframe_insert(data_path="scale", frame=1)
    cursor.scale = (0.32, 0.24, 2.6)
    cursor.keyframe_insert(data_path="scale", frame=42)
    cursor.scale = (0.25, 0.18, 2.1)
    cursor.keyframe_insert(data_path="scale", frame=TOTAL_FRAMES)

    # Orbiting pivot empty for swirling neural agentic nodes
    pivot = bpy.data.objects.new("Neural_Orbit_Pivot", None)
    pivot.location = (0.0, 0.0, 4.8)
    col.objects.link(pivot)
    pivot.rotation_euler = (0.0, 0.0, 0.0)
    pivot.keyframe_insert(data_path="rotation_euler", index=2, frame=1)
    pivot.rotation_euler = (0.0, 0.0, math.pi * 1.8)
    pivot.keyframe_insert(data_path="rotation_euler", index=2, frame=TOTAL_FRAMES)

    # 17 orbiting geometric crystal nodes (callback to 17+ real-world projects!)
    for i in range(17):
        ang = (2.0 * math.pi * i) / 17.0
        radius = 1.6 + (i % 3) * 1.05 + (i % 2) * 0.40
        z_off = -1.2 + (i / 16.0) * 5.2
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.16 + (i % 3) * 0.06)
        node = bpy.context.active_object
        node.name = f"AgentNode_{i:02d}"
        node.parent = pivot
        node.location = (math.cos(ang) * radius, math.sin(ang) * radius, z_off)
        node.data.materials.append(cyan_node if i % 3 == 0 else (amber_core if i % 3 == 1 else mag_node))
        link_to_col(node, col)

        # Nodes expand outward dramatically from compact core at frame 1 -> bloom at frame 70
        base_loc = Vector(node.location)
        node.location = base_loc * 0.18
        node.scale = (0.01, 0.01, 0.01)
        node.keyframe_insert(data_path="location", frame=1)
        node.keyframe_insert(data_path="scale", frame=1)
        node.location = base_loc * 1.02
        node.scale = (1.0, 1.0, 1.0)
        node.keyframe_insert(data_path="location", frame=68)
        node.keyframe_insert(data_path="scale", frame=68)
        node.location = base_loc * 1.25 + Vector((0, 0, 0.8))
        node.keyframe_insert(data_path="location", frame=TOTAL_FRAMES)

    # 3 sweeping glowing orbital rings (floating CLEANLY above rooftop deck!)
    for r_idx, (rad, tilt, col_mat) in enumerate([
        (2.6, (0.45, 0.35, 0.0), cyan_node),
        (3.4, (-0.52, 0.28, 0.4), amber_core),
        (4.1, (0.28, -0.42, 0.8), mag_node),
    ]):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=rad, minor_radius=0.032, major_segments=72, minor_segments=12,
            location=(0.0, 0.0, 4.8), rotation=tilt
        )
        ring = bpy.context.active_object
        ring.name = f"DAG_Ring_{r_idx}"
        ring.data.materials.append(col_mat)
        link_to_col(ring, col)
        ring.scale = (0.05, 0.05, 0.05)
        ring.keyframe_insert(data_path="scale", frame=1)
        ring.scale = (1.0, 1.0, 1.0)
        ring.keyframe_insert(data_path="scale", frame=62)
        ring.rotation_euler = (tilt[0], tilt[1], tilt[2])
        ring.keyframe_insert(data_path="rotation_euler", frame=1)
        ring.rotation_euler = (tilt[0] + math.pi * 0.5, tilt[1] - math.pi * 0.35, tilt[2] + math.pi * 1.35)
        ring.keyframe_insert(data_path="rotation_euler", frame=TOTAL_FRAMES)

    # Grounded minimalist pedestal base
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=1.25, depth=0.35, location=(0.0, 0.0, 0.175))
    ped = bpy.context.active_object
    ped.name = "Hero_Pedestal"
    ped.data.materials.append(metal)
    link_to_col(ped, col)


def build_3d_title(col):
    title_mat = mat_emissive("TitleWhite", (0.98, 0.99, 1.0), 4.2)
    bpy.ops.object.text_add(location=(0.0, 10.0, 12.8), rotation=(math.pi * 0.5, 0.0, 0.0))
    txt = bpy.context.active_object
    txt.name = "Title_2026_to_2027"
    txt.data.body = "2026."
    txt.data.align_x = "CENTER"
    txt.data.align_y = "CENTER"
    txt.data.size = 2.75
    txt.data.extrude = 0.22
    txt.data.bevel_depth = 0.045
    txt.data.bevel_resolution = 3
    txt.data.materials.append(title_mat)
    link_to_col(txt, col)

    # Emerges majestically high in the indigo sky above the rings
    txt.scale = (0.001, 0.001, 0.001)
    txt.keyframe_insert(data_path="scale", frame=1)
    txt.scale = (0.001, 0.001, 0.001)
    txt.keyframe_insert(data_path="scale", frame=60)
    txt.scale = (1.0, 1.0, 1.0)
    txt.keyframe_insert(data_path="scale", frame=96)
    txt.scale = (1.05, 1.05, 1.05)
    txt.keyframe_insert(data_path="scale", frame=TOTAL_FRAMES)

    # Subtitle cleanly beneath title, still well above the rings
    sub_mat = mat_emissive("SubAmber", (1.0, 0.78, 0.30), 3.4)
    bpy.ops.object.text_add(location=(0.0, 10.0, 10.9), rotation=(math.pi * 0.5, 0.0, 0.0))
    sub = bpy.context.active_object
    sub.name = "Subtitle_1pct"
    sub.data.body = "1% BETTER EVERY DAY -> 2027."
    sub.data.align_x = "CENTER"
    sub.data.align_y = "CENTER"
    sub.data.size = 0.56
    sub.data.extrude = 0.05
    sub.data.materials.append(sub_mat)
    link_to_col(sub, col)

    sub.scale = (0.001, 0.001, 0.001)
    sub.keyframe_insert(data_path="scale", frame=1)
    sub.scale = (0.001, 0.001, 0.001)
    sub.keyframe_insert(data_path="scale", frame=85)
    sub.scale = (1.0, 1.0, 1.0)
    sub.keyframe_insert(data_path="scale", frame=115)


def build_lights(col):
    # Electric blue left rim
    bpy.ops.object.light_add(type="AREA", location=(-9.5, -2.0, 6.5))
    l_blue = bpy.context.active_object
    l_blue.data.color = (0.18, 0.62, 1.0)
    l_blue.data.energy = 1400.0
    l_blue.data.size = 6.0
    l_blue.rotation_euler = (math.radians(65), 0.0, math.radians(-70))
    link_to_col(l_blue, col)

    # Vivid magenta right rim
    bpy.ops.object.light_add(type="AREA", location=(9.5, -1.5, 6.0))
    l_mag = bpy.context.active_object
    l_mag.data.color = (1.0, 0.22, 0.58)
    l_mag.data.energy = 1200.0
    l_mag.data.size = 6.0
    l_mag.rotation_euler = (math.radians(65), 0.0, math.radians(70))
    link_to_col(l_mag, col)

    # Warm molten amber sunrise backlight
    bpy.ops.object.light_add(type="SUN", location=(0.0, 30.0, 10.0))
    l_sun = bpy.context.active_object
    l_sun.data.color = (1.0, 0.68, 0.28)
    l_sun.data.energy = 3.2
    l_sun.rotation_euler = (math.radians(78), 0.0, math.radians(180))
    link_to_col(l_sun, col)


def build_camera(col):
    target = bpy.data.objects.new("Cam_Target", None)
    target.location = (0.0, 0.0, 4.6)
    col.objects.link(target)
    target.location = (0.0, 0.0, 4.4)
    target.keyframe_insert(data_path="location", frame=1)
    target.location = (0.0, 2.0, 6.2)
    target.keyframe_insert(data_path="location", frame=TOTAL_FRAMES)

    bpy.ops.object.camera_add(location=(0.0, -7.8, 3.2))
    cam = bpy.context.active_object
    cam.name = "Hero_Crane_Camera"
    cam.data.lens = 26.0
    cam.data.clip_end = 250.0
    con = cam.constraints.new("TRACK_TO")
    con.target = target
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"
    link_to_col(cam, col)
    bpy.context.scene.camera = cam

    # Sweeping Nolan rising-crane pull-back orbit!
    cam.location = (0.0, -7.2, 3.4)
    cam.keyframe_insert(data_path="location", frame=1)
    cam.location = (-3.4, -12.5, 4.8)
    cam.keyframe_insert(data_path="location", frame=72)
    cam.location = (1.8, -16.8, 6.2)
    cam.keyframe_insert(data_path="location", frame=TOTAL_FRAMES)


def build_dust_particles(col):
    rng = random.Random(77)
    em_gold = mat_emissive("GoldMote", (1.0, 0.78, 0.30), 10.0)
    for i in range(42):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=rng.uniform(0.03, 0.075))
        m = bpy.context.active_object
        m.name = f"Mote_{i:02d}"
        x = rng.uniform(-7.5, 7.5)
        y = rng.uniform(-4.0, 9.0)
        z0 = rng.uniform(0.4, 7.0)
        m.location = (x, y, z0)
        m.data.materials.append(em_gold)
        link_to_col(m, col)
        m.keyframe_insert(data_path="location", frame=1)
        m.location = (x + rng.uniform(-0.8, 0.8), y + rng.uniform(-0.5, 0.5), z0 + rng.uniform(1.8, 4.2))
        m.keyframe_insert(data_path="location", frame=TOTAL_FRAMES)


# ---------------------------------------------------------------------------
# Entry Point
# ---------------------------------------------------------------------------
def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["proof", "render"], default="proof")
    args = parser.parse_args(argv)

    clear_scene()
    scene = bpy.context.scene
    setup_world_and_render(scene)
    setup_compositor(scene)

    col_set = make_collection("01_Set_Rooftop_Skyline")
    col_hero = make_collection("02_Hero_Monolith_Nodes")
    col_title = make_collection("03_Title_Typography")
    col_rig = make_collection("04_Camera_Lights")

    build_rooftop(col_set)
    build_skyline(col_set)
    build_hero_monolith_and_nodes(col_hero)
    build_3d_title(col_title)
    build_lights(col_rig)
    build_camera(col_rig)
    build_dust_particles(col_hero)

    bpy.ops.wm.save_as_mainfile(filepath=str(BLEND_FILE))
    print(f"Saved scene: {BLEND_FILE}", flush=True)

    if args.mode == "proof":
        scene.render.image_settings.file_format = "PNG"
        for pf in (132,):
            scene.frame_set(pf)
            out_p = QC_DIR / f"blender_proof_v2_f{pf:03d}.png"
            scene.render.filepath = str(out_p)
            bpy.ops.render.render(write_still=True)
            print(f"Proof rendered: {out_p}", flush=True)
    else:
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = str(FRAMES_DIR / "frame_")
        bpy.ops.render.render(animation=True)
        print("Full Blender animation render complete!", flush=True)


if __name__ == "__main__":
    main()
