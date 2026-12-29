from datetime import datetime, timedelta, timezone as datetime_timezone

from django.contrib.auth.models import User
from django.test import SimpleTestCase, TestCase
from django.utils import timezone

from ddpui.models.org import Org
from ddpui.models.org_user import OrgUser
from ddpui.pipeline_health.checks import evaluate_pipeline_health
from ddpui.pipeline_health.constants import (
    PipelineErrorStatus,
    PipelineErrorType,
    PipelineRunStatus,
)
from ddpui.pipeline_health.models import (
    MonitoredPipeline,
    PipelineError,
    PipelineHealthAlert,
    PipelineRecord,
    PipelineRun,
)
from ddpui.pipeline_health.seed import seed_demo_data
from ddpui.pipeline_health.seed_data import build_demo_seed
from ddpui.pipeline_health.service import assign_error_to_user, rerun_sample_pipeline


class DemoSeedTests(SimpleTestCase):
    def test_fixed_seed_is_repeatable_and_contains_thirty_days(self):
        first = build_demo_seed()
        second = build_demo_seed()

        self.assertEqual(first, second)
        self.assertEqual(len(first), 6)
        self.assertTrue(all(len(pipeline["runs"]) == 60 for pipeline in first))
        self.assertEqual(
            first[0]["runs"][0]["scheduled_for"],
            datetime(2026, 11, 29, 6, tzinfo=datetime_timezone.utc),
        )

    def test_demo_data_has_consistent_mixed_outcomes(self):
        data = build_demo_seed()
        statuses = {
            run["status"] for pipeline in data for run in pipeline["runs"]
        }
        self.assertTrue(
            {
                "succeeded",
                "failed",
                "partial",
                "delayed",
                "not_started",
                "retried",
            }.issubset(statuses)
        )
        for pipeline in data:
            required_fields = pipeline["required_fields"]
            for run in pipeline["runs"]:
                if run["status"] == "failed":
                    self.assertEqual(run["records_processed"], 0)
                    self.assertEqual(run["records_inserted"], 0)
                    self.assertEqual(run["records_updated"], 0)
                    self.assertEqual(run["records_rejected"], 0)
                    self.assertEqual(run["records"], [])
                elif run["status"] != "not_started":
                    self.assertEqual(
                        run["records_processed"],
                        run["records_inserted"]
                        + run["records_updated"]
                        + run["records_rejected"],
                    )
                if run["status"] == "partial" and run["records_rejected"]:
                    self.assertTrue(
                        any(
                            any(
                                record["payload"].get(field) in (None, "")
                                for field in required_fields
                            )
                            for record in run["records"]
                        )
                    )


class PipelineHealthServiceTests(TestCase):
    def setUp(self):
        self.org = Org.objects.create(name="Monitor Test", slug="monitor-test")
        self.pipeline = MonitoredPipeline.objects.create(
            org=self.org,
            slug="sample",
            name="Sample pipeline",
            schedule_cron="0 6,18 * * *",
            required_fields=["required_code"],
            is_demo=True,
        )

    def test_repeated_evaluation_does_not_duplicate_incidents_or_alerts(self):
        now = timezone.now()
        run = PipelineRun.objects.create(
            pipeline=self.pipeline,
            idempotency_key="failed-once",
            scheduled_for=now - timedelta(hours=2),
            started_at=now - timedelta(hours=2),
            finished_at=now - timedelta(hours=1, minutes=59),
            status=PipelineRunStatus.FAILED,
            failure_reason="Source login failed.",
            failed_step="Authenticate",
        )

        evaluate_pipeline_health(org_id=self.org.id, now=now)
        evaluate_pipeline_health(org_id=self.org.id, now=now)

        self.assertEqual(
            PipelineError.objects.filter(
                org=self.org,
                fingerprint=f"sample:technical:run:{run.pk}",
            ).count(),
            1,
        )
        self.assertEqual(
            PipelineHealthAlert.objects.filter(error__org=self.org).count(),
            PipelineError.objects.filter(org=self.org).count(),
        )

    def test_required_field_check_creates_an_error(self):
        now = timezone.now()
        run = PipelineRun.objects.create(
            pipeline=self.pipeline,
            idempotency_key="missing-value",
            scheduled_for=now - timedelta(minutes=20),
            started_at=now - timedelta(minutes=20),
            finished_at=now - timedelta(minutes=19),
            status=PipelineRunStatus.SUCCEEDED,
            records_processed=1,
            records_inserted=1,
        )
        PipelineRecord.objects.create(
            run=run,
            record_id="row-1",
            source_record_id="source-1",
            payload={"required_code": None},
            recorded_at=now - timedelta(minutes=19),
        )

        evaluate_pipeline_health(org_id=self.org.id, now=now)

        self.assertTrue(
            PipelineError.objects.filter(
                pipeline=self.pipeline,
                error_type=PipelineErrorType.MISSING_VALUES,
            ).exists()
        )

    def test_transient_failure_is_not_alerted_before_three_retries(self):
        now = timezone.now()
        run = PipelineRun.objects.create(
            pipeline=self.pipeline,
            idempotency_key="timeout-retrying",
            scheduled_for=now - timedelta(minutes=30),
            started_at=now - timedelta(minutes=30),
            finished_at=now - timedelta(minutes=29),
            status=PipelineRunStatus.FAILED,
            failure_reason="The source connection timed out.",
            retry_count=2,
        )

        evaluate_pipeline_health(org_id=self.org.id, now=now)
        fingerprint = f"sample:technical:run:{run.pk}"
        self.assertFalse(PipelineError.objects.filter(fingerprint=fingerprint).exists())

        run.retry_count = 3
        run.save(update_fields=("retry_count",))
        evaluate_pipeline_health(org_id=self.org.id, now=now)
        self.assertTrue(PipelineError.objects.filter(fingerprint=fingerprint).exists())

    def test_assignment_and_rerun_are_scoped_and_idempotent(self):
        user = User.objects.create_user(
            username="monitor-user", email="monitor-user@example.test", password="safe-test"
        )
        orguser = OrgUser.objects.create(user=user, org=self.org)
        now = timezone.now()
        error = PipelineError.objects.create(
            org=self.org,
            pipeline=self.pipeline,
            error_type=PipelineErrorType.TECHNICAL,
            status=PipelineErrorStatus.OPEN,
            fingerprint="sample:manual-test",
            message="Synthetic test failure",
            occurred_at=now,
        )

        assign_error_to_user(error, orguser)
        self.assertEqual(error.status, PipelineErrorStatus.IN_PROGRESS)
        self.assertEqual(error.assigned_to_id, orguser.id)

        first = rerun_sample_pipeline(error, now=now)
        second = rerun_sample_pipeline(error, now=now + timedelta(seconds=5))
        self.assertTrue(first["resolved"])
        self.assertTrue(second["resolved"])
        self.assertEqual(first["run"].id, second["run"].id)
        self.assertEqual(
            PipelineRun.objects.filter(
                pipeline=self.pipeline,
                idempotency_key=f"manual-error-{error.id}",
            ).count(),
            1,
        )
        self.assertEqual(
            PipelineRecord.objects.filter(
                run__pipeline=self.pipeline,
                run__idempotency_key=f"manual-error-{error.id}",
            ).count(),
            8,
        )
