"""Run from the project root with python -B -m ml.evaluate. No network or database."""
import json
from pathlib import Path
import subprocess

from ml.app import EXAMPLES, app, normalize, texts


def cases():
    groups = json.loads(Path(__file__).with_name("evaluation.json").read_text(encoding="utf-8"))
    seen = set(map(normalize, texts))
    for group, examples in groups.items():
        if set(examples) != set(EXAMPLES):
            raise ValueError(f"Incomplete category coverage in {group}")
        for label, text in examples.items():
            if normalize(text) in seen:
                raise ValueError(f"Repeated sample or training overlap in {group}: {label}")
            seen.add(normalize(text))
            yield group, label, text


def evaluate():
    rows = list(cases())
    # Exercise the same Node fallback used when Flask is unavailable.
    program = """
    const {fallbackCategory} = require('./server/src/services/textCategory');
    const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
    console.log(JSON.stringify(input.map(text => fallbackCategory(text).category)));
    """
    output = subprocess.run(
        ["node", "-e", program], input=json.dumps([row[2] for row in rows]),
        capture_output=True, check=True, encoding="utf-8",
    )
    fallback = json.loads(output.stdout)
    client = app.test_client()
    results = []
    for (group, expected, text), backup in zip(rows, fallback, strict=True):
        response = client.post("/predict", json={"text": text})
        if response.status_code != 200:
            raise RuntimeError(f"Prediction failed for {group}/{expected}")
        result = response.get_json()
        results.append((group, expected, result["category"], backup, result["confidence"]))

    def score(name, subset):
        correct = sum(row[1] == row[2] for row in subset)
        backup = sum(row[1] == row[3] for row in subset)
        print(f"{name:18} {len(subset):4} {correct:6} {backup:9}")

    print("Group              Total  Flask  Fallback")
    for column in (0, 1):
        for key in dict.fromkeys(row[column] for row in results):
            score(key, [row for row in results if row[column] == key])
    score("All", results)
    print("Flask zero-confidence results:", sum(row[4] == 0 for row in results))
    for group, expected, actual, backup, confidence in results:
        if expected != actual or expected != backup:
            print(f"{group}/{expected}: Flask={actual} ({confidence}), fallback={backup}")


if __name__ == "__main__":
    evaluate()
