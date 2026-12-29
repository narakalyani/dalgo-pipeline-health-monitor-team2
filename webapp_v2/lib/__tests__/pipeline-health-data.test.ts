import { generateSyntheticPipelineDataset, toDashboardPipelines } from '@/lib/pipeline-health-data';

describe('synthetic pipeline health dataset', () => {
  const now = new Date('2025-08-30T12:00:00.000Z');

  it('generates 30 days of NGO pipeline runs with varied operational outcomes', () => {
    const dataset = generateSyntheticPipelineDataset(now);
    const executions = dataset.pipelines.flatMap((pipeline) => pipeline.executions);
    const statuses = new Set(executions.map((execution) => execution.status));

    expect(dataset.pipelines).toHaveLength(8);
    expect(dataset.pipelines.map((pipeline) => pipeline.name)).toEqual(
      expect.arrayContaining([
        'Beneficiary Registration Pipeline',
        'Donor Contributions Pipeline',
        'Donation Transactions Pipeline',
        'Program Attendance Pipeline',
        'Financial Expenditure Pipeline',
        'Field Survey Data Pipeline',
        'Volunteer Activity Pipeline',
        'Inventory and Resource Distribution Pipeline',
      ])
    );
    expect(statuses).toEqual(new Set(['success', 'failed', 'delayed', 'partial', 'retried']));
    expect(executions.length).toBeGreaterThan(400);
    expect(executions.every((execution) => new Date(execution.executionStartTime) <= now)).toBe(
      true
    );
    expect(executions.every((execution) => new Date(execution.executionEndTime) <= now)).toBe(true);
    expect(
      executions.every(
        (execution) =>
          new Date(execution.executionStartTime).getTime() >=
          now.getTime() - 30 * 24 * 60 * 60 * 1000
      )
    ).toBe(true);
  });

  it('keeps each run internally consistent and maps it to the existing pipeline chart model', () => {
    const dataset = generateSyntheticPipelineDataset(now);
    const executions = dataset.pipelines.flatMap((pipeline) => pipeline.executions);

    executions.forEach((execution) => {
      expect(execution.recordsInserted + execution.recordsUpdated + execution.recordsRejected).toBe(
        execution.recordsProcessed
      );
      expect(
        new Date(execution.executionEndTime).getTime() -
          new Date(execution.executionStartTime).getTime()
      ).toBe(execution.executionDurationSeconds * 1000);
      expect(execution.dataQualityScore).toBeGreaterThanOrEqual(0);
      expect(execution.dataQualityScore).toBeLessThanOrEqual(100);

      if (execution.status === 'failed') {
        expect(execution.errorCount).toBeGreaterThan(0);
        expect(execution.failureReason).toBeTruthy();
      }
      if (execution.status === 'retried') {
        expect(execution.retryCount).toBeGreaterThan(0);
        expect(execution.errorCount).toBeGreaterThan(0);
      }
      if (execution.dataQualityStatus === 'failed') {
        expect(execution.recordsRejected).toBeGreaterThan(0);
        expect(execution.failureReason).toBeTruthy();
      }
      if (execution.status === 'delayed') {
        expect(new Date(execution.executionStartTime).getTime()).toBeGreaterThan(
          new Date(execution.scheduledExecutionTime).getTime()
        );
      }
      expect(new Date(execution.nextScheduledExecution).getTime()).toBeGreaterThan(now.getTime());
    });

    const dashboardPipelines = toDashboardPipelines(dataset);
    expect(dashboardPipelines).toHaveLength(8);
    expect(dashboardPipelines[0].runs.length).toBeGreaterThanOrEqual(58);
    expect(new Date(dashboardPipelines[0].runs[0].startTime).getTime()).toBeGreaterThan(
      new Date(dashboardPipelines[0].runs[1].startTime).getTime()
    );
  });
});
