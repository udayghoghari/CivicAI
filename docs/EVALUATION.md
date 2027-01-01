# Phase 9 audit and AI evaluation

See [Phase 17](PHASE-17.md) for later live photo classification, origin screening and repair checks.

## Six-category follow-up

Run `.\.venv\Scripts\python.exe -B -m ml.evaluate` from CivicAI. The current file has 72 written complaints across six categories. On the first 60, vocabulary changes raised exact matches from 58 to 60 for Flask and 47 to 59 for the JavaScript fallback. We used those examples to guide spelling, phrase and inflection changes. Twelve additional prompts were written after tuning. Flask matched 12 and the fallback matched 10 on those prompts.

| Category | Flask | Keyword fallback |
|---|---:|---:|
| Roads | 12/12 | 12/12 |
| Waste | 12/12 | 12/12 |
| Water | 12/12 | 11/12 |
| Drainage | 12/12 | 12/12 |
| Streetlights | 12/12 | 10/12 |
| Other | 12/12 | 12/12 |

These results measure category selection on written examples. They do not measure the full submission workflow. The fallback defaults to Other on missing or conflicting keywords, including a streetlight report that mentions a playground. Keep ambiguous cases reviewable. See [photo results](URBAN-EVALUATION.md) for separate visual tests.

## Original audit

Development copy · 29 December 2026

## What was measured

The original [evaluation file](../ml/evaluation.json) contained 36 hand-written, single-issue complaints with six examples per category and six per writing style. The [runner](../ml/evaluate.py) rejects normalized duplicates within the set and exact normalized matches with the training inputs. The original Python classifier trained on 487 entries, including 485 distinct normalized strings. Phrases and vocabulary can overlap. These examples were written for the project and have no independent municipal labels.

For each example, the runner calls the real Flask prediction endpoint in process and the actual Node keyword fallback. A correct result means the predicted category exactly matches the assigned label. The score includes Other, which is also the fallback default. It does not measure routing approval, priority, photo relevance or the ability to reject unrelated input.

| Writing style | Python classifier | Keyword fallback |
|---|---:|---:|
| English | 6/6 | 5/6 |
| Hindi | 6/6 | 6/6 |
| Marathi | 6/6 | 6/6 |
| Romanized Hindi or Marathi | 6/6 | 6/6 |
| Misspelled English | 5/6 | 4/6 |
| Mixed scripts | 6/6 | 6/6 |
| **Overall** | **35/36 (97.2%)** | **33/36 (91.7%)** |

| Actual category | Roads | Waste | Water | Drainage | Streetlights | Other |
|---|---:|---:|---:|---:|---:|---:|
| Python correct out of six | 6 | 6 | 5 | 6 | 6 | 6 |
| Fallback correct out of six | 6 | 6 | 5 | 6 | 4 | 6 |

**Observed errors.** The classifier returned Drainage for “watr suply stopd whole block” with a model score of 0.5858. Water was expected. The fallback returned Other on that example and on two streetlight examples. These cases remain in the evaluation set. Changing training data to include those exact cases would compromise the comparison.

## Model behavior

The Python pipeline combines word TF-IDF, character fragments and phrase features with Multinomial Naive Bayes. Its score belongs to this classifier. Qwen separately considers context, active issues and impact. When they disagree the combined result drops the text confidence to zero and asks for review. A citizen decides whether to submit for manual review.

| Local component | Check performed | Result |
|---|---|---|
| Qwen3-VL 8B Instruct | One selected example per writing style, including the Python error | 6/6 active issue and category pairs correct |
| Qwen vision | Blank white 320 × 320 image | Unclear photo |
| ONNX photo-origin model | In-memory white PNG submitted to Flask | HTTP 200 and a score returned |
| Repair comparison | Automated workflow and response handling tests | No live labeled repair-pair accuracy estimate |

The six Qwen examples are a selected subset of the 36. Do not add the scores or describe them as overall system accuracy. A white image only checks one rejection case. The origin model cannot establish authenticity. An independent photo evaluation still needs labeled civic, unrelated, ambiguous and generated images plus matched and mismatched before-and-after pairs.

## Audit findings and corrections

| Area | Finding and action |
|---|---|
| Photo validation | Citizen and repair upload controls now share the same file rules with the API. Empty or unsupported repair files are rejected before preview. The server still decodes and validates image contents. |
| Image screening | An out-of-range negative score could previously clear a photo. Invalid scores now return an unchecked result for review. |
| Prediction input | Flask now returns HTTP 400 for missing, blank and non-string complaint text instead of classifying coerced values or raising a server error. |
| Language coverage | 536 translation entries contained both Hindi and Marathi values. Static calls with a literal translation key had no missing entries. Dynamic messages and translation quality require human review. |
| Dependencies | Local npm dependency listing and Python package consistency checks passed. No online vulnerability scan was run. |
| Regression checks | Production build passed, 20 Node tests passed, five Python tests passed and 322 viewport checks reported zero layout errors. |

Edge ran headlessly with a disposable MongoDB instance. Browser tests used simulated AI responses, blocked external assets and covered seven screen widths. These checks do not cover every phone, physical GPS, camera access, live map tiles or assistive technologies.

## Reproduce the measurements

From the development folder with the existing virtual environment and Node dependencies installed, run these PowerShell commands.

```powershell
.\.venv\Scripts\python.exe -B -m ml.evaluate
.\.venv\Scripts\python.exe -B -m unittest ml.test_languages
npm.cmd run ai:context
```

The context check starts local Ollama if needed and stops only the instance it started. It requires cached Qwen weights. With Ollama already running, use `npm.cmd run ai:check` for the blank-image check. The [README](../README.md) covers the separate workflow and browser test requirements.
