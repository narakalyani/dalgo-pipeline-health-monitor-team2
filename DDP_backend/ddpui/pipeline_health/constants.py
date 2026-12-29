from django.db import models


class PipelineRunStatus(models.TextChoices):
    SUCCEEDED = "succeeded", "Succeeded"
    FAILED = "failed", "Failed"
    PARTIAL = "partial", "Partially successful"
    RUNNING = "running", "Running"
    DELAYED = "delayed", "Delayed"
    NOT_STARTED = "not_started", "Not started"
    RETRIED = "retried", "Retried successfully"


class PipelineErrorType(models.TextChoices):
    TECHNICAL = "technical", "Technical failure"
    NOT_STARTED = "not_started", "Run not started"
    FRESHNESS = "freshness", "Data is stale"
    ROW_COUNT = "row_count", "Low row count"
    MISSING_VALUES = "missing_values", "Required values missing"
    DUPLICATE_RECORDS = "duplicate_records", "Duplicate records"


class PipelineErrorStatus(models.TextChoices):
    OPEN = "open", "Open"
    IN_PROGRESS = "in_progress", "In progress"
    RESOLVED = "resolved", "Resolved"


class PipelineErrorSeverity(models.TextChoices):
    CRITICAL = "critical", "Critical"
    HIGH = "high", "High"
    MEDIUM = "medium", "Medium"
    LOW = "low", "Low"
