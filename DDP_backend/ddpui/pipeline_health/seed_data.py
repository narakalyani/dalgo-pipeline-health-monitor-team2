import random
from datetime import date, datetime, time, timedelta, timezone


SEED = 20261229
START_DATE = date(2026, 11, 29)
DAY_COUNT = 30
SCHEDULE_HOURS = (6, 18)

PIPELINES = (
    {
        "slug": "attendance",
        "name": "Attendance",
        "description": "Program attendance submissions from community sites.",
        "required_fields": ("event_code", "participant_code", "activity_date", "present"),
        "base_rows": 1850,
        "team": "Program Operations",
        "technical_email": "attendance-data@example.test",
        "quality_email": "attendance-owner@example.test",
    },
    {
        "slug": "donations",
        "name": "Donations",
        "description": "Donation pledges and verified contribution records.",
        "required_fields": ("transaction_code", "donor_code", "amount_cents", "received_at"),
        "base_rows": 760,
        "team": "Finance Data",
        "technical_email": "donations-data@example.test",
        "quality_email": "donations-owner@example.test",
    },
    {
        "slug": "field-surveys",
        "name": "Field surveys",
        "description": "Field survey submissions collected by program teams.",
        "required_fields": ("survey_code", "enumerator_code", "visit_date", "region_code"),
        "base_rows": 540,
        "team": "Monitoring and Evaluation",
        "technical_email": "surveys-data@example.test",
        "quality_email": "surveys-owner@example.test",
    },
    {
        "slug": "beneficiaries",
        "name": "Beneficiaries",
        "description": "Beneficiary enrolment and programme participation records.",
        "required_fields": ("beneficiary_code", "enrollment_date", "program_code", "status"),
        "base_rows": 320,
        "team": "Program Operations",
        "technical_email": "beneficiaries-data@example.test",
        "quality_email": "beneficiaries-owner@example.test",
    },
    {
        "slug": "volunteers",
        "name": "Volunteers",
        "description": "Volunteer activity and verified service-hour records.",
        "required_fields": ("volunteer_code", "activity_code", "hours", "activity_date"),
        "base_rows": 410,
        "team": "People Operations",
        "technical_email": "volunteers-data@example.test",
        "quality_email": "volunteers-owner@example.test",
    },
    {
        "slug": "project-activities",
        "name": "Project activities",
        "description": "Project delivery and milestone completion records.",
        "required_fields": ("activity_code", "project_code", "activity_date", "completion_status"),
        "base_rows": 290,
        "team": "Monitoring and Evaluation",
        "technical_email": "activities-data@example.test",
        "quality_email": "activities-owner@example.test",
    },
)

TEAM_CONTACTS = {
    "Program Operations": ("Synthetic Program Lead", "program-lead@example.test"),
    "Finance Data": ("Synthetic Finance Lead", "finance-lead@example.test"),
    "Monitoring and Evaluation": ("Synthetic M&E Lead", "evaluation-lead@example.test"),
    "People Operations": ("Synthetic People Lead", "people-lead@example.test"),
}


def _as_utc(value):
    return value.replace(tzinfo=timezone.utc)


def build_demo_seed():
    """Build a stable, PII-free 30-day execution history."""
    result = []
    for pipeline_index, pipeline in enumerate(PIPELINES):
        pipeline_data = {**pipeline, "runs": []}
        for day_index in range(DAY_COUNT):
            run_date = START_DATE + timedelta(days=day_index)
            for slot, hour in enumerate(SCHEDULE_HOURS):
                scheduled_for = _as_utc(datetime.combine(run_date, time(hour=hour)))
                rng = random.Random(SEED + pipeline_index * 10_000 + day_index * 10 + slot)
                rows = max(40, pipeline["base_rows"] + rng.randint(-110, 140))
                duration = rng.randint(72, 790)
                status = "succeeded"
                failure_reason = ""
                failed_step = ""
                retry_count = 0
                quality_score = rng.randint(94, 100)
                processed = rows
                inserted = int(rows * 0.81)
                updated = rows - inserted
                rejected = 0
                delay_minutes = rng.choice((0, 0, 0, 2, 4, 8, 14))
                planted_issue = ""

                if pipeline["slug"] == "attendance" and day_index == 5 and slot == 1:
                    status = "failed"
                    failure_reason = "Source login failed after the credential check."
                    failed_step = "Authenticate with attendance source"
                    retry_count = 0
                    planted_issue = "technical"
                elif pipeline["slug"] == "attendance" and day_index == 2 and slot == 0:
                    status = "failed"
                    failure_reason = "The source connection timed out after three retry attempts."
                    failed_step = "Read attendance submissions"
                    retry_count = 3
                    planted_issue = "technical"
                elif pipeline["slug"] == "donations" and day_index == 9 and slot == 0:
                    status = "failed"
                    failure_reason = "Rate limit persisted after three retry attempts."
                    failed_step = "Fetch contribution transactions"
                    retry_count = 3
                    planted_issue = "technical"
                elif pipeline["slug"] == "field-surveys" and day_index == 14 and slot == 1:
                    status = "not_started"
                    failure_reason = "The scheduled run did not start within one hour."
                    failed_step = "Scheduled run did not start"
                    planted_issue = "not_started"
                elif pipeline["slug"] == "beneficiaries" and day_index == 18 and slot == 0:
                    status = "succeeded"
                    processed = max(1, int(rows * 0.32))
                    inserted = int(processed * 0.8)
                    updated = processed - inserted
                    quality_score = 71
                    planted_issue = "row_count"
                elif pipeline["slug"] == "beneficiaries" and day_index == 22 and slot == 1:
                    status = "partial"
                    failure_reason = "Some enrolment rows were rejected because status was blank."
                    failed_step = "Validate required beneficiary fields"
                    processed = rows
                    rejected = max(2, int(rows * 0.08))
                    inserted = int((processed - rejected) * 0.8)
                    updated = processed - rejected - inserted
                    quality_score = 78
                    planted_issue = "missing_values"
                elif pipeline["slug"] == "field-surveys" and day_index == 26 and slot == 1:
                    status = "succeeded"
                    quality_score = 76
                    planted_issue = "duplicate_records"
                elif pipeline["slug"] == "field-surveys" and day_index == 28 and slot == 0:
                    status = "failed"
                    failure_reason = "The source query referenced a column that no longer exists."
                    failed_step = "Read survey submissions"
                    planted_issue = "technical"

                if not planted_issue and (day_index + pipeline_index * 3 + slot * 7) % 47 == 0:
                    status = "partial"
                    rejected = max(1, int(rows * 0.025))
                    inserted = int((rows - rejected) * 0.8)
                    updated = rows - rejected - inserted
                    quality_score = rng.randint(82, 91)
                    failure_reason = "A small number of rows failed validation."
                    failed_step = "Validate source records"

                if (
                    not planted_issue
                    and status == "succeeded"
                    and delay_minutes >= 14
                ):
                    status = "delayed"
                elif (
                    not planted_issue
                    and status == "succeeded"
                    and (day_index + pipeline_index * 2 + slot) % 31 == 0
                ):
                    status = "retried"
                    retry_count = 1
                    failure_reason = "The run succeeded after one temporary retry."

                started_at = None
                finished_at = None
                if status != "not_started":
                    started_at = scheduled_for + timedelta(minutes=delay_minutes)
                    finished_at = started_at + timedelta(seconds=duration)

                records = []
                for record_index in range(8):
                    record_date = finished_at or scheduled_for
                    if pipeline["slug"] == "field-surveys" and day_index == 29:
                        record_date -= timedelta(days=3)
                    payload = _sample_payload(pipeline["slug"], day_index, slot, record_index)
                    source_record_id = f"{pipeline['slug']}-{day_index:02d}-{slot}-{record_index:03d}"
                    if planted_issue == "missing_values" and record_index == 2:
                        payload["status"] = None
                    elif status == "partial" and rejected and record_index == 2:
                        payload[pipeline["required_fields"][0]] = None
                    if planted_issue == "duplicate_records" and record_index == 7:
                        source_record_id = f"{pipeline['slug']}-{day_index:02d}-{slot}-000"
                    records.append(
                        {
                            "record_id": f"{pipeline['slug']}-{day_index:02d}-{slot}-{record_index:03d}",
                            "source_record_id": source_record_id,
                            "payload": payload,
                            "recorded_at": record_date,
                        }
                    )

                pipeline_data["runs"].append(
                    {
                        "scheduled_for": scheduled_for,
                        "started_at": started_at,
                        "finished_at": finished_at,
                        "duration_seconds": duration if finished_at else 0,
                        "status": status,
                        "records_processed": processed
                        if status not in ("not_started", "failed")
                        else 0,
                        "records_inserted": inserted
                        if status not in ("not_started", "failed")
                        else 0,
                        "records_updated": updated
                        if status not in ("not_started", "failed")
                        else 0,
                        "records_rejected": rejected
                        if status not in ("not_started", "failed")
                        else 0,
                        "error_count": int(status in ("failed", "partial")),
                        "warning_count": int(delay_minutes >= 8 or status == "partial"),
                        "quality_score": quality_score,
                        "retry_count": retry_count,
                        "failure_reason": failure_reason,
                        "failed_step": failed_step,
                        "planted_issue": planted_issue,
                        "records": records if status not in ("not_started", "failed") else [],
                    }
                )
        result.append(pipeline_data)
    return result


def _sample_payload(slug, day_index, slot, record_index):
    code = f"{day_index + 1:02d}{slot}{record_index:03d}"
    if slug == "attendance":
        return {
            "event_code": f"EV-{code}",
            "participant_code": f"PT-{code}",
            "activity_date": (START_DATE + timedelta(days=day_index)).isoformat(),
            "present": record_index % 4 != 0,
        }
    if slug == "donations":
        return {
            "transaction_code": f"TX-{code}",
            "donor_code": f"DN-{code}",
            "amount_cents": 2500 + record_index * 375,
            "received_at": (START_DATE + timedelta(days=day_index)).isoformat(),
            "currency": "USD",
        }
    if slug == "field-surveys":
        return {
            "survey_code": f"SV-{code}",
            "enumerator_code": f"EN-{code}",
            "visit_date": (START_DATE + timedelta(days=day_index)).isoformat(),
            "region_code": f"REG-{record_index % 5 + 1}",
            "responses": 8 + record_index,
        }
    if slug == "beneficiaries":
        return {
            "beneficiary_code": f"BF-{code}",
            "enrollment_date": (START_DATE + timedelta(days=day_index)).isoformat(),
            "program_code": f"PR-{record_index % 4 + 1}",
            "status": "active" if record_index % 6 else "pending",
        }
    if slug == "volunteers":
        return {
            "volunteer_code": f"VL-{code}",
            "activity_code": f"VA-{code}",
            "hours": 1 + record_index % 6,
            "activity_date": (START_DATE + timedelta(days=day_index)).isoformat(),
        }
    return {
        "activity_code": f"PA-{code}",
        "project_code": f"PJ-{record_index % 5 + 1}",
        "activity_date": (START_DATE + timedelta(days=day_index)).isoformat(),
        "completion_status": "complete" if record_index % 3 else "in_progress",
    }
