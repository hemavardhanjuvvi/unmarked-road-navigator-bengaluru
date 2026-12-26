"""Train the path predictor and test it on traffic it has never seen.

python train.py EXAMPLES_DIR OUT_DIR [athens] [chennai] [surat]

Trains on the places named, or on all three, and tests on all three. Athens is tested
on another day and Chennai on the next quarter of an hour. Surat is one 20 minute
recording: the first part trains, the last five and a half minutes test. In each, a
part that is in neither picks the stopping point.
"""
import json
import sys
from pathlib import Path

import jax
import jax.numpy as jnp
import numpy as np
import optax

STEP, FUTURE, MODES = 0.3, 15, 5
SHAPES = {"n1": (9, 32), "n2": (32, 32), "t1": (48, 96), "t2": (96, 96), "out": (96, MODES * FUTURE * 2 + MODES)}
KIND = ["motorbike", "car", "bus", "truck", "auto-rickshaw"]


def init(key):
    out = {}
    for name, (i, o) in SHAPES.items():
        key, k = jax.random.split(key)
        scale = np.sqrt(2 / i) if name != "out" else 0.01
        out[name] = {"w": jax.random.normal(k, (i, o)) * scale, "b": jnp.zeros(o)}
    # Start the five guesses apart, so that each finds its own kind of motion.
    t = jnp.arange(1, FUTURE + 1) / FUTURE
    start = jnp.array([[0, 0], [-6, 0], [6, 0], [0, 3], [0, -3]], float)
    offs = (start[:, None] * t[None, :, None] ** 2).reshape(-1)
    out["out"]["b"] = jnp.concatenate([offs, jnp.zeros(MODES)])
    return out


def net(p, past, nb, mask, cls):
    d = lambda n, x: x @ p[n]["w"] + p[n]["b"]
    hot = jax.nn.one_hot(cls, len(KIND))
    x = jnp.concatenate([nb[..., :2] / 10, nb[..., 2:4] / 5, jax.nn.one_hot(nb[..., 4].astype(int), len(KIND))], -1)
    h = jax.nn.relu(d("n2", jax.nn.relu(d("n1", x))))
    pool = jnp.max(jnp.where(mask[..., None], h, 0), 1)     # h >= 0, so this equals the max over real neighbours
    last = past[:, -1]
    own = jnp.concatenate([past.reshape(len(past), -1), jnp.linalg.norm(last + 1e-9, axis=1, keepdims=True) / STEP / 10, hot], 1)
    y = d("out", jax.nn.relu(d("t2", jax.nn.relu(d("t1", jnp.concatenate([own, pool], 1))))))
    k = jnp.arange(1, FUTURE + 1)[None, None, :, None]
    path = last[:, None, None] * k + y[:, : MODES * FUTURE * 2].reshape(-1, MODES, FUTURE, 2)
    return path, y[:, MODES * FUTURE * 2 :]


def loss(p, b):
    path, logit = net(p, b["past"], b["nb"], b["mask"], b["cls"])
    e = path - b["fut"][:, None]
    dist = jnp.sqrt((e ** 2).sum(-1) + 0.01)                # like a distance, smooth near zero
    each = dist.mean(-1) + 0.3 * dist[..., -1]
    best = jax.lax.stop_gradient(jnp.argmin(each, 1))
    idx = jnp.arange(len(best))
    # Winner-takes-most: the closest guess learns, the others get a little.
    reg = 0.95 * each[idx, best] + 0.05 * each.mean(1)
    ce = optax.softmax_cross_entropy_with_integer_labels(logit, best)
    return (reg + 0.5 * ce).mean()


def augment(b, rng):
    """Mirror half the examples, since India drives on the other side, and add tracking jitter."""
    f = np.where(rng.random(len(b["cls"])) < 0.5, -1.0, 1.0).astype(np.float32)
    past, fut, nb = b["past"].copy(), b["fut"].copy(), b["nb"].copy()
    past[..., 1] *= f[:, None]; fut[..., 1] *= f[:, None]
    nb[..., 1] *= f[:, None]; nb[..., 3] *= f[:, None]
    past += rng.normal(0, 0.04, past.shape).astype(np.float32)
    nb[..., :2] += rng.normal(0, 0.15, nb[..., :2].shape).astype(np.float32)
    nb[..., 2:4] += rng.normal(0, 0.2, nb[..., 2:4].shape).astype(np.float32)
    return {**b, "past": past, "fut": fut, "nb": nb}


def take(d, i):
    return {k: d[k][i] for k in ("past", "nb", "mask", "fut", "cls")}


def ridge(tr, te, lam=1.0):
    """Straight-line regression from the vehicle's own last 1.5 s."""
    f = lambda d: np.concatenate([d["past"].reshape(len(d["past"]), -1), np.ones((len(d["past"]), 1))], 1).astype(float)
    X, Y = f(tr), tr["fut"].reshape(len(tr["fut"]), -1).astype(float)
    X2 = np.concatenate([X, X * np.tile([1, -1], 6)[:11]]); X2[len(X):, 10] = 1
    Y2 = np.concatenate([Y, Y * np.tile([1, -1], FUTURE)])
    B = np.linalg.solve(X2.T @ X2 + lam * np.eye(11), X2.T @ Y2)
    return (f(te) @ B).reshape(-1, FUTURE, 2)


def rules(d):
    """The four hand-written guesses of src/predict.js on an open, straight road, with its starting weights."""
    prior = np.array([[.62, .16, .16, .06], [.76, .08, .08, .08], [.80, .05, .05, .10], [.82, .05, .05, .08], [.60, .13, .13, .14]])[d["cls"]]
    side = np.array([1.1, 0.7, 0.5, 0.5, 0.8])[d["cls"]]
    v = d["past"][:, -1] / STEP
    paths = []
    for g in range(4):
        vs, vd, s, y = v[:, 0].copy(), v[:, 1].copy(), 0 * v[:, 0], 0 * v[:, 0]
        p = []
        for _ in range(FUTURE):
            if g == 3:
                vs = np.maximum(0, vs - 2.5 * STEP)
            if g in (0, 3):
                vd = vd * 0.75
            else:
                vd = np.where(np.abs(y) < 1.8, (1 if g == 1 else -1) * np.minimum(side, 0.35 * np.abs(vs)), 0)
            s, y = s + vs * STEP, y + vd * STEP
            p.append(np.stack([s, y], 1))
        paths.append(np.stack(p, 1))
    return np.stack(paths, 1), prior


def score(paths, probs, fut):
    dist = np.linalg.norm(paths - fut[:, None], axis=-1)
    top = probs.argmax(1); i = np.arange(len(top))
    return {"mean": dist[i, top].mean(1), "final": dist[i, top, -1],
            "best_mean": dist.mean(-1).min(1), "best_final": dist[..., -1].min(1)}


def split(d, train_end, val_end, test_start=None):
    """Rows for fitting, for choosing the stopping point, and for testing. No vehicle is in two of them."""
    fit = d["t"] < train_end
    val = (d["t"] > train_end + 6) & (d["t"] < val_end) & ~np.isin(d["vid"], np.unique(d["vid"][fit]))
    if test_start is None:
        return np.where(fit)[0], np.where(val)[0], None
    seen = np.unique(d["vid"][fit | val])
    return np.where(fit)[0], np.where(val)[0], np.where((d["t"] > test_start) & ~np.isin(d["vid"], seen))[0]


def fit_network(parts, vals, epochs=60, size=512):
    """parts: [(examples, share of each batch)]."""
    rng = np.random.default_rng(0)
    weights = []
    for d, _ in parts:
        # Standing vehicles are common and easy: show moving ones more often.
        w = np.where(np.linalg.norm(d["past"][:, -1], axis=1) / STEP > 1, 1.0, 0.35)
        weights.append(w / w.sum())
    steps = epochs * max(len(d["cls"]) for d, _ in parts) // size
    opt = optax.chain(optax.clip_by_global_norm(1.0), optax.adamw(optax.cosine_decay_schedule(2e-3, steps, 0.02), weight_decay=1e-3))
    p = init(jax.random.PRNGKey(0)); s = opt.init(p)

    @jax.jit
    def update(p, s, b):
        l, g = jax.value_and_grad(loss)(p, b)
        u, s = opt.update(g, s, p)
        return optax.apply_updates(p, u), s, l

    check = jax.jit(loss)
    best, keep, log = 1e9, p, []
    for k in range(steps):
        got = [take(d, rng.choice(len(w), int(size * share), p=w)) for (d, share), w in zip(parts, weights)]
        p, s, l = update(p, s, augment({q: np.concatenate([g[q] for g in got]) for q in got[0]}, rng))
        if k % 200 == 199 or k == steps - 1:
            v = float(np.mean([check(p, b) for b in vals]))
            log.append([k + 1, round(float(l), 4), round(v, 4)])
            if v < best:
                best, keep = v, p
    return keep, log


def evaluate(p, fit, te):
    path, logit = jax.jit(net)(p, te["past"], te["nb"], te["mask"], te["cls"])
    path, prob = np.array(path), np.array(jax.nn.softmax(logit))
    cv = (te["past"][:, -1][:, None] * np.arange(1, FUTURE + 1)[None, :, None])[:, None]
    one = np.ones((len(cv), 1))
    methods = {"constant velocity": (cv, one), "linear regression": (ridge(fit, te)[:, None], one),
               "hand-written rules": rules(te), "network": (path, prob),
               "network, five paths averaged": ((path * prob[..., None, None]).sum(1, keepdims=True), one)}
    speed = np.linalg.norm(te["past"][:, -1], axis=1) / STEP
    side = np.abs(te["fut"][:, -1, 1])
    groups = {"all": speed >= 0, "moving": speed > 1, "standing": speed <= 1, "moves over 1.5 m sideways": (speed > 1) & (side > 1.5)}
    groups |= {f"moving {k}": (te["cls"] == i) & (speed > 1) for i, k in enumerate(KIND)}
    scores = {m: score(*x, te["fut"]) for m, x in methods.items()}
    res = {g: {"examples": int(q.sum()), "vehicles": int(len(np.unique(te["vid"][q]))),
               **{m: {k: round(float(v[q].mean()), 3) for k, v in sc.items()} for m, sc in scores.items()}}
           for g, q in groups.items() if q.any()}
    # Uncertainty: resample whole vehicles, as examples from one vehicle are alike.
    ids, inv = np.unique(te["vid"], return_inverse=True)
    boot = np.random.default_rng(1).integers(0, len(ids), (2000, len(ids)))
    ci = {}
    for base in ("constant velocity", "linear regression", "hand-written rules"):
        for k in ("mean", "final"):
            for name, tag in (("network", ""), ("network, five paths averaged", "averaged: ")):
                a = np.bincount(inv, scores[name][k]); b = np.bincount(inv, scores[base][k])
                r = 1 - a[boot].sum(1) / b[boot].sum(1)
                ci[f"{tag}{k} error cut vs {base}"] = [round(float(x), 3) for x in (1 - a.sum() / b.sum(), *np.quantile(r, [.025, .975]))]
    res["cut with 95% interval"] = ci
    # Do the stated probabilities mean anything?
    win = np.linalg.norm(path - te["fut"][:, None], axis=-1).mean(-1).argmin(1)
    top = prob.max(1); hit = prob.argmax(1) == win
    res["calibration"] = [{"stated": round(float(top[q].mean()), 3), "right": round(float(hit[q].mean()), 3), "n": int(q.sum())}
                          for lo in np.arange(.2, 1, .1) for q in [(top >= lo) & (top < lo + .1)] if q.sum() > 200]
    return res, path, prob


def main(folder, out, *use):
    d = {n: dict(np.load(Path(folder) / f"{n}.npz")) for n in ("athens_train", "athens_test", "surat", "chennai_train", "chennai_test")}
    full = lambda d, i: {k: v[i] for k, v in d.items()}
    a, s, c, ct = d["athens_train"], d["surat"], d["chennai_train"], d["chennai_test"]
    af, av, _ = split(a, np.quantile(a["t"], 0.85), np.inf)
    sf, sv, st = split(s, 750, 870, 900)
    cf, cv, _ = split(c, 750, np.inf)
    # The second Chennai file follows straight on from the first: skip a minute, so no vehicle is in both.
    parts = {"athens": (full(a, af), full(a, av), d["athens_test"]), "chennai": (full(c, cf), full(c, cv), full(ct, ct["t"] > 60)),
             "surat": (full(s, sf), full(s, sv), full(s, st))}
    use = use or tuple(parts)
    p, log = fit_network([(parts[u][0], 1 / len(use)) for u in use], [take(parts[u][1], slice(None)) for u in use])
    res = {"trained on": use, "sizes": {n: {w: {"examples": len(d["t"]), "vehicles": len(np.unique(d["vid"]))} for w, d in zip(("fit", "validation", "test"), x)} for n, x in parts.items()}}
    res["validation, mean error"] = {n: {m: v["mean"] for m, v in evaluate(p, fit, va)[0]["all"].items() if isinstance(v, dict)} for n, (fit, va, _) in parts.items()}
    for n, (fit, _, te) in parts.items():
        res[n], path, prob = evaluate(p, fit, te)          # ends on Surat
    res["training"] = log
    out = Path(out); out.mkdir(exist_ok=True)
    (out / "results.json").write_text(json.dumps(res, indent=1))
    meta = {"final": True, "step": STEP, "horizon": FUTURE, "modes": MODES, "classes": KIND,
            "parameters": int(sum(np.size(x) for x in jax.tree.leaves(p))),
            "data": "pNEUMA (Athens, open-traffic.epfl.ch), Extended vehicular trajectory data from India (Surat, doi:10.17632/7skffnwgtb.1), and Chennai mixed traffic data (Kanagaraj et al. 2015, toledo.net.technion.ac.il)", "mirrored": True}
    params = {n: {"w": np.round(np.array(l["w"]), 5).tolist(), "b": np.round(np.array(l["b"]), 5).tolist()} for n, l in p.items()}
    (out / "weights.json").write_text(json.dumps({"meta": meta, "params": params}, separators=(",", ":")))
    # One example for checking the browser code against this one: a crowded auto-rickshaw.
    te = parts["surat"][2]
    i = int(np.argmax(te["mask"].sum(1) * (te["cls"] == 4)))
    (out / "check.json").write_text(json.dumps({k: np.array(te[k][i]).tolist() for k in ("past", "nb", "mask", "cls")} | {"path": path[i].tolist(), "p": prob[i].tolist()}))
    for n in parts:
        for g, r in res[n].items():
            if isinstance(r, dict) and "examples" in r:
                print("+".join(use), "->", n, g, r["examples"], r["vehicles"], *(f"| {m[:8]} {r[m]['mean']:.2f}/{r[m]['final']:.2f} best {r[m]['best_mean']:.2f}" for m in ("constant velocity", "linear regression", "hand-written rules", "network", "network, five paths averaged")))
        print("+".join(use), "->", n, res[n]["cut with 95% interval"])


if __name__ == "__main__":
    main(*sys.argv[1:])
