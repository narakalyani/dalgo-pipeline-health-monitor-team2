from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from ddpui.pipeline_health.checks import evaluate_pipeline_health
from ddpui.pipeline_health.constants import (
    PipelineErrorStatus,
    PipelineErrorType,
    PipelineRunStatus,
)
from ddpui.pipeline_health.models import (
    PipelineCheckResult,
    PipelineError,
    PipelineHealthAlert,
    PipelineRecord,
    PipelineRun,
)


@transaction.atomic
def assign_error_to_user(error, orguser):
    if error.org_id != orguser.org_id:
        raise ValueError("The error and assignee must belong to the same organisation.")
    if error.status == PipelineErrorStatus.RESOLVED:
        raise ValueError("A resolved issue cannot be assigned.")
    error.assigned_to = orguser
    error.status = PipelineErrorStatus.IN_PROGRESS
    error.resolved_at = None
    error.save(update_fields=("assigned_to", "status", "resolved_at", "updated_at"))
    return error


@transaction.atomic
def acknowledge_alert(alert, orguser, now=None):
    if alert.error.org_id != orguser.org_id:
        raise ValueError("The alert and acknowledging user must belong to the same organisation.")
    alert = PipelineHealthAlert.objects.select_for_update().get(pk=alert.pk)
    if alert.error.org_id != orguser.org_id:
        raise ValueError("The alert and acknowledging user must belong to the same organisation.")
    now = now or timezone.now()
    alert.status = PipelineHealthAlert.Status.ACKNOWLEDGED
    alert.acknowledged_by = orguser
    alert.acknowledged_at = now
    alert.save(
        update_fields=("status", "acknowledged_by", "acknowledged_at", "updated_at")
    )
    return alert


@transaction.atomic
def rerun_sample_pipeline(error, now=None):
    """Create one repeatable sample run; resolve only after its checks pass."""
    if not error.pipeline.is_demo:
        raise ValueError("Run again is available only for synthetic demonstration pipelines.")

    now = now or timezone.now()
    pipeline = error.pipeline
    previous = (
        pipeline.runs.filter(status__in=(PipelineRunStatus.SUCCEEDED, PipelineRunStatus.PARTIAL))
        .order_by("-scheduled_for")
        .first()
    )
    rows = previous.records_processed if previous and previous.records_processed else 100
    started_at = now
    finished_at = now + timedelta(seconds=1)
    run, _ = PipelineRun.objects.update_or_create(
        pipeline=pipeline,
        idempotency_key=f"manual-error-{error.pk}",
        defaults={
            "scheduled_for": now,
            "started_at": started_at,
            "finished_at": finished_at,
            "duration_seconds": 1,
            "status": PipelineRunStatus.SUCCEEDED,
            "records_processed": rows,
            "records_inserted": int(rows * 0.8),
            "records_updated": rows - int(rows * 0.8),
            "records_rejected": 0,
            "error_count": 0,
            "warning_count": 0,
            "quality_score": 100,
            "retry_count": 0,
            "failure_reason": "",
            "failed_step": "",
            "is_manual": True,
        },
    )
    for record_index in range(8):
        payload = {
            field: f"sample-{error.pk}-{record_index}"
            for field in pipeline.required_fields
        }
        PipelineRecord.objects.update_or_create(
            run=run,
            record_id=f"rerun-{error.pk}-{record_index:03d}",
            defaults={
                "source_record_id": f"rerun-{error.pk}-{record_index:03d}",
                "payload": payload,
                "recorded_at": finished_at,
            },
        )

    evaluate_pipeline_health(org_id=error.org_id, now=now)
    run.refresh_from_db()
    failed_run_checks = PipelineCheckResult.objects.filter(run=run, passed=False).exists()
    latest_freshness_check = (
        PipelineCheckResult.objects.filter(
            pipeline=pipeline,
            check_type=PipelineErrorType.FRESHNESS,
            evaluated_at=now,
        )
        .order_by("-id")
        .first()
    )
    checks_passed = (
        run.status == PipelineRunStatus.SUCCEEDED
        and not failed_run_checks
        and latest_freshness_check is not None
        and latest_freshness_check.passed
    )
    if checks_passed:
        error.status = PipelineErrorStatus.RESOLVED
        error.resolved_at = now
        error.save(update_fields=("status", "resolved_at", "updated_at"))

    return {"run": run, "resolved": checks_passed}
