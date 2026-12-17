"""ShaadiSavePlanLambda: Persists the solved seating plan to DynamoDB table ShaadiPlans."""

from __future__ import annotations

import os
from decimal import Decimal
from typing import Any

import boto3


def _to_dynamo(value: Any) -> Any:
    if isinstance(value, float):
        return Decimal(str(value))
    if isinstance(value, dict):
        return {k: _to_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_to_dynamo(v) for v in value]
    return value


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    table_name = os.environ.get("TABLE_NAME", "ShaadiPlans")
    dynamodb = boto3.resource("dynamodb")
    table = dynamodb.Table(table_name)

    item = {
        "planId": event["planId"],
        "event_id": event["event_id"],
        "status": event["status"],
        "action": event.get("action", "solve"),
        "updatedAt": event.get("updatedAt"),
        "metrics": _to_dynamo(event["metrics"]),
        "assignments": event["assignments"],
    }
    table.put_item(Item=item)

    return {
        "planId": event["planId"],
        "event_id": event["event_id"],
        "status": event["status"],
        "action": event.get("action", "solve"),
        "updatedAt": event.get("updatedAt"),
        "metrics": event["metrics"],
        "assignments": event["assignments"],
        "saved": True,
    }
