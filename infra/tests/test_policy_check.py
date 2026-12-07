"""policy-check's evaluator and HTTP client (STY-125 S3; STY-119 D27, D32; STY-126 D3;
CHO-075): every IAP level, the service's invoker, project and service-account signing and
impersonation, the service's configuration, the organisation policies and their waiver,
the inventory in every region, service account keys, every unreadable policy and bounded
retries on transient Google API failures."""

from __future__ import annotations

import contextlib
import copy
import http.client
import io
import unittest
import urllib.error
import urllib.request
from typing import Any

import support  # noqa: F401 - puts the scripts on the path
from support import FakeResponse, make_http_error

from policy_check import (
    FETCH_RETRY_DELAYS,
    WATCHED,
    check_infra_apply,
    evaluate,
    gather,
    http_fetch,
)

PN = "123"
DEPLOYER = "serviceAccount:dev-app-deployer@p.iam.gserviceaccount.com"
INFRA = "serviceAccount:dev-infra-apply@p.iam.gserviceaccount.com"
RUNTIME = "dev-runtime@p.iam.gserviceaccount.com"
IAP_AGENT = f"serviceAccount:service-{PN}@gcp-sa-iap.iam.gserviceaccount.com"
DEVELOPER = "user:developer@wales.nhs.uk"
OPERATOR = "user:operator@wales.nhs.uk"
SELF_SIGN = "projects/p/roles/roadmapsSelfSignJwt"

EXPECTED: dict[str, Any] = {
    "project": "p",
    "project_number": PN,
    "region": "europe-west2",
    "service": "roadmaps",
    "config_bucket": "p-config",
    "config_object": "dev.tfvars.json",
    "waived_org_policies": [],
    "org_policies": {
        "enforced": ["run.managed.requireInvokerIam", "iam.disableServiceAccountKeyCreation"],
        "locations": {
            "constraint": "gcp.resourceLocations",
            "allowed": ["in:europe-west2-locations", "europe-west2"],
        },
    },
    "infra_apply": {
        "trigger": "infra-apply",
        "service_account": "dev-infra-apply@p.iam.gserviceaccount.com",
    },
    "terminal_statuses": [
        "SUCCESS",
        "FAILURE",
        "INTERNAL_ERROR",
        "TIMEOUT",
        "CANCELLED",
        "EXPIRED",
    ],
    "triggers": [
        "infra-apply",
        "build-prod",
        "build-dev-tools",
        "deploy-dev",
        "policy-check",
        "policy-check-schedule",
    ],
    "service_accounts": [RUNTIME, "dev-app-deployer@p.iam.gserviceaccount.com"],
    "allowed": {
        "project": [
            {"role": "roles/run.admin", "member": INFRA},
            {"role": "roles/owner", "member": OPERATOR},
        ],
        "run_service": [
            {"role": "roles/run.invoker", "member": IAP_AGENT},
            {"role": "roles/run.developer", "member": DEPLOYER},
        ],
        "iap_web": [],
        "iap_web_region": [],
        "iap_service": [{"role": "roles/iap.httpsResourceAccessor", "member": DEPLOYER}],
        f"service_account:{RUNTIME}": [
            {"role": "roles/iam.serviceAccountUser", "member": INFRA},
            {"role": "roles/iam.serviceAccountUser", "member": DEPLOYER},
        ],
        "service_account:dev-app-deployer@p.iam.gserviceaccount.com": [
            {"role": SELF_SIGN, "member": DEPLOYER}
        ],
    },
}

ROLE_PERMISSIONS: dict[str, list[str] | None] = {
    "roles/run.admin": ["run.services.update", "run.routes.invoke"],
    "roles/owner": sorted(WATCHED),
    "roles/run.invoker": ["run.routes.invoke"],
    "roles/run.developer": ["run.services.update", "run.routes.invoke"],
    "roles/iap.httpsResourceAccessor": ["iap.webServiceVersions.accessViaIAP"],
    "roles/iam.serviceAccountUser": ["iam.serviceAccounts.actAs"],
    "roles/iam.serviceAccountTokenCreator": [
        "iam.serviceAccounts.signJwt",
        "iam.serviceAccounts.getAccessToken",
    ],
    "roles/iam.serviceAccountKeyAdmin": [
        "iam.serviceAccountKeys.create",
        "iam.serviceAccountKeys.list",
    ],
    "roles/run.serviceAgent": ["iam.serviceAccounts.actAs", "run.routes.invoke"],
    "roles/cloudbuild.serviceAgent": ["iam.serviceAccounts.getAccessToken"],
    # As live (DEF-047): the relay's agents hold watched permissions by Google's design.
    "roles/eventarc.serviceAgent": [
        "iam.serviceAccounts.actAs",
        "iam.serviceAccounts.getOpenIdToken",
    ],
    "roles/workflows.serviceAgent": [
        "iam.serviceAccounts.getAccessToken",
        "iam.serviceAccounts.getOpenIdToken",
    ],
    "roles/editor": ["iam.serviceAccounts.actAs"],
    "roles/logging.viewer": ["logging.logEntries.list"],
    SELF_SIGN: ["iam.serviceAccounts.signJwt"],
}


# Every constraint infra/org-policies.json lists, as EXPECTED holds them.
ALL_CONSTRAINTS = [
    *EXPECTED["org_policies"]["enforced"],
    EXPECTED["org_policies"]["locations"]["constraint"],
]


def binding(role: str, *members: str) -> dict[str, Any]:
    return {"role": role, "members": list(members)}


def enforced() -> dict[str, Any]:
    return {"spec": {"rules": [{"enforce": True}]}}


def observed() -> dict[str, Any]:
    """What a `dev` holding only what bootstrap declares looks like."""
    return {
        "org_policies": {
            "run.managed.requireInvokerIam": enforced(),
            "iam.disableServiceAccountKeyCreation": enforced(),
            "gcp.resourceLocations": {
                "spec": {"rules": [{"values": {"allowedValues": ["in:europe-west2-locations"]}}]}
            },
        },
        "policies": {
            "project": {
                "bindings": [
                    binding("roles/run.admin", INFRA),
                    binding("roles/owner", OPERATOR),
                    binding(
                        "roles/run.serviceAgent",
                        f"serviceAccount:service-{PN}@serverless-robot-prod.iam.gserviceaccount.com",
                    ),
                    binding(
                        "roles/cloudbuild.serviceAgent",
                        f"serviceAccount:service-{PN}@gcp-sa-cloudbuild.iam.gserviceaccount.com",
                    ),
                    binding(
                        "roles/eventarc.serviceAgent",
                        f"serviceAccount:service-{PN}@gcp-sa-eventarc.iam.gserviceaccount.com",
                    ),
                    binding(
                        "roles/workflows.serviceAgent",
                        f"serviceAccount:service-{PN}@gcp-sa-workflows.iam.gserviceaccount.com",
                    ),
                    binding(
                        "roles/editor", f"serviceAccount:{PN}@cloudservices.gserviceaccount.com"
                    ),
                    binding("roles/logging.viewer", "user:anyone@wales.nhs.uk"),
                ]
            },
            "run_service": {
                "bindings": [
                    binding("roles/run.invoker", IAP_AGENT),
                    binding("roles/run.developer", DEPLOYER),
                ]
            },
            "iap_web": {},
            "iap_web_region": {"bindings": []},
            "iap_service": {
                "bindings": [binding("roles/iap.httpsResourceAccessor", DEVELOPER, DEPLOYER)]
            },
            f"service_account:{RUNTIME}": {
                "bindings": [binding("roles/iam.serviceAccountUser", INFRA, DEPLOYER)]
            },
            "service_account:dev-app-deployer@p.iam.gserviceaccount.com": {
                "bindings": [binding(SELF_SIGN, DEPLOYER)]
            },
        },
        "role_permissions": dict(ROLE_PERMISSIONS),
        "service": {
            "iapEnabled": True,
            "invokerIamDisabled": False,
            "template": {
                "containers": [
                    {
                        "name": "app",
                        "env": [
                            {"name": "ROADMAPS_ENV", "value": "dev"},
                            {
                                "name": "ROADMAPS_DATABASE_URL",
                                "value": "postgresql+psycopg://roadmaps_app_login:roadmaps@127.0.0.1:5432/roadmaps",
                            },
                        ],
                    },
                    {
                        "name": "dev-oidc",
                        "env": [
                            {
                                "name": "ROADMAPS_ADMIN_DATABASE_URL",
                                "value": "postgresql+psycopg://postgres:x@127.0.0.1:5432/roadmaps",
                            },
                        ],
                    },
                ]
            },
        },
        "iap_members": [DEVELOPER],
        "waived_org_policies": [],
        # Every trigger in every location, each with the location it was listed in.
        "triggers": [
            {
                "name": "build-prod",
                "location": "europe-west2",
                "repositoryEventConfig": {"push": {"branch": "^main$"}},
            },
            {"name": "policy-check", "location": "europe-west2", "pubsubConfig": {}},
        ],
        # Every Cloud Run service in every region.
        "services": [{"name": "roadmaps", "location": "europe-west2"}],
        # Every service account in the project, by email, with its user-managed keys.
        "service_account_keys": {
            email: []
            for email in [
                *EXPECTED["service_accounts"],
                "dev-prod-builder@p.iam.gserviceaccount.com",
            ]
        },
    }


class EvaluateTest(unittest.TestCase):
    def test_what_bootstrap_declares_passes(self) -> None:
        self.assertEqual(evaluate(observed(), EXPECTED), [])

    def test_each_extra_grant_fails(self) -> None:
        outsider = "user:outsider@wales.nhs.uk"
        cases = {
            "iap_web accessor": ("iap_web", binding("roles/iap.httpsResourceAccessor", outsider)),
            "iap_web/cloud_run-<region> accessor": (
                "iap_web_region",
                binding("roles/iap.httpsResourceAccessor", outsider),
            ),
            "service-level accessor": (
                "iap_service",
                binding("roles/iap.httpsResourceAccessor", outsider),
            ),
            "deployer's accessor at a higher IAP level": (
                "iap_web_region",
                binding("roles/iap.httpsResourceAccessor", DEPLOYER),
            ),
            "service invoker": ("run_service", binding("roles/run.invoker", outsider)),
            "project invoker": ("project", binding("roles/run.invoker", outsider)),
            "project accessor": ("project", binding("roles/iap.httpsResourceAccessor", outsider)),
            "token creator on a service account": (
                f"service_account:{RUNTIME}",
                binding("roles/iam.serviceAccountTokenCreator", outsider),
            ),
            "key admin on a service account": (
                f"service_account:{RUNTIME}",
                binding("roles/iam.serviceAccountKeyAdmin", outsider),
            ),
            "actAs on a service account": (
                f"service_account:{RUNTIME}",
                binding(
                    "roles/iam.serviceAccountUser",
                    "serviceAccount:dev-prod-builder@p.iam.gserviceaccount.com",
                ),
            ),
            "project-level actAs": ("project", binding("roles/iam.serviceAccountUser", outsider)),
            "a declared role to another member": (
                "project",
                binding(
                    "roles/run.admin", "serviceAccount:dev-prod-builder@p.iam.gserviceaccount.com"
                ),
            ),
            "a service agent at an IAP level": (
                "iap_service",
                binding(
                    "roles/iap.httpsResourceAccessor",
                    f"serviceAccount:service-{PN}@serverless-robot-prod.iam.gserviceaccount.com",
                ),
            ),
            "another project's service agent": (
                "project",
                binding(
                    "roles/run.serviceAgent",
                    "serviceAccount:service-999@serverless-robot-prod.iam.gserviceaccount.com",
                ),
            ),
            "an agent domain not on the list": (
                "project",
                binding(
                    "roles/run.serviceAgent",
                    f"serviceAccount:service-{PN}@gcp-sa-unlisted.iam.gserviceaccount.com",
                ),
            ),
            "an account posing as a service agent in another project": (
                "project",
                binding(
                    "roles/run.serviceAgent",
                    f"serviceAccount:service-{PN}@example-project.iam.gserviceaccount.com",
                ),
            ),
        }
        for case, (resource, extra) in cases.items():
            with self.subTest(case=case):
                state = observed()
                state["policies"][resource].setdefault("bindings", []).append(extra)
                violations = evaluate(state, EXPECTED)
                self.assertEqual(len(violations), 1, violations)
                self.assertIn(
                    f"{resource} grants {extra['role']} to {extra['members'][0]}", violations[0]
                )

    def test_each_watched_permission_fails_through_any_role(self) -> None:
        for permission in sorted(WATCHED):
            with self.subTest(permission=permission):
                state = observed()
                state["role_permissions"]["projects/p/roles/custom"] = [
                    "storage.objects.get",
                    permission,
                ]
                state["policies"]["project"]["bindings"].append(
                    binding("projects/p/roles/custom", "user:outsider@wales.nhs.uk")
                )
                self.assertEqual(len(evaluate(state, EXPECTED)), 1)

    def test_all_users_and_all_authenticated_users_fail_through_any_role(self) -> None:
        for member in ("allUsers", "allAuthenticatedUsers"):
            for resource in ("run_service", "iap_web", "project"):
                with self.subTest(member=member, resource=resource):
                    state = observed()
                    state["policies"][resource].setdefault("bindings", []).append(
                        binding("roles/logging.viewer", member)
                    )
                    self.assertEqual(
                        evaluate(state, EXPECTED),
                        [f"{resource} grants roles/logging.viewer to {member}"],
                    )

    def test_an_unreadable_policy_fails_closed(self) -> None:
        for resource in observed()["policies"]:
            with self.subTest(resource=resource):
                state = observed()
                state["policies"][resource] = None
                self.assertEqual(
                    evaluate(state, EXPECTED), [f"cannot read the IAM policy of {resource}"]
                )

    def test_an_unreadable_role_fails_closed(self) -> None:
        state = observed()
        state["role_permissions"]["roles/run.invoker"] = None
        self.assertEqual(
            evaluate(state, EXPECTED),
            [
                f"cannot read the permissions of roles/run.invoker, granted on run_service to {IAP_AGENT}"
            ],
        )

    def test_unreadable_iap_accessors_fail_closed(self) -> None:
        state = observed()
        state["iap_members"] = None
        self.assertEqual(
            evaluate(state, EXPECTED), ["cannot read the IAP accessors from the dev variables file"]
        )

    def test_iap_accessors_other_than_individual_nhs_wales_accounts_in_lowercase_fail(self) -> None:
        for member in (
            "domain:wales.nhs.uk",
            "group:developers@wales.nhs.uk",
            "user:someone@example.com",
            "allAuthenticatedUsers",
            1,
            "user:Developer@wales.nhs.uk",
            "user:developer@wales.nhs.uk\n",
        ):
            with self.subTest(member=member):
                state = observed()
                state["iap_members"] = [DEVELOPER, member]
                self.assertEqual(
                    evaluate(state, EXPECTED),
                    [
                        "the dev variables file lists an IAP accessor who is not an individual wales.nhs.uk account in lowercase"
                    ],
                )

    def test_each_service_setting_fails(self) -> None:
        def with_env(name: str, value: str) -> dict[str, Any]:
            state = observed()
            state["service"]["template"]["containers"][0]["env"].append(
                {"name": name, "value": value}
            )
            return state

        def with_service(**change: object) -> dict[str, Any]:
            state = observed()
            state["service"].update(change)
            return state

        unreadable = observed()
        unreadable["service"] = None
        cases = {
            "a Google client": (
                with_env("ROADMAPS_GOOGLE_CLIENT_ID", "x"),
                "app sets the sign-in setting ROADMAPS_GOOGLE_CLIENT_ID",
            ),
            "an Entra client": (
                with_env("ROADMAPS_ENTRA_CLIENT_ID", "x"),
                "app sets the sign-in setting ROADMAPS_ENTRA_CLIENT_ID",
            ),
            "a database off loopback": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@db.example:5432/db"),
                "app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database server named in the query": (
                with_env(
                    "ROADMAPS_DATABASE_URL",
                    "postgresql+psycopg://u:p@127.0.0.1:5432/db?host=db.example",
                ),
                "app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database address in the query": (
                with_env(
                    "ROADMAPS_DATABASE_URL",
                    "postgresql+psycopg://u:p@127.0.0.1:5432/db?hostaddr=192.0.2.1",
                ),
                "app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database named localhost": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@localhost:5432/db"),
                "app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database from a secret": (
                with_env("ROADMAPS_DATABASE_URL", ""),
                "app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "the invoker check off": (
                with_service(invokerIamDisabled=True),
                "the dev service skips the invoker check",
            ),
            "IAP off": (with_service(iapEnabled=False), "IAP does not front the dev service"),
            "unreadable": (unreadable, "cannot read the dev service"),
        }
        for case, (state, violation) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(evaluate(state, EXPECTED), [violation])

    def test_a_trigger_or_service_beyond_the_pipelines_fails(self) -> None:
        def with_(key: str, item: dict[str, Any]) -> dict[str, Any]:
            state = observed()
            state[key].append(item)
            return state

        cases = {
            "another trigger": (
                with_("triggers", {"name": "debug", "location": "europe-west2"}),
                "the trigger debug in europe-west2 is not the pipeline's",
            ),
            "a pipeline trigger's name in another region": (
                with_("triggers", {"name": "deploy-dev", "location": "us-central1"}),
                "the trigger deploy-dev in us-central1 is not the pipeline's",
            ),
            "a pipeline trigger's name in global": (
                with_("triggers", {"name": "build-prod", "location": "global"}),
                "the trigger build-prod in global is not the pipeline's",
            ),
            "a pull-request trigger": (
                with_(
                    "triggers",
                    {
                        "name": "build-prod",
                        "location": "europe-west2",
                        "repositoryEventConfig": {"pullRequest": {"branch": ".*"}},
                    },
                ),
                "the trigger build-prod runs on a pull request",
            ),
            "a 1st-gen pull-request trigger": (
                with_(
                    "triggers",
                    {
                        "name": "deploy-dev",
                        "location": "europe-west2",
                        "github": {"pullRequest": {}},
                    },
                ),
                "the trigger deploy-dev runs on a pull request",
            ),
            "another service": (
                with_("services", {"name": "other", "location": "europe-west2"}),
                "the Cloud Run service other in europe-west2 is not dev's",
            ),
            "dev's name in another region": (
                with_("services", {"name": "roadmaps", "location": "us-central1"}),
                "the Cloud Run service roadmaps in us-central1 is not dev's",
            ),
            "dev listed twice": (
                with_("services", {"name": "roadmaps", "location": "europe-west2"}),
                "the Cloud Run services list dev 2 times, not once",
            ),
        }
        for case, (state, violation) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(evaluate(state, EXPECTED), [violation])
        with self.subTest(case="dev not listed"):
            state = observed()
            state["services"] = []
            self.assertEqual(
                evaluate(state, EXPECTED), ["the Cloud Run services list dev 0 times, not once"]
            )
        for key in ("triggers", "services"):
            with self.subTest(unreadable=key):
                state = observed()
                state[key] = None
                self.assertEqual(
                    evaluate(state, EXPECTED),
                    ["cannot list dev's Cloud Build triggers or Cloud Run services"],
                )

    def test_each_organisation_policy_fails_closed(self) -> None:
        def with_policy(constraint: str, policy: object) -> dict[str, Any]:
            state = observed()
            state["org_policies"][constraint] = policy
            return state

        locations = "gcp.resourceLocations does not hold resources to europe-west2, in:europe-west2-locations"
        cases = {
            "not enforced": (
                with_policy(
                    "run.managed.requireInvokerIam", {"spec": {"rules": [{"enforce": False}]}}
                ),
                "run.managed.requireInvokerIam is not enforced",
            ),
            "enforced on a condition": (
                with_policy(
                    "iam.disableServiceAccountKeyCreation",
                    {"spec": {"rules": [{"enforce": True, "condition": {"expression": "x"}}]}},
                ),
                "iam.disableServiceAccountKeyCreation is not enforced",
            ),
            "no rule": (
                with_policy("iam.disableServiceAccountKeyCreation", {"spec": {}}),
                "iam.disableServiceAccountKeyCreation is not enforced",
            ),
            "unreadable": (
                with_policy("run.managed.requireInvokerIam", None),
                "cannot read the effective policy of run.managed.requireInvokerIam",
            ),
            "a location outside the UK": (
                with_policy(
                    "gcp.resourceLocations",
                    {
                        "spec": {
                            "rules": [
                                {
                                    "values": {
                                        "allowedValues": [
                                            "in:europe-west2-locations",
                                            "in:us-locations",
                                        ]
                                    }
                                }
                            ]
                        }
                    },
                ),
                locations,
            ),
            "every location": (
                with_policy("gcp.resourceLocations", {"spec": {"rules": [{"allowAll": True}]}}),
                locations,
            ),
            "denied values alone": (
                with_policy(
                    "gcp.resourceLocations",
                    {"spec": {"rules": [{"values": {"deniedValues": ["in:us-locations"]}}]}},
                ),
                locations,
            ),
            "unreadable locations": (
                with_policy("gcp.resourceLocations", None),
                "cannot read the effective policy of gcp.resourceLocations",
            ),
        }
        for case, (state, violation) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(evaluate(state, EXPECTED), [violation])

    def test_a_waived_organisation_policy_is_not_judged(self) -> None:
        # The owner may waive a listed constraint for `dev` (STY-126 D3): bootstrap leaves
        # it out of what policy-check expects, so its state no longer matters, while every
        # other constraint is still judged. Each constraint in turn is the waived one.
        org = EXPECTED["org_policies"]
        unenforced = {"spec": {"rules": [{"enforce": False}]}}
        for waived in [*org["enforced"], org["locations"]["constraint"]]:
            with self.subTest(waived=waived):
                expected = copy.deepcopy(EXPECTED)
                expected["waived_org_policies"] = [waived]
                expected["org_policies"] = {
                    "enforced": [c for c in org["enforced"] if c != waived],
                    "locations": None
                    if waived == org["locations"]["constraint"]
                    else org["locations"],
                }
                state = observed()
                state["waived_org_policies"] = [waived]
                del state["org_policies"][waived]
                self.assertEqual(evaluate(state, expected), [])

                other = next(c for c in org["enforced"] if c != waived)
                state["org_policies"][other] = unenforced
                self.assertEqual(evaluate(state, expected), [f"{other} is not enforced"])

    def test_the_two_variables_files_must_waive_the_same(self) -> None:
        # bootstrap.tfvars.json decides what policy-check judges, dev.tfvars.json what
        # infra-apply judges: a difference in either direction fails.
        mismatch = "the dev variables file waives other organisation policies than bootstrap does"
        cases = {
            "only the dev file waives": (sorted(ALL_CONSTRAINTS), [mismatch]),
            "a malformed list": ("not a list", [mismatch]),
            "unreadable": (None, [mismatch]),
        }
        for case, (waived, violations) in cases.items():
            with self.subTest(case=case):
                state = observed()
                state["waived_org_policies"] = waived
                self.assertEqual(evaluate(state, EXPECTED), violations)
        expected = copy.deepcopy(EXPECTED)
        expected["waived_org_policies"] = sorted(ALL_CONSTRAINTS)
        expected["org_policies"] = {"enforced": [], "locations": None}
        self.assertEqual(evaluate(observed(), expected), [mismatch])

    def test_any_user_managed_service_account_key_fails(self) -> None:
        builder = "dev-prod-builder@p.iam.gserviceaccount.com"
        key = {"name": f"projects/p/serviceAccounts/{builder}/keys/abc", "keyType": "USER_MANAGED"}
        cases = {
            "a key on any account in the project": (
                {RUNTIME: [], builder: [key]},
                [f"{builder} has a user-managed key"],
            ),
            "a disabled key": (
                {RUNTIME: [{**key, "disabled": True}]},
                [f"{RUNTIME} has a user-managed key"],
            ),
            "one account's keys unreadable": (
                {RUNTIME: None},
                [f"cannot list the keys of {RUNTIME}"],
            ),
            "the accounts unreadable": (None, ["cannot list dev's service accounts"]),
        }
        for case, (keys, violations) in cases.items():
            with self.subTest(case=case):
                state = observed()
                state["service_account_keys"] = keys
                self.assertEqual(evaluate(state, EXPECTED), violations)


class FakeGoogle:
    """Answers each URL from a table, recording the calls; anything else is unreadable."""

    def __init__(self, answers: dict[str, Any]) -> None:
        self.answers = answers
        self.calls: list[tuple[str, str]] = []

    def __call__(self, method: str, url: str, body: Any) -> Any:
        self.calls.append((method, url))
        return copy.deepcopy(self.answers.get(url))


class GatherTest(unittest.TestCase):
    def test_reads_every_level_inside_the_project_alone(self) -> None:
        state = observed()
        iap = f"https://iap.googleapis.com/v1/projects/{PN}/iap_web"
        run = "https://run.googleapis.com/v2/projects/p/locations/europe-west2/services/roadmaps"
        answers = {
            **{
                f"https://orgpolicy.googleapis.com/v2/projects/p/policies/{c}:getEffectivePolicy": p
                for c, p in state["org_policies"].items()
            },
            "https://cloudresourcemanager.googleapis.com/v1/projects/p:getIamPolicy": state[
                "policies"
            ]["project"],
            f"{run}:getIamPolicy?options.requestedPolicyVersion=3": state["policies"][
                "run_service"
            ],
            f"{iap}:getIamPolicy": state["policies"]["iap_web"],
            f"{iap}/cloud_run-europe-west2:getIamPolicy": state["policies"]["iap_web_region"],
            f"{iap}/cloud_run-europe-west2/services/roadmaps:getIamPolicy": state["policies"][
                "iap_service"
            ],
            **{
                f"https://iam.googleapis.com/v1/projects/p/serviceAccounts/{email}:getIamPolicy": state[
                    "policies"
                ][f"service_account:{email}"]
                for email in EXPECTED["service_accounts"]
            },
            **{
                f"https://iam.googleapis.com/v1/{role}": {"includedPermissions": perms}
                for role, perms in ROLE_PERMISSIONS.items()
            },
            run: state["service"],
            # Every Cloud Run location, then each one's triggers and global's.
            "https://run.googleapis.com/v1/projects/p/locations?pageSize=100": {
                "locations": [{"locationId": "europe-west2"}],
                "nextPageToken": "l2",
            },
            "https://run.googleapis.com/v1/projects/p/locations?pageSize=100&pageToken=l2": {
                "locations": [{"locationId": "us-central1"}]
            },
            "https://cloudbuild.googleapis.com/v1/projects/p/locations/europe-west2/triggers?pageSize=200": {
                "triggers": [
                    {k: v for k, v in t.items() if k != "location"} for t in state["triggers"]
                ],
            },
            "https://cloudbuild.googleapis.com/v1/projects/p/locations/us-central1/triggers?pageSize=200": {},
            "https://cloudbuild.googleapis.com/v1/projects/p/locations/global/triggers?pageSize=200": {},
            # Cloud Run's v1 API lists the services in every region at once.
            "https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/p/services?limit=500": {
                "items": [
                    {
                        "metadata": {
                            "name": "roadmaps",
                            "labels": {"cloud.googleapis.com/location": "europe-west2"},
                        }
                    }
                ],
            },
            "https://storage.googleapis.com/storage/v1/b/p-config/o/dev.tfvars.json?alt=media": {
                "iap_members": [DEVELOPER],
                "project_id": "p",
            },
            "https://iam.googleapis.com/v1/projects/p/serviceAccounts?pageSize=100": {
                "accounts": [{"email": RUNTIME}],
                "nextPageToken": "a2",
            },
            "https://iam.googleapis.com/v1/projects/p/serviceAccounts?pageSize=100&pageToken=a2": {
                "accounts": [
                    {"email": email} for email in state["service_account_keys"] if email != RUNTIME
                ]
            },
            **{
                f"https://iam.googleapis.com/v1/projects/p/serviceAccounts/{email}/keys?keyTypes=USER_MANAGED": {}
                for email in state["service_account_keys"]
            },
        }
        fetch = FakeGoogle(answers)
        gathered = gather(fetch, EXPECTED)
        self.assertEqual(evaluate(gathered, EXPECTED), [])
        self.assertTrue(
            all(
                "/projects/p/" in url
                or "/projects/p:" in url
                or f"/projects/{PN}/" in url
                or "/namespaces/p/" in url
                or "/roles/" in url
                or "/b/p-config/" in url
                for _, url in fetch.calls
            )
        )

        # A waived constraint is not read at all (STY-126 D3).
        expected = copy.deepcopy(EXPECTED)
        expected["waived_org_policies"] = sorted(ALL_CONSTRAINTS)
        expected["org_policies"] = {"enforced": [], "locations": None}
        waiving = {
            **answers,
            "https://storage.googleapis.com/storage/v1/b/p-config/o/dev.tfvars.json?alt=media": {
                "iap_members": [DEVELOPER],
                "waived_org_policies": list(reversed(ALL_CONSTRAINTS)),
            },
        }
        fetch = FakeGoogle(waiving)
        self.assertEqual(evaluate(gather(fetch, expected), expected), [])
        self.assertEqual([url for _, url in fetch.calls if "orgpolicy" in url], [])

        # What a later page, another region or a key holds is found; an unreadable page,
        # or a list that never ends, fails closed.
        builder = "dev-prod-builder@p.iam.gserviceaccount.com"
        cases = {
            "a key on an account on a later page": (
                {
                    f"https://iam.googleapis.com/v1/projects/p/serviceAccounts/{builder}/keys?keyTypes=USER_MANAGED": {
                        "keys": [{"name": "k"}]
                    }
                },
                f"{builder} has a user-managed key",
            ),
            "an unreadable later page of accounts": (
                {
                    "https://iam.googleapis.com/v1/projects/p/serviceAccounts?pageSize=100&pageToken=a2": None
                },
                "cannot list dev's service accounts",
            ),
            "a list of accounts that never ends": (
                {
                    "https://iam.googleapis.com/v1/projects/p/serviceAccounts?pageSize=100&pageToken=a2": {
                        "accounts": [],
                        "nextPageToken": "a2",
                    }
                },
                "cannot list dev's service accounts",
            ),
            "a trigger in another region": (
                {
                    "https://cloudbuild.googleapis.com/v1/projects/p/locations/us-central1/triggers?pageSize=200": {
                        "triggers": [{"name": "deploy-dev"}]
                    }
                },
                "the trigger deploy-dev in us-central1 is not the pipeline's",
            ),
            "an account bootstrap made missing from the list": (
                {
                    "https://iam.googleapis.com/v1/projects/p/serviceAccounts?pageSize=100&pageToken=a2": {
                        "accounts": []
                    }
                },
                "cannot list dev's service accounts",
            ),
            "dev's region missing from the locations": (
                {
                    "https://run.googleapis.com/v1/projects/p/locations?pageSize=100": {
                        "locations": [{"locationId": "us-central1"}]
                    }
                },
                "cannot list dev's Cloud Build triggers or Cloud Run services",
            ),
            "a region Cloud Run could not reach": (
                {
                    "https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/p/services?limit=500": {
                        "items": [
                            {
                                "metadata": {
                                    "name": "roadmaps",
                                    "labels": {"cloud.googleapis.com/location": "europe-west2"},
                                }
                            },
                        ],
                        "unreachable": ["us-central1"],
                    }
                },
                "cannot list dev's Cloud Build triggers or Cloud Run services",
            ),
            "a region Cloud Run could not reach, on a later page": (
                {
                    "https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/p/services?limit=500": {
                        "items": [
                            {
                                "metadata": {
                                    "name": "roadmaps",
                                    "labels": {"cloud.googleapis.com/location": "europe-west2"},
                                }
                            },
                        ],
                        "metadata": {"continue": "s2"},
                    },
                    "https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/p/services?limit=500&continue=s2": {
                        "items": [],
                        "unreachable": ["us-central1"],
                    },
                },
                "cannot list dev's Cloud Build triggers or Cloud Run services",
            ),
            "an unreadable later page of locations": (
                {
                    "https://run.googleapis.com/v1/projects/p/locations?pageSize=100&pageToken=l2": None
                },
                "cannot list dev's Cloud Build triggers or Cloud Run services",
            ),
            "a service in another region": (
                {
                    "https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/p/services?limit=500": {
                        "items": [
                            {
                                "metadata": {
                                    "name": "roadmaps",
                                    "labels": {"cloud.googleapis.com/location": "europe-west2"},
                                }
                            },
                        ],
                        "metadata": {"continue": "s2"},
                    },
                    "https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/p/services?limit=500&continue=s2": {
                        "items": [
                            {
                                "metadata": {
                                    "name": "debug",
                                    "labels": {"cloud.googleapis.com/location": "us-central1"},
                                }
                            },
                        ]
                    },
                },
                "the Cloud Run service debug in us-central1 is not dev's",
            ),
        }
        for case, (changed, violation) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(
                    evaluate(gather(FakeGoogle({**answers, **changed}), EXPECTED), EXPECTED),
                    [violation],
                )

        # A role defined above the project is never read, and so refused.
        state["policies"]["project"]["bindings"].append(
            binding("organizations/1/roles/x", OPERATOR)
        )
        fetch = FakeGoogle(answers)
        self.assertIn(
            f"cannot read the permissions of organizations/1/roles/x, granted on project to {OPERATOR}",
            evaluate(gather(fetch, EXPECTED), EXPECTED),
        )


BUILD_ID = "0f5e2c3a-1b2c-4d5e-8f90-a1b2c3d4e5f6"


class InfraApplyTest(unittest.TestCase):
    BASE = "https://cloudbuild.googleapis.com/v1/projects/p/locations/europe-west2"
    BUILD = {
        "id": BUILD_ID,
        "buildTriggerId": "t-infra",
        "serviceAccount": "projects/p/serviceAccounts/dev-infra-apply@p.iam.gserviceaccount.com",
        "substitutions": {"COMMIT_SHA": "a" * 40},
        "status": "FAILURE",
    }

    def check(self, **change: object) -> list[str]:
        fetch = FakeGoogle(
            {
                f"{self.BASE}/triggers/infra-apply": {"id": "t-infra"},
                f"{self.BASE}/builds/{BUILD_ID}": {**self.BUILD, **change},
            }
        )
        return check_infra_apply(fetch, EXPECTED, BUILD_ID, "a" * 40)

    def test_infra_applys_finished_build_on_the_commit_passes_whatever_its_status(self) -> None:
        self.assertEqual(self.check(), [])

    def test_a_build_that_is_not_infra_applys_on_that_commit_fails(self) -> None:
        cases = {
            "another trigger": ({"buildTriggerId": "t-other"}, "is not infra-apply's"),
            "another account": (
                {
                    "serviceAccount": "projects/p/serviceAccounts/dev-prod-builder@p.iam.gserviceaccount.com"
                },
                "did not run as dev-infra-apply",
            ),
            "another commit": (
                {"substitutions": {"COMMIT_SHA": "c" * 40}},
                f"did not apply {'a' * 40}",
            ),
            "not finished": ({"status": "WORKING"}, "has not finished"),
        }
        for case, (change, violation) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(self.check(**change), [f"build {BUILD_ID} {violation}"])

    def test_an_unreadable_build_fails_closed(self) -> None:
        self.assertEqual(
            check_infra_apply(FakeGoogle({}), EXPECTED, BUILD_ID, "a" * 40),
            [f"cannot read infra-apply's trigger or build {BUILD_ID}"],
        )

    def test_a_malformed_wake_up_is_refused_before_any_read(self) -> None:
        # Anyone who can start a build chooses the message's values.
        for build_id, commit in (
            ("$(id)", "a" * 40),
            (BUILD_ID, "$(id)"),
            ("../builds/x", "a" * 40),
            (BUILD_ID, ""),
        ):
            with self.subTest(build_id=build_id, commit=commit):
                fetch = FakeGoogle({})
                self.assertEqual(
                    check_infra_apply(fetch, EXPECTED, build_id, commit),
                    ["the wake-up message names a malformed build ID or commit"],
                )
                self.assertEqual(fetch.calls, [])


class HttpFetchTest(unittest.TestCase):
    def test_retries_transient_http_and_transport_errors_then_succeeds(self) -> None:
        url = "https://example.com/v1/resource?secret=1"
        cases: dict[str, list[Any]] = {
            **{
                f"HTTP {code}": [
                    make_http_error(url, code, "Service Unavailable\nERROR injected", b""),
                    make_http_error(url, code, "Still Unavailable", b""),
                    FakeResponse(b'{"ok": true}'),
                ]
                for code in (429, 500, 502, 503, 504)
            },
            "URLError": [
                urllib.error.URLError("temporary dns failure"),
                FakeResponse(b'{"ok": true}'),
            ],
            "RemoteDisconnected": [
                http.client.RemoteDisconnected("closed"),
                FakeResponse(b'{"ok": true}'),
            ],
            "IncompleteRead during read": [
                FakeResponse(http.client.IncompleteRead(b"{")),
                FakeResponse(b'{"ok": true}'),
            ],
            "TimeoutError": [TimeoutError("timed out"), FakeResponse(b'{"ok": true}')],
        }

        for case, outcomes in cases.items():
            with self.subTest(case=case):
                seen: list[tuple[str, str, str | None, str | None, bytes | None, int]] = []
                sleeps: list[float] = []
                queue = list(outcomes)

                def open_url(request: urllib.request.Request, *, timeout: int = 0) -> FakeResponse:
                    seen.append(
                        (
                            request.get_method(),
                            request.full_url,
                            request.get_header("Authorization"),
                            request.get_header("Content-type"),
                            request.data,
                            timeout,
                        )
                    )
                    outcome = queue.pop(0)
                    if isinstance(outcome, Exception):
                        raise outcome
                    return outcome

                stderr = io.StringIO()
                with contextlib.redirect_stderr(stderr):
                    fetch = http_fetch("tok-123", open_url=open_url, sleep=sleeps.append)
                    answer = fetch("POST", url, {"a": 1})

                self.assertEqual(answer, {"ok": True})
                self.assertEqual(
                    seen,
                    [("POST", url, "Bearer tok-123", "application/json", b'{"a": 1}', 30)]
                    * len(outcomes),
                )
                self.assertEqual(sleeps, list(FETCH_RETRY_DELAYS[: len(outcomes) - 1]))
                self.assertTrue(
                    all(
                        o.fp.closed
                        for o in outcomes
                        if isinstance(o, urllib.error.HTTPError) and o.fp is not None
                    )
                )
                # Every stderr line stays prefixed with `policy-check: ` and strips query strings.
                lines = [line for line in stderr.getvalue().splitlines() if line]
                self.assertEqual(len(lines), len(outcomes) - 1)
                self.assertTrue(
                    all(
                        line.startswith("policy-check: POST https://example.com/v1/resource:")
                        for line in lines
                    )
                )
                self.assertTrue(all("secret=1" not in line for line in lines))

    def test_exhausted_transient_retries_fail_closed_without_extra_sleep(self) -> None:
        url = "https://example.com/v1/triggers?pageSize=200"
        errors = [
            make_http_error(url, 503, "Service Unavailable", b"")
            for _ in range(len(FETCH_RETRY_DELAYS) + 1)
        ]
        queue = list(errors)
        sleeps: list[float] = []
        seen_headers: list[tuple[str | None, bytes | None]] = []

        def open_url(request: urllib.request.Request, *, timeout: int = 0) -> FakeResponse:
            seen_headers.append((request.get_header("Content-type"), request.data))
            raise queue.pop(0)

        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            fetch = http_fetch("tok-123", open_url=open_url, sleep=sleeps.append)
            answer = fetch("GET", url, None)

        self.assertIsNone(answer)
        self.assertEqual(queue, [])
        self.assertEqual(seen_headers, [(None, None)] * (len(FETCH_RETRY_DELAYS) + 1))
        self.assertEqual(sleeps, list(FETCH_RETRY_DELAYS))
        self.assertTrue(all(err.fp.closed for err in errors if err.fp is not None))
        lines = [line for line in stderr.getvalue().splitlines() if line]
        self.assertEqual(len(lines), len(FETCH_RETRY_DELAYS) + 1)
        self.assertIn("retrying in", lines[0])
        self.assertNotIn("retrying in", lines[-1])

    def test_non_retryable_errors_fail_closed_immediately(self) -> None:
        url = "https://example.com/v1/resource"
        cases: dict[str, Any] = {
            **{
                f"HTTP {code}": make_http_error(url, code, "Client Error", b"")
                for code in (400, 401, 403, 404)
            },
            "invalid JSON": FakeResponse(b"not-json"),
            "invalid UTF-8": FakeResponse(b"\xff"),
        }

        for case, outcome in cases.items():
            with self.subTest(case=case):
                calls = 0
                sleeps: list[float] = []

                def open_url(request: urllib.request.Request, *, timeout: int = 0) -> FakeResponse:
                    nonlocal calls
                    calls += 1
                    if isinstance(outcome, Exception):
                        raise outcome
                    return outcome

                stderr = io.StringIO()
                with contextlib.redirect_stderr(stderr):
                    fetch = http_fetch("tok-123", open_url=open_url, sleep=sleeps.append)
                    answer = fetch("GET", url, None)

                self.assertIsNone(answer)
                self.assertEqual(calls, 1)
                self.assertEqual(sleeps, [])
                if isinstance(outcome, urllib.error.HTTPError) and outcome.fp is not None:
                    self.assertTrue(outcome.fp.closed)
                self.assertIn(f"policy-check: GET {url}:", stderr.getvalue())


if __name__ == "__main__":
    unittest.main()
