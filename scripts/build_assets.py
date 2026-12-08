"""
Blender 5.2.2 LTS Asset Pipeline for "Planta Ilustrada" (Two Point Hospital style).
Generates modular architecture, custom SST hero props, and normalizes curated CC0 Kenney assets
into public/models/*.glb ready for meshopt optimization.

Run:
  "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe" -b -P scripts/build_assets.py
"""
import math
import os
from pathlib import Path

import bpy
import mathutils

ROOT = Path(r"E:\JUEGOS ANTIGRAVITY")
CC0_KENNEY = ROOT / "assets-src" / "cc0" / "kenney" / "3d"
OUT_RAW = ROOT / "assets-src" / "build-raw"
OUT_MODELS = ROOT / "public" / "models"

OUT_RAW.mkdir(parents=True, exist_ok=True)
OUT_MODELS.mkdir(parents=True, exist_ok=True)


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c: float) -> float:
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_color: int, alpha: float = 1.0) -> tuple[float, float, float, float]:
    r = ((hex_color >> 16) & 0xFF) / 255.0
    g = ((hex_color >> 8) & 0xFF) / 255.0
    b = (hex_color & 0xFF) / 255.0
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), alpha)


def make_pbr_mat(
    name: str,
    hex_color: int,
    roughness: float = 0.58,
    metallic: float = 0.0,
    emission_hex: int | None = None,
    emission_strength: float = 0.0,
    alpha: float = 1.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new(type="ShaderNodeOutputMaterial")
    bsdf = nodes.new(type="ShaderNodeBsdfPrincipled")
    bsdf.inputs["Base Color"].default_value = hex_rgba(hex_color, alpha)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if alpha < 0.99:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "HASHED"
    if emission_hex is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = hex_rgba(emission_hex, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_box(
    name: str,
    size: tuple[float, float, float],
    center_xyz: tuple[float, float, float],
    mat: bpy.types.Material,
    bevel_width: float = 0.0,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center_xyz)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_width > 0:
        bev = obj.modifiers.new(name="Bevel", type="BEVEL")
        bev.width = bevel_width
        bev.segments = 2
        bev.limit_method = "ANGLE"
    obj.data.materials.append(mat)
    return obj


def add_cyl(
    name: str,
    radius: float,
    depth: float,
    center_xyz: tuple[float, float, float],
    mat: bpy.types.Material,
    vertices: int = 16,
    rot_xyz: tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth, location=center_xyz, rotation=rot_xyz
    )
    obj = bpy.context.active_object
    obj.name = name
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.data.materials.append(mat)
    return obj


def bake_materials_to_vertex_colors(obj: bpy.types.Object) -> None:
    """Merge flat opaque PBR materials into one vertex-color material while preserving special slots (emissive/glass/textured)."""
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh) or len(mesh.materials) <= 1:
        return

    opaque_colors: dict[int, tuple[float, float, float, float]] = {}
    special_mats: dict[int, bpy.types.Material] = {}
    rough_vals: list[float] = []
    metal_vals: list[float] = []

    for idx, mat in enumerate(mesh.materials):
        if mat is None or not mat.use_nodes:
            opaque_colors[idx] = (0.8, 0.8, 0.8, 1.0)
            continue
        nodes = mat.node_tree.nodes
        has_tex = any(n.type == "TEX_IMAGE" for n in nodes)
        bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf is None or has_tex:
            special_mats[idx] = mat
            continue
        em_str = float(bsdf.inputs["Emission Strength"].default_value)
        alpha = float(bsdf.inputs["Alpha"].default_value)
        if em_str > 0.05 or alpha < 0.99:
            special_mats[idx] = mat
            continue
        opaque_colors[idx] = tuple(bsdf.inputs["Base Color"].default_value)
        rough_vals.append(float(bsdf.inputs["Roughness"].default_value))
        metal_vals.append(float(bsdf.inputs["Metallic"].default_value))

    if len(opaque_colors) <= 1:
        return

    if not mesh.color_attributes:
        mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    col_layer = mesh.color_attributes.active_color

    for poly in mesh.polygons:
        rgba = opaque_colors.get(poly.material_index, (1.0, 1.0, 1.0, 1.0))
        for loop_idx in poly.loop_indices:
            col_layer.data[loop_idx].color = rgba

    avg_rough = sum(rough_vals) / len(rough_vals) if rough_vals else 0.56
    avg_metal = sum(metal_vals) / len(metal_vals) if metal_vals else 0.0

    merged_mat = bpy.data.materials.new(name=f"{obj.name}_BakedMat")
    merged_mat.use_nodes = True
    nodes = merged_mat.node_tree.nodes
    links = merged_mat.node_tree.links
    nodes.clear()
    out = nodes.new(type="ShaderNodeOutputMaterial")
    bsdf = nodes.new(type="ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = avg_rough
    bsdf.inputs["Metallic"].default_value = avg_metal
    vcol = nodes.new(type="ShaderNodeVertexColor")
    vcol.layer_name = col_layer.name
    links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    new_slot_by_old: dict[int, int] = {old_idx: 0 for old_idx in opaque_colors}
    new_mats: list[bpy.types.Material] = [merged_mat]
    for old_idx in sorted(special_mats.keys()):
        new_slot_by_old[old_idx] = len(new_mats)
        new_mats.append(special_mats[old_idx])

    old_poly_slots = [poly.material_index for poly in mesh.polygons]
    mesh.materials.clear()
    for m in new_mats:
        mesh.materials.append(m)
    for poly, old_slot in zip(mesh.polygons, old_poly_slots):
        poly.material_index = new_slot_by_old.get(old_slot, 0)


def join_and_export(filename: str, bake_vcols: bool = True) -> None:
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No meshes to export for {filename}")
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.active_object
    bpy.ops.object.convert(target="MESH")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bake_vcols:
        bake_materials_to_vertex_colors(obj)

    out_path = OUT_RAW / filename
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_materials="EXPORT",
        export_yup=True,
    )
    print(f"BUILT: {out_path.name}")


# ---------------------------------------------------------------------------
# 1. Modular Two-Point-Style Walls & Architectural Elements (1m cell footprint)
# ---------------------------------------------------------------------------
ZONE_WALL_PALETTE = {
    "induccion": (0xF2F6FA, 0x0D9488, 0x0F3C68),
    "bodega": (0xEEF2F6, 0xF97316, 0x334155),
    "oficina": (0xF8FAFC, 0x0284C7, 0x0033A0),
    "taller": (0xE5E9F0, 0xEAB308, 0x1E293B),
}


def build_walls() -> None:
    for zone, (upper_hex, wainscot_hex, trim_hex) in ZONE_WALL_PALETTE.items():
        # Full cutaway-top wall (2.55m)
        reset_scene()
        mat_base = make_pbr_mat(f"{zone}_base", 0x334155, roughness=0.72)
        mat_wain = make_pbr_mat(f"{zone}_wain", wainscot_hex, roughness=0.52)
        mat_trim = make_pbr_mat(f"{zone}_trim", trim_hex, roughness=0.45, metallic=0.15)
        mat_upper = make_pbr_mat(f"{zone}_upper", upper_hex, roughness=0.62)
        mat_cap = make_pbr_mat(f"{zone}_cap", 0xFFFFFF, roughness=0.42)

        add_box("Base", (1.0, 1.0, 0.14), (0, 0, 0.07), mat_base)
        add_box("Wainscot", (1.0, 1.0, 0.80), (0, 0, 0.54), mat_wain)
        add_box("Trim", (1.004, 1.004, 0.08), (0, 0, 0.98), mat_trim)
        add_box("Upper", (1.0, 1.0, 1.43), (0, 0, 1.735), mat_upper)
        add_box("TopCap", (1.0, 1.0, 0.10), (0, 0, 2.50), mat_cap, bevel_width=0.018)
        join_and_export(f"wall_full_{zone}.glb")

        # Low cutaway front wall (0.52m)
        reset_scene()
        mat_base = make_pbr_mat(f"{zone}_base_l", 0x334155, roughness=0.72)
        mat_wain = make_pbr_mat(f"{zone}_wain_l", wainscot_hex, roughness=0.52)
        mat_cap = make_pbr_mat(f"{zone}_cap_l", 0xFFFFFF, roughness=0.42)

        add_box("Base", (1.0, 1.0, 0.14), (0, 0, 0.07), mat_base)
        add_box("Wainscot", (1.0, 1.0, 0.30), (0, 0, 0.29), mat_wain)
        add_box("TopCap", (1.0, 1.0, 0.08), (0, 0, 0.48), mat_cap, bevel_width=0.015)
        join_and_export(f"wall_low_{zone}.glb")

    # Window wall (used for exterior-facing / corridor windows)
    for zone, (upper_hex, wainscot_hex, trim_hex) in ZONE_WALL_PALETTE.items():
        reset_scene()
        mat_base = make_pbr_mat(f"{zone}_w_base", 0x334155, roughness=0.72)
        mat_wain = make_pbr_mat(f"{zone}_w_wain", wainscot_hex, roughness=0.52)
        mat_frame = make_pbr_mat(f"{zone}_w_frame", 0x475569, roughness=0.38, metallic=0.35)
        mat_upper = make_pbr_mat(f"{zone}_w_upper", upper_hex, roughness=0.62)
        mat_cap = make_pbr_mat(f"{zone}_w_cap", 0xFFFFFF, roughness=0.42)
        mat_glass = make_pbr_mat(f"{zone}_w_glass", 0x93C5FD, roughness=0.08, alpha=0.32)

        add_box("Base", (1.0, 1.0, 0.14), (0, 0, 0.07), mat_base)
        add_box("Wainscot", (1.0, 1.0, 0.72), (0, 0, 0.50), mat_wain)
        add_box("PostL", (0.14, 1.0, 1.24), (-0.43, 0, 1.48), mat_upper)
        add_box("PostR", (0.14, 1.0, 1.24), (0.43, 0, 1.48), mat_upper)
        add_box("Sill", (0.76, 1.02, 0.06), (0, 0, 0.89), mat_frame)
        add_box("HeaderFrame", (0.76, 1.02, 0.06), (0, 0, 2.07), mat_frame)
        add_box("Pane", (0.72, 0.14, 1.12), (0, 0, 1.48), mat_glass)
        add_box("Header", (1.0, 1.0, 0.35), (0, 0, 2.275), mat_upper)
        add_box("TopCap", (1.0, 1.0, 0.10), (0, 0, 2.50), mat_cap, bevel_width=0.018)
        join_and_export(f"wall_window_{zone}.glb")


# ---------------------------------------------------------------------------
# 2. Floor Tiles (top flush at Y=0 in glTF -> Z=0 in Blender)
# ---------------------------------------------------------------------------
def build_floors() -> None:
    # Checkered office / induction tile (4 quadrants per 1m cell)
    reset_scene()
    m_light = make_pbr_mat("TileLight", 0xF1F5F9, roughness=0.42)
    m_alt = make_pbr_mat("TileAlt", 0xDCE5F0, roughness=0.45)
    m_grout = make_pbr_mat("TileGrout", 0xCBD5E1, roughness=0.75)
    add_box("Sub", (1.0, 1.0, 0.07), (0, 0, -0.045), m_grout)
    for ix, x in enumerate([-0.245, 0.245]):
        for iz, y in enumerate([-0.245, 0.245]):
            mat = m_light if (ix + iz) % 2 == 0 else m_alt
            add_box(f"Quad_{ix}_{iz}", (0.485, 0.485, 0.02), (x, y, -0.01), mat)
    join_and_export("floor_checkered.glb")

    # Polished warehouse concrete
    reset_scene()
    m_conc = make_pbr_mat("Conc", 0xCBD5E1, roughness=0.58)
    m_seam = make_pbr_mat("ConcSeam", 0x94A3B8, roughness=0.75)
    add_box("Base", (1.0, 1.0, 0.06), (0, 0, -0.04), m_seam)
    add_box("Top", (0.96, 0.96, 0.02), (0, 0, -0.01), m_conc, bevel_width=0.006)
    join_and_export("floor_concrete.glb")

    # Workshop epoxy tile
    reset_scene()
    m_epoxy = make_pbr_mat("Epoxy", 0x94A3B8, roughness=0.38)
    m_border = make_pbr_mat("EpoxySeam", 0x64748B, roughness=0.68)
    add_box("Base", (1.0, 1.0, 0.06), (0, 0, -0.04), m_border)
    add_box("Top", (0.95, 0.95, 0.02), (0, 0, -0.01), m_epoxy, bevel_width=0.006)
    join_and_export("floor_epoxy.glb")

    # Outdoor striped lawn (rich vibrant mowed grass stripes like Two Point Hospital yard!)
    for suffix, col in [("light", 0x52B755), ("dark", 0x3D9E42)]:
        reset_scene()
        m_g = make_pbr_mat(f"Grass_{suffix}", col, roughness=0.88)
        add_box("Lawn", (1.0, 1.0, 0.08), (0, 0, -0.04), m_g)
        join_and_export(f"floor_grass_{suffix}.glb")

    # Outdoor concrete walkway
    reset_scene()
    m_walk = make_pbr_mat("Walk", 0xE2DFD7, roughness=0.72)
    m_wedge = make_pbr_mat("WalkEdge", 0xB8B4AC, roughness=0.80)
    add_box("Base", (1.0, 1.0, 0.06), (0, 0, -0.04), m_wedge)
    add_box("Top", (0.96, 0.96, 0.02), (0, 0, -0.01), m_walk, bevel_width=0.008)
    join_and_export("floor_walkway.glb")


# ---------------------------------------------------------------------------
# 3. Custom SST Hero Equipment & Wall Decor
# ---------------------------------------------------------------------------
def build_sst_props() -> None:
    # 3-Tier Industrial Warehouse Rack (1.0 x 1.0 footprint, 2.25m high)
    reset_scene()
    m_steel = make_pbr_mat("RackSteel", 0x1E3A5F, roughness=0.45, metallic=0.55)
    m_beam = make_pbr_mat("RackOrange", 0xF97316, roughness=0.45, metallic=0.25)
    m_wood = make_pbr_mat("RackWood", 0xD9A46B, roughness=0.72)
    m_box1 = make_pbr_mat("BoxKraft", 0xC68B59, roughness=0.78)
    m_box2 = make_pbr_mat("BoxTape", 0xFDE68A, roughness=0.55)
    m_box3 = make_pbr_mat("BoxBlue", 0x38BDF8, roughness=0.60)

    for px in [-0.42, 0.42]:
        for py in [-0.42, 0.42]:
            add_box(f"Post_{px}_{py}", (0.08, 0.08, 2.25), (px, py, 1.125), m_steel, bevel_width=0.008)
    for level_z in [0.22, 1.02, 1.82]:
        add_box(f"BeamF_{level_z}", (0.92, 0.06, 0.07), (0, -0.42, level_z), m_beam)
        add_box(f"BeamB_{level_z}", (0.92, 0.06, 0.07), (0, 0.42, level_z), m_beam)
        add_box(f"BeamL_{level_z}", (0.06, 0.88, 0.07), (-0.42, 0, level_z), m_steel)
        add_box(f"BeamR_{level_z}", (0.06, 0.88, 0.07), (0.42, 0, level_z), m_steel)
        add_box(f"Deck_{level_z}", (0.84, 0.84, 0.04), (0, 0, level_z + 0.025), m_wood)

    # Boxes on shelves
    add_box("Cargo1", (0.34, 0.34, 0.34), (-0.18, -0.14, 0.43), m_box1, bevel_width=0.01)
    add_box("Cargo2", (0.32, 0.36, 0.28), (0.20, 0.10, 0.40), m_box3, bevel_width=0.01)
    add_box("Cargo3", (0.38, 0.34, 0.34), (0.14, -0.05, 1.23), m_box1, bevel_width=0.01)
    add_box("Tape3", (0.39, 0.08, 0.35), (0.14, -0.05, 1.23), m_box2)
    add_box("Cargo4", (0.32, 0.32, 0.30), (-0.20, 0.14, 2.01), m_box1, bevel_width=0.01)
    join_and_export("sst_rack.glb")

    # Fire Extinguisher Cabinet / Mounted Unit (faces +Y in Blender -> +Z in glTF)
    reset_scene()
    m_board = make_pbr_mat("ExtBoard", 0xFFFFFF, roughness=0.45)
    m_red = make_pbr_mat("ExtRed", 0xDC2626, roughness=0.35, metallic=0.20)
    m_dark = make_pbr_mat("ExtDark", 0x1E293B, roughness=0.55, metallic=0.40)
    m_brass = make_pbr_mat("ExtBrass", 0xFACC15, roughness=0.30, metallic=0.80)
    add_box("Backboard", (0.44, 0.06, 0.78), (0, -0.35, 1.15), m_board, bevel_width=0.01)
    add_box("RedFrame", (0.36, 0.07, 0.70), (0, -0.345, 1.15), m_red)
    add_cyl("Tank", 0.11, 0.48, (0, -0.22, 1.04), m_red, vertices=16)
    add_cyl("Valve", 0.035, 0.10, (0, -0.22, 1.32), m_brass, vertices=12)
    add_box("Handle", (0.14, 0.03, 0.04), (0.04, -0.22, 1.36), m_dark)
    add_cyl("Hose", 0.02, 0.38, (-0.11, -0.18, 1.12), m_dark, vertices=10, rot_xyz=(0.1, 0.15, 0))
    join_and_export("sst_extinguisher.glb")

    # 4 Recycling Bins (Res. 2184: White, Black, Green, Red)
    bin_colors = {
        "white": (0xF8FAFC, 0xE2E8F0),
        "black": (0x1E293B, 0x0F172A),
        "green": (0x16A34A, 0x15803D),
        "red": (0xDC2626, 0xB91C1C),
    }
    for name_suffix, (body_hex, lid_hex) in bin_colors.items():
        reset_scene()
        m_body = make_pbr_mat(f"BinBody_{name_suffix}", body_hex, roughness=0.45)
        m_lid = make_pbr_mat(f"BinLid_{name_suffix}", lid_hex, roughness=0.38)
        m_slot = make_pbr_mat("BinSlot", 0x0F172A, roughness=0.80)
        m_badge = make_pbr_mat("BinBadge", 0xFFFFFF if name_suffix != "white" else 0x0F172A, roughness=0.5)
        add_box("Body", (0.48, 0.44, 0.74), (0, 0, 0.37), m_body, bevel_width=0.025)
        add_box("Lid", (0.52, 0.48, 0.10), (0, 0, 0.78), m_lid, bevel_width=0.02)
        add_box("Slot", (0.28, 0.12, 0.05), (0, 0.06, 0.82), m_slot)
        add_box("Label", (0.24, 0.02, 0.24), (0, 0.225, 0.42), m_badge)
        join_and_export(f"sst_bin_{name_suffix}.glb")

    # Tool Pegboard (for Taller)
    reset_scene()
    m_frame = make_pbr_mat("TBFrame", 0x1E293B, roughness=0.5, metallic=0.3)
    m_peg = make_pbr_mat("TBPeg", 0xE2E8F0, roughness=0.6)
    m_tool_red = make_pbr_mat("TBToolRed", 0xEF4444, roughness=0.4)
    m_tool_metal = make_pbr_mat("TBMetal", 0x94A3B8, roughness=0.3, metallic=0.85)
    add_box("Frame", (0.88, 0.08, 0.72), (0, -0.35, 1.35), m_frame, bevel_width=0.01)
    add_box("Board", (0.80, 0.09, 0.64), (0, -0.34, 1.35), m_peg)
    add_box("Wrench", (0.06, 0.04, 0.36), (-0.22, -0.28, 1.36), m_tool_metal)
    add_box("HammerShaft", (0.04, 0.04, 0.32), (0.0, -0.28, 1.32), m_tool_red)
    add_box("HammerHead", (0.16, 0.06, 0.06), (0.0, -0.28, 1.48), m_tool_metal)
    add_box("DriverHandle", (0.05, 0.05, 0.14), (0.22, -0.28, 1.42), m_tool_red)
    add_box("DriverTip", (0.02, 0.02, 0.20), (0.22, -0.28, 1.26), m_tool_metal)
    join_and_export("sst_toolboard.glb")

    # Workshop Machine (Lathe / Compressor Assembly, fits inside 2x1.5m footprint)
    reset_scene()
    m_mach = make_pbr_mat("MachTeal", 0x0F766E, roughness=0.45, metallic=0.25)
    m_base = make_pbr_mat("MachBase", 0x334155, roughness=0.6, metallic=0.4)
    m_steel = make_pbr_mat("MachSteel", 0xCBD5E1, roughness=0.28, metallic=0.85)
    m_yellow = make_pbr_mat("MachGuard", 0xFACC15, roughness=0.4)
    m_red = make_pbr_mat("MachStop", 0xEF4444, roughness=0.35)
    m_beacon = make_pbr_mat("MachBeacon", 0xF59E0B, roughness=0.2, emission_hex=0xF59E0B, emission_strength=1.4)
    add_box("Plinth", (1.72, 1.12, 0.22), (0, 0, 0.11), m_base, bevel_width=0.015)
    add_box("Body", (1.56, 0.96, 0.78), (0, 0, 0.61), m_mach, bevel_width=0.02)
    add_box("Headstock", (0.52, 0.86, 0.46), (-0.48, 0, 1.23), m_mach, bevel_width=0.02)
    add_cyl("Spindle", 0.13, 0.75, (0.08, 0, 1.22), m_steel, vertices=18, rot_xyz=(0, math.pi / 2, 0))
    add_box("GuardRail", (0.85, 0.06, 0.34), (0.12, 0.44, 1.18), m_yellow)
    add_box("ControlBox", (0.28, 0.16, 0.32), (0.64, 0.50, 0.92), m_base)
    add_cyl("EStop", 0.04, 0.05, (0.64, 0.59, 0.96), m_red, vertices=12, rot_xyz=(math.pi / 2, 0, 0))
    add_cyl("Beacon", 0.06, 0.14, (-0.48, 0, 1.53), m_beacon, vertices=14)
    join_and_export("sst_machine.glb")

    # Broken Pallet + Hazard Crate
    reset_scene()
    m_pal = make_pbr_mat("PalletWood", 0xB47B44, roughness=0.80)
    m_red = make_pbr_mat("CrateWarn", 0xEF4444, roughness=0.50)
    for sx in [-0.36, 0.0, 0.36]:
        add_box(f"Runner_{sx}", (0.10, 0.88, 0.08), (sx, 0, 0.04), m_pal)
    for sy in [-0.32, -0.10, 0.12, 0.34]:
        add_box(f"Slat_{sy}", (0.88, 0.15, 0.04), (0, sy, 0.10), m_pal)
    add_box("BrokenCrate", (0.58, 0.58, 0.52), (0.04, -0.04, 0.38), m_pal, bevel_width=0.01)
    add_box("WarnBand", (0.60, 0.60, 0.10), (0.04, -0.04, 0.48), m_red)
    join_and_export("sst_pallet_crate.glb")

    # Yellow A-Frame Wet Floor Sign
    reset_scene()
    m_yel = make_pbr_mat("SignYellow", 0xFACC15, roughness=0.40)
    m_blk = make_pbr_mat("SignBlack", 0x1E293B, roughness=0.60)
    add_box("LegF", (0.34, 0.03, 0.62), (0, 0.10, 0.30), m_yel, bevel_width=0.005)
    bpy.context.active_object.rotation_euler = (0.28, 0, 0)
    add_box("LegB", (0.34, 0.03, 0.62), (0, -0.10, 0.30), m_yel, bevel_width=0.005)
    bpy.context.active_object.rotation_euler = (-0.28, 0, 0)
    add_box("IconF", (0.18, 0.015, 0.18), (0, 0.118, 0.36), m_blk)
    bpy.context.active_object.rotation_euler = (0.28, 0, 0)
    join_and_export("sst_wet_sign.glb")

    # Framed SST Poster & Wall Clock & Emergency Exit Sign & Luminaires
    reset_scene()
    m_frame = make_pbr_mat("PosterFrame", 0x1E293B, roughness=0.45)
    m_paper = make_pbr_mat("PosterPaper", 0xFFFFFF, roughness=0.65)
    m_sura = make_pbr_mat("PosterBlue", 0x0284C7, roughness=0.5)
    m_accent = make_pbr_mat("PosterYellow", 0xFACC15, roughness=0.45)
    add_box("Frame", (0.66, 0.04, 0.84), (0, -0.35, 1.55), m_frame)
    add_box("Paper", (0.58, 0.045, 0.76), (0, -0.345, 1.55), m_paper)
    add_box("Header", (0.50, 0.05, 0.16), (0, -0.34, 1.80), m_sura)
    add_box("Badge", (0.28, 0.05, 0.28), (0, -0.34, 1.48), m_accent)
    join_and_export("prop_poster_sst.glb")

    reset_scene()
    m_rim = make_pbr_mat("ClockRim", 0x334155, roughness=0.4, metallic=0.3)
    m_face = make_pbr_mat("ClockFace", 0xFFFFFF, roughness=0.5)
    m_hand = make_pbr_mat("ClockHand", 0x0F172A, roughness=0.4)
    add_cyl("Rim", 0.22, 0.05, (0, -0.35, 1.75), m_rim, vertices=24, rot_xyz=(math.pi / 2, 0, 0))
    add_cyl("Face", 0.18, 0.055, (0, -0.345, 1.75), m_face, vertices=24, rot_xyz=(math.pi / 2, 0, 0))
    add_box("Hand1", (0.025, 0.06, 0.12), (0, -0.34, 1.80), m_hand)
    add_box("Hand2", (0.10, 0.06, 0.025), (0.04, -0.34, 1.75), m_hand)
    join_and_export("prop_clock.glb")

    reset_scene()
    m_exit_g = make_pbr_mat("ExitGreen", 0x16A34A, roughness=0.3, emission_hex=0x22C55E, emission_strength=1.5)
    m_exit_w = make_pbr_mat("ExitWhite", 0xFFFFFF, roughness=0.3, emission_hex=0xFFFFFF, emission_strength=1.2)
    add_box("Case", (0.58, 0.10, 0.28), (0, -0.30, 2.05), m_exit_g, bevel_width=0.01)
    add_box("Person", (0.18, 0.11, 0.16), (0, -0.295, 2.05), m_exit_w)
    join_and_export("prop_exit_sign.glb")

    for lum_state, lum_hex, lum_str in [("on", 0xFEF9C3, 2.2), ("off", 0x475569, 0.0)]:
        reset_scene()
        m_body = make_pbr_mat("LumBody", 0x334155, roughness=0.4, metallic=0.4)
        m_bulb = make_pbr_mat(f"Lum_{lum_state}", lum_hex, roughness=0.25, emission_hex=lum_hex, emission_strength=lum_str)
        add_box("Housing", (0.70, 0.18, 0.08), (0, 0, 2.35), m_body)
        add_box("Diffuser", (0.62, 0.14, 0.06), (0, 0, 2.31), m_bulb)
        join_and_export(f"prop_luminaire_{lum_state}.glb")

    # Attachable Hard Hat + High-Vis Safety Vest (sized for Kenney mini-character bones in raw scale)
    # Note: mini-character raw scale has head radius ~0.125m, torso height ~0.22m
    reset_scene()
    m_hat = make_pbr_mat("Helmet", 0xFACC15, roughness=0.32)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.142, location=(0, 0, 0.075))
    dome = bpy.context.active_object
    dome.scale = (1.02, 1.08, 0.72)
    bpy.ops.object.transform_apply(scale=True)
    for p in dome.data.polygons:
        p.use_smooth = True
    dome.data.materials.append(m_hat)
    add_cyl("Brim", 0.155, 0.022, (0, 0.035, 0.055), m_hat, vertices=18)
    add_box("Crest", (0.035, 0.18, 0.04), (0, 0, 0.145), m_hat)
    join_and_export("sst_helmet.glb", bake_vcols=False)

    reset_scene()
    m_vest = make_pbr_mat("Vest", 0xF97316, roughness=0.55)
    m_refl = make_pbr_mat("Reflective", 0xE2E8F0, roughness=0.22, metallic=0.65, emission_hex=0xE2E8F0, emission_strength=0.25)
    add_box("TorsoShell", (0.24, 0.16, 0.18), (0, 0, 0.09), m_vest, bevel_width=0.012)
    add_box("StripeLow", (0.248, 0.168, 0.028), (0, 0, 0.045), m_refl)
    add_box("StripeHigh", (0.248, 0.168, 0.024), (0, 0, 0.115), m_refl)
    join_and_export("sst_vest.glb", bake_vcols=False)

    # Clean Perimeter Fence (1m segment)
    reset_scene()
    m_fence = make_pbr_mat("FenceMetal", 0x475569, roughness=0.42, metallic=0.65)
    add_box("PostL", (0.08, 0.08, 1.15), (-0.45, 0, 0.575), m_fence)
    add_box("PostR", (0.08, 0.08, 1.15), (0.45, 0, 0.575), m_fence)
    add_box("RailTop", (1.0, 0.05, 0.06), (0, 0, 1.05), m_fence)
    add_box("RailMid", (1.0, 0.04, 0.05), (0, 0, 0.58), m_fence)
    for px in [-0.28, -0.10, 0.10, 0.28]:
        add_box(f"Bar_{px}", (0.03, 0.03, 0.96), (px, 0, 0.54), m_fence)
    join_and_export("prop_fence.glb")


# ---------------------------------------------------------------------------
# 4. Normalize & Relight Curated Kenney CC0 Props
# ---------------------------------------------------------------------------
KENNEY_PROPS = [
    ("furniture/desk.glb", "prop_desk.glb", 2.0, 0.0),
    ("furniture/chairDesk.glb", "prop_chair.glb", 1.55, 0.0),
    ("furniture/computerScreen.glb", "prop_monitor.glb", 2.0, 0.0),
    ("furniture/pottedPlant.glb", "prop_plant.glb", 2.15, 0.0),
    ("furniture/plantSmall1.glb", "prop_plant_small.glb", 2.0, 0.0),
    ("furniture/bookcaseOpen.glb", "prop_bookcase.glb", 2.1, 0.0),
    ("furniture/benchCushion.glb", "prop_bench.glb", 2.2, 0.0),
    ("furniture/kitchenCoffeeMachine.glb", "prop_coffee_machine.glb", 2.2, 0.0),
    ("furniture/kitchenFridge.glb", "prop_fridge.glb", 1.95, 0.0),
    ("furniture/cardboardBoxClosed.glb", "prop_box.glb", 2.2, 0.0),
    ("factory/conveyor.glb", "prop_conveyor.glb", 1.0, 0.0),
    ("nature/tree_oak.glb", "prop_tree_oak.glb", 2.9, 0.0),
    ("nature/tree_simple.glb", "prop_tree_simple.glb", 2.7, 0.0),
    ("nature/tree_pineRoundA.glb", "prop_bush.glb", 1.8, 0.0),
    ("car/delivery.glb", "prop_truck.glb", 1.35, 0.0),
    ("car/hatchback-sports.glb", "prop_car.glb", 1.25, 0.0),
]


def normalize_kenney_prop(src_rel: str, out_name: str, scale_factor: float, rot_z_deg: float) -> None:
    src_path = CC0_KENNEY / src_rel
    if not src_path.exists():
        raise FileNotFoundError(f"Missing CC0 source: {src_path}")

    reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(src_path))
    bpy.context.view_layer.update()

    # Clean up non-mesh objects and apply scale/rotation
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in list(bpy.context.scene.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # Clear parent hierarchies before applying world offsets/scales
    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    if meshes:
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")

    for m in meshes:
        m.scale = (m.scale.x * scale_factor, m.scale.y * scale_factor, m.scale.z * scale_factor)
        if rot_z_deg != 0:
            m.rotation_euler.z += math.radians(rot_z_deg)
    bpy.context.view_layer.update()

    # Compute world bounding box to ground at Z=0 and center X/Y
    xs, ys, zs = [], [], []
    for m in meshes:
        for corner in m.bound_box:
            wc = m.matrix_world @ mathutils.Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    cx = 0.5 * (min(xs) + max(xs))
    cy = 0.5 * (min(ys) + max(ys))
    min_z = min(zs)

    for m in meshes:
        m.location.x -= cx
        m.location.y -= cy
        m.location.z -= min_z

    # Convert flat unlit / overly rough materials into lively satin PBR
    for mat in bpy.data.materials:
        if mat.use_nodes:
            for node in mat.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED":
                    lname = mat.name.lower()
                    if "nature/" in src_rel:
                        if any(k in lname for k in ("wood", "bark", "trunk")):
                            node.inputs["Base Color"].default_value = (0.30, 0.16, 0.08, 1.0)
                        else:
                            node.inputs["Base Color"].default_value = (
                                (0.16, 0.60, 0.20, 1.0) if "oak" in src_rel else (0.10, 0.48, 0.16, 1.0)
                            )
                    if "glass" in lname:
                        node.inputs["Roughness"].default_value = 0.12
                    elif "metal" in lname:
                        node.inputs["Metallic"].default_value = 0.55
                        node.inputs["Roughness"].default_value = 0.36
                    elif "leaf" in lname or "plant" in lname:
                        node.inputs["Roughness"].default_value = 0.72
                    else:
                        node.inputs["Roughness"].default_value = 0.56

    bpy.ops.file.pack_all()
    join_and_export(out_name, bake_vcols=True)


def build_held_tools() -> None:
    """Builds 6 lightweight 1-draw-call held tool GLBs clearly visible in 3/4 view."""
    # 1. Mop (Trapeador: empuñadura en 0,0,0 -> mango madera oscuro -> mopa azul/amarilla en la punta +Z)
    reset_scene()
    m_stick = make_pbr_mat("MopStick", 0x7C2D12, roughness=0.52)
    m_clamp = make_pbr_mat("MopClamp", 0x0033A0, roughness=0.40)
    m_head = make_pbr_mat("MopHead", 0x0EA5E9, roughness=0.68)
    m_band = make_pbr_mat("MopBand", 0xFACC15, roughness=0.45)
    add_cyl("Handle", 0.025, 0.72, (0, 0, 0.26), m_stick, vertices=10)
    add_box("Clamp", (0.24, 0.07, 0.05), (0, 0, 0.60), m_clamp, bevel_width=0.008)
    add_box("Band", (0.26, 0.09, 0.04), (0, 0, 0.63), m_band)
    add_box("Strings", (0.28, 0.14, 0.11), (0, 0, 0.68), m_head, bevel_width=0.015)
    join_and_export("tool_mop.glb")

    # 2. Spill Kit (Kit Antiderrames)
    reset_scene()
    m_bag = make_pbr_mat("SpillBag", 0xF59E0B, roughness=0.52)
    m_stripe = make_pbr_mat("SpillStripe", 0x1E293B, roughness=0.6)
    add_box("Pouch", (0.19, 0.12, 0.22), (0, 0, 0.08), m_bag, bevel_width=0.015)
    add_box("Band", (0.20, 0.13, 0.045), (0, 0, 0.10), m_stripe)
    join_and_export("tool_spill_kit.glb")

    # 3. Handheld Wet Floor Sign (Señal Piso Mojado)
    reset_scene()
    m_yel = make_pbr_mat("HandSignYel", 0xFACC15, roughness=0.40)
    m_blk = make_pbr_mat("HandSignBlk", 0x1E293B, roughness=0.60)
    add_box("Board", (0.21, 0.04, 0.30), (0, 0, 0.10), m_yel, bevel_width=0.006)
    add_box("Warn", (0.10, 0.048, 0.10), (0, 0, 0.12), m_blk)
    join_and_export("tool_wet_sign.glb")

    # 4. Yellow 5S Tape Roll (Cinta 5S)
    reset_scene()
    m_tape = make_pbr_mat("TapeYel", 0xEAB308, roughness=0.38)
    m_core = make_pbr_mat("TapeCore", 0x1E293B, roughness=0.55)
    add_cyl("Roll", 0.105, 0.075, (0, 0, 0.04), m_tape, vertices=18, rot_xyz=(math.pi / 2, 0, 0))
    add_cyl("Core", 0.055, 0.082, (0, 0, 0.04), m_core, vertices=14, rot_xyz=(math.pi / 2, 0, 0))
    join_and_export("tool_yellow_tape.glb")

    # 5. Cable Cover Segment (Canaleta)
    reset_scene()
    m_cov = make_pbr_mat("CovOrange", 0xFB923C, roughness=0.45)
    m_base = make_pbr_mat("CovDark", 0x1E293B, roughness=0.6)
    add_box("Body", (0.20, 0.26, 0.055), (0, 0, 0.03), m_cov, bevel_width=0.008)
    add_box("Rib", (0.08, 0.27, 0.062), (0, 0, 0.033), m_base)
    join_and_export("tool_cable_cover.glb")

    # 6. Report Tablet (Tableta de Reporte)
    reset_scene()
    m_frame = make_pbr_mat("TabFrame", 0x1E293B, roughness=0.35, metallic=0.3)
    m_scr = make_pbr_mat("TabScreen", 0x34D399, roughness=0.25, emission_hex=0x10B981, emission_strength=0.6)
    add_box("Case", (0.22, 0.025, 0.28), (0, 0, 0.10), m_frame, bevel_width=0.006)
    add_box("Screen", (0.18, 0.03, 0.23), (0, 0, 0.10), m_scr)
    join_and_export("tool_report_tablet.glb")


def main() -> None:
    build_walls()
    build_floors()
    build_sst_props()
    build_held_tools()
    for src_rel, out_name, scale_f, rot_z in KENNEY_PROPS:
        normalize_kenney_prop(src_rel, out_name, scale_f, rot_z)
    print("ALL_BLENDER_BUILDS_OK")


if __name__ == "__main__":
    main()
