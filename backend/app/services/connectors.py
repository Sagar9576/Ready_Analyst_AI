"""Zero-cost Modular Data Connectors (Safe REST JSON API & SQLite Table Extraction)."""
import ipaddress
import socket
from urllib.parse import urlparse
import httpx
import pandas as pd


def _validate_public_http_url(url: str) -> None:
    """Prevent SSRF by allowing only http/https public endpoints."""
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Only valid http:// or https:// URLs are supported.")
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "0.0.0.0", "::1"):
        raise ValueError("Localhost/internal URLs are blocked for security.")
    try:
        ip = ipaddress.ip_address(socket.gethostbyname(host))
        if ip.is_private or ip.is_loopback or ip.is_link_local:
            raise ValueError("Private/internal network addresses are blocked.")
    except socket.gaierror:
        raise ValueError(f"Could not resolve host '{host}'.")


def fetch_rest_json_dataframe(url: str, timeout: float = 12.0) -> pd.DataFrame:
    """Fetch a public JSON REST API endpoint and normalize into a clean DataFrame."""
    _validate_public_http_url(url)
    resp = httpx.get(url, timeout=timeout, follow_redirects=True)
    resp.raise_for_status()
    payload = resp.json()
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
