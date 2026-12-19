"""ShaadiScanLambda: Zero-dependency CSV, Excel (.xlsx), OCR text, and Amazon Textract guest-list scanner."""

from __future__ import annotations

import base64
import csv
import io
import json
import re
import xml.etree.ElementTree as ET
import zipfile
from typing import Any

CORS_HEADERS = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
}

MAX_FILE_BYTES = 7 * 1024 * 1024  # Safe under API Gateway 10 MB base64 ceiling

HEADER_ALIASES: dict[str, set[str]] = {
    "name": {
        "name",
        "guest name",
        "guest",
        "full name",
        "member name",
        "member",
        "attendee",
        "person",
    },
    "family": {
        "family",
        "family name",
        "surname",
        "household",
        "group",
        "group name",
        "clan",
    },
    "side": {"side", "party", "bride groom", "bride or groom", "wedding side", "host"},
    "age_group": {"age group", "age", "elder", "is elder", "senior", "senior citizen"},
    "wheelchair": {
        "wheelchair",
        "requires wheelchair",
        "wheelchair access",
        "accessibility",
        "mobility",
        "wc",
    },
    "warm": {
        "warm",
        "prefers warm",
        "prefers warm table",
        "warm table",
        "heater",
        "avoid draught",
        "no ac",
    },
    "stage": {"stage", "near stage", "prefers near stage", "front", "vip"},
    "dietary": {"dietary", "diet", "food", "meal", "food preference", "veg nonveg"},
    "role": {"role", "relation", "relationship", "category", "tag"},
    "avoid": {
        "avoid",
        "avoid family",
        "avoid families",
        "keep apart",
        "keep apart from",
        "conflict",
        "do not seat with",
    },
    "preferred_table": {
        "preferred table",
        "preferred table id",
        "table",
        "table preference",
        "table id",
    },
}

TRUTHY_VALUES = {"yes", "y", "true", "1", "checked", "selected", "x", "✓", "✔", "elder", "senior"}


def _json_response(status_code: int, body: dict[str, Any]) -> dict[str, Any]:
    return {
        "statusCode": status_code,
        "headers": CORS_HEADERS,
        "body": json.dumps(body),
    }


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw_body = event.get("body")
    if raw_body is None or raw_body == "":
        return (
            event
            if any(k in event for k in ("content_base64", "csv_text", "ocr_text"))
            else {}
        )
    if isinstance(raw_body, dict):
        return raw_body
    if event.get("isBase64Encoded"):
        raw_body = base64.b64decode(raw_body).decode("utf-8")
    parsed = json.loads(raw_body)
    if not isinstance(parsed, dict):
        raise ValueError("Request body must be a JSON object")
    return parsed


def _norm_header(text: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", " ", str(text or "").strip().lower()).strip()
    return cleaned


def _parse_bool(val: Any) -> bool:
    return str(val or "").strip().lower() in TRUTHY_VALUES


def _decode_base64_payload(b64_str: str) -> bytes:
    cleaned = b64_str.strip()
    if "," in cleaned and cleaned[:60].lower().startswith("data:"):
        cleaned = cleaned.split(",", 1)[1]
    return base64.b64decode(cleaned)


def _extract_rows_from_csv(raw_bytes: bytes) -> list[list[str]]:
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    sample = text[:2048]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
    except csv.Error:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text), dialect)
    return [[cell.strip() for cell in row] for row in reader if any(c.strip() for c in row)]


def _extract_rows_from_ocr_text(text: str) -> list[list[str]]:
    """Parse raw OCR text (from tesseract.js or pasted tables) into 2D rows."""
    rows: list[list[str]] = []
    for raw_line in text.splitlines():
        line = raw_line.strip().strip("|").strip()
        if not line or re.fullmatch(r"[-=_|+.\s]+", line):
            continue
        if "|" in line:
            parts = [p.strip() for p in line.split("|")]
        elif "\t" in line:
            parts = [p.strip() for p in line.split("\t")]
        elif "," in line:
            parts = [p.strip() for p in next(csv.reader([line]))]
        else:
            parts = [p.strip() for p in re.split(r"\s{2,}", line)]
        if any(parts):
            rows.append(parts)
    return rows


def _col_letters_to_index(ref: str) -> int:
    letters = "".join(ch for ch in ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _extract_rows_from_xlsx(raw_bytes: bytes) -> list[list[str]]:
    """Pure stdlib .xlsx parser (no openpyxl/pandas Lambda layer needed)."""
    rows: list[list[str]] = []
    with zipfile.ZipFile(io.BytesIO(raw_bytes)) as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [
                        t.text or ""
                        for t in si.iter()
                        if t.tag.endswith("}t") or t.tag == "t"
                    ]
                    shared_strings.append("".join(parts))

        sheet_names = sorted(
            n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        if not sheet_names:
            raise ValueError("No worksheet found inside .xlsx archive")

        sheet_root = ET.fromstring(zf.read(sheet_names[0]))
        for row_el in sheet_root.iter():
            if not (row_el.tag.endswith("}row") or row_el.tag == "row"):
                continue
            cell_map: dict[int, str] = {}
            max_col = -1
            for c_el in row_el:
                if not (c_el.tag.endswith("}c") or c_el.tag == "c"):
                    continue
                ref = c_el.attrib.get("r", "")
                col_idx = _col_letters_to_index(ref) if ref else (max_col + 1)
                c_type = c_el.attrib.get("t", "")
                val = ""

                if c_type == "inlineStr":
                    val = "".join(
                        t.text or ""
                        for t in c_el.iter()
                        if t.tag.endswith("}t") or t.tag == "t"
                    )
                else:
                    v_el = next(
                        (ch for ch in c_el if ch.tag.endswith("}v") or ch.tag == "v"),
                        None,
                    )
                    if v_el is not None and v_el.text is not None:
                        raw_v = v_el.text.strip()
                        if c_type == "s" and raw_v.isdigit():
                            s_idx = int(raw_v)
                            val = shared_strings[s_idx] if s_idx < len(shared_strings) else ""
                        elif c_type == "b":
                            val = "true" if raw_v == "1" else "false"
                        else:
                            val = raw_v

                cell_map[col_idx] = val.strip()
                max_col = max(max_col, col_idx)

            if max_col >= 0:
                row_list = [cell_map.get(i, "") for i in range(max_col + 1)]
                if any(cell for cell in row_list):
                    rows.append(row_list)
    return rows


def _extract_rows_from_textract_response(response: dict[str, Any]) -> list[list[str]]:
    """Parse Textract AnalyzeDocument blocks into a 2D table (with LINE fallback)."""
    blocks = response.get("Blocks", [])
    block_map = {b["Id"]: b for b in blocks if "Id" in b}

    def cell_text(cell_block: dict[str, Any]) -> str:
        words: list[str] = []
        for rel in cell_block.get("Relationships", []):
            if rel.get("Type") != "CHILD":
                continue
            for cid in rel.get("Ids", []):
                child = block_map.get(cid, {})
                btype = child.get("BlockType")
                if btype == "WORD":
                    words.append(child.get("Text", ""))
                elif btype == "SELECTION_ELEMENT" and child.get("SelectionStatus") == "SELECTED":
                    words.append("yes")
        return " ".join(w for w in words if w).strip()

    extracted_rows: list[list[str]] = []
    tables = [b for b in blocks if b.get("BlockType") == "TABLE"]

    for tbl in tables:
        grid: dict[int, dict[int, str]] = {}
        max_col = 0
        for rel in tbl.get("Relationships", []):
            if rel.get("Type") != "CHILD":
                continue
            for cid in rel.get("Ids", []):
                cell = block_map.get(cid, {})
                if cell.get("BlockType") != "CELL":
                    continue
                r_idx = int(cell.get("RowIndex", 1))
                c_idx = int(cell.get("ColumnIndex", 1))
                grid.setdefault(r_idx, {})[c_idx] = cell_text(cell)
                max_col = max(max_col, c_idx)

        for r_idx in sorted(grid):
            row = [grid[r_idx].get(c_idx, "") for c_idx in range(1, max_col + 1)]
            if any(cell for cell in row):
                extracted_rows.append(row)

    if extracted_rows:
        return extracted_rows

    # Fallback if photo/PDF has no grid borders: split LINE blocks on delimiters or 2+ spaces
    line_rows: list[list[str]] = []
    for b in blocks:
        if b.get("BlockType") == "LINE":
            txt = str(b.get("Text") or "").strip()
            if not txt:
                continue
            if "," in txt:
                parts = [p.strip() for p in txt.split(",")]
            elif "|" in txt:
                parts = [p.strip() for p in txt.split("|")]
            else:
                parts = [p.strip() for p in re.split(r"\s{2,}|\t", txt)]
            if any(parts):
                line_rows.append(parts)
    return line_rows


def _extract_rows_via_textract(raw_bytes: bytes) -> list[list[str]]:
    import boto3  # Lazy import so local CSV/XLSX tests work without boto3 installed

    textract = boto3.client("textract")
    response = textract.analyze_document(
        Document={"Bytes": raw_bytes},
        FeatureTypes=["TABLES"],
    )
    return _extract_rows_from_textract_response(response)


def _map_columns(headers: list[str]) -> dict[str, int]:
    col_map: dict[str, int] = {}
    for idx, raw_h in enumerate(headers):
        nh = _norm_header(raw_h)
        if not nh:
            continue
        for canonical, aliases in HEADER_ALIASES.items():
            if canonical in col_map:
                continue
            if nh in aliases or any(alias in nh for alias in aliases if len(alias) >= 4):
                col_map[canonical] = idx
                break
    return col_map


def _normalize_rows_to_dataset(
    rows: list[list[str]],
    source_type: str,
    filename: str,
) -> dict[str, Any]:
    if not rows:
        raise ValueError("No rows could be extracted from the uploaded file.")

    # Find the header row (first row with at least one recognized column alias, else row 0)
    header_idx = 0
    col_map: dict[str, int] = {}
    for i, row in enumerate(rows[:5]):
        candidate = _map_columns(row)
        if "name" in candidate or len(candidate) >= 2:
            header_idx = i
            col_map = candidate
            break

    warnings: list[str] = []
    if col_map:
        headers = rows[header_idx]
        data_rows = rows[header_idx + 1 :]
    else:
        headers = ["Name", "Family", "Side", "Age Group", "Wheelchair", "Warm", "Dietary", "Avoid"]
        col_map = {
            "name": 0,
            "family": 1,
            "side": 2,
            "age_group": 3,
            "wheelchair": 4,
            "warm": 5,
            "dietary": 6,
            "avoid": 7,
        }
        data_rows = rows
        warnings.append(
            "No recognized header row found; assumed default column order (Name, Family, Side, Age Group, Wheelchair, Warm, Dietary, Avoid)."
        )

    def get_cell(row: list[str], key: str) -> str:
        idx = col_map.get(key)
        if idx is None or idx >= len(row):
            return ""
        return row[idx].strip()

    guests: list[dict[str, Any]] = []
    family_name_to_id: dict[str, str] = {}
    family_id_to_guests: dict[str, list[str]] = {}
    raw_avoid_links: list[tuple[str, str, str, str]] = []  # (guest_id, family_id, family_name, avoid_target)

    fam_counter = 1
    guest_counter = 1

    for row_num, row in enumerate(data_rows, start=header_idx + 2):
        name = get_cell(row, "name")
        if not name:
            warnings.append(f"Row {row_num}: skipped because guest name was blank.")
            continue

        raw_family = get_cell(row, "family")
        if not raw_family:
            parts = name.split()
            raw_family = f"{parts[-1]} Family" if len(parts) > 1 else f"{name} Group"

        fam_key = raw_family.lower()
        if fam_key not in family_name_to_id:
            family_name_to_id[fam_key] = f"FAM_IMP_{fam_counter:03d}"
            fam_counter += 1
        family_id = family_name_to_id[fam_key]

        raw_side = get_cell(row, "side").lower()
        side = "groom" if "groom" in raw_side or raw_side == "g" else "bride"

        raw_age = get_cell(row, "age_group").lower()
        is_elder = False
        if raw_age.isdigit():
            is_elder = int(raw_age) >= 60
        elif any(tok in raw_age for tok in ("elder", "senior", "grand", "yes", "y", "true", "1")):
            is_elder = True
        age_group = "elder" if is_elder else ("child" if "child" in raw_age or "kid" in raw_age else "adult")

        needs_wc = _parse_bool(get_cell(row, "wheelchair"))
        prefers_warm = _parse_bool(get_cell(row, "warm")) or is_elder
        prefers_stage = _parse_bool(get_cell(row, "stage"))
        avoid_draught = is_elder or (age_group == "child") or needs_wc

        raw_role = get_cell(row, "role").lower()
        if raw_role in {"grandparent", "parent", "vip", "friend", "relative"}:
            role = raw_role
        elif prefers_stage:
            role = "vip"
        elif is_elder:
            role = "grandparent"
        else:
            role = "relative"

        dietary = get_cell(row, "dietary").lower() or "veg"
        pref_table = get_cell(row, "preferred_table").upper()

        guest_id = f"G{guest_counter:03d}"
        guest_counter += 1

        guest_obj: dict[str, Any] = {
            "guest_id": guest_id,
            "name": name,
            "family_id": family_id,
            "family_name": raw_family,
            "side": side,
            "age_group": age_group,
            "role": role,
            "rsvp_status": "confirmed",
            "requires_wheelchair": needs_wc,
            "avoid_draught": avoid_draught,
            "prefers_warm_table": prefers_warm,
            "prefers_near_stage": prefers_stage,
            "dietary": dietary,
        }
        if pref_table:
            guest_obj["preferred_table_id"] = pref_table

        guests.append(guest_obj)
        family_id_to_guests.setdefault(family_id, []).append(guest_id)

        avoid_raw = get_cell(row, "avoid")
        if avoid_raw and avoid_raw.lower() not in {"none", "no", "n/a", "na", "-"}:
            for target in re.split(r"[;,/|]+", avoid_raw):
                cleaned_t = target.strip()
                if cleaned_t:
                    raw_avoid_links.append((guest_id, family_id, raw_family, cleaned_t))

    if not guests:
        raise ValueError("File was parsed, but zero valid guest rows were found.")

    keep_together_groups = [
        {
            "group_id": f"KTG_{fid}",
            "label": next((g["family_name"] for g in guests if g["family_id"] == fid), fid),
            "guest_ids": gids,
            "priority": "hard",
        }
        for fid, gids in family_id_to_guests.items()
        if len(gids) > 1
    ]

    def _strip_fam_suffix(txt: str) -> str:
        return re.sub(r"\s+", " ", re.sub(r"\b(family|group|clan)\b", " ", txt.lower())).strip()

    # Resolve family-level keep-apart pairs cleanly (exact match first, then word-boundary)
    keep_apart_pairs: list[dict[str, Any]] = []
    seen_pairs: set[tuple[str, str]] = set()
    rule_idx = 1

    for src_gid, src_fid, src_fam_name, target_text in raw_avoid_links:
        t_low = target_text.lower().strip()
        t_core = _strip_fam_suffix(t_low)
        matched_fids = [
            fid
            for fname_low, fid in family_name_to_id.items()
            if fid != src_fid and (t_low == fname_low or (t_core and t_core == _strip_fam_suffix(fname_low)))
        ]
        if not matched_fids and len(t_core) >= 2:
            pat = re.compile(rf"(^|\b){re.escape(t_core)}(\b|$)", re.IGNORECASE)
            matched_fids = [
                fid
                for fname_low, fid in family_name_to_id.items()
                if fid != src_fid and (pat.search(_strip_fam_suffix(fname_low)) or pat.search(fname_low))
            ]
        if not matched_fids:
            warnings.append(
                f"Keep-apart target '{target_text}' (for {src_fam_name}) did not match any imported family."
            )
            continue
        for target_fid in matched_fids:
            for other_gid in family_id_to_guests.get(target_fid, []):
                if other_gid == src_gid:
                    continue
                pair_key = (min(src_gid, other_gid), max(src_gid, other_gid))
                if pair_key in seen_pairs:
                    continue
                seen_pairs.add(pair_key)
                keep_apart_pairs.append(
                    {
                        "rule_id": f"KAP_IMP_{rule_idx:03d}",
                        "guest_a": pair_key[0],
                        "guest_b": pair_key[1],
                        "reason": f"Imported conflict: keep {src_fam_name} apart from {target_text}.",
                        "priority": "hard",
                    }
                )
                rule_idx += 1

    return {
        "source_type": source_type,
        "filename": filename,
        "headers_detected": headers,
        "mapped_columns": col_map,
        "summary": {
            "total_guests": len(guests),
            "total_families": len(family_id_to_guests),
            "elders": sum(1 for g in guests if g["age_group"] == "elder"),
            "wheelchairs": sum(1 for g in guests if g["requires_wheelchair"]),
            "warm_preferences": sum(1 for g in guests if g["prefers_warm_table"]),
            "keep_together_groups": len(keep_together_groups),
            "keep_apart_pairs": len(keep_apart_pairs),
        },
        "warnings": warnings,
        "guests": guests,
        "constraints": {
            "keep_together_groups": keep_together_groups,
            "keep_apart_pairs": keep_apart_pairs,
            "solver_weights": {"warm_preference_bonus": 10},
        },
    }


def lambda_handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    if event.get("requestContext", {}).get("http", {}).get("method") == "OPTIONS":
        return _json_response(200, {"ok": True})

    try:
        try:
            payload = _parse_body(event)
        except (json.JSONDecodeError, ValueError) as err:
            return _json_response(400, {"error": f"Invalid JSON body: {err}", "code": "INVALID_JSON"})

        filename = str(payload.get("filename") or "guests.csv").strip()
        ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "csv"

        # Fast path for client-side OCR (tesseract.js) or pasted table text
        if "ocr_text" in payload and payload.get("ocr_text") is not None:
            ocr_text = str(payload["ocr_text"]).strip()
            if not ocr_text:
                return _json_response(
                    400, {"error": "No readable text found in scanned image.", "code": "EMPTY_OCR"}
                )
            rows = _extract_rows_from_ocr_text(ocr_text)
            try:
                result = _normalize_rows_to_dataset(rows, "ocr", filename)
            except ValueError as verr:
                return _json_response(400, {"error": str(verr), "code": "PARSE_ERROR"})
            return _json_response(200, result)

        if payload.get("csv_text"):
            raw_bytes = str(payload["csv_text"]).encode("utf-8")
            ext = "csv"
        elif payload.get("content_base64"):
            try:
                raw_bytes = _decode_base64_payload(str(payload["content_base64"]))
            except Exception as b64_err:
                return _json_response(
                    400, {"error": f"Invalid base64 file content: {b64_err}", "code": "INVALID_BASE64"}
                )
        else:
            return _json_response(
                400,
                {
                    "error": "Provide 'content_base64' (with 'filename'), 'csv_text', or 'ocr_text'.",
                    "code": "MISSING_FILE",
                },
            )

        if len(raw_bytes) == 0:
            return _json_response(400, {"error": "Uploaded file is empty.", "code": "EMPTY_FILE"})
        if len(raw_bytes) > MAX_FILE_BYTES:
            return _json_response(
                400,
                {
                    "error": "File is too large (max 7 MB). Please compress the image or upload a CSV/XLSX sheet.",
                    "code": "FILE_TOO_LARGE",
                },
            )

        if ext in {"csv", "tsv", "txt"}:
            source_type = "csv"
            rows = _extract_rows_from_csv(raw_bytes)
        elif ext == "xlsx":
            source_type = "xlsx"
            try:
                rows = _extract_rows_from_xlsx(raw_bytes)
            except (zipfile.BadZipFile, ET.ParseError, ValueError) as xerr:
                return _json_response(
                    400, {"error": f"Could not parse .xlsx workbook: {xerr}", "code": "INVALID_XLSX"}
                )
        elif ext in {"png", "jpg", "jpeg", "pdf"}:
            source_type = "textract"
            try:
                rows = _extract_rows_via_textract(raw_bytes)
            except Exception as terr:
                err_text = str(terr)
                if "SubscriptionRequiredException" in err_text or "AccessDeniedException" in err_text:
                    return _json_response(
                        400,
                        {
                            "error": "Cloud OCR (Textract) is not active on this AWS account. Use browser OCR (ocr_text) or upload .csv/.xlsx.",
                            "code": "TEXTRACT_UNAVAILABLE",
                        },
                    )
                if "UnsupportedDocumentException" in err_text or "InvalidParameterException" in err_text:
                    return _json_response(
                        400,
                        {
                            "error": "Textract could not read this document. Upload a single-page PDF, clear PNG/JPG, or CSV/XLSX sheet.",
                            "code": "UNSUPPORTED_DOCUMENT",
                        },
                    )
                raise
        else:
            return _json_response(
                400,
                {
                    "error": f"Unsupported file type '.{ext}'. Upload .csv, .xlsx, .png, .jpg, or single-page .pdf.",
                    "code": "UNSUPPORTED_FILE_TYPE",
                },
            )

        try:
            result = _normalize_rows_to_dataset(rows, source_type, filename)
        except ValueError as verr:
            return _json_response(400, {"error": str(verr), "code": "PARSE_ERROR"})

        return _json_response(200, result)
    except Exception as exc:
        print("ShaadiScanLambda error:", repr(exc))
        return _json_response(500, {"error": str(exc), "code": "SCAN_INTERNAL_ERROR"})