# Photo classification and repair evidence

## Follow-up on benches and traffic signals

When the first reading is unclear or unrelated but mentions a public fixture, CivicAI can ask Qwen to inspect the image again. It sends the same image without the first caption or complaint text. The second reading has up to 90 seconds. It must identify the same object, describe physical damage and return clear evidence. Otherwise the existing advisory checks apply. Screenshots and private scenes are excluded. A direct Other result still requires a department decision.

| Test on three benches and two signals | Before | After |
|---|---:|---:|
| Qwen workflow, direct Other | 1/5 | 2/5 |
| MobileCLIP fallback, direct Other | 4/5 | 5/5 |

The Qwen comparison reused saved first readings and ran the focused checks locally on the original images with three CPU threads. The evaluation harness used the local model's 150-second timeout during cold startup. The application uses a shorter 90-second limit for a second call after the first has loaded the model. This was a component evaluation, not a complete timed upload test.

Qwen directly recognized two benches. A weathered bench and both signals remained uncertain with Other suggestions. Two ordinary intersection photos were also passed to the focused check with a generic traffic-light caption. Neither was promoted. The fallback classified five of 12 local traffic scenes as unrelated and seven as unclear. None received a fault label. The road and animal evaluation stayed at 62/76. These samples guided development. Shelter, playground and railing checks have simulated-response tests only.

The prior tables below record earlier runs. Use the fixture commands below to evaluate the current build.

## Water, street lighting and public fixtures

The [source manifest](../ml/fixture-sources.json) records 30 Commons photographs, their creators, individual licenses, file pages, image URLs and SHA-256 checksums. These are curated public photos, not a pre-labeled municipal dataset. We visually selected 15 fault examples and two ambiguous water scenes. The 13 entries with a null label were excluded. Photos stay in the ignored `ml/photo-samples/fixtures/` directory. To reproduce the evaluation elsewhere, save each labeled image from its recorded image URL under its recorded filename.

Run `npm.cmd run ai:photos -- --clip --fixtures` to check MobileCLIP. The script verifies each file before classification. The two ambiguous scenes have an expected label of Unclear photo, so they are counted separately from fault detection below.

| Visible fault | Original fallback | Revised fallback |
|---|---:|---:|
| Water leaks and bursts | 1/4 | 2/4 |
| Damaged streetlights | 3/6 | 5/6 |
| Benches and traffic signals | 3/5 | 4/5 |
| Total | 7/15 | 11/15 |

The revised fallback missed one fallen light as Roads and abstained on three faults. One of two ambiguous water photos still received a Roads label. The added prompts cover water jets, falling or tilted lamp poles, detached signals and missing bench boards. They are evaluated in separate batches to preserve existing text embeddings. These photos guided the changes. The numbers do not estimate performance on new reports.

### Live Qwen results and review suggestions

After restoring the service we ran all 17 photos sequentially in two sessions. Each saved prediction was matched to its image checksum. We replayed those Qwen predictions through the final local review rules, including the check for captions describing broken traffic signals or jets of water. The final rules were tested on saved outputs rather than another full inference run. The command for a fresh run is `npm.cmd run ai:photos -- --fixtures`.

| Visible fault | Original direct matches | Revised direct matches | Revised correct suggestions requiring review |
|---|---:|---:|---:|
| Water | 4/4 | 3/4 | 1 |
| Streetlights | 5/6 | 5/6 | 1 |
| Other | 0/5 | 1/5 | 4 |
| Total | 9/15 | 9/15 | 6 |

Direct matches stayed at 9. One burst pipe moved to review and one bench became a direct match. Initially four cases required review with three correct suggestions, and two had wrong definitive labels. In the final replay the six remaining faults all required review and received the right suggestion. Both wet-road controls stayed uncertain without a category suggestion. This is a small development set. Do not count suggestions as direct detections or treat these results as a general accuracy guarantee.

Qwen3-VL 8B Instruct runs locally through Ollama. It inspects the photo independently of the complaint text. An unclear public scene can receive a second suggestion from MobileCLIP. If Qwen is unavailable, the fallback result needs human review. The citizen can still correct a category or request review.

## What changed

We kept both vision models frozen. We trained a small logistic regression classifier on MobileCLIP image features with balanced class weights and C = 10. The app loads the exported coefficients from `server/src/services/urbanWeights.json`. It needs neither the archive nor Python training at startup.

The classifier runs only when the leading MobileCLIP prompt is Roads, Drainage or Outdoor scene. It requires a gap of at least one between the top two classifier scores. It can suggest Roads or Drainage on unclear images or flag an intact road as unrelated. An animal prediction leaves the original decision alone. These scores are uncalibrated, so the app displays no confidence percentage for this refinement.

## Data and evaluation

Rajeev Paudel, contributor Abishek Pandey, [Urban Community Issues Object Detection Dataset, v1](https://zenodo.org/records/18871460), 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The downloaded archive contained 2,518 JPEGs. Traffic lights and waste containers were excluded because their presence alone cannot establish a fault or overflowing garbage. Animal photos were treated as unrelated for this exercise. That assumption may miss a genuine animal hazard.

For each selected folder we took 64 files in SHA-256 path order and sorted the resulting filenames lexically. The first 48 per group were reserved for training. One visibly mislabeled training file, `pothole/101.jpg`, was excluded, leaving 239 training examples. We used the last 16 per group for evaluation, skipping four with cosine similarity at least 0.98 to an earlier example. This filter reduces duplication but cannot guarantee distinct sites.

| Source folder | Expected label | Evaluated | Original MobileCLIP correct | With refinement correct |
|---|---|---:|---:|---:|
| pothole | Roads | 16 | 9 | 14 |
| cracks | Roads | 16 | 13 | 13 |
| open_manhole | Drainage | 14 | 14 | 14 |
| good_road | Unrelated photo | 14 | 0 | 13 |
| animal | Unrelated photo | 16 | 1 | 1 |
| Total | | 76 | 37 (48.7%) | 55 (72.4%) |

Unclear predictions count as misses, including 15 animal photos in the initial run. These are development results on selected folders. They do not estimate citywide accuracy or performance on unseen categories.

### Follow-up with ordinary objects

We added visual descriptions for animals, working lights, intersections and ordinary bins. We also added descriptions of litter spilling from a full bin. We regenerated all 320 feature records and retained the same split and weights. The new prompt scores alone matched 46 of 76 labels. With the road classifier, the revised fallback matched 62 of 76 (81.6%), up from 55. Pothole matches rose from 14 to 16 and animal matches from 1 to 6. The other three counts stayed the same.

For a separate diagnostic check, we paired the [six public examples](PHOTO-CHECKS.md) with three traffic scenes and three bins from the same Zenodo archive. We visually checked the six controls for absence of obvious issues. They are excluded from training. For a Waste or Streetlights prediction, a stronger match to ordinary fixtures can now mark the evidence uncertain. It cannot assign a new department. If the second model is offline, the primary prediction stands.

On these 12 cases, the fallback originally returned five correct labels, four unclear predictions and three wrong labels. After the changes it returned six correct, six unclear and zero wrong. The wet road lacked clear evidence of the water source. Five ordinary scenes were also uncertain. These outcomes guided development, so the figures are not independent test accuracy.

The live Qwen workflow on the same 12 examples changed from seven correct, four uncertain and one wrong to seven correct, five uncertain and zero wrong. It recognized road damage, overflowing waste, flooding and four controls. Streetlights and Other received correct advisory suggestions. The obscured water main and two bins remained unclear. Improvements here reduced wrong labels without increasing exact matches. A single example per complaint category cannot establish per-category accuracy.

## Live Qwen check

Both before and after adding guidance on manufactured rims, Qwen matched 9 of 10 labels. It called one square open manhole Roads. It recognized the other manhole, all four damaged roads, two ordinary roads and two animal photos. This small subset cannot establish a reliable accuracy rate. Collect more independently labeled openings and potholes before changing routing rules.

### Checking a Roads prediction

When Qwen selects Roads, CivicAI now checks whether MobileCLIP suggests Drainage and the trained classifier ranks an open manhole first. These use the same image features. Agreement triggers an uncertain result with a Drainage suggestion. It does not change the citizen's selection or submit a review request. A missing or inconclusive second opinion leaves the original result in place.

To isolate this warning, we simulated a Roads prediction for every evaluation photo. The warning appeared on 14 of 14 open manholes, 0 of 16 potholes, 0 of 14 intact roads, 0 of 16 animals and 1 of 16 crack images. Visual inspection of that last file, `cracks/637.jpg`, shows an uncovered circular manhole. The table retains the original folder labels. The simulation measures the warning rule only.

### Extended live run

With Qwen and advisory checks enabled, CivicAI matched 18 of 20 expected labels. Two results needed review. Neither was counted as a correct primary label. There were no failed requests.

| Photos | Exact matches | Review needed |
|---|---:|---:|
| Potholes and cracks | 8/8 | 0 |
| Open manholes | 2/4 | 2 |
| Intact roads and animals | 8/8 | 0 |

Both uncertain results suggested Drainage, including the square opening previously labeled Roads. The water-filled pothole stayed under Roads. This run reused development examples and does not measure general accuracy.

The community regression test uses the original pothole and manhole files with a fixed Roads prediction and runs the actual local second opinion. It skips this case when the local sample files are absent. Run it with `node --test server/test/community.test.js`.

## Repair checks

The server compares each upload against the original and previous proof before calling Qwen. It checks pixels across the whole frame and in small blocks to catch rescaled or recompressed copies. Qwen then checks the site, visible original defect and observed change. A proposed fix requires another comparison of damage severity without telling Qwen which view is newer. The two calls share a model and can share mistakes. Department Officers and citizens should inspect the evidence.

The public examples below are stored locally in `ml/photo-samples/`. The test splits the first two originals into separate views in memory. It also switches their order, mixes sites and recompresses two copies. These seven cases come from only two roads.

The original comparison rejected both genuine repairs. In the final live run both were identified as fixed. The reversed shoulder returned uncertain, the reversed paving and mismatched road returned different site, and both recompressed uploads were caught as reused evidence. All seven met the test criteria. The reversed paving was actually the same site, so its rejection reason was wrong. Earlier runs were sensitive to image presentation. Keep the Department Officer check, especially for changed camera angles and non-road repairs.

| File | Original and author | Terms and use |
|---|---|---|
| pair0.jpg | [Buckhorn Road, US Forest Service Region 5 Photography](https://commons.wikimedia.org/wiki/File:2023StormRecoverySantaBarbaraCanyon-LosPadres-001_%2852992113186%29.jpg) | [Public domain mark](https://creativecommons.org/publicdomain/mark/1.0/), shoulder repair |
| pair1.jpg | [OR22, Oregon Department of Transportation](https://commons.wikimedia.org/wiki/File:Before_and_after_paving_on_OR22_%283808774559%29.jpg) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), resurfacing |
| pair2.jpg | [Sealcoating, CBCO13](https://commons.wikimedia.org/wiki/File:Sealcoating_before_and_after.jpg) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), excluded for missing landmarks |
| pair3.jpg | [Hudson Line, Metropolitan Transportation Authority](https://commons.wikimedia.org/wiki/File:%22Before%22_and_%22After%22_Photos_of_Hudson_Line_Clean_Up_%2853040066213%29.jpg) | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), excluded railway example |

## Reproduce locally

The samples folder is ignored by Git. On a fresh checkout, save the Zenodo archive as `ml/photo-samples/urban.zip` and the first two original Commons files using the local names above. Use the project virtual environment, installed Node dependencies, cached MobileCLIP and the installed Ollama model. The first command verifies the archive checksum and regenerates the classifier weights. The other commands evaluate the existing files.

```powershell
.\.venv\Scripts\python.exe -B -m ml.urban
npm.cmd run ai:urban
npm.cmd run ai:urban -- --qwen
npm.cmd run ai:urban -- --qwen --extended
npm.cmd run ai:photos -- --clip --controls
npm.cmd run ai:photos -- --controls
npm.cmd run ai:repairs
```

The Qwen option uses the first two retained examples per folder, or four with `--extended`. The repair command returns a nonzero exit code for an unexpected result or unavailable model. Run the ordinary workflow tests separately with `npm.cmd test`.
