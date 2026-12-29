import type { DashboardPipeline } from '@/types/pipeline';

export type SyntheticExecutionStatus = 'success' | 'failed' | 'delayed' | 'partial' | 'retried';
export type SyntheticQualityStatus = 'passed' | 'warning' | 'failed';

export interface SyntheticPipelineExecution {
  id: string;
  pipelineId: string;
  pipelineName: string;
  description: string;
  scheduledExecutionTime: string;
  lastExecutionTime: string;
  executionStartTime: string;
  executionEndTime: string;
  executionDurationSeconds: number;
  status: SyntheticExecutionStatus;
  recordsProcessed: number;
  recordsInserted: number;
  recordsUpdated: number;
  recordsRejected: number;
  errorCount: number;
  warningCount: number;
  dataQualityScore: number;
  dataQualityStatus: SyntheticQualityStatus;
  retryCount: number;
  nextScheduledExecution: string;
  failureReason: string | null;
}

export interface SyntheticPipeline {
  id: string;
  name: string;
  description: string;
  schedule: string;
  lastExecutionTime: string;
  latestStatus: SyntheticExecutionStatus;
  nextScheduledExecution: string;
  executions: SyntheticPipelineExecution[];
}

export interface SyntheticPipelineDataset {
  generatedAt: string;
  windowStart: string;
  windowEnd: string;
  pipelines: SyntheticPipeline[];
}

const DAY_IN_MS = 24 * 60 * 60 * 1000;
const RUN_HOURS_UTC = [6, 18];

const PIPELINE_DEFINITIONS = [
  {
    id: 'beneficiary-registration',
    name: 'Beneficiary Registration Pipeline',
    description: 'Validates and syncs beneficiary enrollment and household records.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
  {
    id: 'donor-contributions',
    name: 'Donor Contributions Pipeline',
    description: 'Reconciles donor pledges, receipts, and contribution history.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
  {
    id: 'donation-transactions',
    name: 'Donation Transactions Pipeline',
    description: 'Loads donation transactions and checks payment references.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
  {
    id: 'program-attendance',
    name: 'Program Attendance Pipeline',
    description: 'Combines attendance submissions from community programs.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
  {
    id: 'financial-expenditure',
    name: 'Financial Expenditure Pipeline',
    description: 'Imports grant expenditure and checks budget classifications.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
  {
    id: 'field-survey-data',
    name: 'Field Survey Data Pipeline',
    description: 'Validates field survey submissions and location metadata.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
  {
    id: 'volunteer-activity',
    name: 'Volunteer Activity Pipeline',
    description: 'Consolidates volunteer hours, events, and service activities.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
  {
    id: 'inventory-resource-distribution',
    name: 'Inventory and Resource Distribution Pipeline',
    description: 'Tracks inventory movements and aid distributions to communities.',
    schedule: 'Daily at 06:00 and 18:00 UTC',
  },
] as const;

type DemoOutcome = 'success' | 'failed' | 'delayed' | 'partial' | 'quality-failure' | 'retried';

const FAILURE_REASONS = [
  'Source API returned HTTP 503 while loading records.',
  'Warehouse connection timed out before the final batch completed.',
  'Required source fields were missing from the latest partner export.',
  'Rejected records exceeded the configured data-quality threshold.',
];

function stableValue(seed: number, min: number, max: number): number {
  return min + (seed % (max - min + 1));
}

function outcomeFor(dayOffset: number, pipelineIndex: number, runSlot: number): DemoOutcome {
  if (dayOffset === 1 && runSlot === 1) {
    return (
      [
        'failed',
        'quality-failure',
        'delayed',
        'partial',
        'retried',
        'success',
        'success',
        'success',
      ] as const
    )[pipelineIndex];
  }

  if (dayOffset === 0 && runSlot === 0) {
    return (
      [
        'failed',
        'quality-failure',
        'delayed',
        'partial',
        'retried',
        'success',
        'success',
        'success',
      ] as const
    )[pipelineIndex];
  }

  const outcomeIndex = (dayOffset * 7 + pipelineIndex * 11 + runSlot * 5) % 20;
  if (outcomeIndex === 0) return 'failed';
  if (outcomeIndex === 1) return 'quality-failure';
  if (outcomeIndex === 2) return 'partial';
  if (outcomeIndex === 3) return 'delayed';
  if (outcomeIndex === 4) return 'retried';
  return 'success';
}

function getRejectedRate(outcome: DemoOutcome, seed: number): number {
  switch (outcome) {
    case 'quality-failure':
      return stableValue(seed, 12, 24) / 100;
    case 'partial':
      return stableValue(seed, 3, 8) / 100;
    case 'failed':
      return stableValue(seed, 2, 9) / 100;
    case 'delayed':
      return stableValue(seed, 0, 3) / 100;
    case 'retried':
      return stableValue(seed, 0, 2) / 100;
    default:
      return stableValue(seed, 0, 1) / 100;
  }
}

function getWarningCount(outcome: DemoOutcome, seed: number): number {
  if (outcome === 'partial' || outcome === 'delayed') return stableValue(seed, 1, 4);
  if (outcome === 'quality-failure') return stableValue(seed, 2, 5);
  if (outcome === 'success' && seed % 9 === 0) return stableValue(seed, 1, 2);
  return 0;
}

function getQualityStatus(outcome: DemoOutcome, warningCount: number): SyntheticQualityStatus {
  if (outcome === 'failed' || outcome === 'quality-failure') return 'failed';
  if (outcome !== 'success' || warningCount > 0) return 'warning';
  return 'passed';
}

function getQualityScore(
  outcome: DemoOutcome,
  qualityStatus: SyntheticQualityStatus,
  seed: number
): number {
  if (outcome === 'failed') return stableValue(seed, 56, 73);
  if (outcome === 'quality-failure') return stableValue(seed, 61, 78);
  if (outcome === 'partial') return stableValue(seed, 81, 92);
  if (qualityStatus === 'warning') return stableValue(seed, 90, 97);
  return stableValue(seed, 97, 100);
}

function getFailureReason(
  outcome: DemoOutcome,
  seed: number,
  recordsRejected: number
): string | null {
  if (outcome === 'failed') return FAILURE_REASONS[seed % 3];
  if (outcome === 'quality-failure') return FAILURE_REASONS[3];
  if (outcome === 'partial') {
    return `${recordsRejected.toLocaleString()} records failed validation and were quarantined.`;
  }
  return null;
}

function getNextScheduledExecution(now: Date): Date {
  const next = new Date(now);
  next.setUTCHours(0, 0, 0, 0);
  const nextRunHour = RUN_HOURS_UTC.find((hour) => {
    const scheduled = new Date(next);
    scheduled.setUTCHours(hour);
    return scheduled.getTime() > now.getTime();
  });

  if (nextRunHour === undefined) {
    next.setUTCDate(next.getUTCDate() + 1);
    next.setUTCHours(RUN_HOURS_UTC[0]);
  } else {
    next.setUTCHours(nextRunHour);
  }

  return next;
}

function createExecution(
  pipeline: (typeof PIPELINE_DEFINITIONS)[number],
  pipelineIndex: number,
  dayOffset: number,
  runSlot: number,
  now: Date,
  nextScheduledExecution: string
): SyntheticPipelineExecution | null {
  const scheduledStart = new Date(now);
  scheduledStart.setUTCDate(scheduledStart.getUTCDate() - dayOffset);
  scheduledStart.setUTCHours(RUN_HOURS_UTC[runSlot], 0, 0, 0);

  const seed = dayOffset * 97 + pipelineIndex * 31 + runSlot * 13;
  const outcome = outcomeFor(dayOffset, pipelineIndex, runSlot);
  const delayMinutes = outcome === 'delayed' ? stableValue(seed, 24, 97) : stableValue(seed, 0, 8);
  const startTime = new Date(scheduledStart.getTime() + delayMinutes * 60 * 1000);
  const durationSeconds = stableValue(seed * 3, 78, 850);
  const endTime = new Date(startTime.getTime() + durationSeconds * 1000);

  if (endTime.getTime() > now.getTime()) return null;

  const recordsProcessed = stableValue(seed * 17, 840, 18500);
  const rejectedRate = getRejectedRate(outcome, seed);
  const recordsRejected =
    rejectedRate === 0 ? 0 : Math.max(1, Math.round(recordsProcessed * rejectedRate));
  const recordsInserted = Math.round((recordsProcessed - recordsRejected) * 0.72);
  const recordsUpdated = recordsProcessed - recordsRejected - recordsInserted;
  const errorCount = outcome === 'failed' ? stableValue(seed, 1, 4) : outcome === 'retried' ? 1 : 0;
  const warningCount = getWarningCount(outcome, seed);
  const retryCount = outcome === 'retried' ? stableValue(seed, 1, 2) : 0;
  const dataQualityStatus = getQualityStatus(outcome, warningCount);
  const dataQualityScore = getQualityScore(outcome, dataQualityStatus, seed);
  const failureReason = getFailureReason(outcome, seed, recordsRejected);
  const dayStamp = scheduledStart.toISOString().slice(0, 10);

  return {
    id: `demo-${pipeline.id}-${dayStamp}-${runSlot}`,
    pipelineId: pipeline.id,
    pipelineName: pipeline.name,
    description: pipeline.description,
    scheduledExecutionTime: scheduledStart.toISOString(),
    lastExecutionTime: endTime.toISOString(),
    executionStartTime: startTime.toISOString(),
    executionEndTime: endTime.toISOString(),
    executionDurationSeconds: durationSeconds,
    status: outcome === 'quality-failure' ? 'partial' : outcome,
    recordsProcessed,
    recordsInserted,
    recordsUpdated,
    recordsRejected,
    errorCount,
    warningCount,
    dataQualityScore,
    dataQualityStatus,
    retryCount,
    nextScheduledExecution,
    failureReason,
  };
}

export function generateSyntheticPipelineDataset(now: Date = new Date()): SyntheticPipelineDataset {
  const nextScheduledExecution = getNextScheduledExecution(now).toISOString();
  const pipelines = PIPELINE_DEFINITIONS.map((definition, pipelineIndex) => {
    const executions: SyntheticPipelineExecution[] = [];

    for (let dayOffset = 29; dayOffset >= 0; dayOffset -= 1) {
      for (let runSlot = 0; runSlot < RUN_HOURS_UTC.length; runSlot += 1) {
        const execution = createExecution(
          definition,
          pipelineIndex,
          dayOffset,
          runSlot,
          now,
          nextScheduledExecution
        );
        if (execution) executions.push(execution);
      }
    }

    executions.sort(
      (first, second) =>
        new Date(second.executionStartTime).getTime() - new Date(first.executionStartTime).getTime()
    );
    const latestExecution = executions[0];

    return {
      ...definition,
      lastExecutionTime: latestExecution?.lastExecutionTime ?? '',
      latestStatus: latestExecution?.status ?? 'success',
      nextScheduledExecution,
      executions,
    };
  });

  return {
    generatedAt: now.toISOString(),
    windowStart: new Date(now.getTime() - 30 * DAY_IN_MS).toISOString(),
    windowEnd: now.toISOString(),
    pipelines,
  };
}

export function toDashboardPipelines(dataset: SyntheticPipelineDataset): DashboardPipeline[] {
  return dataset.pipelines.map((pipeline) => ({
    id: pipeline.id,
    deploymentName: pipeline.id,
    name: pipeline.name,
    status: pipeline.latestStatus,
    lock: false,
    lastRun: { startTime: pipeline.lastExecutionTime },
    runs: pipeline.executions.map((execution) => ({
      id: execution.id,
      name: `${pipeline.id} run`,
      status: execution.status === 'failed' ? 'FAILED' : 'COMPLETED',
      state_name:
        execution.status === 'failed'
          ? 'Failed'
          : execution.dataQualityStatus === 'failed' || execution.status === 'partial'
            ? 'DBT_TEST_FAILED'
            : 'Completed',
      startTime: execution.executionStartTime,
      totalRunTime: execution.executionDurationSeconds,
    })),
  }));
}

export function getSyntheticExecution(dataset: SyntheticPipelineDataset, id: string) {
  for (const pipeline of dataset.pipelines) {
    const execution = pipeline.executions.find((candidate) => candidate.id === id);
    if (execution) return execution;
  }
  return null;
}
