"""policy-check: what `dev`'s identities and IAP admit, checked after every apply.

Runs as dev-policy-checker in the policy-check build that infra/bootstrap/ loads inline
(STY-119 D27, D32), which fetches this file from the config bucket and runs it only once
it matches the hash pinned in the build (STY-162 D1), strictly inside the `dev` project:
it reads the effective organisation policies `dev` relies on, IAP's policy at all three
levels (`iap_web`, `iap_web/cloud_run-<region>` and each service), IAP's settings at
those and the project, each declared service's own IAM policy and configuration, project
and service-account IAM, the triggers and services in every region and every service
account's keys, and fails on any grant of a watched permission that bootstrap did not
declare, any grant to dev-runtime it did not declare, any grant to allUsers or
allAuthenticatedUsers, IAP answering a preflight unauthenticated at any level, any
trigger or service but the pipeline's, any user-managed service account key, and any
policy or setting it cannot read. An organisation policy the owner waived for `dev` (STY-126 D3) is
left out of what bootstrap declares, and so is neither read nor judged; the `dev`
variables file must waive the same. Ancestor folder and organisation
grants are DHCW's organisation administrators' to check, out of band (STY-119 D32).

    ACCESS_TOKEN=<token> INFRA_BUILD_ID=<id> CHECKED_COMMIT=<sha> policy_check.py --expected expected.json

ACCESS_TOKEN is the build's own, which its step reads from the metadata server. The other
two name the infra-apply build that woke the check and its commit, both empty for a
scheduled run; anyone who can start a build can choose them, so they are validated before
any use.

Standard library only: it runs on the gcloud image's bundled Python, and its unit tests
(infra/tests/test_policy_check.py) on any Python 3.12 or later.
"""

from __future__ import annotations

import argparse
import contextlib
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
        # A key is a credential for the account, usable from anywhere (STY-126 D3).
        "iam.serviceAccountKeys.create",
    }
)
PUBLIC = frozenset({"allUsers", "allAuthenticatedUsers"})
SIGN_IN_SETTING = re.compile(r"^ROADMAPS_(GOOGLE|ENTRA)_")
# No query (libpq's `host`/`hostaddr` parameter would name another server), fragment or whitespace.
LOOPBACK_DATABASE = re.compile(r"^[a-z0-9+]+://[^@/?\s#]+@127\.0\.0\.1(:[0-9]+)?/[^?\s#]*$")
# Who IAP may admit: individual NHS Wales accounts alone (STY-119 D8, D12).
# In lowercase, as IAM stores a `user:` member's address, so each matches its
# grant exactly; matched whole, so no trailing newline slips through (DEF-049).
IAP_MEMBER = re.compile(r"^user:[a-z0-9._%+-]+@wales\.nhs\.uk$")
BUILD_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
COMMIT = re.compile(r"^[0-9a-f]{40}$")
# A list this long is not `dev`'s: one that never ends fails closed rather than hanging.
MAX_PAGES = 50
TRANSIENT_HTTP_STATUSES = frozenset({429, 500, 502, 503, 504})
# Four attempts (1 initial + 3 retries, 7s wait) per read-only call.
FETCH_RETRY_DELAYS: tuple[float, ...] = (1.0, 2.0, 4.0)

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
        "gcp-sa-eventarc",
        "gcp-sa-iap",
        "gcp-sa-logging",
        "gcp-sa-monitoring-notification",
        "gcp-sa-pubsub",
        "gcp-sa-secretmanager",
        "gcp-sa-workflows",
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
    """Each boolean constraint enforced unconditionally; locations held to the UK, unless
    waived (no `locations`)."""
    violations = []
    for constraint in expected["enforced"]:
        rules = _rules(observed.get(constraint))
        if rules is None:
            violations.append(f"cannot read the effective policy of {constraint}")
        elif not rules or not all(r.get("enforce") is True and "condition" not in r for r in rules):
            violations.append(f"{constraint} is not enforced")
    locations = expected["locations"]
    if locations is None:
        return violations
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
    runtime: str,
) -> list[str]:
    """Every grant of a watched permission, and every grant of any role to dev-runtime,
    which every service runs as, is one declared for its resource."""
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
                elif member == runtime and (role, member) not in declared:
                    violations.append(f"{resource} grants {role} to {member}, which bootstrap does not declare")
                elif permissions is None:
                    violations.append(f"cannot read the permissions of {role}, granted on {resource} to {member}")
                elif WATCHED & set(permissions) and (role, member) not in declared:
                    if not (agents_allowed and is_service_agent(member, project_number)):
                        violations.append(f"{resource} grants {role} to {member}, which bootstrap does not declare")
    return violations


def check_service(name: str, service: Policy | None) -> list[str]:
    """IAP on, the invoker check on, no sign-in client, every database on loopback."""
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


def check_iap_settings(settings: Mapping[str, Policy | None], levels: Iterable[str]) -> list[str]:
    """IAP answers no browser's preflight unauthenticated: `allow_http_options` explicitly
    off at the project, which overrides any folder or organisation above it, and off or
    unset at each level below, where an explicit true would override the project's."""
    violations = []
    for level in levels:
        answer = settings.get(level)
        if answer is None:
            violations.append(f"cannot read IAP's settings at {level}")
            continue
        allow = answer.get("accessSettings", {}).get("corsSettings", {}).get("allowHttpOptions")
        if level == "project" and allow is not False:
            violations.append("IAP's settings at project do not turn allow_http_options off")
        elif level != "project" and allow is not None and allow is not False:
            violations.append(f"IAP's settings at {level} turn allow_http_options on")
    return violations


def check_inventory(triggers: list[Policy] | None, services: list[Policy] | None, expected: Mapping[str, Any]) -> list[str]:
    """In every region, no trigger but the pipeline's in `dev`'s region, none on a pull
    request, and no Cloud Run service but those bootstrap declares, each in `dev`'s
    region: a merged commit runs as dev-infra-apply, which could add either, in any region
    the organisation allows."""
    if triggers is None or services is None:
        return ["cannot list dev's Cloud Build triggers or Cloud Run services"]
    violations = []
    for trigger in triggers:
        name, location = trigger.get("name", ""), trigger.get("location", "")
        if name not in expected["triggers"] or location != expected["region"]:
            violations.append(f"the trigger {name} in {location} is not the pipeline's")
        if "pullRequest" in trigger.get("repositoryEventConfig", {}) or "pullRequest" in trigger.get("github", {}):
            violations.append(f"the trigger {name} runs on a pull request")
    listed = dict.fromkeys(expected["services"], 0)
    for service in services:
        name, location = service.get("name", ""), service.get("location", "")
        if name in listed and location == expected["region"]:
            listed[name] += 1
        else:
            violations.append(f"the Cloud Run service {name} in {location} is not dev's")
    # The list must show each declared service, once: an answer without one is not the
    # whole list.
    for name, count in listed.items():
        if count != 1:
            violations.append(f"the Cloud Run services list {name} {count} times, not once")
    return violations


def check_keys(keys: Mapping[str, list[Policy] | None] | None) -> list[str]:
    """No service account in the project holds a user-managed key, enabled or not: every
    identity here is keyless (EPC-023 Design 2)."""
    if keys is None:
        return ["cannot list dev's service accounts"]
    violations = []
    for email, found in keys.items():
        if found is None:
            violations.append(f"cannot list the keys of {email}")
        elif found:
            violations.append(f"{email} has a user-managed key")
    return violations


def evaluate(observed: Mapping[str, Any], expected: Mapping[str, Any]) -> list[str]:
    """Every violation in what was read, against what bootstrap declares."""
    allowed = dict(expected["allowed"])
    # Every resource bootstrap declares grants on is judged: one never read fails closed.
    policies = {**dict.fromkeys(allowed), **observed["policies"]}
    iap_members = observed.get("iap_members")
    if iap_members is None:
        return ["cannot read the IAP accessors from the dev variables file"]
    if not all(isinstance(m, str) and IAP_MEMBER.fullmatch(m) for m in iap_members):
        return ["the dev variables file lists an IAP accessor who is not an individual wales.nhs.uk account in lowercase"]
    if observed.get("waived_org_policies") != expected["waived_org_policies"]:
        return ["the dev variables file waives other organisation policies than bootstrap does"]
    for name in expected["services"]:
        allowed[f"iap_service:{name}"] = [
            *allowed[f"iap_service:{name}"],
            *({"role": "roles/iap.httpsResourceAccessor", "member": m} for m in iap_members),
        ]
    return [
        *check_org_policies(observed["org_policies"], expected["org_policies"]),
        *check_policies(policies, observed["role_permissions"], allowed, expected["project_number"], expected["runtime_member"]),
        *(v for name in expected["services"] for v in check_service(name, observed["service_configs"].get(name))),
        *check_iap_settings(observed["iap_settings"], iap_levels(expected)),
        *check_inventory(observed["triggers"], observed["services"], expected),
        *check_keys(observed["service_account_keys"]),
    ]


def iap_levels(expected: Mapping[str, Any]) -> dict[str, str]:
    """Each IAP level `dev` owns, by IAP's own resource name: the project, then
    `iap_web`, `iap_web/cloud_run-<region>` and each declared service."""
    project = f"projects/{expected['project_number']}"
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


def gather(fetch: Fetch, expected: Mapping[str, Any]) -> dict[str, Any]:
    """Reads everything evaluate() judges, from inside the project alone."""
    project, region = expected["project"], expected["region"]
    org = expected["org_policies"]
    constraints = [*org["enforced"], *([org["locations"]["constraint"]] if org["locations"] else [])]
    org_policies = {
        c: fetch("GET", f"https://orgpolicy.googleapis.com/v2/projects/{project}/policies/{c}:getEffectivePolicy", None)
        for c in constraints
    }
    v3 = {"options": {"requestedPolicyVersion": 3}}
    iap = {level: f"https://iap.googleapis.com/v1/{name}" for level, name in iap_levels(expected).items()}
    run = f"https://run.googleapis.com/v2/projects/{project}/locations/{region}/services"
    policies: dict[str, Policy | None] = {
        "project": fetch("POST", f"https://cloudresourcemanager.googleapis.com/v1/projects/{project}:getIamPolicy", v3),
        **{level: fetch("POST", f"{url}:getIamPolicy", v3) for level, url in iap.items() if level != "project"},
    }
    for service in expected["services"]:
        policies[f"run_service:{service}"] = fetch("GET", f"{run}/{service}:getIamPolicy?options.requestedPolicyVersion=3", None)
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
    waived = variables.get("waived_org_policies", []) if isinstance(variables, dict) else None
    services = _list(
        fetch, f"https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/{project}/services?limit=500", knative=True
    )
    accounts = _list(fetch, f"https://iam.googleapis.com/v1/projects/{project}/serviceAccounts?pageSize=100", "accounts")
    # An answer without the accounts bootstrap made is not the whole list.
    if accounts is not None and not set(expected["service_accounts"]) <= {a.get("email") for a in accounts}:
        accounts = None
    return {
        "triggers": _triggers(fetch, project, region),
        "services": None if services is None else [
            {"name": s["metadata"]["name"], "location": s["metadata"].get("labels", {}).get("cloud.googleapis.com/location", "")}
            for s in services
        ],
        "org_policies": org_policies,
        "policies": policies,
        "role_permissions": role_permissions,
        "service_configs": {s: fetch("GET", f"{run}/{s}", None) for s in expected["services"]},
        "iap_settings": {level: fetch("GET", f"{url}:iapSettings", None) for level, url in iap.items()},
        "iap_members": members if isinstance(members, list) else None,
        "waived_org_policies": sorted(waived) if isinstance(waived, list) and all(isinstance(c, str) for c in waived) else None,
        "service_account_keys": None if accounts is None else {
            a["email"]: _user_managed_keys(fetch, project, a["email"]) for a in accounts
        },
    }


def _triggers(fetch: Fetch, project: str, region: str) -> list[Policy] | None:
    """Every Cloud Build trigger, each with its location, or None when any list is
    unreadable. Cloud Build lists triggers one location at a time and has no list of its
    locations, so this reads every location Cloud Run lists for the project, and global:
    a region Cloud Build serves and Cloud Run does not would go unread (none today)."""
    locations = _list(fetch, f"https://run.googleapis.com/v1/projects/{project}/locations?pageSize=100", "locations")
    # An answer without `dev`'s own region is not the whole list.
    if locations is None or region not in {entry.get("locationId") for entry in locations}:
        return None
    triggers: list[Policy] = []
    for location in [*(entry["locationId"] for entry in locations), "global"]:
        found = _list(fetch, f"https://cloudbuild.googleapis.com/v1/projects/{project}/locations/{location}/triggers?pageSize=200", "triggers")
        if found is None:
            return None
        triggers += [{**trigger, "location": location} for trigger in found]
    return triggers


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
    answer = fetch("GET", f"https://iam.googleapis.com/v1/projects/{project}/serviceAccounts/{email}/keys?keyTypes=USER_MANAGED", None)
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
                print(f"policy-check: {method} {clean_url}: {detail} (retrying in {delay:g}s)", file=sys.stderr)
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
    token = os.environ.get("ACCESS_TOKEN", "")
    if not token or any(ch.isspace() for ch in token):
        print("policy-check: FAIL: the build's access token is empty or malformed")
        return 1
    with open(args.expected, encoding="utf-8") as file:
        expected = json.load(file)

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
