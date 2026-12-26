"""The models behind the photo demo. Ground and RoadUsers are pretrained; TrainedUsers loads our own weights.

Ground:     DeepLabv3 (Xception-65) trained on ADE20K, from the TensorFlow model zoo.
Road users: Grounding DINO (Swin-T), which finds objects from a list of words. That is
            why it can look for auto-rickshaws, a class the usual detectors do not have.
"""
import os
import tarfile
import urllib.request
import warnings
from pathlib import Path

import numpy as np
from PIL import Image

WEIGHTS = Path(os.environ.get("NAVIGATOR_WEIGHTS", Path(__file__).parent / "weights"))
_ZOO = "https://storage.googleapis.com/download.tensorflow.org/models/"
URLS = {
    "ade20k": _ZOO + "deeplabv3_xception_ade20k_train_2018_05_29.tar.gz",
    "cityscapes": _ZOO + "deeplabv3_mnv2_cityscapes_train_2018_02_05.tar.gz",
    "gdino.pth": "https://github.com/IDEA-Research/GroundingDINO/releases/download/"
                 "v0.1.0-alpha/groundingdino_swint_ogc.pth",
    "bert_vocab.txt": "https://storage.googleapis.com/keras-nlp/models/bert_tiny_en_uncased/v1/vocab.txt",
}

# Ground types shown to the user. ADE20K label numbers, counting "wall" as 1.
PAVED, UNPAVED, PAVEMENT = 1, 2, 3
ADE_GROUND = {7: PAVED, 14: UNPAVED, 47: UNPAVED, 53: UNPAVED, 92: UNPAVED, 12: PAVEMENT}
#             road      earth        sand         path         dirt track   sidewalk
CITY_GROUND = {0: PAVED, 1: PAVEMENT}

# What the detector is asked for, and the group each phrase is reported as.
PROMPTS = {
    "auto rickshaw": "auto-rickshaw", "car": "car", "bus": "bus", "truck": "truck",
    "motorcycle": "two-wheeler", "scooter": "two-wheeler", "bicycle": "two-wheeler",
    "cycle rickshaw": "cycle-rickshaw", "person": "person", "cow": "cattle", "cart": "cart",
}
THRESHOLD = 0.30

# Class names in the RF-DETR training data, and the group each is reported as.
TRAINED = {"autorickshaw": "auto-rickshaw", "two-wheeler": "two-wheeler", "car": "car", "bus": "bus",
           "truck": "truck", "person": "person", "animal": "animal"}
TRAINED_THRESHOLD = 0.38  # mean of the per-class thresholds chosen on held-back training drives


def fetch(name):
    """Download one model file the first time it is needed, and return its path."""
    WEIGHTS.mkdir(parents=True, exist_ok=True)
    url = URLS[name]
    target = WEIGHTS / name
    if target.exists():
        return target
    print(f"Downloading {name} ...", flush=True)
    part = WEIGHTS / (name + ".part")
    urllib.request.urlretrieve(url, part)
    if not url.endswith(".tar.gz"):
        part.rename(target)
        return target
    with tarfile.open(part) as tar:
        member = next(m for m in tar if m.name.endswith("frozen_inference_graph.pb"))
        graph = tar.extractfile(member).read()
    part.unlink()
    target.write_bytes(graph)
    return target


class Ground:
    """Labels each pixel as paved road, unpaved ground, pavement (sidewalk) or neither (0)."""

    def __init__(self, name="ade20k"):
        os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")
        import tensorflow as tf
        self.size = 513 if name == "ade20k" else 1025
        self.mapping = ADE_GROUND if name == "ade20k" else CITY_GROUND
        definition = tf.compat.v1.GraphDef()
        definition.ParseFromString(fetch(name).read_bytes())
        graph = tf.Graph()
        with graph.as_default():
            tf.import_graph_def(definition, name="")
        self.session = tf.compat.v1.Session(graph=graph)

    def __call__(self, image):
        small = image.copy()
        small.thumbnail((self.size, self.size), Image.LANCZOS)
        raw = self.session.run("SemanticPredictions:0", {"ImageTensor:0": np.asarray(small)[None]})[0]
        ground = np.zeros(raw.shape, np.uint8)
        for label, kind in self.mapping.items():
            ground[raw == label] = kind
        return np.asarray(Image.fromarray(ground).resize(image.size, Image.NEAREST))


class RoadUsers:
    """Finds road users. Returns [{'kind', 'score', 'box': [x0, y0, x1, y1] in 0..1}]."""

    def __init__(self):
        warnings.filterwarnings("ignore")
        import torch
        import groundingdino
        from transformers import BertConfig, BertModel, BertTokenizerFast
        import groundingdino.util.get_tokenlizer as text
        vocab = str(fetch("bert_vocab.txt"))
        # The checkpoint already holds the BERT weights, so only the word list is needed.
        text.get_tokenlizer = lambda _: BertTokenizerFast(vocab, do_lower_case=True)
        text.get_pretrained_language_model = lambda _: BertModel(BertConfig())
        from groundingdino.models import build_model
        from groundingdino.util.slconfig import SLConfig
        config = SLConfig.fromfile(str(Path(groundingdino.__file__).parent / "config/GroundingDINO_SwinT_OGC.py"))
        config.device = "cpu"
        config.use_checkpoint = config.use_transformer_ckpt = False
        self.torch = torch
        self.model = build_model(config).eval()
        state = torch.load(fetch("gdino.pth"), map_location="cpu", weights_only=True)["model"]
        result = self.model.load_state_dict({k.removeprefix("module."): v for k, v in state.items()}, strict=False)
        if result.missing_keys:
            raise RuntimeError(f"weights do not fit the model: {result.missing_keys[:3]}")
        self.caption = " . ".join(PROMPTS) + " ."
        # Positions of each phrase's words in the caption, to turn word scores into class scores.
        self.spans, at = [], 1
        for phrase in PROMPTS:
            n = len(self.model.tokenizer.tokenize(phrase))
            self.spans.append(list(range(at, at + n)))
            at += n + 1

    def __call__(self, image, threshold=THRESHOLD):
        torch = self.torch
        scale = min(800 / min(image.size), 1333 / max(image.size))
        pixels = np.array(image.resize([round(s * scale) for s in image.size], Image.BILINEAR))
        tensor = torch.from_numpy(pixels).permute(2, 0, 1).float() / 255
        tensor = (tensor - torch.tensor([.485, .456, .406])[:, None, None]) / torch.tensor([.229, .224, .225])[:, None, None]
        with torch.inference_mode():
            out = self.model(tensor[None], captions=[self.caption])
        words = out["pred_logits"][0].sigmoid()
        scores = torch.stack([words[:, span].mean(1) for span in self.spans], 1)
        best, which = scores.max(1)
        kinds = list(PROMPTS.values())
        found = []
        for i in (best > threshold).nonzero()[:, 0].tolist():
            cx, cy, w, h = out["pred_boxes"][0, i].tolist()
            found.append({"kind": kinds[which[i]], "score": round(best[i].item(), 3),
                          "box": [max(0, cx - w / 2), max(0, cy - h / 2), min(1, cx + w / 2), min(1, cy + h / 2)]})
        return suppress(sorted(found, key=lambda f: -f["score"]))


class TrainedUsers:
    """RF-DETR trained on Indian roads. Returns the same list as RoadUsers.

    weights: a .pth file written by rfdetr training, normally checkpoint_best_total.pth.
    size: "nano" or "small", needed only if the file does not say.
    """

    def __init__(self, weights, size=None):
        import argparse
        import torch
        try:
            import rfdetr
        except ImportError as error:
            raise ImportError("TrainedUsers needs RF-DETR: pip install -r requirements-trained.txt") from error
        with torch.serialization.safe_globals([argparse.Namespace]):
            saved = torch.load(weights, map_location="cpu", weights_only=True)
        args = saved.get("args") or {}
        args = args if isinstance(args, dict) else vars(args)
        names = args.get("class_names") or []
        if not names or set(names) - set(TRAINED):
            raise ValueError(f"{weights}: expected class names from {list(TRAINED)}, found {names or 'none'}")
        # These two layouts number the classes 0, 1, 2... in the order of the names. The others keep the
        # dataset's own ids, which the file does not record, so every name could be off by one.
        if args.get("dataset_file") not in ("roboflow", "yolo"):
            raise ValueError(f"{weights}: cannot match class ids to names when trained with "
                             f"dataset_file={args.get('dataset_file')!r}; train with 'roboflow' or 'yolo'")
        self.kinds = [TRAINED[name] for name in names]
        device = "cuda" if torch.cuda.is_available() else "cpu"
        recorded = saved.get("model_name")
        if size and recorded and recorded != f"RFDETR{size.capitalize()}":
            raise ValueError(f"{weights} holds {recorded}, not size {size!r}")
        if recorded:
            self.model = rfdetr.RFDETR.from_checkpoint(weights, device=device)
        elif size in ("nano", "small"):
            model = {"nano": rfdetr.RFDETRNano, "small": rfdetr.RFDETRSmall}[size]
            self.model = model(pretrain_weights=str(weights), num_classes=len(names), device=device)
        else:
            raise ValueError(f"{weights} does not say which model it holds; pass size='nano' or 'small'")
        if self.model.model_config.num_classes != len(names):
            raise ValueError(f"{weights}: {len(names)} class names for {self.model.model_config.num_classes} classes")

    def __call__(self, image, threshold=None):
        threshold = TRAINED_THRESHOLD if threshold is None else threshold
        # antialias matches how training shrinks photos, unless rfdetr[augment] was installed there.
        # Training used 672x384. Keep that many pixels but follow the photo's own shape, so nothing is squashed.
        scale = (672 * 384 / (image.width * image.height)) ** 0.5
        shape = tuple(max(1, round(side * scale / 32)) * 32 for side in (image.height, image.width))
        out = self.model.predict(image, threshold=threshold, include_source_image=False, antialias=True, shape=shape)
        found = []
        for box, which, score in zip(out.xyxy.tolist(), out.class_id.tolist(), out.confidence.tolist()):
            if which < len(self.kinds):  # the one id past the names means "no object"
                box = [min(1, max(0, v / s)) for v, s in zip(box, image.size * 2)]
                found.append({"kind": self.kinds[which], "score": round(score, 3), "box": box})
        return suppress(sorted(found, key=lambda f: -f["score"]))


def iou(a, b):
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    if w <= 0 or h <= 0:
        return 0.0
    area = lambda r: (r[2] - r[0]) * (r[3] - r[1])
    return w * h / (area(a) + area(b) - w * h)


def suppress(found, limit=0.7):
    """Drop a box that nearly repeats a stronger one, unless one is a person (riders overlap vehicles)."""
    kept = []
    for f in found:
        if not any(iou(f["box"], k["box"]) > limit and (f["kind"] == "person") == (k["kind"] == "person") for k in kept):
            kept.append(f)
    return kept
