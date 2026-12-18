# Shaadi Seating Revolver

> Built for **Winter Hacks (Bharat Builds Tour — WeMakeDevs x AWS Builder Center)** · Dec 17–20, 2026

An AWS-powered winter wedding seating solver and interactive floorplan visualizer that seats **400 guests** across heated, moderate, and draughty tables while enforcing real-world constraints — grandparents away from cold draughts, wheelchair accessibility, feuding uncles kept apart, and minimal-disruption re-seating when a family RSVPs at the last minute.

---

## 1. Problem & Why It Matters

At a North Indian winter wedding, seating 400 guests is never just filling 45 tables:
- **Draught protection (`avoid_draught`):** Grandparents, elders, and young children must never be placed at `entrance_draught` or `window_draught` tables.
- **Wheelchair accessibility (`requires_wheelchair`):** Guests using wheelchairs must be seated at `wheelchair_accessible` tables within `max_wheelchairs` slot limits.
- **Family & conflict rules:** Families stay seated together (`keep_together_groups`), while conflicting pairs — like *"those two uncles"* (`keep_apart_pairs`) — are kept at separate tables.
- **Warm-table contention:** `277` guests prefer warm tables (`prefers_warm_table: true`) while the venue only has `180` warm seats (`18` warm tables), requiring priority-ranked placement and warm-swap optimization.
- **The hard part (Last-minute RSVPs):** When a family confirms at the last minute (either the preset 6-member **Chawla family** or a custom `new_family` payload), the solver accommodates them while keeping existing guest movement (`guests_moved_from_previous`) as low as possible.

---

## 2. AWS Architecture

> *[TODO: Add live AWS Amplify URL, deployed API Gateway Invoke URL, and architecture diagram screenshot before final submission]*

```text
[AWS Amplify (React + Vite UI)]
        │
        ├── POST /generate  ──► [API Gateway HTTP API] ──► [ShaadiTriggerLambda]
        │                                                         │ (validates capacity & triggers)
        │                                                         ▼
        │                                              [AWS Step Functions: ShaadiSeatingStateMachine]
        │                                                ├── 1. ShaadiSolverLambda  (solve / minimal-churn late_rsvp)
        │                                                └── 2. ShaadiSavePlanLambda (persist snapshot to DynamoDB)
        │
        └── GET /plan/{planId} ──► [API Gateway HTTP API] ──► [ShaadiGetPlanLambda] ──► [DynamoDB: ShaadiPlans]
```

### AWS Services Used
- **AWS Amplify (`amplify.yml`):** Builds and hosts the React 18 + Vite + Tailwind CSS frontend (`frontend/`). When `VITE_API_BASE_URL` is not configured, the UI seamlessly falls back to an offline JS solver (`frontend/src/solver/localSolver.js`) so the app remains testable locally.
- **Amazon API Gateway (HTTP API — `ShaadiHttpApi`):** Exposes `POST /generate` and `GET /plan/{planId}` with CORS enabled.
- **AWS Lambda (Python 3.12):**
  - `ShaadiTriggerLambda` (`solver/shaadi_trigger_lambda.py`): Validates request payloads, `new_family` inputs, and venue seat/wheelchair capacity (`CAPACITY_EXCEEDED` / `WHEELCHAIR_CAPACITY_EXCEEDED`), starts `ShaadiSeatingStateMachine`, and returns the solved plan.
  - `ShaadiSolverLambda` (`solver/shaadi_solver_lambda.py`): Zero-dependency constraint solver with hill-climbing warm-table swap optimization (`_optimize_warm_swaps`) and a 3-pass minimal-churn late-RSVP re-solver (direct placement → minimal-churn eviction → split fallback), plus custom `new_family` generation.
  - `ShaadiSavePlanLambda` (`solver/shaadi_save_plan_lambda.py`): Persists plans, metrics, `churn_summary`, and `added_guests` to DynamoDB.
  - `ShaadiGetPlanLambda` (`solver/shaadi_get_plan_lambda.py`): Fetches saved seating plans by `planId` from DynamoDB.
- **AWS Step Functions (`infra/step_function.asl.json`):** Standard state machine (`ShaadiSeatingStateMachine`) chaining `ShaadiSolverLambda` → `ShaadiSavePlanLambda` with exponential-backoff retries.
- **Amazon DynamoDB (`ShaadiPlans`):** Pay-per-request table keyed on `planId`.

---

## 3. Repository Structure

```text
shaadi-seating-revolver/
├── contract.json                        # JSON Schema (Draft 2020-12) shared across UI, Lambdas, and dataset
├── demo_400.json                        # 400-guest winter wedding dataset + 6-guest simulated late RSVP
├── amplify.yml                          # AWS Amplify build configuration for frontend/
├── scripts/
│   ├── generate_demo_400.py             # Deterministic generator for demo_400.json
│   └── validate_dataset.py              # Validates demo_400.json against contract.json + feasibility checks
├── solver/
│   ├── shaadi_solver_lambda.py          # Initial constraint solver & minimal-churn late-RSVP re-solver
│   ├── shaadi_trigger_lambda.py         # HTTP POST /generate handler + pre-flight capacity validation
│   ├── shaadi_save_plan_lambda.py       # DynamoDB persistence Lambda
│   ├── shaadi_get_plan_lambda.py        # HTTP GET /plan/{planId} DynamoDB reader Lambda
│   └── test_lambdas.py                  # Local unit & mocked boto3 smoke tests for all 4 Lambdas
├── infra/
│   ├── template.yaml                    # AWS SAM template (DynamoDB, 4 Lambdas, Step Functions, HTTP API)
│   └── step_function.asl.json           # Step Functions ASL definition
├── frontend/
│   ├── package.json                     # React 18, Vite 6, Tailwind CSS v4, lucide-react
│   └── src/
│       ├── App.jsx                      # Main dashboard, summary bar, search, zone filters, Late RSVP trigger
│       ├── api.js                       # AWS API client (with localSolver fallback when VITE_API_BASE_URL unset)
│       ├── solver/localSolver.js        # Browser-side constraint solver mirroring the Lambda contract
│       └── components/
│           ├── TableDirectory.jsx       # BookMyShow-style stage arc & 2x5 numbered seat grid per table
│           ├── Floorplan2D.jsx          # Interactive 2D SVG venue floorplan using table x/y coordinates
│           ├── RulesView.jsx            # Live rule compliance checks & Keep-Apart Pairs table
│           └── TableInspector.jsx       # Sticky guest inspector panel with constraints & rival links
└── README.md
```

---

## 4. Data Contract & Demo Dataset (`contract.json` & `demo_400.json`)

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

### Verified Solver Results on `demo_400.json`
- **Initial 400-guest solve:** `400` seated · `0` hard violations · `0` split families · `154` warm preferences satisfied.
- **Late RSVP re-solve (`+6` Chawla family):** `406` seated · `0` hard violations · `0` split families · only **`5` existing guests moved**.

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
For late RSVPs (`action: "late_rsvp"`), pass `previous_assignments` and optionally a custom `new_family` object (`family_name`, `side`, `guest_count`, `elder_count`, `wheelchair_count`, `prefers_warm_table`, `avoid_family_ids`).

**Response (`200 OK`):**
```json
{
  "planId": "WED_WINTER_2026-a1b2c3d4",
  "event_id": "WED_WINTER_2026",
  "action": "late_rsvp",
  "status": "FEASIBLE",
  "updatedAt": "2026-12-18T08:00:00+00:00",
  "metrics": {
    "total_guests_seated": 406,
    "hard_violations": 0,
    "draught_violations": 0,
    "wheelchair_violations": 0,
    "keep_apart_violations": 0,
    "split_families": 0,
    "warm_preferences_satisfied": 154,
    "guests_moved_from_previous": 5,
    "moved_guests": []
  },
  "churn_summary": {
    "new_guests_seated": 6,
    "existing_guests_unchanged": 395,
    "existing_guests_moved": 5,
    "moved_details": []
  },
  "added_guests": [],
  "assignments": {
    "T01": ["G001", "G002", "G003"]
  }
}
```

### `GET /plan/{planId}`
Fetches a previously solved plan from the `ShaadiPlans` DynamoDB table via `ShaadiGetPlanLambda`.

---

## 6. Setup, Testing & Deployment

### 1. Validate Dataset & Run Lambda Tests Locally
```bash
git clone https://github.com/kr307/shaadi-seating-revolver.git
cd shaadi-seating-revolver

# Validate demo_400.json against contract.json + constraint feasibility
python scripts/validate_dataset.py

# Run solver and mocked AWS Lambda smoke tests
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
- [x] Initial 400-guest solver & minimal-churn late-RSVP re-solver passing local tests
- [x] Interactive frontend (BookMyShow seat grid, 2D floorplan map, rule compliance & table inspector)
- [x] AWS SAM infrastructure (`infra/template.yaml` + `infra/step_function.asl.json`) & Amplify config
- [ ] Live AWS SAM stack & Amplify deployment verified end-to-end (`Connected to AWS API`)
- [ ] Frontend wired for custom `new_family` late-RSVP input *(if included in final demo)*
- [ ] Student verification completed on AWS Builder Center (SheerID)
- [ ] Demo video recorded (< 3 minutes): *[TODO: Add YouTube / Loom link]*

---

## 8. Team & Roles

| Member | GitHub | Focus Area |
| --- | --- | --- |
| Kritika | [`@kr307`](https://github.com/kr307) | Data contract (`contract.json`), 400-guest demo dataset (`demo_400.json`), validation scripts, documentation |
| ARC7666 | [`@ARC7666`](https://github.com/ARC7666) | Frontend UI (`TableDirectory`, `Floorplan2D`, `RulesView`, `TableInspector`), AWS Amplify setup, initial SAM infra & solver |
| shubh-exe23 | [`@shubh-exe23`](https://github.com/shubh-exe23) | AWS Lambda backend (`ShaadiTriggerLambda`, `ShaadiSolverLambda` custom `new_family` & `churn_summary`, `ShaadiSavePlanLambda` DynamoDB persistence) |
