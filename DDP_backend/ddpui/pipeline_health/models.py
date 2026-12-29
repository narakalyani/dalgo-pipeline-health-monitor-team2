from django.db import models
from django.db.models import Q

from ddpui.pipeline_health.constants import (
    PipelineErrorSeverity,
    PipelineErrorStatus,
    PipelineErrorType,
    PipelineRunStatus,
)


class PipelineHealthTeam(models.Model):
    org = models.ForeignKey(
        "ddpui.Org", on_delete=models.CASCADE, related_name="pipeline_health_teams"
    )
    name = models.CharField(max_length=160)
    head_user = models.ForeignKey(
        "ddpui.OrgUser",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="headed_pipeline_health_teams",
    )
    head_name = models.CharField(max_length=160, blank=True)
    head_email = models.EmailField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("org", "name"), name="ph_team_org_name_uniq")
        ]
        ordering = ("name",)

    def __str__(self):
        return self.name


class PipelineHealthTeamMember(models.Model):
    team = models.ForeignKey(
        PipelineHealthTeam, on_delete=models.CASCADE, related_name="memberships"
    )
    orguser = models.ForeignKey(
        "ddpui.OrgUser", on_delete=models.CASCADE, related_name="pipeline_health_memberships"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("team", "orguser"), name="ph_team_member_uniq")
        ]


class MonitoredPipeline(models.Model):
    org = models.ForeignKey(
        "ddpui.Org", on_delete=models.CASCADE, related_name="monitored_pipelines"
    )
    source_pipeline = models.ForeignKey(
        "ddpui.OrgDataFlowv1",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="health_monitor_entries",
    )
    slug = models.SlugField(max_length=100)
    name = models.CharField(max_length=180)
    description = models.TextField(blank=True)
    schedule_cron = models.CharField(max_length=100, default="0 6,18 * * *")
    required_fields = models.JSONField(default=list, blank=True)
    is_demo = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("org", "slug"), name="ph_pipeline_org_slug_uniq"),
            models.UniqueConstraint(
                fields=("source_pipeline",),
                condition=Q(source_pipeline__isnull=False),
                name="ph_pipeline_source_uniq",
            ),
        ]
        ordering = ("name",)

    def __str__(self):
        return self.name


class PipelineContact(models.Model):
    pipeline = models.ForeignKey(
        MonitoredPipeline, on_delete=models.CASCADE, related_name="contacts"
    )
    error_type = models.CharField(max_length=32, choices=PipelineErrorType.choices)
    team = models.ForeignKey(
        PipelineHealthTeam,
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="pipeline_contacts",
    )
    orguser = models.ForeignKey(
        "ddpui.OrgUser",
        null=True,
        blank=True,
        on_delete=models.CASCADE,
        related_name="pipeline_health_contacts",
    )
    email = models.EmailField(blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                check=Q(team__isnull=False) | Q(orguser__isnull=False) | ~Q(email=""),
                name="ph_contact_has_recipient",
            ),
            models.UniqueConstraint(
                fields=("pipeline", "error_type", "team"),
                condition=Q(team__isnull=False),
                name="ph_contact_team_uniq",
            ),
            models.UniqueConstraint(
                fields=("pipeline", "error_type", "orguser"),
                condition=Q(orguser__isnull=False),
                name="ph_contact_user_uniq",
            ),
            models.UniqueConstraint(
                fields=("pipeline", "error_type", "email"),
                condition=~Q(email=""),
                name="ph_contact_email_uniq",
            ),
        ]


class PipelineRun(models.Model):
    pipeline = models.ForeignKey(
        MonitoredPipeline, on_delete=models.CASCADE, related_name="runs"
    )
    idempotency_key = models.CharField(max_length=180)
    scheduled_for = models.DateTimeField(db_index=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    duration_seconds = models.PositiveIntegerField(default=0)
    status = models.CharField(
        max_length=20, choices=PipelineRunStatus.choices, default=PipelineRunStatus.RUNNING
    )
    records_processed = models.PositiveIntegerField(default=0)
    records_inserted = models.PositiveIntegerField(default=0)
    records_updated = models.PositiveIntegerField(default=0)
    records_rejected = models.PositiveIntegerField(default=0)
    error_count = models.PositiveIntegerField(default=0)
    warning_count = models.PositiveIntegerField(default=0)
    quality_score = models.PositiveSmallIntegerField(default=100)
    retry_count = models.PositiveSmallIntegerField(default=0)
    failure_reason = models.TextField(blank=True)
    failed_step = models.CharField(max_length=180, blank=True)
    is_manual = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("pipeline", "idempotency_key"), name="ph_run_pipeline_key_uniq"
            )
        ]
        indexes = [
            models.Index(fields=("pipeline", "scheduled_for"), name="ph_run_pipe_sched_idx"),
            models.Index(fields=("pipeline", "status"), name="ph_run_pipe_status_idx"),
        ]
        ordering = ("-scheduled_for",)


class PipelineRecord(models.Model):
    run = models.ForeignKey(PipelineRun, on_delete=models.CASCADE, related_name="records")
    record_id = models.CharField(max_length=120)
    source_record_id = models.CharField(max_length=180, db_index=True)
    payload = models.JSONField(default=dict)
    recorded_at = models.DateTimeField(db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=("run", "record_id"), name="ph_record_run_id_uniq")
        ]


class PipelineCheckResult(models.Model):
    pipeline = models.ForeignKey(
        MonitoredPipeline, on_delete=models.CASCADE, related_name="check_results"
    )
    run = models.ForeignKey(
        PipelineRun,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="check_results",
    )
    check_type = models.CharField(max_length=32, choices=PipelineErrorType.choices)
    idempotency_key = models.CharField(max_length=220)
    passed = models.BooleanField(default=True)
    message = models.TextField()
    affected_records = models.PositiveIntegerField(default=0)
    details = models.JSONField(default=dict, blank=True)
    evaluated_at = models.DateTimeField(db_index=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("pipeline", "idempotency_key"), name="ph_check_pipeline_key_uniq"
            )
        ]
        ordering = ("-evaluated_at",)


class PipelineError(models.Model):
    org = models.ForeignKey("ddpui.Org", on_delete=models.CASCADE, related_name="pipeline_errors")
    pipeline = models.ForeignKey(
        MonitoredPipeline, on_delete=models.CASCADE, related_name="errors"
    )
    run = models.ForeignKey(
        PipelineRun,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="errors",
    )
    check_result = models.ForeignKey(
        PipelineCheckResult,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="errors",
    )
    team = models.ForeignKey(
        PipelineHealthTeam,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="errors",
    )
    assigned_to = models.ForeignKey(
        "ddpui.OrgUser",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="assigned_pipeline_errors",
    )
    error_type = models.CharField(max_length=32, choices=PipelineErrorType.choices)
    severity = models.CharField(
        max_length=16, choices=PipelineErrorSeverity.choices, default=PipelineErrorSeverity.HIGH
    )
    status = models.CharField(
        max_length=16, choices=PipelineErrorStatus.choices, default=PipelineErrorStatus.OPEN
    )
    fingerprint = models.CharField(max_length=220)
    message = models.TextField()
    occurred_at = models.DateTimeField(db_index=True)
    failed_step = models.CharField(max_length=180, blank=True)
    affected_record_ids = models.JSONField(default=list, blank=True)
    likely_cause = models.TextField(blank=True)
    suggested_fix = models.TextField(blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("org", "fingerprint"), name="ph_error_org_fp_uniq"
            ),
            models.UniqueConstraint(
                fields=("pipeline", "error_type"),
                condition=Q(
                    error_type=PipelineErrorType.FRESHNESS,
                    status__in=(
                        PipelineErrorStatus.OPEN,
                        PipelineErrorStatus.IN_PROGRESS,
                    ),
                ),
                name="ph_one_active_freshness_error",
            ),
        ]
        indexes = [
            models.Index(fields=("org", "status", "occurred_at"), name="ph_err_org_stat_time"),
            models.Index(fields=("org", "pipeline", "occurred_at"), name="ph_err_org_pipe_time"),
        ]
        ordering = ("status", "-occurred_at")


class PipelineHealthAlert(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        SENT = "sent", "Sent"
        DELIVERY_FAILED = "delivery_failed", "Delivery failed"
        ACKNOWLEDGED = "acknowledged", "Acknowledged"

    error = models.OneToOneField(
        PipelineError, on_delete=models.CASCADE, related_name="alert"
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    recipients = models.JSONField(default=list, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    acknowledged_by = models.ForeignKey(
        "ddpui.OrgUser",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="acknowledged_pipeline_alerts",
    )
    acknowledged_at = models.DateTimeField(null=True, blank=True)
    escalation_due_at = models.DateTimeField(null=True, blank=True)
    escalated_at = models.DateTimeField(null=True, blank=True)
    attempt_count = models.PositiveSmallIntegerField(default=0)
    last_error = models.TextField(blank=True)
    delivery_details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
