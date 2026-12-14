from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

SourceType = Literal["image", "pdf", "docx", "pptx"]
BlockType = Literal["title", "text", "table", "equation", "figure", "caption"]
JobStatus = Literal["queued", "running", "completed", "failed"]


class CreateJobRequest(BaseModel):
    mediaId: UUID
    userId: UUID
    sourceType: SourceType
    fileName: str = Field(min_length=1, max_length=255)
    downloadUrl: str = Field(min_length=1, max_length=4096)
    cropUploadPrefix: str | None = Field(default=None, max_length=256)
    maxPages: int = Field(default=30, ge=1, le=500)
    maxWords: int = Field(default=15000, ge=100, le=500000)

    @field_validator("cropUploadPrefix")
    @classmethod
    def validate_crop_prefix(cls, value: str | None) -> str | None:
        if value is not None and ".." in value:
            raise ValueError("Invalid cropUploadPrefix")
        return value


class CreateJobResponse(BaseModel):
    jobId: str


class IngestionBlock(BaseModel):
    pageNumber: int = Field(ge=1)
    blockIndex: int = Field(ge=0)
    blockType: BlockType
    bbox: list[float] = Field(min_length=4, max_length=4)
    contentMarkdown: str
    ocrEngine: str = Field(min_length=1, max_length=30)
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    croppedStoragePath: str | None = None

    @field_validator("bbox")
    @classmethod
    def validate_bbox(cls, coords: list[float]) -> list[float]:
        clamped = [max(0.0, min(1.0, float(v))) for v in coords]
        if clamped[2] < clamped[0]:
            clamped[0], clamped[2] = clamped[2], clamped[0]
        if clamped[3] < clamped[1]:
            clamped[1], clamped[3] = clamped[3], clamped[1]
        return clamped


class IngestionResult(BaseModel):
    engine: str = "hybrid-yolo-v1"
    totalPageCount: int = Field(ge=1)
    processedPageCount: int = Field(ge=0)
    truncated: bool = False
    partialWarning: str | None = None
    averageConfidence: float | None = Field(default=None, ge=0.0, le=1.0)
    fullMarkdown: str
    blocks: list[IngestionBlock]


class JobProgress(BaseModel):
    processedPages: int = 0
    totalPages: int = 0


class JobStatusResponse(BaseModel):
    jobId: str
    status: JobStatus
    processedPages: int = 0
    totalPages: int = 0
    progress: JobProgress | None = None
    result: IngestionResult | None = None
    error: str | None = None


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    modelsLoaded: bool
