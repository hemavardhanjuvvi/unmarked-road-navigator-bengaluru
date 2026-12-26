"""Makes the exported pictures small enough to copy: python3 shrink.py DIR. Pictures are named by content, so roads share them; opaque ones become JPEG."""
import hashlib, json, pathlib, sys
from PIL import Image
d = pathlib.Path(sys.argv[1]); doc = json.loads((d / 'materials.json').read_text()); seen = {}
for m in doc['materials']:
    for k in ('map', 'normalMap', 'glowMap'):
        if not m[k]: continue
        p = d / 'textures' / m[k]
        h = hashlib.sha1(p.read_bytes()).hexdigest() + k
        if h not in seen:
            im = Image.open(p); clear = im.mode == 'RGBA' and im.getextrema()[3][0] < 250
            q = d / 'textures' / f"T_{h[:10]}{'_n' if k == 'normalMap' else ''}{'.png' if clear else '.jpg'}"
            if clear: im.save(q)
            else: im.convert('RGB').save(q, quality=94, subsampling=0)
            seen[h] = q.name
        m[k] = seen[h]
for p in (d / 'textures').iterdir():
    if p.name not in seen.values(): p.unlink()
(d / 'materials.json').write_text(json.dumps(doc, indent=1))
