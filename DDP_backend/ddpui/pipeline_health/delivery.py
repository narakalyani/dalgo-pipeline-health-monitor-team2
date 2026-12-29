import json
import logging
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from botocore.exceptions import BotoCoreError

from ddpui.models.org_user import OrgUser
from ddpui.models.role_based_access import RoleSlug
from ddpui.pipeline_health.models import PipelineContact, PipelineHealthTeamMember
from ddpui.utils.awsses import send_text_message


logger = logging.getLogger(__name__)


class PipelineDeliveryError(Exception):
    """Raised when a pipeline health notification cannot be delivered."""


def deliver_pipeline_alert(alert, escalation=False):
    error = alert.error
    recipients = _resolve_recipients(error, team_head_only=escalation)
    if not recipients:
        raise PipelineDeliveryError("No eligible notification recipient is configured.")

    subject, body = _render_message(error)
    channel = os.getenv("PIPELINE_HEALTH_ALERT_CHANNEL", "email").strip().lower()
    if channel == "email":
        _send_email(recipients, subject, body)
    elif channel == "slack":
        _send_slack(error, body, team_head_only=escalation)
    else:
        raise PipelineDeliveryError(
            "PIPELINE_HEALTH_ALERT_CHANNEL must be set to 'email' or 'slack'."
        )
    logger.info(
        "Delivered pipeline health alert %s via %s to %d recipient(s)",
        alert.id,
        channel,
        len(recipients),
    )
    return recipients


def _resolve_recipients(error, team_head_only=False):
    if team_head_only:
        addresses = _team_head_addresses(error)
        if addresses:
            return addresses
        return _admin_addresses(error.org_id)

    contacts = list(
        PipelineContact.objects.filter(
            pipeline=error.pipeline,
            error_type=error.error_type,
            is_active=True,
        ).select_related("team__head_user__user", "orguser__user")
    )
    addresses = []
    for contact in contacts:
        if (
            (contact.team_id and contact.team.org_id != error.org_id)
            or (contact.orguser_id and contact.orguser.org_id != error.org_id)
        ):
            continue
        if contact.email:
            addresses.append(contact.email)
        if contact.orguser_id:
            addresses.append(contact.orguser.user.email)
        if contact.team_id:
            addresses.extend(_team_addresses(contact.team))
    addresses = _unique_addresses(addresses)
    return addresses or _admin_addresses(error.org_id)


def _team_addresses(team):
    addresses = []
    if team.head_email:
        addresses.append(team.head_email)
    if team.head_user_id and team.head_user.org_id == team.org_id:
        addresses.append(team.head_user.user.email)
    memberships = PipelineHealthTeamMember.objects.filter(team=team).select_related(
        "orguser__user"
    )
    addresses.extend(
        membership.orguser.user.email
        for membership in memberships
        if membership.orguser.org_id == team.org_id
    )
    return addresses


def _team_head_addresses(error):
    if not error.team_id:
        return []
    addresses = []
    if error.team.head_email:
        addresses.append(error.team.head_email)
    if (
        error.team.head_user_id
        and error.team.head_user.org_id == error.team.org_id
    ):
        addresses.append(error.team.head_user.user.email)
    return _unique_addresses(addresses)


def _admin_addresses(org_id):
    addresses = [
        orguser.user.email
        for orguser in OrgUser.objects.filter(
            org_id=org_id, new_role__slug=RoleSlug.ADMIN
        ).select_related("user")
    ]
    return _unique_addresses(addresses)


def _unique_addresses(addresses):
    return list(dict.fromkeys(address.strip() for address in addresses if address and address.strip()))


def _render_message(error):
    link = os.getenv(
        "PIPELINE_HEALTH_ERRORS_URL", "http://localhost:3000/errors"
    ).strip()
    subject = f"[Pipeline health] {error.pipeline.name}: {error.get_error_type_display()}"
    body = "\n".join(
        (
            f"Pipeline: {error.pipeline.name}",
            f"Error: {error.message}",
            f"Time: {error.occurred_at.isoformat()}",
            f"Suggested fix: {error.suggested_fix or 'Review the run details and retry.'}",
            f"View details: {link}",
        )
    )
    return subject, body


def _send_email(recipients, subject, body):
    for recipient in recipients:
        try:
            send_text_message(recipient, subject, body)
        except (BotoCoreError, ClientError, OSError) as exc:
            raise PipelineDeliveryError(f"Email delivery failed for {recipient}: {exc}") from exc


def _send_slack(error, body, team_head_only=False):
    raw_map = os.getenv("PIPELINE_HEALTH_SLACK_WEBHOOKS", "{}")
    try:
        webhook_map = json.loads(raw_map)
    except json.JSONDecodeError as exc:
        raise PipelineDeliveryError("PIPELINE_HEALTH_SLACK_WEBHOOKS is not valid JSON.") from exc
    if not isinstance(webhook_map, dict):
        raise PipelineDeliveryError("PIPELINE_HEALTH_SLACK_WEBHOOKS must be a JSON object.")
    if team_head_only:
        prefix = (
            error.pipeline.slug
            if _team_head_addresses(error)
            else "admin"
        )
        webhook_url = webhook_map.get(f"{prefix}:team_head")
    else:
        has_pipeline_contacts = PipelineContact.objects.filter(
            pipeline=error.pipeline,
            error_type=error.error_type,
            is_active=True,
        ).exists()
        prefix = error.pipeline.slug if has_pipeline_contacts else "admin"
        webhook_url = webhook_map.get(
            f"{prefix}:{error.error_type}"
        ) or webhook_map.get(f"{prefix}:all")
    if not webhook_url:
        raise PipelineDeliveryError(
            f"No Slack webhook is configured for {error.pipeline.slug}:{error.error_type}."
        )
    if not isinstance(webhook_url, str) or not webhook_url.startswith("https://"):
        raise PipelineDeliveryError("Configured pipeline health Slack webhooks must use HTTPS.")
    request = Request(
        webhook_url,
        data=json.dumps({"text": body}).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=10) as response:
            if response.status < 200 or response.status >= 300:
                raise PipelineDeliveryError(
                    f"Slack returned HTTP {response.status} for the pipeline alert."
                )
    except (HTTPError, URLError, TimeoutError) as exc:
        raise PipelineDeliveryError(f"Slack delivery failed: {exc}") from exc
