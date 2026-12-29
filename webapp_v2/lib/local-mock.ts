import type { OrgUser } from '@/stores/authStore';
import {
  generateSyntheticPipelineDataset,
  getSyntheticExecution,
  toDashboardPipelines,
} from '@/lib/pipeline-health-data';
import {
  createLocalPipelineHealthOverview,
  type PipelineHealthOverview,
} from '@/lib/pipeline-health-monitor';
import type { Metric } from '@/types/metrics';
import type { KPI } from '@/types/kpis';
import type { Chart, ChartCreate } from '@/types/charts';
import type { Dashboard } from '@/hooks/api/useDashboards';

export const IS_LOCAL_MOCK_AUTH =
  process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_LOCAL_MOCK_AUTH !== 'false';

export const LOCAL_MOCK_AUTH_KEY = 'dalgo-local-mock-auth';
const LOCAL_PIPELINE_HEALTH_KEY = 'dalgo-local-pipeline-health';
const LOCAL_DEMO_DASHBOARDS_KEY = 'dalgo-local-dashboards';
const LOCAL_DEMO_CHARTS_KEY = 'dalgo-local-charts';
const LOCAL_LANDING_PAGE_KEY = 'dalgo-local-landing-page';

const LOCAL_MOCK_PERMISSIONS = [
  'can_view_dashboards',
  'can_create_dashboards',
  'can_edit_dashboards',
  'can_delete_dashboards',
  'can_share_dashboards',
  'can_view_charts',
  'can_create_charts',
  'can_edit_charts',
  'can_delete_charts',
  'can_share_charts',
];

const DEMO_ASSIGNEES = ['Aarav Mehta', 'Maya Iyer', 'Rohan Das', 'Nisha Rao'];

const LOCAL_KPI_DEMO_METRICS: Metric[] = [
  {
    id: 1,
    name: 'Attendance records',
    description: 'Synthetic attendance counts by reporting month.',
    schema_name: 'demo',
    table_name: 'attendance',
    column: 'participant_code',
    aggregation: 'count_distinct',
    column_expression: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 2,
    name: 'Households supported',
    description: 'Synthetic households receiving programme support.',
    schema_name: 'demo',
    table_name: 'beneficiaries',
    column: 'household_code',
    aggregation: 'count_distinct',
    column_expression: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 3,
    name: 'Volunteer hours',
    description: 'Synthetic volunteer hours recorded each month.',
    schema_name: 'demo',
    table_name: 'volunteers',
    column: 'hours',
    aggregation: 'sum',
    column_expression: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
];

const LOCAL_KPI_DEMO_KPIS: KPI[] = [
  {
    id: 1,
    name: 'People attending activities',
    metric: LOCAL_KPI_DEMO_METRICS[0],
    target_value: 500,
    direction: 'increase',
    green_threshold_pct: 90,
    amber_threshold_pct: 70,
    time_grain: 'monthly',
    time_dimension_column: 'activity_month',
    metric_type_tag: 'output',
    program_tags: ['Community programmes'],
    display_order: 0,
    extra_config: {},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-06-30T00:00:00Z',
    access_level: 'edit',
  },
  {
    id: 2,
    name: 'Households receiving support',
    metric: LOCAL_KPI_DEMO_METRICS[1],
    target_value: 240,
    direction: 'increase',
    green_threshold_pct: 90,
    amber_threshold_pct: 70,
    time_grain: 'monthly',
    time_dimension_column: 'reporting_month',
    metric_type_tag: 'outcome',
    program_tags: ['Family support'],
    display_order: 1,
    extra_config: {},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-06-30T00:00:00Z',
    access_level: 'edit',
  },
  {
    id: 3,
    name: 'Volunteer service hours',
    metric: LOCAL_KPI_DEMO_METRICS[2],
    target_value: 900,
    direction: 'increase',
    green_threshold_pct: 90,
    amber_threshold_pct: 70,
    time_grain: 'monthly',
    time_dimension_column: 'activity_month',
    metric_type_tag: 'input',
    program_tags: ['Community programmes'],
    display_order: 2,
    extra_config: {},
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-06-30T00:00:00Z',
    access_level: 'edit',
  },
];

export const LOCAL_MOCK_ORG_USER: OrgUser = {
  user_id: 999999,
  email: 'demo@dalgo.local',
  org: {
    slug: 'local-demo',
    name: 'Local Demo Workspace',
    viz_url: '',
    created_at: '2025-01-01T00:00:00Z',
  },
  active: true,
  new_role_slug: 'admin',
  permissions: LOCAL_MOCK_PERMISSIONS.map((slug) => ({ slug, name: slug })),
  landing_dashboard_id: null,
  org_default_dashboard_id: null,
  subscription_plan: 'Dalgo',
  is_platform_admin: false,
  has_seen_resource_sharing_notice: true,
};

export function hasLocalMockSession(): boolean {
  return (
    typeof window !== 'undefined' && window.localStorage.getItem(LOCAL_MOCK_AUTH_KEY) === 'true'
  );
}

export function getLocalMockApiResponse(
  path: string,
  method: string,
  body?: BodyInit | null
): unknown {
  const normalizedMethod = method.toUpperCase();
  const endpoint = new URL(path, 'http://localhost').pathname.replace(/\/+$/, '');
  if (endpoint.startsWith('/api/pipeline-health/')) {
    if (normalizedMethod === 'GET') {
      return getPipelineHealthResponse(path, endpoint);
    }
    return updatePipelineHealthDemo(endpoint, normalizedMethod, body);
  }
  if (
    endpoint.startsWith('/api/dashboards') &&
    endpoint !== '/api/dashboards/landing-page/resolve'
  ) {
    return handleLocalDashboards(endpoint, normalizedMethod, path, body);
  }
  if (endpoint.startsWith('/api/charts')) {
    if (endpoint.startsWith('/api/charts/regions') && normalizedMethod === 'GET') return [];
    return handleLocalCharts(endpoint, normalizedMethod, path, body);
  }
  if (normalizedMethod !== 'GET') {
    throw new Error(`Writes are disabled in local mock mode: ${normalizedMethod} ${path}`);
  }

  if (endpoint === '/api/kpis/program-tags') {
    return [...new Set(LOCAL_KPI_DEMO_KPIS.flatMap((kpi) => kpi.program_tags))];
  }
  if (endpoint === '/api/kpis') {
    return getLocalKpiList(path);
  }
  const kpiDataMatch = endpoint.match(/^\/api\/kpis\/(\d+)\/data$/);
  if (kpiDataMatch) {
    return getLocalKpiData(Number(kpiDataMatch[1]));
  }
  const kpiDetailMatch = endpoint.match(/^\/api\/kpis\/(\d+)$/);
  if (kpiDetailMatch) {
    return getLocalKpiDetail(Number(kpiDetailMatch[1]));
  }
  if (endpoint === '/api/metrics') {
    return {
      data: LOCAL_KPI_DEMO_METRICS,
      total: LOCAL_KPI_DEMO_METRICS.length,
      page: 1,
      page_size: LOCAL_KPI_DEMO_METRICS.length,
      total_pages: 1,
    };
  }
  if (endpoint === '/api/organizations/warehouses') {
    return {
      warehouses: [
        {
          wtype: 'postgres',
          name: 'Local Demo Warehouse',
          airbyte_destination: {
            destinationDefinitionId: 'local-demo',
            destinationId: 'local-demo',
            name: 'Local Demo Warehouse',
            destinationName: 'Postgres',
            icon: '',
            connectionConfiguration: {},
          },
          airbyte_docker_repository: '',
          airbyte_docker_image_tag: '',
        },
      ],
    };
  }
  if (endpoint === '/api/warehouse/sync_tables') {
    return [
      { schema: 'demo', name: 'attendance' },
      { schema: 'demo', name: 'volunteers' },
    ];
  }
  const tableColumnsMatch = endpoint.match(/^\/api\/warehouse\/table_columns\/([^/]+)\/([^/]+)$/);
  if (tableColumnsMatch && normalizedMethod === 'GET') {
    const tableName = tableColumnsMatch[2];
    return tableName === 'volunteers'
      ? [
          { name: 'activity_month', column_name: 'activity_month', data_type: 'text' },
          { name: 'hours', column_name: 'hours', data_type: 'integer' },
          { name: 'volunteer_id', column_name: 'volunteer_id', data_type: 'text' },
        ]
      : [
          { name: 'activity_month', column_name: 'activity_month', data_type: 'text' },
          { name: 'participant_code', column_name: 'participant_code', data_type: 'text' },
          { name: 'attendance_count', column_name: 'attendance_count', data_type: 'integer' },
        ];
  }
  const columnValuesMatch = endpoint.match(
    /^\/api\/warehouse\/column-values\/([^/]+)\/([^/]+)\/([^/]+)$/
  );
  if (columnValuesMatch && normalizedMethod === 'GET') {
    const columnName = columnValuesMatch[3];
    return columnName === 'activity_month'
      ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun']
      : ['A001', 'A002', 'A003', 'A004', 'A005', 'A006'];
  }
  const tableDataMatch = endpoint.match(/^\/api\/warehouse\/table_data\/([^/]+)\/([^/]+)$/);
  if (tableDataMatch && normalizedMethod === 'GET') {
    const tableName = tableDataMatch[2];
    return tableName === 'volunteers'
      ? [
          { activity_month: 'Jan', hours: 32, volunteer_id: 'V001' },
          { activity_month: 'Feb', hours: 37, volunteer_id: 'V002' },
          { activity_month: 'Mar', hours: 35, volunteer_id: 'V003' },
          { activity_month: 'Apr', hours: 42, volunteer_id: 'V004' },
          { activity_month: 'May', hours: 45, volunteer_id: 'V005' },
          { activity_month: 'Jun', hours: 49, volunteer_id: 'V006' },
        ]
      : [
          { activity_month: 'Jan', participant_code: 'A001', attendance_count: 18 },
          { activity_month: 'Feb', participant_code: 'A002', attendance_count: 24 },
          { activity_month: 'Mar', participant_code: 'A003', attendance_count: 21 },
          { activity_month: 'Apr', participant_code: 'A004', attendance_count: 31 },
          { activity_month: 'May', participant_code: 'A005', attendance_count: 29 },
          { activity_month: 'Jun', participant_code: 'A006', attendance_count: 38 },
        ];
  }
  const tableCountMatch = endpoint.match(/^\/api\/warehouse\/table_count\/([^/]+)\/([^/]+)$/);
  if (tableCountMatch && normalizedMethod === 'GET') {
    return { count: 6 };
  }
  const metricDetailMatch = endpoint.match(/^\/api\/metrics\/(\d+)$/);
  if (metricDetailMatch) {
    const metric = LOCAL_KPI_DEMO_METRICS.find(
      (item) => item.id === Number(metricDetailMatch[1])
    );
    if (!metric) throw new Error(`No local demo metric exists for ${metricDetailMatch[1]}`);
    return metric;
  }

  switch (endpoint) {
    case '/api/currentuserv2':
      return hasLocalMockSession() ? [LOCAL_MOCK_ORG_USER] : [];
    case '/api/organizations/flags':
      return {};
    case '/api/dbt/dbt_transform':
      return { transform_type: 'none' };
    case '/api/dashboards/landing-page/resolve':
      return getLocalLandingPage();
    case '/api/dashboard/v1':
      return toDashboardPipelines(generateSyntheticPipelineDataset());
    case '/api/alerts':
      return { data: [], total: 0, page: 1, page_size: 10, total_pages: 0 };
    case '/api/notifications/unread_count':
      return { res: 0 };
    case '/api/airbyte/v1/connections':
    case '/api/airbyte/v1/connection/schema_change':
      return [];
    case '/api/userpreferences':
      return { success: true, res: {} };
    default: {
      const runLogsMatch = endpoint.match(/^\/api\/prefect\/flow_runs\/([^/]+)\/logs$/);
      if (runLogsMatch) {
        const execution = getSyntheticExecution(
          generateSyntheticPipelineDataset(),
          runLogsMatch[1]
        );
        if (!execution) {
          throw new Error(`No local mock log exists for flow run ${runLogsMatch[1]}`);
        }

        return {
          logs: {
            logs: [
              {
                level: 20,
                message: `Synthetic demonstration run for ${execution.pipelineName}.`,
                timestamp: execution.executionStartTime,
              },
              {
                level: execution.errorCount > 0 ? 40 : 20,
                message:
                  execution.failureReason ??
                  `${execution.recordsProcessed.toLocaleString()} records processed; ${execution.recordsRejected.toLocaleString()} rejected.`,
                timestamp: execution.executionEndTime,
              },
              {
                level: 20,
                message: `Data quality score: ${execution.dataQualityScore}% (${execution.dataQualityStatus}).`,
                timestamp: execution.executionEndTime,
              },
            ],
          },
        };
      }
      throw new Error(`No local mock response is configured for GET ${path}`);
    }
  }

  function getLocalKpiList(path: string) {
    const params = new URL(path, 'http://localhost').searchParams;
    const search = params.get('search')?.toLowerCase();
    const metricType = params.get('metric_type');
    const programTag = params.get('program_tag');
    const filtered = LOCAL_KPI_DEMO_KPIS.filter(
      (kpi) =>
        (!search ||
          kpi.name.toLowerCase().includes(search) ||
          kpi.metric.name.toLowerCase().includes(search)) &&
        (!metricType || kpi.metric_type_tag === metricType) &&
        (!programTag || kpi.program_tags.includes(programTag))
    );
    const page = Math.max(1, Number(params.get('page')) || 1);
    const pageSize = Math.max(1, Number(params.get('page_size')) || 10);
    const offset = (page - 1) * pageSize;

    return {
      data: filtered.slice(offset, offset + pageSize),
      total: filtered.length,
      page,
      page_size: pageSize,
      total_pages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    };
  }

  function getLocalKpiDetail(id: number) {
    const kpi = LOCAL_KPI_DEMO_KPIS.find((item) => item.id === id);
    if (!kpi) throw new Error(`No local demo KPI exists for ${id}`);
    return kpi;
  }

  function getLocalKpiData(id: number) {
    const kpi = getLocalKpiDetail(id);
    const periods = [
      { period: 'Jan 2026', period_date: '2026-01-01', value: 305 + id * 24 },
      { period: 'Feb 2026', period_date: '2026-02-01', value: 332 + id * 21 },
      { period: 'Mar 2026', period_date: '2026-03-01', value: 351 + id * 19 },
      { period: 'Apr 2026', period_date: '2026-04-01', value: 374 + id * 16 },
      { period: 'May 2026', period_date: '2026-05-01', value: 401 + id * 13 },
      { period: 'Jun 2026', period_date: '2026-06-01', value: 418 + id * 11 },
    ];
    const currentValue = periods[periods.length - 1].value;
    const targetValue = kpi.target_value;
    const ragStatus: KPIDataStatus =
      targetValue === null
        ? 'green'
        : currentValue >= targetValue * (kpi.green_threshold_pct / 100)
          ? 'green'
          : currentValue >= targetValue * (kpi.amber_threshold_pct / 100)
            ? 'amber'
            : 'red';

    return {
      data: {
        current_value: currentValue,
        target_value: targetValue,
        direction: kpi.direction,
        rag_status: ragStatus,
        time_grain: kpi.time_grain,
        periods,
        data_last_date: '2026-06-30',
        customizations: null,
      },
      echarts_config: {
        tooltip: { trigger: 'axis' },
        xAxis: { type: 'category', data: periods.map((period) => period.period) },
        yAxis: { type: 'value' },
        series: [
          {
            type: 'line',
            smooth: true,
            data: periods.map((period) => period.value),
            areaStyle: { opacity: 0.12 },
          },
        ],
      },
    };
  }

  type KPIDataStatus = 'green' | 'amber' | 'red';

  function getPipelineHealthResponse(path: string, endpoint: string) {
    const overview = loadPipelineHealthOverview();
    refreshLocalPipelineHealthSummary(overview);
    const errorDetailMatch = endpoint.match(/^\/api\/pipeline-health\/errors\/(\d+)$/);
    if (errorDetailMatch) {
      const error = overview.errors.find((item) => item.id === Number(errorDetailMatch[1]));
      if (!error) throw new Error(`No local pipeline error exists for ${errorDetailMatch[1]}`);
      return error;
    }
    if (endpoint !== '/api/pipeline-health/overview') {
      throw new Error(`No local mock response is configured for GET ${path}`);
    }

    const params = new URL(path, 'http://localhost').searchParams;
    const errors = overview.errors.filter((error) => {
      const pipeline = params.get('pipeline');
      const teamId = params.get('team_id');
      const status = params.get('status');
      const startDate = params.get('start_date');
      const endDate = params.get('end_date');
      return (
        (!pipeline || pipeline === error.pipeline_slug || pipeline === String(error.pipeline_id)) &&
        (!teamId || teamId === String(error.team_id)) &&
        (!status || status === 'all' || status === error.status) &&
        (!startDate || error.occurred_at.slice(0, 10) >= startDate) &&
        (!endDate || error.occurred_at.slice(0, 10) <= endDate)
      );
    });
    return { ...overview, errors };
  }

  function updatePipelineHealthDemo(endpoint: string, method: string, body?: BodyInit | null) {
    if (method !== 'POST') {
      throw new Error(`Local pipeline health writes require POST: ${method} ${endpoint}`);
    }
    const overview = loadPipelineHealthOverview();
    const assignMatch = endpoint.match(/^\/api\/pipeline-health\/errors\/(\d+)\/assign$/);
    if (assignMatch) {
      const error = findLocalPipelineError(overview, Number(assignMatch[1]));
      const requestBody =
        typeof body === 'string' ? (JSON.parse(body) as { demo_view_id?: string }) : {};
      error.assignee =
        overview.view_as_options.find((option) => option.id === requestBody.demo_view_id)?.label ??
        'Demo User';
      error.status = 'in_progress';
      error.status_label = 'In progress';
      savePipelineHealthOverview(overview);
      return { success: true, error_id: error.id, status: error.status };
    }

    const rerunMatch = endpoint.match(/^\/api\/pipeline-health\/errors\/(\d+)\/rerun$/);
    if (rerunMatch) {
      const error = findLocalPipelineError(overview, Number(rerunMatch[1]));
      error.status = 'resolved';
      error.status_label = 'Resolved';
      const pipeline = overview.pipelines.find((item) => item.id === error.pipeline_id);
      if (pipeline) {
        pipeline.last_status = 'succeeded';
        const latestDay = pipeline.history[pipeline.history.length - 1];
        if (latestDay) latestDay.status = 'succeeded';
      }
      savePipelineHealthOverview(overview);
      return {
        success: true,
        run_id: 5000 + error.id,
        resolved: true,
        message: 'The sample run and checks passed; the error is resolved.',
      };
    }

    const acknowledgeMatch = endpoint.match(
      /^\/api\/pipeline-health\/alerts\/(\d+)\/acknowledge$/
    );
    if (acknowledgeMatch) {
      const alertId = Number(acknowledgeMatch[1]);
      const error = overview.errors.find((item) => item.alert_id === alertId);
      if (!error) throw new Error(`No local pipeline alert exists for ${alertId}`);
      error.alert_status = 'acknowledged';
      savePipelineHealthOverview(overview);
      return { success: true, alert_id: alertId, status: 'acknowledged' };
    }

    throw new Error(`No local mock response is configured for ${method} ${endpoint}`);
  }

  function findLocalPipelineError(overview: PipelineHealthOverview, id: number) {
    const error = overview.errors.find((item) => item.id === id);
    if (!error) throw new Error(`No local pipeline error exists for ${id}`);
    return error;
  }

  function loadPipelineHealthOverview(): PipelineHealthOverview {
    if (typeof window === 'undefined') return createLocalPipelineHealthOverview();
    const stored = window.localStorage.getItem(LOCAL_PIPELINE_HEALTH_KEY);
    if (stored) {
      const overview = JSON.parse(stored) as PipelineHealthOverview;
      let updated = false;
      overview.errors.forEach((error) => {
        if (!error.assignee) {
          error.assignee = DEMO_ASSIGNEES[error.id % DEMO_ASSIGNEES.length];
          updated = true;
        }
      });
      if (updated) savePipelineHealthOverview(overview);
      return overview;
    }
    const overview = createLocalPipelineHealthOverview();
    savePipelineHealthOverview(overview);
    return overview;
  }

  function savePipelineHealthOverview(overview: PipelineHealthOverview) {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_PIPELINE_HEALTH_KEY, JSON.stringify(overview));
    }
  }

  function handleLocalDashboards(
    endpoint: string,
    method: string,
    path: string,
    body?: BodyInit | null
  ): unknown {
    const dashboards = readLocalState<Dashboard>(LOCAL_DEMO_DASHBOARDS_KEY, []);
    const dashboardMatch = endpoint.match(/^\/api\/dashboards\/(\d+)$/);
    const dashboardRouteMatch = endpoint.match(/^\/api\/dashboards\/(\d+)(?:\/.*)?$/);
    const dashboardId = dashboardRouteMatch ? Number(dashboardRouteMatch[1]) : null;

    const personalSetMatch = endpoint.match(
      /^\/api\/dashboards\/landing-page\/set-personal\/(\d+)$/
    );
    if (personalSetMatch && method === 'POST') {
      const id = Number(personalSetMatch[1]);
      const dashboard = dashboards.find((item) => item.id === id);
      if (!dashboard) throw new Error(`No local demo dashboard exists for ${id}`);
      saveLocalLandingPage({
        dashboard_id: id,
        dashboard_title: dashboard.title,
        dashboard_type: dashboard.dashboard_type,
        source: 'personal',
      });
      return { success: true, message: 'Dashboard set as your personal landing page' };
    }

    if (endpoint === '/api/dashboards/landing-page/remove-personal' && method === 'DELETE') {
      const current = getLocalLandingPage();
      if (current.source === 'personal') {
        saveLocalLandingPage({
          dashboard_id: null,
          dashboard_title: null,
          dashboard_type: null,
          source: 'none',
        });
      }
      return { success: true, message: 'Personal landing page removed' };
    }

    const orgSetMatch = endpoint.match(
      /^\/api\/dashboards\/landing-page\/set-org-default\/(\d+)$/
    );
    if (orgSetMatch && method === 'POST') {
      const id = Number(orgSetMatch[1]);
      const dashboard = dashboards.find((item) => item.id === id);
      if (!dashboard) throw new Error(`No local demo dashboard exists for ${id}`);
      saveLocalLandingPage({
        dashboard_id: id,
        dashboard_title: dashboard.title,
        dashboard_type: dashboard.dashboard_type,
        source: 'org_default',
      });
      return { success: true, message: 'Dashboard set as the organization default' };
    }

    if (endpoint === '/api/dashboards/landing-page/remove-org-default' && method === 'DELETE') {
      const current = getLocalLandingPage();
      if (current.source === 'org_default') {
        saveLocalLandingPage({
          dashboard_id: null,
          dashboard_title: null,
          dashboard_type: null,
          source: 'none',
        });
      }
      return { success: true, message: 'Organization default removed' };
    }

    if (endpoint === '/api/dashboards' && method === 'GET') {
      const params = new URL(path, 'http://localhost').searchParams;
      const page = Math.max(1, Number(params.get('page')) || 1);
      const pageSize = Math.max(1, Number(params.get('page_size')) || 10);
      const start = (page - 1) * pageSize;
      return {
        data: dashboards.slice(start, start + pageSize),
        total: dashboards.length,
        page,
        page_size: pageSize,
        total_pages: Math.max(1, Math.ceil(dashboards.length / pageSize)),
      };
    }

    if (endpoint === '/api/dashboards' && method === 'POST') {
      const payload = parseLocalBody(body) as { title?: string; description?: string; grid_columns?: number };
      const now = new Date().toISOString();
      const id = Math.max(0, ...dashboards.map((dashboard) => dashboard.id)) + 1;
      const dashboard = {
        id,
        title: payload.title || 'Untitled Dashboard',
        description: payload.description || '',
        dashboard_type: 'native' as const,
        grid_columns: payload.grid_columns || 12,
        tabs: [],
        is_published: false,
        is_locked: false,
        is_favorite: false,
        created_by: LOCAL_MOCK_ORG_USER.email,
        org_id: 1,
        created_at: now,
        updated_at: now,
        filters: [],
        is_public: false,
        public_access_count: 0,
        access_level: 'edit' as const,
      };
      saveLocalState(LOCAL_DEMO_DASHBOARDS_KEY, [...dashboards, dashboard]);
      return dashboard;
    }

    if (dashboardId !== null) {
      const index = dashboards.findIndex((dashboard) => dashboard.id === dashboardId);
      if (index < 0) throw new Error(`No local demo dashboard exists for ${dashboardId}`);

      if (dashboardMatch && method === 'GET') return { ...dashboards[index], access_level: 'edit' };
      if (dashboardMatch && method === 'PUT') {
        const updated = {
          ...dashboards[index],
          ...parseLocalBody(body),
          updated_at: new Date().toISOString(),
        };
        dashboards[index] = updated;
        saveLocalState(LOCAL_DEMO_DASHBOARDS_KEY, dashboards);
        return updated;
      }
      if (endpoint === `/api/dashboards/${dashboardId}/lock` && method === 'POST') {
        return { lock_token: `local-demo-${dashboardId}` };
      }
      if (
        endpoint === `/api/dashboards/${dashboardId}/lock` &&
        (method === 'DELETE' || method === 'PUT')
      ) {
        return { success: true };
      }
      if (endpoint === `/api/dashboards/${dashboardId}/lock/refresh` && method === 'PUT') {
        return { success: true, lock_token: `local-demo-${dashboardId}` };
      }
      if (dashboardMatch && method === 'DELETE') {
        dashboards.splice(index, 1);
        saveLocalState(LOCAL_DEMO_DASHBOARDS_KEY, dashboards);
        return { success: true };
      }
    }

    throw new Error(`No local mock response is configured for ${method} ${path}`);
  }

  function handleLocalCharts(
    endpoint: string,
    method: string,
    path: string,
    body?: BodyInit | null
  ): unknown {
    const charts = readLocalState<Chart>(LOCAL_DEMO_CHARTS_KEY, createLocalDemoCharts());
    const chartMatch = endpoint.match(/^\/api\/charts\/(\d+)$/);
    const chartRouteMatch = endpoint.match(/^\/api\/charts\/(\d+)(?:\/.*)?$/);
    const chartId = chartRouteMatch ? Number(chartRouteMatch[1]) : null;

    if (endpoint === '/api/charts/chart-data-preview' && method === 'POST') {
      return {
        data: [
          { activity_month: 'Jan', participant_code: 18 },
          { activity_month: 'Feb', participant_code: 24 },
          { activity_month: 'Mar', participant_code: 21 },
          { activity_month: 'Apr', participant_code: 31 },
          { activity_month: 'May', participant_code: 29 },
          { activity_month: 'Jun', participant_code: 38 },
        ],
        columns: ['activity_month', 'participant_code'],
        page: 0,
        page_size: 50,
        total: 6,
      };
    }

    if (endpoint === '/api/charts/chart-data-preview/total-rows' && method === 'POST') {
      return { total_rows: 6 };
    }

    if (chartId !== null && endpoint === `/api/charts/${chartId}/data` && method === 'GET') {
      const chart = charts.find((item) => item.id === chartId);
      if (!chart) throw new Error(`No local demo chart exists for ${chartId}`);

      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
      const values =
        chart.chart_type === 'line'
          ? [32, 37, 35, 42, 45, 49]
          : [18, 24, 21, 31, 29, 38];
      const axisLabel = chart.extra_config?.x_axis_column
        ? chart.extra_config.x_axis_column.replaceAll('_', ' ')
        : 'Month';

      return {
        data: { labels: months, values },
        echarts_config: {
          tooltip: { trigger: 'axis' },
          legend: { show: false },
          grid: { left: '8%', right: '4%', bottom: '12%', containLabel: true },
          xAxis: { type: 'category', data: months, name: axisLabel },
          yAxis: { type: 'value' },
          series: [{ name: chart.title, type: chart.chart_type, data: values }],
        },
      };
    }

    if (endpoint === '/api/charts/chart-data' && method === 'POST') {
      const payload = parseLocalBody(body);
      const chartType = typeof payload.chart_type === 'string' ? payload.chart_type : 'bar';
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];
      return {
        data: { labels: months, values: [18, 24, 21, 31, 29, 38] },
        echarts_config: {
          tooltip: { trigger: 'axis' },
          xAxis: { type: 'category', data: months },
          yAxis: { type: 'value' },
          series: [{ type: chartType, data: [18, 24, 21, 31, 29, 38] }],
        },
      };
    }

    if (endpoint === '/api/charts' && method === 'GET') {
      const params = new URL(path, 'http://localhost').searchParams;
      const page = Math.max(1, Number(params.get('page')) || 1);
      const pageSize = Math.max(1, Number(params.get('page_size')) || 10);
      const search = params.get('search')?.toLowerCase();
      const chartType = params.get('chart_type');
      const filtered = charts.filter(
        (chart) =>
          (!search || chart.title.toLowerCase().includes(search)) &&
          (!chartType || chart.chart_type === chartType)
      );
      const start = (page - 1) * pageSize;
      return {
        data: filtered.slice(start, start + pageSize),
        total: filtered.length,
        page,
        page_size: pageSize,
        total_pages: Math.max(1, Math.ceil(filtered.length / pageSize)),
      };
    }

    if (endpoint === '/api/charts' && method === 'POST') {
      const payload = parseLocalBody(body) as ChartCreate;
      const now = new Date().toISOString();
      const id = Math.max(0, ...charts.map((chart) => chart.id)) + 1;
      const chart: Chart = {
        ...payload,
        id,
        extra_config: payload.extra_config,
        echarts_config: {},
        created_by: LOCAL_MOCK_ORG_USER.email,
        created_at: now,
        updated_at: now,
        is_favorite: false,
        access_level: 'edit',
      };
      saveLocalState(LOCAL_DEMO_CHARTS_KEY, [...charts, chart]);
      return chart;
    }

    if (chartId !== null) {
      const index = charts.findIndex((chart) => chart.id === chartId);
      if (index < 0) throw new Error(`No local demo chart exists for ${chartId}`);

      if (chartMatch && method === 'GET') return charts[index];
      if (chartMatch && method === 'PUT') {
        const updated = { ...charts[index], ...parseLocalBody(body), updated_at: new Date().toISOString() };
        charts[index] = updated;
        saveLocalState(LOCAL_DEMO_CHARTS_KEY, charts);
        return updated;
      }
      if (chartMatch && method === 'DELETE') {
        charts.splice(index, 1);
        saveLocalState(LOCAL_DEMO_CHARTS_KEY, charts);
        return { success: true };
      }
      if (endpoint === `/api/charts/${chartId}/favorite` && method === 'POST') {
        charts[index].is_favorite = true;
        saveLocalState(LOCAL_DEMO_CHARTS_KEY, charts);
        return charts[index];
      }
      if (endpoint === `/api/charts/${chartId}/favorite` && method === 'DELETE') {
        charts[index].is_favorite = false;
        saveLocalState(LOCAL_DEMO_CHARTS_KEY, charts);
        return charts[index];
      }
    }

    throw new Error(`No local mock response is configured for ${method} ${path}`);
  }

  function parseLocalBody(body?: BodyInit | null): Record<string, unknown> {
    if (typeof body !== 'string') return {};
    return JSON.parse(body) as Record<string, unknown>;
  }

  function getLocalLandingPage(): {
    dashboard_id: number | null;
    dashboard_title: string | null;
    dashboard_type: string | null;
    source: 'personal' | 'org_default' | 'none';
  } {
    if (typeof window === 'undefined') {
      return {
        dashboard_id: null,
        dashboard_title: null,
        dashboard_type: null,
        source: 'none',
      };
    }
    const stored = window.localStorage.getItem(LOCAL_LANDING_PAGE_KEY);
    return stored
      ? (JSON.parse(stored) as {
          dashboard_id: number | null;
          dashboard_title: string | null;
          dashboard_type: string | null;
          source: 'personal' | 'org_default' | 'none';
        })
      : {
          dashboard_id: null,
          dashboard_title: null,
          dashboard_type: null,
          source: 'none',
        };
  }

  function saveLocalLandingPage(value: {
    dashboard_id: number | null;
    dashboard_title: string | null;
    dashboard_type: string | null;
    source: 'personal' | 'org_default' | 'none';
  }) {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(LOCAL_LANDING_PAGE_KEY, JSON.stringify(value));
    }
  }

  function readLocalState<T>(key: string, fallback: T[]): T[] {
    if (typeof window === 'undefined') return fallback;
    const stored = window.localStorage.getItem(key);
    return stored ? (JSON.parse(stored) as T[]) : fallback;
  }

  function saveLocalState<T>(key: string, value: T[]) {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  }

  function createLocalDemoCharts(): Chart[] {
    const createdAt = '2026-12-01T00:00:00.000Z';
    return [
      {
        id: 9001,
        title: 'Monthly attendance',
        chart_type: 'bar',
        computation_type: 'aggregated',
        schema_name: 'demo',
        table_name: 'attendance',
        extra_config: { x_axis_column: 'activity_month', aggregate_column: 'participant_code' },
        echarts_config: {},
        created_by: LOCAL_MOCK_ORG_USER.email,
        created_at: createdAt,
        updated_at: createdAt,
        is_favorite: false,
        access_level: 'edit',
      },
      {
        id: 9002,
        title: 'Volunteer hours trend',
        chart_type: 'line',
        computation_type: 'aggregated',
        schema_name: 'demo',
        table_name: 'volunteers',
        extra_config: { x_axis_column: 'activity_month', aggregate_column: 'hours' },
        echarts_config: {},
        created_by: LOCAL_MOCK_ORG_USER.email,
        created_at: createdAt,
        updated_at: createdAt,
        is_favorite: false,
        access_level: 'edit',
      },
    ];
  }

  function refreshLocalPipelineHealthSummary(overview: PipelineHealthOverview) {
    const openErrors = overview.errors.filter((error) => error.status !== 'resolved');
    const affectedPipelineIds = new Set(openErrors.map((error) => error.pipeline_id));
    const qualityTypes = new Set([
      'freshness',
      'row_count',
      'missing_values',
      'duplicate_records',
    ]);
    overview.summary = {
      failed: openErrors.filter((error) => error.error_type === 'technical').length,
      delayed: new Set([
        ...openErrors
          .filter((error) => error.error_type === 'not_started')
          .map((error) => error.pipeline_id),
        ...overview.pipelines
          .filter((pipeline) => pipeline.last_status === 'delayed')
          .map((pipeline) => pipeline.id),
      ]).size,
      healthy: overview.pipelines.filter(
        (pipeline) =>
          !affectedPipelineIds.has(pipeline.id) &&
          ['succeeded', 'retried'].includes(pipeline.last_status)
      ).length,
      failed_data_checks: openErrors.filter((error) => qualityTypes.has(error.error_type)).length,
    };
  }
}
