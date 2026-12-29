from django.core.management.base import BaseCommand

from ddpui.pipeline_health.seed import seed_demo_data


class Command(BaseCommand):
    help = "Seed the dedicated pipeline-health-demo organisation with synthetic pipeline history."

    def handle(self, *args, **options):
        org, pipelines = seed_demo_data()
        self.stdout.write(
            self.style.SUCCESS(
                "Seeded synthetic pipeline health data for "
                f"{org.name} ({org.slug}): {len(pipelines)} pipelines."
            )
        )
