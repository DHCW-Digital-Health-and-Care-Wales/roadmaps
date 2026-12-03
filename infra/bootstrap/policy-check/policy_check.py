"""policy-check: what `dev`'s identities and IAP admit, checked after every apply.

Runs as dev-policy-checker in the policy-check build that infra/bootstrap/ loads inline
(STY-119 D27, D32), strictly inside the `dev` project: it reads the effective
organisation policies `dev` relies on, IAP's policy at all three levels (`iap_web`,
`iap_web/cloud_run-<region>` and the service), the service's own IAM policy and
configuration, and project and service-account IAM, and fails on any grant of a watched
permission that bootstrap did not declare, any grant to allUsers or
allAuthenticatedUsers, and any policy it cannot read. Ancestor folder and organisation
grants are DHCW's organisation administrators' to check, out of band (STY-119 D32).

    INFRA_BUILD_ID=<id> CHECKED_COMMIT=<sha> policy_check.py --expected expected.json

The two variables name the infra-apply build that woke the check and its commit, both
empty for a scheduled run; anyone who can start a build can choose them, so they are
validated before any use.

Standard library only: it runs on the gcloud image's bundled Python, and its unit tests
(infra/tests/test_policy_check.py) on any Python 3.12 or later.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable, Mapping
from typing import Any

# A grant of any of these lets its holder reach `dev` or act as one of its identities.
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
    }
)
PUBLIC = frozenset({"allUsers", "allAuthenticatedUsers"})
SIGN_IN_SETTING = re.compile(r"^ROADMAPS_(GOOGLE|ENTRA)_")
# No query: libpq's `host` or `hostaddr` parameter would name another server.
LOOPBACK_DATABASE = re.compile(r"^[a-z0-9+]+://[^@/]+@127\.0\.0\.1(:[0-9]+)?/[^?]*$")
# Who IAP may admit: individual NHS Wales accounts alone (STY-119 D8, D12).
IAP_MEMBER = re.compile(r"^user:[A-Za-z0-9._%+-]+@wales\.nhs\.uk$")
BUILD_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
COMMIT = re.compile(r"^[0-9a-f]{40}$")

Policy = Mapping[str, Any]
# (method, url, JSON body or None) -> the decoded answer, or None when it is not 200.
Fetch = Callable[[str, str, Any], Any]


# The domains of Google's own service agents for the APIs infra/bootstrap/ enables, each
# named: a user-managed account's domain is its project's ID, and no reserved prefix
# keeps another project's ID from looking like one. STY-126 records the agents `dev`
# actually holds; one missing here fails the check closed until it is added.
SERVICE_AGENT_DOMAINS = "(" + "|".join(
    [
        "gcp-sa-artifactregistry",
        "gcp-sa-cloudbuild",
        "gcp-sa-cloudscheduler",
        "gcp-sa-containerscanning",
        "gcp-sa-iap",
        "gcp-sa-logging",
        "gcp-sa-monitoring-notification",
        "gcp-sa-pubsub",
        "gcp-sa-secretmanager",
        "serverless-robot-prod",
        "containerregistry",
        "compute-system",
    ]
) + ")"


def is_service_agent(member: str, project_number: str) -> bool:
    """Google's own agents for this project, which hold their roles by design."""
    return bool(
        re.fullmatch(
            rf"serviceAccount:service-{project_number}@{SERVICE_AGENT_DOMAINS}\.iam\.gserviceaccount\.com",
            member,
        )
    ) or member == f"serviceAccount:{project_number}@cloudservices.gserviceaccount.com"


def check_org_policies(observed: Mapping[str, Policy | None], expected: Mapping[str, Any]) -> list[str]:
    """Each boolean constraint enforced unconditionally; locations held to the UK."""
    violations = []
    for constraint in expected["enforced"]:
        rules = _rules(observed.get(constraint))
        if rules is None:
            violations.append(f"cannot read the effective policy of {constraint}")
        elif not rules or not all(r.get("enforce") is True and "condition" not in r for r in rules):
            violations.append(f"{constraint} is not enforced")
    locations = expected["locations"]
    rules = _rules(observed.get(locations["constraint"]))
    allowed = set(locations["allowed"])
    if rules is None:
        violations.append(f"cannot read the effective policy of {locations['constraint']}")
    elif not rules or not all(
        "condition" not in r
        # A rule that allows every location lists no values.
        and (
            r.get("denyAll") is True
            or (bool(r.get("values", {}).get("allowedValues")) and set(r["values"]["allowedValues"]) <= allowed)
        )
        for r in rules
    ):
        violations.append(f"{locations['constraint']} does not hold resources to {', '.join(sorted(allowed))}")
    return violations


def _rules(policy: Policy | None) -> list[Mapping[str, Any]] | None:
    if policy is None:
        return None
    return list(policy.get("spec", {}).get("rules", []))


def check_policies(
    policies: Mapping[str, Policy | None],
    role_permissions: Mapping[str, Iterable[str] | None],
    allowed: Mapping[str, Iterable[Mapping[str, str]]],
    project_number: str,
) -> list[str]:
    """Every grant of a watched permission is one declared for its resource."""
    violations = []
    for resource, policy in policies.items():
        if policy is None:
            violations.append(f"cannot read the IAM policy of {resource}")
            continue
        declared = {(g["role"], g["member"]) for g in allowed.get(resource, [])}
        agents_allowed = resource == "project" or resource.startswith("service_account:")
        for binding in policy.get("bindings", []):
            role = binding["role"]
            permissions = role_permissions.get(role)
            for member in binding.get("members", []):
                if member in PUBLIC:
                    violations.append(f"{resource} grants {role} to {member}")
                elif permissions is None:
                    violations.append(f"cannot read the permissions of {role}, granted on {resource} to {member}")
                elif WATCHED & set(permissions) and (role, member) not in declared:
                    if not (agents_allowed and is_service_agent(member, project_number)):
                        violations.append(f"{resource} grants {role} to {member}, which bootstrap does not declare")
    return violations


def check_service(service: Policy | None) -> list[str]:
    """IAP on, the invoker check on, no sign-in client, every database on loopback."""
    if service is None:
        return ["cannot read the dev service"]
    violations = []
    if service.get("invokerIamDisabled") is True:
        violations.append("the dev service skips the invoker check")
    if service.get("iapEnabled") is not True:
        violations.append("IAP does not front the dev service")
    for container in service.get("template", {}).get("containers", []):
        for env in container.get("env", []):
            name = env.get("name", "")
            if SIGN_IN_SETTING.match(name):
                violations.append(f"{container.get('name')} sets the sign-in setting {name}")
            if name.endswith("DATABASE_URL") and not LOOPBACK_DATABASE.match(env.get("value", "")):
                violations.append(f"{container.get('name')}'s {name} is not the loopback sidecar")
    return violations


def check_inventory(triggers: list[Policy] | None, services: list[Policy] | None, expected: Mapping[str, Any]) -> list[str]:
    """No trigger beyond the pipeline's, none on a pull request, and no Cloud Run service
    in `dev`'s region but `dev` itself: a merged commit runs as dev-infra-apply, which
    could add either."""
    if triggers is None or services is None:
        return ["cannot list dev's Cloud Build triggers or Cloud Run services"]
    violations = []
    for trigger in triggers:
        name = trigger.get("name", "")
        if name not in expected["triggers"]:
            violations.append(f"the trigger {name} is not the pipeline's")
        if "pullRequest" in trigger.get("repositoryEventConfig", {}) or "pullRequest" in trigger.get("github", {}):
            violations.append(f"the trigger {name} runs on a pull request")
    for service in services:
        name = service.get("name", "").rsplit("/", 1)[-1]
        if name != expected["service"]:
            violations.append(f"the Cloud Run service {name} is not dev's")
    return violations


def evaluate(observed: Mapping[str, Any], expected: Mapping[str, Any]) -> list[str]:
    """Every violation in what was read, against what bootstrap declares."""
    allowed = dict(expected["allowed"])
    iap_members = observed.get("iap_members")
    if iap_members is None:
        return ["cannot read the IAP accessors from the dev variables file"]
    if not all(isinstance(m, str) and IAP_MEMBER.match(m) for m in iap_members):
        return ["the dev variables file lists an IAP accessor who is not an individual wales.nhs.uk account"]
    allowed["iap_service"] = [
        *allowed["iap_service"],
        *({"role": "roles/iap.httpsResourceAccessor", "member": m} for m in iap_members),
    ]
    return [
        *check_org_policies(observed["org_policies"], expected["org_policies"]),
        *check_policies(observed["policies"], observed["role_permissions"], allowed, expected["project_number"]),
        *check_service(observed["service"]),
        *check_inventory(observed["triggers"], observed["services"], expected),
    ]


def check_infra_apply(fetch: Fetch, expected: Mapping[str, Any], build_id: str, commit: str) -> list[str]:
    """The infra-apply build that woke this check is infra-apply's, on that commit.

    The Pub/Sub message is only a wake-up: its build is read again from Cloud Build.
    """
    if not BUILD_ID.match(build_id) or not COMMIT.match(commit):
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


def gather(fetch: Fetch, expected: Mapping[str, Any]) -> dict[str, Any]:
    """Reads everything evaluate() judges, from inside the project alone."""
    project, number, region, service = (
        expected["project"],
        expected["project_number"],
        expected["region"],
        expected["service"],
    )
    org = expected["org_policies"]
    org_policies = {
        c: fetch("GET", f"https://orgpolicy.googleapis.com/v2/projects/{project}/policies/{c}:getEffectivePolicy", None)
        for c in [*org["enforced"], org["locations"]["constraint"]]
    }
    v3 = {"options": {"requestedPolicyVersion": 3}}
    iap = f"https://iap.googleapis.com/v1/projects/{number}/iap_web"
    run = f"https://run.googleapis.com/v2/projects/{project}/locations/{region}/services/{service}"
    policies: dict[str, Policy | None] = {
        "project": fetch("POST", f"https://cloudresourcemanager.googleapis.com/v1/projects/{project}:getIamPolicy", v3),
        "run_service": fetch("GET", f"{run}:getIamPolicy?options.requestedPolicyVersion=3", None),
        "iap_web": fetch("POST", f"{iap}:getIamPolicy", v3),
        "iap_web_region": fetch("POST", f"{iap}/cloud_run-{region}:getIamPolicy", v3),
        "iap_service": fetch("POST", f"{iap}/cloud_run-{region}/services/{service}:getIamPolicy", v3),
    }
    for email in expected["service_accounts"]:
        policies[f"service_account:{email}"] = fetch(
            "POST", f"https://iam.googleapis.com/v1/projects/{project}/serviceAccounts/{email}:getIamPolicy", v3
        )
    roles = {b["role"] for p in policies.values() if p for b in p.get("bindings", [])}
    role_permissions = {role: _role_permissions(fetch, role) for role in sorted(roles)}
    variables = fetch(
        "GET",
        f"https://storage.googleapis.com/storage/v1/b/{expected['config_bucket']}/o/"
        f"{urllib.parse.quote(expected['config_object'], safe='')}?alt=media",
        None,
    )
    members = variables.get("iap_members") if isinstance(variables, dict) else None
    builds = f"https://cloudbuild.googleapis.com/v1/projects/{project}/locations"
    trigger_lists = [fetch("GET", f"{builds}/{location}/triggers?pageSize=200", None) for location in (region, "global")]
    service_list = fetch("GET", f"https://run.googleapis.com/v2/projects/{project}/locations/{region}/services?pageSize=200", None)
    return {
        "triggers": None if None in trigger_lists else [t for found in trigger_lists for t in found.get("triggers", [])],
        "services": None if service_list is None else service_list.get("services", []),
        "org_policies": org_policies,
        "policies": policies,
        "role_permissions": role_permissions,
        "service": fetch("GET", run, None),
        "iap_members": members if isinstance(members, list) else None,
    }


def _role_permissions(fetch: Fetch, role: str) -> list[str] | None:
    # A predefined role, or one of this project's own; one defined above the project is
    # unreadable here, and so refused.
    if not re.fullmatch(r"(roles|projects/[a-z0-9-]+/roles)/[A-Za-z0-9_.]+", role):
        return None
    answer = fetch("GET", f"https://iam.googleapis.com/v1/{role}", None)
    return list(answer.get("includedPermissions", [])) if answer is not None else None


def http_fetch(token: str) -> Fetch:
    """Google's REST APIs with the build's own token; any answer but 200 is None."""

    def fetch(method: str, url: str, body: Any) -> Any:
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(url, data=data, method=method)
        request.add_header("Authorization", f"Bearer {token}")
        if data is not None:
            request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.loads(response.read())
        except (urllib.error.URLError, json.JSONDecodeError) as error:
            print(f"policy-check: {method} {url.split('?')[0]}: {error}", file=sys.stderr)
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

    token = subprocess.run(
        ["gcloud", "auth", "print-access-token"], check=True, capture_output=True, text=True
    ).stdout.strip()
    fetch = http_fetch(token)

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
