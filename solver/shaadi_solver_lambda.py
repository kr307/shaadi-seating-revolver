"""ShaadiSolverLambda: Zero-dependency Python constraint solver & minimal-churn late-RSVP re-solver."""

from __future__ import annotations

import base64
import copy
import json
import zlib
from datetime import datetime, timezone
from typing import Any

MAX_SNAPSHOT_GZ_CHARS = 180_000


def _ensure_dataset_defaults(dataset: dict[str, Any]) -> None:
    """Safely initialize optional top-level keys for Empty Hall / CSV-imported datasets."""
    dataset.setdefault("event", {"event_id": "CUSTOM_EVENT"})
    dataset.setdefault("tables", [])
    dataset.setdefault("guests", [])
    constraints = dataset.setdefault("constraints", {})
    constraints.setdefault("keep_apart_pairs", [])
    constraints.setdefault("keep_together_groups", [])
    constraints.setdefault("solver_weights", {"warm_preference_bonus": 10})


def _sync_late_family_groups(dataset: dict[str, Any]) -> None:
    """Reconstruct missing keep-together groups for previously added late-RSVP families."""
    groups = dataset["constraints"]["keep_together_groups"]
    existing_group_ids = {g.get("group_id") for g in groups}
    grouped_guest_ids = {gid for g in groups for gid in g.get("guest_ids", [])}

    late_families: dict[str, list[dict[str, Any]]] = {}
    for g in dataset["guests"]:
        fid = str(g.get("family_id") or "")
        if g.get("rsvp_status") == "late_rsvp" or fid.startswith("FAM_LATE_"):
            if fid:
                late_families.setdefault(fid, []).append(g)

    for fid, members in late_families.items():
        if len(members) < 2:
            continue
        group_id = f"KTG_{fid}"
        member_ids = [m["guest_id"] for m in members]
        if group_id in existing_group_ids or any(gid in grouped_guest_ids for gid in member_ids):
            continue
        family_name = members[0].get("family_name") or fid
        groups.append(
            {
                "group_id": group_id,
                "label": f"{family_name} (Late RSVP)",
                "guest_ids": member_ids,
                "priority": "hard",
            }
        )
        existing_group_ids.add(group_id)
        grouped_guest_ids.update(member_ids)


def _build_apart_lookup(pairs: list[dict[str, Any]]) -> dict[str, list[dict[str, str]]]:
    lookup: dict[str, list[dict[str, str]]] = {}
    for pair in pairs:
        ga, gb = pair["guest_a"], pair["guest_b"]
        lookup.setdefault(ga, []).append({"other_id": gb, "priority": pair.get("priority", "hard")})
        lookup.setdefault(gb, []).append({"other_id": ga, "priority": pair.get("priority", "hard")})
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

    if unit_draught and table.get("warmth_tier") == "draughty":
        return False

    if unit_wc > 0:
        if not table.get("wheelchair_accessible"):
            return False
        current_wc = sum(
            1 for gid in current_ids if guest_map.get(gid, {}).get("requires_wheelchair")
        )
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
    preferred_table_id: str | None = None,
    current_occupied: int = 0,
) -> float:
    warm_prefs = sum(1 for g in unit_guests if g.get("prefers_warm_table"))
    elder_or_vip = any(g.get("role") in {"grandparent", "vip", "parent"} for g in unit_guests)
    wants_stage = any(g.get("prefers_near_stage") for g in unit_guests)
    bonus = float(weights.get("warm_preference_bonus", 10))
    tier = table.get("warmth_tier", "moderate")

    score = 0.0
    if tier == "warm":
        score += warm_prefs * bonus * 3.0
        if warm_prefs == 0:
            score -= 25.0
    elif tier == "moderate":
        score += warm_prefs * 2.0
        if warm_prefs == 0:
            score += 12.0
    else:
        score -= warm_prefs * 30.0
        if warm_prefs == 0:
            score += 20.0

    if table.get("near_stage") and (elder_or_vip or wants_stage):
        score += 35.0 if wants_stage else 18.0

    if preferred_table_id and table.get("table_id") == preferred_table_id:
        score += 500.0
    elif any(g.get("preferred_table_id") == table.get("table_id") for g in unit_guests):
        score += 500.0

    # Preserve wheelchair-accessible tables gently for wheelchair guests and avoid fragmenting seats
    unit_wc = sum(1 for g in unit_guests if g.get("requires_wheelchair"))
    if unit_wc == 0 and table.get("wheelchair_accessible"):
        score -= 4.0

    cap = max(1, int(table.get("capacity", 10)))
    after = current_occupied + len(unit_guests)
    if after == cap:
        score += 2.0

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
        units.append({"unit_id": grp["group_id"], "priority": grp.get("priority", "hard"), "guests": members})

    for g in guests:
        if g["guest_id"] not in grouped_ids:
            units.append({"unit_id": f"SOLO_{g['guest_id']}", "priority": "soft", "guests": [g]})

    def rank(u: dict[str, Any]) -> float:
        gs = u["guests"]
        wc = sum(1 for g in gs if g.get("requires_wheelchair"))
        draught = sum(1 for g in gs if g.get("avoid_draught"))
        warm = sum(1 for g in gs if g.get("prefers_warm_table"))
        has_pref_table = 1 if any(g.get("preferred_table_id") for g in gs) else 0
        warm_ratio = warm / len(gs)
        return (
            has_pref_table * 200000
            + (100000 if wc > 0 else 0)
            + wc * 1000
            + draught * 150
            + warm_ratio * 120
            + warm * 15
            + len(gs) * 10
        )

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

    warm_tables = [t for t in tables if t.get("warmth_tier") == "warm"]
    other_tables = [t for t in tables if t.get("warmth_tier") != "warm"]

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
                    if any(guest_map[gid].get("preferred_table_id") == wt["table_id"] for gid in u_warm):
                        continue
                    warm_in_u1 = sum(1 for gid in u_warm if guest_map[gid].get("prefers_warm_table"))
                    for u_other in table_units(ot["table_id"]):
                        if any(guest_map[gid].get("preferred_table_id") == ot["table_id"] for gid in u_other):
                            continue
                        warm_in_u2 = sum(
                            1 for gid in u_other if guest_map[gid].get("prefers_warm_table")
                        )
                        if warm_in_u2 <= warm_in_u1:
                            continue

                        rem_warm = [gid for gid in assignments[wt["table_id"]] if gid not in u_warm]
                        rem_other = [gid for gid in assignments[ot["table_id"]] if gid not in u_other]
                        u_warm_objs = [guest_map[gid] for gid in u_warm]
                        u_other_objs = [guest_map[gid] for gid in u_other]

                        if _can_place(
                            u_other_objs, wt, rem_warm, guest_map, apart_lookup
                        ) and _can_place(u_warm_objs, ot, rem_other, guest_map, apart_lookup):
                            assignments[wt["table_id"]] = rem_warm + u_other
                            assignments[ot["table_id"]] = rem_other + u_warm
                            improved = True
                            break
                    if improved:
                        break


def _next_guest_number(
    dataset: dict[str, Any],
    previous_assignments: dict[str, list[str]] | None = None,
) -> int:
    """Return the next unused numeric guest ID so custom families never collide with existing or preset guests."""
    max_num = 0
    all_ids: list[str] = [g["guest_id"] for g in dataset.get("guests", [])]
    late_preset = dataset.get("simulated_late_rsvp") or {}
    all_ids.extend(g["guest_id"] for g in late_preset.get("guests", []))
    if previous_assignments:
        for gids in previous_assignments.values():
            all_ids.extend(gids)

    for gid in all_ids:
        if isinstance(gid, str) and gid.startswith("G") and gid[1:].isdigit():
            max_num = max(max_num, int(gid[1:]))
    return max_num + 1


def _build_custom_late_rsvp(
    dataset: dict[str, Any],
    new_family: dict[str, Any],
    previous_assignments: dict[str, list[str]] | None = None,
) -> tuple[list[dict[str, Any]], dict[str, Any], list[dict[str, Any]]]:
    """Build guest entries (from members[] or counts), a hard keep-together group, and keep-apart pairs."""
    family_name = str(new_family.get("family_name") or "Late RSVP Family").strip()
    side = str(new_family.get("side") or "bride").strip().lower()
    if side not in {"bride", "groom"}:
        side = "bride"

    prefers_warm = bool(new_family.get("prefers_warm_table", False))
    prefers_near_stage = bool(new_family.get("prefers_near_stage", False))
    preferred_table_id = str(new_family.get("preferred_table_id") or "").strip() or None
    avoid_family_ids = {
        str(fid).strip() for fid in (new_family.get("avoid_family_ids") or []) if str(fid).strip()
    }

    default_dietary = str(new_family.get("dietary") or "veg").strip() or "veg"

    raw_members = new_family.get("members")
    use_members = isinstance(raw_members, list) and len(raw_members) > 0

    if use_members:
        guest_count = len(raw_members)
    else:
        guest_count = max(1, int(new_family.get("guest_count", 1)))

    fallback_elders = max(0, min(int(new_family.get("elder_count", 0)), guest_count))
    fallback_wc = max(0, min(int(new_family.get("wheelchair_count", 0)), guest_count))

    has_member_elder = use_members and any(
        isinstance(m, dict) and ("is_elder" in m or "age_group" in m) for m in raw_members
    )
    has_member_wc = use_members and any(
        isinstance(m, dict) and "requires_wheelchair" in m for m in raw_members
    )

    start_num = _next_guest_number(dataset, previous_assignments)
    family_id = f"FAM_LATE_{start_num}"

    late_guests: list[dict[str, Any]] = []
    for i in range(guest_count):
        gid = f"G{start_num + i:03d}"
        m = raw_members[i] if use_members else None

        if isinstance(m, dict):
            is_elder = (
                bool(m.get("is_elder")) or str(m.get("age_group", "")).lower() == "elder"
                if has_member_elder
                else (i < fallback_elders)
            )
            needs_wc = (
                bool(m.get("requires_wheelchair", False))
                if has_member_wc
                else (i < fallback_wc)
            )
            custom_name = str(m.get("name") or "").strip()
            dietary = str(m.get("dietary") or default_dietary).strip() or "veg"
            m_warm = bool(m.get("prefers_warm_table", prefers_warm))
            m_stage = bool(m.get("prefers_near_stage", prefers_near_stage))
            m_draught = bool(m.get("avoid_draught", is_elder or needs_wc or m_warm))
            m_pref_table = str(m.get("preferred_table_id") or "").strip() or preferred_table_id
        elif isinstance(m, str):
            is_elder = i < fallback_elders
            needs_wc = i < fallback_wc
            custom_name = m.strip()
            dietary = default_dietary
            m_warm = prefers_warm
            m_stage = prefers_near_stage
            m_draught = is_elder or needs_wc or m_warm
            m_pref_table = preferred_table_id
        else:
            is_elder = i < fallback_elders
            needs_wc = i < fallback_wc
            custom_name = ""
            dietary = default_dietary
            m_warm = prefers_warm
            m_stage = prefers_near_stage
            m_draught = is_elder or needs_wc or m_warm
            m_pref_table = preferred_table_id

        age_group = "elder" if is_elder else "adult"
        role = "grandparent" if is_elder else "relative"
        member_tag = f"Elder {i + 1}" if is_elder else f"Member {i + 1}"
        guest_name = custom_name or f"{family_name} ({member_tag})"

        guest_obj: dict[str, Any] = {
            "guest_id": gid,
            "name": guest_name,
            "family_id": family_id,
            "family_name": family_name,
            "side": side,
            "age_group": age_group,
            "role": role,
            "rsvp_status": "late_rsvp",
            "requires_wheelchair": needs_wc,
            "avoid_draught": m_draught,
            "prefers_warm_table": m_warm or is_elder,
            "prefers_near_stage": m_stage,
            "dietary": dietary,
        }
        if m_pref_table:
            guest_obj["preferred_table_id"] = m_pref_table

        late_guests.append(guest_obj)

    keep_together_group = {
        "group_id": f"KTG_{family_id}",
        "label": f"{family_name} (Late RSVP)",
        "guest_ids": [g["guest_id"] for g in late_guests],
        "priority": "hard",
    }

    extra_apart_pairs: list[dict[str, Any]] = []
    if avoid_family_ids:
        existing_pairs = dataset.get("constraints", {}).get("keep_apart_pairs", [])
        rule_idx = len(existing_pairs) + 1
        avoided_guests = [
            g for g in dataset.get("guests", []) if g.get("family_id") in avoid_family_ids
        ]
        for ng in late_guests:
            for ag in avoided_guests:
                extra_apart_pairs.append(
                    {
                        "rule_id": f"KAP_LATE_{rule_idx:03d}",
                        "guest_a": ng["guest_id"],
                        "guest_b": ag["guest_id"],
                        "reason": f"Late RSVP conflict: keep {family_name} apart from {ag.get('family_name', ag.get('family_id'))}.",
                        "priority": "hard",
                    }
                )
                rule_idx += 1

    return late_guests, keep_together_group, extra_apart_pairs


def audit_solution(
    dataset: dict[str, Any],
    assignments: dict[str, list[str]],
    all_guests: list[dict[str, Any]],
    previous_assignments: dict[str, list[str]] | None = None,
) -> dict[str, Any]:
    guest_map = {g["guest_id"]: g for g in all_guests}
    table_map = {t["table_id"]: t for t in dataset.get("tables", [])}
    constraints = dataset.get("constraints", {})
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
            if g.get("avoid_draught") and table.get("warmth_tier") == "draughty":
                draught_violations += 1
                hard_violations += 1
            if g.get("requires_wheelchair"):
                wc_count += 1
            if g.get("prefers_warm_table") and table.get("warmth_tier") == "warm":
                warm_satisfied += 1

        allowed_wc = table.get("max_wheelchairs", 0) if table.get("wheelchair_accessible") else 0
        if wc_count > allowed_wc:
            wheelchair_violations += wc_count - allowed_wc
            hard_violations += wc_count - allowed_wc

    for pair in constraints.get("keep_apart_pairs", []):
        ta = guest_to_table.get(pair["guest_a"])
        tb = guest_to_table.get(pair["guest_b"])
        if ta and tb and ta == tb:
            keep_apart_violations += 1
            if pair.get("priority", "hard") == "hard":
                hard_violations += 1

    seen_group_ids: set[str] = set()
    all_groups: list[dict[str, Any]] = []
    for grp in constraints.get("keep_together_groups", []):
        gid_key = grp.get("group_id")
        if gid_key not in seen_group_ids:
            seen_group_ids.add(gid_key)
            all_groups.append(grp)

    late = dataset.get("simulated_late_rsvp")
    if late and late.get("keep_together_group"):
        late_grp = late["keep_together_group"]
        if late_grp.get("group_id") not in seen_group_ids and any(
            gid in guest_to_table for gid in late_grp.get("guest_ids", [])
        ):
            all_groups.append(late_grp)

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
                        "name": guest_map.get(gid, {}).get("name", gid),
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


def _build_churn_summary(
    base_assignments: dict[str, list[str]],
    final_assignments: dict[str, list[str]],
    late_ids: list[str],
    moved_guests: list[dict[str, str]],
) -> dict[str, Any]:
    prev_map = {gid: tid for tid, gids in base_assignments.items() for gid in gids}
    new_map = {gid: tid for tid, gids in final_assignments.items() for gid in gids}

    new_guests_seated = sum(1 for gid in late_ids if gid in new_map)
    existing_guests_unchanged = sum(
        1 for gid, old_tid in prev_map.items() if new_map.get(gid) == old_tid
    )

    return {
        "new_guests_seated": new_guests_seated,
        "existing_guests_unchanged": existing_guests_unchanged,
        "existing_guests_moved": len(moved_guests),
        "moved_details": moved_guests,
    }


def _build_plan_snapshot_gz(
    working_dataset: dict[str, Any],
    all_guests: list[dict[str, Any]],
) -> str | None:
    """Compress base_dataset, late-RSVP added_guests, and extra keep-apart pairs for DynamoDB persistence."""
    added_guests = [
        g
        for g in all_guests
        if g.get("rsvp_status") == "late_rsvp"
        or str(g.get("family_id") or "").startswith("FAM_LATE_")
    ]
    late_ids = {g["guest_id"] for g in added_guests}
    base_guests = [g for g in all_guests if g["guest_id"] not in late_ids]

    constraints = working_dataset.get("constraints") or {}
    all_pairs = constraints.get("keep_apart_pairs") or []
    extra_pairs = [
        p
        for p in all_pairs
        if str(p.get("rule_id") or "").startswith("KAP_LATE_")
        or p.get("guest_a") in late_ids
        or p.get("guest_b") in late_ids
    ]
    extra_pair_objs = {id(p) for p in extra_pairs}
    base_pairs = [p for p in all_pairs if id(p) not in extra_pair_objs]

    all_groups = constraints.get("keep_together_groups") or []
    base_groups = [
        grp
        for grp in all_groups
        if not str(grp.get("group_id") or "").startswith("KTG_FAM_LATE_")
        and not any(gid in late_ids for gid in grp.get("guest_ids", []))
    ]

    base_dataset: dict[str, Any] = {
        "schema_version": working_dataset.get("schema_version", "1.0.0"),
        "event": {
            **(working_dataset.get("event") or {}),
            "total_guests": len(base_guests),
        },
        "tables": working_dataset.get("tables") or [],
        "guests": base_guests,
        "constraints": {
            **constraints,
            "keep_together_groups": base_groups,
            "keep_apart_pairs": base_pairs,
        },
    }
    if working_dataset.get("simulated_late_rsvp"):
        base_dataset["simulated_late_rsvp"] = working_dataset["simulated_late_rsvp"]

    snapshot = {
        "base_dataset": base_dataset,
        "added_guests": added_guests,
        "extra_apart_pairs": extra_pairs,
    }
    raw = json.dumps(snapshot, separators=(",", ":")).encode("utf-8")
    encoded = base64.b64encode(zlib.compress(raw, level=6)).decode("ascii")
    if len(encoded) > MAX_SNAPSHOT_GZ_CHARS:
        return None
    return encoded


def _with_snapshot(
    result: dict[str, Any],
    working_dataset: dict[str, Any],
    all_guests: list[dict[str, Any]],
) -> dict[str, Any]:
    snapshot_gz = _build_plan_snapshot_gz(working_dataset, all_guests)
    if snapshot_gz:
        result["plan_snapshot_gz"] = snapshot_gz
    return result


def _relocate_guest_to_seat(
    guest: dict[str, Any],
    tables: list[dict[str, Any]],
    assignments: dict[str, list[str]],
    guest_map: dict[str, dict[str, Any]],
    apart_lookup: dict[str, list[dict[str, str]]],
    grouped_ids: set[str] | None = None,
) -> bool:
    """Seat an unplaced guest via direct slot or up to 3-hop BFS resident relocation."""
    direct = [
        t
        for t in tables
        if _can_place([guest], t, assignments[t["table_id"]], guest_map, apart_lookup)
    ]
    if direct:
        best = max(direct, key=lambda t: float(t.get("warmth_score", 0)))
        assignments[best["table_id"]].append(guest["guest_id"])
        return True

    grp_set = grouped_ids or set()
    for allow_grouped in (False, True):
        queue: list[dict[str, Any]] = []
        visited: set[tuple[str, str]] = set()

        for table in tables:
            if guest.get("avoid_draught") and table.get("warmth_tier") == "draughty":
                continue
            if guest.get("requires_wheelchair") and not table.get("wheelchair_accessible"):
                continue
            gids = assignments[table["table_id"]]
            if len(gids) < table["capacity"]:
                continue

            for res_id in gids:
                if not allow_grouped and res_id in grp_set:
                    continue
                res_obj = guest_map.get(res_id)
                if not res_obj:
                    continue
                without_res = [gid for gid in gids if gid != res_id]
                if not _can_place([guest], table, without_res, guest_map, apart_lookup):
                    continue
                queue.append(
                    {
                        "displaced": res_obj,
                        "from_tid": table["table_id"],
                        "steps": [(guest["guest_id"], None, table["table_id"], res_id)],
                    }
                )
                visited.add((table["table_id"], res_id))

        while queue:
            node = queue.pop(0)
            displaced = node["displaced"]
            from_tid = node["from_tid"]
            dest_direct = next(
                (
                    t
                    for t in tables
                    if t["table_id"] != from_tid
                    and _can_place([displaced], t, assignments[t["table_id"]], guest_map, apart_lookup)
                ),
                None,
            )
            if dest_direct is not None:
                for gid, s_from, s_to, evict_id in node["steps"]:
                    if s_from:
                        assignments[s_from] = [x for x in assignments[s_from] if x != gid]
                    if evict_id:
                        assignments[s_to] = [x for x in assignments[s_to] if x != evict_id]
                    assignments[s_to].append(gid)
                assignments[from_tid] = [
                    x for x in assignments[from_tid] if x != displaced["guest_id"]
                ]
                assignments[dest_direct["table_id"]].append(displaced["guest_id"])
                return True

            if len(node["steps"]) >= 3:
                continue

            used_ids = {s[0] for s in node["steps"]} | {s[3] for s in node["steps"] if s[3]}
            for next_table in tables:
                ntid = next_table["table_id"]
                if ntid == from_tid:
                    continue
                if displaced.get("avoid_draught") and next_table.get("warmth_tier") == "draughty":
                    continue
                if displaced.get("requires_wheelchair") and not next_table.get("wheelchair_accessible"):
                    continue
                next_gids = assignments[ntid]
                if len(next_gids) < next_table["capacity"]:
                    continue

                for res2_id in next_gids:
                    if not allow_grouped and res2_id in grp_set:
                        continue
                    if res2_id in used_ids or (ntid, res2_id) in visited:
                        continue
                    res2_obj = guest_map.get(res2_id)
                    if not res2_obj:
                        continue
                    without_res2 = [x for x in next_gids if x != res2_id]
                    if not _can_place([displaced], next_table, without_res2, guest_map, apart_lookup):
                        continue
                    visited.add((ntid, res2_id))
                    queue.append(
                        {
                            "displaced": res2_obj,
                            "from_tid": ntid,
                            "steps": [
                                *node["steps"],
                                (displaced["guest_id"], from_tid, ntid, res2_id),
                            ],
                        }
                    )
    return False


def solve_initial(dataset: dict[str, Any]) -> dict[str, Any]:
    working_dataset = copy.deepcopy(dataset)
    _ensure_dataset_defaults(working_dataset)
    _sync_late_family_groups(working_dataset)

    tables = working_dataset["tables"]
    guests = working_dataset["guests"]
    guest_map = {g["guest_id"]: g for g in guests}
    apart_lookup = _build_apart_lookup(working_dataset["constraints"]["keep_apart_pairs"])
    weights = working_dataset["constraints"]["solver_weights"]

    assignments: dict[str, list[str]] = {t["table_id"]: [] for t in tables}
    units = _build_units(guests, working_dataset["constraints"]["keep_together_groups"])
    grouped_ids = {
        gid
        for grp in working_dataset["constraints"]["keep_together_groups"]
        for gid in grp.get("guest_ids", [])
    }
    unseated: list[dict[str, Any]] = []

    for unit in units:
        best_table = None
        best_score = float("-inf")
        for table in tables:
            if not _can_place(
                unit["guests"], table, assignments[table["table_id"]], guest_map, apart_lookup
            ):
                continue
            sc = _score_placement(
                unit["guests"],
                table,
                weights,
                current_occupied=len(assignments[table["table_id"]]),
            )
            if sc > best_score:
                best_score = sc
                best_table = table

        if best_table is not None:
            assignments[best_table["table_id"]].extend(g["guest_id"] for g in unit["guests"])
        else:
            for g in unit["guests"]:
                placed = False
                for table in tables:
                    if _can_place(
                        [g], table, assignments[table["table_id"]], guest_map, apart_lookup
                    ):
                        assignments[table["table_id"]].append(g["guest_id"])
                        placed = True
                        break
                if not placed:
                    unseated.append(g)

    for g in unseated:
        _relocate_guest_to_seat(g, tables, assignments, guest_map, apart_lookup, grouped_ids)

    _optimize_warm_swaps(
        assignments, tables, guest_map, working_dataset["constraints"]["keep_together_groups"], apart_lookup
    )
    metrics = audit_solution(working_dataset, assignments, guests)
    return _with_snapshot(
        {
            "event_id": working_dataset["event"]["event_id"],
            "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
            "metrics": metrics,
            "assignments": assignments,
        },
        working_dataset,
        guests,
    )


def solve_late_rsvp(
    dataset: dict[str, Any],
    previous_assignments: dict[str, list[str]] | None,
    new_family: dict[str, Any] | None = None,
) -> dict[str, Any]:
    working_dataset = copy.deepcopy(dataset)
    _ensure_dataset_defaults(working_dataset)

    base_assignments = (
        copy.deepcopy(previous_assignments)
        if previous_assignments
        else solve_initial(working_dataset)["assignments"]
    )
    for t in working_dataset["tables"]:
        base_assignments.setdefault(t["table_id"], [])

    # Backfill preset late guests if previous_assignments already includes them (e.g. Chawla followed by custom family)
    existing_guest_ids = {g["guest_id"] for g in working_dataset["guests"]}
    seated_ids = {gid for gids in base_assignments.values() for gid in gids}
    preset_late = working_dataset.get("simulated_late_rsvp")
    if preset_late:
        for pg in preset_late.get("guests", []):
            if pg["guest_id"] in seated_ids and pg["guest_id"] not in existing_guest_ids:
                working_dataset["guests"].append(pg)
                existing_guest_ids.add(pg["guest_id"])

    # Guard previously added custom late families so chained evictions never split them
    _sync_late_family_groups(working_dataset)

    preferred_table_id: str | None = None
    if new_family:
        preferred_table_id = str(new_family.get("preferred_table_id") or "").strip() or None
        late_guests, late_group, extra_apart_pairs = _build_custom_late_rsvp(
            working_dataset, new_family, base_assignments
        )
        working_dataset["constraints"]["keep_together_groups"].append(late_group)
        working_dataset["constraints"]["keep_apart_pairs"].extend(extra_apart_pairs)
    else:
        if not preset_late:
            metrics = audit_solution(
                working_dataset, base_assignments, working_dataset["guests"], base_assignments
            )
            return _with_snapshot(
                {
                    "event_id": working_dataset["event"]["event_id"],
                    "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
                    "metrics": metrics,
                    "churn_summary": _build_churn_summary(
                        base_assignments, base_assignments, [], metrics["moved_guests"]
                    ),
                    "added_guests": [],
                    "assignments": base_assignments,
                },
                working_dataset,
                working_dataset["guests"],
            )
        late_guests = [g for g in preset_late["guests"] if g["guest_id"] not in seated_ids]
        if preset_late.get("keep_together_group"):
            working_dataset["constraints"]["keep_together_groups"].append(
                preset_late["keep_together_group"]
            )

    if not late_guests:
        metrics = audit_solution(
            working_dataset, base_assignments, working_dataset["guests"], base_assignments
        )
        return _with_snapshot(
            {
                "event_id": working_dataset["event"]["event_id"],
                "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
                "metrics": metrics,
                "churn_summary": _build_churn_summary(
                    base_assignments, base_assignments, [], metrics["moved_guests"]
                ),
                "added_guests": [],
                "assignments": base_assignments,
            },
            working_dataset,
            working_dataset["guests"],
        )

    all_guests = working_dataset["guests"] + late_guests
    guest_map = {g["guest_id"]: g for g in all_guests}
    apart_lookup = _build_apart_lookup(working_dataset["constraints"]["keep_apart_pairs"])
    weights = working_dataset["constraints"]["solver_weights"]
    tables = working_dataset["tables"]

    late_ids = [g["guest_id"] for g in late_guests]
    late_size = len(late_guests)
    late_wc = sum(1 for g in late_guests if g.get("requires_wheelchair"))
    late_avoid_draught = any(g.get("avoid_draught") for g in late_guests)
    late_wants_stage = any(g.get("prefers_near_stage") for g in late_guests)
    late_conflict_targets = {
        c["other_id"] for gid in late_ids for c in apart_lookup.get(gid, [])
    }

    # Pass 1: Direct placement (0 existing guests moved)
    direct = [
        t
        for t in tables
        if _can_place(late_guests, t, base_assignments[t["table_id"]], guest_map, apart_lookup)
    ]
    if direct:
        target = max(
            direct,
            key=lambda t: _score_placement(late_guests, t, weights, preferred_table_id),
        )
        final_assignments = copy.deepcopy(base_assignments)
        final_assignments[target["table_id"]].extend(late_ids)
        metrics = audit_solution(working_dataset, final_assignments, all_guests, base_assignments)
        return _with_snapshot(
            {
                "event_id": working_dataset["event"]["event_id"],
                "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
                "metrics": metrics,
                "churn_summary": _build_churn_summary(
                    base_assignments, final_assignments, late_ids, metrics["moved_guests"]
                ),
                "added_guests": late_guests,
                "assignments": final_assignments,
            },
            working_dataset,
            all_guests,
        )

    # Pass 2: Minimal-churn single-table eviction (respecting wheelchair, draught, and keep-apart conflicts)
    guest_group_map: dict[str, dict[str, Any]] = {}
    for grp in working_dataset["constraints"]["keep_together_groups"]:
        for gid in grp["guest_ids"]:
            guest_group_map[gid] = grp

    best_score = float("-inf")
    best_assignments = None

    for target_table in tables:
        if late_avoid_draught and target_table.get("warmth_tier") == "draughty":
            continue
        if late_wc > 0 and (
            not target_table.get("wheelchair_accessible")
            or late_wc > target_table.get("max_wheelchairs", 0)
        ):
            continue
        if late_size > target_table["capacity"]:
            continue

        current_ids = base_assignments[target_table["table_id"]]
        free_now = target_table["capacity"] - len(current_ids)
        need_to_free = max(0, late_size - free_now)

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
                            "wc": sum(
                                1
                                for mid in members
                                if guest_map.get(mid, {}).get("requires_wheelchair")
                            ),
                            "conflicts_with_late": any(
                                mid in late_conflict_targets for mid in members
                            ),
                        }
                    )
            else:
                resident_units.append(
                    {
                        "ids": [gid],
                        "wc": 1 if guest_map.get(gid, {}).get("requires_wheelchair") else 0,
                        "conflicts_with_late": gid in late_conflict_targets,
                    }
                )

        # Evict conflicting units first, then smallest non-wheelchair units that satisfy space needed
        resident_units.sort(
            key=lambda u: (
                0 if u["conflicts_with_late"] else 1,
                u["wc"],
                0 if len(u["ids"]) >= need_to_free else 1,
                len(u["ids"]),
            )
        )

        candidate = copy.deepcopy(base_assignments)
        moved_count = 0

        for unit in resident_units:
            if _can_place(
                late_guests, target_table, candidate[target_table["table_id"]], guest_map, apart_lookup
            ):
                break
            unit_objs = [guest_map[gid] for gid in unit["ids"] if gid in guest_map]
            dest_candidates = [
                t
                for t in tables
                if t["table_id"] != target_table["table_id"]
                and _can_place(unit_objs, t, candidate[t["table_id"]], guest_map, apart_lookup)
            ]
            if not dest_candidates:
                continue
            dest = max(dest_candidates, key=lambda t: _score_placement(unit_objs, t, weights))
            candidate[target_table["table_id"]] = [
                gid for gid in candidate[target_table["table_id"]] if gid not in unit["ids"]
            ]
            candidate[dest["table_id"]].extend(unit["ids"])
            moved_count += len(unit["ids"])

        if _can_place(
            late_guests, target_table, candidate[target_table["table_id"]], guest_map, apart_lookup
        ):
            candidate[target_table["table_id"]].extend(late_ids)
            pref_bonus = 250.0 if (preferred_table_id and target_table["table_id"] == preferred_table_id) else 0.0
            stage_bonus = (25.0 if late_wants_stage else 10.0) if target_table.get("near_stage") else 0.0
            score = (
                -moved_count * 100
                + target_table.get("warmth_score", 0) * 5
                + stage_bonus
                + pref_bonus
            )
            if score > best_score:
                best_score = score
                best_assignments = candidate

    # Pass 3: Split fallback with BFS relocation (handles custom families larger than single-table capacity)
    if best_assignments is None:
        split_candidate = copy.deepcopy(base_assignments)
        grouped_ids = {
            gid
            for grp in working_dataset["constraints"]["keep_together_groups"]
            for gid in grp.get("guest_ids", [])
        }
        still_unseated: list[dict[str, Any]] = []
        for g in late_guests:
            valid_tables = [
                t
                for t in tables
                if _can_place([g], t, split_candidate[t["table_id"]], guest_map, apart_lookup)
            ]
            if valid_tables:
                dest = max(
                    valid_tables,
                    key=lambda t: _score_placement([g], t, weights, preferred_table_id),
                )
                split_candidate[dest["table_id"]].append(g["guest_id"])
            else:
                still_unseated.append(g)
        for g in still_unseated:
            _relocate_guest_to_seat(
                g, tables, split_candidate, guest_map, apart_lookup, grouped_ids
            )
        best_assignments = split_candidate

    metrics = audit_solution(working_dataset, best_assignments, all_guests, base_assignments)
    return _with_snapshot(
        {
            "event_id": working_dataset["event"]["event_id"],
            "status": "FEASIBLE" if metrics["hard_violations"] == 0 else "CONFLICT",
            "metrics": metrics,
            "churn_summary": _build_churn_summary(
                base_assignments, best_assignments, late_ids, metrics["moved_guests"]
            ),
            "added_guests": late_guests,
            "assignments": best_assignments,
        },
        working_dataset,
        all_guests,
    )


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    """AWS Lambda entry point invoked by Step Functions."""
    payload = json.loads(event["body"]) if isinstance(event.get("body"), str) else event
    dataset = payload["dataset"]
    action = payload.get("action", "solve")
    plan_id = payload.get("planId") or f"plan_{dataset.get('event', {}).get('event_id', 'CUSTOM_EVENT')}"

    if action == "late_rsvp":
        result = solve_late_rsvp(
            dataset,
            payload.get("previous_assignments"),
            payload.get("new_family"),
        )
    else:
        result = solve_initial(dataset)

    return {
        "planId": plan_id,
        "action": action,
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        **result,
    }