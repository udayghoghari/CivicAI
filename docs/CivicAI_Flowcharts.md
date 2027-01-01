# CivicAI workflow

[Open the report diagram](CivicAI_Report_Flowchart.svg) · [Project guide](../README.md) · [Startup commands](CivicAI_Commands.txt)

## From a draft to a repair

```mermaid
flowchart TD
  A[Citizen enters location, description and one photo] --> B[Submit report]
  B --> C{Do all checks pass?}
  C -->|Yes| P{Strong duplicate match?}
  P -->|No or submit separately| D[Save to department queue]
  P -->|Edit| A
  P -->|Support instead| V[Vote on existing issue and close draft]
  C -->|No| E{Citizen chooses what to do}
  E -->|Edit or change category| A
  E -->|Request manual review| R{Strong duplicate match?}
  R -->|No or submit separately| F[Save to Municipal Officer queue]
  R -->|Edit| A
  R -->|Support instead| V
  F --> G[Municipal Officer checks evidence and confirms department]
  G --> D
  D --> H[Department Officers update progress]
  H --> I[Attach repair photo and mark resolved]
  I --> J{Citizen checks repair}
  J -->|Confirm| K[Repair confirmed]
  J -->|Explain remaining issue| H
```

## Who can see a report?

Saved profile preferences apply to new reports. A pending manual review keeps the report out of the department queue and community list until routing.

```mermaid
flowchart TD
  A[Routed report] --> B{Anonymous mode?}
  B -->|Yes| C[Show the saved alias to the department and community]
  B -->|No| D[Show name to department and only opted-in profile fields to community]
  A --> E[Municipal Officer can see reporter contact details]
  A --> F{Resolved?}
  F -->|Yes| G[Keep community summary visible and close voting]
  F -->|No| H[Allow one vote per other citizen]
```

## What happens when the category is wrong?

```mermaid
sequenceDiagram
  participant C as Citizen
  participant W as Web app
  participant A as Express API
  participant M as MongoDB
  C->>W: Select Waste for a pothole
  W->>A: Submit description and road photo
  A-->>W: 409 with suggested category Roads and reasons
  Note over A,M: No report is saved
  alt Citizen chooses Roads
    C->>W: Change category, then submit again
    W->>A: Send corrected report
    A->>A: Repeat checks
    A->>M: Save to Roads and Transport if clear
  else Citizen requests review
    C->>W: Submit for manual review
    W->>A: Send report with requestManualReview set to true
    A->>M: Save to Municipal Officer queue
  end
```

## What runs on the laptop?

```mermaid
flowchart LR
  B[Phone or laptop browser] --> W[React interface]
  W --> A[Express API on port 5000]
  A --> M[MongoDB on port 27017]
  A --> F[Photo files in server/uploads]
  A --> P[Flask on port 8000]
  P --> T[Text classification and image origin screening]
  A --> O[Ollama on port 11434]
  O --> Q[Qwen3-VL for text and photos]
  A -. if Qwen fails .-> L[Cached MobileCLIP for photos]
  W --> S[OpenStreetMap tiles via internet]
```

The phone only needs the website address. The database and AI services stay on the laptop.
