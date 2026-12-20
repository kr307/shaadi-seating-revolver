<p align="left">
  <img src="./frontend/public/swayamvaram-logo-header.png" alt="SwayamVaram" height="64" />
</p>

> *Shaadi aapki, Zimmedari hamari* — An AWS serverless wedding seating solver and interactive floorplan manager built for **Winter Hacks (Bharat Builds Tour — WeMakeDevs x AWS Builder Center)**.

**SwayamVaram** turns raw guest spreadsheets (`.csv` / `.xlsx`) or manual guest lists into constraint-verified banquet seating plans. It handles **configurable halls (`0–100` tables × `4–16` chairs/table)**, keeps elders and children away from cold draughts, honors wheelchair capacity limits, seats families together, keeps rival pairs apart, and **re-seats late RSVPs with minimal disruption** to everyone else.

---

## The Problem vs. Our Solution

Seating 400 guests at a North Indian winter wedding is a real constraint-optimization problem—not just filling chairs:

| What the Problem Asks | How SwayamVaram Solves It |
| --- | --- |
| **Protect elders & children from cold draughts** | Guests marked `avoid_draught` are strictly blocked from `entrance_draught` and `window_draught` tables. |
| **Respect wheelchair capacity limits** | Guests with `requires_wheelchair` are placed only at `wheelchair_accessible` tables within each table's `max_wheelchairs` limit. |
| **Keep families together** | Family groups (`keep_together_groups`) are placed atomically at the same table to avoid splitting relatives. |
| **Keep conflicting guests apart** | Rival pairs (`keep_apart_pairs`, e.g., feuding uncles) are never assigned to the same table. |
| **Handle warm-seat contention** | When `277` guests prefer warm tables but only `180` warm seats exist, priority-ranked placement + warm-swap optimization (`_optimize_warm_swaps`) maximizes satisfaction. |
| **Accommodate last-minute RSVPs with minimal churn** | A 3-pass re-solver (direct placement → 3-hop BFS minimal-churn relocation → split fallback) seats late families while moving as few existing guests as possible. |

---

## Key Features

- **Guest List Intake:** Upload `.csv`, `.xlsx`, or `.tsv` spreadsheets (`ShaadiScanLambda` or browser parser), load the 18-guest sample or 400-guest demo sheet, or enter guests manually.
- **Dynamic Hall Configuration:** Adjust hall size on the fly (`0–100` tables, `4–16` chairs per table) with live seat and wheelchair-slot capacity checks and one-click **Auto-fit Hall**.
- **Interactive Seating Plan:** Browse tables by thermal zone (*Warm*, *Moderate*, *Breeze*), search guests/families/table IDs, and expand/collapse sections (3 tables previewed per section with *Show more*).
- **2D Venue Floorplan Map:** Interactive SVG layout plotted from table coordinates showing stage, thermal zones, wheelchair badges, and selection states.
- **Table Inspector & Live Editing:** Inspect seated guests, view dietary preferences and rule constraints, move or delete guests, and delete/manage custom RSVP families.
- **Rules & Conflicts Dashboard:** Live compliance verification for draught protection, wheelchair limits, keep-together families, and keep-apart pairs.
- **Shareable Plan Links:** Persist solved snapshots to Amazon DynamoDB and reopen them instantly via `?planId=...`.
- **Offline Fallback Mode:** When `VITE_API_BASE_URL` is unset, the frontend automatically runs a matching browser-side solver (`frontend/src/solver/localSolver.js`) so the app works seamlessly offline.

---

## AWS Serverless Architecture

![SwayamVaram AWS Serverless Wedding Seating Planner Architecture](./docs/architecture/architecture-overview.jpg)

The application is split into four clean serverless layers:

### 1. Client & Frontend Layer (`AWS Amplify`)
- **Stack:** React 18, Vite 6, Tailwind CSS v4, `lucide-react`.
- **Hosting & CI/CD:** Built and deployed via [`amplify.yml`](./amplify.yml).
- **Modules:** Spreadsheet upload / manual intake, dynamic hall configurator, seating plan table grid, 2D floorplan map, table inspector drawer, late-RSVP re-solver modal, and shareable plan links.

<details>
<summary>View Portion 1 Diagram — Client & Frontend Layer</summary>

![Portion 1: Client & Frontend](./docs/architecture/portion-1-frontend.jpg)
</details>

### 2. API & Routing Layer (`Amazon API Gateway`)
- **HTTP API (`ShaadiHttpApi`)** handles CORS preflight (`OPTIONS`), routing, and rate limiting across three endpoints:

| Method & Route | Target Lambda | Purpose |
| --- | --- | --- |
| `POST /scan` | `ShaadiScanLambda` | Parses uploaded `.csv` / `.xlsx` guest sheets into structured JSON |
| `POST /generate` | `ShaadiTriggerLambda` | Validates capacity & triggers the Step Functions seating workflow |
| `GET /plan/{planId}` | `ShaadiGetPlanLambda` | Fetches and decompresses a saved seating plan from DynamoDB |

<details>
<summary>View Portion 2 Diagram — API & Routing Layer</summary>

![Portion 2: API & Routing](./docs/architecture/portion-2-api-gateway.jpg)
</details>

### 3. Compute & Orchestration Layer (`AWS Step Functions` + `AWS Lambda`)
- **Orchestration (`ShaadiSeatingStateMachine`):** Chains solver execution and persistence with retries:
  `Trigger → Run Solver → Save Plan → Response`
- **Lambda Functions (`solver/`, Python 3.12):**
  - **`ShaadiScanLambda`** (`solver/shaadi_scan_lambda.py`): Parses CSV, XLSX, and spreadsheet text into the shared data contract.
  - **`ShaadiTriggerLambda`** (`solver/shaadi_trigger_lambda.py`): Validates request payloads and venue seat/wheelchair capacity (`CAPACITY_EXCEEDED` / `WHEELCHAIR_CAPACITY_EXCEEDED`), then starts Step Functions.
  - **`ShaadiSolverLambda`** (`solver/shaadi_solver_lambda.py`): Zero-dependency constraint solver featuring priority-ranked warm placement, hill-climbing warm-swap optimization, and a 3-hop BFS minimal-churn late-RSVP re-solver.
  - **`ShaadiSavePlanLambda`** (`solver/shaadi_save_plan_lambda.py`): Compresses the full plan snapshot (`gzip` + `base64`) and writes it to DynamoDB.
  - **`ShaadiGetPlanLambda`** (`solver/shaadi_get_plan_lambda.py`): Reads from DynamoDB and decompresses `plan_snapshot_gz` for instant browser load.

<details>
<summary>View Portion 3 Diagram — Compute & Orchestration Layer</summary>

![Portion 3: Compute & Orchestration](./docs/architecture/portion-3-compute-orchestration.jpg)
</details>

### 4. Persistence & Storage Layer (`Amazon DynamoDB`)
- **Table Name:** `ShaadiPlans` (Pay-per-request / on-demand billing)
- **Partition Key:** `planId` (`String`)
- **Stored Attributes:**

| Attribute | Type | Description |
| --- | --- | --- |
| `planId` | String (PK) | Unique identifier used in shareable URLs (`?planId=...`) |
| `assignments` | JSON Map | Mapping of `table_id → [guest_id, ...]` |
| `metrics` | JSON Map | Seated count, violation counts, warm preferences met, churn stats |
| `plan_snapshot_gz` | String | `gzip` + `base64` compressed full snapshot (stays well under DynamoDB's 400 KB item limit) |
| `updatedAt` | String | ISO-8601 UTC timestamp of the last save |

<details>
<summary>View Portion 4 Diagram — Persistence & Storage Layer</summary>

![Portion 4: Persistence & Storage](./docs/architecture/portion-4-persistence-dynamodb.jpg)
</details>

---

## Verified Benchmark (`demo_400.json`)

All layers share the schema defined in [`contract.json`](./contract.json).

- **Venue:** `45` tables (`450` seats) — `18` Warm (`180` seats), `17` Moderate (`170` seats), `10` Draughty (`100` seats), `14` Wheelchair-accessible (`28` slots).
- **Guests:** `400` confirmed + `6` simulated late RSVP (`51` `avoid_draught`, `14` `requires_wheelchair`, `277` `prefers_warm_table`).
- **Constraints:** `91` `keep_together_groups` and `6` `keep_apart_pairs`.

| Scenario | Guests Seated | Hard Violations | Split Families | Warm Met | Existing Guests Moved |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial Solve (`action: "solve"`) | `400` | `0` | `0` | `154` | — |
| Late RSVP (`+6` Chawla family) | `406` | `0` | `0` | `154` | **`5`** |

---

## API Reference

### `POST /generate`
```json
{
  "action": "solve",
  "dataset": { "...": "contents of demo_400.json" }
}
```
For late RSVPs, set `"action": "late_rsvp"` and include `previous_assignments` (and optionally a custom `new_family` object).

```json
{
  "planId": "WED_WINTER_2026-a1b2c3d4",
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
    "guests_moved_from_previous": 5
  },
  "assignments": {
    "T01": ["G001", "G002", "G003"]
  }
}
```

### `GET /plan/{planId}`
Returns the saved seating plan snapshot from `ShaadiPlans` in DynamoDB.

---

## Repository Structure

```text
shaadi-seating-revolver/
├── contract.json                        # Shared JSON Schema across UI, Lambdas, and dataset
├── demo_400.json                        # 400-guest winter wedding dataset + 6-guest late RSVP
├── amplify.yml                          # AWS Amplify build config for frontend/
├── docs/architecture/                   # AWS architecture & layer diagrams
├── infra/
│   ├── template.yaml                    # AWS SAM template (DynamoDB, Lambdas, Step Functions, HTTP API)
│   └── step_function.asl.json           # Step Functions ASL workflow definition
├── solver/
│   ├── shaadi_scan_lambda.py            # CSV / XLSX guest sheet parser Lambda
│   ├── shaadi_trigger_lambda.py         # POST /generate handler + capacity validation
│   ├── shaadi_solver_lambda.py          # Constraint solver & 3-hop BFS late-RSVP re-solver
│   ├── shaadi_save_plan_lambda.py       # Gzip snapshot compressor & DynamoDB writer
│   ├── shaadi_get_plan_lambda.py        # DynamoDB reader & snapshot decompressor
│   └── test_lambdas.py                  # Local unit & mocked boto3 smoke tests
├── scripts/
│   ├── generate_demo_400.py             # Deterministic demo_400.json generator
│   └── validate_dataset.py              # Schema & feasibility validator
└── frontend/
    └── src/
        ├── App.jsx                      # Main dashboard, filters, search, and Late RSVP flow
        ├── api.js                       # API Gateway client with automatic offline fallback
        ├── solver/localSolver.js        # Browser-side solver mirroring Lambda behavior
        ├── utils/                       # Hall generator & spreadsheet parser utilities
        └── components/                  # IntakePage, TableDirectory, Floorplan2D, TableInspector, RulesView
```

---

## Local Setup & Deployment

### 1. Validate Dataset & Run Backend Tests
```bash
git clone https://github.com/kr307/shaadi-seating-revolver.git
cd shaadi-seating-revolver

python scripts/validate_dataset.py
python solver/test_lambdas.py
```

### 2. Run the Frontend Locally
```bash
cd frontend
npm install
npm run dev
```
*(Optional)* To connect to a live AWS backend, create `frontend/.env.local`:
```bash
VITE_API_BASE_URL=https://<api-id>.execute-api.<region>.amazonaws.com
```
When omitted, the app automatically uses `localSolver.js`.

### 3. Deploy Backend with AWS SAM
```bash
cd infra
sam build
sam deploy --guided
```
Set the resulting `ApiInvokeUrl` stack output as `VITE_API_BASE_URL` in **AWS Amplify** to connect the hosted frontend to the live AWS API.
