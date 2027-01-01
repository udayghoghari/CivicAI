"""Reproduce the road classifier from the local Zenodo archive and cached MobileCLIP."""
import hashlib
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile

import numpy as np
from sklearn.linear_model import LogisticRegression

ROOT = Path(__file__).resolve().parents[1]
SAMPLES = ROOT / "ml/photo-samples"
GROUPS = ("pothole", "cracks", "open_manhole", "good_road", "animal")


def extract():
    source = SAMPLES / "urban.zip"
    digest = hashlib.md5(usedforsecurity=False)
    with source.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != "d1560309bf372b14c896113722ae2532":
        raise ValueError("Archive differs from Zenodo record 18871460")
    with ZipFile(source) as archive:
        # Ordinary public fixtures are controls, not labeled complaints.
        controls = SAMPLES / "controls"
        controls.mkdir(exist_ok=True)
        for group, indices in (("traffic_lights", (1, 2, 5)), ("waste_container", (3, 6, 10))):
            prefix = f"Data_sets/{group}/images/"
            files = sorted(n for n in archive.namelist() if n.startswith(prefix) and n.endswith(".jpg"))
            for index in indices:
                (controls / f"{group}{index:02}.jpg").write_bytes(archive.read(files[index]))
        for group in GROUPS:
            dest = SAMPLES / "urban" / group
            dest.mkdir(parents=True, exist_ok=True)
            prefix = f"Data_sets/{group}/images/"
            files = [n for n in archive.namelist() if n.startswith(prefix) and n.endswith(".jpg")]
            for name in sorted(files, key=lambda n: hashlib.sha256(n.encode()).digest())[:64]:
                (dest / Path(name).name).write_bytes(archive.read(name))


def train():
    rows = json.loads((SAMPLES / "urban/features.json").read_text())
    # The last 16 filenames per group are reserved before fitting. Exclude a
    # mislabeled manhole observed while inspecting the training thumbnails.
    training = []
    for group in GROUPS:
        members = [r for r in rows if r["group"] == group]
        if len(members) != 64:
            raise ValueError(f"Expected 64 images in {group}")
        training.extend(r for r in members[:48] if (group, r["name"]) != ("pothole", "101.jpg"))
    x = np.asarray([r["image"] for r in training])
    model = LogisticRegression(C=10, max_iter=1000, class_weight="balanced")
    model.fit(x, [r["group"] for r in training])
    weights = {}
    for label, vector, bias in zip(model.classes_, model.coef_, model.intercept_, strict=True):
        weights[label] = {"bias": round(bias, 7), "weights": vector.round(7).tolist()}
    (ROOT / "server/src/services/urbanWeights.json").write_text(
        json.dumps(weights, separators=(",", ":")) + "\n", encoding="utf8")


if __name__ == "__main__":
    extract()
    subprocess.run(["node", "scripts/urbanFeatures.cjs"], cwd=ROOT, check=True)
    train()
