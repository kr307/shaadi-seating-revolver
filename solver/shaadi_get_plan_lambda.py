"""ShaadiGetPlanLambda: Invoked by API Gateway GET /plan/{planId}; fetches plan from DynamoDB."""

from __future__ import annotations

import base64
import json
import os
import zlib
from decimal import Decimal
from typing import Any

import boto3

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
}


def _from_dynamo(value: Any) -> Any:
    if isinstance(value, Decimal):
        return int(value) if value % 1 == 0 else float(value)
    if isinstance(value, dict):
        return {k: _from_dynamo(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_from_dynamo(v) for v in value]
    return value


def _hydrate_snapshot(item: dict[str, Any]) -> dict[str, Any]:
    snapshot_gz = item.pop("plan_snapshot_gz", None)
    if not isinstance(snapshot_gz, str) or not snapshot_gz:
        return item
    try:
        raw = zlib.decompress(base64.b64decode(snapshot_gz))
        snapshot = json.loads(raw.decode("utf-8"))
        if isinstance(snapshot, dict):
            if isinstance(snapshot.get("base_dataset"), dict):
                item["base_dataset"] = snapshot["base_dataset"]
            if isinstance(snapshot.get("added_guests"), list):
                item["added_guests"] = snapshot["added_guests"]
            if isinstance(snapshot.get("extra_apart_pairs"), list):
                item["extra_apart_pairs"] = snapshot["extra_apart_pairs"]
    except Exception as exc:
        print("ShaadiGetPlanLambda snapshot decode warning:", repr(exc))
    return item


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    path_params = event.get("pathParameters") or {}
    plan_id = path_params.get("planId") or event.get("planId")

    if not plan_id:
        return {
            "statusCode": 400,
            "headers": CORS_HEADERS,
            "body": json.dumps({"error": "Missing path parameter: planId"}),
        }

    table = boto3.resource("dynamodb").Table(os.environ.get("TABLE_NAME", "ShaadiPlans"))
    resp = table.get_item(Key={"planId": plan_id})
    item = resp.get("Item")

    if not item:
        return {
            "statusCode": 404,
            "headers": CORS_HEADERS,
            "body": json.dumps({"error": f"Plan '{plan_id}' not found"}),
        }

    hydrated = _hydrate_snapshot(_from_dynamo(item))
    return {
        "statusCode": 200,
        "headers": CORS_HEADERS,
        "body": json.dumps(hydrated),
    }