from __future__ import annotations

import os
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

import boto3

TABLE_NAME = os.environ.get("TABLE_NAME", "ShaadiPlans")
dynamodb = boto3.resource("dynamodb")
table = dynamodb.Table(TABLE_NAME)


def _to_dynamo(value: Any) -> Any:
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _to_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_dynamo(v) for v in value]
    return value


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    data = event["Payload"] if isinstance(event.get("Payload"), dict) else event

    updated_at = data.get("updatedAt") or datetime.now(timezone.utc).isoformat()
    result: dict[str, Any] = {
        "planId": data["planId"],
        "event_id": data["event_id"],
        "status": data["status"],
        "action": data.get("action", "solve"),
        "updatedAt": updated_at,
        "metrics": data["metrics"],
        "assignments": data["assignments"],
    }

    if "churn_summary" in data and data["churn_summary"] is not None:
        result["churn_summary"] = data["churn_summary"]
    if "added_guests" in data and data["added_guests"] is not None:
        result["added_guests"] = data["added_guests"]

    item_to_save = dict(result)
    if isinstance(data.get("plan_snapshot_gz"), str) and data["plan_snapshot_gz"]:
        item_to_save["plan_snapshot_gz"] = data["plan_snapshot_gz"]

    table.put_item(Item=_to_dynamo(item_to_save))
    return {**result, "saved": True}