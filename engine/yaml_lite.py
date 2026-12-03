"""Minimal zero-dependency YAML subset parser for taskdock.yml.

Supports nested mappings, block lists (`- item` and `- k: v`), inline lists
(`["a", "b"]`), quoted/unquoted scalars, ints, booleans, and JSON input.
"""

from __future__ import annotations

import json
import re
from typing import Any, List, Tuple


class YamlParseError(ValueError):
    """Raised when a configuration file cannot be parsed."""


def _strip_comment(line: str) -> str:
    in_single = False
    in_double = False
    escaped = False
    for idx, ch in enumerate(line):
        if escaped:
            escaped = False
            continue
        if ch == "\\" and in_double:
            escaped = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == "#" and not in_single and not in_double:
            if idx == 0 or line[idx - 1].isspace():
                return line[:idx].rstrip()
    return line.rstrip()


def _parse_inline_list(text: str) -> List[Any]:
    inner = text[1:-1].strip()
    if not inner:
        return []
    items: List[Any] = []
    cur: List[str] = []
    in_single = False
    in_double = False
    escaped = False
    for ch in inner:
        if escaped:
            cur.append(ch)
            escaped = False
            continue
        if ch == "\\" and in_double:
            cur.append(ch)
            escaped = True
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
            cur.append(ch)
        elif ch == '"' and not in_single:
            in_double = not in_double
            cur.append(ch)
        elif ch == "," and not in_single and not in_double:
            items.append(_parse_scalar("".join(cur).strip()))
            cur = []
        else:
            cur.append(ch)
    if cur or inner.endswith(","):
        tail = "".join(cur).strip()
        if tail:
            items.append(_parse_scalar(tail))
    return items


def _parse_scalar(raw: str) -> Any:
    val = raw.strip()
    if not val or val in ("null", "~"):
        return None
    if val in ("true", "True", "yes"):
        return True
    if val in ("false", "False", "no"):
        return False
    if val.startswith("[") and val.endswith("]"):
        return _parse_inline_list(val)
    if (val.startswith('"') and val.endswith('"')) or (
        val.startswith("'") and val.endswith("'")
    ):
        if len(val) >= 2:
            if val[0] == '"':
                try:
                    return json.loads(val)
                except json.JSONDecodeError:
                    inner = val[1:-1]
                    return re.sub(
                        r"\\([nrt\"\\])",
                        lambda m: {"n": "\n", "r": "\r", "t": "\t", '"': '"', "\\": "\\"}[m.group(1)],
                        inner,
                    )
            return val[1:-1].replace("''", "'")
    if re.fullmatch(r"-?\d+", val):
        return int(val)
    if re.fullmatch(r"-?\d+\.\d+", val):
        return float(val)
    return val


def _split_key_value(content: str, lineno: int) -> Tuple[str, str]:
    in_single = False
    in_double = False
    for idx, ch in enumerate(content):
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        elif ch == ":" and not in_single and not in_double:
            if idx + 1 == len(content) or content[idx + 1].isspace():
                key_raw = content[:idx].strip()
                key = str(_parse_scalar(key_raw))
                rest = content[idx + 1 :].strip()
                return key, rest
    raise YamlParseError(f"Line {lineno}: expected 'key: value', got {content!r}")


def loads(text: str) -> Any:
    """Parse YAML subset (or JSON) text into Python objects."""
    stripped = text.lstrip()
    if not stripped:
        return {}
    if stripped.startswith("{") or stripped.startswith("["):
        try:
            return json.loads(text)
        except json.JSONDecodeError as exc:
            raise YamlParseError(f"Invalid JSON input: {exc}") from exc

    tokens: List[Tuple[int, int, str]] = []
    for lineno, raw_line in enumerate(text.splitlines(), start=1):
        cleaned = _strip_comment(raw_line)
        if not cleaned.strip():
            continue
        indent = len(cleaned) - len(cleaned.lstrip(" \t"))
        if "\t" in cleaned[:indent]:
            raise YamlParseError(f"Line {lineno}: tabs are not allowed in indentation")
        tokens.append((lineno, indent, cleaned.strip()))

    if not tokens:
        return {}

    def parse_block(index: int, expected_indent: int) -> Tuple[Any, int]:
        _, indent, content = tokens[index]
        if indent != expected_indent:
            raise YamlParseError(
                f"Line {tokens[index][0]}: unexpected indent {indent}, expected {expected_indent}"
            )
        if content.startswith("- ") or content == "-":
            return parse_list(index, expected_indent)
        return parse_dict(index, expected_indent)

    def parse_dict(index: int, expected_indent: int) -> Tuple[dict, int]:
        mapping: dict = {}
        while index < len(tokens):
            lineno, indent, content = tokens[index]
            if indent < expected_indent or content.startswith("- ") or content == "-":
                break
            if indent > expected_indent:
                raise YamlParseError(f"Line {lineno}: unexpected indentation")
            key, rest = _split_key_value(content, lineno)
            index += 1
            if rest:
                mapping[key] = _parse_scalar(rest)
            elif index < len(tokens) and tokens[index][1] > expected_indent:
                child, index = parse_block(index, tokens[index][1])
                mapping[key] = child
            else:
                mapping[key] = {}
        return mapping, index

    def parse_list(index: int, expected_indent: int) -> Tuple[list, int]:
        items: list = []
        while index < len(tokens):
            lineno, indent, content = tokens[index]
            if indent != expected_indent or not (content.startswith("- ") or content == "-"):
                break
            after = content[1:].strip()
            index += 1
            if not after:
                if index < len(tokens) and tokens[index][1] > expected_indent:
                    child, index = parse_block(index, tokens[index][1])
                    items.append(child)
                else:
                    items.append(None)
                continue
            has_kv = False
            in_sq = False
            in_dq = False
            for idx, ch in enumerate(after):
                if ch == "'" and not in_dq:
                    in_sq = not in_sq
                elif ch == '"' and not in_sq:
                    in_dq = not in_dq
                elif ch == ":" and not in_sq and not in_dq:
                    if idx + 1 == len(after) or after[idx + 1].isspace():
                        has_kv = True
                        break
            if not has_kv:
                items.append(_parse_scalar(after))
            else:
                first_key, first_rest = _split_key_value(after, lineno)
                item_dict: dict = {}
                if first_rest:
                    item_dict[first_key] = _parse_scalar(first_rest)
                elif index < len(tokens) and tokens[index][1] > expected_indent + 2:
                    child, index = parse_block(index, tokens[index][1])
                    item_dict[first_key] = child
                else:
                    item_dict[first_key] = {}

                if index < len(tokens) and tokens[index][1] > expected_indent:
                    sibling_indent = tokens[index][1]
                    rest_dict, index = parse_dict(index, sibling_indent)
                    item_dict.update(rest_dict)
                items.append(item_dict)
        return items, index

    root, next_idx = parse_block(0, tokens[0][1])
    if next_idx != len(tokens):
        raise YamlParseError(f"Line {tokens[next_idx][0]}: trailing content")
    return root
