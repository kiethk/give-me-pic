import socket
import time
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.models import IngestionBlock, IngestionResult
from app.security import build_crop_object_key, download_to_path, validate_download_url


def test_startup_fails_closed_in_prod_without_secret() -> None:
    with pytest.raises(ValueError):
        Settings(_env_file=None, env="production", ingestion_service_secret="")


def test_allowed_hosts_derives_from_storage_endpoint_when_unset() -> None:
    derived_settings = Settings(
        _env_file=None,
        env="dev",
        storage_allowed_hosts="",
        storage_endpoint="https://proj.storage.supabase.co/storage/v1/s3",
        storage_public_endpoint="http://localhost:9000/bucket",
    )
    assert derived_settings.allowed_hosts_set == {
        "proj.storage.supabase.co",
        "localhost",
        "localhost:9000",
    }

    assert (
        validate_download_url(
            "https://proj.storage.supabase.co/storage/v1/object/sign/bucket/a.pdf",
            derived_settings.allowed_hosts_set,
            allow_http_local=False,
        )
        == "https://proj.storage.supabase.co/storage/v1/object/sign/bucket/a.pdf"
    )
    with pytest.raises(ValueError):
        validate_download_url(
            "https://evil.example.com/a.pdf",
            derived_settings.allowed_hosts_set,
            allow_http_local=False,
        )

    # Empty when neither STORAGE_ALLOWED_HOSTS nor STORAGE_ENDPOINT is set (fail closed)
    empty_settings = Settings(_env_file=None, env="dev")
    assert empty_settings.allowed_hosts_set == set()
    with pytest.raises(ValueError):
        validate_download_url(
            "https://proj.storage.supabase.co/a.pdf",
            empty_settings.allowed_hosts_set,
            allow_http_local=False,
        )

    # Explicit STORAGE_ALLOWED_HOSTS takes precedence
    explicit_settings = Settings(
        _env_file=None,
        env="dev",
        storage_allowed_hosts="cdn.example.com",
        storage_endpoint="https://proj.storage.supabase.co/storage/v1/s3",
    )
    assert explicit_settings.allowed_hosts_set == {"cdn.example.com"}


def test_allowed_hosts_ignores_angle_bracket_placeholder_and_derives_from_endpoint() -> None:
    placeholder_only = Settings(
        _env_file=None,
        storage_allowed_hosts="<host-trong-STORAGE_ENDPOINT>",
        storage_endpoint="https://proj.storage.supabase.co/storage/v1/s3",
    )
    assert placeholder_only.allowed_hosts_set == {"proj.storage.supabase.co"}

    mixed = Settings(
        _env_file=None,
        storage_allowed_hosts="<placeholder>, cdn.example.com",
        storage_endpoint="https://proj.storage.supabase.co/storage/v1/s3",
    )
    assert mixed.allowed_hosts_set == {"cdn.example.com"}


def test_env_files_load_repo_root_overridden_by_service_and_process_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    repo_env = tmp_path / "repo.env"
    service_env = tmp_path / "service.env"
    repo_env.write_text(
        "STORAGE_ENDPOINT=https://root.storage.supabase.co/storage/v1/s3\n"
        "STORAGE_BUCKET=root-bucket\n"
        "GEMINI_API_KEY=root-key\n",
        encoding="utf-8",
    )
    service_env.write_text(
        "STORAGE_BUCKET=service-bucket\n"
        "GEMINI_API_KEY=service-key\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("GEMINI_API_KEY", "process-key")

    loaded = Settings(_env_file=(repo_env, service_env))
    assert loaded.storage_endpoint == "https://root.storage.supabase.co/storage/v1/s3"
    assert loaded.storage_bucket == "service-bucket"
    assert loaded.gemini_api_key == "process-key"
    assert loaded.allowed_hosts_set == {"root.storage.supabase.co"}


def test_jobs_endpoint_rejects_missing_or_wrong_secret() -> None:
    settings = Settings(
        _env_file=None,
        env="production",
        ingestion_service_secret="super-secret-value",
        storage_allowed_hosts="s3.example.com",
    )
    app = create_app(settings=settings)
    client = TestClient(app)

    payload = {
        "mediaId": str(uuid4()),
        "userId": str(uuid4()),
        "sourceType": "pdf",
        "fileName": "lecture.pdf",
        "downloadUrl": "https://s3.example.com/bucket/lecture.pdf",
        "maxPages": 30,
        "maxWords": 15000,
    }

    assert client.post("/v1/jobs", json=payload).status_code == 401
    assert (
        client.post(
            "/v1/jobs",
            json=payload,
            headers={"X-Ingestion-Secret": "wrong-secret"},
        ).status_code
        == 401
    )
    assert client.get(f"/v1/jobs/{uuid4()}").status_code == 401


def test_ssrf_blocks_metadata_private_ip_and_unlisted_host(monkeypatch: pytest.MonkeyPatch) -> None:
    with pytest.raises(ValueError):
        validate_download_url(
            "http://169.254.169.254/latest/meta-data/",
            {"s3.example.com"},
            False,
        )

    with pytest.raises(ValueError):
        validate_download_url(
            "https://evil.com/a.pdf",
            {"s3.example.com"},
            False,
        )

    with pytest.raises(ValueError):
        validate_download_url(
            "http://s3.example.com/a.pdf",
            {"s3.example.com"},
            False,
        )

    with pytest.raises(ValueError):
        validate_download_url(
            "https://127.0.0.1/a.pdf",
            {"127.0.0.1"},
            False,
        )

    # Simulate DNS rebinding of an allowlisted host to a private IP
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, *args, **kwargs: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("10.0.0.5", port or 443))
        ],
    )
    with pytest.raises(ValueError):
        validate_download_url(
            "https://s3.example.com/bucket/key",
            {"s3.example.com"},
            False,
        )

    # Valid public resolution succeeds
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, *args, **kwargs: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.215.14", port or 443))
        ],
    )
    validated = validate_download_url(
        "https://s3.example.com/bucket/key",
        {"s3.example.com"},
        False,
    )
    assert validated == "https://s3.example.com/bucket/key"


def test_post_jobs_rejects_ssrf_and_redirects_before_network_fetch(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settings = Settings(
        _env_file=None,
        env="production",
        ingestion_service_secret="test-secret",
        storage_allowed_hosts="s3.example.com",
    )
    app = create_app(settings=settings)
    client = TestClient(app)

    resp = client.post(
        "/v1/jobs",
        headers={"X-Ingestion-Secret": "test-secret"},
        json={
            "mediaId": str(uuid4()),
            "userId": str(uuid4()),
            "sourceType": "pdf",
            "fileName": "evil.pdf",
            "downloadUrl": "http://169.254.169.254/latest/meta-data/",
            "maxPages": 30,
            "maxWords": 15000,
        },
    )
    assert resp.status_code == 400

    # Verify redirect rejection in download_to_path
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, *args, **kwargs: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.215.14", port or 443))
        ],
    )
    transport = httpx.MockTransport(
        lambda request: httpx.Response(302, headers={"Location": "http://169.254.169.254/"})
    )
    with pytest.raises(ValueError, match="redirect"):
        download_to_path(
            "https://s3.example.com/bucket/key.pdf",
            tmp_path / "out.pdf",
            {"s3.example.com"},
            False,
            transport=transport,
        )


def test_crop_key_enforces_uuid_prefix() -> None:
    uid = uuid4()
    mid = uuid4()
    key = build_crop_object_key(uid, mid, 2, 5)
    assert key == f"users/{uid}/crops/{mid}/2_5.png"

    with pytest.raises(ValueError):
        build_crop_object_key(uid, mid, -1, 0)

    with pytest.raises(ValueError):
        build_crop_object_key(uid, mid, 1, -2)

    with pytest.raises(ValueError):
        build_crop_object_key(uid, mid, 0, 0)


def test_submit_and_poll_job_lifecycle(monkeypatch: pytest.MonkeyPatch) -> None:
    uid = uuid4()
    mid = uuid4()

    class StubPipeline:
        models_loaded = True

        def process(self, file_path: Path, source_type: str, user_id, media_id, max_pages: int, max_words: int, progress_cb=None):
            assert file_path.exists()
            return IngestionResult(
                engine="hybrid-yolo-v1",
                totalPageCount=2,
                processedPageCount=2,
                truncated=False,
                partialWarning=None,
                averageConfidence=0.95,
                fullMarkdown="# Slide 1\nHello",
                blocks=[
                    IngestionBlock(
                        pageNumber=1,
                        blockIndex=0,
                        blockType="title",
                        bbox=[0.1, 0.1, 0.9, 0.2],
                        contentMarkdown="# Slide 1",
                        ocrEngine="paddleocr",
                        confidence=0.95,
                        croppedStoragePath=None,
                    )
                ],
            )

    seen_temp_dirs: list[Path] = []

    def fake_download(url: str, dest_path: Path, allowed_hosts: set[str], allow_http_local: bool, **kwargs) -> int:
        seen_temp_dirs.append(dest_path.parent)
        dest_path.write_bytes(b"%PDF-1.7\n")
        return 9

    monkeypatch.setattr("app.jobs.download_to_path", fake_download)
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, *args, **kwargs: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.215.14", port or 443))
        ],
    )

    settings = Settings(
        _env_file=None,
        env="production",
        ingestion_service_secret="test-secret",
        storage_allowed_hosts="s3.example.com",
    )
    app = create_app(settings=settings, pipeline=StubPipeline())
    client = TestClient(app)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "modelsLoaded": True}

    post_resp = client.post(
        "/v1/jobs",
        headers={"X-Ingestion-Secret": "test-secret"},
        json={
            "mediaId": str(mid),
            "userId": str(uid),
            "sourceType": "pdf",
            "fileName": "slides.pdf",
            "downloadUrl": "https://s3.example.com/bucket/slides.pdf",
            "maxPages": 30,
            "maxWords": 15000,
        },
    )
    assert post_resp.status_code == 202
    job_id = post_resp.json()["jobId"]

    final_payload = None
    for _ in range(50):
        poll = client.get(
            f"/v1/jobs/{job_id}",
            headers={"X-Ingestion-Secret": "test-secret"},
        )
        assert poll.status_code == 200
        body = poll.json()
        if body["status"] in ("completed", "failed"):
            final_payload = body
            break
        time.sleep(0.02)

    assert final_payload is not None
    assert final_payload["status"] == "completed"
    assert final_payload["result"]["fullMarkdown"] == "# Slide 1\nHello"
    assert len(seen_temp_dirs) == 1
    assert not seen_temp_dirs[0].exists()


def test_failed_job_sanitizes_error_and_cleans_temp_dir(monkeypatch: pytest.MonkeyPatch) -> None:
    class FailingPipeline:
        models_loaded = False

        def process(self, *args, **kwargs):
            raise RuntimeError("Internal S3 secret s3://private-bucket/token-xyz traceback")

    seen_temp_dirs: list[Path] = []

    def fake_download(url: str, dest_path: Path, allowed_hosts: set[str], allow_http_local: bool, **kwargs) -> int:
        seen_temp_dirs.append(dest_path.parent)
        dest_path.write_bytes(b"%PDF-1.7\n")
        return 9

    monkeypatch.setattr("app.jobs.download_to_path", fake_download)
    monkeypatch.setattr(
        socket,
        "getaddrinfo",
        lambda host, port, *args, **kwargs: [
            (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("93.184.215.14", port or 443))
        ],
    )

    settings = Settings(
        _env_file=None,
        env="production",
        ingestion_service_secret="test-secret",
        storage_allowed_hosts="s3.example.com",
    )
    app = create_app(settings=settings, pipeline=FailingPipeline())
    client = TestClient(app)

    post_resp = client.post(
        "/v1/jobs",
        headers={"X-Ingestion-Secret": "test-secret"},
        json={
            "mediaId": str(uuid4()),
            "userId": str(uuid4()),
            "sourceType": "pdf",
            "fileName": "broken.pdf",
            "downloadUrl": "https://s3.example.com/bucket/broken.pdf",
            "maxPages": 30,
            "maxWords": 15000,
        },
    )
    assert post_resp.status_code == 202
    job_id = post_resp.json()["jobId"]

    final_payload = None
    for _ in range(50):
        poll = client.get(
            f"/v1/jobs/{job_id}",
            headers={"X-Ingestion-Secret": "test-secret"},
        )
        body = poll.json()
        if body["status"] in ("completed", "failed"):
            final_payload = body
            break
        time.sleep(0.02)

    assert final_payload is not None
    assert final_payload["status"] == "failed"
    assert final_payload["error"] == "Document processing failed"
    assert "private-bucket" not in final_payload["error"]
    assert "token-xyz" not in final_payload["error"]
    assert len(seen_temp_dirs) == 1
    assert not seen_temp_dirs[0].exists()


def test_crop_uploader_rejects_invalid_keys_and_non_png() -> None:
    from unittest.mock import MagicMock
    from app.s3_client import CropUploader

    s3_mock = MagicMock()
    uploader = CropUploader(
        settings=Settings(_env_file=None, env="dev", storage_bucket="test-bucket"),
        client=s3_mock,
    )
    uid = uuid4()
    mid = uuid4()
    valid_key = build_crop_object_key(uid, mid, 1, 0)
    png_bytes = b"\x89PNG\r\n\x1a\npayload"

    assert uploader.upload_png(valid_key, png_bytes) == valid_key
    s3_mock.put_object.assert_called_once()

    with pytest.raises(ValueError):
        uploader.upload_png("users/../other/crops/1_0.png", png_bytes)

    with pytest.raises(ValueError):
        uploader.upload_png(valid_key, b"<html>not png</html>")

