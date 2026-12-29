'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CircleAlert,
  Clock3,
  RefreshCw,
  UserRoundCheck,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  acknowledgePipelineAlert,
  assignPipelineError,
  getPipelineHealthOverview,
  rerunPipelineError,
  type PipelineHealthError,
  type PipelineHealthFilters,
  type PipelineHealthOverview,
  type PipelineRunDisplayStatus,
} from '@/lib/pipeline-health-monitor';

const ERROR_STATUSES = [
  { value: 'all', label: 'All statuses' },
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'resolved', label: 'Resolved' },
];

export function ErrorsDashboard() {
  const [overview, setOverview] = useState<PipelineHealthOverview | null>(null);
  const [selectedError, setSelectedError] = useState<PipelineHealthError | null>(null);
  const [viewAs, setViewAs] = useState('data-lead');
  const [filters, setFilters] = useState<PipelineHealthFilters>({ status: 'all' });
  const [busyErrorIds, setBusyErrorIds] = useState<number[]>([]);
  const [busyAlertIds, setBusyAlertIds] = useState<number[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const result = await getPipelineHealthOverview(filters);
      setOverview(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'The pipeline health information could not load.';
      setLoadError(message);
    } finally {
      setIsLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const sortedErrors = useMemo(() => {
    return [...(overview?.errors ?? [])].sort((left, right) => {
      const leftResolved = left.status === 'resolved' ? 1 : 0;
      const rightResolved = right.status === 'resolved' ? 1 : 0;
      return (
        leftResolved - rightResolved ||
        new Date(right.occurred_at).getTime() - new Date(left.occurred_at).getTime()
      );
    });
  }, [overview?.errors]);

  const updateFilter = (name: keyof PipelineHealthFilters, value: string) => {
    setFilters((current) => ({ ...current, [name]: value || undefined }));
  };

  const handleAssign = async (error: PipelineHealthError) => {
    setBusyErrorIds((ids) => [...ids, error.id]);
    try {
      await assignPipelineError(error.id, viewAs);
      toast.success('You are assigned to this issue.');
      await refresh();
    } catch (actionError) {
      toast.error(actionError instanceof Error ? actionError.message : 'Could not assign this issue.');
    } finally {
      setBusyErrorIds((ids) => ids.filter((id) => id !== error.id));
    }
  };

  const handleRerun = async (error: PipelineHealthError) => {
    setBusyErrorIds((ids) => [...ids, error.id]);
    try {
      const result = await rerunPipelineError(error.id);
      if (result?.resolved) {
        toast.success('The sample run and checks passed. The issue is resolved.');
      } else {
        toast.warning(result?.message || 'The run finished, but checks still need attention.');
      }
      await refresh();
    } catch (actionError) {
      toast.error(actionError instanceof Error ? actionError.message : 'Could not rerun this pipeline.');
    } finally {
      setBusyErrorIds((ids) => ids.filter((id) => id !== error.id));
    }
  };

  const handleAcknowledge = async (error: PipelineHealthError) => {
    const alertId = error.alert_id;
    if (!alertId) return;
    setBusyAlertIds((ids) => [...ids, alertId]);
    try {
      await acknowledgePipelineAlert(alertId);
      toast.success('Alert acknowledged.');
      await refresh();
    } catch (actionError) {
      toast.error(actionError instanceof Error ? actionError.message : 'Could not acknowledge the alert.');
    } finally {
      setBusyAlertIds((ids) => ids.filter((id) => id !== alertId));
    }
  };

  const pipelineOptions = overview?.pipelines ?? [];
  const teamOptions = overview?.teams ?? [];

  return (
    <main className="flex h-full min-h-0 flex-col">
      <header className="flex-shrink-0 border-b bg-background px-4 py-5 sm:px-6">
        <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-start">
          <div>
            <div className="flex items-center gap-2">
              <CircleAlert className="h-6 w-6 text-red-600" aria-hidden="true" />
              <h1 className="text-2xl font-bold sm:text-3xl">Pipeline errors</h1>
            </div>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              See what needs attention across your organisation, understand the cause, and track each
              issue through resolution.
            </p>
          </div>
          <div className="w-full max-w-xs">
            <label className="mb-1 block text-xs font-medium text-muted-foreground" htmlFor="view-as">
              View as · demo only
            </label>
            <Select value={viewAs} onValueChange={setViewAs}>
              <SelectTrigger id="view-as" aria-label="View as demo user">
                <SelectValue placeholder="Choose a demo user" />
              </SelectTrigger>
              <SelectContent>
                {(overview?.view_as_options ?? []).map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
                Preview only; backend actions still use the signed-in user.
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          <Activity className="h-4 w-4" aria-hidden="true" />
          Synthetic demonstration data · fixed 30-day sample · no real personal data
        </div>
      </header>

      <section className="flex-1 overflow-y-auto p-4 sm:p-6">
        {loadError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Could not load pipeline errors: {loadError}</span>
            <Button
              variant="outline"
              size="sm"
              className="ml-auto"
              onClick={() => void refresh()}
            >
              Try again
            </Button>
          </div>
        )}

        <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <SummaryCard
            title="Failed"
            value={overview?.summary.failed ?? 0}
            detail="Technical pipeline failures"
            icon={<XCircle className="h-5 w-5" aria-hidden="true" />}
            color="red"
          />
          <SummaryCard
            title="Delayed"
            value={overview?.summary.delayed ?? 0}
            detail="Late or missed scheduled runs"
            icon={<Clock3 className="h-5 w-5" aria-hidden="true" />}
            color="amber"
          />
          <SummaryCard
            title="Healthy"
            value={overview?.summary.healthy ?? 0}
            detail="Pipelines with a healthy latest run"
            icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
            color="green"
          />
          <SummaryCard
            title="Failed data checks"
            value={overview?.summary.failed_data_checks ?? 0}
            detail="Freshness, volume and quality"
            icon={<AlertTriangle className="h-5 w-5" aria-hidden="true" />}
            color="red"
          />
        </div>

        <section aria-labelledby="history-title" className="mb-6 rounded-lg border bg-card p-4">
          <div className="mb-4 flex flex-col justify-between gap-1 sm:flex-row sm:items-end">
            <div>
              <h2 id="history-title" className="text-lg font-semibold">
                30-day pipeline history
              </h2>
              <p className="text-sm text-muted-foreground">
                Each square is a day; symbols label the daily run outcome.
              </p>
            </div>
            <HistoryLegend />
          </div>
          {isLoading && !overview ? (
            <p className="py-5 text-sm text-muted-foreground">Loading pipeline history…</p>
          ) : (
            <div className="space-y-4">
              {(overview?.pipelines ?? []).map((pipeline) => (
                <PipelineHistoryRow key={pipeline.id} pipeline={pipeline} />
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="error-list-title" className="rounded-lg border bg-card">
          <div className="flex flex-col justify-between gap-4 border-b p-4 lg:flex-row lg:items-end">
            <div>
              <h2 id="error-list-title" className="text-lg font-semibold">
                Issues
              </h2>
              <p className="text-sm text-muted-foreground">
                Open issues appear first. Details include the likely cause and a suggested fix.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:flex">
              <Select value={filters.pipeline ?? 'all'} onValueChange={(value) => updateFilter('pipeline', value === 'all' ? '' : value)}>
                <SelectTrigger className="w-full lg:w-44" aria-label="Filter by pipeline">
                  <SelectValue placeholder="All pipelines" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All pipelines</SelectItem>
                  {pipelineOptions.map((pipeline) => (
                    <SelectItem key={pipeline.id} value={pipeline.slug}>
                      {pipeline.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.team_id ?? 'all'} onValueChange={(value) => updateFilter('team_id', value === 'all' ? '' : value)}>
                <SelectTrigger className="w-full lg:w-48" aria-label="Filter by team">
                  <SelectValue placeholder="All teams" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All teams</SelectItem>
                  {teamOptions.map((team) => (
                    <SelectItem key={team.id} value={String(team.id)}>
                      {team.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filters.status ?? 'all'} onValueChange={(value) => updateFilter('status', value)}>
                <SelectTrigger className="w-full lg:w-40" aria-label="Filter by status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  {ERROR_STATUSES.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                aria-label="Start date"
                className="w-full lg:w-40"
                type="date"
                value={filters.start_date ?? ''}
                onChange={(event) => updateFilter('start_date', event.target.value)}
              />
              <Input
                aria-label="End date"
                className="w-full lg:w-40"
                type="date"
                value={filters.end_date ?? ''}
                onChange={(event) => updateFilter('end_date', event.target.value)}
              />
            </div>
          </div>

          {isLoading && !overview ? (
            <p className="p-6 text-sm text-muted-foreground">Loading issues…</p>
          ) : sortedErrors.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-green-600" aria-hidden="true" />
              <h3 className="font-medium">No issues match these filters</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Try a different pipeline, team, status or date range.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden overflow-x-auto lg:block">
                <table className="w-full min-w-[1050px] text-left text-sm">
                  <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Pipeline / error</th>
                      <th className="px-4 py-3">Problem / time</th>
                      <th className="px-4 py-3">Team / team head</th>
                      <th className="px-4 py-3">Handling</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {sortedErrors.map((error) => (
                      <tr key={error.id} className="align-top">
                        <td className="px-4 py-4">
                          <div className="font-medium">{error.pipeline}</div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {error.error_type_label}
                          </div>
                        </td>
                        <td className="max-w-sm px-4 py-4">
                          <div>{error.message}</div>
                          <time className="mt-1 block text-xs text-muted-foreground" dateTime={error.occurred_at}>
                            {formatDateTime(error.occurred_at)}
                          </time>
                        </td>
                        <td className="px-4 py-4">
                          <div>{error.team ?? 'Unassigned team'}</div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            Head: {error.team_head ?? 'Not set'}
                          </div>
                        </td>
                        <td className="px-4 py-4">{error.assignee ?? 'Not assigned'}</td>
                        <td className="px-4 py-4">
                          <ErrorStatus status={error.status} />
                        </td>
                        <td className="min-w-56 px-4 py-4">
                          <ErrorActions
                            error={error}
                            busy={busyErrorIds.includes(error.id)}
                            busyAlert={error.alert_id !== null && busyAlertIds.includes(error.alert_id)}
                            onDetails={() => setSelectedError(error)}
                            onAssign={() => void handleAssign(error)}
                            onRerun={() => void handleRerun(error)}
                            onAcknowledge={() => void handleAcknowledge(error)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="space-y-3 p-3 lg:hidden">
                {sortedErrors.map((error) => (
                  <article key={error.id} className="rounded-md border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-semibold">{error.pipeline}</h3>
                        <p className="text-xs text-muted-foreground">{error.error_type_label}</p>
                      </div>
                      <ErrorStatus status={error.status} />
                    </div>
                    <p className="mt-3 text-sm">{error.message}</p>
                    <time className="mt-1 block text-xs text-muted-foreground" dateTime={error.occurred_at}>
                      {formatDateTime(error.occurred_at)}
                    </time>
                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                      <div>
                        <dt className="text-muted-foreground">Team</dt>
                        <dd>{error.team ?? 'Unassigned'}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Team head</dt>
                        <dd>{error.team_head ?? 'Not set'}</dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-muted-foreground">Handling</dt>
                        <dd>{error.assignee ?? 'Not assigned'}</dd>
                      </div>
                    </dl>
                    <div className="mt-3">
                      <ErrorActions
                        error={error}
                        busy={busyErrorIds.includes(error.id)}
                        busyAlert={error.alert_id !== null && busyAlertIds.includes(error.alert_id)}
                        onDetails={() => setSelectedError(error)}
                        onAssign={() => void handleAssign(error)}
                        onRerun={() => void handleRerun(error)}
                        onAcknowledge={() => void handleAcknowledge(error)}
                      />
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      </section>

      <Dialog open={!!selectedError} onOpenChange={(open) => !open && setSelectedError(null)}>
        {selectedError && (
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{selectedError.pipeline}: {selectedError.error_type_label}</DialogTitle>
              <DialogDescription>
                {formatDateTime(selectedError.occurred_at)} · {selectedError.status_label}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 text-sm">
              <DetailField label="What happened" value={selectedError.message} />
              <DetailField label="Failed step" value={selectedError.failed_step || 'Not available'} />
              <DetailField
                label="Affected records"
                value={
                  selectedError.affected_record_ids.length
                    ? selectedError.affected_record_ids.join(', ')
                    : 'No individual records were identified.'
                }
              />
              <DetailField label="Likely cause" value={selectedError.likely_cause || 'Not available'} />
              <DetailField label="Suggested fix" value={selectedError.suggested_fix || 'Review the run and check results.'} />
              <div className="grid gap-3 rounded-md bg-muted/40 p-3 sm:grid-cols-2">
                <DetailField label="Team" value={selectedError.team ?? 'Unassigned'} />
                <DetailField label="Team head" value={selectedError.team_head ?? 'Not set'} />
                <DetailField label="Person handling it" value={selectedError.assignee ?? 'Not assigned'} />
                <DetailField label="Alert" value={selectedError.alert_status ?? 'No alert created'} />
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </main>
  );
}

function SummaryCard({
  title,
  value,
  detail,
  icon,
  color,
}: {
  title: string;
  value: number;
  detail: string;
  icon: ReactNode;
  color: 'red' | 'amber' | 'green';
}) {
  const colors = {
    red: 'border-l-red-600 text-red-700 bg-red-50/50',
    amber: 'border-l-amber-500 text-amber-700 bg-amber-50/50',
    green: 'border-l-green-600 text-green-700 bg-green-50/50',
  };
  return (
    <article className={`rounded-lg border border-l-4 p-3 sm:p-4 ${colors[color]}`}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide sm:text-sm">{title}</h2>
        {icon}
      </div>
      <p className="mt-2 text-2xl font-bold sm:text-3xl">{value}</p>
      <p className="mt-1 text-xs text-foreground/70">{detail}</p>
    </article>
  );
}

function HistoryLegend() {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground" aria-label="History status legend">
      <span><b className="text-red-700">×</b> Failed</span>
      <span><b className="text-amber-700">!</b> Delayed</span>
      <span><b className="text-orange-700">~</b> Partial</span>
      <span><b className="text-green-700">✓</b> Succeeded</span>
      <span><b className="text-muted-foreground">·</b> No run</span>
    </div>
  );
}

function PipelineHistoryRow({ pipeline }: { pipeline: PipelineHealthOverview['pipelines'][number] }) {
  const statusLabel = displayRunStatus(pipeline.last_status);
  return (
    <div className="grid gap-2 border-t pt-3 first:border-t-0 first:pt-0 md:grid-cols-[11rem_1fr_auto] md:items-center">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium" title={pipeline.name}>{pipeline.name}</p>
        <p className="text-xs text-muted-foreground">Latest: {statusLabel}</p>
      </div>
      <div className="overflow-x-auto">
        <div
          className="grid min-w-[30rem] gap-1"
          style={{ gridTemplateColumns: `repeat(${pipeline.history.length}, minmax(0, 1fr))` }}
          role="list"
          aria-label={`${pipeline.name} 30-day run history`}
        >
          {pipeline.history.map((day) => {
            const style = runStatusStyle(day.status);
            return (
              <span
                key={day.date}
                role="listitem"
                aria-label={`${day.date}: ${displayRunStatus(day.status)}, ${day.run_count} runs`}
                title={`${day.date}: ${displayRunStatus(day.status)} · ${day.run_count} runs`}
                className={`flex aspect-square min-h-5 items-center justify-center rounded-sm text-[10px] font-bold sm:min-h-6 ${style}`}
              >
                {runStatusSymbol(day.status)}
              </span>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-muted-foreground md:text-right">
        {pipeline.last_execution ? `Last run ${formatDateTime(pipeline.last_execution)}` : 'No executions'}
      </p>
    </div>
  );
}

function ErrorStatus({ status }: { status: PipelineHealthError['status'] }) {
  const style =
    status === 'resolved'
      ? 'border-green-200 bg-green-50 text-green-800'
      : status === 'in_progress'
        ? 'border-amber-200 bg-amber-50 text-amber-900'
        : 'border-red-200 bg-red-50 text-red-800';
  const icon =
    status === 'resolved' ? (
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
    ) : status === 'in_progress' ? (
      <UserRoundCheck className="h-3.5 w-3.5" aria-hidden="true" />
    ) : (
      <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
    );
  const label = status === 'in_progress' ? 'In progress' : status === 'resolved' ? 'Resolved' : 'Open';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-medium ${style}`}>
      {icon}
      {label}
    </span>
  );
}

function ErrorActions({
  error,
  busy,
  busyAlert,
  onDetails,
  onAssign,
  onRerun,
  onAcknowledge,
}: {
  error: PipelineHealthError;
  busy: boolean;
  busyAlert: boolean;
  onDetails: () => void;
  onAssign: () => void;
  onRerun: () => void;
  onAcknowledge: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button variant="outline" size="sm" onClick={onDetails}>
        Details
      </Button>
      {error.status !== 'resolved' && (
        <Button variant="secondary" size="sm" disabled={busy} onClick={onAssign}>
          I'm on it
        </Button>
      )}
      {error.can_rerun && error.status !== 'resolved' && (
        <Button variant="primary" size="sm" disabled={busy} onClick={onRerun}>
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          Run again
        </Button>
      )}
      {error.alert_id && error.alert_status !== 'acknowledged' && error.status !== 'resolved' && (
        <Button variant="ghost" size="sm" disabled={busyAlert} onClick={onAcknowledge}>
          Acknowledge
        </Button>
      )}
    </div>
  );
}

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h3>
      <p className="mt-1 whitespace-pre-wrap">{value}</p>
    </div>
  );
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

function displayRunStatus(status: PipelineRunDisplayStatus) {
  const names: Record<PipelineRunDisplayStatus, string> = {
    succeeded: 'Succeeded',
    failed: 'Failed',
    partial: 'Partial',
    delayed: 'Delayed',
    not_started: 'Not started',
    retried: 'Retried successfully',
    no_data: 'No run',
    running: 'Running',
  };
  return names[status];
}

function runStatusSymbol(status: PipelineRunDisplayStatus) {
  const symbols: Record<PipelineRunDisplayStatus, string> = {
    succeeded: '✓',
    failed: '×',
    partial: '~',
    delayed: '!',
    not_started: '!',
    retried: '↻',
    no_data: '·',
    running: '↻',
  };
  return symbols[status];
}

function runStatusStyle(status: PipelineRunDisplayStatus) {
  const styles: Record<PipelineRunDisplayStatus, string> = {
    succeeded: 'bg-green-100 text-green-800',
    failed: 'bg-red-100 text-red-800',
    partial: 'bg-orange-100 text-orange-800',
    delayed: 'bg-amber-100 text-amber-900',
    not_started: 'bg-amber-100 text-amber-900',
    retried: 'bg-green-100 text-green-800',
    no_data: 'bg-muted text-muted-foreground',
    running: 'bg-amber-100 text-amber-900',
  };
  return styles[status];
}
