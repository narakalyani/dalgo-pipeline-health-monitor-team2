'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Database,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { IS_LOCAL_MOCK_AUTH } from '@/lib/local-mock';
import {
  generateSyntheticPipelineDataset,
  type SyntheticPipelineDataset,
  type SyntheticPipelineExecution,
} from '@/lib/pipeline-health-data';

type RangeDays = 7 | 30;
type AlertSeverity = 'critical' | 'high' | 'medium' | 'low';

interface PipelineHealthAlertsDashboardProps {
  dataset?: SyntheticPipelineDataset;
  days?: RangeDays;
  onRangeChange?: (days: RangeDays) => void;
  compact?: boolean;
}

const NUMBER_FORMAT = new Intl.NumberFormat('en-US');
const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const DATE_TIME_FORMAT = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function getExecutions(dataset: SyntheticPipelineDataset, days: RangeDays) {
  const cutoffDate = new Date(dataset.generatedAt);
  cutoffDate.setUTCHours(0, 0, 0, 0);
  cutoffDate.setUTCDate(cutoffDate.getUTCDate() - (days - 1));
  const cutoff = cutoffDate.getTime();
  return dataset.pipelines
    .flatMap((pipeline) => pipeline.executions)
    .filter((execution) => new Date(execution.executionStartTime).getTime() >= cutoff);
}

function isSuccessful(execution: SyntheticPipelineExecution) {
  return (
    execution.status === 'success' ||
    execution.status === 'delayed' ||
    execution.status === 'retried'
  );
}

function getSeverity(execution: SyntheticPipelineExecution): AlertSeverity | null {
  if (execution.status === 'failed') return 'critical';
  if (execution.dataQualityStatus === 'failed') return 'high';
  if (execution.status === 'partial') return 'high';
  if (execution.status === 'delayed') return 'medium';
  if (execution.warningCount > 1 || execution.retryCount > 0) return 'low';
  return null;
}

function getAlertDescription(execution: SyntheticPipelineExecution): string {
  if (execution.failureReason) return execution.failureReason;
  if (execution.status === 'delayed') {
    const delayMinutes = Math.max(
      0,
      Math.round(
        (new Date(execution.executionStartTime).getTime() -
          new Date(execution.scheduledExecutionTime).getTime()) /
          60000
      )
    );
    return `Started ${delayMinutes} minutes after its scheduled time.`;
  }
  if (execution.retryCount > 0) {
    return `Completed after ${execution.retryCount} retr${execution.retryCount === 1 ? 'y' : 'ies'}.`;
  }
  return `${execution.warningCount} warning${execution.warningCount === 1 ? '' : 's'}; data quality score ${execution.dataQualityScore}%.`;
}

function getSeverityStyles(severity: AlertSeverity) {
  switch (severity) {
    case 'critical':
      return {
        label: 'Critical',
        className: 'bg-red-50 text-red-700 ring-red-200',
        icon: 'text-red-600',
      };
    case 'high':
      return {
        label: 'High',
        className: 'bg-orange-50 text-orange-700 ring-orange-200',
        icon: 'text-orange-600',
      };
    case 'medium':
      return {
        label: 'Medium',
        className: 'bg-amber-50 text-amber-700 ring-amber-200',
        icon: 'text-amber-600',
      };
    case 'low':
      return {
        label: 'Low',
        className: 'bg-sky-50 text-sky-700 ring-sky-200',
        icon: 'text-sky-600',
      };
  }
}

function getExecutionStatusStyles(status: SyntheticPipelineExecution['status']) {
  switch (status) {
    case 'failed':
      return 'bg-red-50 text-red-700';
    case 'partial':
      return 'bg-orange-50 text-orange-700';
    case 'delayed':
      return 'bg-amber-50 text-amber-700';
    case 'retried':
      return 'bg-blue-50 text-blue-700';
    default:
      return 'bg-emerald-50 text-emerald-700';
  }
}

function RangeButtons({
  value,
  onChange,
}: {
  value: RangeDays;
  onChange: (days: RangeDays) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-gray-200 bg-white p-1">
      {([7, 30] as const).map((days) => (
        <button
          key={days}
          type="button"
          onClick={() => onChange(days)}
          aria-pressed={value === days}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            value === days ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          {days} days
        </button>
      ))}
    </div>
  );
}

export function PipelineHealthOverview() {
  const dataset = useMemo(
    () => (IS_LOCAL_MOCK_AUTH ? generateSyntheticPipelineDataset() : null),
    []
  );
  const [days, setDays] = useState<RangeDays>(30);

  if (!IS_LOCAL_MOCK_AUTH || !dataset) return null;

  const executions = getExecutions(dataset, days);
  const successfulRuns = executions.filter(isSuccessful).length;
  const successRate = executions.length
    ? Math.round((successfulRuns / executions.length) * 100)
    : 0;
  const recordsProcessed = executions.reduce((total, run) => total + run.recordsProcessed, 0);
  const averageQuality = executions.length
    ? Math.round(
        executions.reduce((total, run) => total + run.dataQualityScore, 0) / executions.length
      )
    : 0;
  const healthyPipelines = dataset.pipelines.filter((pipeline) => {
    const latest = pipeline.executions[0];
    return latest && latest.status === 'success' && latest.dataQualityStatus === 'passed';
  }).length;
  const trend = Array.from({ length: days }, (_, index) => {
    const date = new Date(dataset.generatedAt);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - (days - index - 1));
    const dayRuns = executions.filter(
      (execution) =>
        new Date(execution.executionStartTime).toISOString().slice(0, 10) ===
        date.toISOString().slice(0, 10)
    );
    const dailySuccessRate = dayRuns.length
      ? Math.round((dayRuns.filter(isSuccessful).length / dayRuns.length) * 100)
      : 0;
    return {
      date,
      runCount: dayRuns.length,
      successRate: dailySuccessRate,
    };
  });

  const points = trend.map((point, index) => {
    const x = 40 + (index / Math.max(trend.length - 1, 1)) * 620;
    const y = 150 - point.successRate * 1.12;
    return { ...point, x, y };
  });

  return (
    <section className="mb-8 space-y-5" data-testid="pipeline-health-overview">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-gray-900">Pipeline health snapshot</h2>
            <span className="rounded-full bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700 ring-1 ring-inset ring-violet-200">
              Synthetic demo data
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            NGO pipeline activity and quality checks for the selected period.
          </p>
        </div>
        <RangeButtons value={days} onChange={setDays} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Pipelines"
          value={dataset.pipelines.length.toString()}
          detail={`${healthyPipelines} currently healthy`}
          icon={<Activity className="h-5 w-5 text-teal-700" />}
        />
        <KpiCard
          label="Run success rate"
          value={`${successRate}%`}
          detail={`${NUMBER_FORMAT.format(successfulRuns)} of ${NUMBER_FORMAT.format(executions.length)} runs`}
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-700" />}
        />
        <KpiCard
          label="Records processed"
          value={NUMBER_FORMAT.format(recordsProcessed)}
          detail={`Across the last ${days} days`}
          icon={<Database className="h-5 w-5 text-blue-700" />}
        />
        <KpiCard
          label="Average data quality"
          value={`${averageQuality}%`}
          detail="Across all runs in this period"
          icon={<ShieldCheck className="h-5 w-5 text-violet-700" />}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
        <section className="rounded-xl border border-gray-200 bg-white p-5 xl:col-span-3">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold text-gray-900">Run success trend</h3>
              <p className="mt-1 text-sm text-gray-500">Daily successful or recovered executions</p>
            </div>
            <span className="rounded-md bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
              {successRate}% overall
            </span>
          </div>
          <div className="w-full overflow-hidden">
            <svg
              viewBox="0 0 700 190"
              role="img"
              aria-label={`Daily run success rate over the last ${days} days`}
              className="h-48 w-full"
              preserveAspectRatio="none"
            >
              {[0, 50, 100].map((value) => {
                const y = 150 - value * 1.12;
                return (
                  <g key={value}>
                    <line x1="40" x2="660" y1={y} y2={y} stroke="#e5e7eb" strokeDasharray="4 4" />
                    <text x="4" y={y + 4} fill="#9ca3af" fontSize="11">
                      {value}%
                    </text>
                  </g>
                );
              })}
              {points.length > 1 && (
                <polyline
                  points={points.map((point) => `${point.x},${point.y}`).join(' ')}
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {points.map((point) => (
                <g key={point.date.toISOString()}>
                  <circle cx={point.x} cy={point.y} r="3.5" fill="#0f766e">
                    <title>
                      {DATE_FORMAT.format(point.date)}: {point.successRate}% success (
                      {point.runCount} runs)
                    </title>
                  </circle>
                </g>
              ))}
              {[points[0], points[Math.floor(points.length / 2)], points[points.length - 1]].map(
                (point, index) =>
                  point && (
                    <text
                      key={point.date.toISOString()}
                      x={point.x}
                      y="180"
                      textAnchor={index === 0 ? 'start' : index === 2 ? 'end' : 'middle'}
                      fill="#6b7280"
                      fontSize="11"
                    >
                      {DATE_FORMAT.format(point.date)}
                    </text>
                  )
              )}
            </svg>
          </div>
        </section>

        <PipelineHealthAlertsDashboard
          dataset={dataset}
          days={days}
          onRangeChange={setDays}
          compact
        />
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-5">
        <div className="mb-4">
          <h3 className="font-semibold text-gray-900">Latest pipeline executions</h3>
          <p className="mt-1 text-sm text-gray-500">
            Current run outcome, record reconciliation, quality checks, and next schedule.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] text-left text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                <th scope="col" className="pb-3 pr-4 font-medium">
                  Pipeline
                </th>
                <th scope="col" className="pb-3 pr-4 font-medium">
                  Status
                </th>
                <th scope="col" className="pb-3 pr-4 font-medium">
                  Last execution
                </th>
                <th scope="col" className="pb-3 pr-4 font-medium">
                  Records (processed / ins. / upd. / rej.)
                </th>
                <th scope="col" className="pb-3 pr-4 font-medium">
                  Errors / warnings
                </th>
                <th scope="col" className="pb-3 pr-4 font-medium">
                  Quality
                </th>
                <th scope="col" className="pb-3 pr-4 font-medium">
                  Next scheduled
                </th>
                <th scope="col" className="pb-3 font-medium">
                  Issue
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {dataset.pipelines.map((pipeline) => {
                const execution = pipeline.executions[0];
                if (!execution) return null;

                return (
                  <tr key={pipeline.id} className="align-top">
                    <th scope="row" className="py-3 pr-4 font-medium text-gray-900">
                      <Link
                        href={`/pipeline#pipeline-section-${encodeURIComponent(pipeline.id)}`}
                        className="hover:text-teal-700 hover:underline"
                      >
                        {pipeline.name}
                      </Link>
                      <p className="mt-1 max-w-56 font-normal text-xs leading-5 text-gray-500">
                        {pipeline.description}
                      </p>
                    </th>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex rounded-full px-2 py-1 text-xs font-medium capitalize ${getExecutionStatusStyles(execution.status)}`}
                      >
                        {execution.status}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-gray-600">
                      <span className="block">
                        {DATE_TIME_FORMAT.format(new Date(execution.executionStartTime))}
                      </span>
                      <span className="mt-1 block text-xs text-gray-400">
                        Ended {DATE_TIME_FORMAT.format(new Date(execution.executionEndTime))} ·{' '}
                        {Math.round(execution.executionDurationSeconds / 60)} min
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-gray-600">
                      {NUMBER_FORMAT.format(execution.recordsProcessed)} /{' '}
                      {NUMBER_FORMAT.format(execution.recordsInserted)} /{' '}
                      {NUMBER_FORMAT.format(execution.recordsUpdated)} /{' '}
                      {NUMBER_FORMAT.format(execution.recordsRejected)}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-gray-600">
                      {execution.errorCount} / {execution.warningCount}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4">
                      <span
                        className={`font-medium ${
                          execution.dataQualityStatus === 'failed'
                            ? 'text-red-700'
                            : execution.dataQualityStatus === 'warning'
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                        }`}
                      >
                        {execution.dataQualityScore}% · {execution.dataQualityStatus}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-4 text-gray-600">
                      {DATE_TIME_FORMAT.format(new Date(pipeline.nextScheduledExecution))}
                    </td>
                    <td
                      className="max-w-64 py-3 text-xs leading-5 text-gray-600"
                      title={execution.failureReason ?? undefined}
                    >
                      {execution.failureReason ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}

export function PipelineHealthAlertsDashboard({
  dataset: suppliedDataset,
  days: suppliedDays,
  onRangeChange,
  compact = false,
}: PipelineHealthAlertsDashboardProps) {
  const dataset = useMemo(
    () => suppliedDataset ?? (IS_LOCAL_MOCK_AUTH ? generateSyntheticPipelineDataset() : null),
    [suppliedDataset]
  );
  const [internalDays, setInternalDays] = useState<RangeDays>(7);
  const days = suppliedDays ?? internalDays;
  if (!IS_LOCAL_MOCK_AUTH || !dataset) return null;

  const executions = getExecutions(dataset, days);
  const alerts = executions
    .map((execution) => ({
      execution,
      severity: getSeverity(execution),
    }))
    .filter((alert): alert is { execution: SyntheticPipelineExecution; severity: AlertSeverity } =>
      Boolean(alert.severity)
    )
    .sort(
      (first, second) =>
        new Date(second.execution.executionStartTime).getTime() -
        new Date(first.execution.executionStartTime).getTime()
    );

  const visibleAlerts = alerts.slice(0, compact ? 5 : 8);
  const updateDays = onRangeChange ?? setInternalDays;

  return (
    <section
      className={`rounded-xl border border-gray-200 bg-white ${compact ? 'p-5 xl:col-span-2' : 'p-5'}`}
      data-testid="pipeline-health-alerts"
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-gray-900">
              {compact ? 'Recent pipeline alerts' : 'Pipeline incident dashboard'}
            </h2>
            <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-700 ring-1 ring-inset ring-violet-200">
              Synthetic
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500">
            {alerts.length} warning{alerts.length === 1 ? '' : 's'} or incidents in the last {days}{' '}
            days
          </p>
        </div>
        <RangeButtons value={days} onChange={updateDays} />
      </div>

      <div className="mb-4 flex items-start gap-2 rounded-lg border border-violet-100 bg-violet-50/70 px-3 py-2.5 text-xs leading-5 text-violet-800">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Synthetic demonstration data generated locally. It does not represent live Dalgo or
          production pipeline activity.
        </p>
      </div>

      {visibleAlerts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-200 px-4 py-8 text-center text-sm text-gray-500">
          No pipeline alerts in this period.
        </div>
      ) : (
        <div className="divide-y divide-gray-100">
          {visibleAlerts.map(({ execution, severity }) => {
            const styles = getSeverityStyles(severity);
            const Icon =
              severity === 'critical' || severity === 'high'
                ? AlertTriangle
                : severity === 'medium'
                  ? Clock3
                  : ShieldAlert;

            return (
              <article key={execution.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${styles.icon}`} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900">{execution.pipelineName}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${styles.className}`}
                    >
                      {styles.label}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">{getAlertDescription(execution)}</p>
                  <p className="mt-1 text-xs text-gray-400">
                    {DATE_TIME_FORMAT.format(new Date(execution.executionStartTime))} ·{' '}
                    {NUMBER_FORMAT.format(execution.recordsProcessed)} records ·{' '}
                    {execution.dataQualityScore}% quality
                  </p>
                </div>
                <Link
                  href={`/pipeline#pipeline-section-${encodeURIComponent(execution.pipelineId)}`}
                  className="shrink-0 self-center text-xs font-medium text-teal-700 hover:text-teal-900 hover:underline"
                >
                  View pipeline
                </Link>
              </article>
            );
          })}
        </div>
      )}
      {alerts.length > visibleAlerts.length && (
        <p className="mt-4 border-t border-gray-100 pt-3 text-xs text-gray-500">
          Showing the latest {visibleAlerts.length} of {alerts.length} pipeline events.
        </p>
      )}
    </section>
  );
}

function KpiCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-gray-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">{value}</p>
          <p className="mt-1 text-xs text-gray-500">{detail}</p>
        </div>
        <div className="rounded-lg bg-gray-50 p-2.5">{icon}</div>
      </div>
    </div>
  );
}
