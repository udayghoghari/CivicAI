# CivicAI classroom demo

## Five department accounts

For a previously seeded database, run `npm.cmd run officers` once with MongoDB running. In Explore the demo choose Department Officer and a category. Use the corresponding private password from .env.

| Category | Department | Sample issue |
| --- | --- | --- |
| Roads | Roads & Transport | Pothole in Kothrud |
| Waste | Sanitation | Missed collection in Baner |
| Water | Water Supply | Leaking pipe in Hadapsar |
| Drainage | Drainage | Blocked drain in Shivajinagar |
| Streetlights | Electrical Services | Broken lamp in Aundh |

Use two tabs to compare queues. Check that the Drainage officer cannot open the Streetlights report. If a demo issue is missing, check the officer's assigned areas. The upgrade preserves prior restrictions.

## Opening explanation

“CivicAI helps a citizen report a public problem in English, Hindi or Marathi. It compares the written complaint with a photograph and suggests a department. If the evidence conflicts, the citizen can correct the report or request a Municipal Officer's review. Department Officers upload evidence of the repair and the citizen decides whether the issue is fixed.”

## Start on the development laptop

Use the existing installation with local MongoDB running. Open two PowerShell windows in the CivicAI folder.

**Window 1 — language classifier and image screening**

```powershell
.\.venv\Scripts\python.exe ml\app.py
```

**Window 2 — build and start the web app**

```powershell
npm.cmd run build
npm.cmd run start:lan
```

Wait for the API to listen on port 5000. Open http://127.0.0.1:5000 on the laptop. For a phone on the same trusted network, run `ipconfig` in another window and use the laptop's active Wi-Fi IPv4 address with port 5000. Network isolation can block this. Use the laptop as the backup. LAN traffic uses plain HTTP, so demonstrate with sample data.

Use the demo account selector and the matching password from the local configuration. Keep credentials off the projector. Seed only when setting up an empty demo installation. Rehearse with your own non-sensitive sample photos and warm up the model before presenting.

## Five-minute walkthrough

| Time | Show | Explain |
|---|---|---|
| 0–1 min | Citizen dashboard, language picker and complaint form | Choose a Maharashtra locality. Add one photo. Show how the citizen edits a suggested description. |
| 1–2 min | A pothole photo with Waste selected | If CivicAI flags a mismatch, demonstrate correction or explicitly request review. Keep a prepared pending example in case inference is slow. |
| 2–3 min | Municipal Officer manual review | Confirm Roads, route to Roads & Transport and assign a Roads Department Officer. Explain the deadline and the escalation history. |
| 3–4 min | Department Officer queue and repair evidence | Start work. Compare a genuine after-photo with the original. Show why uncertain evidence requires a Department Officer note. |
| 4–5 min | Citizen activity, map and support | Show the update, confirm the repair or reopen with a reason. Use a separate open report from another citizen for +1 support. |

Use separate browser sessions or sign out between roles. A new complaint with uncertain evidence pauses until the citizen chooses what to do. Do not promise a particular model output. If the projector has no internet, use the report list under the map.

## Demonstrate identity protection

1. Show the citizen's submitted, resolved and open counts on **My profile**. Enable **Anonymous mode** and save. Note the generated alias.
2. Submit a fictional complaint with a non-identifying title. Choose a public landmark for the issue. The profile does not need a home address.
3. Open the complaint as the Municipal Officer. Check the reporter details and complete any pending review.
4. Open the routed complaint as a Department Officer. Show the alias and the activity timeline.
5. In another citizen account, find the reference in Community reports. Show the alias, sector and support count. After resolution, refresh the page and show **Voting closed**.

## Demonstrate area subscriptions

1. In **My profile**, add Navi Mumbai, Kharghar. Select sectors 20 and 21. Add a second locality with **Whole area**, then save.
2. Reopen the profile to verify the saved choices. Select **My areas** in Community reports and on the community map. A matching issue without a pin appears only in the list.
3. Remove one area and save. Check the remaining selections. The profile location and identity settings are independent.

## Demonstrate the community map

1. Place a pin at a public landmark on a test report. Complete routing before opening the map from another citizen account.
2. Choose **Map**, filter by area or sector, and open the marker. Show the approximate location, status, priority and support count. Add +1 and check that a second vote is disabled.
3. Switch to **Heatmap**. Switch to **My pinned reports** to show how the personal view differs. A report without a pin remains in Community reports.
4. After an officer resolves the issue, refresh the community map. The green marker opens a card with voting closed.

## Demonstrate community alerts

1. Save Kharghar Sector 20 and choose **All area updates**. Use another citizen account to submit a matching report. Complete manual review if necessary.
2. Open the first citizen’s bell and select the area alert. Check that only the public summary opens. Choose **Follow** and verify that the support count is unchanged.
3. Let a Department Officer change the report to In Progress and add a note. Check for one **Work started** alert with no officer note. Mark it read and check both filters.
4. Turn off area alerts. The follow still delivers status changes. Choose **Unfollow** to stop those updates too.

## Questions to expect

**Why use two text models?** The small classifier provides a repeatable category score. Qwen checks context, including negation and multiple issues. A disagreement prompts review.

**What is the accuracy?** The Python text classifier got 35 of 36 curated category examples right. The wrong example confused a water supply interruption with drainage. Photo and repair accuracy still need labeled evaluation.

**Can the app certify a photo is real?** No. Screening gives a signal. Human review and citizen feedback remain part of the process.

**Will the app run after the laptop shuts down?** No. The laptop hosts the API, database and models. This demonstration uses local infrastructure.

## Stop

Press Ctrl+C in both running PowerShell windows. Confirm termination if prompted. An existing Ollama process and the shared Windows MongoDB service may continue running. Do not stop services used by other projects.

## Demonstrate jurisdiction on demo data

1. As Municipal Officer, open **My profile → Officer jurisdiction**. Choose Roads Department, select **Selected areas and sectors**, then add Navi Mumbai, Kharghar and Sector 20. Save.
2. As Department Officer, check the read-only profile and refresh the Roads queue. A Kharghar Sector 20 roads report is eligible. Sector 21, Pune and other departments are outside this rule.
3. In the Municipal Officer view, check the assignment choices for each location. Add Pune, Kothrud as a whole area to include the seeded pothole. Save and refresh the officer queue.
4. Restore **Entire department** for the original demo. Check unassigned work separately. Restoring coverage does not restore released assignments.
