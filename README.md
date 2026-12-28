# CivicAI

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

1. The resident completes three steps. Use Back or the completed step labels to revise a report. Unsaved details and the photo stay in memory while switching steps. Leaving the form or reloading clears the draft.
   - **Issue details** — Take or select one JPG, PNG or WEBP photo up to 10 MB. Optionally select **Analyze photo** for an editable draft. Add a title, description and category, or let CivicAI choose the category. English, Hindi, Marathi and mixed-language complaints are supported.
   - **Location** — Choose the city, locality and any required sector. Add a landmark or map pin if useful. Community sharing for +1 support is optional.
   - **Review** — Check the image, text, location and sharing choice. Look for similar reports. Only **Submit report** starts submission. The server repeats the checks even if photo analysis was skipped.
2. When category, text, photo or origin checks disagree or are uncertain, submission pauses without saving a report. The citizen can apply a suggested category, edit the draft, or explicitly choose **Submit for manual review**. Applying a suggestion only updates the dropdown. Submit again to run the checks. Clear matches go to the department. Only the citizen's explicit request creates an admin review task. Staff cannot access held reports.
3. In All complaints, choose Manual review, confirm the category and choose a department. Completing review releases the pending report to that team.
4. Staff or an administrator must attach an after-photo when changing a report to Resolved. Older reports marked Awaiting repair photo need an upload before the resident can confirm the fix. The resident can also explain what remains and reopen it to In Progress. Resolved totals include repairs awaiting confirmation.
5. New and reopened reports get a seven-day target. Set CIVICAI_TARGET_DAYS in .env to a whole number from 1 to 365 and restart the API to change future targets. Older records without a deadline are excluded from Overdue.

## Reading AI results

The preview and saved complaint use the same analysis panel. **Categories agree** means the photo and description suggest the same category. It does not certify the report. A conflicting selection can be changed before submission. The server still runs its own checks and asks the resident before routing an uncertain report to an administrator.

- **Photo relevance** shows Qwen's evidence label and scene. Qwen supplies no percentage. MobileCLIP may supply a preliminary relative match when Qwen is unavailable.
- **Description** identifies the trained classifier's category beside its score. A separate warning appears if the text models disagree.
- **Photo origin** is a separate detector signal. It cannot establish authenticity. An unavailable check has no percentage.
- **Repair comparison** describes what appears to have changed at the site. If the photos are inconclusive, staff can replace the evidence or explain their on-site check. Residents still confirm or reopen repairs.

## Notifications and overdue complaints

The bell shows up to 30 recent activity entries visible to the signed-in account, excluding their own authored updates. Opening an alert loads the current complaint. Read status is stored separately for each account. The visible app checks every 30 seconds and when the bell opens.

The API checks deadlines on startup and once a minute. Each overdue Pending or In Progress report moves to High priority once per deadline. The activity entry alerts admins without changing department, ownership or manual review permissions. Resolution stops escalation. Reopening resets the timer and keeps the history. Existing records without a deadline are skipped.

## Community support and duplicate suggestions

Sharing is optional. The Community reports page shows signed-in residents a summary of each shared, routed, open complaint. Other residents can support each issue once. The first +1 raises Low to Medium and the third raises priority to High. Voting never reduces priority. Administrators can still change it manually.

While composing a report, CivicAI compares the draft title, description and address against shared open titles in the same city, locality and category. Different sectors require approximate pins within 100 metres. Reports over 250 metres apart are excluded when both have pins. Up to five candidates appear with match reasons. Analyze photo adds a visual fingerprint to the preview. Submission checks the uploaded image again even if the preview was skipped.

A strong match pauses submission. The citizen can review the draft, support another resident's issue instead, or submit separately. No records are merged. To demonstrate this, use two citizen accounts and a shared open report with the title “Pothole near school”. In the second account enter “शाळेजवळ खड्डा आहे” with the same category, locality and nearby pins.

## Complaint map

Choose Use my location or Place on map when reporting. On a phone connected over plain HTTP, use the manual option if the browser blocks location access. Zoom in before placing the pin. Street tiles require internet access and are requested from OpenStreetMap. The map and heatmap show pinned reports in the current user's queue. Citizens see their own, staff see routed reports for their department and admins see all. Older reports without pins remain in the list. Community summaries exclude exact coordinates, photos, descriptions, addresses and voter identities.

The text model combines word, spelling and phrase features, including examples from `ml/phrases.json`. Accuracy on unseen examples has not been measured. Use fictional reports and non-sensitive photos in demonstrations. Uploaded files are served directly by URL.

## Repeat the demo checks

Keep local MongoDB running. From the CivicAI folder in PowerShell, run

```powershell
npm.cmd test
.\.venv\Scripts\python.exe -X utf8 -m unittest discover -s ml
npm.cmd run build
```

The JavaScript tests cover matching, routing rules, permissions, seeding twice, repair evidence, and voting. The workflow test starts a temporary API on loopback and uses a randomly named database on local MongoDB port 27017. It removes its test database and sample upload on completion. The Python tests exercise the multilingual text classifier. Check camera access, GPS and image predictions separately on the demo device.

CivicAI is a Maharashtra-focused Semester 1 mini project prototype for reporting neighborhood issues, routing them to civic departments, and tracking progress. Users can view and update a basic account profile, including contact details and (for residents) community location. The city dropdown follows the Maharashtra Directorate of Municipal Administration's current municipal corporation list. The report form captures city, area, and sector separately, with custom entries; Navi Mumbai's Kharghar area offers numbered sectors 1–46 plus custom sector names. CIDCO's divisional listings cover Kharghar sectors 1–45, while its nodal plan also marks sector 46. Staff dashboards show complaint totals city-wise and sector-wise.

Location reference sources: [Maharashtra Directorate of Municipal Administration corporation list](https://mahadma.maharashtra.gov.in/en/list-of-corporation-2/?dma_tab=regional), [CIDCO Kharghar Nodal Plan](https://cidco.maharashtra.gov.in/Upload/20250612054855427.pdf), and [CIDCO divisional jurisdiction listing](https://cidco.maharashtra.gov.in/pdf/RTI_Department/173320570248069_172173527623909PIOAPIOList-BldgwiseforSystemDept080220241.pdf). The project uses React, Express, MongoDB, and a small Python text classifier.

## What the prototype includes

- Citizen sign up and sign in, complaint submission with one required photo, and personal status tracking.
- Admin review, category and priority correction, department assignment, staff assignment, and overview analytics.
- Department staff queue scoped to their department, with status updates and resident-facing notes.
- A TF-IDF + Multinomial Naive Bayes model that suggests one of six complaint categories. Administrators can correct the suggestion.
- A small local ONNX image screening model that flags possible AI-generated photos for staff review. It is not proof of authenticity and never auto-rejects a report.
- Local Qwen3-VL 8B describes the photograph in the selected interface language and suggests a category. The model receives a resized photo without metadata. CivicAI compares that independent result with the complaint text and chosen category. The model reports clear or uncertain evidence, without an invented probability. Unrelated or uncertain results prompt the citizen to edit or request admin review.
- Local Qwen reads the title and description independently of the photograph and the trained Python classifier. The percentage shown belongs to the trained classifier. Qwen estimates routine maintenance (Low), service disruption (Medium) or immediate danger (High). Electrical warnings have a separate rule. When Qwen is offline, keyword rules estimate priority and admins review the submission. The original suggestion stays visible after a priority change.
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

1. Copy `.env.example` to `.env` and set a random `JWT_SECRET` (at least 32 characters) and five distinct random `DEMO_*_PASSWORD` values (16–72 ASCII characters). Keep .env private.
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

   The API connects only to `127.0.0.1:11434` for Qwen. A phone connects to the CivicAI website, never directly to Ollama. If Qwen fails, cached MobileCLIP weights provide an optional preliminary suggestion, and the citizen can request admin review. The Python service uses cached image-origin weights separately. These two auxiliary models use the local caches on this laptop. If the caches are missing, the affected checks remain unavailable until their weights are restored. No model downloads occur during complaint intake. Street map tiles still require internet access.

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

Enter the matching password from your local .env in the password field, choose a role and click Try demo. Administrator uses DEMO_ADMIN_PASSWORD, staff uses DEMO_ROADS_PASSWORD and citizen uses DEMO_MAYA_PASSWORD. Run npm.cmd run seed once to replace the retired public demo password. Repeating setup preserves custom passwords and complaint progress.

After updating, rebuild the client and restart the API. Sign in again. Sessions use tab storage and expire after eight hours. New photos are resized and stripped of metadata. Existing originals remain on disk and are sanitized on delivery. Keep server/uploads and the database private. LAN mode uses HTTP, so use test data on a trusted network only.

| Role | Email |
| --- | --- |
| Administrator | `admin@civicai.local` |
| Roads staff | `roads@civicai.local` |
| Water staff | `water@civicai.local` |
| Sanitation staff | `waste@civicai.local` |
| Citizen | `maya@civicai.local` |

## API outline

- `POST /api/auth/register` and `POST /api/auth/login`
- `GET /api/complaints`, `POST /api/complaints`, and `GET /api/complaints/:id`
- `GET /api/complaints/stats` (admin and staff)
- `GET /api/complaints/staff` (admin)
- `PATCH /api/complaints/:id` (admin and department staff)
- `GET /api/complaints/community`, `POST /api/complaints/nearby` and `POST /api/complaints/:id/support` (citizens)
- `POST /api/complaints/suggest-category` and `POST /api/complaints/verify-image` (citizens)
- `POST /api/complaints/:id/feedback` (reporting citizen)
- ML service: `POST http://localhost:8000/predict`

The API uses role checks on protected routes. Citizens can only list and view their own complaints, and department staff can only access their department's queue.
