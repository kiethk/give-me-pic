from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_SERVICE_ROOT = Path(__file__).resolve().parents[1]
_REPO_ROOT = _SERVICE_ROOT.parent


class Settings(BaseSettings):
    """Runtime configuration for the Python ingestion microservice."""

    model_config = SettingsConfigDict(
        env_file=(_REPO_ROOT / ".env", _SERVICE_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        populate_by_name=True,
    )

    env: str = Field(default="dev", alias="ENV")
    ingestion_service_secret: str = Field(default="", alias="INGESTION_SERVICE_SECRET")
    storage_allowed_hosts: str = Field(default="", alias="STORAGE_ALLOWED_HOSTS")

    storage_endpoint: str = Field(default="", alias="STORAGE_ENDPOINT")
    storage_public_endpoint: str = Field(default="", alias="STORAGE_PUBLIC_ENDPOINT")
    storage_region: str = Field(default="ap-southeast-1", alias="STORAGE_REGION")
    storage_bucket: str = Field(default="", alias="STORAGE_BUCKET")
    storage_access_key: str = Field(default="", alias="STORAGE_ACCESS_KEY")
    storage_secret_key: str = Field(default="", alias="STORAGE_SECRET_KEY")

    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_api_base_url: str = Field(
        default="https://generativelanguage.googleapis.com/v1beta",
        alias="GEMINI_API_BASE_URL",
    )
    gemini_proxy_secret: str = Field(default="", alias="GEMINI_PROXY_SECRET")
    ocr_model: str = Field(default="gemini-3.1-flash-lite", alias="OCR_MODEL")
    max_vision_calls_per_doc: int = Field(default=30, alias="MAX_VISION_CALLS_PER_DOC")

    enable_local_ocr: bool = Field(default=True, alias="ENABLE_LOCAL_OCR")
    yolo_model_path: str = Field(default="", alias="YOLO_MODEL_PATH")
    job_ttl_seconds: int = Field(default=1800, alias="JOB_TTL_SECONDS")
    job_timeout_seconds: int = Field(default=600, alias="JOB_TIMEOUT_SECONDS")
    max_workers: int = Field(default=4, alias="INGESTION_MAX_WORKERS")
    max_download_bytes: int = Field(default=30 * 1024 * 1024, alias="MAX_DOWNLOAD_BYTES")

    @model_validator(mode="after")
    def validate_fail_closed_secret(self) -> Settings:
        if self.env.strip().lower() != "dev":
            if not self.ingestion_service_secret.strip():
                raise ValueError("INGESTION_SERVICE_SECRET must be set when ENV != 'dev'")
            for raw_host in self.storage_allowed_hosts.split(","):
                host = raw_host.strip()
                if not host or (host.startswith("<") and host.endswith(">")):
                    continue
                if "://" in host or "/" in host:
                    raise ValueError(
                        f"STORAGE_ALLOWED_HOSTS entries must be hostnames (optionally with :port), not URLs: {host}"
                    )
            if not self.allowed_hosts_set:
                raise ValueError(
                    "STORAGE_ALLOWED_HOSTS or STORAGE_ENDPOINT/STORAGE_PUBLIC_ENDPOINT must be set when ENV != 'dev'"
                )
            if (
                not self.enable_local_ocr
                and not self.gemini_api_key.strip()
                and not self.gemini_proxy_secret.strip()
            ):
                raise ValueError(
                    "GEMINI_API_KEY or GEMINI_PROXY_SECRET must be set when ENABLE_LOCAL_OCR=false in non-dev ENV"
                )
        return self

    @property
    def is_dev(self) -> bool:
        return self.env.strip().lower() == "dev"

    @property
    def allowed_hosts_set(self) -> set[str]:
        explicit = {
            host.strip().lower()
            for host in self.storage_allowed_hosts.split(",")
            if host.strip()
            and not (host.strip().startswith("<") and host.strip().endswith(">"))
        }
        if explicit:
            return explicit

        derived: set[str] = set()
        for raw_url in (self.storage_endpoint, self.storage_public_endpoint):
            candidate = raw_url.strip()
            if not candidate:
                continue
            parsed = urlsplit(candidate)
            hostname = (parsed.hostname or "").strip().lower()
            if not hostname:
                continue
            derived.add(hostname)
            if parsed.port is not None:
                derived.add(f"{hostname}:{parsed.port}")
        return derived


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
