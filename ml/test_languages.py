"""Local regression checks. Run from CivicAI with python -m unittest ml.test_languages."""
import json
from pathlib import Path
import unittest

from ml.app import EXAMPLES, app


class ComplaintLanguages(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def predict(self, text):
        response = self.client.post("/predict", json={"text": text})
        self.assertEqual(response.status_code, 200)
        return response.get_json()

    def test_training_categories_match_application(self):
        mapping = Path(__file__).resolve().parents[1] / "shared" / "departments.json"
        departments = json.loads(mapping.read_text(encoding="utf-8"))
        self.assertEqual(set(EXAMPLES), set(departments))

    def test_categories(self):
        cases = {
            "Roads": ["सड़क पर बहुत बड़ा गड्ढा है", "रस्त्यावर खूप खड्डे आहेत", "rod is brokan",
                      "road many hole pls repair", "rasta kharab hai", "रस्त्याची खूप दुरवस्था झाली"],
            "Waste": ["कूड़ा उठाने कोई नही आया", "आमच्या भागात कचरा उचलत नाहीत",
                      "garbaj not pick last 3 day", "kachra nhi utha", "कचरा रस्त्यावर पडला आहे", "garbge road side"],
            "Water": ["घर में पानी नहीं आता", "दोन दिवस पाणी येत नाही", "watr nt cmng",
                      "pani nhi aa rha", "नळ गळतो आहे", "water no come"],
            "Drainage": ["नाली जाम है", "गटार तुंबलं आहे", "drainag blok", "gutter water coming road",
                         "बारिश का पानी जमा हो गया", "रस्त्यावर पाणी साचले आहे"],
            "Streetlights": ["सड़क की लाइट खराब है", "पथदिवे चालू नाहीत", "stret lite nt workin",
                             "light band hai", "रस्त्यावर लाईट लागत नाही", "street light on road not work"],
            "Other": ["पार्क की बेंच टूटी है", "सार्वजनिक शौचालय खराब आहे", "traffic signal not working",
                      "park bench broke", "bus shelter damage", "toilet not clean"],
        }
        for expected, samples in cases.items():
            for text in samples:
                with self.subTest(text=text):
                    self.assertEqual(self.predict(text)["category"], expected)

    def test_invalid_input(self):
        for payload in (["road"], {"text": None}, {"text": ["road"]}, {"text": "  "}):
            with self.subTest(payload=payload):
                self.assertEqual(self.client.post("/predict", json=payload).status_code, 400)

    def test_mixed_script(self):
        self.assertEqual(self.predict("school जवळ खड्डा आहे")["category"], "Roads")
        self.assertEqual(self.predict("market में कचरा पड़ा है")["category"], "Waste")

    def test_review(self):
        for text in ["not working", "बंद आहे", "खराब है", "please help"]:
            self.assertEqual(self.predict(text)["confidence"], 0)
        self.assertTrue(self.predict("street light and leaking pipe")["ambiguous"])
