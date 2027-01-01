# Phase 10 · Local photograph evaluation

This page records the initial checks. See [the follow-up evaluation](URBAN-EVALUATION.md) for the trained MobileCLIP fallback and genuine road repair pairs.

## Results

The comparison used English scene descriptions and the same 14 accepted inputs before and after changes. Half of them were unrelated images. These examples guided prompt changes, so they cannot estimate accuracy on unseen submissions. No model weights were retrained.

| Input | Original Qwen | Final primary result | Optional second opinion |
|---|---|---|---|
| Public road damage and local water-filled pothole | Roads on both | Roads on both | — |
| Overflowing trash bin | Waste | Waste | — |
| Water main under a barrier | Drainage | Unclear | — |
| Flooded road | Drainage | Drainage | — |
| Distant broken lamp | Unrelated | Unclear | Streetlights |
| Broken park bench | Unclear | Unclear | Other |
| Desk photo and six screenshots | Unrelated on all seven | Unrelated on all seven | — |

Primary exact matches stayed at **11 of 14**. Two wrong labels became uncertain results. Of the three uncertain results, two had a correct advisory suggestion. These are not automatic matches. The remaining water-main example shows wet pavement but obscures the source. Request a closer photo or citizen-selected manual review. The separate MobileCLIP run improved from 11 to 12 exact matches after adding screenshot descriptions. It remained uncertain on the public road and water-main photos.

The app checks English, Hindi and Marathi scene descriptions for water or drainage cues. Missing cues can downgrade a result. Wording outside the current vocabulary can also trigger review. Only ambiguous public scenes receive a second opinion. Screenshots and personal objects cannot gain a civic category through that step.

## Repair evidence

The original comparison treated a screenshot containing the pothole as a view of the same location. The revised comparison checks the whole after-image first. In live checks, the screenshot, desk photo and a different road scene returned a site mismatch. Reusing the identical original returned a duplicate before inference. All four were negative checks. There were no verified successful repair pairs, so repair detection accuracy remains unmeasured.

For a stronger evaluation, collect new independently labeled examples per category, including genuine same-site repairs, dry and wet roads, indoor tiles, visible pipe leaks and intact streetlights. Keep those examples separate from prompt development. Track wrong categories, abstentions, and confirmed repairs separately.

## Public examples

The six files below form a small diagnostic set. Each title links to its Wikimedia Commons file page. The original JPEGs were saved locally under `ml/photo-samples/` with shorter names and no changes to their contents. Git ignores this directory. To restore it on another machine, download each original with the filename in the first column. Preserve the credits and applicable license if redistributing the files.

| Local filename | Original and author | License |
|---|---|---|
| Roads.jpg | [Road pothole](https://commons.wikimedia.org/wiki/File:Road_pothole.jpg) by Antorsu10 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Waste.jpg | [Overflowing rubbish bin, Zwijndrecht](https://commons.wikimedia.org/wiki/File:Overflowing_rubbish_bin,_Zwijndrecht_%282023%29_01.jpg) by Donald Trung Quoc Don | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Water.jpg | [Burst water main](https://commons.wikimedia.org/wiki/File:Burst_water_main_-_geograph.org.uk_-_6679915.jpg) by Bill Kasman, Geograph | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| Drainage.jpg | [Flood affected road](https://commons.wikimedia.org/wiki/File:Flood_affected_road.jpg) by KEmel49 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Streetlights.jpg | [Broken lamppost on A899 Livingston Road](https://commons.wikimedia.org/wiki/File:Broken_lamppost_-_streetlight_collision_on_A899_Livingston_Road_-_geograph.org.uk_-_990599.jpg) by Simon Johnston, Geograph | [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) |
| Other.jpg | [Broken bench, Briant Pond Park](https://commons.wikimedia.org/wiki/File:Broken_bench_Briant_Pond_Park_Summit_NJ_2009.jpg) by Tomwsulcer | [Public domain](https://commons.wikimedia.org/wiki/File:Broken_bench_Briant_Pond_Park_Summit_NJ_2009.jpg#Licensing) |

The source descriptions establish the intended labels. A hidden water main and a distant damaged lamp are particularly hard to identify from the pixels. The model sees only the sanitized photograph. It receives no filenames, labels, GPS coordinates or complaint text.

## Running the checks

From the project folder with the local model weights installed, use PowerShell.

```powershell
npm.cmd run ai:photos
npm.cmd run ai:photos -- --clip
```

The first command checks Qwen via loopback. The second uses cached MobileCLIP weights. The runner reports each prediction separately and counts missing images or model failures. It does not start MongoDB or create complaints. To supply your own labeled files, pass one argument per example.

```powershell
npm.cmd run ai:photos -- "Roads=C:\Samples\hole.jpg" "Unrelated photo=C:\Samples\desk.jpg"
```

The extended check also used a local pothole photo, a desk photo and six app screenshots. These eight inputs remain outside the public set. A ninth local file was HEIF with a PNG extension and failed the normal upload format check. It is excluded from both model denominators.
