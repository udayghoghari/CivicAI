# CivicAI

[Project report and diagrams](docs/PROJECT.md) · [Audit and AI evaluation](docs/EVALUATION.md) · [Classroom demo](docs/DEMO.md)

[Role workflows](docs/CivicAI_Flowcharts.md) · [Complaint flowchart](docs/CivicAI_Report_Flowchart.svg) · [Start and stop commands](docs/CivicAI_Commands.txt)

[Phase 17 real-photo and repair test results](docs/PHASE-17.md)

[Urban photo dataset and repair checks](docs/URBAN-EVALUATION.md)

[Phase 10 photo checks, sources and limitations](docs/PHOTO-CHECKS.md)

## Code structure

- `shared/departments.json` maps complaint categories to default departments. The form, API, database schema, demo data and JavaScript AI checks use this mapping. Training examples and visual prompts still need separate updates when adding a new category.
- `src/components/` contains the location dropdowns, photo picker and complaint details. The screens in `src/` combine these components.
- `src/hooks/` handles text suggestions, photo analysis and loading private evidence.
- `src/styles.css` and `src/workspace.css` load the files in `src/styles/` in cascade order.
- `server/src/routes/complaints.js` defines URLs and access checks. The controllers in `server/src/controllers/` handle submissions, queries, community support and repairs.
- `server/src/services/` holds classification, duplicate matching, complaint deadlines and repair checks. `server/src/middleware/upload.js` handles photo uploads.

## Dashboard and navigation

The four tiles open filtered lists. The chart groups reports by submission date and counts how many of those reports are currently resolved. It uses bars when at most half the days have submissions, and lines for busier periods. Select 7, 14, 30 or 90 days. Tap the chart or use the arrow keys to inspect a date. New demo complaints span several dates. Repeating setup preserves existing dates.

On phones, the bottom shortcuts follow the signed-in role. The menu still contains every destination and sign-out. Back or Escape closes complaint details and keeps the previous filter. Forward reopens the report after the API checks access.

## Current demo workflow

1. The citizen completes three steps. Use Back or the completed step labels to revise a report. Unsaved details and the photo stay in memory while switching steps. Leaving the form or reloading clears the draft.
   - **Issue details** — Take or select one JPG, PNG or WEBP photo up to 10 MB. Optionally select **Analyze photo** for an editable draft. Add a title, description and category, or let CivicAI choose the category. English, Hindi, Marathi and mixed-language complaints are supported.
   - **Location** — Choose the city, locality and any required sector. Add a landmark or map pin if useful. Check the profile display settings before submitting. Use a public landmark for the issue location. Never enter your home address.
   - **Review** — Check the image, text, location and reporter display settings. Look for similar reports. Only **Submit report** starts submission. The server repeats the checks even if photo analysis was skipped.
2. When category, text, photo or origin checks disagree or are uncertain, submission pauses without saving a report. The citizen can apply a suggested category, edit the draft, or explicitly choose **Submit for manual review**. Applying a suggestion only updates the dropdown. Submit again to run the checks. Clear matches go to the department. Only the citizen's explicit request creates a Municipal Officer review task. Department Officers cannot access held reports.
3. In All complaints, choose Manual review, confirm the category and choose a department. Completing review releases the pending report to that team.
4. A Department Officer or a Municipal Officer must attach an after-photo when changing a report to Resolved. Older reports marked Awaiting repair photo need an upload before the citizen can confirm the fix. The citizen can also explain what remains and reopen it to In Progress. Resolved totals include repairs awaiting confirmation.
5. New and reopened reports use the priority windows in `shared/priorityHours.json`. Low gets 7 days, Medium gets 3 days and High gets 24 hours. Each window includes time in manual review. A priority change before expiry recalculates the target from submission or reopening. A change can make an older report immediately overdue. The server checks on startup and every minute. It adds one in-app warning at 75% and escalates a missed target once to the Municipal Officer at High priority. Resolved reports stop the clock. Reopening starts a fresh window. Existing deadlines remain until reprioritisation or reopening. The former CIVICAI_TARGET_DAYS setting no longer applies.

## Reading AI results

The preview and saved complaint use the same analysis panel. **Categories agree** means the photo and description suggest the same category. It does not certify the report. A conflicting selection can be changed before submission. The server still runs its own checks and asks the citizen before routing an uncertain report to a Municipal Officer.

- **Photo relevance** shows Qwen's evidence label and scene. Qwen supplies no percentage. MobileCLIP can suggest a possible category for an ambiguous public scene or provide a preliminary result if Qwen is unavailable. Neither overrides the selected category or clears a report for routing.
- **Description** identifies the trained classifier's category beside its score. A separate warning appears if the text models disagree.
- **Photo origin** is a separate detector signal. It cannot establish authenticity. An unavailable check has no percentage.
- **Repair comparison** describes what appears to have changed at the site. If the photos are inconclusive, Department Officers can replace the evidence or explain their on-site check. Citizens still confirm or reopen repairs.

## Notifications and overdue complaints

Choose All, Unread or Escalations in the bell panel. Citizens with community alerts can also filter by My areas or Following. Mark shown as read in Escalations leaves unrelated alerts unread. An escalation is a historical event, so it can appear after a complaint is resolved.

Complaint details flag deadlines once 75% of the available time has passed and show the exact deadline and escalation time in the device's local time. Activity shows the newest five events first. Switch to Oldest first to see how the complaint started, or expand the timeline to read every update.

The bell shows up to 30 recent activity entries visible to the signed-in account, excluding their own authored updates. Opening an alert loads the current complaint. Read status is stored separately for each account. The visible app checks every 30 seconds and when the bell opens.

The API checks deadlines on startup and once a minute. Each overdue Pending or In Progress report moves to High priority once per deadline. The activity entry alerts Municipal Officers without changing department, ownership or manual review permissions. Resolution stops escalation. Reopening resets the timer and keeps the history. Existing records without a deadline are skipped.

## Community support and duplicate suggestions

Search by issue or area, then filter by city and category. The All, Supported and Your reports counts follow the current filters. Choose Most supported to sort by votes. The duplicate prompt shows your draft alongside the existing report and explains the match before you decide whether to support it or submit separately.

Every new routed report appears in Community reports. Older private reports stay private. Citizens see the reference, title, category, issue city, area, sector, status, priority and support count. Descriptions, photos, exact pins and street details stay out of community summaries. Resolved summaries stay visible with voting closed. Another citizen can support an open issue once. The first vote raises Low to Medium and the third raises priority to High.

Under **My profile**, citizens can enable **Anonymous mode** and save to receive a stable alias such as Anonymous123456. Department Officers and other citizens see that alias on new reports. The Municipal Officer can check the reporter’s identity and contact details. When anonymous mode is off, Department Officers see the reporter’s name. Showing the name and profile area or sector to other citizens requires separate opt-ins. Anonymous mode clears both. Existing reports retain their original settings. Never include identifying details in complaint text, images or notes.

The private profile summary counts submitted, resolved and still-open reports belonging to the signed-in citizen. Supporting another citizen's complaint does not count as filing it. Reopened issues count as open.

While composing a report, CivicAI compares the draft title, description and address against shared open titles in the same city, locality and category. Different sectors require approximate pins within 100 metres. Reports over 250 metres apart are excluded when both have pins. Up to five candidates appear with match reasons. Analyze photo adds a visual fingerprint to the preview. Submission checks the uploaded image again even if the preview was skipped.

A strong match pauses submission. The citizen can review the draft, support another citizen's issue instead, or submit separately. No records are merged. To demonstrate this, use two citizen accounts and a shared open report with the title “Pothole near school”. In the second account enter “शाळेजवळ खड्डा आहे” with the same category, locality and nearby pins.

## Area and sector subscriptions

Open **My profile → Area subscriptions → Add area**. Select a city and locality. Keep **Whole area** to include issues without a sector, or choose **Choose sectors** and enter one or more sectors. Kharghar also has numbered buttons from 1 to 46. For other locations, enter comma-separated numbers or names. Add another area as needed, then select **Save profile**. To unsubscribe, remove the area and save again.

**My areas** filters Community reports and the community map using the saved city, locality and sectors. Existing visibility and map expiry rules still apply. These settings are private and independent of the reporter's displayed locality. Choose **Area alerts** in the profile and save. The default is all new public issues and important status changes in your saved locations. Choose **High priority and escalations only** for newly reported High issues, promotions to High and escalations. **Off** silences area alerts without removing saved filters.

## Following a complaint

Select **Follow** on another citizen’s open report in Community reports or on a community map card. Use **Following** to find it again. Following does not cast a vote. Use **+1** separately if the issue affects you. A follow remains active after resolution so a reopening can be reported. **Unfollow** removes that subscription. Independent area alerts still apply.

The bell combines overlapping matches into one update. A community alert opens the shared summary without exposing private notes. These are in-app updates, not push messages or emails.

## Complaint map

Citizens open **Map** to see the **Community map**. Filter by city, area, sector, category and status. Each icon represents a category. Red means Pending, orange means In Progress, green means Resolved and purple means Escalated. The status label is also shown in the list. Select a numbered marker to choose among nearby reports. Select a pin or list entry to view a summary and add +1 to another citizen's open report. Green pins leave the community map and heatmap 24 hours after resolution. They remain in complaint history and Community reports. Reopened issues return. The visible map checks for changes every minute. **Refresh** retrieves current statuses. **Heatmap** counts each report individually. **Recenter map** fits the filtered results. If street tiles fail to load, use the list below the map.

The server returns the centre of a 0.002° grid cell for each community pin, roughly 200 metres across in Maharashtra. Reports awaiting manual review and private reports remain off the community map. **My pinned reports** uses the citizen's own precise issue locations. The grey marker indicates a report awaiting review in authorised views.

Choose Use my location or Place on map when reporting. On a phone connected over plain HTTP, use the manual option if the browser blocks location access. Zoom in before placing the pin. Street tiles require internet access and are requested from OpenStreetMap. Department Officers see routed reports within their department and jurisdiction and Municipal Officers see all. Unpinned reports stay in the regular complaint lists. Community summaries exclude exact coordinates, photos, descriptions, addresses and voter identities.

The text model combines word, spelling and phrase features, including examples from `ml/phrases.json`. Accuracy on unseen examples has not been measured. Use fictional reports and non-sensitive photos in demonstrations. Uploaded files are served directly by URL.

## Repeat the demo checks

Keep local MongoDB running. From the CivicAI folder in PowerShell, run

```powershell
npm.cmd test
.\.venv\Scripts\python.exe -X utf8 -m unittest discover -s ml
npm.cmd run build
```

The JavaScript tests cover matching, routing rules, permissions, seeding twice, repair evidence, and voting. The workflow test starts a temporary API on loopback and uses a randomly named database on local MongoDB port 27017. It removes its test database and sample upload on completion. The Python tests exercise the multilingual text classifier. Check camera access, GPS and image predictions separately on the demo device.

CivicAI is a Maharashtra-focused Semester 1 mini project prototype for reporting neighborhood issues, routing them to civic departments, and tracking progress. Users can view and update a basic account profile, including contact details and (for citizens) community location. The city dropdown follows the Maharashtra Directorate of Municipal Administration's current municipal corporation list. The report form captures city, area, and sector separately, with custom entries; Navi Mumbai's Kharghar area offers numbered sectors 1–46 plus custom sector names. CIDCO's divisional listings cover Kharghar sectors 1–45, while its nodal plan also marks sector 46. Department Officer dashboards show complaint totals city-wise and sector-wise.

Location reference sources: [Maharashtra Directorate of Municipal Administration corporation list](https://mahadma.maharashtra.gov.in/en/list-of-corporation-2/?dma_tab=regional), [CIDCO Kharghar Nodal Plan](https://cidco.maharashtra.gov.in/Upload/20250612054855427.pdf), and [CIDCO divisional jurisdiction listing](https://cidco.maharashtra.gov.in/pdf/RTI_Department/173320570248069_172173527623909PIOAPIOList-BldgwiseforSystemDept080220241.pdf). The project uses React, Express, MongoDB, and a small Python text classifier.

## What the prototype includes

- Citizen sign up and sign in, complaint submission with one required photo, and personal status tracking.
- Municipal Officer review, category and priority correction, department assignment, Department Officer assignment, and overview analytics.
- Department Officer queue scoped to their department and assigned areas, with status updates and citizen-facing notes.
- Municipal Officers and Department Officers can filter the current results by priority and assignment, or sort open work by deadline. Reset filters keeps the search and status tab. Municipal Officers can also filter by department.
- During manual review, check the category and choose a department. The suggested department is optional. Switching departments selects the most specific eligible officer when there is a single best match. A tie or a gap leaves the selection unassigned. The Municipal Officer can also choose Unassigned.
- A TF-IDF + Multinomial Naive Bayes model that suggests one of six complaint categories. Municipal Officers can correct the suggestion.
- A small local ONNX image screening model that flags possible AI-generated photos for Department Officer review. It is not proof of authenticity and never auto-rejects a report.
- Local Qwen3-VL 8B describes the photograph in the selected interface language and suggests a category. The model receives a resized photo without metadata. CivicAI compares that independent result with the complaint text and chosen category. The model reports clear or uncertain evidence, without an invented probability. Unrelated or uncertain results prompt the citizen to edit or request Municipal Officer review.
- Local Qwen reads the title and description independently of the photograph and the trained Python classifier. The percentage shown belongs to the trained classifier. Qwen estimates routine maintenance (Low), service disruption (Medium) or immediate danger (High). Electrical warnings have a separate rule. When Qwen is offline, keyword rules estimate priority and Municipal Officers review the submission. The original suggestion stays visible after a priority change.
- Seeded demonstration accounts and sample complaints.

Complaint category boundaries used by the sample data and classifier:

- **Roads:** potholes, damaged or cracked pavement, crumbling asphalt, and loose road gravel.
- **Waste:** visible garbage, litter, trash bags, dumped rubbish, and overflowing garbage bins.
- **Water:** drinking-water supply pipes, taps, low pressure, leaks, and interrupted supply.
- **Drainage:** storm drains, sewers, sewage, blocked drains, and street flooding.
- **Streetlights:** broken lamps, dark roads, and public streetlight outages.
- **Other:** civic repairs that do not fit those five categories, such as damaged park benches or playground equipment.

This is an academic demonstration only. It does not submit reports to a municipal authority or guarantee that a reported issue will be resolved. Use fictional or anonymized data in demonstrations.

## Responsive layout checks

The browser checks cover Citizen, Municipal Officer and Department Officer screens at seven viewport widths from 320 to 1440 pixels. They also exercise keyboard navigation, focus after closing header panels, the mobile drawer, touch targets on the bottom navigation and the reduced motion setting. To skip the navigation with a keyboard, press Tab at the start of a workspace page and activate Skip to content. Escape returns focus from a header panel to its button.

On Windows with Edge and local MongoDB, run these PowerShell commands from the project folder. The browser check uses a new temporary database, deletes that database on exit and prints a temporary directory containing demo screenshots. It blocks external resources, including map tiles and hosted fonts.

```powershell
npm.cmd run build
npm.cmd install --prefix "$env:TEMP\civicai-layout-check" --no-audit --no-fund --ignore-scripts playwright-core@1.56.1
$env:NODE_PATH = "$env:TEMP\civicai-layout-check\node_modules"
node scripts/checkLayout.cjs
```

## Requirements

- Node.js 20.9+ on the 20.x line, or Node.js 22+ with npm. Tested on Node.js 26.15.
- MongoDB running locally or a MongoDB connection string
- Python 3.10 or later for the ML service

## Run locally

1. Copy `.env.example` to `.env` and set a random `JWT_SECRET` (at least 32 characters) and seven distinct random `DEMO_*_PASSWORD` values (16–72 ASCII characters). Keep .env private.
2. Install the JavaScript dependencies:

   ```sh
   npm install
   ```

3. Create and activate a Python virtual environment, then install the ML dependencies:

   ```sh
   python -m venv .venv
   # Windows PowerShell: .venv\Scripts\Activate.ps1
   # macOS / Linux: source .venv/bin/activate
   pip install -r ml/requirements.txt
   ```

   Install [Ollama for Windows](https://ollama.com/download/windows) on the host laptop. Enable [local-only mode](https://docs.ollama.com/faq) with `"disable_ollama_cloud": true` in the user's `.ollama/server.json`, then restart Ollama. Keep the default loopback listener. Download the local model once with `ollama pull qwen3-vl:8b-instruct` (around 6.2 GB). No paid API key is needed. Run `npm.cmd run ai:check` to test inference with a blank image. The first request loads the model into memory.

   The API connects only to `127.0.0.1:11434` for Qwen. A phone connects to the CivicAI website, never directly to Ollama. If Qwen fails, cached MobileCLIP weights provide an optional preliminary suggestion, and the citizen can request Municipal Officer review. The Python service uses cached image-origin weights separately. These two auxiliary models use the local caches on this laptop. If the caches are missing, the affected checks remain unavailable until their weights are restored. No model downloads occur during complaint intake. Street map tiles still require internet access.

4. Start MongoDB. With the API environment configured, seed the demo data:

   ```sh
   npm run seed
   ```

5. In separate terminals, start the API, client, and ML service:

   ```sh
   npm run server:dev
   npm run client:dev
   python ml/app.py
   ```

   Or run the client and API together with `npm run dev`, while starting the ML service in another terminal.

6. Open [http://127.0.0.1:5173](http://127.0.0.1:5173).

## Share a demo on the same Wi-Fi

For a temporary demo to another laptop on the same private Wi-Fi, use two PowerShell windows on the host laptop.

In the first window, build the client and start the LAN server:

```sh
npm.cmd run build
npm.cmd run start:lan
```

The LAN command reuses Ollama or starts it in the background on `127.0.0.1:11434` with cloud features off. It checks for the local Instruct model without downloading anything. The first photo loads the model. An existing Ollama instance is left running when CivicAI exits. Development mode and plain `npm start` still require opening Ollama separately.

In the second window, keep the Python ML service running:

```sh
.\.venv\Scripts\python.exe ml\app.py
```

The Python service is needed for text category suggestions and AI-generated-image screening; the image-category model runs inside the API. On the host laptop, use `ipconfig` to find its Wi-Fi IPv4 address. On the other laptop, open `http://HOST-IP:5000`, replacing `HOST-IP` with that address. Keep MongoDB on the host's loopback interface; other laptops use CivicAI's API and never connect directly to the database. Stop both CivicAI processes after the demo with `Ctrl+C`.

## Demo accounts

For an existing installation, start local MongoDB and run `npm.cmd run officers` once from CivicAI. This creates missing Department Officer accounts only. It preserves existing passwords, jurisdictions, assignments and complaint records. New officers initially cover their whole department. Use **My profile → Officer jurisdiction** as a Municipal Officer to narrow coverage. For a fresh installation use `npm.cmd run seed` to include all seven accounts and sample complaints.

Choose **Department Officer** under **Explore the demo**, select the complaint category and enter the matching password from the local `.env`. Then click **Try demo**. The password key uses the email prefix in uppercase, for example `DEMO_STREETLIGHTS_PASSWORD`. Other has no dedicated demo officer. Municipal Officers can review those cases and choose an appropriate department.

After updating, rebuild the client and restart the API. Sign in again. Sessions use tab storage and expire after eight hours. New photos are resized and stripped of metadata. Existing originals remain on disk and are sanitized on delivery. Keep server/uploads and the database private. LAN mode uses HTTP, so use test data on a trusted network only.

| Role | Email |
| --- | --- |
| Municipal Officer | `admin@civicai.local` |
| Roads Department Officer | `roads@civicai.local` |
| Water Department Officer | `water@civicai.local` |
| Sanitation Department Officer | `waste@civicai.local` |
| Drainage Department Officer | `drainage@civicai.local` |
| Electrical Services Officer (Streetlights) | `streetlights@civicai.local` |
| Citizen | `maya@civicai.local` |

## API outline

- `POST /api/auth/register` and `POST /api/auth/login`
- `GET /api/complaints`, `POST /api/complaints`, and `GET /api/complaints/:id`
- `GET /api/complaints/stats` (Municipal Officer and Department Officer)
- `GET /api/complaints/staff` (Municipal Officer)
- `PATCH /api/complaints/:id` (Municipal Officer and Department Officer)
- `GET /api/complaints/community`, `POST /api/complaints/nearby` and `POST /api/complaints/:id/support` (citizens)
- `POST /api/complaints/suggest-category` and `POST /api/complaints/verify-image` (citizens)
- `POST /api/complaints/:id/feedback` (reporting citizen)
- `GET /api/auth/me` and `PATCH /api/auth/profile`
- `GET /api/notifications` and `POST /api/notifications/read`
- Local ML service on port 8000 accepts `POST /predict` and `POST /verify-image`.

The API uses role checks on protected routes. Citizens can only list and view their own complaints, and Department Officers can only access routed complaints within their department and geographical coverage.

## Department Officer jurisdiction

As a Municipal Officer, open **My profile → Officer jurisdiction**, choose a Department Officer, then select **Selected areas and sectors**. Add a city and locality. Choose the whole area or specific sectors, then save. Department Officers can check their coverage on their own profile. Existing accounts start with **Entire department**. No reseeding is needed.

Changing coverage can remove assignments from open complaints. Check the **Unassigned** filter after saving. Changes apply to the next request. Refresh any queue already on screen.
