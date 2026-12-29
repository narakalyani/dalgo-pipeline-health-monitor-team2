from django.apps import AppConfig


class PipelineHealthConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "ddpui.pipeline_health"
    label = "pipeline_health"
    verbose_name = "Pipeline health monitor"

    def ready(self):
        from ddpui.pipeline_health import signals  # noqa: F401
