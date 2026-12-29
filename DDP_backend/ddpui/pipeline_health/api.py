from datetime import date, timedelta
from typing import Optional

from django.db.models import Case, IntegerField, When
from django.utils import timezone
from ninja import Router
from ninja.errors import HttpError

from ddpui.auth import has_permission
from ddpui.pipeline_health.constants import (
    PipelineErrorStatus,
    PipelineErrorType,
    PipelineRunStatus,
)
from ddpui.pipeline_health.models import (
    MonitoredPipeline,
    PipelineError,
    PipelineHealthAlert,
    PipelineHealthTeam,
)
from ddpui.pipeline_health.service import (
    acknowledge_alert,
    assign_error_to_user,
    rerun_sample_pipeline,
)


pipeline_health_router = Router()
VIEW_PERMISSION = ["can_view_pipeline_overview"]
QUALITY_ERROR_TYPES = (
    PipelineErrorType.FRESHNESS,
    PipelineErrorType.ROW_COUNT,
    PipelineErrorType.MISSING_VALUES,
    PipelineErrorType.DUPLICATE_RECORDS,
)


@pipeline_health_router.get("/overview")
@has_permission(VIEW_PERMISSION)
def get_overview(
    request,
    pipeline: Optional[str] = None,
    team_id: Optional[int] = None,
    status: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
):
    org_id = _request_org_id(request)
    now = timezone.now()
    errors = PipelineError.objects.filter(
        org_id=org_id, pipeline__org_id=org_id
    ).select_related(
        "pipeline", "team", "team__head_user__user", "assigned_to__user", "run"
    )
    if pipeline:
        if pipeline.isdigit():
            errors = errors.filter(pipeline_id=int(pipeline))
        else:
            errors = errors.filter(pipeline__slug=pipeline)
    if team_id is not None:
        errors = errors.filter(team_id=team_id)
    if status and status != "all":
        if status not in PipelineErrorStatus.values:
            raise HttpError(400, "Choose Open, In progress or Resolved.")
        errors = errors.filter(status=status)
    if start_date:
        errors = errors.filter(occurred_at__date__gte=start_date)
    if end_date:
        errors = errors.filter(occurred_at__date__lte=end_date)

    errors = errors.annotate(
        unresolved_order=Case(
            When(status=PipelineErrorStatus.RESOLVED, then=1),
            default=0,
            output_field=IntegerField(),
        )
    ).order_by("unresolved_order", "-occurred_at", "id")

    all_errors = PipelineError.objects.filter(org_id=org_id, pipeline__org_id=org_id)
    open_errors = all_errors.exclude(status=PipelineErrorStatus.RESOLVED)
    active_pipelines = MonitoredPipeline.objects.filter(org_id=org_id, is_active=True)
    affected_pipeline_ids = set(open_errors.values_list("pipeline_id", flat=True))
    latest_run_statuses = {}
    for pipeline_row in active_pipelines:
        latest = pipeline_row.runs.order_by("-scheduled_for").values_list("status", flat=True).first()
        latest_run_statuses[pipeline_row.id] = latest
    healthy = sum(
        1
        for pipeline_id, latest_status in latest_run_statuses.items()
        if pipeline_id not in affected_pipeline_ids
        and latest_status
        in (
            PipelineRunStatus.SUCCEEDED,
            PipelineRunStatus.RETRIED,
        )
    )
    delayed_pipeline_ids = set(
        open_errors.filter(error_type=PipelineErrorType.NOT_STARTED).values_list(
        "pipeline_id", flat=True
        )
    )
    delayed_pipeline_ids.update(
        pipeline_id
        for pipeline_id, status_value in latest_run_statuses.items()
        if status_value == PipelineRunStatus.DELAYED
    )

    pipelines = [
        _pipeline_payload(pipeline_row, now)
        for pipeline_row in active_pipelines.select_related("org").prefetch_related("runs")
    ]
    teams = [
        {
            "id": team.id,
            "name": team.name,
            "head_name": _team_head_name(team),
        }
        for team in PipelineHealthTeam.objects.filter(org_id=org_id).select_related(
            "head_user__user"
        )
    ]

    payload_errors = [_error_payload(error) for error in errors[:500]]
    return {
        "generated_at": now,
        "summary": {
            "failed": open_errors.filter(error_type=PipelineErrorType.TECHNICAL).count(),
            "delayed": len(delayed_pipeline_ids),
            "healthy": healthy,
            "failed_data_checks": open_errors.filter(error_type__in=QUALITY_ERROR_TYPES).count(),
        },
        "pipelines": pipelines,
        "teams": teams,
        "errors": payload_errors,
        "view_as_options": [
            {"id": "data-lead", "label": "Synthetic Data Lead"},
            {"id": "program-owner", "label": "Synthetic Program Owner"},
            {"id": "evaluation-lead", "label": "Synthetic M&E Lead"},
        ],
    }


@pipeline_health_router.get("/errors/{error_id}")
@has_permission(VIEW_PERMISSION)
def get_error_detail(request, error_id: int):
    error = (
        PipelineError.objects.filter(
            org_id=_request_org_id(request), pipeline__org_id=_request_org_id(request), id=error_id
        )
        .select_related("pipeline", "team", "team__head_user__user", "assigned_to__user", "run")
        .first()
    )
    if error is None:
        raise HttpError(404, "Error not found.")
    return _error_payload(error)


@pipeline_health_router.post("/errors/{error_id}/assign")
@has_permission(VIEW_PERMISSION)
def assign_error(request, error_id: int):
    error = PipelineError.objects.filter(
        org_id=_request_org_id(request),
        pipeline__org_id=_request_org_id(request),
        id=error_id,
    ).first()
    if error is None:
        raise HttpError(404, "Error not found.")
    try:
        assign_error_to_user(error, request.orguser)
    except ValueError as exc:
        raise HttpError(409, str(exc)) from exc
    return {"success": True, "error_id": error.id, "status": error.status}


@pipeline_health_router.post("/errors/{error_id}/rerun")
@has_permission(VIEW_PERMISSION)
def rerun_error(request, error_id: int):
    error = (
        PipelineError.objects.filter(
            org_id=_request_org_id(request), pipeline__org_id=_request_org_id(request), id=error_id
        )
        .select_related("pipeline")
        .first()
    )
    if error is None:
        raise HttpError(404, "Error not found.")
    try:
        result = rerun_sample_pipeline(error)
    except ValueError as exc:
        raise HttpError(409, str(exc)) from exc
    return {
        "success": True,
        "run_id": result["run"].id,
        "resolved": result["resolved"],
        "message": (
            "The sample run and checks passed; the error is resolved."
            if result["resolved"]
            else "The sample run finished, but checks still need attention."
        ),
    }


@pipeline_health_router.post("/alerts/{alert_id}/acknowledge")
@has_permission(VIEW_PERMISSION)
def acknowledge_pipeline_alert(request, alert_id: int):
    alert = (
        PipelineHealthAlert.objects.filter(
            id=alert_id,
            error__org_id=_request_org_id(request),
            error__pipeline__org_id=_request_org_id(request),
        )
        .select_related("error")
        .first()
    )
    if alert is None:
        raise HttpError(404, "Alert not found.")
    acknowledge_alert(alert, request.orguser)
    return {"success": True, "alert_id": alert.id, "status": alert.status}


def _request_org_id(request):
    org_id = getattr(request.orguser, "org_id", None)
    if org_id is None:
        raise HttpError(403, "An organisation is required to view pipeline errors.")
    return org_id


def _pipeline_payload(pipeline, now):
    start = now - timedelta(days=30)
    run_groups = {}
    latest = None
    for run in pipeline.runs.all():
        if latest is None or run.scheduled_for > latest.scheduled_for:
            latest = run
        if run.scheduled_for < start:
            continue
        day = run.scheduled_for.date().isoformat()
        run_groups.setdefault(day, []).append(run.status)

    history = []
    for offset in range(29, -1, -1):
        day = (now.date() - timedelta(days=offset)).isoformat()
        statuses = run_groups.get(day, [])
        history.append(
            {
                "date": day,
                "status": _history_status(statuses),
                "run_count": len(statuses),
            }
        )
    return {
        "id": pipeline.id,
        "slug": pipeline.slug,
        "name": pipeline.name,
        "description": pipeline.description,
        "schedule_cron": pipeline.schedule_cron,
        "last_execution": latest.finished_at if latest else None,
        "last_status": latest.status if latest else "no_data",
        "history": history,
        "is_demo": pipeline.is_demo,
    }


def _history_status(statuses):
    if not statuses:
        return "no_data"
    if PipelineRunStatus.FAILED in statuses:
        return PipelineRunStatus.FAILED
    if PipelineRunStatus.NOT_STARTED in statuses or PipelineRunStatus.DELAYED in statuses:
        return PipelineRunStatus.DELAYED
    if PipelineRunStatus.PARTIAL in statuses:
        return PipelineRunStatus.PARTIAL
    return PipelineRunStatus.SUCCEEDED


def _team_head_name(team):
    if not team:
        return None
    if team.head_name:
        return team.head_name
    if (
        team.head_user
        and team.head_user.org_id == team.org_id
        and team.head_user.user
    ):
        return (
            f"{team.head_user.user.first_name} {team.head_user.user.last_name}".strip()
            or team.head_user.user.email
        )
    return None


def _error_payload(error):
    try:
        alert = error.alert
    except PipelineHealthAlert.DoesNotExist:
        alert = None
    assigned_to = error.assigned_to
    if assigned_to and assigned_to.org_id != error.org_id:
        assigned_to = None
    team = error.team if error.team_id and error.team.org_id == error.org_id else None
    assignee_name = None
    if assigned_to and assigned_to.user:
        assignee_name = (
            f"{assigned_to.user.first_name} {assigned_to.user.last_name}".strip()
            or assigned_to.user.email
        )
    return {
        "id": error.id,
        "pipeline_id": error.pipeline_id,
        "pipeline": error.pipeline.name,
        "pipeline_slug": error.pipeline.slug,
        "error_type": error.error_type,
        "error_type_label": error.get_error_type_display(),
        "severity": error.severity,
        "message": error.message,
        "occurred_at": error.occurred_at,
        "status": error.status,
        "status_label": error.get_status_display(),
        "team_id": team.id if team else None,
        "team": team.name if team else None,
        "team_head": _team_head_name(team),
        "assignee": assignee_name,
        "failed_step": error.failed_step,
        "affected_record_ids": error.affected_record_ids,
        "likely_cause": error.likely_cause,
        "suggested_fix": error.suggested_fix,
        "run_id": error.run_id,
        "alert_id": alert.id if alert else None,
        "alert_status": alert.status if alert else None,
        "can_rerun": error.pipeline.is_demo,
    }
