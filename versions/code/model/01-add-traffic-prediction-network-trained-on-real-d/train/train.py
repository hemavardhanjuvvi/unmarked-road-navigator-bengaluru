"""Train the path predictor and test it on a day it has never seen.

python train.py TRAIN.npz TEST.npz OUT_DIR

The last part of the training recording picks the stopping point. The test day is
used once, at the end.
"""
import json
import sys
from pathlib import Path

import jax
import jax.numpy as jnp
import numpy as np
import optax

STEP, FUTURE, MODES = 0.3, 15, 5
SHAPES = {"n1": (8, 32), "n2": (32, 32), "t1": (47, 96), "t2": (96, 96), "out": (96, MODES * FUTURE * 2 + MODES)}
KIND = ["motorbike", "car", "bus", "truck"]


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
    hot = jax.nn.one_hot(cls, 4)
    x = jnp.concatenate([nb[..., :2] / 10, nb[..., 2:4] / 5, jax.nn.one_hot(nb[..., 4].astype(int), 4)], -1)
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
    prior = np.array([[.62, .16, .16, .06], [.76, .08, .08, .08], [.80, .05, .05, .10], [.82, .05, .05, .08]])[d["cls"]]
    side = np.array([1.1, 0.7, 0.5, 0.5])[d["cls"]]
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


def main(train, test, out):
    d, te = dict(np.load(train)), dict(np.load(test))
    cut = np.quantile(d["t"], 0.85)
    before, after = d["t"] < cut, d["t"] > cut + 6            # 6 s gap: no shared moments
    unseen = ~np.isin(d["vid"], np.unique(d["vid"][before]))
    fit, val = np.where(before)[0], np.where(after & unseen)[0]
    print("fit", len(fit), "validation", len(val), "test", len(te["t"]), flush=True)

    rng = np.random.default_rng(0)
    # Standing vehicles are common and easy: show moving ones more often.
    moving = np.linalg.norm(d["past"][fit, -1], axis=1) / STEP > 1
    w = np.where(moving, 1.0, 0.35); w /= w.sum()
    epochs, size = 60, 512
    steps = epochs * len(fit) // size
    opt = optax.chain(optax.clip_by_global_norm(1.0), optax.adamw(optax.cosine_decay_schedule(2e-3, steps, 0.02), weight_decay=1e-3))
    p = init(jax.random.PRNGKey(0)); s = opt.init(p)

    @jax.jit
    def update(p, s, b):
        l, g = jax.value_and_grad(loss)(p, b)
        u, s = opt.update(g, s, p)
        return optax.apply_updates(p, u), s, l

    fwd = jax.jit(net)
    vb = take(d, val)
    best, keep, log = 1e9, p, []
    for k in range(steps):
        p, s, l = update(p, s, augment(take(d, rng.choice(fit, size, p=w)), rng))
        if k % 400 == 399 or k == steps - 1:
            v = float(loss(p, vb))
            log.append([k + 1, float(l), v])
            if v < best:
                best, keep = v, p
            if len(log) % 4 == 0:
                print(k + 1, f"train {float(l):.3f} val {v:.3f}", flush=True)

    path, logit = fwd(keep, te["past"], te["nb"], te["mask"], te["cls"])
    path, prob = np.array(path), np.array(jax.nn.softmax(logit))
    cv = (te["past"][:, -1][:, None] * np.arange(1, FUTURE + 1)[None, :, None])[:, None]
    lin = ridge(take(d, fit), te)[:, None]
    one = np.ones((len(cv), 1))
    rp, rw = rules(te)
    methods = {"constant velocity": (cv, one), "linear regression": (lin, one), "hand-written rules": (rp, rw), "network": (path, prob)}
    speed = np.linalg.norm(te["past"][:, -1], axis=1) / STEP
    end = te["fut"][:, -1]
    groups = {"all": speed >= 0, "moving": speed > 1, "standing": speed <= 1,
              "turning or swerving": (speed > 1) & (np.abs(end[:, 1]) > 3)}
    groups |= {f"moving {k}": (te["cls"] == i) & (speed > 1) for i, k in enumerate(KIND)}
    scores = {m: score(*x, te["fut"]) for m, x in methods.items()}
    res = {g: {"examples": int(q.sum()), **{m: {k: round(float(v[q].mean()), 3) for k, v in sc.items()} for m, sc in scores.items()}}
           for g, q in groups.items()}
    # Uncertainty: resample whole vehicles, as examples from one vehicle are alike.
    ids, inv = np.unique(te["vid"], return_inverse=True)
    n = np.bincount(inv); boot = np.random.default_rng(1).integers(0, len(ids), (2000, len(ids)))
    ci = {}
    for base in ("constant velocity", "linear regression", "hand-written rules"):
        for k in ("mean", "final"):
            a = np.bincount(inv, scores["network"][k]); b = np.bincount(inv, scores[base][k])
            r = 1 - a[boot].sum(1) / b[boot].sum(1)
            ci[f"{k} error cut vs {base}"] = [round(float(x), 3) for x in (1 - a.sum() / b.sum(), *np.quantile(r, [.025, .975]))]
    res["cut with 95% interval"] = ci
    # Do the stated probabilities mean anything?
    win = np.linalg.norm(path - te["fut"][:, None], axis=-1).mean(-1).argmin(1)
    top = prob.max(1); hit = prob.argmax(1) == win
    res["calibration"] = [{"stated": round(float(top[q].mean()), 3), "right": round(float(hit[q].mean()), 3), "n": int(q.sum())}
                          for lo in np.arange(.2, 1, .1) for q in [(top >= lo) & (top < lo + .1)] if q.sum() > 200]
    out = Path(out); out.mkdir(exist_ok=True)
    meta = {"final": True, "step": STEP, "horizon": FUTURE, "modes": MODES, "classes": KIND,
            "parameters": int(sum(np.size(x) for x in jax.tree.leaves(keep))),
            "data": "pNEUMA, Athens 2018, open-traffic.epfl.ch", "mirrored": True}
    params = {n: {"w": np.round(np.array(l["w"]), 5).tolist(), "b": np.round(np.array(l["b"]), 5).tolist()} for n, l in keep.items()}
    (out / "weights.json").write_text(json.dumps({"meta": meta, "params": params}, separators=(",", ":")))
    res["sizes"] = {"fit": len(fit), "validation": len(val), "test": len(te["t"]),
                    "fit vehicles": int(len(np.unique(d["vid"][fit]))), "test vehicles": int(len(ids))}
    res["training"] = log
    (out / "results.json").write_text(json.dumps(res, indent=1))
    # One example for checking the browser code against this one.
    i = int(np.argmax(te["mask"].sum(1) * (speed > 3)))
    (out / "check.json").write_text(json.dumps({k: np.array(te[k][i]).tolist() for k in ("past", "nb", "mask", "cls")} | {"path": path[i].tolist(), "p": prob[i].tolist()}))
    print(json.dumps({k: v for k, v in res.items() if k != "training"}, indent=1))


if __name__ == "__main__":
    main(*sys.argv[1:])
