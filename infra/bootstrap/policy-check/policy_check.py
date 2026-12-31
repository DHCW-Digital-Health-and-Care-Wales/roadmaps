"""policy-check: what a project's identities, edge, triggers and org policies admit.

Runs as `<env>-policy-checker` in the policy-check build that `infra/bootstrap/` (`dev`)
or `infra/bootstrap-env/` (`pre-prod`/`prod`) loads inline (STY-119 D27, D32; STY-312 S1),
which fetches this file from the config bucket and runs it only once it matches the hash
pinned in the build (STY-162 D1), strictly inside the project. Ancestor folder and
organisation grants are DHCW's organisation administrators' to check, out of band
(STY-119 D32, STY-313).

- Shared checks cover effective organisation policies (with zero waivers in `pre-prod` and
  `prod`, STY-121 D6), project and per-service-account IAM watched permissions (including
  Cloud SQL backup-exfiltration permissions and <=2h bounded-expiry declared impersonation),
  pinned role permission sets (including GA `roles/iap.viewer` and bootstrap custom roles),
  full minimal IAP settings (forbidding `allowHttpOptions` and `gcipSettings`/external-
  identity overrides), user-managed service account keys, and Pub/Sub topic publishers.
- The `dev` profile checks `dev`'s loopback-sidecar Cloud Run services, Cloud Run IAP levels,
  waived-policy alignment with `dev.tfvars.json`, and `dev`'s pipeline inventory.
- The `edge` profile (`pre-prod`/`prod`) supports `app_deployed = false` (initial bootstrap:
  refusing any Cloud Run service, Cloud Run job or backend service) and `app_deployed = true`
  (single-container Cloud Run services, per-backend `iap_backends` plus explicit non-IAP
  invocation mode, Google-managed IAP client, CDN-off on IAP backends, `deny` backend IAP-off
  and default on URL map `edge`, Cloud Armor on all three backends, and complete normalised
  Cloud Build trigger definition diffing including `approvalConfig.approvalRequired`).

    ACCESS_TOKEN=<token> INFRA_BUILD_ID=<id> CHECKED_COMMIT=<sha> policy_check.py --expected expected.json

ACCESS_TOKEN is the build's own, which its step reads and checks (cloudbuild.yaml). The other
two name the infra-apply build that woke the check and its commit, both empty for a scheduled
run; anyone who can start a build can choose them, so they are validated before any use.

Standard library only: it runs on the gcloud image's bundled Python, and its unit tests
(infra/tests/test_policy_check.py) on any Python 3.12 or later.
"""

from __future__ import annotations

import argparse
import base64
import contextlib
import gzip
import http.client
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable, Mapping
from datetime import UTC, datetime
from typing import Any

# A grant of any of these lets its holder reach the environment, act or sign as one of
# its identities, mint a static key, or exfiltrate Cloud SQL backups (STY-126 D3, STY-312 S1).
WATCHED = frozenset(
    {
        "iap.webServiceVersions.accessViaIAP",
        "run.routes.invoke",
        "iam.serviceAccounts.signJwt",
        "iam.serviceAccounts.signBlob",
        "iam.serviceAccounts.getAccessToken",
        "iam.serviceAccounts.getOpenIdToken",
        "iam.serviceAccounts.actAs",
        "iam.serviceAccounts.implicitDelegation",
        # A key is a credential for the account, usable from anywhere (STY-126 D3).
        "iam.serviceAccountKeys.create",
        # Cloud SQL backup-exfiltration permissions (STY-312 S1).
        "cloudsql.backupRuns.get",
        "cloudsql.instances.clone",
        "cloudsql.instances.export",
    }
)
# Exact GA permission set of predefined `roles/iap.viewer` (STY-312 S1, audited at 8083a6fed):
# single source of truth; any later addition by Google fails closed.
EXPECTED_IAP_VIEWER_PERMISSIONS = frozenset(
    {
        "iap.projects.getSettings",
        "iap.resources.egressViaIAP",
        "iap.tunnelDestGroups.get",
        "iap.tunnelDestGroups.list",
        "iap.web.getSettings",
        "iap.webServiceVersions.getSettings",
        "iap.webServices.getSettings",
        "iap.webTypes.getSettings",
        "resourcemanager.projects.get",
        "resourcemanager.projects.list",
    }
)
IMPERSONATION_PERMISSION = "iam.serviceAccounts.getAccessToken"
PROJECT_FORBIDDEN_IMPERSONATION_PERMISSIONS = frozenset(
    {
        "iam.serviceAccounts.getAccessToken",
        "iam.serviceAccounts.signJwt",
        "iam.serviceAccounts.signBlob",
        "iam.serviceAccounts.implicitDelegation",
    }
)
PUBLIC = frozenset({"allUsers", "allAuthenticatedUsers"})
SIGN_IN_SETTING = re.compile(r"^ROADMAPS_(GOOGLE|ENTRA)_")
# No query (libpq's `host`/`hostaddr` parameter would name another server), fragment or whitespace.
LOOPBACK_DATABASE = re.compile(r"^[a-z0-9+]+://[^@/?\s#]+@127\.0\.0\.1(:[0-9]+)?/[^?\s#]*$")
# Who `dev` IAP may admit: individual NHS Wales accounts alone (STY-119 D8, D12).
# In lowercase, as IAM stores a `user:` member's address, so each matches its
# grant exactly; matched whole, so no trailing newline slips through (DEF-049).
IAP_MEMBER = re.compile(r"^user:[a-z0-9._%+-]+@wales\.nhs\.uk$")
# Who `pre-prod` temporary IAP may admit: `domain:wales.nhs.uk` or an individual lowercase
# `wales.nhs.uk` account (STY-291).
EDGE_IAP_MEMBER = re.compile(r"^(domain:wales\.nhs\.uk|user:[a-z0-9._%+-]+@wales\.nhs\.uk)$")
# Exact two-sided bounded time window required for temporary impersonation (STY-312 S1, S3):
# bounds TOTAL window duration (`end - start <= 7200s`), not merely remaining time, with no
# `||` or extra clauses that could weaken expiry.
IMPERSONATION_WINDOW_CONDITION = re.compile(
    r"""^request\.time\s*>=\s*timestamp\(\s*(?:"([^"]+)"|'([^']+)')\s*\)\s*&&\s*request\.time\s*<\s*timestamp\(\s*(?:"([^"]+)"|'([^']+)')\s*\)$"""
)
BUILD_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
COMMIT = re.compile(r"^[0-9a-f]{40}$")
RUN_V2_JOB_NAME = re.compile(r"^projects/[^/]+/locations/([^/]+)/jobs/([^/]+)$")
EDGE_BACKENDS = ("editor", "public-read", "deny")
EDGE_SERVICE_BACKENDS = {"editor": "roadmaps", "public-read": "roadmaps-public"}
# Cloud Build trigger fields ignored during full-object diffing: server-assigned
# output-only fields plus non-behavioural metadata (`description`, `name`, `location`
# added by `gather`).
TRIGGER_UNCOMPARED_KEYS = frozenset({"id", "createTime", "resourceName", "description", "location", "name"})
TRIGGER_ALLOWED_KEYS = TRIGGER_UNCOMPARED_KEYS | frozenset(
    {"disabled", "serviceAccount", "approvalConfig", "pubsubConfig", "filter", "substitutions", "build"}
)
PUBSUB_CONFIG_OUTPUT_ONLY_KEYS = frozenset({"subscription", "state"})
PUBSUB_CONFIG_ALLOWED_KEYS = PUBSUB_CONFIG_OUTPUT_ONLY_KEYS | frozenset({"topic", "serviceAccountEmail"})
# A list this long is not ours: one that never ends fails closed rather than hanging.
MAX_PAGES = 50
TRANSIENT_HTTP_STATUSES = frozenset({429, 500, 502, 503, 504})
# Four attempts (1 initial + 3 retries, 7s wait) per read-only call.
FETCH_RETRY_DELAYS: tuple[float, ...] = (1.0, 2.0, 4.0)

Policy = Mapping[str, Any]
# (method, url, JSON body or None) -> the decoded answer, or None when it is not 200.
Fetch = Callable[[str, str, Any], Any]


# Exact Google-managed service-agent domains and the predefined Google role(s) each
# holds by design for the APIs bootstrap enables. Pairing each domain with its own
# role prevents a mismatched grant (such as `roles/cloudbuild.serviceAgent` on the
# Pub/Sub agent) or a custom role ending in `.serviceAgent` from passing. One missing
# here fails the check closed until it is added.
SERVICE_AGENT_ROLES: Mapping[str, frozenset[str]] = {
    "gcp-sa-artifactregistry": frozenset({"roles/artifactregistry.serviceAgent"}),
    "gcp-sa-certificatemanager": frozenset({"roles/certificatemanager.serviceAgent"}),
    "gcp-sa-cloud-sql": frozenset({"roles/cloudsql.serviceAgent"}),
    "gcp-sa-cloudbuild": frozenset({"roles/cloudbuild.serviceAgent"}),
    "gcp-sa-cloudscheduler": frozenset({"roles/cloudscheduler.serviceAgent"}),
    "gcp-sa-containerscanning": frozenset({"roles/containerscanning.ServiceAgent"}),
    "gcp-sa-dns": frozenset({"roles/dns.serviceAgent"}),
    "gcp-sa-eventarc": frozenset({"roles/eventarc.serviceAgent"}),
    "gcp-sa-iap": frozenset({"roles/iap.serviceAgent"}),
    "gcp-sa-logging": frozenset({"roles/logging.serviceAgent"}),
    "gcp-sa-monitoring": frozenset({"roles/monitoring.serviceAgent"}),
    "gcp-sa-monitoring-notification": frozenset({"roles/monitoring.notificationServiceAgent"}),
    "gcp-sa-pubsub": frozenset({"roles/pubsub.serviceAgent"}),
    "gcp-sa-secretmanager": frozenset({"roles/secretmanager.serviceAgent"}),
    "gcp-sa-workflows": frozenset({"roles/workflows.serviceAgent"}),
    "service-networking": frozenset({"roles/servicenetworking.serviceAgent"}),
    "serverless-robot-prod": frozenset({"roles/run.serviceAgent"}),
    "containerregistry": frozenset({"roles/containerregistry.ServiceAgent"}),
    "compute-system": frozenset({"roles/compute.serviceAgent"}),
}


def is_expected_service_agent_grant(member: str, role: str, project_number: str) -> bool:
    """Admits each Google service agent for its own Google-managed role alone (or
    `roles/editor` on the Google APIs service agent), never a mismatched service-agent
    role, a custom role or an arbitrary watched grant such as project-wide
    `roles/run.invoker`."""
    if member == f"serviceAccount:{project_number}@cloudservices.gserviceaccount.com":
        return role == "roles/editor"
    prefix = f"serviceAccount:service-{project_number}@"
    suffix = ".iam.gserviceaccount.com"
    if not (member.startswith(prefix) and member.endswith(suffix)):
        return False
    domain = member[len(prefix) : -len(suffix)]
    return role in SERVICE_AGENT_ROLES.get(domain, frozenset())


# ---------------------------------------------------------------------------
# Shared checks (all profiles)
# ---------------------------------------------------------------------------


def _rules(policy: Policy | None) -> list[Mapping[str, Any]] | None:
    if policy is None:
        return None
    return list(policy.get("spec", {}).get("rules", []))


def _check_list_constraint(
    observed: Mapping[str, Policy | None], spec: Mapping[str, Any]
) -> list[str]:
    constraint = spec["constraint"]
    rules = _rules(observed.get(constraint))
    allowed = set(spec["allowed"])
    if rules is None:
        return [f"cannot read the effective policy of {constraint}"]
    if not rules or not all(
        "condition" not in r
        # A rule that allows every value lists no values.
        and (
            r.get("denyAll") is True
            or (
                bool(r.get("values", {}).get("allowedValues"))
                and set(r["values"]["allowedValues"]) <= allowed
            )
        )
        for r in rules
    ):
        return [f"{constraint} does not hold resources to {', '.join(sorted(allowed))}"]
    return []


def check_org_policies(
    observed: Mapping[str, Policy | None], expected: Mapping[str, Any]
) -> list[str]:
    """Each boolean constraint enforced unconditionally; list constraints (`locations`,
    `ingress`) held to their allow-lists unless waived (none in `pre-prod`/`prod`)."""
    violations = []
    for constraint in expected["enforced"]:
        rules = _rules(observed.get(constraint))
        if rules is None:
            violations.append(f"cannot read the effective policy of {constraint}")
        elif not rules or not all(r.get("enforce") is True and "condition" not in r for r in rules):
            violations.append(f"{constraint} is not enforced")
    for key in ("locations", "ingress"):
        spec = expected.get(key)
        if spec is not None:
            violations.extend(_check_list_constraint(observed, spec))
    return violations


def check_pinned_roles(
    role_permissions: Mapping[str, Iterable[str] | None],
    pinned_roles: Mapping[str, Iterable[str]],
) -> list[str]:
    """Asserts the exact permission set of each pinned role (GA `roles/iap.viewer` and
    bootstrap custom roles), failing closed if unreadable or if any permission changes."""
    violations = []
    for role, expected_perms in pinned_roles.items():
        observed = role_permissions.get(role)
        if observed is None:
            violations.append(f"cannot read the permissions of pinned role {role}")
            continue
        obs_set = set(observed)
        exp_set = set(expected_perms)
        if obs_set != exp_set:
            added = sorted(obs_set - exp_set)
            removed = sorted(exp_set - obs_set)
            parts = []
            if added:
                parts.append(f"added={', '.join(added)}")
            if removed:
                parts.append(f"removed={', '.join(removed)}")
            violations.append(f"pinned role {role} permissions changed ({'; '.join(parts)})")
    return violations


def _parse_utc_timestamp(raw: str) -> datetime | None:
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return None
    return parsed.astimezone(UTC)


def _parse_impersonation_window(
    condition: Mapping[str, Any] | None,
) -> tuple[datetime, datetime] | None:
    if not isinstance(condition, Mapping):
        return None
    expr = condition.get("expression")
    if not isinstance(expr, str):
        return None
    match = IMPERSONATION_WINDOW_CONDITION.fullmatch(expr.strip())
    if not match:
        return None
    start = _parse_utc_timestamp(match.group(1) or match.group(2))
    end = _parse_utc_timestamp(match.group(3) or match.group(4))
    if start is None or end is None:
        return None
    return start, end


def _check_bounded_impersonation(
    resource: str,
    role: str,
    member: str,
    permissions: Iterable[str],
    condition: Mapping[str, Any] | None,
    rule: Mapping[str, Any],
    now: datetime,
) -> str | None:
    """Returns None when a conditional impersonation binding satisfies its strict <=2h
    total-window `getAccessToken`-only rule, or a violation message otherwise."""
    if set(permissions) != {IMPERSONATION_PERMISSION}:
        return (
            f"{resource} bounded impersonation role {role} does not hold "
            f"{IMPERSONATION_PERMISSION} alone"
        )
    window = _parse_impersonation_window(condition)
    if window is None:
        return (
            f"{resource} grants {role} to {member} without a valid strict "
            "request.time >= timestamp(...) && request.time < timestamp(...) window condition"
        )
    start, end = window
    max_seconds = rule["max_duration_seconds"]
    duration = (end - start).total_seconds()
    if duration <= 0:
        return f"{resource} grants {role} to {member} with an empty or inverted time window"
    if duration > max_seconds:
        return (
            f"{resource} grants {role} to {member} with window duration exceeding "
            f"{max_seconds}s"
        )
    remaining = (end - now).total_seconds()
    if remaining <= 0:
        return f"{resource} has an expired temporary impersonation binding of {role} to {member}"
    if remaining > max_seconds:
        return (
            f"{resource} grants {role} to {member} with expiry exceeding "
            f"{max_seconds}s from now"
        )
    return None


def check_policies(
    policies: Mapping[str, Policy | None],
    role_permissions: Mapping[str, Iterable[str] | None],
    allowed: Mapping[str, Iterable[Mapping[str, str]]],
    project_number: str,
    restricted_members: Iterable[str],
    *,
    allowed_conditional: Mapping[str, Iterable[Mapping[str, str]]] | None = None,
    bounded_impersonation: Iterable[Mapping[str, Any]] = (),
    forbid_project_impersonation: bool = False,
    now: datetime | None = None,
) -> list[str]:
    """Every grant of a watched permission, and every grant of any role to a restricted
    service account (`dev-runtime` in `dev`; all bootstrap SAs in `pre-prod`/`prod`), is
    one declared for its resource. Declared `bounded_impersonation` entries admit a
    strictly time-bounded `getAccessToken` binding alone. When
    `forbid_project_impersonation` is set (`edge`), no non-service-agent may hold
    `iam.serviceAccounts.getAccessToken` at project level even if listed in
    `operator_bindings`."""
    restricted = set(restricted_members)
    check_time = now if now is not None else datetime.now(UTC)
    impersonation_rules = {
        (r["resource"], r["role"], r["member"]): r for r in bounded_impersonation
    }
    cond_allowed = allowed_conditional or {}
    violations = []
    for resource, policy in policies.items():
        if policy is None:
            violations.append(f"cannot read the IAM policy of {resource}")
            continue
        declared = {(g["role"], g["member"]) for g in allowed.get(resource, [])}
        declared_cond = {
            (g["role"], g["member"], g["expression"]) for g in cond_allowed.get(resource, [])
        }
        agents_allowed = resource == "project" or resource.startswith("service_account:")
        for binding in policy.get("bindings", []):
            role = binding["role"]
            permissions = role_permissions.get(role)
            condition = binding.get("condition")
            cond_expr = condition.get("expression", "") if isinstance(condition, Mapping) else ""
            has_condition = bool(cond_expr)
            for member in binding.get("members", []):
                is_declared = (
                    (role, member, cond_expr) in declared_cond
                    if has_condition
                    else (role, member) in declared
                )
                is_agent_grant = (
                    not has_condition
                    and agents_allowed
                    and is_expected_service_agent_grant(member, role, project_number)
                )
                if member in PUBLIC:
                    violations.append(f"{resource} grants {role} to {member}")
                elif member in restricted and not is_declared:
                    violations.append(
                        f"{resource} grants {role} to {member}, which bootstrap does not declare"
                    )
                elif permissions is None:
                    violations.append(
                        f"cannot read the permissions of {role}, granted on {resource} to {member}"
                    )
                elif (
                    forbid_project_impersonation
                    and resource == "project"
                    and (PROJECT_FORBIDDEN_IMPERSONATION_PERMISSIONS & set(permissions))
                    and not is_agent_grant
                ):
                    violations.append(
                        f"project grants {role} (impersonation/signing) to {member}, "
                        "which is forbidden at project level"
                    )
                elif WATCHED & set(permissions):
                    rule = impersonation_rules.get((resource, role, member))
                    if rule is not None:
                        error = _check_bounded_impersonation(
                            resource, role, member, permissions, condition, rule, check_time
                        )
                        if error is not None:
                            violations.append(error)
                    elif not (is_declared or is_agent_grant):
                        violations.append(
                            f"{resource} grants {role} to {member}, which bootstrap does not declare"
                        )
    return violations


def _is_empty_setting(value: Any) -> bool:
    if value is None or value == "":
        return True
    if isinstance(value, list):
        return all(_is_empty_setting(item) for item in value)
    if isinstance(value, Mapping):
        return all(_is_empty_setting(item) for item in value.values())
    return False


def check_iap_settings(settings: Mapping[str, Policy | None], levels: Iterable[str]) -> list[str]:
    """Strict minimal IAP settings at every owned level: `allowHttpOptions` explicitly off
    at the project and off or unset below, and zero other `accessSettings` or
    `applicationSettings` fields (failing closed on `gcipSettings`,
    `workforceIdentitySettings`, `identitySources`, `allowedDomainsSettings`,
    `oauthSettings`/`programmaticClients`, `reauthSettings`, `cookieDomain`,
    `accessDeniedPageSettings`, `csmSettings` and any unknown setting)."""
    violations = []
    for level in levels:
        answer = settings.get(level)
        if answer is None:
            violations.append(f"cannot read IAP's settings at {level}")
            continue
        if not isinstance(answer, Mapping):
            violations.append(f"IAP's settings at {level} are malformed")
            continue
        extra_top = sorted(
            k
            for k, v in answer.items()
            if k not in {"name", "accessSettings"} and not _is_empty_setting(v)
        )
        if extra_top:
            violations.append(
                f"IAP's settings at {level} set unexpected field(s): {', '.join(extra_top)}"
            )
        access = answer.get("accessSettings", {})
        if not isinstance(access, Mapping):
            violations.append(f"IAP's settings at {level} have malformed accessSettings")
            continue
        extra_access = sorted(
            k for k, v in access.items() if k != "corsSettings" and not _is_empty_setting(v)
        )
        if extra_access:
            violations.append(
                f"IAP's settings at {level} set unexpected accessSettings field(s): {', '.join(extra_access)}"
            )
        cors = access.get("corsSettings", {})
        if not isinstance(cors, Mapping):
            violations.append(f"IAP's settings at {level} have malformed corsSettings")
            continue
        extra_cors = sorted(
            k for k, v in cors.items() if k != "allowHttpOptions" and not _is_empty_setting(v)
        )
        if extra_cors:
            violations.append(
                f"IAP's settings at {level} set unexpected corsSettings field(s): {', '.join(extra_cors)}"
            )
        allow = cors.get("allowHttpOptions")
        if level == "project" and allow is not False:
            violations.append("IAP's settings at project do not turn allow_http_options off")
        elif level != "project" and allow is not None and allow is not False:
            violations.append(f"IAP's settings at {level} turn allow_http_options on")
    return violations


def check_keys(
    keys: Mapping[str, list[Policy] | None] | None, *, env_label: str = "dev"
) -> list[str]:
    """No service account in the project holds a user-managed key, enabled or not: every
    identity here is keyless (EPC-023 Design 2)."""
    if keys is None:
        return [f"cannot list {env_label}'s service accounts"]
    violations = []
    for email, found in keys.items():
        if found is None:
            violations.append(f"cannot list the keys of {email}")
        elif found:
            violations.append(f"{email} has a user-managed key")
    return violations


def _check_exact_inventory(
    items: list[Policy] | None,
    expected_names: Iterable[str],
    *,
    location_key: str,
    expected_location: str,
    singular: str,
    plural: str,
    undeclared_suffix: str,
) -> list[str]:
    if items is None:
        return [f"cannot list {plural}"]
    violations = []
    listed = dict.fromkeys(expected_names, 0)
    for item in items:
        name, location = item.get("name", ""), item.get(location_key, "")
        if name in listed and location == expected_location:
            listed[name] += 1
        else:
            violations.append(f"the {singular} {name} in {location} {undeclared_suffix}")
    for name, count in listed.items():
        if count != 1:
            violations.append(f"the {plural} list {name} {count} times, not once")
    return violations


def check_pubsub_publishers(
    policies: Mapping[str, Policy | None],
    role_permissions: Mapping[str, Iterable[str] | None],
    expected_publishers: Mapping[str, Iterable[str]],
    *,
    project_allowed: Iterable[Mapping[str, str]] = (),
    project_number: str = "",
) -> list[str]:
    """Asserts exact unconditional `roles/pubsub.publisher` members on each declared
    Pub/Sub topic and refuses any other grant of `pubsub.topics.publish` (including
    inherited project-level grants when topics are declared) or public member."""
    violations = []
    if expected_publishers:
        project_policy = policies.get("project")
        declared_project = {(g["role"], g["member"]) for g in project_allowed}
        if isinstance(project_policy, Mapping):
            for binding in project_policy.get("bindings", []):
                role = binding["role"]
                perms = role_permissions.get(role)
                if perms is None or "pubsub.topics.publish" not in set(perms):
                    continue
                condition = binding.get("condition")
                has_condition = isinstance(condition, Mapping) and bool(condition.get("expression"))
                for member in binding.get("members", []):
                    is_declared = not has_condition and (role, member) in declared_project
                    is_agent = (
                        not has_condition
                        and bool(project_number)
                        and is_expected_service_agent_grant(member, role, project_number)
                    )
                    if not (is_declared or is_agent):
                        violations.append(
                            f"project grants pubsub.topics.publish via {role} to {member}, "
                            "which bypasses declared Pub/Sub topic publishers"
                        )
    for topic, expected_members in expected_publishers.items():
        resource = f"pubsub_topic:{topic}"
        policy = policies.get(resource)
        if policy is None:
            violations.append(f"cannot read the IAM policy of {resource}")
            continue
        observed_publishers: set[str] = set()
        for binding in policy.get("bindings", []):
            role = binding["role"]
            condition = binding.get("condition")
            has_condition = isinstance(condition, Mapping) and bool(condition.get("expression"))
            members = binding.get("members", [])
            for member in members:
                if member in PUBLIC:
                    violations.append(f"{resource} grants {role} to {member}")
            if role == "roles/pubsub.publisher":
                if has_condition:
                    violations.append(
                        f"{resource} has an unexpected conditional roles/pubsub.publisher binding"
                    )
                else:
                    observed_publishers.update(members)
                continue
            perms = role_permissions.get(role)
            if perms is None:
                violations.append(
                    f"cannot read the permissions of {role}, granted on {resource}"
                )
            elif "pubsub.topics.publish" in set(perms):
                for member in members:
                    violations.append(
                        f"{resource} grants pubsub.topics.publish via {role} to {member}"
                    )
        expected_set = set(expected_members)
        for member in sorted(observed_publishers - expected_set):
            violations.append(
                f"{resource} grants roles/pubsub.publisher to unexpected member {member}"
            )
        for member in sorted(expected_set - observed_publishers):
            violations.append(
                f"{resource} is missing declared roles/pubsub.publisher member {member}"
            )
    return violations


# ---------------------------------------------------------------------------
# `dev` profile checks
# ---------------------------------------------------------------------------


def check_service(name: str, service: Policy | None) -> list[str]:
    """`dev`: IAP on, the invoker check on, no sign-in client, every database on loopback."""
    if service is None:
        return [f"cannot read the service {name}"]
    violations = []
    if service.get("invokerIamDisabled") is True:
        violations.append(f"the service {name} skips the invoker check")
    if service.get("iapEnabled") is not True:
        violations.append(f"IAP does not front the service {name}")
    for container in service.get("template", {}).get("containers", []):
        for env in container.get("env", []):
            setting = env.get("name", "")
            if SIGN_IN_SETTING.match(setting):
                violations.append(f"{name}/{container.get('name')} sets the sign-in setting {setting}")
            if setting.endswith("DATABASE_URL") and not LOOPBACK_DATABASE.fullmatch(env.get("value", "")):
                violations.append(f"{name}/{container.get('name')}'s {setting} is not the loopback sidecar")
    return violations


def check_inventory(
    triggers: list[Policy] | None,
    services: list[Policy] | None,
    expected: Mapping[str, Any],
) -> list[str]:
    """`dev`: in every region, no trigger but the pipeline's in `dev`'s region, none on a
    pull request, and no Cloud Run service but those bootstrap declares, each in `dev`'s
    region."""
    if triggers is None or services is None:
        return ["cannot list dev's Cloud Build triggers or Cloud Run services"]
    violations = []
    for trigger in triggers:
        name, location = trigger.get("name", ""), trigger.get("location", "")
        if name not in expected["triggers"] or location != expected["region"]:
            violations.append(f"the trigger {name} in {location} is not the pipeline's")
        if "pullRequest" in trigger.get("repositoryEventConfig", {}) or "pullRequest" in trigger.get(
            "github", {}
        ):
            violations.append(f"the trigger {name} runs on a pull request")
    violations.extend(
        _check_exact_inventory(
            services,
            expected["services"],
            location_key="location",
            expected_location=expected["region"],
            singular="Cloud Run service",
            plural="Cloud Run services",
            undeclared_suffix="is not dev's",
        )
    )
    return violations


# ---------------------------------------------------------------------------
# `edge` profile checks (`pre-prod` / `prod`, STY-312 S1)
# ---------------------------------------------------------------------------


def _decode_self_expected_arg(encoded: Any) -> Any:
    if not isinstance(encoded, str):
        return None
    try:
        return json.loads(gzip.decompress(base64.b64decode(encoded, validate=True)).decode("utf-8"))
    except Exception:
        return None


def _strip_empty_fields(mapping: Mapping[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in mapping.items() if v is not None and v != [] and v != {}}


def _compare_trigger_steps(
    trigger_name: str,
    observed_steps: Any,
    expected_steps: list[Mapping[str, Any]],
    self_expected: Mapping[str, Any],
    self_expected_arg_index: int | None,
) -> list[str]:
    """Strict full-object comparison of every Cloud Build step: any unexpected key
    (such as `allowFailure`, `allowExitCodes`, `secretEnv`, `volumes`, `dir`, `waitFor`
    or `timeout`) fails closed."""
    if not isinstance(observed_steps, list) or len(observed_steps) != len(expected_steps):
        return [f"trigger {trigger_name} build.steps count does not match bootstrap"]
    violations = []
    for idx, (obs, exp) in enumerate(zip(observed_steps, expected_steps, strict=True)):
        if not isinstance(obs, Mapping):
            violations.append(f"trigger {trigger_name} step {idx} is malformed")
            continue
        obs_norm = _strip_empty_fields(obs)
        exp_norm = _strip_empty_fields(exp)
        if idx == 0 and self_expected_arg_index is not None:
            obs_args = list(obs_norm.get("args", []))
            exp_args = list(exp_norm.get("args", []))
            if len(obs_args) != len(exp_args) + 1 or self_expected_arg_index >= len(obs_args):
                violations.append(
                    f"trigger {trigger_name} step {idx} args length does not match bootstrap"
                )
                continue
            decoded = _decode_self_expected_arg(obs_args[self_expected_arg_index])
            if decoded != dict(self_expected):
                violations.append(
                    f"trigger {trigger_name} step {idx} embedded expected payload does not match bootstrap"
                )
            obs_norm["args"] = (
                obs_args[:self_expected_arg_index] + obs_args[self_expected_arg_index + 1 :]
            )
        extra_keys = sorted(set(obs_norm) - set(exp_norm))
        if extra_keys:
            violations.append(
                f"trigger {trigger_name} step {idx} sets unexpected field(s): {', '.join(extra_keys)}"
            )
        for key in sorted(set(exp_norm)):
            if obs_norm.get(key) != exp_norm[key]:
                violations.append(f"trigger {trigger_name} step {idx} {key} does not match bootstrap")
    return violations


def check_edge_triggers(
    triggers: list[Policy] | None,
    expected: Mapping[str, Any],
) -> list[str]:
    """Compares complete normalised Cloud Build trigger, build and step definitions
    (including `approvalConfig.approvalRequired`), failing closed on any undeclared key
    outside the small set of server-assigned output-only fields."""
    if triggers is None:
        return ["cannot list Cloud Build triggers"]
    expected_triggers: Mapping[str, Mapping[str, Any]] = expected.get("expected_triggers", {})
    seen: dict[str, int] = dict.fromkeys(expected_triggers, 0)
    violations: list[str] = []

    for trigger in triggers:
        name = trigger.get("name", "")
        location = trigger.get("location", "")
        if name not in expected_triggers or location != expected["region"]:
            violations.append(f"the trigger {name} in {location} is not declared by bootstrap")
            continue
        seen[name] += 1
        spec = expected_triggers[name]

        extra_top = sorted(
            k for k, v in trigger.items() if k not in TRIGGER_ALLOWED_KEYS and v not in (None, "", [], {})
        )
        if extra_top:
            violations.append(
                f"trigger {name} sets unexpected field(s): {', '.join(extra_top)}"
            )
        if bool(trigger.get("disabled", False)):
            violations.append(f"trigger {name} is disabled")
        if trigger.get("serviceAccount") != spec["service_account"]:
            violations.append(f"trigger {name} serviceAccount does not match bootstrap")

        obs_approval_cfg = trigger.get("approvalConfig") or {}
        if not isinstance(obs_approval_cfg, Mapping) or set(obs_approval_cfg) - {"approvalRequired"}:
            violations.append(f"trigger {name} approvalConfig sets unexpected field(s)")
        else:
            observed_approval = bool(obs_approval_cfg.get("approvalRequired", False))
            expected_approval = bool(spec.get("approval_required", False))
            if observed_approval != expected_approval:
                violations.append(
                    f"trigger {name} approvalRequired is {observed_approval}, expected {expected_approval}"
                )

        obs_pubsub = trigger.get("pubsubConfig") or {}
        if not isinstance(obs_pubsub, Mapping) or (set(obs_pubsub) - PUBSUB_CONFIG_ALLOWED_KEYS):
            violations.append(f"trigger {name} pubsubConfig sets unexpected field(s)")
        else:
            if obs_pubsub.get("topic") != spec["pubsub_topic"]:
                violations.append(f"trigger {name} pubsubConfig.topic does not match bootstrap")
            if obs_pubsub.get("serviceAccountEmail") != spec.get("pubsub_service_account_email"):
                violations.append(
                    f"trigger {name} pubsubConfig.serviceAccountEmail does not match bootstrap"
                )

        if (trigger.get("filter") or None) != (spec.get("filter") or None):
            violations.append(f"trigger {name} filter does not match bootstrap")
        if dict(trigger.get("substitutions") or {}) != dict(spec.get("substitutions") or {}):
            violations.append(f"trigger {name} substitutions do not match bootstrap")

        obs_build = trigger.get("build")
        exp_build = spec.get("build")
        if not isinstance(obs_build, Mapping) or not isinstance(exp_build, Mapping):
            violations.append(f"trigger {name} has no inline build definition")
            continue
        obs_build_norm = _strip_empty_fields(obs_build)
        exp_build_norm = _strip_empty_fields(exp_build)
        extra_build = sorted(set(obs_build_norm) - set(exp_build_norm))
        if extra_build:
            violations.append(
                f"trigger {name} build sets unexpected field(s): {', '.join(extra_build)}"
            )
        for key in sorted(set(exp_build_norm) - {"steps"}):
            if obs_build_norm.get(key) != exp_build_norm[key]:
                violations.append(f"trigger {name} build.{key} does not match bootstrap")
        violations.extend(
            _compare_trigger_steps(
                name,
                obs_build.get("steps"),
                list(exp_build.get("steps", [])),
                expected,
                spec.get("self_expected_arg_index"),
            )
        )

    for name, count in seen.items():
        if count != 1:
            violations.append(f"the Cloud Build triggers list {name} {count} times, not once")
    return violations


def check_edge_inventory(
    services: list[Policy] | None,
    jobs: list[Policy] | None,
    backends: list[Policy] | None,
    expected: Mapping[str, Any],
) -> list[str]:
    """Asserts exact Cloud Run services, Cloud Run jobs, and Compute backend services
    (all empty when `app_deployed = false`, exact declared sets when `app_deployed = true`)."""
    return [
        *_check_exact_inventory(
            services,
            expected["services"],
            location_key="location",
            expected_location=expected["region"],
            singular="Cloud Run service",
            plural="Cloud Run services",
            undeclared_suffix="is not declared by bootstrap",
        ),
        *_check_exact_inventory(
            jobs,
            expected["jobs"],
            location_key="location",
            expected_location=expected["region"],
            singular="Cloud Run job",
            plural="Cloud Run jobs",
            undeclared_suffix="is not declared by bootstrap",
        ),
        *_check_exact_inventory(
            backends,
            expected["backends"],
            location_key="scope",
            expected_location="global",
            singular="Compute backend service",
            plural="Compute backend services",
            undeclared_suffix="is not declared by bootstrap",
        ),
    ]


def _has_unconditional_binding(policy: Policy | None, role: str, member: str) -> bool:
    if not isinstance(policy, Mapping):
        return False
    for binding in policy.get("bindings", []):
        condition = binding.get("condition")
        has_condition = isinstance(condition, Mapping) and bool(condition.get("expression"))
        if not has_condition and binding.get("role") == role and member in binding.get("members", []):
            return True
    return False


def check_edge_service(
    service_name: str,
    backend_name: str,
    service: Policy | None,
    service_policy: Policy | None,
    expected: Mapping[str, Any],
) -> list[str]:
    """Single-container Cloud Run service checks for `pre-prod`/`prod` (STY-312 S1)."""
    if service is None:
        return [f"cannot read the service {service_name}"]
    violations = []
    containers = service.get("template", {}).get("containers", [])
    if len(containers) != 1:
        violations.append(
            f"the service {service_name} runs {len(containers)} containers, expected 1"
        )
    for container in containers:
        for env in container.get("env", []):
            setting = env.get("name", "")
            if setting == "ROADMAPS_ENV":
                if "valueSource" in env or env.get("value") != "production":
                    violations.append(
                        f"{service_name} sets ROADMAPS_ENV to an unexpected value"
                    )
            elif setting == "ROADMAPS_LOCAL_MOCK_OIDC_URL":
                violations.append(f"{service_name} sets ROADMAPS_LOCAL_MOCK_OIDC_URL")
    if service.get("ingress") != "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER":
        violations.append(
            f"the service {service_name} ingress is not INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER"
        )
    if service.get("defaultUriDisabled") is not True:
        violations.append(f"the service {service_name} does not disable default_uri_disabled")

    iap_backends = set(expected.get("iap_backends", []))
    if backend_name in iap_backends:
        if service.get("invokerIamDisabled") is True:
            violations.append(f"the service {service_name} skips the invoker check while IAP is on")
        iap_agent = (
            f"serviceAccount:service-{expected['project_number']}@gcp-sa-iap.iam.gserviceaccount.com"
        )
        if service_policy is not None and not _has_unconditional_binding(
            service_policy, "roles/run.invoker", iap_agent
        ):
            violations.append(
                f"the service {service_name} does not grant roles/run.invoker to the project IAP agent"
            )
    else:
        mode = expected.get("non_iap_invocation_mode")
        if mode == "invoker_iam_disabled":
            if service.get("invokerIamDisabled") is not True:
                violations.append(
                    f"the service {service_name} does not set invoker_iam_disabled = true"
                )
        elif mode == "iam_invokers":
            if service.get("invokerIamDisabled") is True:
                violations.append(
                    f"the service {service_name} skips the invoker check under iam_invokers mode"
                )
            expected_invokers = expected.get("non_iap_invokers", {}).get(service_name, [])
            if not expected_invokers:
                violations.append(
                    f"the service {service_name} declares no invokers under iam_invokers mode"
                )
            elif service_policy is not None:
                for invoker in expected_invokers:
                    if not _has_unconditional_binding(
                        service_policy, "roles/run.invoker", invoker
                    ):
                        violations.append(
                            f"the service {service_name} is missing declared roles/run.invoker {invoker}"
                        )
        else:
            violations.append(
                f"the service {service_name} has missing or unknown non_iap_invocation_mode"
            )
    return violations


def _is_project_global_compute_ref(ref: Any, project: str, collection: str, name: str) -> bool:
    """Matches an exact global Compute Engine resource reference in `project` alone,
    refusing cross-project or regional references that share only the trailing name."""
    if not isinstance(ref, str):
        return False
    pattern = (
        r"^(?:https://(?:www|compute)\.googleapis\.com/compute/v1/|/)?"
        rf"projects/{re.escape(project)}/global/{collection}/{re.escape(name)}$"
    )
    return bool(re.fullmatch(pattern, ref))


def check_edge_backends(
    backends: list[Policy] | None,
    url_map: Policy | None,
    policies: Mapping[str, Policy | None],
    iap_members: list[str],
    expected: Mapping[str, Any],
) -> list[str]:
    """Per-backend IAP, Google-managed client, CDN-off, `deny` default/IAP-off, and
    Cloud Armor on all three backends (`editor`, `public-read`, `deny`)."""
    violations: list[str] = []
    project = expected["project"]
    if url_map is None:
        violations.append("cannot read the URL map edge")
    else:
        default_service = url_map.get("defaultService", "")
        if not _is_project_global_compute_ref(default_service, project, "backendServices", "deny"):
            violations.append("the URL map edge does not route defaultService to deny")

    if backends is None:
        return violations

    by_name = {
        b.get("name", ""): b for b in backends if b.get("scope") == "global"
    }
    iap_backends = set(expected.get("iap_backends", []))
    for name in EDGE_BACKENDS:
        backend = by_name.get(name)
        if backend is None:
            continue  # Missing backend already reported by check_edge_inventory.
        policy_ref = backend.get("securityPolicy")
        if not _is_project_global_compute_ref(policy_ref, project, "securityPolicies", name):
            violations.append(f"the backend {name} does not attach Cloud Armor policy {name}")
        iap = backend.get("iap") or {}
        iap_enabled = iap.get("enabled") is True
        if name == "deny":
            if iap_enabled:
                violations.append("the deny backend has IAP enabled")
            if backend.get("enableCDN") is True:
                violations.append("the deny backend has Cloud CDN enabled")
        elif name in iap_backends:
            if not iap_enabled:
                violations.append(f"the backend {name} does not have IAP enabled")
            if iap.get("oauth2ClientId"):
                violations.append(
                    f"the backend {name} sets a custom oauth2ClientId instead of Google's managed client"
                )
            if backend.get("enableCDN") is True:
                violations.append(f"the backend {name} has Cloud CDN enabled while IAP is on")
            backend_policy = policies.get(f"iap_backend:{name}")
            if backend_policy is not None:
                for member in iap_members:
                    if not _has_unconditional_binding(
                        backend_policy, "roles/iap.httpsResourceAccessor", member
                    ):
                        violations.append(
                            f"iap_backend:{name} is missing declared IAP accessor {member}"
                        )
        else:
            if iap_enabled:
                violations.append(f"the backend {name} has IAP enabled outside iap_backends")
    return violations


# ---------------------------------------------------------------------------
# Entry evaluation & profile dispatch
# ---------------------------------------------------------------------------


def _evaluate_dev(
    observed: Mapping[str, Any],
    expected: Mapping[str, Any],
    now: datetime | None = None,
) -> list[str]:
    allowed = dict(expected["allowed"])
    policies = {**dict.fromkeys(allowed), **observed["policies"]}
    iap_members = observed.get("iap_members")
    if iap_members is None:
        return ["cannot read the IAP accessors from the dev variables file"]
    if not all(isinstance(m, str) and IAP_MEMBER.fullmatch(m) for m in iap_members):
        return [
            "the dev variables file lists an IAP accessor who is not an individual wales.nhs.uk account in lowercase"
        ]
    if observed.get("waived_org_policies") != expected["waived_org_policies"]:
        return ["the dev variables file waives other organisation policies than bootstrap does"]
    for name in expected["services"]:
        allowed[f"iap_service:{name}"] = [
            *allowed[f"iap_service:{name}"],
            *({"role": "roles/iap.httpsResourceAccessor", "member": m} for m in iap_members),
        ]
    return [
        *check_org_policies(observed["org_policies"], expected["org_policies"]),
        *check_policies(
            policies,
            observed["role_permissions"],
            allowed,
            expected["project_number"],
            [expected["runtime_member"]],
            now=now,
        ),
        *(
            v
            for name in expected["services"]
            for v in check_service(name, observed["service_configs"].get(name))
        ),
        *check_iap_settings(observed["iap_settings"], iap_levels(expected)),
        *check_inventory(observed["triggers"], observed["services"], expected),
        *check_keys(observed["service_account_keys"], env_label="dev"),
    ]


def _evaluate_edge(
    observed: Mapping[str, Any],
    expected: Mapping[str, Any],
    now: datetime | None = None,
) -> list[str]:
    if expected.get("waived_org_policies"):
        return ["non-dev environments waive zero organisation policies"]
    org = expected["org_policies"]
    if org.get("locations") is None or org.get("ingress") is None:
        return ["non-dev environments require both locations and ingress organisation policies"]

    app_deployed = bool(expected.get("app_deployed", False))
    iap_backends = list(expected.get("iap_backends", []))
    if not app_deployed:
        if expected["services"] or expected["jobs"] or expected["backends"] or iap_backends:
            return ["app_deployed = false requires empty services, jobs, backends and iap_backends"]
        iap_members: list[str] = []
    else:
        invalid_backends = set(iap_backends) - set(EDGE_SERVICE_BACKENDS)
        if invalid_backends:
            return [
                f"iap_backends names unsupported backend(s): {', '.join(sorted(invalid_backends))}"
            ]
        if iap_backends:
            raw_members = observed.get("iap_members")
            if raw_members is None:
                return ["cannot read temporary_iap_members from the environment variables file"]
            if not raw_members or not all(
                isinstance(m, str) and EDGE_IAP_MEMBER.fullmatch(m) for m in raw_members
            ):
                return [
                    "temporary_iap_members must list domain:wales.nhs.uk or lowercase user:<name>@wales.nhs.uk accounts"
                ]
            iap_members = list(raw_members)
        else:
            iap_members = []

    allowed = {k: list(v) for k, v in expected["allowed"].items()}
    if app_deployed:
        iap_agent = (
            f"serviceAccount:service-{expected['project_number']}@gcp-sa-iap.iam.gserviceaccount.com"
        )
        for backend_name, service_name in EDGE_SERVICE_BACKENDS.items():
            if backend_name in iap_backends:
                allowed[f"iap_backend:{backend_name}"] = [
                    *allowed.get(f"iap_backend:{backend_name}", []),
                    *({"role": "roles/iap.httpsResourceAccessor", "member": m} for m in iap_members),
                ]
                allowed[f"run_service:{service_name}"] = [
                    *allowed.get(f"run_service:{service_name}", []),
                    {"role": "roles/run.invoker", "member": iap_agent},
                ]
            elif expected.get("non_iap_invocation_mode") == "iam_invokers":
                invokers = expected.get("non_iap_invokers", {}).get(service_name, [])
                allowed[f"run_service:{service_name}"] = [
                    *allowed.get(f"run_service:{service_name}", []),
                    *({"role": "roles/run.invoker", "member": m} for m in invokers),
                ]

    # Every resource bootstrap declares grants on, plus every SA policy observed, is judged.
    policies = {
        **dict.fromkeys(allowed),
        **{k: v for k, v in observed["policies"].items() if not k.startswith("pubsub_topic:")},
    }
    # `EXPECTED_IAP_VIEWER_PERMISSIONS` is authoritative and cannot be overridden by payload.
    pinned = {
        **expected.get("pinned_role_permissions", {}),
        "roles/iap.viewer": sorted(EXPECTED_IAP_VIEWER_PERMISSIONS),
    }

    violations = [
        *check_org_policies(observed["org_policies"], org),
        *check_pinned_roles(observed["role_permissions"], pinned),
        *check_policies(
            policies,
            observed["role_permissions"],
            allowed,
            expected["project_number"],
            expected.get("restricted_members", []),
            allowed_conditional=expected.get("allowed_conditional"),
            bounded_impersonation=expected.get("bounded_impersonation", ()),
            forbid_project_impersonation=True,
            now=now,
        ),
        *check_pubsub_publishers(
            observed["policies"],
            observed["role_permissions"],
            expected.get("pubsub_topic_publishers", {}),
            project_allowed=allowed.get("project", ()),
            project_number=expected["project_number"],
        ),
        *check_iap_settings(observed["iap_settings"], iap_levels(expected)),
        *check_edge_triggers(observed["triggers"], expected),
        *check_edge_inventory(
            observed["services"], observed.get("jobs"), observed.get("backends"), expected
        ),
        *check_keys(
            observed["service_account_keys"],
            env_label=expected.get("environment", "the project"),
        ),
    ]
    if app_deployed:
        for backend_name, service_name in EDGE_SERVICE_BACKENDS.items():
            violations.extend(
                check_edge_service(
                    service_name,
                    backend_name,
                    observed["service_configs"].get(service_name),
                    observed["policies"].get(f"run_service:{service_name}"),
                    expected,
                )
            )
        violations.extend(
            check_edge_backends(
                observed.get("backends"),
                observed.get("url_map"),
                observed["policies"],
                iap_members,
                expected,
            )
        )
    return violations


def evaluate(
    observed: Mapping[str, Any],
    expected: Mapping[str, Any],
    *,
    now: datetime | None = None,
) -> list[str]:
    """Every violation in what was read, against what bootstrap declares."""
    profile = expected.get("profile", "dev")
    if profile == "dev":
        return _evaluate_dev(observed, expected, now=now)
    if profile == "edge":
        return _evaluate_edge(observed, expected, now=now)
    return [f"unknown policy-check profile {profile}"]


def iap_levels(expected: Mapping[str, Any]) -> dict[str, str]:
    """Each IAP level the project owns, by IAP's own resource name."""
    project = f"projects/{expected['project_number']}"
    if expected.get("profile", "dev") == "edge":
        compute = f"{project}/iap_web/compute"
        return {
            "project": project,
            "iap_web": f"{project}/iap_web",
            "iap_web_compute": compute,
            **{f"iap_backend:{name}": f"{compute}/services/{name}" for name in expected["backends"]},
        }
    region = f"{project}/iap_web/cloud_run-{expected['region']}"
    return {
        "project": project,
        "iap_web": f"{project}/iap_web",
        "iap_web_region": region,
        **{f"iap_service:{name}": f"{region}/services/{name}" for name in expected["services"]},
    }


def check_infra_apply(fetch: Fetch, expected: Mapping[str, Any], build_id: str, commit: str) -> list[str]:
    """The infra-apply build that woke this check is infra-apply's, on that commit.

    The Pub/Sub message is only a wake-up: its build is read again from Cloud Build.
    """
    if not BUILD_ID.fullmatch(build_id) or not COMMIT.fullmatch(commit):
        return ["the wake-up message names a malformed build ID or commit"]
    base = f"https://cloudbuild.googleapis.com/v1/projects/{expected['project']}/locations/{expected['region']}"
    trigger = fetch("GET", f"{base}/triggers/{expected['infra_apply']['trigger']}", None)
    build = fetch("GET", f"{base}/builds/{urllib.parse.quote(build_id, safe='')}", None)
    if trigger is None or build is None:
        return [f"cannot read infra-apply's trigger or build {build_id}"]
    violations = []
    if build.get("buildTriggerId") != trigger.get("id"):
        violations.append(f"build {build_id} is not infra-apply's")
    if not build.get("serviceAccount", "").endswith(f"/{expected['infra_apply']['service_account']}"):
        violations.append(f"build {build_id} did not run as dev-infra-apply")
    if build.get("substitutions", {}).get("COMMIT_SHA") != commit:
        violations.append(f"build {build_id} did not apply {commit}")
    if build.get("status") not in expected["terminal_statuses"]:
        violations.append(f"build {build_id} has not finished")
    return violations


# ---------------------------------------------------------------------------
# Gathering from Google REST APIs (project-scoped)
# ---------------------------------------------------------------------------


def _run_locations(fetch: Fetch, project: str, region: str) -> list[str] | None:
    locations = _list(
        fetch, f"https://run.googleapis.com/v1/projects/{project}/locations?pageSize=100", "locations"
    )
    if locations is None:
        return None
    ids = [entry.get("locationId", "") for entry in locations]
    if region not in ids or not all(ids):
        return None
    return ids


def _run_jobs(fetch: Fetch, project: str, locations: list[str] | None) -> list[Policy] | None:
    """Every Cloud Run v2 job across every Cloud Run location, or None when any location
    list is unreadable."""
    if locations is None:
        return None
    jobs: list[Policy] = []
    for location in locations:
        raw = _list(
            fetch,
            f"https://run.googleapis.com/v2/projects/{project}/locations/{location}/jobs?pageSize=200",
            "jobs",
        )
        if raw is None:
            return None
        for entry in raw:
            match = RUN_V2_JOB_NAME.fullmatch(entry.get("name", ""))
            if not match:
                return None
            jobs.append({"location": match.group(1), "name": match.group(2)})
    return jobs


def _backend_services(fetch: Fetch, project: str) -> list[Policy] | None:
    """Every Compute backend service across global and every region, or None when
    unreadable or any scope is malformed."""
    base = (
        f"https://compute.googleapis.com/compute/v1/projects/{project}/aggregated/backendServices"
    )
    found: list[Policy] = []
    token = None
    for _ in range(MAX_PAGES):
        url = f"{base}?pageToken={urllib.parse.quote(token, safe='')}" if token else base
        page = fetch("GET", url, None)
        if page is None or not isinstance(page.get("items"), Mapping):
            return None
        for scope, scoped in page["items"].items():
            if not isinstance(scoped, Mapping):
                return None
            for backend in scoped.get("backendServices", []):
                found.append({**backend, "scope": scope})
        token = page.get("nextPageToken")
        if not token:
            return found
    return None


def gather(fetch: Fetch, expected: Mapping[str, Any]) -> dict[str, Any]:
    """Reads everything evaluate() judges, from inside the project alone."""
    profile = expected.get("profile", "dev")
    project, region = expected["project"], expected["region"]
    org = expected["org_policies"]
    constraints = [
        *org["enforced"],
        *([org["locations"]["constraint"]] if org.get("locations") else []),
        *([org["ingress"]["constraint"]] if org.get("ingress") else []),
    ]
    org_policies = {
        c: fetch(
            "GET",
            f"https://orgpolicy.googleapis.com/v2/projects/{project}/policies/{c}:getEffectivePolicy",
            None,
        )
        for c in constraints
    }
    v3 = {"options": {"requestedPolicyVersion": 3}}
    iap = {level: f"https://iap.googleapis.com/v1/{name}" for level, name in iap_levels(expected).items()}
    run = f"https://run.googleapis.com/v2/projects/{project}/locations/{region}/services"
    policies: dict[str, Policy | None] = {
        "project": fetch(
            "POST",
            f"https://cloudresourcemanager.googleapis.com/v1/projects/{project}:getIamPolicy",
            v3,
        ),
        **{level: fetch("POST", f"{url}:getIamPolicy", v3) for level, url in iap.items() if level != "project"},
    }
    for service in expected["services"]:
        policies[f"run_service:{service}"] = fetch(
            "GET", f"{run}/{service}:getIamPolicy?options.requestedPolicyVersion=3", None
        )
    accounts = _list(
        fetch, f"https://iam.googleapis.com/v1/projects/{project}/serviceAccounts?pageSize=100", "accounts"
    )
    # An answer without the accounts bootstrap made is not the whole list.
    if accounts is not None and not set(expected["service_accounts"]) <= {
        a.get("email") for a in accounts
    }:
        accounts = None
    sa_emails = sorted(
        set(expected["service_accounts"])
        | ({a["email"] for a in accounts} if accounts is not None and profile == "edge" else set())
    )
    # IAM REST `projects.serviceAccounts.getIamPolicy` takes `options.requestedPolicyVersion`
    # as a query parameter with an empty POST body so conditional bindings (such as <=2h
    # impersonation) return as policy version 3 with their `condition` intact.
    for email in sa_emails:
        policies[f"service_account:{email}"] = fetch(
            "POST",
            f"https://iam.googleapis.com/v1/projects/{project}/serviceAccounts/{email}:getIamPolicy?options.requestedPolicyVersion=3",
            None,
        )
    for topic in expected.get("pubsub_topic_publishers", {}):
        policies[f"pubsub_topic:{topic}"] = fetch(
            "GET",
            f"https://pubsub.googleapis.com/v1/projects/{project}/topics/{topic}:getIamPolicy?options.requestedPolicyVersion=3",
            None,
        )
    roles = {b["role"] for p in policies.values() if p for b in p.get("bindings", [])}
    roles.update(expected.get("pinned_role_permissions", {}))
    if profile == "edge":
        roles.add("roles/iap.viewer")
    roles.update(r["role"] for r in expected.get("bounded_impersonation", []))
    role_permissions = {role: _role_permissions(fetch, role) for role in sorted(roles)}

    members: Any = None
    waived: Any = None
    if profile == "dev" or (expected.get("app_deployed") and expected.get("iap_backends")):
        variables = fetch(
            "GET",
            f"https://storage.googleapis.com/storage/v1/b/{expected['config_bucket']}/o/"
            f"{urllib.parse.quote(expected['config_object'], safe='')}?alt=media",
            None,
        )
        if isinstance(variables, dict):
            if profile == "dev":
                members = variables.get("iap_members")
                waived = variables.get("waived_org_policies", [])
            else:
                members = variables.get("temporary_iap_members")

    locations = _run_locations(fetch, project, region)
    services = _list(
        fetch,
        f"https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/{project}/services?limit=500",
        knative=True,
    )
    result: dict[str, Any] = {
        "triggers": _triggers_for_locations(fetch, project, locations),
        "services": None
        if services is None
        else [
            {
                "name": s["metadata"]["name"],
                "location": s["metadata"].get("labels", {}).get("cloud.googleapis.com/location", ""),
            }
            for s in services
        ],
        "org_policies": org_policies,
        "policies": policies,
        "role_permissions": role_permissions,
        "service_configs": {s: fetch("GET", f"{run}/{s}", None) for s in expected["services"]},
        "iap_settings": {level: fetch("GET", f"{url}:iapSettings", None) for level, url in iap.items()},
        "iap_members": members if isinstance(members, list) else None,
        "waived_org_policies": sorted(waived)
        if isinstance(waived, list) and all(isinstance(c, str) for c in waived)
        else None,
        "service_account_keys": None
        if accounts is None
        else {a["email"]: _user_managed_keys(fetch, project, a["email"]) for a in accounts},
    }
    if profile == "edge":
        result["jobs"] = _run_jobs(fetch, project, locations)
        result["backends"] = _backend_services(fetch, project)
        if expected.get("app_deployed"):
            result["url_map"] = fetch(
                "GET",
                f"https://compute.googleapis.com/compute/v1/projects/{project}/global/urlMaps/edge",
                None,
            )
    return result


def _triggers_for_locations(
    fetch: Fetch, project: str, locations: list[str] | None
) -> list[Policy] | None:
    if locations is None:
        return None
    triggers: list[Policy] = []
    for location in [*locations, "global"]:
        found = _list(
            fetch,
            f"https://cloudbuild.googleapis.com/v1/projects/{project}/locations/{location}/triggers?pageSize=200",
            "triggers",
        )
        if found is None:
            return None
        triggers += [{**trigger, "location": location} for trigger in found]
    return triggers


def _triggers(fetch: Fetch, project: str, region: str) -> list[Policy] | None:
    """Every Cloud Build trigger, each with its location, or None when any list is
    unreadable. Cloud Build lists triggers one location at a time and has no list of its
    locations, so this reads every location Cloud Run lists for the project, and global:
    a region Cloud Build serves and Cloud Run does not would go unread (none today)."""
    return _triggers_for_locations(fetch, project, _run_locations(fetch, project, region))


def _list(fetch: Fetch, url: str, field: str = "items", knative: bool = False) -> list[Any] | None:
    """Every page of a Google list, or of a Cloud Run v1 (Knative) one, or None when any
    page is unreadable, reports a region it could not reach, or the pages never end."""
    found: list[Any] = []
    token = None
    for _ in range(MAX_PAGES):
        param = "continue" if knative else "pageToken"
        page = fetch("GET", f"{url}&{param}={urllib.parse.quote(token, safe='')}" if token else url, None)
        if page is None or page.get("unreachable"):
            return None
        found += page.get(field, [])
        token = page.get("metadata", {}).get("continue") if knative else page.get("nextPageToken")
        if not token:
            return found
    return None


def _user_managed_keys(fetch: Fetch, project: str, email: str) -> list[Policy] | None:
    answer = fetch(
        "GET",
        f"https://iam.googleapis.com/v1/projects/{project}/serviceAccounts/{email}/keys?keyTypes=USER_MANAGED",
        None,
    )
    return list(answer.get("keys", [])) if answer is not None else None


def _role_permissions(fetch: Fetch, role: str) -> list[str] | None:
    # A predefined role, or one of this project's own; one defined above the project is
    # unreadable here, and so refused.
    if not re.fullmatch(r"(roles|projects/[a-z0-9-]+/roles)/[A-Za-z0-9_.]+", role):
        return None
    answer = fetch("GET", f"https://iam.googleapis.com/v1/{role}", None)
    return list(answer.get("includedPermissions", [])) if answer is not None else None


def _close_quietly(error: urllib.error.HTTPError) -> None:
    if error.fp is not None:
        with contextlib.suppress(OSError, http.client.HTTPException):
            error.close()


def http_fetch(
    token: str,
    *,
    open_url: Callable[..., Any] = urllib.request.urlopen,
    sleep: Callable[[float], None] = time.sleep,
) -> Fetch:
    """Google's REST APIs with the build's own token; retries transient read failures, then returns None."""

    def fetch(method: str, url: str, body: Any) -> Any:
        data = json.dumps(body).encode() if body is not None else None
        clean_url = url.split("?", 1)[0]
        for delay in (*FETCH_RETRY_DELAYS, None):
            request = urllib.request.Request(url, data=data, method=method)
            request.add_header("Authorization", f"Bearer {token}")
            if data is not None:
                request.add_header("Content-Type", "application/json")
            try:
                with open_url(request, timeout=30) as response:
                    return json.loads(response.read().decode("utf-8"))
            except urllib.error.HTTPError as error:
                _close_quietly(error)
                retryable = error.code in TRANSIENT_HTTP_STATUSES
                failure: Exception = error
            except (urllib.error.URLError, http.client.HTTPException, OSError) as error:
                retryable = True
                failure = error
            except (UnicodeDecodeError, json.JSONDecodeError) as error:
                retryable = False
                failure = error

            detail = " ".join(str(failure).split()) or type(failure).__name__
            if retryable and delay is not None:
                print(
                    f"policy-check: {method} {clean_url}: {detail} (retrying in {delay:g}s)",
                    file=sys.stderr,
                )
                sleep(delay)
                continue
            print(f"policy-check: {method} {clean_url}: {detail}", file=sys.stderr)
            return None

    return fetch


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--expected", required=True)
    args = parser.parse_args(argv)
    infra_build = os.environ.get("INFRA_BUILD_ID", "")
    commit = os.environ.get("CHECKED_COMMIT", "")
    with open(args.expected, encoding="utf-8") as file:
        expected = json.load(file)

    fetch = http_fetch(os.environ["ACCESS_TOKEN"])

    violations = []
    if infra_build or commit:
        violations += check_infra_apply(fetch, expected, infra_build, commit)
    violations += evaluate(gather(fetch, expected), expected)
    for violation in violations:
        print(f"policy-check: FAIL: {violation}")
    if violations:
        return 1
    print("policy-check: PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
