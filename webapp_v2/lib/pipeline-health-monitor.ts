import { apiGet, apiPost } from '@/lib/api';

export type PipelineRunDisplayStatus =
  | 'succeeded'
  | 'failed'
  | 'partial'
  | 'delayed'
  | 'not_started'
  | 'retried'
  | 'running'
  | 'no_data';

export type PipelineHealthErrorType =
  | 'technical'
  | 'not_started'
  | 'freshness'
  | 'row_count'
  | 'missing_values'
  | 'duplicate_records';

export type PipelineHealthErrorStatus = 'open' | 'in_progress' | 'resolved';

export interface PipelineHealthHistoryDay {
  date: string;
  status: PipelineRunDisplayStatus;
  run_count: number;
}

export interface PipelineHealthPipeline {
  id: number;
  slug: string;
  name: string;
  description: string;
  schedule_cron: string;
  last_execution: string | null;
  last_status: PipelineRunDisplayStatus;
  history: PipelineHealthHistoryDay[];
  is_demo: boolean;
}

export interface PipelineHealthError {
  id: number;
  pipeline_id: number;
  pipeline: string;
  pipeline_slug: string;
  error_type: PipelineHealthErrorType;
  error_type_label: string;
  severity: string;
  message: string;
  occurred_at: string;
  status: PipelineHealthErrorStatus;
  status_label: string;
  team_id: number | null;
  team: string | null;
  team_head: string | null;
  assignee: string | null;
  failed_step: string;
  affected_record_ids: string[];
  likely_cause: string;
  suggested_fix: string;
  run_id: number | null;
  alert_id: number | null;
  alert_status: string | null;
  can_rerun: boolean;
}

export interface PipelineHealthOverview {
  generated_at: string;
  summary: {
    failed: number;
    delayed: number;
    healthy: number;
    failed_data_checks: number;
  };
  pipelines: PipelineHealthPipeline[];
  teams: Array<{ id: number; name: string; head_name: string | null }>;
  errors: PipelineHealthError[];
  view_as_options: Array<{ id: string; label: string }>;
}

export interface PipelineHealthFilters {
  pipeline?: string;
  team_id?: string;
  status?: string;
  start_date?: string;
  end_date?: string;
}

const ENDPOINT = '/api/pipeline-health';

export async function getPipelineHealthOverview(
  filters: PipelineHealthFilters = {}
): Promise<PipelineHealthOverview> {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  const serializedParams = params.toString();
  const query = serializedParams ? `?${serializedParams}` : '';
  return (await apiGet(`${ENDPOINT}/overview${query}`)) as PipelineHealthOverview;
}

export function assignPipelineError(errorId: number, demoViewId?: string) {
  return apiPost(`${ENDPOINT}/errors/${errorId}/assign`, { demo_view_id: demoViewId });
}

export function rerunPipelineError(errorId: number) {
  return apiPost(`${ENDPOINT}/errors/${errorId}/rerun`, {});
}

export function acknowledgePipelineAlert(alertId: number) {
  return apiPost(`${ENDPOINT}/alerts/${alertId}/acknowledge`, {});
}

const DEMO_TEAMS = [
  { id: 1, name: 'Data Engineering', head_name: 'Synthetic Data Lead' },
  { id: 2, name: 'Program Operations', head_name: 'Synthetic Program Lead' },
  { id: 3, name: 'Finance Data', head_name: 'Synthetic Finance Lead' },
  { id: 4, name: 'Monitoring and Evaluation', head_name: 'Synthetic M&E Lead' },
];

const PIPELINE_DEFINITIONS = [
  ['attendance', 'Attendance', 'Program attendance submissions from community sites.'],
  ['donations', 'Donations', 'Donation pledges and verified contribution records.'],
  ['field-surveys', 'Field surveys', 'Field survey submissions collected by program teams.'],
  ['beneficiaries', 'Beneficiaries', 'Beneficiary enrolment and programme participation.'],
  ['volunteers', 'Volunteers', 'Volunteer activity and verified service-hour records.'],
  ['project-activities', 'Project activities', 'Project delivery and milestone records.'],
] as const;

function dailyStatus(slug: string, index: number): PipelineRunDisplayStatus {
  if (
    (slug === 'attendance' && index === 5) ||
    (slug === 'donations' && index === 9) ||
    (slug === 'field-surveys' && index === 28)
  ) {
    return 'failed';
  }
  if (slug === 'field-surveys' && index === 14) return 'delayed';
  if (
    (slug === 'beneficiaries' && (index === 18 || index === 22)) ||
    (index + slug.length) % 47 === 0
  ) {
    return 'partial';
  }
  if ((index * 3 + slug.length) % 13 === 0) return 'delayed';
  if ((index + slug.length) % 17 === 0) return 'retried';
  return 'succeeded';
}

export function createLocalPipelineHealthOverview(): PipelineHealthOverview {
  const start = new Date('2026-11-29T00:00:00.000Z');
  const pipelines = PIPELINE_DEFINITIONS.map(([slug, name, description], pipelineIndex) => {
    const history = Array.from({ length: 30 }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + index);
      const status = dailyStatus(slug, index);
      return {
        date: date.toISOString().slice(0, 10),
        status,
        run_count: slug === 'field-surveys' && index === 14 ? 1 : 2,
      };
    });
    const last = history[history.length - 1];
    return {
      id: pipelineIndex + 1,
      slug,
      name,
      description,
      schedule_cron: '0 6,18 * * *',
      last_execution: `${last.date}T18:12:00Z`,
      last_status: last.status,
      history,
      is_demo: true,
    };
  });

  const makeError = (
    id: number,
    pipelineId: number,
    errorType: PipelineHealthErrorType,
    errorTypeLabel: string,
    message: string,
    occurredAt: string,
    teamId: number,
    team: string,
    teamHead: string,
    failedStep: string,
    records: string[],
    likelyCause: string,
    suggestedFix: string
  ): PipelineHealthError => ({
    id,
    pipeline_id: pipelineId,
    pipeline: pipelines[pipelineId - 1].name,
    pipeline_slug: pipelines[pipelineId - 1].slug,
    error_type: errorType,
    error_type_label: errorTypeLabel,
    severity: errorType === 'technical' ? 'critical' : 'high',
    message,
    occurred_at: occurredAt,
    status: 'open',
    status_label: 'Open',
    team_id: teamId,
    team,
    team_head: teamHead,
    assignee: ['Aarav Mehta', 'Maya Iyer', 'Rohan Das', 'Nisha Rao'][id % 4],
    failed_step: failedStep,
    affected_record_ids: records,
    likely_cause: likelyCause,
    suggested_fix: suggestedFix,
    run_id: 1000 + id,
    alert_id: 2000 + id,
    alert_status: 'sent',
    can_rerun: true,
  });

  const errors: PipelineHealthError[] = [
    makeError(
      101,
      1,
      'technical',
      'Technical failure',
      'Source login failed after the credential check.',
      '2026-12-04T18:14:00Z',
      1,
      'Data Engineering',
      'Synthetic Data Lead',
      'Authenticate with attendance source',
      [],
      'The source session expired or access was temporarily rejected.',
      'Check the source connection and authentication, then run the pipeline again.'
    ),
    makeError(
      109,
      1,
      'technical',
      'Technical failure',
      'The source connection timed out after three retry attempts.',
      '2026-12-01T06:16:00Z',
      1,
      'Data Engineering',
      'Synthetic Data Lead',
      'Read attendance submissions',
      [],
      'The source service did not respond within the connection time limit.',
      'Check source availability and network connectivity, then run the sample pipeline again.'
    ),
    makeError(
      102,
      2,
      'technical',
      'Technical failure',
      'Rate limit persisted after three retry attempts.',
      '2026-12-08T06:16:00Z',
      3,
      'Finance Data',
      'Synthetic Finance Lead',
      'Fetch contribution transactions',
      [],
      'The source API kept returning a rate-limit response.',
      'Check the source rate limit and retry after its cooldown window.'
    ),
    makeError(
      103,
      3,
      'not_started',
      'Run not started',
      'The scheduled run did not start within one hour.',
      '2026-12-13T19:00:00Z',
      4,
      'Monitoring and Evaluation',
      'Synthetic M&E Lead',
      'Scheduled run did not start',
      [],
      'The scheduler or execution worker did not pick up the run.',
      'Check the scheduler and worker queue, then start the sample run again.'
    ),
    makeError(
      104,
      4,
      'row_count',
      'Low row count',
      'This run processed fewer than half the recent average number of records.',
      '2026-12-17T06:14:00Z',
      2,
      'Program Operations',
      'Synthetic Program Lead',
      'Compare rows with the recent baseline',
      [],
      'A source filter or date range may have excluded expected enrolments.',
      'Compare source filters and date bounds with the previous seven runs.'
    ),
    makeError(
      105,
      4,
      'missing_values',
      'Required values missing',
      'One sampled enrolment record is missing the required status value.',
      '2026-12-21T18:13:00Z',
      2,
      'Program Operations',
      'Synthetic Program Lead',
      'Validate required beneficiary fields',
      ['beneficiaries-22-1-002'],
      'The source submitted an enrolment without its programme status.',
      'Correct the source mapping or required value, then rerun the quality checks.'
    ),
    makeError(
      106,
      3,
      'duplicate_records',
      'Duplicate records',
      'A source survey record key appears more than once.',
      '2026-12-25T18:14:00Z',
      4,
      'Monitoring and Evaluation',
      'Synthetic M&E Lead',
      'Check source record keys',
      ['field-surveys-26-1-000'],
      'The same source survey key was included twice in one delivery.',
      'Deduplicate the source using its stable record key and rerun the checks.'
    ),
    makeError(
      107,
      3,
      'technical',
      'Technical failure',
      'The source query referenced a column that no longer exists.',
      '2026-12-27T06:14:00Z',
      1,
      'Data Engineering',
      'Synthetic Data Lead',
      'Read survey submissions',
      [],
      'The source schema changed after the pipeline query was configured.',
      'Update the source mapping for the renamed column and rerun the pipeline.'
    ),
    makeError(
      108,
      3,
      'freshness',
      'Data is stale',
      'The newest survey data is older than the expected schedule window.',
      '2026-12-25T18:14:00Z',
      1,
      'Data Engineering',
      'Synthetic Data Lead',
      'Check source delivery freshness',
      [],
      'The latest upstream survey export arrived several days late.',
      'Check the upstream export and load a current source file.'
    ),
  ];

  return {
    generated_at: '2026-12-29T00:18:00+05:30',
    summary: { failed: 4, delayed: 1, healthy: 2, failed_data_checks: 4 },
    pipelines,
    teams: DEMO_TEAMS,
    errors,
    view_as_options: [
      { id: 'data-lead', label: 'Synthetic Data Lead' },
      { id: 'program-owner', label: 'Synthetic Program Owner' },
      { id: 'evaluation-lead', label: 'Synthetic M&E Lead' },
    ],
  };
}
