"""Local verification tests for all 4 AWS Lambda handlers."""

from __future__ import annotations

import json
import os
import sys
import types
from pathlib import Path
from unittest.mock import MagicMock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

import shaadi_solver_lambda as solver_fn


def test_solver_and_late_rsvp() -> None:
    dataset = json.loads((ROOT / "demo_400.json").read_text(encoding="utf-8"))

    res1 = solver_fn.lambda_handler({"planId": "plan_test_1", "action": "solve", "dataset": dataset})
    assert res1["status"] == "FEASIBLE"
    m1 = res1["metrics"]
    assert m1["total_guests_seated"] == 400
    assert m1["hard_violations"] == 0
    assert m1["split_families"] == 0
    assert m1["warm_preferences_satisfied"] >= 140

    res2 = solver_fn.lambda_handler(
        {
            "planId": "plan_test_1",
            "action": "late_rsvp",
            "dataset": dataset,
            "previous_assignments": res1["assignments"],
        }
    )
    assert res2["status"] == "FEASIBLE"
    m2 = res2["metrics"]
    assert m2["total_guests_seated"] == 406
    assert m2["hard_violations"] == 0
    assert m2["split_families"] == 0
    assert m2["guests_moved_from_previous"] <= 10
    print(f"[OK] Solver initial: {m1}")
    print(f"[OK] Solver late_rsvp: {m2['total_guests_seated']} seated, moved={m2['guests_moved_from_previous']}")


def test_aws_wrapper_lambdas_with_mock_boto3() -> None:
    fake_store: dict[str, dict] = {}
    mock_table = MagicMock()
    mock_table.put_item.side_effect = lambda Item: fake_store.__setitem__(Item["planId"], Item)
    mock_table.get_item.side_effect = lambda Key: {"Item": fake_store.get(Key["planId"])}

    mock_dynamo = MagicMock()
    mock_dynamo.Table.return_value = mock_table

    dataset = json.loads((ROOT / "demo_400.json").read_text(encoding="utf-8"))
    solved = solver_fn.lambda_handler({"planId": "plan_smoke", "action": "solve", "dataset": dataset})

    mock_sfn = MagicMock()
    mock_sfn.start_execution.return_value = {"executionArn": "arn:aws:states:ap-south-1:123:exec:1"}
    mock_sfn.describe_execution.return_value = {"status": "SUCCEEDED", "output": json.dumps(solved)}

    fake_boto3 = types.ModuleType("boto3")
    fake_boto3.resource = lambda svc: mock_dynamo
    fake_boto3.client = lambda svc: mock_sfn
    sys.modules["boto3"] = fake_boto3

    import shaadi_get_plan_lambda as get_fn
    import shaadi_save_plan_lambda as save_fn
    import shaadi_trigger_lambda as trigger_fn

    saved = save_fn.lambda_handler(solved)
    assert saved["saved"] is True
    assert "plan_smoke" in fake_store

    got = get_fn.lambda_handler({"pathParameters": {"planId": "plan_smoke"}})
    assert got["statusCode"] == 200
    assert json.loads(got["body"])["metrics"]["total_guests_seated"] == 400

    missing = get_fn.lambda_handler({"pathParameters": {"planId": "does_not_exist"}})
    assert missing["statusCode"] == 404

    os.environ["STATE_MACHINE_ARN"] = "arn:aws:states:ap-south-1:123:stateMachine:Shaadi"
    triggered = trigger_fn.lambda_handler({"body": json.dumps({"action": "solve", "dataset": dataset})})
    assert triggered["statusCode"] == 200
    assert json.loads(triggered["body"])["planId"] == "plan_smoke"
    print("[OK] SavePlan, GetPlan, and Trigger Lambda smoke tests passed.")


if __name__ == "__main__":
    test_solver_and_late_rsvp()
    test_aws_wrapper_lambdas_with_mock_boto3()
