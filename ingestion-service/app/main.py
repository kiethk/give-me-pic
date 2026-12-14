from __future__ import annotations

import logging
from contextlib import asynccontextmanager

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

logger = logging.getLogger(__name__)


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
        try:
            return self._get_instance().models_loaded
        except Exception:
            return False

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
            job_id = manager.submit(body)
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

    return application


app = create_app()
