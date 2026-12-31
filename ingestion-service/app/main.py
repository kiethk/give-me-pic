from __future__ import annotations

import logging
import re
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4

from fastapi import Depends, FastAPI, HTTPException, Request, status

from app.config import Settings, get_settings
from app.jobs import JobManager, PipelineRunner
from app.models import (
    CreateJobRequest,
    CreateJobResponse,
    HealthResponse,
    JobStatusResponse,
)
from app.security import verify_ingestion_secret

if not logging.getLogger().handlers:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )

logger = logging.getLogger(__name__)
REQUEST_ID_HEADER = "X-Request-Id"
_SAFE_REQUEST_ID_RE = re.compile(r"[A-Za-z0-9_-]{1,64}")


class _LazyPipeline:
    """Defers importing heavy ML/vision modules until needed."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._instance: PipelineRunner | None = None

    def _get_instance(self) -> PipelineRunner:
        if self._instance is None:
            from app.vision.pipeline import IngestionPipeline

            self._instance = IngestionPipeline(settings=self._settings)
        return self._instance

    @property
    def models_loaded(self) -> bool:
        # O(1) readiness signal — never eagerly import heavy ML runtimes during /health
        if self._instance is not None:
            return bool(self._instance.models_loaded)
        yolo_path = self._settings.yolo_model_path.strip()
        yolo_ready = bool(yolo_path and Path(yolo_path).is_file())
        gemini_ready = bool(
            self._settings.gemini_api_key.strip() or self._settings.gemini_proxy_secret.strip()
        )
        return yolo_ready or gemini_ready

    def process(self, *args, **kwargs):
        return self._get_instance().process(*args, **kwargs)


def create_app(
    settings: Settings | None = None,
    pipeline: PipelineRunner | None = None,
) -> FastAPI:
    resolved_settings = settings or get_settings()
    active_pipeline: PipelineRunner = pipeline or _LazyPipeline(resolved_settings)
    job_manager = JobManager(settings=resolved_settings, pipeline=active_pipeline)

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        try:
            yield
        finally:
            application.state.job_manager.shutdown()

    application = FastAPI(
        title="Give Me Pic Ingestion Service",
        version="1.0.0",
        lifespan=lifespan,
    )

    application.dependency_overrides[get_settings] = lambda: resolved_settings
    application.state.settings = resolved_settings
    application.state.pipeline = active_pipeline
    application.state.job_manager = job_manager

    @application.middleware("http")
    async def request_id_middleware(request: Request, call_next):
        raw_id = request.headers.get(REQUEST_ID_HEADER, "")
        request_id = raw_id if _SAFE_REQUEST_ID_RE.fullmatch(raw_id) else str(uuid4())
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers[REQUEST_ID_HEADER] = request_id
        return response

    @application.get("/health", response_model=HealthResponse)
    def health(request: Request) -> HealthResponse:
        pipe: PipelineRunner = request.app.state.pipeline
        return HealthResponse(status="ok", modelsLoaded=bool(getattr(pipe, "models_loaded", False)))

    @application.post(
        "/v1/jobs",
        response_model=CreateJobResponse,
        status_code=status.HTTP_202_ACCEPTED,
        dependencies=[Depends(verify_ingestion_secret)],
    )
    def create_job(body: CreateJobRequest, request: Request) -> CreateJobResponse:
        manager: JobManager = request.app.state.job_manager
        try:
            job_id = manager.submit(body, request_id=getattr(request.state, "request_id", None))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(exc),
            ) from exc
        return CreateJobResponse(jobId=job_id)

    @application.get(
        "/v1/jobs/{job_id}",
        response_model=JobStatusResponse,
        dependencies=[Depends(verify_ingestion_secret)],
    )
    def get_job(job_id: str, request: Request) -> JobStatusResponse:
        manager: JobManager = request.app.state.job_manager
        job = manager.get_status(job_id)
        if job is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Job not found",
            )
        return job

    if resolved_settings.is_dev:
        from app.dev_inspect import DevInspectResponse, inspect_bytes

        @application.post("/v1/dev/inspect", response_model=DevInspectResponse)
        async def dev_inspect(
            request: Request,
            fileName: str = "upload.jpg",
            maxDimension: int = 1600,
            sharpenMode: str = "auto",
            mediaResolution: str = "MEDIA_RESOLUTION_HIGH",
            maxPages: int = 20,
        ) -> DevInspectResponse:
            raw_bytes = await request.body()
            try:
                return inspect_bytes(
                    raw_bytes=raw_bytes,
                    file_name=fileName,
                    pipeline=request.app.state.pipeline,
                    settings=request.app.state.settings,
                    max_dimension=maxDimension,
                    sharpen_mode=sharpenMode,
                    media_resolution=mediaResolution,
                    max_pages=maxPages,
                )
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=str(exc),
                ) from exc

    return application


app = create_app()
