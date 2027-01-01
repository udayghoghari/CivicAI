from flask import Flask, jsonify, request
from io import BytesIO
from threading import Lock
import json
import re
import unicodedata
from pathlib import Path
from sklearn.feature_extraction.text import TfidfVectorizer, CountVectorizer
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline, FeatureUnion

app = Flask(__name__)

EXAMPLES = {
    "Roads": [
        "Potholes on the service road",
        "Deep pothole filled with rainwater",
        "Broken paving blocks on the footpath",
        "Loose gravel around cracked asphalt",
        "Road surface has sunk near the signal",
        "Khadda on the main road",
        "Road pe gaddha hai",
        "Rastyavar khadde aahet",
        "A deep pothole has formed in the asphalt road.",
        "The road surface is crumbling and loose asphalt gravel is scattered around the hole.",
        "Please repair the cracked pavement and broken footpath.",
        "A large crack has spread across the street and needs resurfacing.",
        "The sidewalk slabs are broken and uneven.",
        "A section of the road has collapsed near the crossing.",
        "The carriageway has a damaged patch that is unsafe for two-wheelers.",
        "Road repair is needed because the asphalt is worn away.",
        "There is a pothole on the road near the bus stop.",
        "Loose stones and broken asphalt from the road surface need repair."
    ],
    "Waste": [
        "Garbage bags dumped beside the road",
        "Overflowing dustbin near school",
        "Plastic litter on the footpath",
        "Garbage truck skipped collection",
        "Rotting rubbish outside the gate",
        "Kachra jama hai",
        "Kachra gadi nahi aayi",
        "Kachara uchalla nahi",
        "Household garbage bags have not been collected for three days.",
        "Plastic wrappers, bottles, and paper litter are scattered near the market.",
        "The public garbage bin is overflowing with rubbish.",
        "A pile of dumped trash needs to be cleared from the roadside.",
        "The sanitation truck missed our street and the waste collection is overdue.",
        "Discarded food waste and garbage are attracting stray animals.",
        "Trash bags have been left beside the community collection point.",
        "The public place is littered with bottles and plastic packaging.",
        "The rubbish bin is broken and garbage is spilling out.",
        "Please arrange collection of the accumulated household refuse."
    ],
    "Water": [
        "No water in the society",
        "Water supply stopped in our sector",
        "Burst drinking water pipeline",
        "Tap water is muddy",
        "Low water pressure in all flats",
        "Pani nahi aa raha",
        "Paani ki pipe leak hai",
        "Nalache pani yet nahi",
        "A drinking water supply pipe is leaking near my house.",
        "There has been no municipal water supply since morning.",
        "The public drinking water tap is broken.",
        "Clean water is escaping from a damaged water main.",
        "The water connection has very low pressure.",
        "Please repair the pipeline that supplies water to our building.",
        "The tap has stopped supplying water to the residents.",
        "The water supply is discoloured at the household connection.",
        "A leaking service pipe is wasting drinking water.",
        "Our area has not received its scheduled water supply."
    ],
    "Drainage": [
        "Blocked drain on main road",
        "Sewage water coming from manhole",
        "Rainwater stuck in the street",
        "Open sewer cover",
        "Choked gutter flooding the footpath",
        "Nala jam hai",
        "Gutter ka pani bhar gaya",
        "Gatar tumbale aahe",
        "The stormwater drain is blocked and rain cannot flow away.",
        "Sewage is overflowing from the sewer onto the street.",
        "Rainwater is flooding the lane because the roadside drain is clogged.",
        "The manhole is overflowing and the sewer needs clearing.",
        "A blocked drainage channel is causing waterlogging.",
        "Wastewater is backing up from the drain outside the building.",
        "The storm drain is clogged and street flooding continues after rain.",
        "A sewer cover is damaged and sewage is leaking out.",
        "The roadside gutter cannot carry runoff because it is blocked.",
        "Please clear the drain that is causing dirty water to pool in the street."
    ],
    "Streetlights": [
        "Street lights off",
        "Streetlight not working",
        "Dark stretch of road after sunset",
        "Flickering street lamp near junction",
        "Broken lamp pole on footpath",
        "Road ki light band hai",
        "Street light chalu nahi",
        "Rastyavarcha diva band aahe",
        "The street light is not working at night.",
        "A lamp post is dark near the bus stop.",
        "The road is unsafe because several streetlights are out.",
        "Please repair the broken public street lamp.",
        "The streetlight pole is damaged and leaning.",
        "There is a lighting outage on the walking path.",
        "The street lamp flickers and goes off after sunset.",
        "A public road light needs a replacement bulb.",
        "The streetlight cable is exposed and the lamp is unlit.",
        "The junction is dark because its streetlights are not working."
    ],
    "Other": [
        "Broken public bench",
        "Bus shelter glass shattered",
        "Damaged park gate",
        "Traffic lights stuck on red",
        "Public toilet door missing",
        "Playground slide needs repair",
        "Park ka jhula toot gaya",
        "Bus stop che chhat tutale",
        "A public park bench is broken and unsafe to sit on.",
        "The playground swing in the municipal park is damaged.",
        "The public toilet door is broken and needs repair.",
        "A traffic signal is not working at the intersection.",
        "The bus stop shelter seat is damaged.",
        "A public information sign has been vandalized.",
        "The park fence is broken and needs maintenance.",
        "A municipal building window is damaged.",
        "The public handrail on the steps is loose.",
        "The bus shelter roof is missing and the public seating needs repair."
    ]
}

with Path(__file__).with_name("phrases.json").open(encoding="utf-8") as source:
    PHRASES = json.load(source)


def normalize(text):
    # Preserve vowel signs, virama and nukta in Hindi and Marathi.
    text = unicodedata.normalize("NFC", text.lower()).replace("\u200d", "").replace("\u200c", "")
    return " ".join(re.findall(r"[a-z\u0900-\u0963\u0970-\u097f]+", text))


def clues(text):
    words = " " + normalize(text) + " "
    return [label for label, data in PHRASES.items()
            if any(" " + term + " " in words for term in data["terms"])]


# A symptom without an object ("broken", "not working") is insufficient.
GENERIC = set(normalize(
    "not work working broken very bad condition issue problem please help fix repair "
    "pls urgently urgent no good here there is it this near my area hai nahi ahe "
    "खराब है नहीं चालू बंद आहे नाही काम समस्या कृपया करा करें"
).split())


texts, labels = [], []
for category, examples in EXAMPLES.items():
    examples = examples + PHRASES[category]["examples"] + PHRASES[category]["terms"]
    texts.extend(examples)
    labels.extend([category] * len(examples))

features = FeatureUnion([
    ("words", TfidfVectorizer(preprocessor=normalize, tokenizer=str.split,
                              token_pattern=None, ngram_range=(1, 2))),
    ("spelling", TfidfVectorizer(preprocessor=normalize, analyzer="char_wb", ngram_range=(3, 5))),
    ("phrases", CountVectorizer(analyzer=clues, binary=True)),
], transformer_weights={"words": 1, "spelling": 0.65, "phrases": 0.6})
model = make_pipeline(features, MultinomialNB(alpha=0.3, fit_prior=False))
model.fit(texts, labels)

_image_session = None
_image_session_lock = Lock()
IMAGE_MODEL = "Tamarillo/ai-image-forensics-guard-tiny"


def image_detector_session():
    """Load and cache a small CPU ONNX image detector on first use."""
    global _image_session
    if _image_session is None:
        with _image_session_lock:
            if _image_session is None:
                import onnxruntime as ort
                from huggingface_hub import try_to_load_from_cache

                # A cached detector must also start on a hotspot with no internet.
                model_path = try_to_load_from_cache(IMAGE_MODEL, "onnx/model.onnx")
                if not isinstance(model_path, str):
                    raise RuntimeError("Photo-origin weights are missing from the local cache.")
                options = ort.SessionOptions()
                options.intra_op_num_threads = 4
                _image_session = ort.InferenceSession(model_path, sess_options=options, providers=["CPUExecutionProvider"])
    return _image_session


def prepare_image(image_bytes):
    import numpy as np
    from PIL import Image, ImageOps

    image = Image.open(BytesIO(image_bytes))
    image = ImageOps.exif_transpose(image).convert("RGB")
    width, height = image.size
    if width < 1 or height < 1 or width * height > 40_000_000:
        raise ValueError("Image dimensions are not supported.")
    # The currently configured ONNX model is ViT-base with a 384x384 input.
    # Resize the shorter edge to 384, then center crop as the model processor does.
    scale = 384 / min(width, height)
    resized = (max(384, round(width * scale)), max(384, round(height * scale)))
    image = image.resize(resized, Image.Resampling.BICUBIC)
    left = (image.width - 384) // 2
    top = (image.height - 384) // 2
    image = image.crop((left, top, left + 384, top + 384))
    pixels = np.asarray(image, dtype=np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    pixels = (pixels - mean) / std
    return np.transpose(pixels, (2, 0, 1))[None, ...].astype(np.float32)

@app.get("/health")
def health():
    return jsonify({"ok": True, "model": "TF-IDF + Multinomial Naive Bayes", "categories": list(EXAMPLES)})

@app.post("/predict")
def predict():
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not isinstance(payload.get("text"), str):
        return jsonify({"message": "text is required"}), 400
    text = payload["text"].strip()
    if not text:
        return jsonify({"message": "text is required"}), 400
    if not set(normalize(text).split()) - GENERIC or model[0].transform([text]).nnz == 0:
        return jsonify({"category": "Other", "confidence": 0, "reviewRequired": True})
    probabilities = model.predict_proba([text])[0]
    best = int(probabilities.argmax())
    score = float(probabilities[best])
    matches = clues(text)
    uncertain = len(matches) != 1 or matches[0] != model.classes_[best]
    return jsonify({"category": str(model.classes_[best]) if score >= 0.4 else "Other",
                    "confidence": round(score, 4) if score >= 0.4 else 0,
                    "ambiguous": bool(uncertain), "reviewRequired": True})


@app.post("/verify-image")
def verify_image():
    image_bytes = request.get_data(cache=False)
    if not image_bytes:
        return jsonify({"message": "image data is required"}), 400
    try:
        import numpy as np

        session = image_detector_session()
        input_name = session.get_inputs()[0].name
        logits = session.run(None, {input_name: prepare_image(image_bytes)})[0][0]
        scaled = np.asarray(logits, dtype=np.float32) / 1.6642
        shifted = scaled - np.max(scaled)
        probabilities = np.exp(shifted) / np.exp(shifted).sum()
        score = float(probabilities[0])  # Label 0 is artificial, label 1 is human.
        return jsonify({
            "aiGeneratedScore": round(score, 4),
            "model": IMAGE_MODEL,
            "limitations": "Automated screening only; this score cannot prove whether an image is authentic."
        })
    except ImportError as error:
        return jsonify({"message": "Image screening dependencies are not installed.", "detail": str(error)}), 503
    except Exception as error:
        return jsonify({"message": "Image screening could not complete.", "detail": str(error)}), 503

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8000, debug=False)
