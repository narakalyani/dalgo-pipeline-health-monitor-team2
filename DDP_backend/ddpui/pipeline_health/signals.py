import logging

from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils.text import slugify

from ddpui.models.org import OrgDataFlowv1
from ddpui.pipeline_health.models import MonitoredPipeline


logger = logging.getLogger(__name__)


@receiver(post_save, sender=OrgDataFlowv1)
def register_new_pipeline(sender, instance, created, **kwargs):
    if not created:
        return
    base_slug = slugify(instance.name)[:80] or "pipeline"
    MonitoredPipeline.objects.get_or_create(
        org=instance.org,
        source_pipeline=instance,
        defaults={
            "slug": f"{base_slug}-{instance.pk}",
            "name": instance.name,
            "description": "Automatically monitored Dalgo pipeline.",
            "schedule_cron": instance.cron or "0 6,18 * * *",
            "required_fields": [],
        },
    )
    logger.info(
        "Registered automatic health checks for pipeline %s in organisation %s",
        instance.pk,
        instance.org_id,
    )
