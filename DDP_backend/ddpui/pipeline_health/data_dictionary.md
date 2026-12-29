# Pipeline health demo data dictionary

All rows created by `seed_pipeline_health_demo` belong to the dedicated
`pipeline-health-demo` organisation. Pipeline records and contact addresses are
synthetic; email addresses use the reserved `.test` domain. The generator uses
seed `20261229` and starts on `2026-11-29`, producing the same 30-day history
each time it runs.

## Tables and columns

The feature reuses Dalgo's existing organisation and user records; it does not
create duplicate authentication tables. These referenced existing tables are
not modified by the pipeline-health migration.

### `ddpui_org` (existing)

| Column | Meaning |
| --- | --- |
| `id` | Organisation identifier. |
| `name`, `slug` | Organisation display name and stable key. |
| `airbyte_workspace_id` | Optional linked Airbyte workspace. |
| `dbt_id` | Optional linked dbt configuration. |
| `viz_url`, `viz_login_type`, `dalgouser_superset_creds_key` | Existing visualisation configuration. |
| `website`, `queue_config` | Existing organisation website and task-queue settings. |
| `logo_url`, `logo_s3_key`, `logo_filename` | Existing organisation logo metadata. |
| `created_at`, `updated_at` | Organisation timestamps. |

### `ddpui_orguser` (existing)

| Column | Meaning |
| --- | --- |
| `id` | Organisation-user identifier. |
| `user_id`, `org_id`, `new_role_id` | Existing user, organisation and role references. |
| `email_verified`, `llm_optin`, `has_seen_resource_sharing_notice` | Existing account preferences. |
| `landing_dashboard_id` | Optional default dashboard. |
| `work_domain` | Existing user work-domain metadata. |
| `created_at`, `updated_at` | Organisation-user timestamps. |

### `auth_user` (existing)

| Column | Meaning |
| --- | --- |
| `id` | Django user identifier. |
| `password`, `last_login` | Existing authentication fields; no demo passwords are created. |
| `is_superuser`, `is_staff`, `is_active` | Existing account permission and active flags. |
| `username`, `first_name`, `last_name`, `email` | Existing user identity fields. |
| `date_joined` | User creation time. |

### `ddpui_orgdataflowv1` (existing pipeline reference)

| Column | Meaning |
| --- | --- |
| `id`, `org_id` | Dalgo pipeline and organisation identifiers. |
| `name`, `deployment_name`, `deployment_id` | Pipeline and Prefect deployment metadata. |
| `cron`, `dataflow_type` | Existing schedule and pipeline type. |
| `reset_conn_dataflow_id`, `clear_conn_dataflow_id` | Optional related Dalgo pipelines. |
| `meta` | Existing pipeline metadata JSON. |
| `created_at`, `updated_at` | Pipeline timestamps. |

### `pipeline_health_pipelinehealthteam`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `org_id` | Existing Dalgo organisation that owns the team. |
| `name` | Team name. |
| `head_user_id` | Optional link to an existing organisation user. |
| `head_name` | Display name for the team head; synthetic in the demo seed. |
| `head_email` | Escalation email; synthetic `.test` address in the demo seed. |
| `created_at`, `updated_at` | Creation and last-update timestamps. |

### `pipeline_health_pipelinehealthteammember`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `team_id` | Team membership belongs to. |
| `orguser_id` | Existing Dalgo organisation user in the team. |
| `created_at` | Membership creation time. |

### `pipeline_health_monitoredpipeline`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `org_id` | Owning Dalgo organisation. |
| `source_pipeline_id` | Optional link to an existing Dalgo pipeline. |
| `slug`, `name` | Stable pipeline key and display name. |
| `description` | Plain-English purpose. |
| `schedule_cron` | Schedule used for missed-run and freshness checks. |
| `required_fields` | JSON array of required source-data field names. |
| `is_demo`, `is_active` | Demo-data marker and monitoring switch. |
| `created_at`, `updated_at` | Creation and last-update timestamps. |

### `pipeline_health_pipelinecontact`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `pipeline_id` | Pipeline whose errors this contact receives. |
| `error_type` | Error category that routes to this recipient. |
| `team_id`, `orguser_id` | Optional existing team or organisation-user recipient. |
| `email` | Optional notification address; demo addresses end in `.test`. |
| `is_active` | Whether this routing entry is enabled. |
| `created_at` | Contact creation time. |

### `pipeline_health_pipelinerun`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `pipeline_id` | Pipeline that was scheduled or executed. |
| `idempotency_key` | Stable schedule-slot key preventing duplicate runs. |
| `scheduled_for`, `started_at`, `finished_at` | Scheduled, actual start and finish times. |
| `duration_seconds` | Execution duration. |
| `status` | Succeeded, failed, partial, running, delayed, not started or retried. |
| `records_processed`, `records_inserted`, `records_updated`, `records_rejected` | Row counters. |
| `error_count`, `warning_count`, `quality_score` | Execution and quality indicators. |
| `retry_count` | Number of transient-error retries attempted. |
| `failure_reason`, `failed_step` | Failure summary and stage, when applicable. |
| `is_manual` | Whether a user manually requested the execution. |
| `created_at`, `updated_at` | Creation and last-update timestamps. |

### `pipeline_health_pipelinerecord`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `run_id` | Run that produced this sample record. |
| `record_id` | Stable internal synthetic sample-row identifier. |
| `source_record_id` | Synthetic source key used by duplicate checks. |
| `payload` | JSON sample values; contains no real personal data. |
| `recorded_at` | Source-data timestamp used by freshness checks. |
| `created_at` | Row creation time. |

### `pipeline_health_pipelinecheckresult`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `pipeline_id`, `run_id` | Monitored pipeline and optional checked run. |
| `check_type` | Check category. |
| `idempotency_key` | Stable key preventing duplicate results for a problem. |
| `passed`, `message` | Check outcome and plain-English explanation. |
| `affected_records` | Number of affected records. |
| `details` | JSON diagnostic context. |
| `evaluated_at` | Check evaluation timestamp. |

### `pipeline_health_pipelineerror`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `org_id`, `pipeline_id` | Owning organisation and affected pipeline. |
| `run_id`, `check_result_id` | Optional execution and check result. |
| `team_id`, `assigned_to_id` | Owning team and assigned existing organisation user. |
| `error_type`, `severity`, `status` | Category, priority and Open/In progress/Resolved state. |
| `fingerprint` | Stable incident key used to avoid duplicate open problems. |
| `message`, `occurred_at` | Plain-English summary and incident time. |
| `failed_step` | Stage that failed, when known. |
| `affected_record_ids` | JSON list of synthetic record identifiers. |
| `likely_cause`, `suggested_fix` | Diagnostic guidance. |
| `resolved_at` | Resolution time, if resolved. |
| `created_at`, `updated_at` | Creation and last-update timestamps. |

### `pipeline_health_pipelinehealthalert`

| Column | Meaning |
| --- | --- |
| `id` | Database identifier. |
| `error_id` | One alert per incident. |
| `status` | Pending, sent, delivery failed or acknowledged. |
| `recipients` | JSON list of selected recipients. |
| `sent_at` | Initial delivery time. |
| `acknowledged_by_id`, `acknowledged_at` | Existing user and time of acknowledgement. |
| `escalation_due_at`, `escalated_at` | Two-hour escalation schedule and completion. |
| `attempt_count`, `last_error` | Delivery attempts and most recent delivery issue. |
| `delivery_details` | JSON delivery channel results. |
| `created_at`, `updated_at` | Creation and last-update timestamps. |

## Deliberately planted problems

The fixed seed includes:

| Pipeline | Approximate day/slot | Planted problem |
| --- | --- | --- |
| Attendance | Day 6, 18:00 UTC | Source login failure. |
| Attendance | Day 3, 06:00 UTC | Connection timeout after three retries. |
| Donations | Day 10, 06:00 UTC | Rate limit still failing after three retries. |
| Field surveys | Day 15, 18:00 UTC | Scheduled run never started. |
| Beneficiaries | Day 19, 06:00 UTC | Processed rows drop below half the recent average. |
| Beneficiaries | Day 23, 18:00 UTC | Required `status` value is missing and rows are rejected. |
| Field surveys | Day 27, 18:00 UTC | Duplicate source record key. |
| Field surveys | Day 29, 06:00 UTC | Source column no longer exists. |
| Field surveys | Day 30 | Source records are three days old, demonstrating stale-data detection. |

The run generator also introduces occasional small delays, warnings and partial
successes. Every generated value is repeatable because generation uses a local
random-number generator seeded from the fixed seed and schedule slot.
