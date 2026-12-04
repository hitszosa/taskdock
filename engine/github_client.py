"""Zero-dependency resilient GitHub REST API client for TaskDock engine."""

from __future__ import annotations

import email.utils
import hashlib
import http.client
import json
import os
import re
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from datetime import timezone
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Optional, Tuple

DEFAULT_API_BASE = "https://api.github.com"
DEFAULT_API_VERSION = "2022-11-28"
DEFAULT_ACCEPT = "application/vnd.github+json"
DEFAULT_USER_AGENT = "taskdock-engine/0.1"
DEFAULT_TIMEOUT = 20.0
DEFAULT_MAX_RETRIES = 3
DEFAULT_BACKOFF_BASE = 1.0
DEFAULT_MAX_BACKOFF = 60.0
DEFAULT_MAX_PAGES = 100

RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})

_LINK_ENTRY_RE = re.compile(r'<([^>]+)>((?:\s*;\s*(?:[^",;]+|"[^"]*")+)*)')
_LINK_REL_RE = re.compile(r";\s*rel\s*=\s*(?:\"([^\"]+)\"|([^;\s,]+))", re.IGNORECASE)
_RATE_LIMIT_TEXT_HINTS = ("rate limit", "secondary rate limit", "abuse detection")


def resolve_token(token: Optional[str] = None) -> Optional[str]:
    """Resolve GitHub token from explicit value or GITHUB_TOKEN / GH_TOKEN env vars.

    Passing an explicit empty string ``""`` disables environment lookup and keeps
    requests unauthenticated.
    """
    if token is not None:
        cleaned = token.strip()
        return cleaned or None
    env_token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""
    cleaned = env_token.strip()
    return cleaned or None


def normalize_headers(headers: Any) -> Dict[str, str]:
    """Normalize urllib/email header mappings to a lowercase-key dict."""
    if headers is None:
        return {}
    result: Dict[str, str] = {}
    if hasattr(headers, "get_all") and hasattr(headers, "keys"):
        seen_keys = {k.lower() for k in headers.keys()}
        for key in seen_keys:
            values = headers.get_all(key)
            if values:
                result[key] = ", ".join(str(v) for v in values)
        return result
    if isinstance(headers, Mapping):
        for key, value in headers.items():
            if value is None:
                continue
            lk = str(key).lower()
            if lk in result:
                result[lk] = f"{result[lk]}, {value}"
            else:
                result[lk] = str(value)
        return result
    if hasattr(headers, "items"):
        for key, value in headers.items():
            if value is None:
                continue
            lk = str(key).lower()
            if lk in result:
                result[lk] = f"{result[lk]}, {value}"
            else:
                result[lk] = str(value)
    return result


def parse_link_header(header_value: Optional[str]) -> Dict[str, str]:
    """Parse an RFC 8288 HTTP Link header into a ``{rel: url}`` mapping."""
    if not header_value:
        return {}
    links: Dict[str, str] = {}
    for match in _LINK_ENTRY_RE.finditer(header_value):
        url = match.group(1).strip()
        params = match.group(2) or ""
        if not url:
            continue
        rel_match = _LINK_REL_RE.search(params)
        if not rel_match:
            continue
        raw_rel = rel_match.group(1) if rel_match.group(1) is not None else rel_match.group(2)
        if not raw_rel:
            continue
        for rel_token in raw_rel.split():
            links[rel_token.lower()] = url
    return links


def is_rate_limit_error(status: int, headers: Mapping[str, str], body: str) -> bool:
    """Return True when an HTTP response indicates a primary or secondary rate limit."""
    if status == 429:
        return True
    if status != 403:
        return False
    if headers.get("retry-after"):
        return True
    remaining = headers.get("x-ratelimit-remaining", "").strip()
    if remaining == "0":
        return True
    lowered = (body or "").lower()
    return any(hint in lowered for hint in _RATE_LIMIT_TEXT_HINTS)


def parse_retry_after(value: Optional[str], now: float) -> Optional[float]:
    """Parse an HTTP Retry-After header (delta-seconds or HTTP-date) to seconds."""
    if not value:
        return None
    text = value.strip()
    if not text:
        return None
    try:
        return max(0.0, float(text))
    except ValueError:
        pass
    try:
        dt = email.utils.parsedate_to_datetime(text)
    except (TypeError, ValueError):
        return None
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return max(0.0, dt.timestamp() - now)


def compute_retry_delay(
    attempt: int,
    *,
    headers: Optional[Mapping[str, str]] = None,
    now: Optional[float] = None,
    backoff_base: float = DEFAULT_BACKOFF_BASE,
    max_backoff: float = DEFAULT_MAX_BACKOFF,
    rate_limited: bool = False,
) -> float:
    """Compute bounded retry delay honoring Retry-After and X-RateLimit-Reset."""
    current_time = time.time() if now is None else now
    hdrs = headers or {}

    retry_after = parse_retry_after(hdrs.get("retry-after"), current_time)
    if retry_after is not None:
        return min(max(0.0, retry_after), max_backoff)

    if rate_limited:
        reset_raw = hdrs.get("x-ratelimit-reset", "").strip()
        if reset_raw:
            try:
                reset_ts = float(reset_raw)
                delta = reset_ts - current_time
                if delta > 0:
                    return min(delta, max_backoff)
            except ValueError:
                pass

    exp_delay = backoff_base * (2 ** max(0, attempt))
    return min(max(0.0, exp_delay), max_backoff)


class GitHubAPIError(RuntimeError):
    """Structured error raised when a GitHub API request fails."""

    def __init__(
        self,
        message: str,
        *,
        status: Optional[int] = None,
        method: str = "GET",
        url: str = "",
        body: str = "",
        headers: Optional[Dict[str, str]] = None,
        is_rate_limit: bool = False,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.method = method
        self.url = url
        self.body = body
        self.headers = headers or {}
        self.is_rate_limit = is_rate_limit


@dataclass(frozen=True)
class GitHubResponse:
    """Parsed response returned by :meth:`GitHubClient.request_raw`."""

    status: int
    data: Any
    headers: Dict[str, str]
    url: str
    from_cache: bool = False
    etag: Optional[str] = None
    links: Dict[str, str] = field(default_factory=dict)


class _ETagDiskCache:
    """Opt-in atomic disk cache keyed by request URL storing ETag, Link, and JSON body."""

    def __init__(self, cache_dir: Path) -> None:
        self.cache_dir = cache_dir

    def _entry_path(self, url: str) -> Path:
        digest = hashlib.sha256(url.encode("utf-8")).hexdigest()
        return self.cache_dir / f"{digest}.json"

    def load(self, url: str) -> Optional[Dict[str, Any]]:
        path = self._entry_path(url)
        if not path.is_file():
            return None
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if not isinstance(raw, dict) or not isinstance(raw.get("etag"), str) or "body" not in raw:
            return None
        return raw

    def save(self, url: str, etag: str, body: Any, link: str = "") -> None:
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        target = self._entry_path(url)
        payload = json.dumps(
            {
                "url": url,
                "etag": etag,
                "link": link,
                "body": body,
            },
            ensure_ascii=False,
        )
        tmp_path: Optional[Path] = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=str(self.cache_dir),
                prefix=f".{target.stem}.",
                suffix=".tmp",
                delete=False,
            ) as tmp:
                tmp_path = Path(tmp.name)
                tmp.write(payload)
                tmp.flush()
            os.replace(str(tmp_path), str(target))
            tmp_path = None
        finally:
            if tmp_path is not None:
                try:
                    tmp_path.unlink(missing_ok=True)
                except OSError:
                    pass

    def delete(self, url: str) -> None:
        path = self._entry_path(url)
        try:
            path.unlink(missing_ok=True)
        except OSError:
            pass


def _build_url(base_url: str, path_or_url: str, params: Optional[Mapping[str, Any]] = None) -> str:
    if path_or_url.startswith(("https://", "http://")):
        url = path_or_url
    elif path_or_url.startswith("/"):
        url = f"{base_url}{path_or_url}"
    else:
        url = f"{base_url}/{path_or_url}"

    if not params:
        return url

    parts = urllib.parse.urlsplit(url)
    existing = urllib.parse.parse_qsl(parts.query, keep_blank_values=True)
    extra: List[Tuple[str, str]] = [
        (str(k), str(v)) for k, v in params.items() if v is not None
    ]
    query = urllib.parse.urlencode(existing + extra)
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


def _same_origin(url_a: str, url_b: str) -> bool:
    a = urllib.parse.urlsplit(url_a)
    b = urllib.parse.urlsplit(url_b)
    return a.scheme.lower() == b.scheme.lower() and a.netloc.lower() == b.netloc.lower()


def _decode_json_body(raw_bytes: bytes, *, method: str, url: str, status: int) -> Any:
    if status == 204 or not raw_bytes:
        return None
    text = raw_bytes.decode("utf-8", errors="replace")
    if not text.strip():
        return None
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise GitHubAPIError(
            f"GitHub API {status} {method} {url}: invalid JSON response ({exc})",
            status=status,
            method=method,
            url=url,
            body=text[:200],
        ) from exc


class GitHubClient:
    """Resilient stdlib GitHub REST client with pagination, retries, and opt-in ETag cache."""

    def __init__(
        self,
        token: Optional[str] = None,
        *,
        base_url: str = DEFAULT_API_BASE,
        timeout: float = DEFAULT_TIMEOUT,
        user_agent: str = DEFAULT_USER_AGENT,
        api_version: str = DEFAULT_API_VERSION,
        max_retries: int = DEFAULT_MAX_RETRIES,
        backoff_base: float = DEFAULT_BACKOFF_BASE,
        max_backoff: float = DEFAULT_MAX_BACKOFF,
        cache_dir: Optional[str | Path] = None,
        opener: Optional[Callable[..., Any]] = None,
        sleep_fn: Callable[[float], None] = time.sleep,
        time_fn: Callable[[], float] = time.time,
    ) -> None:
        self.token = resolve_token(token)
        self.base_url = base_url.rstrip("/")
        self.timeout = float(timeout)
        self.user_agent = user_agent
        self.api_version = api_version
        self.max_retries = max(0, int(max_retries))
        self.backoff_base = float(backoff_base)
        self.max_backoff = float(max_backoff)
        self._cache: Optional[_ETagDiskCache] = (
            _ETagDiskCache(Path(cache_dir)) if cache_dir else None
        )
        self._opener = opener
        self._sleep = sleep_fn
        self._time = time_fn

    @property
    def cache_dir(self) -> Optional[Path]:
        return self._cache.cache_dir if self._cache is not None else None

    @staticmethod
    def repo_path(repo: str, path: str = "") -> str:
        if not path:
            return f"/repos/{repo}"
        suffix = path if path.startswith("/") else f"/{path}"
        return f"/repos/{repo}{suffix}"

    def _open(self, req: urllib.request.Request) -> Any:
        opener = self._opener if self._opener is not None else urllib.request.urlopen
        return opener(req, timeout=self.timeout)

    def _build_request(
        self,
        method: str,
        url: str,
        *,
        payload: Any = None,
        etag: Optional[str] = None,
    ) -> urllib.request.Request:
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        headers: Dict[str, str] = {
            "Accept": DEFAULT_ACCEPT,
            "User-Agent": self.user_agent,
            "X-GitHub-Api-Version": self.api_version,
        }
        if data is not None:
            headers["Content-Type"] = "application/json"
        if self.token and _same_origin(url, self.base_url):
            headers["Authorization"] = f"Bearer {self.token}"
        if etag and method == "GET":
            headers["If-None-Match"] = etag
        return urllib.request.Request(url, data=data, method=method, headers=headers)

    def _handle_not_modified(
        self,
        url: str,
        resp_headers: Dict[str, str],
        cached: Optional[Dict[str, Any]],
    ) -> GitHubResponse:
        if cached is None:
            raise GitHubAPIError(
                f"GitHub API 304 GET {url}: received 304 Not Modified without cached payload",
                status=304,
                method="GET",
                url=url,
                headers=resp_headers,
            )
        link_header = resp_headers.get("link") or str(cached.get("link") or "")
        etag = resp_headers.get("etag") or str(cached.get("etag") or "")
        return GitHubResponse(
            status=304,
            data=cached["body"],
            headers=resp_headers,
            url=url,
            from_cache=True,
            etag=etag or None,
            links=parse_link_header(link_header),
        )

    def request_raw(
        self,
        method: str,
        path_or_url: str,
        *,
        payload: Any = None,
        params: Optional[Mapping[str, Any]] = None,
        use_cache: bool = True,
    ) -> GitHubResponse:
        """Execute a single GitHub API request with bounded retry/backoff and optional ETag cache."""
        verb = method.upper()
        url = _build_url(self.base_url, path_or_url, params)
        cache_enabled = self._cache is not None and verb == "GET" and use_cache
        cached_entry = self._cache.load(url) if (cache_enabled and self._cache is not None) else None
        etag_to_send = str(cached_entry["etag"]) if cached_entry else None

        for attempt in range(self.max_retries + 1):
            req = self._build_request(verb, url, payload=payload, etag=etag_to_send)
            try:
                with self._open(req) as resp:
                    status = int(getattr(resp, "status", None) or getattr(resp, "code", 200))
                    resp_headers = normalize_headers(getattr(resp, "headers", None))
                    if status == 304:
                        return self._handle_not_modified(url, resp_headers, cached_entry)
                    raw_bytes = resp.read()
            except urllib.error.HTTPError as exc:
                status = int(exc.code)
                resp_headers = normalize_headers(getattr(exc, "headers", None))
                if status == 304:
                    return self._handle_not_modified(url, resp_headers, cached_entry)
                try:
                    raw_err = exc.read()
                except Exception:
                    raw_err = b""
                body = raw_err.decode("utf-8", errors="ignore") if isinstance(raw_err, (bytes, bytearray)) else str(raw_err)
                rate_limited = is_rate_limit_error(status, resp_headers, body)
                retryable = status in RETRYABLE_STATUS_CODES or rate_limited
                if retryable and attempt < self.max_retries:
                    delay = compute_retry_delay(
                        attempt,
                        headers=resp_headers,
                        now=self._time(),
                        backoff_base=self.backoff_base,
                        max_backoff=self.max_backoff,
                        rate_limited=rate_limited,
                    )
                    self._sleep(delay)
                    continue
                raise GitHubAPIError(
                    f"GitHub API {status} {verb} {url}: {body[:200]}",
                    status=status,
                    method=verb,
                    url=url,
                    body=body,
                    headers=resp_headers,
                    is_rate_limit=rate_limited,
                ) from exc
            except (
                urllib.error.URLError,
                http.client.HTTPException,
                TimeoutError,
                ConnectionError,
                OSError,
            ) as exc:
                if attempt < self.max_retries:
                    delay = compute_retry_delay(
                        attempt,
                        now=self._time(),
                        backoff_base=self.backoff_base,
                        max_backoff=self.max_backoff,
                    )
                    self._sleep(delay)
                    continue
                raise GitHubAPIError(
                    f"GitHub API network error {verb} {url}: {exc}",
                    status=None,
                    method=verb,
                    url=url,
                    body=str(exc),
                ) from exc

            data = _decode_json_body(raw_bytes, method=verb, url=url, status=status)
            link_header = resp_headers.get("link", "")
            resp_etag = resp_headers.get("etag")
            if cache_enabled and self._cache is not None and status == 200:
                if resp_etag:
                    self._cache.save(url, resp_etag, data, link=link_header)
                else:
                    self._cache.delete(url)
            return GitHubResponse(
                status=status,
                data=data,
                headers=resp_headers,
                url=url,
                from_cache=False,
                etag=resp_etag,
                links=parse_link_header(link_header),
            )

        raise GitHubAPIError(
            f"GitHub API {verb} {url}: exhausted retries",
            status=None,
            method=verb,
            url=url,
        )

    def request(
        self,
        method: str,
        path_or_url: str,
        *,
        payload: Any = None,
        params: Optional[Mapping[str, Any]] = None,
        use_cache: bool = True,
    ) -> Any:
        """Execute a GitHub API request and return its decoded JSON payload."""
        return self.request_raw(
            method,
            path_or_url,
            payload=payload,
            params=params,
            use_cache=use_cache,
        ).data

    def get(
        self,
        path_or_url: str,
        *,
        params: Optional[Mapping[str, Any]] = None,
        use_cache: bool = True,
    ) -> Any:
        """Execute a GET request and return its decoded JSON payload."""
        return self.request("GET", path_or_url, params=params, use_cache=use_cache)

    def get_paginated(
        self,
        path_or_url: str,
        *,
        params: Optional[Mapping[str, Any]] = None,
        max_pages: int = DEFAULT_MAX_PAGES,
        use_cache: bool = True,
    ) -> List[Any]:
        """Traverse RFC 8288 ``Link: rel="next"`` pages up to ``max_pages`` and return all items."""
        if max_pages <= 0:
            return []

        items: List[Any] = []
        next_url: Optional[str] = _build_url(self.base_url, path_or_url, params)
        visited: set[str] = set()
        pages_fetched = 0

        while next_url and pages_fetched < max_pages:
            if next_url in visited:
                break
            visited.add(next_url)

            resp = self.request_raw("GET", next_url, use_cache=use_cache)
            pages_fetched += 1

            if resp.data is None:
                break
            if not isinstance(resp.data, list):
                raise GitHubAPIError(
                    f"GitHub API GET {next_url}: expected JSON array for paginated endpoint, got {type(resp.data).__name__}",
                    status=resp.status,
                    method="GET",
                    url=next_url,
                    headers=resp.headers,
                )
            items.extend(resp.data)

            raw_next = resp.links.get("next")
            if not raw_next:
                break
            next_url = urllib.parse.urljoin(next_url, raw_next)

        return items
