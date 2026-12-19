"""Local regression test suite for all 5 AWS Lambda handlers."""

from __future__ import annotations

import base64
import copy
import io
import json
import os
import sys
import types
import zipfile
from pathlib import Path
from unittest.mock import MagicMock

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

import shaadi_scan_lambda as scan_fn
import shaadi_solver_lambda as solver_fn


def _load_demo_dataset() -> dict:
    direct = ROOT / "demo_400.json"
    path = direct if direct.exists() else next(ROOT.rglob("demo_400.json"))
    return json.loads(path.read_text(encoding="utf-8"))


def test_solver_and_late_rsvp() -> None:
    dataset = _load_demo_dataset()

    # 1. Initial 400-guest solve
    res1 = solver_fn.lambda_handler({"planId": "plan_test_1", "action": "solve", "dataset": dataset})
    assert res1["status"] == "FEASIBLE"
    m1 = res1["metrics"]
    assert m1["total_guests_seated"] == 400
    assert m1["hard_violations"] == 0
    assert m1["split_families"] == 0
    assert m1["warm_preferences_satisfied"] >= 140

    # 2. Built-in preset late RSVP (Chawla Family)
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

    # 3. Chained custom late RSVP (Kapoor Family) must keep Chawla Family intact
    ds2 = copy.deepcopy(dataset)
    ds2["guests"].extend(res2["added_guests"])
    res3 = solver_fn.lambda_handler(
        {
            "planId": "plan_test_1",
            "action": "late_rsvp",
            "dataset": ds2,
            "previous_assignments": res2["assignments"],
            "new_family": {
                "family_name": "Kapoor Family",
                "side": "bride",
                "guest_count": 6,
                "elder_count": 2,
                "wheelchair_count": 1,
                "prefers_warm_table": True,
                "avoid_family_ids": ["FAM_003"],
            },
        }
    )
    assert res3["status"] == "FEASIBLE"
    assert res3["metrics"]["total_guests_seated"] == 412
    assert res3["metrics"]["hard_violations"] == 0
    g2t = {gid: tid for tid, gids in res3["assignments"].items() for gid in gids}
    chawla_tables = {g2t.get(g["guest_id"]) for g in res2["added_guests"]}
    assert len(chawla_tables) == 1, f"Chawla Family was split across {chawla_tables}"

    # 4. Phase 2: Empty Hall + named members[] + preferred_table_id
    mini_tables = [
        {"table_id": "T01", "capacity": 8, "warmth_tier": "warm", "warmth_score": 8, "wheelchair_accessible": True, "max_wheelchairs": 2},
        {"table_id": "T02", "capacity": 8, "warmth_tier": "warm", "warmth_score": 9, "wheelchair_accessible": True, "max_wheelchairs": 2},
    ]
    empty_res = solver_fn.lambda_handler(
        {"planId": "plan_empty", "action": "solve", "dataset": {"event": {"event_id": "EMPTY"}, "tables": mini_tables, "guests": []}}
    )
    assert empty_res["status"] == "FEASIBLE"
    assert empty_res["metrics"]["total_guests_seated"] == 0

    named_res = solver_fn.lambda_handler(
        {
            "planId": "plan_named",
            "action": "late_rsvp",
            "dataset": {"event": {"event_id": "EMPTY"}, "tables": mini_tables, "guests": []},
            "previous_assignments": empty_res["assignments"],
            "new_family": {
                "family_name": "Mehta Family",
                "side": "groom",
                "preferred_table_id": "T02",
                "members": [
                    {"name": "Harish Mehta", "is_elder": True, "requires_wheelchair": True},
                    {"name": "Rohan Mehta", "is_elder": False, "requires_wheelchair": False},
                ],
            },
        }
    )
    assert named_res["status"] == "FEASIBLE"
    assert [g["name"] for g in named_res["added_guests"]] == ["Harish Mehta", "Rohan Mehta"]
    assert [tid for tid, gids in named_res["assignments"].items() if gids] == ["T02"]

    print(f"[OK] Solver initial: {m1['total_guests_seated']} seated, violations={m1['hard_violations']}")
    print(f"[OK] Solver late_rsvp + chained + named members[] + Empty Hall passed.")


def test_aws_wrapper_lambdas_with_mock_boto3() -> None:
    fake_store: dict[str, dict] = {}
    mock_table = MagicMock()
    mock_table.put_item.side_effect = lambda Item: fake_store.__setitem__(Item["planId"], Item)
    mock_table.get_item.side_effect = lambda Key: {"Item": fake_store.get(Key["planId"])}

    mock_dynamo = MagicMock()
    mock_dynamo.Table.return_value = mock_table

    dataset = _load_demo_dataset()
    solved = solver_fn.lambda_handler({"planId": "plan_smoke", "action": "solve", "dataset": dataset})

    mock_sfn = MagicMock()
    mock_sfn.start_execution.return_value = {"executionArn": "arn:aws:states:ap-south-1:123:exec:1"}
    mock_sfn.describe_execution.return_value = {"status": "SUCCEEDED", "output": json.dumps(solved)}

    mock_textract = MagicMock()
    mock_textract.analyze_document.side_effect = RuntimeError(
        "An error occurred (SubscriptionRequiredException) when calling the AnalyzeDocument operation"
    )

    fake_boto3 = types.ModuleType("boto3")
    fake_boto3.resource = lambda svc: mock_dynamo
    fake_boto3.client = lambda svc: mock_textract if svc == "textract" else mock_sfn
    sys.modules["boto3"] = fake_boto3

    import shaadi_get_plan_lambda as get_fn
    import shaadi_save_plan_lambda as save_fn
    import shaadi_trigger_lambda as trigger_fn

    # SavePlan & GetPlan
    saved = save_fn.lambda_handler(solved)
    assert saved["saved"] is True
    assert "plan_smoke" in fake_store

    got = get_fn.lambda_handler({"pathParameters": {"planId": "plan_smoke"}})
    assert got["statusCode"] == 200
    assert json.loads(got["body"])["metrics"]["total_guests_seated"] == 400

    missing = get_fn.lambda_handler({"pathParameters": {"planId": "does_not_exist"}})
    assert missing["statusCode"] == 404

    # Trigger happy path + Phase 2 pre-flight validation guards
    os.environ["STATE_MACHINE_ARN"] = "arn:aws:states:ap-south-1:123:stateMachine:Shaadi"
    triggered = trigger_fn.lambda_handler({"body": json.dumps({"action": "solve", "dataset": dataset})})
    assert triggered["statusCode"] == 200
    assert json.loads(triggered["body"])["planId"] == "plan_smoke"

    valid_members = trigger_fn._validate_request(
        {
            "action": "late_rsvp",
            "dataset": dataset,
            "new_family": {
                "family_name": "Mehta Family",
                "side": "groom",
                "preferred_table_id": dataset["tables"][0]["table_id"],
                "members": [
                    {"name": "Harish Mehta", "is_elder": True, "requires_wheelchair": True},
                    {"name": "Rohan Mehta"},
                ],
            },
        }
    )
    assert valid_members is None

    wc_overflow = trigger_fn._validate_request(
        {
            "action": "late_rsvp",
            "dataset": dataset,
            "new_family": {
                "family_name": "WC Overflow",
                "side": "bride",
                "members": [{"name": f"W{i}", "requires_wheelchair": True} for i in range(15)],
            },
        }
    )
    assert wc_overflow and wc_overflow["code"] == "WHEELCHAIR_CAPACITY_EXCEEDED"

    bad_table = trigger_fn._validate_request(
        {
            "action": "late_rsvp",
            "dataset": dataset,
            "new_family": {
                "family_name": "Bad Table",
                "side": "bride",
                "preferred_table_id": "T999",
                "members": [{"name": "Test"}],
            },
        }
    )
    assert bad_table and bad_table["code"] == "INVALID_PREFERRED_TABLE"

    seat_overflow = trigger_fn._validate_request(
        {
            "action": "late_rsvp",
            "dataset": dataset,
            "new_family": {"family_name": "Huge Group", "side": "groom", "guest_count": 500},
        }
    )
    assert seat_overflow and seat_overflow["code"] == "CAPACITY_EXCEEDED"

    empty_ok = trigger_fn._validate_request(
        {"action": "solve", "dataset": {"tables": dataset["tables"][:5], "guests": []}}
    )
    assert empty_ok is None

    print("[OK] SavePlan, GetPlan, and Trigger Lambda tests passed.")


def test_scan_lambda() -> None:
    # 1. CSV text scan
    csv_data = "\n".join(
        [
            "Guest Name,Family,Side,Elder,Wheelchair,Warm,Avoid Family",
            "Harish Mehta,Mehta Family,Groom,Yes,Yes,Yes,Sharma",
            "Rekha Mehta,Mehta Family,Groom,Yes,No,Yes,",
            "Rohan Sharma,Sharma Family,Bride,No,No,No,",
        ]
    )
    r_csv = scan_fn.lambda_handler({"filename": "guests.csv", "csv_text": csv_data})
    assert r_csv["statusCode"] == 200
    b_csv = json.loads(r_csv["body"])
    assert b_csv["summary"]["total_guests"] == 3
    assert b_csv["summary"]["keep_together_groups"] == 1
    assert b_csv["summary"]["keep_apart_pairs"] == 1

    # 2. Pure-stdlib .xlsx scan
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "xl/worksheets/sheet1.xml",
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            '<sheetData>'
            '<row r="1"><c r="A1" t="inlineStr"><is><t>Guest Name</t></is></c>'
            '<c r="B1" t="inlineStr"><is><t>Family</t></is></c>'
            '<c r="C1" t="inlineStr"><is><t>Wheelchair</t></is></c></row>'
            '<row r="2"><c r="A2" t="inlineStr"><is><t>Asha Sen</t></is></c>'
            '<c r="B2" t="inlineStr"><is><t>Sen Family</t></is></c>'
            '<c r="C2" t="inlineStr"><is><t>Yes</t></is></c></row>'
            '</sheetData></worksheet>',
        )
    r_xlsx = scan_fn.lambda_handler(
        {"filename": "guests.xlsx", "content_base64": base64.b64encode(buf.getvalue()).decode()}
    )
    assert r_xlsx["statusCode"] == 200
    b_xlsx = json.loads(r_xlsx["body"])
    assert b_xlsx["source_type"] == "xlsx"
    assert b_xlsx["guests"][0]["name"] == "Asha Sen"
    assert b_xlsx["guests"][0]["requires_wheelchair"] is True

    # 3. Client-side OCR text scan
    ocr_text = "\n".join(
        [
            "| Guest Name  | Family        | Side  | Elder | Wheelchair | Avoid Family |",
            "|-------------|---------------|-------|-------|------------|--------------|",
            "| Dadi Verma  | Verma Family  | Bride | Yes   | Yes        | Kapoor       |",
            "| Amit Kapoor | Kapoor Family | Groom | No    | No         |              |",
        ]
    )
    r_ocr = scan_fn.lambda_handler({"filename": "photo.jpg", "ocr_text": ocr_text})
    assert r_ocr["statusCode"] == 200
    b_ocr = json.loads(r_ocr["body"])
    assert b_ocr["source_type"] == "ocr"
    assert b_ocr["summary"]["keep_apart_pairs"] == 1

    # 4. Textract checkbox parser + graceful 400 fallback when Textract isn't subscribed
    mock_tx = {
        "Blocks": [
            {"Id": "t1", "BlockType": "TABLE", "Relationships": [{"Type": "CHILD", "Ids": ["c1", "c2", "c3", "c4"]}]},
            {"Id": "c1", "BlockType": "CELL", "RowIndex": 1, "ColumnIndex": 1, "Relationships": [{"Type": "CHILD", "Ids": ["w1"]}]},
            {"Id": "c2", "BlockType": "CELL", "RowIndex": 1, "ColumnIndex": 2, "Relationships": [{"Type": "CHILD", "Ids": ["w2"]}]},
            {"Id": "c3", "BlockType": "CELL", "RowIndex": 2, "ColumnIndex": 1, "Relationships": [{"Type": "CHILD", "Ids": ["w3"]}]},
            {"Id": "c4", "BlockType": "CELL", "RowIndex": 2, "ColumnIndex": 2, "Relationships": [{"Type": "CHILD", "Ids": ["s1"]}]},
            {"Id": "w1", "BlockType": "WORD", "Text": "Name"},
            {"Id": "w2", "BlockType": "WORD", "Text": "Wheelchair"},
            {"Id": "w3", "BlockType": "WORD", "Text": "Dadi Verma"},
            {"Id": "s1", "BlockType": "SELECTION_ELEMENT", "SelectionStatus": "SELECTED"},
        ]
    }
    tx_parsed = scan_fn._normalize_rows_to_dataset(
        scan_fn._extract_rows_from_textract_response(mock_tx), "textract", "scan.png"
    )
    assert tx_parsed["guests"][0]["name"] == "Dadi Verma"
    assert tx_parsed["guests"][0]["requires_wheelchair"] is True

    r_tx_err = scan_fn.lambda_handler(
        {"filename": "blank.png", "content_base64": base64.b64encode(b"fake_png_bytes").decode()}
    )
    assert r_tx_err["statusCode"] == 400
    assert json.loads(r_tx_err["body"])["code"] == "TEXTRACT_UNAVAILABLE"

    # 5. End-to-end sample_wedding_guests.csv -> ShaadiSolverLambda integration
    sample_csv = ROOT / "frontend" / "public" / "sample_wedding_guests.csv"
    if sample_csv.exists():
        r_sample = scan_fn.lambda_handler(
            {"filename": sample_csv.name, "csv_text": sample_csv.read_text(encoding="utf-8")}
        )
        assert r_sample["statusCode"] == 200
        scanned = json.loads(r_sample["body"])
        assert scanned["summary"]["total_guests"] == 18

        venue_tables = _load_demo_dataset()["tables"]
        solved_import = solver_fn.lambda_handler(
            {
                "planId": "plan_sample_import",
                "action": "solve",
                "dataset": {
                    "event": {"event_id": "SAMPLE_CSV"},
                    "tables": venue_tables,
                    "guests": scanned["guests"],
                    "constraints": scanned["constraints"],
                },
            }
        )
        assert solved_import["status"] == "FEASIBLE"
        assert solved_import["metrics"]["total_guests_seated"] == 18
        assert solved_import["metrics"]["hard_violations"] == 0

    print("[OK] Scan Lambda (CSV, XLSX, OCR, Textract fallback, sample CSV -> Solver) passed.")


if __name__ == "__main__":
    test_solver_and_late_rsvp()
    test_aws_wrapper_lambdas_with_mock_boto3()
    test_scan_lambda()