# Generated for the dedicated pipeline health monitoring feature.
from django.db import migrations, models
import django.db.models.deletion
from django.db.models import Q


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        ("ddpui", "0191_notification_broadcast_fields"),
    ]

    operations = [
        migrations.CreateModel(
            name="PipelineHealthTeam",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("name", models.CharField(max_length=160)),
                ("head_name", models.CharField(blank=True, max_length=160)),
                ("head_email", models.EmailField(blank=True, max_length=254)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "head_user",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="headed_pipeline_health_teams",
                        to="ddpui.orguser",
                    ),
                ),
                (
                    "org",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="pipeline_health_teams",
                        to="ddpui.org",
                    ),
                ),
            ],
            options={"ordering": ("name",)},
        ),
        migrations.CreateModel(
            name="MonitoredPipeline",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("slug", models.SlugField(max_length=100)),
                ("name", models.CharField(max_length=180)),
                ("description", models.TextField(blank=True)),
                ("schedule_cron", models.CharField(default="0 6,18 * * *", max_length=100)),
                ("required_fields", models.JSONField(blank=True, default=list)),
                ("is_demo", models.BooleanField(default=False)),
                ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "org",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="monitored_pipelines",
                        to="ddpui.org",
                    ),
                ),
                (
                    "source_pipeline",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="health_monitor_entries",
                        to="ddpui.orgdataflowv1",
                    ),
                ),
            ],
            options={"ordering": ("name",)},
        ),
        migrations.CreateModel(
            name="PipelineHealthTeamMember",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "orguser",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="pipeline_health_memberships",
                        to="ddpui.orguser",
                    ),
                ),
                (
                    "team",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="memberships",
                        to="pipeline_health.pipelinehealthteam",
                    ),
                ),
            ],
        ),
        migrations.CreateModel(
            name="PipelineRun",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("idempotency_key", models.CharField(max_length=180)),
                ("scheduled_for", models.DateTimeField(db_index=True)),
                ("started_at", models.DateTimeField(blank=True, null=True)),
                ("finished_at", models.DateTimeField(blank=True, null=True)),
                ("duration_seconds", models.PositiveIntegerField(default=0)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("succeeded", "Succeeded"),
                            ("failed", "Failed"),
                            ("partial", "Partially successful"),
                            ("running", "Running"),
                            ("delayed", "Delayed"),
                            ("not_started", "Not started"),
                            ("retried", "Retried successfully"),
                        ],
                        default="running",
                        max_length=20,
                    ),
                ),
                ("records_processed", models.PositiveIntegerField(default=0)),
                ("records_inserted", models.PositiveIntegerField(default=0)),
                ("records_updated", models.PositiveIntegerField(default=0)),
                ("records_rejected", models.PositiveIntegerField(default=0)),
                ("error_count", models.PositiveIntegerField(default=0)),
                ("warning_count", models.PositiveIntegerField(default=0)),
                ("quality_score", models.PositiveSmallIntegerField(default=100)),
                ("retry_count", models.PositiveSmallIntegerField(default=0)),
                ("failure_reason", models.TextField(blank=True)),
                ("failed_step", models.CharField(blank=True, max_length=180)),
                ("is_manual", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "pipeline",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="runs",
                        to="pipeline_health.monitoredpipeline",
                    ),
                ),
            ],
            options={"ordering": ("-scheduled_for",)},
        ),
        migrations.CreateModel(
            name="PipelineContact",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                (
                    "error_type",
                    models.CharField(
                        choices=[
                            ("technical", "Technical failure"),
                            ("not_started", "Run not started"),
                            ("freshness", "Data is stale"),
                            ("row_count", "Low row count"),
                            ("missing_values", "Required values missing"),
                            ("duplicate_records", "Duplicate records"),
                        ],
                        max_length=32,
                    ),
                ),
                ("email", models.EmailField(blank=True, max_length=254)),
                ("is_active", models.BooleanField(default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "orguser",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="pipeline_health_contacts",
                        to="ddpui.orguser",
                    ),
                ),
                (
                    "pipeline",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="contacts",
                        to="pipeline_health.monitoredpipeline",
                    ),
                ),
                (
                    "team",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="pipeline_contacts",
                        to="pipeline_health.pipelinehealthteam",
                    ),
                ),
            ],
        ),
        migrations.CreateModel(
            name="PipelineRecord",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                ("record_id", models.CharField(max_length=120)),
                ("source_record_id", models.CharField(db_index=True, max_length=180)),
                ("payload", models.JSONField(default=dict)),
                ("recorded_at", models.DateTimeField(db_index=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                (
                    "run",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="records",
                        to="pipeline_health.pipelinerun",
                    ),
                ),
            ],
        ),
        migrations.CreateModel(
            name="PipelineCheckResult",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                (
                    "check_type",
                    models.CharField(
                        choices=[
                            ("technical", "Technical failure"),
                            ("not_started", "Run not started"),
                            ("freshness", "Data is stale"),
                            ("row_count", "Low row count"),
                            ("missing_values", "Required values missing"),
                            ("duplicate_records", "Duplicate records"),
                        ],
                        max_length=32,
                    ),
                ),
                ("idempotency_key", models.CharField(max_length=220)),
                ("passed", models.BooleanField(default=True)),
                ("message", models.TextField()),
                ("affected_records", models.PositiveIntegerField(default=0)),
                ("details", models.JSONField(blank=True, default=dict)),
                ("evaluated_at", models.DateTimeField(db_index=True)),
                (
                    "pipeline",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="check_results",
                        to="pipeline_health.monitoredpipeline",
                    ),
                ),
                (
                    "run",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="check_results",
                        to="pipeline_health.pipelinerun",
                    ),
                ),
            ],
            options={"ordering": ("-evaluated_at",)},
        ),
        migrations.CreateModel(
            name="PipelineError",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                (
                    "error_type",
                    models.CharField(
                        choices=[
                            ("technical", "Technical failure"),
                            ("not_started", "Run not started"),
                            ("freshness", "Data is stale"),
                            ("row_count", "Low row count"),
                            ("missing_values", "Required values missing"),
                            ("duplicate_records", "Duplicate records"),
                        ],
                        max_length=32,
                    ),
                ),
                (
                    "severity",
                    models.CharField(
                        choices=[
                            ("critical", "Critical"),
                            ("high", "High"),
                            ("medium", "Medium"),
                            ("low", "Low"),
                        ],
                        default="high",
                        max_length=16,
                    ),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("open", "Open"),
                            ("in_progress", "In progress"),
                            ("resolved", "Resolved"),
                        ],
                        default="open",
                        max_length=16,
                    ),
                ),
                ("fingerprint", models.CharField(max_length=220)),
                ("message", models.TextField()),
                ("occurred_at", models.DateTimeField(db_index=True)),
                ("failed_step", models.CharField(blank=True, max_length=180)),
                ("affected_record_ids", models.JSONField(blank=True, default=list)),
                ("likely_cause", models.TextField(blank=True)),
                ("suggested_fix", models.TextField(blank=True)),
                ("resolved_at", models.DateTimeField(blank=True, null=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "assigned_to",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="assigned_pipeline_errors",
                        to="ddpui.orguser",
                    ),
                ),
                (
                    "check_result",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="errors",
                        to="pipeline_health.pipelinecheckresult",
                    ),
                ),
                (
                    "org",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="pipeline_errors",
                        to="ddpui.org",
                    ),
                ),
                (
                    "pipeline",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="errors",
                        to="pipeline_health.monitoredpipeline",
                    ),
                ),
                (
                    "run",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="errors",
                        to="pipeline_health.pipelinerun",
                    ),
                ),
                (
                    "team",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="errors",
                        to="pipeline_health.pipelinehealthteam",
                    ),
                ),
            ],
            options={"ordering": ("status", "-occurred_at")},
        ),
        migrations.CreateModel(
            name="PipelineHealthAlert",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True, primary_key=True, serialize=False, verbose_name="ID"
                    ),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("pending", "Pending"),
                            ("sent", "Sent"),
                            ("delivery_failed", "Delivery failed"),
                            ("acknowledged", "Acknowledged"),
                        ],
                        default="pending",
                        max_length=20,
                    ),
                ),
                ("recipients", models.JSONField(blank=True, default=list)),
                ("sent_at", models.DateTimeField(blank=True, null=True)),
                ("acknowledged_at", models.DateTimeField(blank=True, null=True)),
                ("escalation_due_at", models.DateTimeField(blank=True, null=True)),
                ("escalated_at", models.DateTimeField(blank=True, null=True)),
                ("attempt_count", models.PositiveSmallIntegerField(default=0)),
                ("last_error", models.TextField(blank=True)),
                ("delivery_details", models.JSONField(blank=True, default=dict)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "acknowledged_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="acknowledged_pipeline_alerts",
                        to="ddpui.orguser",
                    ),
                ),
                (
                    "error",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="alert",
                        to="pipeline_health.pipelineerror",
                    ),
                ),
            ],
        ),
        migrations.AddConstraint(
            model_name="pipelinehealthteam",
            constraint=models.UniqueConstraint(
                fields=("org", "name"), name="ph_team_org_name_uniq"
            ),
        ),
        migrations.AddConstraint(
            model_name="monitoredpipeline",
            constraint=models.UniqueConstraint(
                fields=("org", "slug"), name="ph_pipeline_org_slug_uniq"
            ),
        ),
        migrations.AddConstraint(
            model_name="monitoredpipeline",
            constraint=models.UniqueConstraint(
                condition=Q(("source_pipeline__isnull", False)),
                fields=("source_pipeline",),
                name="ph_pipeline_source_uniq",
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelinehealthteammember",
            constraint=models.UniqueConstraint(
                fields=("team", "orguser"), name="ph_team_member_uniq"
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelinerun",
            constraint=models.UniqueConstraint(
                fields=("pipeline", "idempotency_key"), name="ph_run_pipeline_key_uniq"
            ),
        ),
        migrations.AddIndex(
            model_name="pipelinerun",
            index=models.Index(fields=["pipeline", "scheduled_for"], name="ph_run_pipe_sched_idx"),
        ),
        migrations.AddIndex(
            model_name="pipelinerun",
            index=models.Index(fields=["pipeline", "status"], name="ph_run_pipe_status_idx"),
        ),
        migrations.AddConstraint(
            model_name="pipelinecontact",
            constraint=models.CheckConstraint(
                check=Q(team__isnull=False) | Q(orguser__isnull=False) | ~Q(email=""),
                name="ph_contact_has_recipient",
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelinecontact",
            constraint=models.UniqueConstraint(
                condition=Q(team__isnull=False),
                fields=("pipeline", "error_type", "team"),
                name="ph_contact_team_uniq",
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelinecontact",
            constraint=models.UniqueConstraint(
                condition=Q(orguser__isnull=False),
                fields=("pipeline", "error_type", "orguser"),
                name="ph_contact_user_uniq",
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelinecontact",
            constraint=models.UniqueConstraint(
                condition=~Q(email=""),
                fields=("pipeline", "error_type", "email"),
                name="ph_contact_email_uniq",
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelinerecord",
            constraint=models.UniqueConstraint(
                fields=("run", "record_id"), name="ph_record_run_id_uniq"
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelinecheckresult",
            constraint=models.UniqueConstraint(
                fields=("pipeline", "idempotency_key"), name="ph_check_pipeline_key_uniq"
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelineerror",
            constraint=models.UniqueConstraint(
                fields=("org", "fingerprint"), name="ph_error_org_fp_uniq"
            ),
        ),
        migrations.AddConstraint(
            model_name="pipelineerror",
            constraint=models.UniqueConstraint(
                condition=Q(
                    ("error_type", "freshness"),
                    ("status__in", ("open", "in_progress")),
                ),
                fields=("pipeline", "error_type"),
                name="ph_one_active_freshness_error",
            ),
        ),
        migrations.AddIndex(
            model_name="pipelineerror",
            index=models.Index(fields=["org", "status", "occurred_at"], name="ph_err_org_stat_time"),
        ),
        migrations.AddIndex(
            model_name="pipelineerror",
            index=models.Index(fields=["org", "pipeline", "occurred_at"], name="ph_err_org_pipe_time"),
        ),
    ]
