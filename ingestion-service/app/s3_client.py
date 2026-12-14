from __future__ import annotations

import logging
from typing import Any

import boto3
from botocore.config import Config

from app.config import Settings
from app.security import validate_crop_object_key

logger = logging.getLogger(__name__)

PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class CropUploader:
    """Uploads cropped figure PNGs directly to S3-compatible object storage."""

    def __init__(self, settings: Settings, client: Any | None = None) -> None:
        self._bucket = settings.storage_bucket.strip()
        self._client = client
        self._settings = settings

    @property
    def is_configured(self) -> bool:
        if self._client is not None:
            return True
        return bool(
            self._bucket
            and self._settings.storage_access_key.strip()
            and self._settings.storage_secret_key.strip()
        )

    def _get_client(self) -> Any:
        if self._client is not None:
            return self._client
        if not self.is_configured:
            raise RuntimeError("Object storage credentials are not configured for crop uploads")

        kwargs: dict[str, Any] = {
            "service_name": "s3",
            "region_name": self._settings.storage_region or "us-east-1",
            "aws_access_key_id": self._settings.storage_access_key,
            "aws_secret_access_key": self._settings.storage_secret_key,
            "config": Config(s3={"addressing_style": "path"}),
        }
        endpoint = self._settings.storage_endpoint.strip()
        if endpoint:
            kwargs["endpoint_url"] = endpoint

        self._client = boto3.client(**kwargs)
        return self._client

    def upload_png(self, object_key: str, png_bytes: bytes) -> str:
        validated_key = validate_crop_object_key(object_key)
        if not png_bytes.startswith(PNG_MAGIC):
            raise ValueError("Crop payload is not a valid PNG image")

        client = self._get_client()
        client.put_object(
            Bucket=self._bucket,
            Key=validated_key,
            Body=png_bytes,
            ContentType="image/png",
        )
        return validated_key
