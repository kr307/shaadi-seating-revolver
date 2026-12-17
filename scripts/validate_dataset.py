"""Validate a wedding seating dataset (demo_400.json) against contract.json and feasibility rules."""

from __future__ import annotations

import json
import sys
from pathlib import Path


def validate_with_jsonschema(data: dict, schema: dict) -> None:
    """Validate structure using jsonschema if available."""
    try:
        import jsonschema
    except ImportError:
        print("[WARN] 'jsonschema' package not installed; skipping JSON Schema validation and running semantic checks.")
        return
    jsonschema.validate(instance=data, schema=schema)
    print("[OK] JSON Schema validation passed against contract.json.")


def validate_semantics(data: dict) -> None:
    """Verify IDs, referential integrity, non-contradictory rules, and capacity feasibility."""
    tables = data["tables"]
    guests = data["guests"]
    constraints = data["constraints"]

    assert data["event"]["total_guests"] == len(guests), (
        f"event.total_guests ({data['event']['total_guests']}) != len(guests) ({len(guests)})"
    )

    table_ids = [t["table_id"] for t in tables]
    assert len(table_ids) == len(set(table_ids)), "Duplicate table_id found"

    guest_ids = [g["guest_id"] for g in guests]
    assert len(guest_ids) == len(set(guest_ids)), "Duplicate guest_id found"
    guest_set = set(guest_ids)

    # Referential checks for keep_together_groups
    group_by_guest: dict[str, str] = {}
    max_table_cap = max(t["capacity"] for t in tables)
    for grp in constraints["keep_together_groups"]:
        assert len(grp["guest_ids"]) <= max_table_cap, (
            f"Group {grp['group_id']} size {len(grp['guest_ids'])} exceeds max table capacity {max_table_cap}"
        )
        for gid in grp["guest_ids"]:
            assert gid in guest_set, f"Unknown guest_id {gid} in {grp['group_id']}"
            group_by_guest[gid] = grp["group_id"]

    # Referential & contradiction checks for keep_apart_pairs
    for pair in constraints["keep_apart_pairs"]:
        ga, gb = pair["guest_a"], pair["guest_b"]
        assert ga in guest_set and gb in guest_set, f"Unknown guest in pair {pair['rule_id']}"
        assert ga != gb, f"Self-conflict in {pair['rule_id']}"
        if ga in group_by_guest and gb in group_by_guest:
            assert group_by_guest[ga] != group_by_guest[gb], (
                f"Contradiction in {pair['rule_id']}: {ga} and {gb} share keep_together_group {group_by_guest[ga]}"
            )

    # Capacity and constraint feasibility checks
    total_seats = sum(t["capacity"] for t in tables)
    warm_seats = sum(t["capacity"] for t in tables if t["warmth_tier"] == "warm")
    non_draught_seats = sum(t["capacity"] for t in tables if t["warmth_tier"] != "draughty")
    wc_slots = sum(t["max_wheelchairs"] for t in tables if t["wheelchair_accessible"])

    wc_guests = sum(1 for g in guests if g["requires_wheelchair"])
    avoid_draught_guests = sum(1 for g in guests if g["avoid_draught"])
    prefers_warm_guests = sum(1 for g in guests if g["prefers_warm_table"])

    assert len(guests) <= total_seats, f"Not enough seats: {len(guests)} guests > {total_seats} seats"
    assert wc_guests <= wc_slots, f"Not enough wheelchair slots: {wc_guests} > {wc_slots}"
    assert avoid_draught_guests <= non_draught_seats, (
        f"Not enough non-draught seats: {avoid_draught_guests} > {non_draught_seats}"
    )

    # Late RSVP feasibility check if present
    late = data.get("simulated_late_rsvp")
    late_count = 0
    if late:
        late_guests = late["guests"]
        late_count = len(late_guests)
        late_ids = {g["guest_id"] for g in late_guests}
        assert not (late_ids & guest_set), "simulated_late_rsvp guest_ids overlap with base guests"
        assert len(guests) + late_count <= total_seats, "Not enough seats after late RSVP"
        assert wc_guests + sum(1 for g in late_guests if g["requires_wheelchair"]) <= wc_slots, (
            "Not enough wheelchair slots after late RSVP"
        )
        assert avoid_draught_guests + sum(1 for g in late_guests if g["avoid_draught"]) <= non_draught_seats, (
            "Not enough non-draught seats after late RSVP"
        )

    print("[OK] Semantic and feasibility checks passed:")
    print(f"     Tables: {len(tables)} ({total_seats} total seats | {warm_seats} warm | {non_draught_seats} non-draught | {wc_slots} wheelchair slots)")
    print(f"     Guests: {len(guests)} (+ {late_count} simulated late RSVP)")
    print(f"     Needs : {avoid_draught_guests} avoid_draught | {wc_guests} requires_wheelchair | {prefers_warm_guests} prefers_warm_table (warm contention: {prefers_warm_guests}/{warm_seats})")
    print(f"     Rules : {len(constraints['keep_together_groups'])} keep_together_groups | {len(constraints['keep_apart_pairs'])} keep_apart_pairs")


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    schema_path = root / "contract.json"
    data_path = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "demo_400.json"

    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    data = json.loads(data_path.read_text(encoding="utf-8"))

    validate_with_jsonschema(data, schema)
    validate_semantics(data)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
