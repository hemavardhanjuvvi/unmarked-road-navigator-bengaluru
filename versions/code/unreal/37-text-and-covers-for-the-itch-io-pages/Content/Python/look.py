"""Takes three pictures of a road, named in the environment variable ROAD (else MGRoad), with a scene capture and closes the editor. Run with -ExecCmds, not -ExecutePythonScript (that one closes too early)."""
import os, time, unreal

ROAD = os.environ.get('ROAD', 'MGRoad'); LEVEL = f'/Game/Bengaluru/{ROAD}'
OUT = os.path.abspath(os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), '..', 'unreal_export')).replace(os.sep, '/')
SHORT = ROAD != 'MGRoad'             # the other roads: from behind the car and from above only
WAIT, SETTLE = 100 if SHORT else 150, 12                 # seconds for shaders and textures, then seconds for light to settle at each camera
try: unreal.get_default_object(unreal.EditorPerformanceSettings).set_editor_property('throttle_cpu_when_not_foreground', False)
except Exception as e: unreal.log_warning(f'throttle setting: {e}')

unreal.get_editor_subsystem(unreal.LevelEditorSubsystem).load_level(LEVEL)
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
unreal.SystemLibrary.execute_console_command(world, 'r.Streaming.PoolSize 0')
for path in unreal.EditorAssetLibrary.list_assets('/Game/Bengaluru/Textures'):          # streaming ignores a scene capture and leaves the road blurred: keep every picture at full size
    picture = unreal.load_asset(path)
    if isinstance(picture, unreal.Texture2D): picture.set_force_mip_levels_to_be_resident(3600.0)


def bounds(folder):
    lo, hi = [1e18] * 3, [-1e18] * 3
    for a in actors.get_all_level_actors():
        if str(a.get_folder_path()) != folder: continue
        o, e = a.get_actor_bounds(False)
        unreal.log(f'LOOK {folder} {a.get_actor_label()} centre=({o.x:.0f},{o.y:.0f},{o.z:.0f}) half=({e.x:.0f},{e.y:.0f},{e.z:.0f})')
        for i, (c, h) in enumerate(((o.x, e.x), (o.y, e.y), (o.z, e.z))): lo[i] = min(lo[i], c - h); hi[i] = max(hi[i], c + h)
    unreal.log(f'LOOK {folder} BOX {[round(v) for v in lo]} {[round(v) for v in hi]}')
    return lo, hi


slo, shi = bounds('Street'); clo, chi = bounds('Car')
V = unreal.Vector
body = next(a for a in actors.get_all_level_actors() if str(a.get_folder_path()) == 'Car')
base, ahead, right = body.get_actor_location(), body.get_actor_forward_vector(), body.get_actor_right_vector()
unreal.log(f'LOOK car at {base} heading {body.get_actor_rotation().yaw:.0f}')
up = lambda z: V(0, 0, z)
VIEWS = [
    ('sky_live', base - ahead * 650 + up(220), base + ahead * 1500 + up(100)),        # test picture: the level's own real-time sky light
    ('look1', base - ahead * 650 + up(220), base + ahead * 1500 + up(100)),
    ('look2', base + ahead * 480 + right * 360 + up(160), base + up(75)),
    ('look3', base - ahead * 3500 + up(4000), base + ahead * 2500),
]

if SHORT: VIEWS = [v for v in VIEWS if v[0] in ('look1', 'look3')]

# Render targets default to linear output, which looks crushed and orange when saved as a PNG: ask for a normal screen gamma.
target = unreal.RenderingLibrary.create_render_target2d(world, 1600, 900, unreal.TextureRenderTargetFormat.RTF_RGBA8)
target.set_editor_property('target_gamma', 2.2)
eye = actors.spawn_actor_from_class(unreal.SceneCapture2D, V(0, 0, 0))
cap = eye.capture_component2d
for k, v in dict(texture_target=target, capture_source=unreal.SceneCaptureSource.SCS_FINAL_COLOR_LDR, capture_every_frame=False,
                 capture_on_movement=False, always_persist_rendering_state=True, fov_angle=75.0).items():
    cap.set_editor_property(k, v)
state = dict(i=-1, t=time.time(), n=0)


def aim(i):
    _, at, to = VIEWS[i]
    eye.set_actor_location_and_rotation(at, unreal.MathLibrary.find_look_at_rotation(at, to), False, True)
    unreal.log(f'LOOK {VIEWS[i][0]} from ({at.x:.0f},{at.y:.0f},{at.z:.0f}) to ({to.x:.0f},{to.y:.0f},{to.z:.0f})')


def freeze_sky():
    """Swaps the real-time sky light for a single capture, in this session only (the level is not saved)."""
    for a in actors.get_all_level_actors():
        if isinstance(a, unreal.SkyLight):
            c = a.light_component; c.set_editor_property('real_time_capture', False); c.recapture_sky()
            unreal.log(f"LOOK sky light {a.get_actor_label()} intensity {c.get_editor_property('intensity')} source {c.get_editor_property('source_type')}")


def tick(dt):
    try:
        gone = time.time() - state['t']
        if state['i'] < 0:
            if state['n'] == 0: aim(0)
            state['n'] += 1
            if state['n'] % 20 == 1: cap.capture_scene()       # asks for the shaders and textures it will need
            if gone > WAIT:
                if SHORT: freeze_sky()
                state.update(i=0, t=time.time(), n=0)
            return
        cap.capture_scene(); state['n'] += 1
        if gone > SETTLE and state['n'] > 60:
            name = VIEWS[state['i']][0]
            unreal.RenderingLibrary.export_render_target(world, target, OUT, f'{ROAD}_{name}.png')
            unreal.log(f"LOOK saved {name} after {state['n']} frames")
            state.update(i=state['i'] + 1, t=time.time(), n=0)
            if state['i'] >= len(VIEWS): finish()
            else:
                if state['i'] == 1 and not SHORT: freeze_sky()
                aim(state['i'])
    except Exception as e:
        unreal.log_error(f'LOOK failed: {e}'); finish()


def finish():
    unreal.unregister_slate_post_tick_callback(handle)
    actors.destroy_actor(eye)
    unreal.log('LOOK done'); unreal.SystemLibrary.quit_editor()


handle = unreal.register_slate_post_tick_callback(tick)
