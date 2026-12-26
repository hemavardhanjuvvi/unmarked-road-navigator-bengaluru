"""Collects openly licensed street photos (Panoramax, CC BY-SA 4.0) near the game's streets.
python3 game/tools/fetch_photos.py game/maps/bengaluru-centre.json game/photos
Faces and number plates are blurred by Panoramax. Credit and a link to each original are kept in photos.json."""
import concurrent.futures as cf, io, json, math, os, subprocess, sys
from PIL import Image, ImageOps

MAP, OUT = sys.argv[1:3]
GAP, WIDTH = int(sys.argv[3]) if len(sys.argv) > 3 else 14, 560                                                # keep one photo per direction every GAP metres
data = json.load(open(MAP)); LAT, LON = data['centre']
KX, KY = 111320 * math.cos(math.radians(LAT)), 110574
curl = lambda url: subprocess.run(['curl', '-sSfL', '-m', '60', '--retry', '4', '--retry-all-errors', url], capture_output=True, check=True).stdout
W, H, N = 1650, 1100, 4

def search(c):
    i, j = c; x0, y0 = LON + (-W + i * 2 * W / N) / KX, LAT + (-H + j * 2 * H / N) / KY
    box = f'{x0},{y0},{x0 + 2 * W / N / KX},{y0 + 2 * H / N / KY}'
    return json.loads(curl(f'https://api.panoramax.xyz/api/search?limit=1000&bbox={box}'))['features']

with cf.ThreadPoolExecutor(4) as pool:
    found = {f['id']: f for part in pool.map(search, [(i, j) for i in range(N) for j in range(N)]) for f in part}
streets = [(s['p'][i], s['p'][i + 1]) for s in data['streets'] for i in range(0, len(s['p']), 2)]
kept = []
for f in found.values():
    p = f['properties']; lon, lat = f['geometry']['coordinates']; x, y = (lon - LON) * KX, (lat - LAT) * KY
    if 'view:azimuth' not in p or p.get('license') != 'CC-BY-SA-4.0' or 'openstreetmap.fr' not in f['assets']['sd']['href'] or min(math.hypot(a - x, b - y) for a, b in streets) > 45: continue
    turn = lambda a, b: abs((a - b + 180) % 360 - 180)
    if any(math.hypot(k['x'] - x, k['y'] - y) < GAP and turn(k['to'], p['view:azimuth']) < 60 for k in kept): continue
    kept.append(dict(id=f['id'], x=round(x, 1), y=round(y, 1), to=p['view:azimuth'], by=p['geovisio:producer'], on=p['datetime'][:10], url=f['assets']['sd']['href']))

def get(k):
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(curl(k.pop('url'))))).convert('RGB')
    return ImageOps.fit(im, (WIDTH, WIDTH * 3 // 4), Image.LANCZOS, centering=(0.5, 0.6))

# Sheets of 24 photos that lie close together, so that few files are needed and they load as you drive.
kept.sort(key=lambda k: (round(k['x'] / 300), k['y']))
with cf.ThreadPoolExecutor(3) as pool: pictures = list(pool.map(get, kept))
os.makedirs(OUT, exist_ok=True)
for n in range(0, len(kept), 24):
    sheet = Image.new('RGB', (WIDTH * 4, WIDTH * 3 // 4 * 6))
    for i, im in enumerate(pictures[n:n + 24]):
        sheet.paste(im, (i % 4 * WIDTH, i // 4 * (WIDTH * 3 // 4)))
    sheet.save(os.path.join(OUT, f'sheet{n // 24}.webp'), quality=66)
json.dump(kept, open(os.path.join(OUT, 'photos.json'), 'w'), separators=(',', ':'))
print(len(found), 'found,', len(kept), 'kept')
