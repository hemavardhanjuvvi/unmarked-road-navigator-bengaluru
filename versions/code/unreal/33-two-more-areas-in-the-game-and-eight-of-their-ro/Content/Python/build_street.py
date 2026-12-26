"""Builds roads of the game in Unreal from Source_Assets, which tools/pack_road.py makes.
In the editor: Tools > Execute Python Script, or  -ExecutePythonScript="build_street.py ChurchStreet KRMarket"   (no name: MGRoad; all: every road)
Safe to run again: it replaces what it made before. Pictures and the car are shared by all roads, and made once."""
import json, math, os, re, sys, tempfile, unreal
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import roadfile

SOURCE = os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), 'Source_Assets'); ROOT = '/Game/Bengaluru'
assets, tools, mats = unreal.EditorAssetLibrary, unreal.AssetToolsHelpers.get_asset_tools(), unreal.MaterialEditingLibrary
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem); levels = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
P = unreal.MaterialProperty

LAMPS = {'car_03': (2.2, 2.4, 2.6), 'car_04': (0.5, 0.0, 0.0), 'car_06': (0.05, 0.3, 0.1)}     # headlights, rear light bar, screen
PLASTER, PAVING = 'T_plaster', 'T_paving'     # filled in by shared(): the pictures used by place on the map


def load_files(paths, folder):
    tasks = []
    for p in paths:
        t = unreal.AssetImportTask(); t.filename = p; t.destination_path = folder; t.automated = True; t.replace_existing = True; t.save = False; tasks.append(t)
    tools.import_asset_tasks(tasks)
    return [a for t in tasks for a in t.imported_object_paths]


def textures(docs):
    """Imports the pictures these roads need, and finds the two that are laid by place on the map."""
    global PLASTER, PAVING
    folder = os.path.join(SOURCE, 'textures'); need = sorted({m[k] for d in docs for m in d['materials'] for k in ('map', 'normalMap', 'glowMap') if m[k]})
    new = [f for f in need if not assets.does_asset_exist(f'{ROOT}/Textures/{os.path.splitext(f)[0]}')]
    load_files([os.path.join(folder, f) for f in new], f'{ROOT}/Textures')
    for f in new:
        t = unreal.load_asset(f'{ROOT}/Textures/{os.path.splitext(f)[0]}')
        if t and os.path.splitext(f)[0].endswith('_n'):
            t.set_editor_property('compression_settings', unreal.TextureCompressionSettings.TC_NORMALMAP); t.set_editor_property('srgb', False)
            t.set_editor_property('flip_green_channel', True)              # the browser's bumps point the other way
    small = {os.path.splitext(m[k])[0] for f in ('People', 'Props') for m in roadfile.read(os.path.join(SOURCE, f'{f}.road'))[0]['materials'] for k in ('map', 'normalMap', 'glowMap') if m[k]}
    for path in assets.list_assets(f'{ROOT}/Textures'):          # bumps, people and small things at half size: a smaller first download
        name = path.split('.')[-1]; t = unreal.load_asset(path.split('.')[0]) if name.endswith('_n') or name in small else None
        if isinstance(t, unreal.Texture2D) and t.get_editor_property('max_texture_size') != 512: t.set_editor_property('max_texture_size', 512)
    named = {m['source']: m for d in docs for m in d['materials'] if m['source']}
    PLASTER, PAVING = named.get('plaster.webp'), named.get('paving.webp')


def material(m, home):
    path = f"{home}/Materials/M_{m['name']}"
    if assets.does_asset_exist(path): assets.delete_asset(path)
    a = tools.create_asset(f"M_{m['name']}", f'{home}/Materials', unreal.Material, unreal.MaterialFactoryNew())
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
    if PLASTER and not m['map'] and m['name'].startswith('street') and m['roughness'] > 0.8 and min(m['colour']) == 1:                                                  # weathered concrete over the flat colour, laid by place because there is no unwrapping
        s = node(unreal.MaterialExpressionTextureSample, -900, 200); s.set_editor_property('texture', unreal.load_asset(f"{ROOT}/Textures/{os.path.splitext(PLASTER['map'])[0]}"))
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
    if m.get('gloss'): mats.connect_material_property(base, 'A', P.MP_ROUGHNESS)          # vehicles carry their roughness beside the colour
    else: number(m['roughness'], P.MP_ROUGHNESS, 500, 'Roughness')
    number(m['metalness'], P.MP_METALLIC, 600, 'Metal')
    if m['glow']:                                                          # shop signs and lit windows: "Glow" is 0 by day
        glow = picture(m['glowMap'], 800) if m['glowMap'] else base
        g = node(unreal.MaterialExpressionScalarParameter, -900, 1000); g.set_editor_property('parameter_name', 'Glow'); g.set_editor_property('default_value', 0.0)
        mats.connect_material_property(times(glow, 'RGB', g, '', 900), '', P.MP_EMISSIVE_COLOR)
    if m['name'] == 'car_00':                                              # lacquer over the paint
        a.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_CLEAR_COAT)
        number(1.0, P.MP_CUSTOM_DATA0, 1100, 'Lacquer'); number(0.04, P.MP_CUSTOM_DATA1, 1200, 'LacquerRoughness')
    if m['name'].startswith(('prop_', 'front_')): mats.set_material_usage(a, unreal.MaterialUsage.MATUSAGE_INSTANCED_STATIC_MESHES)          # many copies drawn together
    mats.recompile_material(a)
    return a


def whole(mesh):
    """The importer turns Nanite on; without Nanite (this game, and the browser) Unreal then draws a thinned stand-in, which loses most leaves."""
    n = mesh.get_editor_property('nanite_settings')
    if n.get_editor_property('enabled'):
        before = mesh.get_num_triangles(0); n.set_editor_property('enabled', False); unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem).set_nanite_settings(mesh, n, True)
        unreal.log(f'{mesh.get_name()}: Nanite off, {before} triangles drawn before, {mesh.get_num_triangles(0)} now')
    return mesh


def lighter(mesh):
    """Two simpler versions for when it is small on the screen: the browser is limited by how many triangles it draws."""
    edit = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
    if edit.get_lod_count(mesh) > 1 or mesh.get_num_triangles(0) < 600: return
    steps = []
    for share, size in ((1.0, 1.0), (0.4, 0.22), (0.12, 0.08)):
        one = unreal.StaticMeshReductionSettings(); one.set_editor_property('percent_triangles', share); one.set_editor_property('screen_size', size); steps.append(one)
    how = unreal.StaticMeshReductionOptions(); how.set_editor_property('auto_compute_lod_screen_size', False); how.set_editor_property('reduction_settings', steps); edit.set_lods(mesh, how)
    unreal.log(f'{mesh.get_name()}: triangles near to far {[mesh.get_num_triangles(i) for i in range(edit.get_lod_count(mesh))]}')


def meshes(name, home):
    """Imports one packed file; gives its description and its meshes by name."""
    with tempfile.TemporaryDirectory() as t:
        glb = os.path.join(t, f'{name}.glb'); doc = roadfile.write_glb(os.path.join(SOURCE, f'{name}.road'), glb); load_files([glb], f'{home}/Meshes')
    found = {}
    for p in assets.list_assets(f'{home}/Meshes', recursive=True):
        a = unreal.load_asset(p.split('.')[0])
        if isinstance(a, unreal.StaticMesh) and not any(m['name'] in a.get_name() for m in doc['meshes']): assets.delete_asset(p.split('.')[0]); continue          # left over from an earlier version of this road
        if isinstance(a, unreal.StaticMesh): found[next((m['name'] for m in doc['meshes'] if m['name'] in a.get_name()), a.get_name())] = whole(a)
    made = {m['name']: material(m, home) for m in doc['materials']}; wears = {m['name']: m.get('material', m['name']) for m in doc['meshes']}
    for key, mesh in found.items():
        if wears.get(key) in made: mesh.set_material(0, made[wears[key]])
        else: unreal.log_warning(f'No material for {key}')
    return doc, found


def shared(name):
    """The car and the traffic are made once; other roads take them as they are."""
    home = f'{ROOT}/{name}'; old = [unreal.load_asset(p.split('.')[0]) for p in assets.list_assets(home, recursive=True)] if assets.does_directory_exist(home) else []
    made = {a.get_name(): whole(a) for a in old if isinstance(a, unreal.StaticMesh)} or meshes(name, home)[1]
    if name == 'Traffic':          # not our car, which is always near; nor the people: simplifying turns their colours purple
        for mesh in made.values(): lighter(mesh)
    return made


def empty_level(path):
    if not assets.does_asset_exist(path): levels.new_level(path); return
    levels.load_level(path)                                                # new_level will not replace one, so empty it
    for a in actors.get_all_level_actors(): actors.destroy_actor(a)


SEEN = dict(ac=60, chairs=50, bags=50, planter=60, honda=60, triumph=60, scooter0=60, scooter1=60, scooter2=60, car0=100, car1=100, car2=100, car3=100, box=70, dish=120, tank=300, pole=250)      # metres; the rest 140


# Many copies in one, and without a shadow: in Chrome on Intel graphics the shadows of such copies hung the graphics chip while a road was loading. All else is placed one by one.
ON_WALLS = ('ac', 'dish', 'tank', 'box')


def furnish(name, things):
    """Carts, parked bikes and the like, where tools/export_props.mjs put them."""
    with open(os.path.join(SOURCE, 'places.json')) as f: places = json.load(f)[name]
    for key in sorted({p[0] for p in places}):
        spots = [unreal.Transform(location=unreal.Vector(100 * x, -100 * y, 100 * z), rotation=unreal.Rotator(roll=0, pitch=0, yaw=-math.degrees(h)), scale=unreal.Vector(*(k if isinstance(k, list) else (k, k, k)))) for kind, x, y, z, h, k in places if kind == key]
        for shape in ('planter', 'leaves') if key == 'planter' else (key,):
            mesh = things.get(shape if key.startswith('front_') else f'prop_{shape}')
            if not mesh: unreal.log_warning(f'No shape for {shape}'); continue
            far = 100.0 * (700 if key.startswith('front_') else SEEN.get(key, 140))
            if key in ON_WALLS:
                actor = actors.spawn_actor_from_class(unreal.StreetThings, unreal.Vector(0, 0, 0)); actor.set_actor_label(f'Things_{shape}'); actor.set_folder_path('Things'); actor.fill(mesh, spots, far)
                actor.get_component_by_class(unreal.InstancedStaticMeshComponent).set_editor_property('cast_shadow', False); continue
            for spot in spots:
                actor = actors.spawn_actor_from_object(mesh, spot.translation, spot.rotation.rotator()); actor.set_actor_scale3d(spot.scale3d); actor.set_actor_label(shape); actor.set_folder_path('Things')
                actor.static_mesh_component.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION); actor.static_mesh_component.set_editor_property('ld_max_draw_distance', far)


def build(name, parts, traffic, people, things):
    home, level = f'{ROOT}/Roads/{name}', f'{ROOT}/{name}'; empty_level(level); doc, street = meshes(name, home); x, y, heading = doc['start']
    for key, mesh in street.items():
        mesh.get_editor_property('body_setup').set_editor_property('collision_trace_flag', unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
        actor = actors.spawn_actor_from_object(mesh, unreal.Vector(0, 0, 0)); actor.set_actor_label(key); actor.set_folder_path('Street')
    for key, mesh in parts.items():                                         # on the left of the road, where the drive begins; the game's car gathers these
        actor = actors.spawn_actor_from_object(mesh, unreal.Vector(0, 0, 0)); actor.set_actor_label(key); actor.set_folder_path('Car'); actor.tags = ['Car']; actor.root_component.set_mobility(unreal.ComponentMobility.MOVABLE)
        actor.set_actor_location_and_rotation(unreal.Vector(100 * (x - math.sin(heading) * 1.5), -100 * (y + math.cos(heading) * 1.5), 0), unreal.Rotator(roll=0, pitch=0, yaw=-math.degrees(heading)), False, True)
    for k, (key, mesh) in enumerate(traffic.items()):                        # patterns, out of sight below the ground: the game puts the traffic on the road from them
        actor = actors.spawn_actor_from_object(mesh, unreal.Vector(1200 * k, 0, -5000)); actor.set_actor_label(key); actor.set_folder_path('Traffic'); actor.root_component.set_mobility(unreal.ComponentMobility.MOVABLE)
        actor.tags = ['Traffic', next(q for q in ('auto', 'bike', 'cycle', 'car', 'bus', 'truck') if f'_{q}_' in key)]
    for k, (key, mesh) in enumerate(people.items()):                         # the same for people, cows and dogs: walker_KIND_FIGURE_POSE
        actor = actors.spawn_actor_from_object(mesh, unreal.Vector(300 * (k % 40), 3000 + 300 * (k // 40), -5000)); actor.set_actor_label(key); actor.set_folder_path('People'); actor.root_component.set_mobility(unreal.ComponentMobility.MOVABLE)
        kind, figure, pose = re.search(r'walker_([a-z]+)_(\d+)_(\d+)', key).groups(); actor.tags = ['Walker', f'{kind}_{figure}', pose]
    ground = actors.spawn_actor_from_object(unreal.load_asset('/Engine/BasicShapes/Plane'), unreal.Vector(0, 0, -14)); ground.set_actor_scale3d(unreal.Vector(4000, 4000, 1)); ground.set_actor_label('Ground'); ground.static_mesh_component.set_material(0, unreal.load_asset(f'{ROOT}/Materials/M_paving') or paving())
    furnish(name, things); light(); levels.save_current_level(); assets.save_directory(ROOT); unreal.log(f'{name} is built')


def main():
    names = sys.argv[1:] or ['MGRoad']
    if names == ['all']: names = sorted(f[:-5] for f in os.listdir(SOURCE) if f.endswith('.road') and f not in ('Car.road', 'Traffic.road', 'People.road', 'Props.road', 'Fronts.road'))
    textures([roadfile.read(os.path.join(SOURCE, f'{n}.road'))[0] for n in names + ['People', 'Traffic', 'Props', 'Fronts']]); parts, traffic, people, things = shared('Car'), shared('Traffic'), shared('People'), {**shared('Props'), **shared('Fronts')}
    for n in names: build(n, parts, traffic, people, things)
    unreal.log('All roads are built')


def paving():
    """Paving for the plots between the buildings, laid by place on the map so that it keeps its size on the big plane."""
    path = f'{ROOT}/Materials/M_paving'
    if assets.does_asset_exist(path): assets.delete_asset(path)
    a = tools.create_asset('M_paving', f'{ROOT}/Materials', unreal.Material, unreal.MaterialFactoryNew()); node = lambda kind, x, y: mats.create_material_expression(a, kind, x, y)
    where = node(unreal.MaterialExpressionWorldPosition, -1300, 0); flat = node(unreal.MaterialExpressionComponentMask, -1100, 0); size = node(unreal.MaterialExpressionDivide, -900, 0)
    for k in 'rgba': flat.set_editor_property(k, k in 'rg')
    size.set_editor_property('const_b', 300.0); mats.connect_material_expressions(where, '', flat, ''); mats.connect_material_expressions(flat, '', size, 'A')
    for name, kind, prop in ((PAVING['map'], None, P.MP_BASE_COLOR), (PAVING['normalMap'], unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL, P.MP_NORMAL)):
        t = node(unreal.MaterialExpressionTextureSample, -600, 0 if kind is None else 300); t.set_editor_property('texture', unreal.load_asset(f'{ROOT}/Textures/{os.path.splitext(name)[0]}'))
        if kind: t.set_editor_property('sampler_type', kind)
        mats.connect_material_expressions(size, '', t, 'UVs'); mats.connect_material_property(t, 'RGB', prop)
    rough = node(unreal.MaterialExpressionConstant, -300, 500); rough.set_editor_property('r', 0.95); mats.connect_material_property(rough, '', P.MP_ROUGHNESS)
    mats.recompile_material(a)
    return a


def tune(thing, **values):
    """Sets what this version of the editor knows and says what it does not."""
    for k, v in values.items():
        try: thing.set_editor_property(k, v)
        except Exception as e: unreal.log_warning(f'Light: {k} not set: {e}')


def dome():
    """A photographed sky on a far sphere. The browser draws with Unreal's mobile renderer, which has no volumetric clouds and no live sky light."""
    load_files([os.path.join(SOURCE, 'textures', 'T_sky.jpg')], f'{ROOT}/Textures'); path = f'{ROOT}/Materials/M_sky'
    if assets.does_asset_exist(path): assets.delete_asset(path)
    a = tools.create_asset('M_sky', f'{ROOT}/Materials', unreal.Material, unreal.MaterialFactoryNew()); node = lambda kind, x, y=0: mats.create_material_expression(a, kind, x, y)
    a.set_editor_property('shading_model', unreal.MaterialShadingModel.MSM_UNLIT); a.set_editor_property('two_sided', True)
    where = node(unreal.MaterialExpressionCameraVectorWS, -1100); turn = node(unreal.MaterialExpressionCustom, -850); turn.set_editor_property('output_type', unreal.CustomMaterialOutputType.CMOT_FLOAT2)
    pin = unreal.CustomInput(); pin.set_editor_property('input_name', 'D'); turn.set_editor_property('inputs', [pin]); turn.set_editor_property('code', 'float3 d = -normalize(D); return float2(atan2(d.y, d.x) / 6.2831853 + 0.5, acos(clamp(d.z, -1, 1)) / 3.14159265);')
    mats.connect_material_expressions(where, '', turn, 'D'); s = node(unreal.MaterialExpressionTextureSample, -550); s.set_editor_property('texture', unreal.load_asset(f'{ROOT}/Textures/T_sky')); s.set_editor_property('mip_value_mode', unreal.TextureMipValueMode.TMVM_MIP_LEVEL); s.set_editor_property('const_mip_value', 0)
    mats.connect_material_expressions(turn, '', s, 'UVs'); k = node(unreal.MaterialExpressionScalarParameter, -550, 300); k.set_editor_property('parameter_name', 'Bright'); k.set_editor_property('default_value', 1.25)
    x = node(unreal.MaterialExpressionMultiply, -250); mats.connect_material_expressions(s, 'RGB', x, 'A'); mats.connect_material_expressions(k, '', x, 'B'); mats.connect_material_property(x, '', P.MP_EMISSIVE_COLOR); mats.recompile_material(a)
    ball = actors.spawn_actor_from_object(unreal.load_asset('/Engine/BasicShapes/Sphere'), unreal.Vector(0, 0, 0)); ball.set_actor_scale3d(unreal.Vector(10000, 10000, 10000)); ball.set_actor_label('Sky')          # 5 km away, behind the end of the fog
    c = ball.static_mesh_component; c.set_material(0, a); c.set_editor_property('cast_shadow', False); c.set_collision_enabled(unreal.CollisionEnabled.NO_COLLISION)


def light():
    """A low, warm evening sun through haze, long shadows and strong colours. A fixed camera exposure, so that shade stays readable. For the browser: no Lumen."""
    put = lambda kind, z=1000: actors.spawn_actor_from_class(kind, unreal.Vector(0, 0, z)); four = lambda r, g, b, a=1.0: unreal.Vector4(r, g, b, a)
    sun = put(unreal.DirectionalLight); sun.set_actor_rotation(unreal.Rotator(roll=0, pitch=-24, yaw=-128), False); c = sun.light_component; c.set_mobility(unreal.ComponentMobility.MOVABLE)
    tune(c, intensity=7.5, atmosphere_sun_light=False, use_temperature=True, temperature=4300.0, dynamic_shadow_distance_movable_light=12000.0, dynamic_shadow_cascades=3)
    dome()
    sky = put(unreal.SkyLight).light_component; sky.set_mobility(unreal.ComponentMobility.MOVABLE)
    tune(sky, real_time_capture=False, source_type=unreal.SkyLightSourceType.SLS_CAPTURED_SCENE, sky_distance_threshold=300000.0, intensity=1.45, light_color=unreal.Color(r=226, g=234, b=255, a=255), lower_hemisphere_is_black=False, lower_hemisphere_color=unreal.LinearColor(0.2, 0.15, 0.1, 1))
    tune(put(unreal.ExponentialHeightFog, 0).component, fog_cutoff_distance=400000.0, fog_density=0.018, fog_height_falloff=0.12, enable_volumetric_fog=False, fog_inscattering_luminance=unreal.LinearColor(0.30, 0.25, 0.21, 1), directional_inscattering_luminance=unreal.LinearColor(0.8, 0.46, 0.2, 1), directional_inscattering_exponent=6.0)
    post = put(unreal.PostProcessVolume); post.set_editor_property('unbound', True); s = post.get_editor_property('settings')
    for k, v in dict(auto_exposure_method=unreal.AutoExposureMethod.AEM_MANUAL, auto_exposure_apply_physical_camera_exposure=False, auto_exposure_bias=0.2, bloom_intensity=0.6, vignette_intensity=0.3, motion_blur_amount=0.2, ambient_occlusion_intensity=0.8,
                     color_saturation=four(1.14, 1.14, 1.14), color_contrast=four(1.12, 1.12, 1.12), color_gain=four(1.02, 1.0, 0.98),
                     dynamic_global_illumination_method=unreal.DynamicGlobalIlluminationMethod.NONE, reflection_method=unreal.ReflectionMethod.SCREEN_SPACE).items():
        tune(s, **{f'override_{k}': True, k: v})
    post.set_editor_property('settings', s)


main()
