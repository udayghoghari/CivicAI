# Phase 17 · Real-photo and repair evaluation

This local evaluation uses the development build and existing model weights. No prompts, thresholds, training data or routing rules were changed. Counts describe these inputs only. They do not establish field accuracy for Maharashtra.

## Photo classification

The Qwen column uses qwen3-vl:8b-instruct with English captions and the app's second-opinion checks. The MobileCLIP column includes the existing road classifier. Both use the normal photo cleanup path. A hint on an uncertain result does not count as a direct match. Other still needs a department decision.

| Expected result | Images | Qwen matches | Qwen uncertain | Qwen wrong | MobileCLIP matches |
|---|---:|---:|---:|---:|---:|
| Roads | 17 | 14 | 1 | 2 | 16 |
| Waste | 1 | 1 | 0 | 0 | 1 |
| Water | 5 | 3 | 2 | 0 | 2 |
| Drainage | 9 | 2 | 4 | 3 | 8 |
| Streetlights | 7 | 5 | 2 | 0 | 6 |
| **Five main categories** | **39** | **25** | **9** | **5** | **33** |
| Other | 6 | 4 | 2 | 0 | 6 |
| Unrelated | 22 | 18 | 3 | 1 | 9 |
| Insufficient evidence | 2 | 2 | 0 | 0 | 1 |
| **All inputs** | **69** | **49** | **14** | **6** | **49** |

On the 40 additional examples, Qwen matched 28, deferred six and missed six. MobileCLIP matched 30, deferred eight and missed two. On the 29 previously reviewed examples, Qwen matched 21 and deferred eight. MobileCLIP matched 19, deferred eight and missed two. Both systems matched 49/69, but they made different mistakes. The two intentionally ambiguous samples count as matches when the system returns unclear.

Qwen matched 25/39 main faults directly (64.1%). Seven of the nine uncertain cases included a correct suggestion. MobileCLIP matched 33/39 (84.6%) but recognized fewer unrelated photos directly. The app treats fallback results as advisory.

The five missed faults were two cracks and three open manholes marked unrelated. On eight open manholes, Qwen matched one and deferred four, three with a Drainage hint. MobileCLIP matched seven. Prioritize reviewing this disagreement on fresh photos of both open and covered manholes before changing routing.

**Separate Waste check.** The original 69 inputs included only one confirmed garbage issue. Before running the supplemental predictions, we visually selected five more examples of overflowing bins or spilled garbage from the same archive (sorted waste-container indices 30, 80, 108, 116 and 138, zero based). Qwen matched all five. MobileCLIP matched four and deferred one. Counting these hand-picked examples alongside the original set gives Qwen 30 direct matches, nine uncertain and five wrong among 44 main-category complaints. MobileCLIP matched 37, deferred five and missed two. These examples favor obvious garbage and should not be used to claim perfect Waste detection.

The first local Qwen classification took 102.2 seconds. The median of the next 68 was 1.68 seconds and the 95th percentile was 3.61 seconds. These times include advisory checks but exclude upload, sanitization, text classification, origin screening and drafting. Run a warm-up photo before a classroom demonstration.

### How the photos were selected

- **40 additional archive images.** The [Zenodo archive and original split](URBAN-EVALUATION.md) provided eight examples each of potholes, cracks, open manholes, ordinary roads and animals. We used the next 20 candidates in SHA-256 path order per group after the original 64. We kept the first eight with MobileCLIP similarity below 0.98 to all 320 earlier examples and all preceding selections. This reduces near duplicates but does not guarantee different sites. We used the dataset folder labels, treating animal scenes as unrelated for this test.
- **29 earlier examples.** Six [public examples](PHOTO-CHECKS.md), 17 [labeled fixtures](../ml/fixture-sources.json) with checksums and six ordinary traffic or bin controls from the archive. These guided earlier development. The two ambiguous water scenes are scored separately. The remaining examples include five damaged benches or signals, a sixth public fixture, and examples from the five main categories.
- The sixth ordinary-road image shows uneven paving around a closed manhole. Qwen returned Drainage. We kept the original ordinary-road label and counted a mismatch. This is a disputed example rather than reliable evidence of a false alarm.

## Language and screening checks

The Flask text classifier matched 72 of 72 local examples. The JavaScript fallback matched 69 of 72, missing two Streetlights examples and one Water example. All five language unit tests passed. These are regression checks on previously used wording.

The local Flask origin detector returned 57 low-signal, five uncertain and seven flagged results on the 69 cleaned images. The archive includes artwork. There is no independently verified real-versus-generated ground truth. These are screening outcomes, not a detector accuracy score.

For a controlled check we supplied the correct, high-confidence text category for each main fault. The submission policy paused all 14 uncertain or conflicting photo results. With actual screening scores, 19 of 39 could proceed without that review prompt. In a separate check we deliberately changed the text and selection on the 25 direct matches. All 25 conflicts paused submission. These checks exercise the decision function with simulated text, not end-to-end user submissions. A pause lets the citizen correct the report or request manual review.

## Before-and-after evidence

The [two repair panels and their credits](URBAN-EVALUATION.md) cover a road shoulder and resurfacing. Each panel supplies two views. Reversal, compression and reuse checks on these images are related tests, not independent repairs.

**25 of 26 checks met their decision criteria.** The extended test exits with a failure for the JPEG paving example. The main seven-case repair test passed. Those seven are included in the 26.

| Check | Passed | Observed decision |
|---|---:|---|
| Original shoulder and resurfacing pairs | 2/2 | Both fixed |
| Same two pairs after JPEG quality 80 and app cleanup | 1/2 | Shoulder fixed, resurfacing incorrectly marked different site |
| Reversed pairs | 2/2 | Neither accepted as fixed. The shoulder was uncertain. Resurfacing was incorrectly described as another site. |
| Different road plus one unrelated site per main category | 6/6 | Different site |
| Original photo reused, including recompression | 6/6 | Duplicate |
| Earlier repair evidence reused, including recompression | 6/6 | Reused repair |
| Missing or unreadable original | 2/2 | Missing original |

The reversed pair test asks whether the system refrains from accepting a repair. It can pass even when the reason is wrong. The genuine paving pair failed after JPEG processing, so compression can change a decision even when the site is unchanged. A useful next test would compare several camera angles and compression levels at the same site.

**Coverage gap.** Only two distinct successful repairs were available, both roads. The other four categories have negative controls only. No verified partial or unchanged same-site repair was available. Do not present 25/26 as a repair accuracy percentage.

An uncertain or mismatched result requires the officer to acknowledge the warning and provide a note. Duplicate and reused proof are blocked. Citizens can confirm or reopen a repair. Keep this human check, especially for leaks or electrical service that a still image cannot establish.

## Reproduce in the development folder

Start with the existing local photo archive, 320 cached urban feature rows, six control images, labeled fixtures, public examples, two repair panels and installed model files. The [earlier evaluation](URBAN-EVALUATION.md) describes these inputs. Photo data and raw test output stay in the ignored ml/photo-samples directory. The commands below do not train a model or use the project database.

```powershell
.\.venv\Scripts\python.exe -B -m ml.evaluate
.\.venv\Scripts\python.exe -B -m unittest ml.test_languages
.\.venv\Scripts\python.exe -B -m ml.phase17
npm.cmd run ai:phase17
.\.venv\Scripts\python.exe -B -m ml.phase17 --screen
npm.cmd run ai:phase17 -- --live
npm.cmd run ai:phase17 -- --waste
npm.cmd run ai:phase17 -- --waste --live
node scripts/phase17Summary.cjs --csv
npm.cmd run ai:repairs -- --extended
```

The [per-photo results](phase17-results.csv) include file hashes and predictions. The summary verifies identical inputs across the three main runs and the two supplemental runs. The SHA-256 column identifies the original input. Blank origin scores indicate photos outside the main screening run. A missing model, incomplete run or failed comparison must be investigated separately. For a new assessment, use fresh photos and a new split. Preserve this run as a regression reference.
