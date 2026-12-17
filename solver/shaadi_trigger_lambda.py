"""ShaadiTriggerLambda: Invoked by API Gateway POST /generate; starts Step Functions & waits for output."""

from __future__ import annotations

import base64
import json
import os
import time
import uuid
from typing import Any

import boto3

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
}


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body")
    if raw is None:
        return event
    if event.get("isBase64Encoded"):
        raw = base64.b64decode(raw).decode("utf-8")
    return json.loads(raw) if isinstance(raw, str) else raw


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    state_machine_arn = os.environ["STATE_MACHINE_ARN"]
    payload = _parse_body(event)

    dataset = payload.get("dataset")
    if not dataset:
        return {
            "statusCode": 400,
            "headers": CORS_HEADERS,
            "body": json.dumps({"error": "Request body must include 'dataset'."}),
        }

    plan_id = payload.get("planId") or f"plan_{uuid.uuid4().hex[:10]}"
    sfn_input = {
        "planId": plan_id,
        "action": payload.get("action", "solve"),
        "dataset": dataset,
        "previous_assignments": payload.get("previous_assignments"),
    }

    sfn = boto3.client("stepfunctions")
    execution = sfn.start_execution(
        stateMachineArn=state_machine_arn,
        input=json.dumps(sfn_input),
    )
    execution_arn = execution["executionArn"]

    # Poll briefly (~25s max) so Standard Step Functions returns synchronously in ~1-2s
    deadline = time.monotonic() + 25.0
    while time.monotonic() < deadline:
        desc = sfn.describe_execution(executionArn=execution_arn)
        status = desc["status"]
        if status == "SUCCEEDED":
            return {
                "statusCode": 200,
                "headers": CORS_HEADERS,
                "body": desc["output"],
            }
        if status in {"FAILED", "TIMED_OUT", "ABORTED"}:
            return {
                "statusCode": 500,
                "headers": CORS_HEADERS,
                "body": json.dumps(
                    {
                        "error": desc.get("error", "StepFunctionsExecutionFailed"),
                        "cause": desc.get("cause", ""),
                        "planId": plan_id,
                    }
                ),
            }
        time.sleep(0.25)

    return {
        "statusCode": 202,
        "headers": CORS_HEADERS,
        "body": json.dumps({"planId": plan_id, "executionArn": execution_arn, "status": "RUNNING"}),
    }
