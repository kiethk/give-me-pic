from __future__ import annotations

import logging
import shutil
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol
from uuid import UUID, uuid4

from app.config import Settings
from app.models import (
    CreateJobRequest,
    IngestionResult,
    JobProgress,
    JobStatus,
    JobStatusResponse,
)
from app.security import download_to_path, validate_download_url

logger = logging.getLogger(__name__)


class PipelineRunner(Protocol):
    models_loaded: bool

    def process(
        self,
        file_path: Path,
        source_type: str,
        user_id: UUID,
        media_id: UUID,
        max_pages: int,
        max_words: int,
        progress_cb=None,
    ) -> IngestionResult:
        ...


def sanitize_error_message(exc: Exception) -> str:
    """Return a user-safe error summary without leaking URLs, stack traces, or buckets."""
    if isinstance(exc, TimeoutError):
        return "Document processing timed out"
    if isinstance(exc, ValueError):
        msg = str(exc).lower()
        if "zip" in msg or "archive" in msg or "entries" in msg or "ratio" in msg or "uncompressed" in msg:
            return "Document archive failed safety validation"
        if "xml" in msg or "entity" in msg:
            return "Document XML failed safety validation"
        if "redirect" in msg or "host" in msg or "ip" in msg or "https" in msg or "resolve" in msg:
            return "Download URL rejected by security policy"
        if "size" in msg or "bytes" in msg:
            return "Downloaded file exceeds allowed size limit"
        if "pdf" in msg or "image" in msg or "docx" in msg or "pptx" in msg:
            return "Unsupported or corrupted document format"
        return "Invalid ingestion request"
    return "Document processing failed"


@dataclass
class _JobRecord:
    job_id: str
    request_id: str | None = None
    status: JobStatus = "queued"
    processed_pages: int = 0
    total_pages: int = 0
    result: IngestionResult | None = None
    error: str | None = None
    created_at: float = field(default_factory=time.monotonic)
    finished_at: float | None = None


class JobManager:
    """Bounded ThreadPoolExecutor job runner with isolated temp directories and TTL eviction."""

    def __init__(self, settings: Settings, pipeline: PipelineRunner) -> None:
        self._settings = settings
        self._pipeline = pipeline
        self._executor = ThreadPoolExecutor(
            max_workers=max(1, settings.max_workers),
            thread_name_prefix="ingest-worker",
        )
        self._lock = threading.Lock()
        self._jobs: dict[str, _JobRecord] = {}

    def submit(self, request: CreateJobRequest, request_id: str | None = None) -> str:
        # Validate SSRF rules synchronously before enqueueing any background work
        validate_download_url(
            request.downloadUrl,
            self._settings.allowed_hosts_set,
            allow_http_local=self._settings.is_dev,
        )
        if request.cropUploadPrefix is not None:
            expected_prefix = f"users/{request.userId}/crops/{request.mediaId}/"
            if request.cropUploadPrefix != expected_prefix:
                raise ValueError("cropUploadPrefix does not match userId/mediaId")

        job_id = str(uuid4())
        record = _JobRecord(job_id=job_id, request_id=request_id)

        with self._lock:
            self._evict_expired_locked()
            self._jobs[job_id] = record

        self._executor.submit(self._run_job, job_id, request, request_id)
        return job_id

    def get_status(self, job_id: str) -> JobStatusResponse | None:
        with self._lock:
            self._evict_expired_locked()
            record = self._jobs.get(job_id)
            if record is None:
                return None
            return JobStatusResponse(
                jobId=record.job_id,
                status=record.status,
                processedPages=record.processed_pages,
                totalPages=record.total_pages,
                progress=JobProgress(
                    processedPages=record.processed_pages,
                    totalPages=record.total_pages,
                ),
                result=record.result,
                error=record.error,
            )

    def shutdown(self) -> None:
        self._executor.shutdown(wait=False, cancel_futures=True)

    def _evict_expired_locked(self) -> None:
        ttl = self._settings.job_ttl_seconds
        if ttl <= 0:
            return
        now = time.monotonic()
        expired = [
            jid
            for jid, rec in self._jobs.items()
            if rec.finished_at is not None and (now - rec.finished_at) > ttl
        ]
        for jid in expired:
            self._jobs.pop(jid, None)

    def _update_progress(self, job_id: str, processed_pages: int, total_pages: int) -> None:
        with self._lock:
            rec = self._jobs.get(job_id)
            if rec is not None:
                rec.processed_pages = processed_pages
                rec.total_pages = total_pages

    def _run_job(self, job_id: str, request: CreateJobRequest, request_id: str | None = None) -> None:
        req_tag = request_id or "-"
        logger.info("[req=%s] Ingestion job %s started for media %s (%s)", req_tag, job_id, request.mediaId, request.sourceType)
        with self._lock:
            rec = self._jobs.get(job_id)
            if rec is not None:
                rec.status = "running"

        tmp_dir = Path(tempfile.mkdtemp(prefix=f"ingest_{job_id}_"))
        try:
            safe_name = Path(request.fileName).name or f"input.{request.sourceType}"
            dest_path = tmp_dir / safe_name

            download_to_path(
                url=request.downloadUrl,
                dest_path=dest_path,
                allowed_hosts=self._settings.allowed_hosts_set,
                allow_http_local=self._settings.is_dev,
                max_bytes=self._settings.max_download_bytes,
            )

            deadline = time.monotonic() + self._settings.job_timeout_seconds

            def on_progress(processed: int, total: int) -> None:
                if time.monotonic() > deadline:
                    raise TimeoutError("Ingestion job exceeded deadline")
                self._update_progress(job_id, processed, total)

            result = self._pipeline.process(
                file_path=dest_path,
                source_type=request.sourceType,
                user_id=request.userId,
                media_id=request.mediaId,
                max_pages=request.maxPages,
                max_words=request.maxWords,
                progress_cb=on_progress,
            )

            with self._lock:
                rec = self._jobs.get(job_id)
                if rec is not None:
                    rec.status = "completed"
                    rec.processed_pages = result.processedPageCount
                    rec.total_pages = result.totalPageCount
                    rec.result = result
                    rec.finished_at = time.monotonic()
            logger.info(
                "[req=%s] Ingestion job %s completed (%d/%d pages)",
                req_tag,
                job_id,
                result.processedPageCount,
                result.totalPageCount,
            )
        except Exception as exc:
            logger.exception("[req=%s] Ingestion job %s failed for media %s", req_tag, job_id, request.mediaId)
            safe_err = sanitize_error_message(exc)
            with self._lock:
                rec = self._jobs.get(job_id)
                if rec is not None:
                    rec.status = "failed"
                    rec.error = safe_err
                    rec.finished_at = time.monotonic()
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)
