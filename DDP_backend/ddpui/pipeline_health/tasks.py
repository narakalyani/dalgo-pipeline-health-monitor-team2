import logging
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from ddpui.celery import app
from ddpui.pipeline_health.checks import evaluate_pipeline_health
from ddpui.pipeline_health.constants import PipelineErrorStatus
from ddpui.pipeline_health.delivery import PipelineDeliveryError, deliver_pipeline_alert
from ddpui.pipeline_health.models import PipelineHealthAlert


logger = logging.getLogger(__name__)


@app.task(name="pipeline_health.evaluate_checks")
def evaluate_pipeline_health_task():
    return evaluate_pipeline_health()


@app.task(name="pipeline_health.dispatch_alerts")
@transaction.atomic
def dispatch_pipeline_health_alerts():
    now = timezone.now()
    alerts = PipelineHealthAlert.objects.filter(
        status__in=(
            PipelineHealthAlert.Status.PENDING,
            PipelineHealthAlert.Status.DELIVERY_FAILED,
        ),
        error__status__in=(PipelineErrorStatus.OPEN, PipelineErrorStatus.IN_PROGRESS),
        attempt_count__lt=3,
    ).select_related("error__pipeline", "error__team").select_for_update(
        skip_locked=True, of=("self",)
    )
    delivered = 0
    for alert in alerts.iterator():
        try:
            recipients = deliver_pipeline_alert(alert)
        except PipelineDeliveryError as exc:
            alert.status = PipelineHealthAlert.Status.DELIVERY_FAILED
            alert.attempt_count += 1
            alert.last_error = str(exc)
            alert.save(
                update_fields=("status", "attempt_count", "last_error", "updated_at")
            )
            logger.error("Pipeline health alert %s delivery failed: %s", alert.id, exc)
            continue
        alert.status = PipelineHealthAlert.Status.SENT
        alert.attempt_count += 1
        alert.sent_at = now
        alert.recipients = recipients
        alert.last_error = ""
        alert.escalation_due_at = alert.escalation_due_at or now + timedelta(hours=2)
        alert.save(
            update_fields=(
                "status",
                "attempt_count",
                "sent_at",
                "recipients",
                "last_error",
                "escalation_due_at",
                "updated_at",
            )
        )
        delivered += 1

    escalated = 0
    due_alerts = PipelineHealthAlert.objects.filter(
        status=PipelineHealthAlert.Status.SENT,
        escalation_due_at__lte=now,
        escalated_at__isnull=True,
        acknowledged_at__isnull=True,
        error__status=PipelineErrorStatus.OPEN,
    ).select_related("error__pipeline", "error__team__head_user__user").select_for_update(
        skip_locked=True, of=("self",)
    )
    for alert in due_alerts.iterator():
        try:
            recipients = deliver_pipeline_alert(alert, escalation=True)
        except PipelineDeliveryError as exc:
            alert.last_error = str(exc)
            alert.save(update_fields=("last_error", "updated_at"))
            logger.error("Pipeline health escalation %s failed: %s", alert.id, exc)
            continue
        alert.escalated_at = now
        alert.delivery_details = {
            **(alert.delivery_details or {}),
            "escalation_recipients": recipients,
        }
        alert.save(update_fields=("escalated_at", "delivery_details", "updated_at"))
        escalated += 1
    return {"delivered": delivered, "escalated": escalated}
