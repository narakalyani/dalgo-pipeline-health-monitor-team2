from django.db import transaction

from ddpui.models.org import Org
from ddpui.pipeline_health.checks import evaluate_pipeline_health
from ddpui.pipeline_health.constants import PipelineErrorType
from ddpui.pipeline_health.models import (
    MonitoredPipeline,
    PipelineHealthTeam,
    PipelineContact,
    PipelineRecord,
    PipelineRun,
)
from ddpui.pipeline_health.seed_data import (
    PIPELINES,
    TEAM_CONTACTS,
    build_demo_seed,
)


DEMO_ORG_SLUG = "pipeline-health-demo"
DEMO_ORG_NAME = "Pipeline Health Demo"


@transaction.atomic
def seed_demo_data():
    """Create or update only the dedicated synthetic demonstration organisation."""
    org, _ = Org.objects.get_or_create(
        slug=DEMO_ORG_SLUG,
        defaults={"name": DEMO_ORG_NAME},
    )
    if org.name != DEMO_ORG_NAME:
        raise ValueError(
            f"Refusing to seed {org.slug}: expected organisation name {DEMO_ORG_NAME!r}."
        )
    team_names = {definition["team"] for definition in PIPELINES}
    team_names.add("Data Engineering")
    teams = {}
    for team_name in sorted(team_names):
        head_name, head_email = TEAM_CONTACTS.get(
            team_name, ("Synthetic Data Lead", "data-lead@example.test")
        )
        teams[team_name], _ = PipelineHealthTeam.objects.update_or_create(
            org=org,
            name=team_name,
            defaults={"head_name": head_name, "head_email": head_email},
        )

    pipeline_by_slug = {}
    for definition in build_demo_seed():
        pipeline, _ = MonitoredPipeline.objects.update_or_create(
            org=org,
            slug=definition["slug"],
            defaults={
                "name": definition["name"],
                "description": definition["description"],
                "schedule_cron": "0 6,18 * * *",
                "required_fields": list(definition["required_fields"]),
                "is_demo": True,
                "is_active": True,
            },
        )
        pipeline_by_slug[definition["slug"]] = pipeline
        _seed_contacts(pipeline, definition, teams)

        run_objects = []
        for run_data in definition["runs"]:
            idempotency_key = run_data["scheduled_for"].isoformat()
            run_objects.append(
                PipelineRun(
                    pipeline=pipeline,
                    idempotency_key=idempotency_key,
                    **{
                        key: value
                        for key, value in run_data.items()
                        if key not in ("records", "planted_issue")
                    },
                )
            )
        PipelineRun.objects.bulk_create(run_objects, ignore_conflicts=True, batch_size=500)
        runs_by_key = {
            run.idempotency_key: run
            for run in PipelineRun.objects.filter(pipeline=pipeline)
        }
        record_objects = []
        for run_data in definition["runs"]:
            run = runs_by_key[run_data["scheduled_for"].isoformat()]
            for record_data in run_data["records"]:
                record_objects.append(
                    PipelineRecord(
                        run=run,
                        record_id=record_data["record_id"],
                        source_record_id=record_data["source_record_id"],
                        payload=record_data["payload"],
                        recorded_at=record_data["recorded_at"],
                    )
                )
        PipelineRecord.objects.bulk_create(
            record_objects, ignore_conflicts=True, batch_size=1000
        )
    evaluate_pipeline_health(org_id=org.id)
    return org, pipeline_by_slug


def _seed_contacts(pipeline, definition, teams):
    technical_types = (
        PipelineErrorType.TECHNICAL,
        PipelineErrorType.NOT_STARTED,
    )
    quality_types = (
        PipelineErrorType.MISSING_VALUES,
        PipelineErrorType.DUPLICATE_RECORDS,
    )
    dual_types = (PipelineErrorType.FRESHNESS, PipelineErrorType.ROW_COUNT)

    for error_type in technical_types:
        PipelineContact.objects.update_or_create(
            pipeline=pipeline,
            error_type=error_type,
            team=teams["Data Engineering"],
            defaults={"email": definition["technical_email"], "is_active": True},
        )
    for error_type in quality_types:
        PipelineContact.objects.update_or_create(
            pipeline=pipeline,
            error_type=error_type,
            team=teams[definition["team"]],
            defaults={"email": definition["quality_email"], "is_active": True},
        )
    for error_type in dual_types:
        for team_name, email_key in (
            ("Data Engineering", "technical_email"),
            (definition["team"], "quality_email"),
        ):
            PipelineContact.objects.update_or_create(
                pipeline=pipeline,
                error_type=error_type,
                team=teams[team_name],
                defaults={"email": definition[email_key], "is_active": True},
            )
