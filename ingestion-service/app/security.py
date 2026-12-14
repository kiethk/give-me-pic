from __future__ import annotations

import hmac
import ipaddress
import re
import socket
from pathlib import Path
from urllib.parse import urlsplit
from uuid import UUID

import httpx
from fastapi import Depends, Header, HTTPException, status

from app.config import Settings, get_settings

CROP_KEY_PATTERN = re.compile(
    r"^users/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"
    r"/crops/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"
    r"/(\d+)_(\d+)\.png$"
)


def verify_ingestion_secret(
    x_ingestion_secret: str | None = Header(default=None, alias="X-Ingestion-Secret"),
    settings: Settings = Depends(get_settings),
) -> None:
    """Verify X-Ingestion-Secret with constant-time comparison; fail closed in non-dev."""
    expected = settings.ingestion_service_secret.strip()
    if settings.is_dev and not expected:
        return
    if not expected or not x_ingestion_secret:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized",
        )
    if not hmac.compare_digest(x_ingestion_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unauthorized",
        )


def _check_ip_allowed(ip_str: str, allow_http_local: bool) -> None:
    addr = ipaddress.ip_address(ip_str)
    if addr.is_link_local or addr.is_multicast or addr.is_unspecified:
        raise ValueError("Blocked link-local or non-routable IP address")
    if not allow_http_local and (addr.is_private or addr.is_loopback or addr.is_reserved):
        raise ValueError("Blocked private, loopback, or reserved IP address in non-dev mode")


def _resolve_and_check_dns(hostname: str, port: int, allow_http_local: bool, require_resolution: bool) -> None:
    try:
        ipaddress.ip_address(hostname)
        _check_ip_allowed(hostname, allow_http_local)
        return
    except ValueError as exc:
        # Distinguish between invalid IP literal (normal hostname) and a blocked IP check
        if "Blocked" in str(exc):
            raise

    try:
        infos = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        if require_resolution:
            raise ValueError("Unable to resolve download host") from exc
        return

    if not infos and require_resolution:
        raise ValueError("Download host resolved to no addresses")

    for info in infos:
        sockaddr = info[4]
        if sockaddr:
            _check_ip_allowed(sockaddr[0], allow_http_local)


def validate_download_url(url: str, allowed_hosts: set[str], allow_http_local: bool) -> str:
    """Validate presigned download URL against scheme, allowlist, and SSRF IP rules."""
    parsed = urlsplit(url.strip())
    scheme = parsed.scheme.lower()
    if allow_http_local:
        if scheme not in ("http", "https"):
            raise ValueError("Download URL must use http or https")
    else:
        if scheme != "https":
            raise ValueError("Download URL must use https in non-dev mode")

    if parsed.username or parsed.password:
        raise ValueError("Download URL must not embed credentials")

    hostname = (parsed.hostname or "").strip().lower()
    netloc = parsed.netloc.strip().lower()
    if not hostname:
        raise ValueError("Download URL missing host")

    normalized_allowed = {h.strip().lower() for h in allowed_hosts if h.strip()}
    if not normalized_allowed:
        raise ValueError("STORAGE_ALLOWED_HOSTS is empty")

    if hostname not in normalized_allowed and netloc not in normalized_allowed:
        raise ValueError("Download host is not in STORAGE_ALLOWED_HOSTS")

    port = parsed.port or (443 if scheme == "https" else 80)
    _resolve_and_check_dns(hostname, port, allow_http_local, require_resolution=False)
    return url.strip()


def download_to_path(
    url: str,
    dest_path: Path,
    allowed_hosts: set[str],
    allow_http_local: bool,
    max_bytes: int = 30 * 1024 * 1024,
    timeout_seconds: float = 60.0,
    transport: httpx.BaseTransport | None = None,
) -> int:
    """Download an object with redirects disabled and strict SSRF/size enforcement."""
    validated_url = validate_download_url(url, allowed_hosts, allow_http_local)
    parsed = urlsplit(validated_url)
    port = parsed.port or (443 if parsed.scheme.lower() == "https" else 80)
    _resolve_and_check_dns(
        (parsed.hostname or "").lower(),
        port,
        allow_http_local,
        require_resolution=(transport is None),
    )

    total_written = 0
    with httpx.Client(
        follow_redirects=False,
        timeout=httpx.Timeout(timeout_seconds),
        transport=transport,
    ) as client:
        with client.stream("GET", validated_url) as response:
            if 300 <= response.status_code < 400:
                raise ValueError("HTTP redirects are forbidden for downloadUrl")
            if response.status_code != 200:
                raise ValueError(f"Upstream storage returned status {response.status_code}")

            content_length = response.headers.get("content-length")
            if content_length and int(content_length) > max_bytes:
                raise ValueError("Download exceeds maximum allowed byte size")

            with dest_path.open("wb") as out_file:
                for chunk in response.iter_bytes(chunk_size=65536):
                    total_written += len(chunk)
                    if total_written > max_bytes:
                        raise ValueError("Download exceeds maximum allowed byte size")
                    out_file.write(chunk)

    return total_written


def build_crop_object_key(
    user_id: UUID | str,
    media_id: UUID | str,
    page_number: int,
    block_index: int,
) -> str:
    """Build strict UUID-scoped S3 crop key: users/{userId}/crops/{mediaId}/{page}_{block}.png."""
    uid = UUID(str(user_id))
    mid = UUID(str(media_id))
    if page_number < 1:
        raise ValueError("page_number must be >= 1")
    if block_index < 0:
        raise ValueError("block_index must be >= 0")

    key = f"users/{uid}/crops/{mid}/{page_number}_{block_index}.png"
    if not CROP_KEY_PATTERN.match(key):
        raise ValueError("Generated crop key failed validation")
    return key


def validate_crop_object_key(key: str) -> str:
    if ".." in key or not CROP_KEY_PATTERN.match(key):
        raise ValueError("Invalid crop object key")
    return key
