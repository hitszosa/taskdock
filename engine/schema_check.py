"""Zero-dependency JSON Schema validator for TaskDock community-data.json (v1)."""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_SCHEMA_PATH = Path(__file__).resolve().parents[1] / "docs" / "schema" / "community-data.v1.schema.json"

_DATE_TIME_RE = re.compile(
    r"^\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})$"
)


def load_v1_schema(schema_path: str | Path = DEFAULT_SCHEMA_PATH) -> Dict[str, Any]:
    path = Path(schema_path)
    return json.loads(path.read_text(encoding="utf-8"))


def _resolve_ref(ref: str, root_schema: Dict[str, Any]) -> Dict[str, Any]:
    if not ref.startswith("#/"):
        raise ValueError(f"Unsupported external $ref: {ref}")
    cur: Any = root_schema
    for part in ref[2:].split("/"):
        if not isinstance(cur, dict) or part not in cur:
            raise ValueError(f"Unresolvable $ref: {ref}")
        cur = cur[part]
    if not isinstance(cur, dict):
        raise ValueError(f"$ref target is not an object schema: {ref}")
    return cur


def _matches_type(value: Any, expected: str) -> bool:
    if expected == "object":
        return isinstance(value, dict)
    if expected == "array":
        return isinstance(value, list)
    if expected == "string":
        return isinstance(value, str)
    if expected == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if expected == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if expected == "boolean":
        return isinstance(value, bool)
    if expected == "null":
        return value is None
    return True


def _is_valid_datetime(text: str) -> bool:
    if not _DATE_TIME_RE.match(text):
        return False
    norm = text[:-1] + "+00:00" if text[-1] in ("Z", "z") else text
    try:
        datetime.fromisoformat(norm)
        return True
    except ValueError:
        return False


def _validate_node(
    value: Any,
    schema: Dict[str, Any],
    root_schema: Dict[str, Any],
    path: str,
    errors: List[str],
) -> None:
    if "$ref" in schema:
        target = _resolve_ref(schema["$ref"], root_schema)
        _validate_node(value, target, root_schema, path, errors)
        return

    if "oneOf" in schema:
        matches = 0
        for branch in schema["oneOf"]:
            branch_errors: List[str] = []
            _validate_node(value, branch, root_schema, path, branch_errors)
            if not branch_errors:
                matches += 1
        if matches != 1:
            errors.append(f"{path}: value did not match exactly one schema branch (matched {matches})")
        return

    if "const" in schema:
        if value != schema["const"] or type(value) is not type(schema["const"]):
            errors.append(f"{path}: expected constant {schema['const']!r}, got {value!r}")
            return

    if "enum" in schema:
        if value not in schema["enum"]:
            errors.append(f"{path}: expected one of {schema['enum']!r}, got {value!r}")
            return

    if "type" in schema:
        expected_types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(_matches_type(value, t) for t in expected_types):
            errors.append(f"{path}: expected type {expected_types!r}, got {type(value).__name__}")
            return

    if isinstance(value, str):
        if "minLength" in schema and len(value) < int(schema["minLength"]):
            errors.append(f"{path}: string length {len(value)} < minLength {schema['minLength']}")
        if "pattern" in schema and not re.search(schema["pattern"], value):
            errors.append(f"{path}: string {value!r} does not match pattern {schema['pattern']!r}")
        if schema.get("format") == "date-time" and not _is_valid_datetime(value):
            errors.append(f"{path}: string {value!r} is not a valid ISO-8601 date-time")

    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            errors.append(f"{path}: value {value} < minimum {schema['minimum']}")

    if isinstance(value, list):
        if "minItems" in schema and len(value) < int(schema["minItems"]):
            errors.append(f"{path}: array length {len(value)} < minItems {schema['minItems']}")
        item_schema = schema.get("items")
        if isinstance(item_schema, dict):
            for idx, item in enumerate(value):
                _validate_node(item, item_schema, root_schema, f"{path}[{idx}]", errors)

    if isinstance(value, dict):
        for req_key in schema.get("required", []):
            if req_key not in value:
                errors.append(f"{path}: missing required property {req_key!r}")
        props = schema.get("properties") or {}
        for key, prop_schema in props.items():
            if key in value and isinstance(prop_schema, dict):
                _validate_node(value[key], prop_schema, root_schema, f"{path}.{key}", errors)
        if schema.get("additionalProperties") is False:
            for key in value:
                if key not in props:
                    errors.append(f"{path}: unexpected property {key!r}")


def validate_snapshot(
    data: Any,
    schema: Optional[Dict[str, Any]] = None,
    schema_path: str | Path = DEFAULT_SCHEMA_PATH,
) -> List[str]:
    """Validate a community-data.json object against schema v1. Returns a list of errors."""
    root_schema = schema if schema is not None else load_v1_schema(schema_path)
    errors: List[str] = []
    _validate_node(data, root_schema, root_schema, "$", errors)
    return errors


def main(argv: List[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Validate community-data.json against TaskDock schema v1")
    parser.add_argument("snapshot", help="Path to community-data.json")
    parser.add_argument("--schema", default=str(DEFAULT_SCHEMA_PATH), help="Path to JSON Schema file")
    args = parser.parse_args(argv)

    snap_path = Path(args.snapshot)
    if not snap_path.is_file():
        print(f"schema_check error: file not found: {snap_path}", file=sys.stderr)
        return 1
    try:
        data = json.loads(snap_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"schema_check error: invalid JSON in {snap_path}: {exc}", file=sys.stderr)
        return 1

    errors = validate_snapshot(data, schema_path=args.schema)
    if errors:
        print(f"schema_check FAILED ({len(errors)} error(s)):", file=sys.stderr)
        for err in errors[:30]:
            print(f"  - {err}", file=sys.stderr)
        return 1
    tasks_count = len(data.get("tasks") or []) if isinstance(data, dict) else 0
    print(f"schema_check OK: {snap_path} conforms to community-data.v1.schema.json ({tasks_count} tasks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
