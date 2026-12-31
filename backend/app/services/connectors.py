"""Zero-cost Modular Data Connectors (SSRF-hardened REST JSON API & Safe SQLite Table Extraction)."""
import ipaddress
import socket
import sqlite3
from pathlib import Path
from urllib.parse import urljoin, urlparse
import httpx
import pandas as pd

MAX_REDIRECTS = 3
MAX_RESPONSE_BYTES = 10 * 1024 * 1024  # 10 MB


def _validate_public_http_url(url: str) -> None:
    """Strict SSRF guard: validates scheme, hostname, and ALL resolved IPv4/IPv6 addresses."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Only valid http:// or https:// URLs are supported.")
    host = parsed.hostname.lower().strip(".")
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "::1", "metadata.google.internal"):
        raise ValueError("Localhost/internal metadata URLs are blocked for security.")
    try:
        addrinfos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
    except socket.gaierror:
        raise ValueError(f"Could not resolve host '{host}'.")

    for info in addrinfos:
        ip_str = info[4][0]
        ip = ipaddress.ip_address(ip_str)
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved or ip.is_unspecified:
            raise ValueError(f"Blocked non-public network address ({ip_str}) for host '{host}'.")


def fetch_rest_json_dataframe(url: str, timeout: float = 10.0) -> pd.DataFrame:
    """Stream a public JSON REST API endpoint with per-hop redirect SSRF validation and strict 10 MB byte cap."""
    import json as _json

    current_url = url
    raw_chunks = bytearray()
    for _ in range(MAX_REDIRECTS + 1):
        _validate_public_http_url(current_url)
        with httpx.stream("GET", current_url, timeout=timeout, follow_redirects=False) as resp:
            if resp.status_code in (301, 302, 303, 307, 308) and resp.headers.get("location"):
                current_url = urljoin(current_url, resp.headers["location"])
                continue
            resp.raise_for_status()
            for chunk in resp.iter_bytes(chunk_size=65536):
                raw_chunks.extend(chunk)
                if len(raw_chunks) > MAX_RESPONSE_BYTES:
                    raise ValueError("REST response exceeds 10 MB streaming safety limit.")
            break

    if not raw_chunks:
        raise ValueError("REST endpoint returned an empty body.")
    payload = _json.loads(raw_chunks.decode("utf-8"))
    if isinstance(payload, list):
        df = pd.json_normalize(payload)
    elif isinstance(payload, dict):
        list_val = next((v for v in payload.values() if isinstance(v, list)), None)
        df = pd.json_normalize(list_val if list_val is not None else [payload])
    else:
        raise ValueError("REST endpoint did not return a JSON object or array.")
    if df.empty:
        raise ValueError("REST endpoint returned zero rows.")
    df.columns = [str(c).strip() for c in df.columns]
    return df


def extract_sqlite_table_dataframe(db_path: str, table_name: str, limit: int = 50000) -> pd.DataFrame:
    """Safely extract a validated table from a read-only SQLite file (blocks SQL injection)."""
    p = Path(db_path)
    if not p.exists():
        raise FileNotFoundError("SQLite database file not found.")
    conn = sqlite3.connect(f"file:{p}?mode=ro", uri=True)
    try:
        tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
        if table_name not in tables:
            raise ValueError(f"Table '{table_name}' not found. Available: {', '.join(tables[:10])}")
        safe_ident = table_name.replace('"', '""')
        return pd.read_sql_query(f'SELECT * FROM "{safe_ident}" LIMIT {int(limit)}', conn)
    finally:
        conn.close()
