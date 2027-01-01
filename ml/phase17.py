"""Select additional test candidates from the local archive without retraining."""
import hashlib
import json
import sys
from zipfile import ZipFile
from ml.urban import GROUPS, SAMPLES


def prepare():
    source = SAMPLES / "urban.zip"
    digest = hashlib.md5(usedforsecurity=False)
    with source.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    if digest.hexdigest() != "d1560309bf372b14c896113722ae2532":
        raise ValueError("Expected the same archive as ml.urban")
    with ZipFile(source) as archive:
        # Hand-selected overflowing bins or spilled garbage, separate from the archive split.
        bins = sorted(n for n in archive.namelist()
                      if n.startswith("Data_sets/waste_container/images/") and n.endswith(".jpg"))
        waste = SAMPLES / "phase17" / "waste"
        waste.mkdir(parents=True, exist_ok=True)
        for i in (30, 80, 108, 116, 138):
            (waste / f"{i}.jpg").write_bytes(archive.read(bins[i]))
        for group in GROUPS:
            prefix = f"Data_sets/{group}/images/"
            files = sorted((n for n in archive.namelist() if n.startswith(prefix) and n.endswith(".jpg")),
                           key=lambda name: hashlib.sha256(name.encode()).digest())
            dest = SAMPLES / "phase17" / group
            dest.mkdir(parents=True, exist_ok=True)
            # The original training and evaluation pool used the first 64 per group.
            for i, name in enumerate(files[64:84]):
                (dest / f"{i:02}.jpg").write_bytes(archive.read(name))
            print(group, len(files[64:84]))


def screening():
    from ml.app import app

    folder = SAMPLES / "phase17"
    samples = json.loads((folder / "clip.json").read_text())
    scores = []
    with app.test_client() as client:
        for index, row in enumerate(samples):
            data = (folder / f"input-{index}.jpg").read_bytes()
            response = client.post("/verify-image", data=data, content_type="image/jpeg")
            if response.status_code != 200:
                raise RuntimeError(response.json.get("message", "Screening unavailable"))
            score = response.json["aiGeneratedScore"]
            scores.append({"sha256": row["sha256"], "score": score})
    (folder / "screening.json").write_text(json.dumps(scores, indent=2))
    print("Screened", len(scores), "photos")


if __name__ == "__main__":
    if "--screen" in sys.argv:
        screening()
    else:
        prepare()
