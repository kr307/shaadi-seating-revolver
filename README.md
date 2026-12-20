# SwayamVaram (Shaadi Seating Revolver)

> **Live App:** https://shaadi-seating-planner.amplify.app/
>
> Built for **Winter Hacks (Bharat Builds Tour — WeMakeDevs x AWS Builder Center)** · Dec 17–20, 2026

*Shaadi aapki, Zimmedari hamari.* **SwayamVaram** is an AWS-powered winter wedding seating solver and interactive floorplan visualizer that seats **400+ guests** across heated, moderate, and draughty tables while enforcing real-world constraints — grandparents away from cold draughts, wheelchair accessibility, feuding uncles kept apart, and minimal-disruption re-seating when families RSVP at the last minute.

---

## 1. Problem & Key Capabilities

At a North Indian winter wedding, seating 400 guests is never just filling 45 tables:
- **Draught protection (`avoid_draught`):** Grandparents, elders, and young children must never be placed at `entrance_draught` or `window_draught` tables.
- **Wheelchair accessibility (`requires_wheelchair`):** Guests using wheelchairs must be seated at `wheelchair_accessible` tables within `max_wheelchairs` slot limits.
- **Family & conflict rules:** Families stay seated together (`keep_together_groups`), while conflicting pairs — like *"those two uncles"* (`keep_apart_pairs`) — are kept at separate tables.
- **Warm-table contention:** `277` guests prefer warm tables (`prefers_warm_table: true`) while the venue only has `180` warm seats (`18` warm tables), requiring priority-ranked placement and warm-swap optimization.
- **The hard part (Last-minute RSVPs):** When a family confirms at the last minute (the preset 6-member **Chawla family** or custom families added via **Add Custom Family**), the solver accommodates them while keeping existing guest movement (`guests_moved_from_previous`) as low as possible, with full edit/delete management (`CustomRsvpManager`).
- **Flexible Guest Intake & Shareable Plans:** Start from the 400-guest demo sheet, the 18-guest sample CSV, upload a custom `.csv`/`.xlsx` spreadsheet, enter guests manually, configure custom hall table counts (`Empty Hall`), and share persisted plans via `?planId=...` URLs.

---

## 2. AWS Architecture

```text
[AWS Amplify: https://shaadi-seating-planner.amplify.app/]
        │
        ├── POST /generate  ──► [API Gateway HTTP API] ──► [ShaadiTriggerLambda]
        │                                                         │ (validates capacity & triggers)
        │                                                         ▼
        │                                              [AWS Step Functions: ShaadiSeatingStateMachine]
        │                                                ├── 1. ShaadiSolverLambda  (BFS / minimal-churn solve)
        │                                                └── 2. ShaadiSavePlanLambda (save snapshot to DynamoDB)
        │
        ├── GET /plan/{planId} ──► [API Gateway HTTP API] ──► [ShaadiGetPlanLambda] ──► [DynamoDB: ShaadiPlans]
        │
        └── POST /scan (optional / local fallback) ──► [ShaadiScanLambda] (CSV / XLSX / OCR / Textract parser)
```

### AWS Services Used
- **AWS Amplify (`amplify.yml`):** Builds and hosts the React 18 + Vite + Tailwind CSS frontend (`frontend/`), connected to the live AWS API (`Connected to AWS API`), with an offline JS solver fallback (`frontend/src/solver/localSolver.js`) when `VITE_API_BASE_URL` is unset.
- **Amazon API Gateway (HTTP API — `ShaadiHttpApi`):** Exposes `POST /generate` and `GET /plan/{planId}` with CORS enabled.
- **AWS Lambda (Python 3.12):**
  - `ShaadiTriggerLambda` (`solver/shaadi_trigger_lambda.py`): Validates request payloads, `new_family` inputs, and venue seat/wheelchair capacity (`CAPACITY_EXCEEDED` / `WHEELCHAIR_CAPACITY_EXCEEDED`), starts `ShaadiSeatingStateMachine`, and returns the solved plan.
  - `ShaadiSolverLambda` (`solver/shaadi_solver_lambda.py`): Zero-dependency constraint solver supporting custom hall table counts, warm-table swap optimization, `preferred_table_id`, named `members[]`, 3-pass minimal-churn late-RSVP re-solving (direct placement → minimal-churn eviction → split fallback), and compressed snapshot generation (`plan_snapshot_gz`).
  - `ShaadiSavePlanLambda` (`solver/shaadi_save_plan_lambda.py`): Persists plans, `metrics`, `churn_summary`, `added_guests`, and `plan_snapshot_gz` to DynamoDB.
  - `ShaadiGetPlanLambda` (`solver/shaadi_get_plan_lambda.py`): Fetches and hydrates saved seating plans (including `base_dataset`, `added_guests`, and `extra_apart_pairs`) by `planId` from DynamoDB for shareable `?planId=...` links.
  - `ShaadiScanLambda` (`solver/shaadi_scan_lambda.py`): Zero-dependency `.csv`, `.xlsx`, OCR text, and Amazon Textract guest-list scanner (`frontend/src/api.js` falls back cleanly to local browser parsing for `.csv`/`.xlsx` if `/scan` is not mounted).
- **AWS Step Functions (`infra/step_function.asl.json`):** Standard state machine (`ShaadiSeatingStateMachine`) chaining `ShaadiSolverLambda` → `ShaadiSavePlanLambda` with exponential-backoff retries.
- **Amazon DynamoDB (`ShaadiPlans`):** Pay-per-request table keyed on `planId`.

---

## 3. Repository Structure

```text
shaadi-seating-revolver/
├── contract.json                             # JSON Schema (Draft 2020-12) shared across UI, Lambdas, and dataset
├── demo_400.json                             # 400-guest winter wedding dataset + 6-guest simulated late RSVP
├── amplify.yml                               # AWS Amplify build configuration for frontend/
├── scripts/
│   ├── generate_demo_400.py                  # Deterministic generator for demo_400.json
│   ├── generate_hard_400_csv.py              # Generator for frontend/public/hard_400_stress_guests.csv
│   └── validate_dataset.py                   # Validates demo_400.json against contract.json + feasibility checks
├── solver/
│   ├── shaadi_solver_lambda.py               # Initial constraint solver & minimal-churn late-RSVP re-solver
│   ├── shaadi_trigger_lambda.py              # HTTP POST /generate handler + pre-flight capacity validation
│   ├── shaadi_save_plan_lambda.py            # DynamoDB persistence Lambda (including plan_snapshot_gz)
│   ├── shaadi_get_plan_lambda.py             # HTTP GET /plan/{planId} DynamoDB reader & snapshot hydrator
│   ├── shaadi_scan_lambda.py                 # CSV / XLSX / OCR text / Textract guest-list scanner Lambda
│   └── test_lambdas.py                       # Unit, mocked AWS wrapper, scan, and hard-400 stress test suite
├── infra/
│   ├── template.yaml                         # AWS SAM template (DynamoDB, 4 Lambdas, Step Functions, HTTP API)
│   └── step_function.asl.json                # Step Functions ASL definition
├── frontend/
│   ├── package.json                          # React 18, Vite 6, Tailwind CSS v4, lucide-react
│   ├── public/
│   │   ├── sample_wedding_guests.csv         # 18-guest sample CSV for quick intake testing
│   │   ├── hard_400_stress_guests.csv        # 400-guest extreme stress CSV (28/28 wheelchairs, 296 feuds)
│   │   ├── swayamvaram-logo.png
│   │   └── swayamvaram-logo-header.png
│   └── src/
│       ├── App.jsx                           # Main workspace, shareable plan links, search, filters, Late RSVP flow
│       ├── api.js                            # AWS API client (/generate, /plan/{planId}, /scan) + local fallbacks
│       ├── solver/localSolver.js             # Browser-side constraint solver mirroring the Lambda contract
│       ├── utils/
│       │   ├── hallGenerator.js              # Dynamic venue & table layout generator for custom table counts
│       │   └── spreadsheetParser.js          # Client-side CSV/XLSX parser & dataset normalizer
│       └── components/
│           ├── IntakePage.jsx                # Multi-mode onboarding (400-guest sheet, CSV/XLSX, manual, Empty Hall)
│           ├── TableDirectory.jsx            # Mandap & Stage arc + 2x5 numbered seat grid per table
│           ├── Floorplan2D.jsx               # Interactive 2D SVG venue blueprint using table x/y coordinates
│           ├── RulesView.jsx                 # Live rule compliance checks & Keep-Apart Pairs table
│           ├── TableInspector.jsx            # Guest inspector panel with dietary, accessibility & rival links
│           ├── LateRsvpModal.jsx             # Custom Late-RSVP family form (elders, wheelchairs, keep-apart)
│           ├── CustomRsvpManager.jsx         # Edit/delete manager for custom RSVP families and members
│           ├── OnboardingTour.jsx            # Interactive 9-step walkthrough for first-time visitors & judges
│           └── WeddingDecor.jsx              # SwayamVaram marigold garlands, arches & dividers
└── README.md
```

---

## 4. Data Contract, Datasets & Verified Results

All components communicate using [`contract.json`](./contract.json).

### Dataset Highlights (`demo_400.json`)
- **Tables (`45` tables, `450` seats):**
  - `18` **Warm** tables (`180` seats) — `indoor_core` & `heater_patio`
  - `17` **Moderate** tables (`170` seats) — `tent_center`
  - `10` **Draughty** tables (`100` seats) — `entrance_draught` & `window_draught`
  - `14` **Wheelchair-accessible** tables (`28` total wheelchair slots)
- **Guests (`400` confirmed + `6` simulated late RSVP):**
  - `51` guests with `avoid_draught: true` (grandparents, elders, young children)
  - `14` guests with `requires_wheelchair: true`
  - `277` guests with `prefers_warm_table: true` (contending for `180` warm seats)
- **Constraints:**
  - `91` `keep_together_groups` (family & friend parties of 2–7 guests)
  - `6` `keep_apart_pairs` (including `Chacha Ramesh Sharma` & `Tauji Suresh Verma`)
  - `simulated_late_rsvp`: `FAM_LATE_01` (6-member Chawla family arriving late, including 1 grandparent using a wheelchair)

### Verified Test Suite Results (`python solver/test_lambdas.py`)
- **Initial 400-guest solve (`demo_400.json`):** `400` seated · `0` hard violations · `0` split families.
- **Late RSVP + chained + named `members[]` + Empty Hall:** Passed (`0` violations).
- **SavePlan / GetPlan / Trigger Lambda wrapper tests:** Passed.
- **Scan Lambda (CSV, XLSX, OCR text, Textract fallback):** Passed.
- **Hard 400 Stress Suite (`hard_400_stress_guests.csv`):** `28/28` wheelchair slots saturated, `137` elders, `296` keep-apart feuds, `418` chained guests, overflow guards (`CAPACITY_EXCEEDED` / `WHEELCHAIR_CAPACITY_EXCEEDED`), `168` warm preferences satisfied, `0` violations, `0` splits.

---

## 5. API Endpoints & Solver Contract

### `POST /generate`
Triggers `ShaadiTriggerLambda` → `ShaadiSeatingStateMachine`.

**Request body:**
```json
{
  "action": "solve",
  "dataset": { "...": "contents of demo_400.json" }
}
```
For late RSVPs (`action: "late_rsvp"`), pass `previous_assignments` and optionally a custom `new_family` object (`family_name`, `side`, `guest_count`, `elder_count`, `wheelchair_count`, `prefers_warm_table`, `avoid_family_ids`, `members`, `preferred_table_id`).

**Response (`200 OK`):**
```json
{
  "planId": "WED_WINTER_2026-a1b2c3d4",
  "event_id": "WED_WINTER_2026",
  "action": "late_rsvp",
  "status": "FEASIBLE",
  "updatedAt": "2026-12-20T03:00:00+00:00",
  "metrics": {
    "total_guests_seated": 406,
    "hard_violations": 0,
    "draught_violations": 0,
    "wheelchair_violations": 0,
    "keep_apart_violations": 0,
    "split_families": 0,
    "warm_preferences_satisfied": 153,
    "guests_moved_from_previous": 6,
    "moved_guests": []
  },
  "churn_summary": {
    "new_guests_seated": 6,
    "existing_guests_unchanged": 394,
    "existing_guests_moved": 6,
    "moved_details": []
  },
  "added_guests": [],
  "assignments": {
    "T01": ["G001", "G002", "G003"]
  }
}
```

### `GET /plan/{planId}`
Fetches and hydrates a previously solved plan (including `base_dataset`, `added_guests`, and `extra_apart_pairs` from `plan_snapshot_gz`) from the `ShaadiPlans` DynamoDB table via `ShaadiGetPlanLambda`.

### `POST /scan` *(optional — `ShaadiScanLambda`)*
Normalizes uploaded `.csv`, `.xlsx`, `ocr_text`, or image/PDF documents (via Amazon Textract) into the `contract.json` dataset structure.

---

## 6. Setup, Testing & Deployment

### 1. Validate Dataset & Run Lambda Tests Locally
```bash
git clone https://github.com/kr307/shaadi-seating-revolver.git
cd shaadi-seating-revolver

# Validate demo_400.json against contract.json + constraint feasibility
python scripts/validate_dataset.py

# Run solver, scan, wrapper, and hard-400 stress tests
python solver/test_lambdas.py
```

To regenerate `demo_400.json` deterministically:
```bash
python scripts/generate_demo_400.py
```

### 2. Run the Frontend Locally
```bash
cd frontend
npm install
# Optional: point to your deployed API Gateway URL (omit to use localSolver fallback)
# echo "VITE_API_BASE_URL=https://<api-id>.execute-api.<region>.amazonaws.com" > .env.local
npm run dev
```

### 3. Deploy Backend with AWS SAM
```bash
cd infra
sam build
sam deploy --guided
```
Copy the `ApiInvokeUrl` stack output into `VITE_API_BASE_URL` in **AWS Amplify** environment variables to connect the hosted frontend to the live Step Functions + Lambda + DynamoDB backend.

---

## 7. Demo Video & Submission Checklist

- [x] `contract.json` & validated 400-guest `demo_400.json` dataset
- [x] Initial 400-guest solver, minimal-churn late-RSVP re-solver & hard-400 stress suite passing
- [x] Interactive SwayamVaram frontend (intake screen, Mandap seat grid, 2D floorplan map, rule compliance, table inspector & onboarding tour)
- [x] Custom `new_family` Late-RSVP form, `CustomRsvpManager`, and shareable DynamoDB `?planId=` links
- [x] Live AWS SAM stack & Amplify deployment verified end-to-end (`Connected to AWS API` at https://shaadi-seating-planner.amplify.app/)
- [ ] Student verification completed on AWS Builder Center (SheerID)
- [ ] Demo video recorded (< 3 minutes): *[TODO: Add YouTube / Loom link]*

---

## 8. Team & Roles

| Member | GitHub | Focus Area |
| --- | --- | --- |
| Kritika Raj | [`@kr307`](https://github.com/kr307) | Data contract (`contract.json`), 400-guest demo dataset (`demo_400.json`), validation scripts, custom Late-RSVP frontend wiring, documentation & demo |
| Ankit Ranjan | [`@ARC7666`](https://github.com/ARC7666) | SwayamVaram frontend UI (`IntakePage`, `TableDirectory`, `Floorplan2D`, `RulesView`, `TableInspector`, `WeddingDecor`), AWS Amplify deployment, SAM infra & solver enhancements |
| Subhayan Mukherjee | [`@shubh-exe23`](https://github.com/shubh-exe23) | AWS Lambda & Step Functions backend (`ShaadiTriggerLambda`, `ShaadiSolverLambda`, `ShaadiSavePlanLambda`, `ShaadiGetPlanLambda`, `ShaadiScanLambda`), DynamoDB snapshots, `OnboardingTour`, stress test suite |
