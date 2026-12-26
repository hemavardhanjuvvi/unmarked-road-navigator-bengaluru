"""Builds MG Road and the car in Unreal from the files that tools/export_street.mjs makes.
In the editor: Tools > Execute Python Script, or  py build_street.py "C:/path/to/export"
Safe to run again: it replaces what it made before."""
import json, os, sys, unreal

SOURCE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(unreal.Paths.project_dir(), 'Source_Assets')
ROOT = '/Game/Bengaluru'; LEVEL = f'{ROOT}/MGRoad'
assets, tools, mats = unreal.EditorAssetLibrary, unreal.AssetToolsHelpers.get_asset_tools(), unreal.MaterialEditingLibrary
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem); levels = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
doc = json.load(open(os.path.join(SOURCE, 'materials.json')))
P = unreal.MaterialProperty

LAMPS = {'car_03': (2.2, 2.4, 2.6), 'car_04': (1.6, 0.03, 0.02), 'car_06': (0.05, 0.3, 0.1)}     # headlights, rear light bar, screen
BARE = ('street_03', 'street_04', 'street_13', 'street_23')                                    # one flat colour each: roofs, metro, kerbs


def load_files(paths, folder):
    tasks = []
    for p in paths:
        t = unreal.AssetImportTask(); t.filename = p; t.destination_path = folder; t.automated = True; t.replace_existing = True; t.save = False; tasks.append(t)
    tools.import_asset_tasks(tasks)
    return [a for t in tasks for a in t.imported_object_paths]


def textures():
    folder = os.path.join(SOURCE, 'textures'); load_files([os.path.join(folder, f) for f in sorted(os.listdir(folder))], f'{ROOT}/Textures')
    for f in os.listdir(folder):
        t = unreal.load_asset(f'{ROOT}/Textures/{os.path.splitext(f)[0]}')
        if t and 'normalMap' in f:
            t.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_NORMALMAP); t.set_editor_property('srgb', False)
            t.set_editor_property('flip_green_channel', True)              # the browser's bumps point the other way


def material(m):
    path = f"{ROOT}/Materials/M_{m['name']}"
    if assets.does_asset_exist(path): assets.delete_asset(path)
    a = tools.create_asset(f"M_{m['name']}", f'{ROOT}/Materials', unreal.Material, unreal.MaterialFactoryNew())
    node = lambda kind, x, y: mats.create_material_expression(a, kind, x, y)
    a.set_editor_property('two_sided', bool(m['twoSided']))

    def picture(file, y, kind=None):
        s = node(unreal.MaterialExpressionTextureSample, -900, y); s.set_editor_property('texture', unreal.load_asset(f'{ROOT}/Textures/{os.path.splitext(file)[0]}'))
        if kind: s.set_editor_property('sampler_type', kind)
        if m.get('repeat') and m['repeat'] != [1, 1]:
            c = node(unreal.MaterialExpressionTextureCoordinate, -1150, y); c.set_editor_property('u_tiling', m['repeat'][0]); c.set_editor_property('v_tiling', m['repeat'][1])
            mats.connect_material_expressions(c, '', s, 'UVs')
        return s

    def times(p, po, q, qo, y):
        x = node(unreal.MaterialExpressionMultiply, -500, y); mats.connect_material_expressions(p, po, x, 'A'); mats.connect_material_expressions(q, qo, x, 'B'); return x

    def number(v, prop, y, name):
        n = node(unreal.MaterialExpressionScalarParameter, -500, y); n.set_editor_property('parameter_name', name); n.set_editor_property('default_value', v)
        mats.connect_material_property(n, '', prop); return n

    paint = node(unreal.MaterialExpressionVertexColor, -900, -200)
    tint = node(unreal.MaterialExpressionVectorParameter, -900, -400); tint.set_editor_property('parameter_name', 'Tint'); tint.set_editor_property('default_value', unreal.LinearColor(*m['colour'], 1))
    colour = times(paint, '', tint, '', -300); base = None
    if m['map']:
        base = picture(m['map'], 0); colour = times(colour, '', base, 'RGB', -150)
        if m['cutout']:
            a.set_editor_property('blend_mode', unreal.BlendMode.BLEND_MASKED); a.set_editor_property('opacity_mask_clip_value', m['cutout']); mats.connect_material_property(base, 'A', P.MP_OPACITY_MASK)
    if m['name'] in BARE:                                                  # weathered concrete over the flat colour, laid by place because there is no unwrapping
        s = node(unreal.MaterialExpressionTextureSample, -900, 200); s.set_editor_property('texture', unreal.load_asset(f'{ROOT}/Textures/street_08_map'))
        w = node(unreal.MaterialExpressionWorldPosition, -1700, 200); d = node(unreal.MaterialExpressionDivide, -1550, 200); d.set_editor_property('const_b', 350.0); mats.connect_material_expressions(w, '', d, 'A')
        def one(axis, y):
            k = node(unreal.MaterialExpressionComponentMask, -1400, y)
            for q in 'rgba': k.set_editor_property(q, q == axis)
            mats.connect_material_expressions(d, '', k, ''); return k
        def plus(a_, b_, y): q = node(unreal.MaterialExpressionAdd, -1250, y); mats.connect_material_expressions(a_, '', q, 'A'); mats.connect_material_expressions(b_, '', q, 'B'); return q
        y_ = one('g', 300); uv = node(unreal.MaterialExpressionAppendVector, -1100, 200); mats.connect_material_expressions(plus(one('r', 200), y_, 200), '', uv, 'A'); mats.connect_material_expressions(plus(y_, one('b', 400), 350), '', uv, 'B')
        mats.connect_material_expressions(uv, '', s, 'UVs'); colour = times(colour, '', s, 'RGB', 100)
    mats.connect_material_property(colour, '', P.MP_BASE_COLOR)
    if m['name'] in LAMPS:
        lamp = node(unreal.MaterialExpressionConstant3Vector, -500, 1300); lamp.set_editor_property('constant', unreal.LinearColor(*LAMPS[m['name']], 1)); mats.connect_material_property(lamp, '', P.MP_EMISSIVE_COLOR)
    if m['normalMap']: mats.connect_material_property(picture(m['normalMap'], 300, unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL), 'RGB', P.MP_NORMAL)
    number(m['roughness'], P.MP_ROUGHNESS, 500, 'Roughness'); number(m['metalness'], P.MP_METALLIC, 600, 'Metal')
    if m['glow']:                                                          # shop signs and lit windows: "Glow" is 0 by day
        glow = picture(m['glowMap'], 800) if m['glowMap'] else base
        g = node(unreal.MaterialExpressionScalarParameter, -900, 1000); g.set_editor_property('parameter_name', 'Glow'); g.set_editor_property('default_value', 0.0)
        mats.connect_material_property(times(glow, 'RGB', g, '', 900), '', P.MP_EMISSIVE_COLOR)
    if m['name'] == 'car_00':                                              # lacquer over the paint
        a.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_CLEAR_COAT)
        number(1.0, P.MP_CUSTOM_DATA0, 1100, 'Lacquer'); number(0.04, P.MP_CUSTOM_DATA1, 1200, 'LacquerRoughness')
    mats.recompile_material(a)
    return a


def meshes(kind):
    folder = f'{ROOT}/Meshes/{kind}'; load_files([os.path.join(SOURCE, f'{kind}.glb')], folder)
    found = {}
    for p in assets.list_assets(folder, recursive=True):
        a = unreal.load_asset(p.split('.')[0])
        if isinstance(a, unreal.StaticMesh): found[a.get_name()] = a
    return found


def main():
    if assets.does_asset_exist(LEVEL):                                     # new_level will not replace one, so empty it
        levels.load_level(LEVEL)
        for a in actors.get_all_level_actors(): actors.destroy_actor(a)
    else: levels.new_level(LEVEL)
    textures(); made = {m['name']: material(m) for m in doc['materials']}
    for kind in ('street', 'car'):
        for name, mesh in meshes(kind).items():
            key = next((k for k in made if k in name), None)
            if not key: unreal.log_warning(f'No material for {name}'); continue
            mesh.set_material(0, made[key])
            if kind == 'street':
                mesh.get_editor_property('body_setup').set_editor_property('collision_trace_flag', unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
            actor = actors.spawn_actor_from_object(mesh, unreal.Vector(0, 0, 0)); actor.set_actor_label(name); actor.set_folder_path(kind.title())
            if kind == 'car': actor.root_component.set_mobility(unreal.ComponentMobility.MOVABLE); actor.tags = ['Car']; actor.set_actor_location_and_rotation(unreal.Vector(0, -2070, 0), unreal.Rotator(roll=0, pitch=0, yaw=-165), False, True)      # on MG Road; the game's car gathers these
    ground = actors.spawn_actor_from_object(unreal.load_asset('/Engine/BasicShapes/Plane'), unreal.Vector(0, 0, -14)); ground.set_actor_scale3d(unreal.Vector(4000, 4000, 1)); ground.set_actor_label('Ground'); ground.static_mesh_component.set_material(0, paving())
    light()
    levels.save_current_level(); assets.save_directory(ROOT)
    unreal.log('MG Road is built')


def paving():
    """Paving for the plots between the buildings, laid by place on the map so that it keeps its size on the big plane."""
    path = f'{ROOT}/Materials/M_paving'
    if assets.does_asset_exist(path): assets.delete_asset(path)
    a = tools.create_asset('M_paving', f'{ROOT}/Materials', unreal.Material, unreal.MaterialFactoryNew()); node = lambda kind, x, y: mats.create_material_expression(a, kind, x, y)
    where = node(unreal.MaterialExpressionWorldPosition, -1300, 0); flat = node(unreal.MaterialExpressionComponentMask, -1100, 0); size = node(unreal.MaterialExpressionDivide, -900, 0)
    for k in 'rgba': flat.set_editor_property(k, k in 'rg')
    size.set_editor_property('const_b', 300.0); mats.connect_material_expressions(where, '', flat, ''); mats.connect_material_expressions(flat, '', size, 'A')
    for name, kind, prop in (('street_02_map', None, P.MP_BASE_COLOR), ('street_02_normalMap', unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL, P.MP_NORMAL)):
        t = node(unreal.MaterialExpressionTextureSample, -600, 0 if kind is None else 300); t.set_editor_property('texture', unreal.load_asset(f'{ROOT}/Textures/{name}'))
        if kind: t.set_editor_property('sampler_type', kind)
        mats.connect_material_expressions(size, '', t, 'UVs'); mats.connect_material_property(t, 'RGB', prop)
    rough = node(unreal.MaterialExpressionConstant, -300, 500); rough.set_editor_property('r', 0.95); mats.connect_material_property(rough, '', P.MP_ROUGHNESS)
    mats.recompile_material(a)
    return a


def light():
    """Clear afternoon sun and a bright sky, with a fixed camera exposure so that shade stays readable. For the browser: no Lumen."""
    put = lambda kind, z=1000: actors.spawn_actor_from_class(kind, unreal.Vector(0, 0, z))
    sun = put(unreal.DirectionalLight); sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=-43, yaw=-128), False); c = sun.light_component; c.set_mobility(unreal.ComponentMobility.MOVABLE)
    for k, v in dict(intensity=6.0, atmosphere_sun_light=True, use_temperature=True, temperature=5900.0, dynamic_shadow_distance_movable_light=12000.0, dynamic_shadow_cascades=3).items(): c.set_editor_property(k, v)
    put(unreal.SkyAtmosphere); put(unreal.VolumetricCloud)
    sky = put(unreal.SkyLight).light_component; sky.set_mobility(unreal.ComponentMobility.MOVABLE)
    for k, v in dict(real_time_capture=True, intensity=1.8, light_color=unreal.Color(r=255, g=238, b=216, a=255), lower_hemisphere_is_black=False, lower_hemisphere_color=unreal.LinearColor(0.16, 0.14, 0.12, 1)).items(): sky.set_editor_property(k, v)
    fog = put(unreal.ExponentialHeightFog, 0).component; fog.set_editor_property('fog_density', 0.02); fog.set_editor_property('enable_volumetric_fog', False)
    post = put(unreal.PostProcessVolume); post.set_editor_property('unbound', True); s = post.get_editor_property('settings')
    for k, v in dict(auto_exposure_method=unreal.AutoExposureMethod.AEM_MANUAL, auto_exposure_apply_physical_camera_exposure=False, auto_exposure_bias=0.3, bloom_intensity=0.4, vignette_intensity=0.25, motion_blur_amount=0.2, ambient_occlusion_intensity=0.7,
                     dynamic_global_illumination_method=unreal.DynamicGlobalIlluminationMethod.NONE, reflection_method=unreal.ReflectionMethod.SCREEN_SPACE).items():
        s.set_editor_property(f'override_{k}', True); s.set_editor_property(k, v)
    post.set_editor_property('settings', s)


main()
