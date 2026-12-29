from collections import Counter
from datetime import datetime, timedelta

from croniter import croniter
from django.db import transaction
from django.utils import timezone

from ddpui.pipeline_health.constants import (
    PipelineErrorSeverity,
    PipelineErrorStatus,
    PipelineErrorType,
    PipelineRunStatus,
)
from ddpui.pipeline_health.models import (
    MonitoredPipeline,
    PipelineCheckResult,
    PipelineContact,
    PipelineError,
    PipelineHealthAlert,
    PipelineRecord,
    PipelineRun,
)


GOOD_RUN_STATUSES = (
    PipelineRunStatus.SUCCEEDED,
    PipelineRunStatus.PARTIAL,
    PipelineRunStatus.DELAYED,
    PipelineRunStatus.RETRIED,
)
TRANSIENT_FAILURE_MARKERS = ("timeout", "rate limit", "temporarily unavailable", "connection reset")


@transaction.atomic
def evaluate_pipeline_health(org_id=None, now=None):
    """Evaluate active monitors; unique fingerprints make repeated checks idempotent."""
    now = now or timezone.now()
    pipelines = MonitoredPipeline.objects.filter(is_active=True).select_related("org")
    if org_id is not None:
        pipelines = pipelines.filter(org_id=org_id)

    checked = 0
    created = 0
    for pipeline in pipelines.iterator():
        pipeline = MonitoredPipeline.objects.select_for_update().get(pk=pipeline.pk)
        runs = list(
            pipeline.runs.order_by("scheduled_for").prefetch_related("records")
        )
        known_check_keys = set(
            PipelineCheckResult.objects.filter(pipeline=pipeline).values_list(
                "idempotency_key", flat=True
            )
        )
        recent_good_counts = []
        for run in runs:
            checked += 1
            expected_keys = _expected_run_check_keys(
                run, len(recent_good_counts), now
            )
            if expected_keys and not expected_keys.issubset(known_check_keys):
                created += _evaluate_run(
                    pipeline,
                    run,
                    now,
                    recent_good_counts[-7:],
                )
                known_check_keys.update(expected_keys)
            if run.status in GOOD_RUN_STATUSES:
                recent_good_counts.append(run.records_processed)
        checked += 1
        created += _evaluate_freshness(pipeline, now)
        created += _evaluate_missing_schedule_slots(pipeline, now, known_check_keys)
    return {"checked": checked, "errors_created": created}


def _expected_run_check_keys(run, good_run_count, now):
    if run.status == PipelineRunStatus.FAILED:
        transient = any(marker in run.failure_reason.lower() for marker in TRANSIENT_FAILURE_MARKERS)
        if not transient or run.retry_count >= 3:
            return {f"technical:run:{run.pk}"}
        return set()
    if run.status == PipelineRunStatus.NOT_STARTED:
        if run.scheduled_for + timedelta(hours=1) <= now:
            return {f"not_started:run:{run.pk}"}
        return set()
    if run.status not in GOOD_RUN_STATUSES:
        return set()
    keys = {
        f"missing_values:run:{run.pk}",
        f"duplicate_records:run:{run.pk}",
    }
    if good_run_count >= 7:
        keys.add(f"row_count:run:{run.pk}")
    return keys


def _evaluate_run(pipeline, run, now, prior_runs):
    created = 0
    if run.status == PipelineRunStatus.FAILED:
        transient = any(marker in run.failure_reason.lower() for marker in TRANSIENT_FAILURE_MARKERS)
        if not transient or run.retry_count >= 3:
            message = run.failure_reason or "The pipeline run failed."
            created += _record_check(
                pipeline=pipeline,
                run=run,
                error_type=PipelineErrorType.TECHNICAL,
                key=f"technical:run:{run.pk}",
                passed=False,
                message=message,
                occurred_at=run.finished_at or run.scheduled_for,
                affected_ids=[],
                details={"failed_step": run.failed_step, "retry_count": run.retry_count},
                severity=PipelineErrorSeverity.CRITICAL,
                now=now,
            )
    elif run.status == PipelineRunStatus.NOT_STARTED and run.scheduled_for + timedelta(hours=1) <= now:
        created += _record_check(
            pipeline=pipeline,
            run=run,
            error_type=PipelineErrorType.NOT_STARTED,
            key=f"not_started:run:{run.pk}",
            passed=False,
            message="The scheduled run did not start within one hour.",
            occurred_at=run.scheduled_for + timedelta(hours=1),
            affected_ids=[],
            details={"scheduled_for": run.scheduled_for.isoformat()},
            severity=PipelineErrorSeverity.HIGH,
            now=now,
        )

    valid_records = run.records.all()
    if run.status in GOOD_RUN_STATUSES:
        valid_records = list(valid_records)
        missing = []
        for record in valid_records:
            missing_fields = [
                field
                for field in pipeline.required_fields
                if _is_missing(record.payload.get(field))
            ]
            if missing_fields:
                missing.append((record.record_id, missing_fields))
        duplicate_counts = Counter(record.source_record_id for record in valid_records)
        duplicate_ids = [
            source_id for source_id, count in duplicate_counts.items() if count > 1
        ]

        created += _record_check(
            pipeline=pipeline,
            run=run,
            error_type=PipelineErrorType.MISSING_VALUES,
            key=f"missing_values:run:{run.pk}",
            passed=not missing,
            message=(
                f"{len(missing)} sampled record(s) are missing required values."
                if missing
                else "Required values are present in the sampled records."
            ),
            occurred_at=run.finished_at or run.scheduled_for,
            affected_ids=[record_id for record_id, _ in missing],
            details={
                "missing_fields": [
                    {"record_id": record_id, "fields": fields} for record_id, fields in missing
                ]
            },
            now=now,
        )
        created += _record_check(
            pipeline=pipeline,
            run=run,
            error_type=PipelineErrorType.DUPLICATE_RECORDS,
            key=f"duplicate_records:run:{run.pk}",
            passed=not duplicate_ids,
            message=(
                f"{len(duplicate_ids)} source record key(s) appear more than once."
                if duplicate_ids
                else "No duplicate source record keys were found."
            ),
            occurred_at=run.finished_at or run.scheduled_for,
            affected_ids=duplicate_ids,
            details={"duplicate_source_record_ids": duplicate_ids},
            now=now,
        )

        if len(prior_runs) == 7:
            average = sum(prior_runs) / len(prior_runs)
            low = run.records_processed < average / 2
            created += _record_check(
                pipeline=pipeline,
                run=run,
                error_type=PipelineErrorType.ROW_COUNT,
                key=f"row_count:run:{run.pk}",
                passed=not low,
                message=(
                    f"This run processed {run.records_processed} rows, below half the "
                    f"recent average of {average:.0f}."
                    if low
                    else f"This run processed {run.records_processed} rows; recent average is "
                    f"{average:.0f}."
                ),
                occurred_at=run.finished_at or run.scheduled_for,
                affected_ids=[],
                details={
                    "records_processed": run.records_processed,
                    "recent_average": round(average, 2),
                    "baseline_runs": 7,
                },
                now=now,
            )
    return created


def _evaluate_freshness(pipeline, now):
    newest = (
        PipelineRecord.objects.filter(run__pipeline=pipeline, run__status__in=GOOD_RUN_STATUSES)
        .order_by("-recorded_at")
        .values_list("recorded_at", flat=True)
        .first()
    )
    interval = _schedule_interval(pipeline, now)
    threshold = interval + timedelta(hours=1)
    stale = (
        now - pipeline.created_at > threshold
        if newest is None
        else now - newest > threshold
    )
    key_time = newest.isoformat() if newest else "no-data"
    return _record_check(
        pipeline=pipeline,
        run=None,
        error_type=PipelineErrorType.FRESHNESS,
        key=f"freshness:{key_time}",
        passed=not stale,
        message=(
            (
                "No source records have been loaded within the expected schedule window."
                if stale
                else "No source records have been loaded yet; the pipeline is still within its schedule window."
            )
            if newest is None
            else (
                f"The newest source data is from {newest.isoformat()}, older than the "
                f"allowed {threshold} schedule window."
                if stale
                else "Source data is within the expected schedule window."
            )
        ),
        occurred_at=newest or now,
        affected_ids=[],
        details={
            "newest_recorded_at": newest.isoformat() if newest else None,
            "allowed_age_seconds": int(threshold.total_seconds()),
        },
        now=now,
    )


def _evaluate_missing_schedule_slots(pipeline, now, known_check_keys):
    created = 0
    horizon = now - timedelta(days=2)
    cursor = croniter(pipeline.schedule_cron, now)
    slot = cursor.get_prev(datetime)
    while slot >= horizon:
        if timezone.is_naive(slot):
            slot = timezone.make_aware(slot, timezone.get_current_timezone())
        if slot + timedelta(hours=1) <= now:
            found = pipeline.runs.filter(
                scheduled_for__gte=slot - timedelta(minutes=1),
                scheduled_for__lte=slot + timedelta(minutes=1),
            ).exists()
            if not found:
                key = f"not_started:missing:{slot.isoformat()}"
                if key not in known_check_keys:
                    created += _record_check(
                        pipeline=pipeline,
                        run=None,
                        error_type=PipelineErrorType.NOT_STARTED,
                        key=key,
                        passed=False,
                        message="No run was recorded within one hour of its scheduled time.",
                        occurred_at=slot + timedelta(hours=1),
                        affected_ids=[],
                        details={"scheduled_for": slot.isoformat()},
                        severity=PipelineErrorSeverity.HIGH,
                        now=now,
                    )
                    known_check_keys.add(key)
        slot = cursor.get_prev(datetime)
    return created


def _schedule_interval(pipeline, now):
    cursor = croniter(pipeline.schedule_cron, now)
    latest = cursor.get_prev(datetime)
    earlier = cursor.get_prev(datetime)
    interval = latest - earlier
    if interval.total_seconds() <= 0:
        return timedelta(hours=24)
    return interval


def _record_check(
    pipeline,
    run,
    error_type,
    key,
    passed,
    message,
    occurred_at,
    affected_ids,
    details,
    now,
    severity=PipelineErrorSeverity.HIGH,
):
    result, _ = PipelineCheckResult.objects.update_or_create(
        pipeline=pipeline,
        idempotency_key=key,
        defaults={
            "run": run,
            "check_type": error_type,
            "passed": passed,
            "message": message,
            "affected_records": len(affected_ids),
            "details": details,
            "evaluated_at": now,
        },
    )
    if passed:
        return 0

    if error_type == PipelineErrorType.FRESHNESS:
        active_freshness_error = (
            PipelineError.objects.filter(
                org=pipeline.org,
                pipeline=pipeline,
                error_type=error_type,
                status__in=(PipelineErrorStatus.OPEN, PipelineErrorStatus.IN_PROGRESS),
            )
            .order_by("id")
            .first()
        )
        if active_freshness_error:
            active_freshness_error.check_result = result
            active_freshness_error.message = message
            active_freshness_error.occurred_at = occurred_at
            active_freshness_error.save(
                update_fields=("check_result", "message", "occurred_at", "updated_at")
            )
            return 0

    fingerprint = f"{pipeline.slug}:{key}"
    contact = (
        PipelineContact.objects.filter(
            pipeline=pipeline,
            error_type=error_type,
            is_active=True,
            team__isnull=False,
            team__org_id=pipeline.org_id,
        )
        .select_related("team")
        .order_by("id")
        .first()
    )
    cause, fix = _guidance(error_type, details)
    error, created = PipelineError.objects.get_or_create(
        org=pipeline.org,
        fingerprint=fingerprint,
        defaults={
            "pipeline": pipeline,
            "run": run,
            "check_result": result,
            "team": contact.team if contact else None,
            "error_type": error_type,
            "severity": severity,
            "status": PipelineErrorStatus.OPEN,
            "message": message,
            "occurred_at": occurred_at,
            "failed_step": run.failed_step if run else "",
            "affected_record_ids": affected_ids[:50],
            "likely_cause": cause,
            "suggested_fix": fix,
        },
    )
    if created:
        PipelineHealthAlert.objects.get_or_create(
            error=error,
            defaults={"escalation_due_at": now + timedelta(hours=2)},
        )
    elif error.status != PipelineErrorStatus.RESOLVED:
        error.check_result = result
        error.save(update_fields=("check_result", "updated_at"))
    return int(created)


def _is_missing(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _guidance(error_type, details):
    guidance = {
        PipelineErrorType.TECHNICAL: (
            "The source may be unavailable, credentials may have expired, or its schema may have changed.",
            "Check the failed step and source connection, then rerun after correcting the source issue.",
        ),
        PipelineErrorType.NOT_STARTED: (
            "The scheduler did not start this run or the execution record was not created.",
            "Check the scheduler or worker queue and confirm the next scheduled run starts.",
        ),
        PipelineErrorType.FRESHNESS: (
            "The source has not delivered records within its expected schedule window.",
            "Check the upstream export, connector status and schedule, then load a current source file.",
        ),
        PipelineErrorType.ROW_COUNT: (
            "The latest run produced substantially fewer rows than its recent baseline.",
            "Compare source filters and date bounds with the previous seven runs before rerunning.",
        ),
        PipelineErrorType.MISSING_VALUES: (
            "One or more sampled records are missing fields required by this pipeline.",
            "Correct the source mapping or required values, then rerun the pipeline checks.",
        ),
        PipelineErrorType.DUPLICATE_RECORDS: (
            "A source record key occurs more than once in this execution.",
            "Deduplicate the source using its stable record key and rerun the quality checks.",
        ),
    }
    return guidance[error_type]
