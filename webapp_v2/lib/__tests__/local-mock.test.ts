import {
  getLocalMockApiResponse,
  LOCAL_MOCK_AUTH_KEY,
  LOCAL_MOCK_ORG_USER,
} from '@/lib/local-mock';

describe('local mock API', () => {
  beforeEach(() => {
    localStorage.removeItem(LOCAL_MOCK_AUTH_KEY);
    localStorage.removeItem('dalgo-local-pipeline-health');
    localStorage.removeItem('dalgo-local-dashboards');
    localStorage.removeItem('dalgo-local-charts');
    localStorage.removeItem('dalgo-local-landing-page');
  });

  it('returns no current user before the mock login is completed', () => {
    expect(getLocalMockApiResponse('/api/currentuserv2', 'GET')).toEqual([]);
  });

  it('returns the sample organization user after mock login', () => {
    localStorage.setItem(LOCAL_MOCK_AUTH_KEY, 'true');

    expect(getLocalMockApiResponse('/api/currentuserv2', 'GET')).toEqual([LOCAL_MOCK_ORG_USER]);
    expect(LOCAL_MOCK_ORG_USER.permissions.map((permission) => permission.slug)).toContain(
      'can_create_dashboards'
    );
  });

  it('serves synthetic pipeline history and logs in local demo mode', () => {
    const pipelines = getLocalMockApiResponse('/api/dashboard/v1', 'GET') as Array<{
      runs: Array<{ id: string }>;
    }>;

    expect(pipelines).toHaveLength(8);
    expect(pipelines[0].runs.length).toBeGreaterThan(50);

    const runId = pipelines[0].runs[0].id;
    const logs = getLocalMockApiResponse(
      `/api/prefect/flow_runs/${runId}/logs?offset=0&limit=100`,
      'GET'
    ) as { logs: { logs: Array<{ message: string }> } };
    expect(logs.logs.logs[0].message).toContain('Synthetic demonstration run');
  });

  it('returns an empty configured-alert list for the demo workspace', () => {
    expect(getLocalMockApiResponse('/api/alerts/?page=1&page_size=10', 'GET')).toEqual({
      data: [],
      total: 0,
      page: 1,
      page_size: 10,
      total_pages: 0,
    });
  });

  it('serves synthetic KPI, chart, tag, and metric data in local demo mode', () => {
    const kpis = getLocalMockApiResponse(
      '/api/kpis/?page=1&page_size=10',
      'GET'
    ) as { data: Array<{ name: string; program_tags: string[] }>; total: number };
    expect(kpis.total).toBe(3);
    expect(kpis.data.map((kpi) => kpi.name)).toContain('People attending activities');

    const filteredKpis = getLocalMockApiResponse(
      '/api/kpis/?search=volunteer&metric_type=input',
      'GET'
    ) as { data: Array<{ name: string }> };
    expect(filteredKpis.data.map((kpi) => kpi.name)).toEqual(['Volunteer service hours']);

    expect(getLocalMockApiResponse('/api/kpis/program-tags/', 'GET')).toEqual([
      'Community programmes',
      'Family support',
    ]);

    const metrics = getLocalMockApiResponse('/api/metrics/?page_size=50', 'GET') as {
      data: Array<{ id: number }>;
    };
    expect(metrics.data).toHaveLength(3);

    const chart = getLocalMockApiResponse('/api/kpis/1/data/', 'GET') as {
      data: { current_value: number; rag_status: string; periods: unknown[] };
      echarts_config: { series: unknown[] };
    };
    expect(chart.data).toMatchObject({ rag_status: 'amber', current_value: 429 });
    expect(chart.data.periods).toHaveLength(6);
    expect(chart.echarts_config.series).toHaveLength(1);
  });

  it('serves and updates only the synthetic pipeline health demo endpoints', () => {
    const initial = getLocalMockApiResponse(
      '/api/pipeline-health/overview',
      'GET'
    ) as {
      pipelines: Array<{ id: number; history: Array<{ run_count: number }> }>;
      errors: Array<{ id: number; status: string; assignee: string | null }>;
    };
    expect(initial.pipelines).toHaveLength(6);
    expect(initial.pipelines[0].history).toHaveLength(30);

    getLocalMockApiResponse(
      '/api/pipeline-health/errors/101/assign',
      'POST',
      JSON.stringify({ demo_view_id: 'program-owner' })
    );
    let updated = getLocalMockApiResponse('/api/pipeline-health/overview', 'GET') as typeof initial;
    expect(updated.errors.find((error) => error.id === 101)).toMatchObject({
      status: 'in_progress',
      assignee: 'Synthetic Program Owner',
    });

    const firstRun = getLocalMockApiResponse(
      '/api/pipeline-health/errors/101/rerun',
      'POST'
    ) as { run_id: number; resolved: boolean };
    const secondRun = getLocalMockApiResponse(
      '/api/pipeline-health/errors/101/rerun',
      'POST'
    ) as { run_id: number; resolved: boolean };
    updated = getLocalMockApiResponse('/api/pipeline-health/overview', 'GET') as typeof initial;
    expect(firstRun).toEqual(secondRun);
    expect(firstRun.resolved).toBe(true);
    expect(updated.errors.find((error) => error.id === 101)?.status).toBe('resolved');
    expect(updated.pipelines[0].history[29].run_count).toBe(
      initial.pipelines[0].history[29].run_count
    );
  });

  it('creates and lists browser-local demo dashboards', () => {
    const created = getLocalMockApiResponse(
      '/api/dashboards/',
      'POST',
      JSON.stringify({ title: 'My demo dashboard', grid_columns: 12 })
    ) as { id: number; title: string };

    expect(created).toMatchObject({ id: 1, title: 'My demo dashboard' });
    expect(getLocalMockApiResponse(`/api/dashboards/${created.id}/`, 'GET')).toMatchObject({
      title: 'My demo dashboard',
      access_level: 'edit',
    });
    expect(
      getLocalMockApiResponse('/api/dashboards/?page=1&page_size=10', 'GET')
    ).toMatchObject({ total: 1, data: [expect.objectContaining({ id: created.id })] });
  });

  it('sets and resolves a browser-local personal landing dashboard', () => {
    const created = getLocalMockApiResponse(
      '/api/dashboards/',
      'POST',
      JSON.stringify({ title: 'Landing demo', grid_columns: 12 })
    ) as { id: number };

    expect(
      getLocalMockApiResponse(
        `/api/dashboards/landing-page/set-personal/${created.id}`,
        'POST'
      )
    ).toMatchObject({ success: true });
    expect(getLocalMockApiResponse('/api/dashboards/landing-page/resolve', 'GET')).toMatchObject({
      dashboard_id: created.id,
      dashboard_title: 'Landing demo',
      source: 'personal',
    });
  });

  it('provides synthetic warehouse datasets and columns', () => {
    expect(getLocalMockApiResponse('/api/organizations/warehouses', 'GET')).toHaveProperty(
      'warehouses'
    );
    expect(getLocalMockApiResponse('/api/warehouse/sync_tables?fresh=1', 'GET')).toEqual([
      { schema: 'demo', name: 'attendance' },
      { schema: 'demo', name: 'volunteers' },
    ]);
    expect(
      getLocalMockApiResponse('/api/warehouse/table_columns/demo/attendance', 'GET')
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'activity_month' }),
        expect.objectContaining({ name: 'participant_code' }),
      ])
    );
  });

  it('returns a paginated synthetic chart list for the charts page', () => {
    expect(getLocalMockApiResponse('/api/charts/?page=1&page_size=10', 'GET')).toMatchObject({
      total: 2,
      data: [
        expect.objectContaining({ title: 'Monthly attendance', chart_type: 'bar' }),
        expect.objectContaining({ title: 'Volunteer hours trend', chart_type: 'line' }),
      ],
    });
  });

  it('returns synthetic chart data for charts placed on demo dashboards', () => {
    const chart = getLocalMockApiResponse('/api/charts/9001/data/', 'GET') as {
      data: { labels: string[]; values: number[] };
      echarts_config: { series: Array<{ type: string; data: number[] }> };
    };

    expect(chart.data.labels).toEqual(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']);
    expect(chart.data.values).toHaveLength(6);
    expect(chart.echarts_config.series[0]).toMatchObject({
      name: 'Monthly attendance',
      type: 'bar',
    });
  });

  it('rejects writes and unconfigured endpoints instead of contacting a backend', () => {
    expect(() => getLocalMockApiResponse('/api/unknown', 'POST')).toThrow(
      'Writes are disabled in local mock mode'
    );
    expect(() => getLocalMockApiResponse('/api/unknown', 'GET')).toThrow(
      'No local mock response is configured'
    );
  });
});
