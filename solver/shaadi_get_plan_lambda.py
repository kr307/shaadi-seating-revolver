"""ShaadiGetPlanLambda: Invoked by API Gateway GET /plan/{planId}; fetches plan from DynamoDB."""

from __future__ import annotations

import json
import os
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

    return {
        "statusCode": 200,
        "headers": CORS_HEADERS,
        "body": json.dumps(_from_dynamo(item)),
    }
