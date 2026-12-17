# Shaadi Seating Revolver

> Built for **Winter Hacks (Bharat Builds Tour — WeMakeDevs x AWS Builder Center)** · Dec 17–20, 2026

An AWS-powered winter wedding seating solver and live floorplan visualizer that seats **400 guests** across heated, moderate, and draughty tables while handling real-world constraints — grandparents away from cold draughts, wheelchair accessibility, feuding uncles kept apart, and minimal-disruption re-seating when a family RSVPs at the last minute.

---

## 1. Problem & Why It Matters

At a North Indian winter wedding, seating 400 guests is never just filling 45 tables:
- **Draught protection:** Grandparents, elders, and infants (`avoid_draught: true`) must never be seated near entrance or window draughts.
- **Wheelchair access:** Guests requiring wheelchairs (`requires_wheelchair: true`) need accessible tables with reserved wheelchair capacity (`max_wheelchairs`).
- **Family & conflict rules:** Families want to stay together (`keep_together_groups`), while specific pairs of relatives — like *"those two uncles"* (`keep_apart_pairs`) — must be kept at separate tables.
- **Warm-table contention:** Over 65% of guests prefer warm tables near heaters, far exceeding warm-seat capacity (`180` warm seats vs `277` warm preferences in `demo_400.json`).
- **The hard part (Last-minute RSVPs):** When a family confirms at the last minute (e.g., delayed winter flight), the system must re-solve the seating chart while minimizing how many already-seated guests get moved (`seat_churn_penalty`).

---

## 2. Planned AWS Architecture

> *[TODO: Update with final service endpoints and architecture diagram screenshot before Sunday submission]*

```text
[AWS Amplify UI]  ──►  [API Gateway / Lambda]  ──►  [AWS Step Functions]
 (Floorplan &           (Validate request &           ├── Initial 400-Guest Solve (Lambda)
  RSVP Console)          trigger workflow)            ├── Constraint & Score Audit (Lambda)
                                                      └── Late-RSVP Minimal-Churn Re-Solve (Lambda)
```

- **AWS Amplify:** Interactive 2D wedding hall floorplan (rendered from table `x`, `y` coordinates), constraint filter, and live "Simulate Late RSVP" trigger.
- **AWS Step Functions:** Orchestrates multi-step solving, constraint verification, and incremental re-solving on last-minute RSVP updates.
- **AWS Lambda:** Runs the constraint-based seating solver and computes constraint satisfaction / churn metrics.
- *(Optional)* **Amazon DynamoDB / S3:** Stores wedding datasets, active seating snapshots, and revision history.

---

## 3. Repository Structure

```text
shaadi-seating-revolver/
├── contract.json                # JSON Schema (Draft 2020-12) shared across UI, solver, and data
├── demo_400.json                # Clean 400-guest winter wedding dataset + 6-guest simulated late RSVP
├── scripts/
│   ├── generate_demo_400.py     # Deterministic generator for demo_400.json
│   └── validate_dataset.py      # Validates schema + constraint feasibility
├── solver/                      # [TODO] Lambda solver & constraint engine
├── infra/                       # [TODO] Step Functions ASL / SAM or CDK template
├── frontend/                    # [TODO] AWS Amplify web app
└── README.md
```

---

## 4. Data Contract & Demo Dataset (`contract.json` & `demo_400.json`)

All components communicate using the schema defined in [`contract.json`](./contract.json).

### Dataset Highlights (`demo_400.json`)
- **Tables (`45` tables, `450` seats):**
  - `18` **Warm** tables (`180` seats) — `indoor_core` & `heater_patio`
  - `17` **Moderate** tables (`170` seats) — `tent_center`
  - `10` **Draughty** tables (`100` seats) — `entrance_draught` & `window_draught`
  - `14` **Wheelchair-accessible** tables (`28` total wheelchair slots)
- **Guests (`400` confirmed + `6` simulated late RSVP):**
  - `51` guests with `avoid_draught: true` (grandparents, elders, young children)
  - `14` guests with `requires_wheelchair: true`
  - `277` guests with `prefers_warm_table: true` (creates realistic contention for `180` warm seats)
- **Constraints:**
  - `91` `keep_together_groups` (family & friend parties of 2–7 guests)
  - `6` `keep_apart_pairs` (including `Chacha Ramesh Sharma` & `Tauji Suresh Verma`)
  - `simulated_late_rsvp`: `FAM_LATE_01` (6-member Chawla family arriving late, including 1 grandparent using a wheelchair)

### Validate the Dataset Locally

```bash
python scripts/validate_dataset.py
```

To regenerate `demo_400.json` deterministically:

```bash
python scripts/generate_demo_400.py
```

---

## 5. Expected Solver Output Shape (Team Alignment Draft)

> *[TODO: Finalize exact solver response fields with backend & frontend teammates]*

```json
{
  "event_id": "WED_WINTER_2026",
  "status": "FEASIBLE",
  "metrics": {
    "total_guests_seated": 400,
    "hard_violations": 0,
    "warm_preferences_satisfied": 172,
    "guests_moved_from_previous": 0
  },
  "assignments": {
    "T01": ["G001", "G002", "G003", "G004", "G005", "G006"]
  }
}
```

---

## 6. Setup & Running Locally

> *[TODO: Add solver, Step Functions / SAM Local, and Amplify frontend run commands as modules are added]*

1. Clone the repository:
   ```bash
   git clone https://github.com/kr307/shaadi-seating-revolver.git
   cd shaadi-seating-revolver
   ```
2. Validate the demo dataset:
   ```bash
   python scripts/validate_dataset.py
   ```

---

## 7. Demo Video & Submission Checklist

- [ ] Working end-to-end seating solve on `demo_400.json`
- [ ] Working last-minute RSVP re-solve with minimal guest movement
- [ ] Deployed / running on AWS (Amplify + Step Functions + Lambda)
- [ ] Student verification completed on AWS Builder Center (SheerID)
- [ ] Demo video recorded (< 3 minutes): *[TODO: Add YouTube / Loom link]*

---

## 8. Team & Roles

> *[TODO: Fill in teammate names and GitHub handles]*

| Member | Focus Area |
| --- | --- |
| Kritika (`@kr307`) | Data contract (`contract.json`), 400-guest demo dataset (`demo_400.json`), documentation |
| *[Teammate 2]* | Seating solver algorithm & AWS Lambda |
| *[Teammate 3]* | AWS Step Functions orchestration & API |
| *[Teammate 4]* | Frontend floorplan UI & AWS Amplify deployment |
