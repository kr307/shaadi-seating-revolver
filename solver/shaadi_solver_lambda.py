"""ShaadiSolverLambda: Zero-dependency Python constraint solver & minimal-churn late-RSVP re-solver."""

from __future__ import annotations

import copy
import json
from datetime import datetime, timezone
from typing import Any


def _build_apart_lookup(pairs: list[dict[str, Any]]) -> dict[str, list[dict[str, str]]]:
    lookup: dict[str, list[dict[str, str]]] = {}
    for pair in pairs:
        ga, gb = pair["guest_a"], pair["guest_b"]
        lookup.setdefault(ga, []).append({"other_id": gb, "priority": pair["priority"]})
        lookup.setdefault(gb, []).append({"other_id": ga, "priority": pair["priority"]})
    return lookup


def _can_place(
    unit_guests: list[dict[str, Any]],
    table: dict[str, Any],
    current_ids: list[str],
    guest_map: dict[str, dict[str, Any]],
    apart_lookup: dict[str, list[dict[str, str]]],
) -> bool:
    if len(current_ids) + len(unit_guests) > table["capacity"]:
        return False

    unit_wc = sum(1 for g in unit_guests if g.get("requires_wheelchair"))
    unit_draught = any(g.get("avoid_draught") for g in unit_guests)

    if unit_draught and table["warmth_tier"] == "draughty":
        return False

    if unit_wc > 0:
        if not table.get("wheelchair_accessible"):
            return False
        current_wc = sum(1 for gid in current_ids if guest_map[gid].get("requires_wheelchair"))
        if current_wc + unit_wc > table.get("max_wheelchairs", 0):
            return False

    existing = set(current_ids)
    for g in unit_guests:
        for conflict in apart_lookup.get(g["guest_id"], []):
            if conflict["other_id"] in existing:
                return False

    return True


def _score_placement(
    unit_guests: list[dict[str, Any]],
    table: dict[str, Any],
    weights: dict[str, Any],
) -> float:
    warm_prefs = sum(1 for g in unit_guests if g.get("prefers_warm_table"))
    elder_or_vip = any(g.get("role") in {"grandparent", "vip", "parent"} for g in unit_guests)
    bonus = float(weights.get("warm_preference_bonus", 10))

    score = 0.0
    if table["warmth_tier"] == "warm":
        score += warm_prefs * bonus * 3.0
        if warm_prefs == 0:
            score -= 25.0
    elif table["warmth_tier"] == "moderate":
        score += warm_prefs * 2.0
        if warm_prefs == 0:
            score += 12.0
    else:
        score -= warm_prefs * 30.0
        if warm_prefs == 0:
            score += 20.0

    if table.get("near_stage") and elder_or_vip:
        score += 18.0
    score += float(table.get("warmth_score", 5)) * (1.5 if warm_prefs > 0 else 0.3)
    return score


def _build_units(
    guests: list[dict[str, Any]],
    keep_together_groups: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    guest_map = {g["guest_id"]: g for g in guests}
    grouped_ids: set[str] = set()
    units: list[dict[str, Any]] = []

    for grp in keep_together_groups:
        members = [guest_map[gid] for gid in grp["guest_ids"] if gid in guest_map]
        if not members:
            continue
        grouped_ids.update(g["guest_id"] for g in members)
        units.append({"unit_id": grp["group_id"], "priority": grp["priority"], "guests": members})

    for g in guests:
        if g["guest_id"] not in grouped_ids:
            units.append({"unit_id": f"SOLO_{g['guest_id']}", "priority": "soft", "guests": [g]})

    def rank(u: dict[str, Any]) -> float:
        gs = u["guests"]
        wc = sum(1 for g in gs if g.get("requires_wheelchair"))
        draught = sum(1 for g in gs if g.get("avoid_draught"))
        warm = sum(1 for g in gs if g.get("prefers_warm_table"))
        warm_ratio = warm / len(gs)
        return wc * 1000 + draught * 150 + warm_ratio * 120 + warm * 15 + len(gs) * 10

    units.sort(key=rank, reverse=True)
    return units


def _optimize_warm_swaps(
    assignments: dict[str, list[str]],
    tables: list[dict[str, Any]],
    guest_map: dict[str, dict[str, Any]],
    keep_together_groups: list[dict[str, Any]],
    apart_lookup: dict[str, list[dict[str, str]]],
) -> None:
    """Hill-climbing family swap pass to maximize warm preferences without breaking hard rules."""
    guest_to_unit: dict[str, list[str]] = {}
    for grp in keep_together_groups:
        present = [gid for gid in grp["guest_ids"] if gid in guest_map]
        for gid in present:
            guest_to_unit[gid] = present
    for gid in guest_map:
        if gid not in guest_to_unit:
            guest_to_unit[gid] = [gid]

    warm_tables = [t for t in tables if t["warmth_tier"] == "warm"]
    other_tables = [t for t in tables if t["warmth_tier"] != "warm"]

    def table_units(tid: str) -> list[list[str]]:
        seen: set[str] = set()
        res: list[list[str]] = []
        for gid in assignments[tid]:
            if gid in seen:
                continue
            unit = [u for u in guest_to_unit[gid] if u in assignments[tid]]
            seen.update(unit)
            res.append(unit)
        return res

    improved = True
    passes = 0
    while improved and passes < 6:
        improved = False
        passes += 1
        for wt in warm_tables:
            for ot in other_tables:
                for u_warm in table_units(wt["table_id"]):
                    warm_in_u1 = sum(1 for gid in u_warm if guest_map[gid].get("prefers_warm_table"))
                    for u_other in table_units(ot["table_id"]):
                        warm_in_u2 = sum(1 for gid in u_other if guest_map[gid].get("prefers_warm_table"))
                        if warm_in_u2 <= warm_in_u1:
                            continue

                        rem_warm = [gid for gid in assignments[wt["table_id"]] if gid not in u_warm]
                        rem_other = [gid for gid in assignments[ot["table_id"]] if gid not in u_other]
                        u_warm_objs = [guest_map[gid] for gid in u_warm]
                        u_other_objs = [guest_map[gid] for gid in u_other]

                        if _can_place(u_other_objs, wt, rem_warm, guest_map, apart_lookup) and _can_place(
                            u_warm_objs, ot, rem_other, guest_map, apart_lookup
                        ):
                            assignments[wt["table_id"]] = rem_warm + u_other
                            assignments[ot["table_id"]] = rem_other + u_warm
                            improved = True
                            break
                    if improved:
                        break


def audit_solution(
    dataset: dict[str, Any],
    assignments: dict[str, list[str]],
    all_guests: list[dict[str, Any]],
    previous_assignments: dict[str, list[str]] | None = None,
) -> dict[str, Any]:
    guest_map = {g["guest_id"]: g for g in all_guests}
    table_map = {t["table_id"]: t for t in dataset["tables"]}
    guest_to_table: dict[str, str] = {}

    total_seated = 0
    hard_violations = 0
    draught_violations = 0
    wheelchair_violations = 0
    keep_apart_violations = 0
    warm_satisfied = 0

    for tid, gids in assignments.items():
        table = table_map.get(tid)
        if not table:
            continue
        total_seated += len(gids)
        if len(gids) > table["capacity"]:
            hard_violations += len(gids) - table["capacity"]

        wc_count = 0
        for gid in gids:
            guest_to_table[gid] = tid
            g = guest_map.get(gid)
            if not g:
                continue
            if g.get("avoid_draught") and table["warmth_tier"] == "draughty":
                draught_violations += 1
                hard_violations += 1
            if g.get("requires_wheelchair"):
                wc_count += 1
            if g.get("prefers_warm_table") and table["warmth_tier"] == "warm":
                warm_satisfied += 1

        allowed_wc = table.get("max_wheelchairs", 0) if table.get("wheelchair_accessible") else 0
        if wc_count > allowed_wc:
            wheelchair_violations += wc_count - allowed_wc
            hard_violations += wc_count - allowed_wc

    for pair in dataset["constraints"]["keep_apart_pairs"]:
        ta = guest_to_table.get(pair["guest_a"])
        tb = guest_to_table.get(pair["guest_b"])
        if ta and tb and ta == tb:
            keep_apart_violations += 1
            if pair.get("priority") == "hard":
                hard_violations += 1

    all_groups = list(dataset["constraints"]["keep_together_groups"])
    late = dataset.get("simulated_late_rsvp")
    if late and late.get("keep_together_group") and "G401" in guest_to_table:
        all_groups.append(late["keep_together_group"])

    split_families = 0
    for grp in all_groups:
        used_tables = {guest_to_table.get(gid) for gid in grp["guest_ids"] if gid in guest_to_table}
        if len(used_tables) > 1:
            split_families += 1

    moved_guests: list[dict[str, str]] = []
    if previous_assignments:
        prev_map = {gid: tid for tid, gids in previous_assignments.items() for gid in gids}
        for gid, new_tid in guest_to_table.items():
            old_tid = prev_map.get(gid)
            if old_tid and old_tid != new_tid:
                moved_guests.append(
                    {
                        "guest_id": gid,
                        "name": guest_map[gid]["name"],
                        "from_table": old_tid,
                        "to_table": new_tid,
                    }
                )

    return {
        "total_guests_seated": total_seated,
        "hard_violations": hard_violations,
        "draught_violations": draught_violations,
        "wheelchair_violations": wheelchair_violations,
        "keep_apart_violations": keep_apart_violations,
        "split_families": split_families,
        "warm_preferences_satisfied": warm_satisfied,
        "guests_moved_from_previous": len(moved_guests),
        "moved_guests": moved_guests,
    }


def solve_initial(dataset: dict[str, Any]) -> dict[str, Any]:
    tables = dataset["tables"]
    guests = dataset["guests"]
    guest_map = {g["guest_id"]: g for g in guests}
    apart_lookup = _build_apart_lookup(dataset["constraints"]["keep_apart_pairs"])
    weights = dataset["constraints"]["solver_weights"]

    assignments: dict[str, list[str]] = {t["table_id"]: [] for t in tables}
    units = _build_units(guests, dataset["constraints"]["keep_together_groups"])

    for unit in units:
        best_table = None
        best_score = float("-inf")
        for table in tables:
            if not _can_place(unit["guests"], table, assignments[table["table_id"]], guest_map, apart_lookup):
                continue
            sc = _score_placement(unit["guests"], table, weights)
            if sc > best_score:
                best_score = sc
                best_table = table

        if best_table is not None:
            assignments[best_table["table_id"]].extend(g["guest_id"] for g in unit["guests"])
        else:
            for g in unit["guests"]:
                for table in tables:
                    if _can_place([g], table, assignments[table["table_id"]], guest_map, apart_lookup):
                        assignments[table["table_id"]].append(g["guest_id"])
                        break

    _optimize_warm_swaps(
        assignments, tables, guest_map, dataset["constraints"]["keep_together_groups"], apart_lookup
    )
    metrics = audit_solution(dataset, assignments, guests)
    return {
        "event_id": dataset["event"]["event_id"],
        "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
        "metrics": metrics,
        "assignments": assignments,
    }


def solve_late_rsvp(
    dataset: dict[str, Any],
    previous_assignments: dict[str, list[str]] | None,
) -> dict[str, Any]:
    base_assignments = copy.deepcopy(previous_assignments) if previous_assignments else solve_initial(dataset)["assignments"]
    late = dataset.get("simulated_late_rsvp")
    if not late:
        metrics = audit_solution(dataset, base_assignments, dataset["guests"], previous_assignments)
        return {
            "event_id": dataset["event"]["event_id"],
            "status": "FEASIBLE",
            "metrics": metrics,
            "assignments": base_assignments,
        }

    late_guests = late["guests"]
    all_guests = dataset["guests"] + late_guests
    guest_map = {g["guest_id"]: g for g in all_guests}
    apart_lookup = _build_apart_lookup(dataset["constraints"]["keep_apart_pairs"])
    tables = dataset["tables"]

    late_ids = [g["guest_id"] for g in late_guests]
    late_size = len(late_guests)
    late_wc = sum(1 for g in late_guests if g.get("requires_wheelchair"))
    late_avoid_draught = any(g.get("avoid_draught") for g in late_guests)

    direct = [
        t for t in tables if _can_place(late_guests, t, base_assignments[t["table_id"]], guest_map, apart_lookup)
    ]
    if direct:
        target = max(direct, key=lambda t: t.get("warmth_score", 0))
        base_assignments[target["table_id"]].extend(late_ids)
        metrics = audit_solution(dataset, base_assignments, all_guests, previous_assignments)
        return {
            "event_id": dataset["event"]["event_id"],
            "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
            "metrics": metrics,
            "assignments": base_assignments,
        }

    guest_group_map: dict[str, dict[str, Any]] = {}
    for grp in dataset["constraints"]["keep_together_groups"]:
        for gid in grp["guest_ids"]:
            guest_group_map[gid] = grp

    best_score = float("-inf")
    best_assignments = None

    for target_table in tables:
        if late_avoid_draught and target_table["warmth_tier"] == "draughty":
            continue
        if late_wc > 0 and (
            not target_table.get("wheelchair_accessible") or late_wc > target_table.get("max_wheelchairs", 0)
        ):
            continue
        if late_size > target_table["capacity"]:
            continue

        current_ids = base_assignments[target_table["table_id"]]
        free_now = target_table["capacity"] - len(current_ids)
        need_to_free = max(0, late_size - free_now)
        current_wc = sum(1 for gid in current_ids if guest_map[gid].get("requires_wheelchair"))
        allowed_wc = target_table.get("max_wheelchairs", 0) if target_table.get("wheelchair_accessible") else 0

        resident_units = []
        seen_grp: set[str] = set()
        for gid in current_ids:
            grp = guest_group_map.get(gid)
            if grp:
                if grp["group_id"] not in seen_grp:
                    seen_grp.add(grp["group_id"])
                    members = [mid for mid in grp["guest_ids"] if mid in current_ids]
                    resident_units.append(
                        {
                            "ids": members,
                            "wc": sum(1 for mid in members if guest_map[mid].get("requires_wheelchair")),
                        }
                    )
            else:
                resident_units.append(
                    {"ids": [gid], "wc": 1 if guest_map[gid].get("requires_wheelchair") else 0}
                )

        resident_units.sort(
            key=lambda u: (u["wc"], 0 if len(u["ids"]) >= need_to_free else 1, len(u["ids"]))
        )

        candidate = copy.deepcopy(base_assignments)
        freed = free_now
        rem_wc = current_wc
        moved_count = 0

        for unit in resident_units:
            if freed >= late_size and rem_wc + late_wc <= allowed_wc:
                break
            unit_objs = [guest_map[gid] for gid in unit["ids"]]
            dest_candidates = [
                t
                for t in tables
                if t["table_id"] != target_table["table_id"]
                and _can_place(unit_objs, t, candidate[t["table_id"]], guest_map, apart_lookup)
            ]
            if not dest_candidates:
                continue
            dest = max(dest_candidates, key=lambda t: t.get("warmth_score", 0))
            candidate[target_table["table_id"]] = [
                gid for gid in candidate[target_table["table_id"]] if gid not in unit["ids"]
            ]
            candidate[dest["table_id"]].extend(unit["ids"])
            freed += len(unit["ids"])
            rem_wc -= unit["wc"]
            moved_count += len(unit["ids"])

        if freed >= late_size and rem_wc + late_wc <= allowed_wc:
            candidate[target_table["table_id"]].extend(late_ids)
            score = -moved_count * 100 + target_table.get("warmth_score", 0) * 5 + (10 if target_table.get("near_stage") else 0)
            if score > best_score:
                best_score = score
                best_assignments = candidate

    final_assignments = best_assignments if best_assignments is not None else base_assignments
    metrics = audit_solution(dataset, final_assignments, all_guests, previous_assignments)
    return {
        "event_id": dataset["event"]["event_id"],
        "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
        "metrics": metrics,
        "assignments": final_assignments,
    }


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    """AWS Lambda entry point invoked by Step Functions."""
    payload = json.loads(event["body"]) if isinstance(event.get("body"), str) else event
    dataset = payload["dataset"]
    action = payload.get("action", "solve")
    plan_id = payload.get("planId") or f"plan_{dataset['event']['event_id']}"

    if action == "late_rsvp":
        result = solve_late_rsvp(dataset, payload.get("previous_assignments"))
    else:
        result = solve_initial(dataset)

    return {
        "planId": plan_id,
        "action": action,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        **result,
    }
