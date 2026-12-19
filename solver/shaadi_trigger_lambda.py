from __future__ import annotations

import base64
import json
import os
import time
import uuid
from typing import Any

import boto3

sfn = boto3.client("stepfunctions")

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
}


def _json_response(status_code: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": CORS_HEADERS,
        "body": json.dumps(body),
    }


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw_body = event.get("body")
    if raw_body is None or raw_body == "":
        return event if "dataset" in event else {}
    if isinstance(raw_body, dict):
        return raw_body
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")
    parsed = json.loads(raw_body)
    if not isinstance(parsed, dict):
        raise ValueError("Request body must be a JSON object")
    return parsed


def _parse_strict_int(value: Any, field_name: str) -> tuple[int | None, str | None]:
    if isinstance(value, bool) or not isinstance(value, int):
        return None, f"'{field_name}' must be an integer"
    return value, None


def _validate_request(payload: dict[str, Any]) -> dict[str, Any] | None:
    """Validate payload schema, new_family constraints, and venue seat/wheelchair capacity.

    Returns an error dict for HTTP 400 if invalid, or None if valid.
    """
    dataset = payload.get("dataset")
    if not isinstance(dataset, dict):
        return {"error": "Missing or invalid 'dataset' object in request body", "code": "INVALID_DATASET"}

    tables = dataset.get("tables")
    guests = dataset.get("guests")
    if not isinstance(tables, list) or len(tables) == 0:
        return {"error": "'dataset.tables' must be a non-empty list", "code": "INVALID_DATASET"}
    if not isinstance(guests, list):
        return {"error": "'dataset.guests' must be a list", "code": "INVALID_DATASET"}

    action = payload.get("action", "solve")
    if action not in {"solve", "late_rsvp"}:
        return {
            "error": f"Invalid action '{action}'. Expected 'solve' or 'late_rsvp'.",
            "code": "INVALID_ACTION",
        }

    previous_assignments = payload.get("previous_assignments")
    if previous_assignments is not None and not isinstance(previous_assignments, dict):
        return {
            "error": "'previous_assignments' must be a table-to-guest-list mapping",
            "code": "INVALID_PREVIOUS_ASSIGNMENTS",
        }

    valid_table_ids = {t.get("table_id") for t in tables if isinstance(t, dict) and t.get("table_id")}

    # Validate custom new_family fields if provided
    new_family = payload.get("new_family")
    incoming_count = 0
    incoming_wc = 0

    if new_family is not None:
        if not isinstance(new_family, dict):
            return {"error": "'new_family' must be a JSON object", "code": "INVALID_NEW_FAMILY"}

        family_name = str(new_family.get("family_name") or "").strip()
        if not family_name:
            return {"error": "'new_family.family_name' is required", "code": "INVALID_NEW_FAMILY"}
        if len(family_name) > 80:
            return {
                "error": "'new_family.family_name' must be 80 characters or fewer",
                "code": "INVALID_NEW_FAMILY",
            }

        side = str(new_family.get("side") or "bride").strip().lower()
        if side not in {"bride", "groom"}:
            return {
                "error": "'new_family.side' must be 'bride' or 'groom'",
                "code": "INVALID_NEW_FAMILY",
            }

        raw_members = new_family.get("members")
        if raw_members is not None:
            if not isinstance(raw_members, list):
                return {
                    "error": "'new_family.members' must be a list of member objects or names",
                    "code": "INVALID_NEW_FAMILY",
                }
            for idx, m in enumerate(raw_members):
                if isinstance(m, str):
                    if len(m.strip()) > 80:
                        return {
                            "error": f"'new_family.members[{idx}]' must be 80 characters or fewer",
                            "code": "INVALID_NEW_FAMILY",
                        }
                elif isinstance(m, dict):
                    m_name = m.get("name")
                    if m_name is not None and (not isinstance(m_name, str) or len(m_name.strip()) > 80):
                        return {
                            "error": f"'new_family.members[{idx}].name' must be a string of 80 characters or fewer",
                            "code": "INVALID_NEW_FAMILY",
                        }
                    for bkey in ("is_elder", "requires_wheelchair", "prefers_warm_table", "prefers_near_stage", "avoid_draught"):
                        if bkey in m and m[bkey] is not None and not isinstance(m[bkey], bool):
                            return {
                                "error": f"'new_family.members[{idx}].{bkey}' must be a boolean",
                                "code": "INVALID_NEW_FAMILY",
                            }
                else:
                    return {
                        "error": f"'new_family.members[{idx}]' must be a member object or string",
                        "code": "INVALID_NEW_FAMILY",
                    }

        use_members = isinstance(raw_members, list) and len(raw_members) > 0

        if use_members:
            guest_count = len(raw_members)
            if new_family.get("guest_count") is not None:
                parsed_gc, err = _parse_strict_int(new_family.get("guest_count"), "new_family.guest_count")
                if err or parsed_gc is None or parsed_gc < 1:
                    return {
                        "error": err or "'new_family.guest_count' must be at least 1",
                        "code": "INVALID_NEW_FAMILY",
                    }
        else:
            guest_count, err = _parse_strict_int(new_family.get("guest_count"), "new_family.guest_count")
            if err or guest_count is None or guest_count < 1:
                return {
                    "error": err or "'new_family.guest_count' must be at least 1",
                    "code": "INVALID_NEW_FAMILY",
                }

        elder_count, err = _parse_strict_int(new_family.get("elder_count", 0), "new_family.elder_count")
        if err or elder_count is None or elder_count < 0 or elder_count > guest_count:
            return {
                "error": err
                or f"'new_family.elder_count' must be between 0 and guest_count ({guest_count})",
                "code": "INVALID_NEW_FAMILY",
            }

        wheelchair_count, err = _parse_strict_int(
            new_family.get("wheelchair_count", 0), "new_family.wheelchair_count"
        )
        if err or wheelchair_count is None or wheelchair_count < 0 or wheelchair_count > guest_count:
            return {
                "error": err
                or f"'new_family.wheelchair_count' must be between 0 and guest_count ({guest_count})",
                "code": "INVALID_NEW_FAMILY",
            }

        preferred_table_id = new_family.get("preferred_table_id")
        if preferred_table_id is not None:
            if not isinstance(preferred_table_id, str):
                return {
                    "error": "'new_family.preferred_table_id' must be a string",
                    "code": "INVALID_NEW_FAMILY",
                }
            cleaned_pref = preferred_table_id.strip()
            if cleaned_pref and cleaned_pref not in valid_table_ids:
                return {
                    "error": f"Preferred table '{cleaned_pref}' does not exist in this venue.",
                    "code": "INVALID_PREFERRED_TABLE",
                }

        avoid_ids = new_family.get("avoid_family_ids")
        if avoid_ids is not None and (
            not isinstance(avoid_ids, list) or not all(isinstance(x, str) for x in avoid_ids)
        ):
            return {
                "error": "'new_family.avoid_family_ids' must be a list of family ID strings",
                "code": "INVALID_NEW_FAMILY",
            }

        if action == "late_rsvp":
            incoming_count = guest_count
            has_member_wc = use_members and any(
                isinstance(m, dict) and "requires_wheelchair" in m for m in raw_members
            )
            if has_member_wc:
                incoming_wc = sum(
                    1
                    for i, m in enumerate(raw_members)
                    if (bool(m.get("requires_wheelchair", False)) if isinstance(m, dict) else i < wheelchair_count)
                )
            else:
                incoming_wc = wheelchair_count

    # Compute current occupancy & venue physical limits
    total_capacity = sum(int(t.get("capacity", 0)) for t in tables if isinstance(t, dict))
    total_wc_slots = sum(
        int(t.get("max_wheelchairs", 0))
        for t in tables
        if isinstance(t, dict) and t.get("wheelchair_accessible")
    )

    preset_late = dataset.get("simulated_late_rsvp") or {}
    preset_guests = preset_late.get("guests", []) if isinstance(preset_late, dict) else []

    guest_lookup: dict[str, dict[str, Any]] = {}
    for g in guests:
        if isinstance(g, dict) and "guest_id" in g:
            guest_lookup[g["guest_id"]] = g
    for pg in preset_guests:
        if isinstance(pg, dict) and "guest_id" in pg:
            guest_lookup.setdefault(pg["guest_id"], pg)

    if action == "late_rsvp" and previous_assignments:
        seated_ids = {
            gid
            for gids in previous_assignments.values()
            if isinstance(gids, list)
            for gid in gids
        }
    else:
        seated_ids = {g["guest_id"] for g in guests if isinstance(g, dict) and "guest_id" in g}

    # If late_rsvp uses the built-in preset (no custom new_family), count unseated preset guests
    if action == "late_rsvp" and new_family is None and preset_guests:
        unseated_preset = [pg for pg in preset_guests if pg.get("guest_id") not in seated_ids]
        incoming_count = len(unseated_preset)
        incoming_wc = sum(1 for pg in unseated_preset if pg.get("requires_wheelchair"))

    current_count = len(seated_ids)
    remaining_seats = max(0, total_capacity - current_count)

    if current_count + incoming_count > total_capacity:
        msg = (
            f"Not enough venue capacity: requested {incoming_count} additional seat(s), "
            f"but only {remaining_seats} of {total_capacity} total seats remain."
            if incoming_count > 0
            else f"Not enough venue capacity: {current_count} guests exceed the venue limit of {total_capacity} seats."
        )
        return {
            "error": msg,
            "code": "CAPACITY_EXCEEDED",
            "details": {
                "total_capacity": total_capacity,
                "currently_seated": current_count,
                "requested_additional": incoming_count,
                "remaining_seats": remaining_seats,
            },
        }

    current_wc = sum(
        1 for gid in seated_ids if guest_lookup.get(gid, {}).get("requires_wheelchair")
    )
    remaining_wc = max(0, total_wc_slots - current_wc)

    if incoming_wc > 0 and (current_wc + incoming_wc > total_wc_slots):
        return {
            "error": (
                f"Not enough wheelchair-accessible slots: requested {incoming_wc} additional "
                f"wheelchair seat(s), but only {remaining_wc} of {total_wc_slots} total slots remain."
            ),
            "code": "WHEELCHAIR_CAPACITY_EXCEEDED",
            "details": {
                "total_wheelchair_slots": total_wc_slots,
                "currently_used": current_wc,
                "requested_additional": incoming_wc,
                "remaining_wheelchair_slots": remaining_wc,
            },
        }
    if action == "solve" and current_wc > total_wc_slots:
        return {
            "error": (
                f"Not enough wheelchair-accessible slots: {current_wc} guests require wheelchair "
                f"access, but the venue only has {total_wc_slots} slots."
            ),
            "code": "WHEELCHAIR_CAPACITY_EXCEEDED",
            "details": {
                "total_wheelchair_slots": total_wc_slots,
                "currently_used": current_wc,
                "requested_additional": 0,
                "remaining_wheelchair_slots": remaining_wc,
            },
        }

    return None


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    try:
        state_machine_arn = os.environ.get("STATE_MACHINE_ARN", "").strip()
        if not state_machine_arn:
            return _json_response(
                500, {"error": "STATE_MACHINE_ARN environment variable is not set"}
            )

        try:
            payload = _parse_body(event)
        except (json.JSONDecodeError, ValueError) as parse_err:
            return _json_response(
                400, {"error": f"Invalid JSON request body: {parse_err}", "code": "INVALID_JSON"}
            )

        validation_error = _validate_request(payload)
        if validation_error is not None:
            return _json_response(400, validation_error)

        if not payload.get("planId"):
            event_id = (payload.get("dataset", {}).get("event") or {}).get("event_id", "plan")
            payload["planId"] = f"{event_id}-{uuid.uuid4().hex[:8]}"

        exec_resp = sfn.start_execution(
            stateMachineArn=state_machine_arn,
            input=json.dumps(payload),
        )
        exec_arn = exec_resp["executionArn"]

        deadline = time.time() + 25
        while time.time() < deadline:
            desc = sfn.describe_execution(executionArn=exec_arn)
            status = desc["status"]

            if status == "SUCCEEDED":
                output = json.loads(desc["output"])
                if isinstance(output, dict) and isinstance(output.get("Payload"), dict):
                    output = output["Payload"]
                return _json_response(200, output)

            if status in ("FAILED", "TIMED_OUT", "ABORTED"):
                return _json_response(
                    500,
                    {
                        "error": f"Step Functions execution {status}",
                        "cause": desc.get("cause", desc.get("error", "Unknown error")),
                    },
                )

            time.sleep(0.25)

        return _json_response(
            504, {"error": "Workflow timed out", "executionArn": exec_arn}
        )
    except Exception as e:
        print("ShaadiTriggerLambda error:", repr(e))
        return _json_response(500, {"error": str(e)})