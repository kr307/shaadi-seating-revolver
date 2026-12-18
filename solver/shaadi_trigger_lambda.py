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


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw_body = event.get("body")
    if not raw_body:
        return event if "dataset" in event else {}
    if isinstance(raw_body, dict):
        return raw_body
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")
    return json.loads(raw_body)


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    try:
        state_machine_arn = os.environ.get("STATE_MACHINE_ARN", "").strip()
        if not state_machine_arn:
            return {
                "statusCode": 500,
                "headers": CORS_HEADERS,
                "body": json.dumps({"error": "STATE_MACHINE_ARN environment variable is not set"}),
            }

        payload = _parse_body(event)
        if "dataset" not in payload:
            return {
                "statusCode": 400,
                "headers": CORS_HEADERS,
                "body": json.dumps({"error": "Missing 'dataset' in request body"}),
            }

        if not payload.get("planId"):
            event_id = payload.get("dataset", {}).get("event", {}).get("event_id", "plan")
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
                return {
                    "statusCode": 200,
                    "headers": CORS_HEADERS,
                    "body": json.dumps(output),
                }

            if status in ("FAILED", "TIMED_OUT", "ABORTED"):
                return {
                    "statusCode": 500,
                    "headers": CORS_HEADERS,
                    "body": json.dumps({
                        "error": f"Step Functions execution {status}",
                        "cause": desc.get("cause", desc.get("error", "Unknown error")),
                    }),
                }

            time.sleep(0.25)

        return {
            "statusCode": 504,
            "headers": CORS_HEADERS,
            "body": json.dumps({"error": "Workflow timed out", "executionArn": exec_arn}),
        }
    except Exception as e:
        print("ShaadiTriggerLambda error:", repr(e))
        return {
            "statusCode": 500,
            "headers": CORS_HEADERS,
            "body": json.dumps({"error": str(e)}),
        }