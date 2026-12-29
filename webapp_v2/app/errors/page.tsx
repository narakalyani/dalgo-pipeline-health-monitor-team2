import { ErrorsDashboard } from '@/components/pipeline/errors/errors-dashboard';
import { DATA_SECTION_ROLES, RoleGuard } from '@/lib/rbac';

export default function ErrorsPage() {
  return (
    <RoleGuard roles={DATA_SECTION_ROLES}>
      <ErrorsDashboard />
    </RoleGuard>
  );
}
