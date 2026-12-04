"""Zero-dependency parser for mitchellh/vouch Trustdown (VOUCHED.td) files.

Format reference (VOUCHED.td):
  - Blank lines and lines starting with '#' are comments.
  - One handle per line without '@', optionally with 'platform:' prefix
    (e.g. 'alice', 'github:alice').
  - Prefix '-' denotes a denounced/blocked handle (e.g. '-spammer',
    '-github:badactor Repeated AI slop').
  - Optional reason text may follow the handle separated by whitespace.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, Tuple


@dataclass
class VouchRegistry:
    """Normalized trust registry parsed from a VOUCHED.td file."""

    vouched: Dict[str, str] = field(default_factory=dict)
    denounced: Dict[str, str] = field(default_factory=dict)

    def check(self, login: str, platform: str = "github") -> Tuple[str, str]:
        """Return (status, reason) where status is 'denounced', 'vouched', or 'unvouched'.

        Denounced entries always take precedence over vouched entries.
        """
        norm_login = (login or "").strip().lstrip("@").lower()
        norm_plat = (platform or "github").strip().lower()
        if not norm_login:
            return ("unvouched", "")

        candidates = (f"{norm_plat}:{norm_login}", norm_login)
        for key in candidates:
            if key in self.denounced:
                return ("denounced", self.denounced[key])
        for key in candidates:
            if key in self.vouched:
                return ("vouched", self.vouched[key])
        return ("unvouched", "")


def parse_vouched_td(text: str) -> VouchRegistry:
    """Parse VOUCHED.td text into a VouchRegistry."""
    registry = VouchRegistry()
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        # Strip inline '#' comment if preceded by whitespace
        for idx, ch in enumerate(line):
            if ch == "#" and idx > 0 and line[idx - 1].isspace():
                line = line[:idx].strip()
                break
        if not line:
            continue

        parts = line.split(None, 1)
        token = parts[0].strip()
        reason = parts[1].strip() if len(parts) > 1 else ""
        if not token:
            continue

        is_denounced = token.startswith("-")
        handle = token[1:] if is_denounced else token
        handle = handle.lstrip("@").lower()
        if not handle:
            continue

        if ":" in handle:
            plat, user = handle.split(":", 1)
            plat = plat.strip()
            user = user.strip().lstrip("@")
            if not plat or not user:
                continue
            key = f"{plat}:{user}"
        else:
            key = handle

        if is_denounced:
            registry.denounced[key] = reason
        else:
            registry.vouched[key] = reason

    return registry
