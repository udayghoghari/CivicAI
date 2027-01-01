# CivicAI

**MCA Semester 1 mini project · Maharashtra civic complaint management**

## Problem and objective

Three citizens notice the same water leak. One describes a broken pipe in Marathi, another selects Drainage, and a third uploads a photograph without explaining it. A municipal team needs to identify the correct department, avoid repeated visits and tell citizens what happened.

CivicAI is a responsive web app that helps citizens describe an issue, find existing reports and track a repair. It combines local language and vision models with explicit human decisions. The prototype operates on a laptop and can serve phones on a trusted local network. It has no connection to a municipal dispatch system.

## Who can do what?

| Role | Main tasks | Access boundary |
|---|---|---|
| Citizen | Describe an issue, edit a generated draft, add a pin, support a shared report, confirm or reopen a repair | Own full reports and limited public summaries |
| Municipal Officer | Review uncertain cases, correct categories, change priority, set officer jurisdictions, select departments and assign Department Officers | All complaints, including held reports |
| Department Officer | Start work, record progress, upload repair evidence and explain uncertain comparisons | Routed complaints matching their department and geographical coverage |

## Workflow

```mermaid
flowchart TD
    A[Title, description and one photo] --> B[Location and optional pin]
    B --> C[Citizen reviews and submits]
    C --> D{Clear and consistent evidence?}
    D -->|Yes| E[Check for a strong duplicate]
    D -->|No| F{Citizen chooses}
    F -->|Edit or change category| A
    F -->|Request Municipal Officer review| E
    E -->|Same issue and eligible| G[Support existing report and close draft]
    E -->|Separate issue or no match| H{Manual review requested?}
    H -->|Yes| I[Municipal Officer confirms category and department]
    H -->|No| J[Department queue]
    I --> J
    J --> R{Officer covers issue location?}
    R -->|Yes| K[Eligible Department Officers update progress and provide repair photo]
    R -->|No| S[Municipal Officer checks unassigned queue and coverage]
    S --> R
    K --> L{Evidence check}
    L -->|Reused photo| K
    L -->|Uncertain| M[Department Officers verify and explain]
    M --> N[Resolved, awaiting citizen feedback]
    L -->|Repair appears complete| N
    N -->|Confirm| O[Confirmed]
    N -->|Reopen with reason| J
```

The photo preview is advisory. Submission repeats the checks. A warning pauses creation so the citizen can edit or explicitly request review. A strong duplicate warning also permits editing. No automatic merge takes place.

## Architecture

```mermaid
flowchart LR
    Browser[React web app] -->|HTTP on port 5000| API[Express API]
    API --> DB[(MongoDB)]
    API --> Files[Private photo storage]
    API -->|Port 8000| ML[Flask]
    ML --> NB[Text classifier]
    ML --> ONNX[Photo origin screening]
    API -->|Port 11434| Q[Ollama and Qwen3-VL]
    API --> CLIP[MobileCLIP fallback]
    Browser -->|Street tiles| Map[OpenStreetMap]
```

React manages navigation and forms. Express enforces permissions and decides whether a report can proceed. Flask trains the text classifier at startup. Qwen independently reads the complaint and examines the photo. The API also uses Qwen to compare repair evidence. The mobile browser only needs the laptop's web address. Model services and MongoDB stay on the laptop. Street tiles and hosted fonts may require internet access.

## Complaint categories

| Category | Department | Example |
|---|---|---|
| Roads | Roads & Transport | Pothole filled with rainwater |
| Waste | Sanitation | Uncollected household garbage |
| Water | Water Supply | Burst drinking-water pipe |
| Drainage | Drainage | Sewage overflow or blocked storm drain |
| Streetlights | Electrical Services | Municipal lamp stays dark at night |
| Other | General Services | Broken park bench requiring a Municipal Officer's decision |

The mapping comes from [departments.json](../shared/departments.json). A landmark alone does not define the issue. Garbage under a working lamp belongs to Waste. Loose road gravel alone is insufficient evidence of garbage.

## Data model and privacy

```mermaid
erDiagram
    USER ||--o{ COMPLAINT : reports
    USER o|--o{ COMPLAINT : assigned
    USER }o--o{ COMPLAINT : supports
    COMPLAINT ||--o{ UPDATE : contains
    USER o|--o{ UPDATE : authors
    USER }o--o{ UPDATE : reads
```

MongoDB stores [users](../server/src/models/User.js) and [complaints](../server/src/models/Complaint.js). Updates are embedded in complaints. Each account tracks its own read update IDs. Photo files are stored separately and retrieved through access checks. A complaint stores the analysis, location, deadlines and repair evidence. New reports have a community summary after routing. Existing private reports stay private. Summaries exclude the exact pin, street details, description, evidence, voter identities and account contact details.

### Citizen profile and privacy

| Setting at submission | Department Officer sees | Other citizens see |
|---|---|---|
| Anonymous mode on | Persistent alias | Same alias |
| Anonymous mode off | Reporter name | No reporter details by default |
| Optional name or area and sector display | Reporter name and any shared locality | Only the selected profile details |

The Municipal Officer can see the reporter’s name, email and phone in the complaint detail view. The user profile has no home address field. The issue locality is independent of the reporter’s profile. The API removes the protected reporter’s account and timeline authorship from department responses. Each new report records the saved display settings. Turning off anonymous mode cannot unmask a previous report. A repeated alias can link reports. Free text and images can identify people.

The private profile totals come from `GET /api/complaints/my-summary`. The signed-in citizen's ID determines the scope. The total includes pending manual reviews. Resolved includes reports awaiting confirmation. Reopening moves a report back to open. Votes on other people's issues do not affect these totals.

### Area subscriptions

Citizens can save multiple localities in their profile through `PATCH /api/auth/profile`. Each entry holds a city, an area and a list of sectors. An empty list means the whole area. A specific-sector subscription skips reports with no sector. The server trims text, normalises case for matching and treats 20, Sector 20 and सेक्टर २० as the same sector. It rejects duplicate city and area pairs. Removing all entries clears subscriptions.

The community feed and map use the same matching function after applying their visibility rules. Each report is marked as matching or outside the current viewer’s subscriptions. The reporter’s subscriptions are never included. The **My areas** filter is optional and does not limit access to other public reports. Area alerts use the same locality and sector rules.

### Area alerts and following

The profile supports all area updates, urgent updates only or off. Citizens follow another citizen’s open, routed public report with `PUT /api/complaints/:id/follow` and unfollow with `DELETE` on the same path. Follows are stored on the viewer's account and have no effect on priority. The follow list and subscription timestamps stay private.

A complaint update may carry a public event code for publication, priority raised to High, escalation, work starting, a pending status, resolution or reopening. The inbox creates translated alerts from those codes. It never copies an officer’s free-text note or a reopening reason into a community notification. Reports waiting for review are excluded until routing. The reporter receives the original activity instead of a second community alert.

An event matching both an area and a follow uses one update ID and one read state. The inbox checks current visibility and subscription dates at each request. Unfollowing removes follow-only entries. Changes to a saved area's sector selection start a fresh alert window for that area. A follow remains active when area alerts are off.

### Community map

The citizen-only request `GET /api/complaints/community?view=map` uses the same visibility rules as Community reports. The server converts issue pins to the centres of grid cells 0.002 degrees wide and high. It sends no raw GPS field or voter list. Nearby reports in the same cell share a numbered marker. Reports without pins contribute to the unpinned count. A purple marker represents an active escalation and takes precedence over Pending or In Progress. Resolved reports appear green for 24 hours after resolution, then leave the community map and heatmap. Confirmation and later edits do not extend that period. Reopening restores visibility. Older reports use their repair check time or, if missing, the creation date. History and officer queues are unaffected.

## Operational rules

- The first supporting citizen raises Low to Medium. The third raises priority to High. Citizens cannot vote on their own report or vote twice.
- Duplicate screening uses category, locality, wording, sector, approximate distance and photo similarity. A matching sector alone cannot interrupt submission.
- Low priority gets 7 days, Medium gets 3 days and High gets 24 hours. The first warning appears after 5 days 6 hours, 54 hours or 18 hours respectively. Warnings and escalations appear in the timeline and in-app notifications.
- The server checks at startup and every minute. It skips warnings if the target has already passed. A missed deadline triggers a single escalation to the Municipal Officer and locks the priority at High while outstanding. Work stays with the same department.
- Priority changes before the deadline keep the original clock start, including manual review time. Reopening resets the clock at the current priority. Older reports keep their existing deadlines until a priority change or reopening.
- Notifications come from the latest 30 eligible activity entries. The visible app polls every 30 seconds. Alerts are in-app only.
- Confirming a repair locks further edits. Reopening requires a reason. An uncertain repair comparison requires an explanation before resolution.

## Scope and next work

The prototype demonstrates intake, triage, tracking and confirmation. Cross-area reassignment based on officer workload is reserved for future work. Test more photos on real devices before drawing conclusions about vision accuracy. A future pilot would also need verified department accounts for all categories, a hosting and backup plan, and local government approval for real dispatch.

[Evaluation and limitations](EVALUATION.md) · [Demo sequence](DEMO.md) · [Installation](../README.md)

## Department coverage

The five main categories have separate demo accounts. Roads routes to Roads & Transport, Waste to Sanitation, Water to Water Supply, Drainage to Drainage and Streetlights to Electrical Services. Other has no dedicated demo account. Existing manual review rules still apply. The officer setup command adds missing accounts without changing prior assignments or adding reports.

## Geographical jurisdiction

The server checks the issue's city, area and sector, independent of profile location, citizen subscriptions and GPS pins. A whole-area rule includes reports with no sector. A sector rule requires a match. Custom names are literal. Numeric sectors accept English and Devanagari digits. A held complaint remains visible only to the reporter and Municipal Officers.

For new complaints the most specific match wins, in order of sector, whole area and department-wide coverage. Ties and missing matches leave the issue unassigned. The Municipal Officer can choose an eligible officer during routing or leave it unassigned. All officers covering that location in the department share the queue. Assignment records responsibility. It does not grant extra access.

Changing coverage releases open assignments outside the new jurisdiction without resetting deadlines. Resolved complaints retain their assignment history. Reopening checks eligibility again. The same geographical restrictions apply to searches, totals, maps, alerts, detail views, updates and evidence downloads.
