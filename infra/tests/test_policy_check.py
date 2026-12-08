"""policy-check's evaluator and HTTP client (STY-125 S3; STY-119 D27, D32; STY-126 D3;
CHO-075; STY-162 S2): every IAP level's policy and settings, each declared service's
invoker and configuration, project and service-account signing and impersonation,
dev-runtime's grants, the organisation policies and their waiver, the inventory in every
region, service account keys, every unreadable policy and bounded retries on transient
Google API failures."""

from __future__ import annotations

import contextlib
import copy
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
    iap_levels,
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
    "services": ["roadmaps"],
    "runtime_service_account": RUNTIME,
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
        "run_service:roadmaps": [
            {"role": "roles/run.invoker", "member": IAP_AGENT},
            {"role": "roles/run.developer", "member": DEPLOYER},
        ],
        "iap_web": [],
        "iap_web_region": [],
        "iap_service:roadmaps": [{"role": "roles/iap.httpsResourceAccessor", "member": DEPLOYER}],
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


def service_config() -> dict[str, Any]:
    """A service's configuration as `dev` runs it: IAP and the invoker check on, every
    database on loopback, no sign-in client."""
    return {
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
    }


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
            "run_service:roadmaps": {
                "bindings": [
                    binding("roles/run.invoker", IAP_AGENT),
                    binding("roles/run.developer", DEPLOYER),
                ]
            },
            "iap_web": {},
            "iap_web_region": {"bindings": []},
            "iap_service:roadmaps": {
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
        "service_configs": {"roadmaps": service_config()},
        # The project holds preflights off explicitly; each level below leaves it unset
        # or holds it off.
        "iap_settings": {
            "project": {"accessSettings": {"corsSettings": {"allowHttpOptions": False}}},
            "iap_web": {},
            "iap_web_region": {"accessSettings": {}},
            "iap_service:roadmaps": {
                "accessSettings": {"corsSettings": {"allowHttpOptions": False}}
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
                "iap_service:roadmaps",
                binding("roles/iap.httpsResourceAccessor", outsider),
            ),
            "deployer's accessor at a higher IAP level": (
                "iap_web_region",
                binding("roles/iap.httpsResourceAccessor", DEPLOYER),
            ),
            "service invoker": ("run_service:roadmaps", binding("roles/run.invoker", outsider)),
            "project invoker": ("project", binding("roles/run.invoker", outsider)),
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
            "a declared role to another member": (
                "project",
                binding(
                    "roles/run.admin", "serviceAccount:dev-prod-builder@p.iam.gserviceaccount.com"
                ),
            ),
            "a service agent at an IAP level": (
                "iap_service:roadmaps",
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
            # dev-runtime, which every service runs as, holds nothing bootstrap does not
            # declare, watched or not (STY-162 S2).
            "an unwatched project role to dev-runtime": (
                "project",
                binding("roles/logging.viewer", f"serviceAccount:{RUNTIME}"),
            ),
            "a watched project role to dev-runtime": (
                "project",
                binding("roles/run.invoker", f"serviceAccount:{RUNTIME}"),
            ),
            "a role to dev-runtime on a service account": (
                f"service_account:{RUNTIME}",
                binding("roles/logging.viewer", f"serviceAccount:{RUNTIME}"),
            ),
            "a role to dev-runtime whose permissions are unreadable": (
                "project",
                binding("projects/p/roles/unreadable", f"serviceAccount:{RUNTIME}"),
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
        # Spelled out, not read from WATCHED, so a permission dropped from it fails here.
        watched = (
            "iap.webServiceVersions.accessViaIAP",
            "run.routes.invoke",
            "iam.serviceAccounts.signJwt",
            "iam.serviceAccounts.signBlob",
            "iam.serviceAccounts.getAccessToken",
            "iam.serviceAccounts.getOpenIdToken",
            "iam.serviceAccounts.actAs",
            "iam.serviceAccounts.implicitDelegation",
            "iam.serviceAccountKeys.create",
        )
        self.assertEqual(WATCHED - set(watched), set(), "list each new watched permission here too")
        for permission in watched:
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
            for resource in ("run_service:roadmaps", "iap_web", "project"):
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
                f"cannot read the permissions of roles/run.invoker, granted on run_service:roadmaps to {IAP_AGENT}"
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
            state["service_configs"]["roadmaps"]["template"]["containers"][0]["env"].append(
                {"name": name, "value": value}
            )
            return state

        def with_service(**change: object) -> dict[str, Any]:
            state = observed()
            state["service_configs"]["roadmaps"].update(change)
            return state

        unreadable = observed()
        unreadable["service_configs"]["roadmaps"] = None
        cases = {
            "a Google client": (
                with_env("ROADMAPS_GOOGLE_CLIENT_ID", "x"),
                "roadmaps's app sets the sign-in setting ROADMAPS_GOOGLE_CLIENT_ID",
            ),
            "an Entra client": (
                with_env("ROADMAPS_ENTRA_CLIENT_ID", "x"),
                "roadmaps's app sets the sign-in setting ROADMAPS_ENTRA_CLIENT_ID",
            ),
            "a database off loopback": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@db.example:5432/db"),
                "roadmaps's app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database server named in the query": (
                with_env(
                    "ROADMAPS_DATABASE_URL",
                    "postgresql+psycopg://u:p@127.0.0.1:5432/db?host=db.example",
                ),
                "roadmaps's app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database address in the query": (
                with_env(
                    "ROADMAPS_DATABASE_URL",
                    "postgresql+psycopg://u:p@127.0.0.1:5432/db?hostaddr=192.0.2.1",
                ),
                "roadmaps's app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database named localhost": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@localhost:5432/db"),
                "roadmaps's app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "a database from a secret": (
                with_env("ROADMAPS_DATABASE_URL", ""),
                "roadmaps's app's ROADMAPS_DATABASE_URL is not the loopback sidecar",
            ),
            "the invoker check off": (
                with_service(invokerIamDisabled=True),
                "the service roadmaps skips the invoker check",
            ),
            "IAP off": (with_service(iapEnabled=False), "IAP does not front the service roadmaps"),
            "unreadable": (unreadable, "cannot read the service roadmaps"),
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
                "the Cloud Run services list roadmaps 2 times, not once",
            ),
        }
        for case, (state, violation) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(evaluate(state, EXPECTED), [violation])
        with self.subTest(case="dev not listed"):
            state = observed()
            state["services"] = []
            self.assertEqual(
                evaluate(state, EXPECTED),
                ["the Cloud Run services list roadmaps 0 times, not once"],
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
        # other constraint is still judged. A boolean constraint, then the locations one.
        org = EXPECTED["org_policies"]
        unenforced = {"spec": {"rules": [{"enforce": False}]}}
        for waived in [org["enforced"][0], org["locations"]["constraint"]]:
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


PUBLIC_SERVICE = "roadmaps-public"


def two_services() -> tuple[dict[str, Any], dict[str, Any]]:
    """What bootstrap declares, and what a `dev` holding only that looks like, once a
    second service runs beside `roadmaps` (STY-159): each with the same grants and
    configuration, and IAP's settings unset at its level."""
    expected = copy.deepcopy(EXPECTED)
    expected["services"] = ["roadmaps", PUBLIC_SERVICE]
    for kind in ("run_service", "iap_service"):
        expected["allowed"][f"{kind}:{PUBLIC_SERVICE}"] = expected["allowed"][f"{kind}:roadmaps"]
    state = observed()
    for kind in ("run_service", "iap_service"):
        state["policies"][f"{kind}:{PUBLIC_SERVICE}"] = copy.deepcopy(
            state["policies"][f"{kind}:roadmaps"]
        )
    state["service_configs"][PUBLIC_SERVICE] = service_config()
    state["iap_settings"][f"iap_service:{PUBLIC_SERVICE}"] = {}
    state["services"].append({"name": PUBLIC_SERVICE, "location": "europe-west2"})
    return expected, state


class MultiServiceTest(unittest.TestCase):
    def test_each_declared_service_passes_as_dev_runs_it(self) -> None:
        expected, state = two_services()
        self.assertEqual(evaluate(state, expected), [])

    def test_the_inventory_holds_exactly_the_declared_services_in_devs_region(self) -> None:
        def listing(*services: tuple[str, str]) -> dict[str, Any]:
            _, state = two_services()
            state["services"] = [{"name": n, "location": loc} for n, loc in services]
            return state

        cases = {
            "a declared service missing": (
                listing(("roadmaps", "europe-west2")),
                [f"the Cloud Run services list {PUBLIC_SERVICE} 0 times, not once"],
            ),
            "a declared service in another region alone": (
                listing(("roadmaps", "europe-west2"), (PUBLIC_SERVICE, "us-central1")),
                [
                    f"the Cloud Run service {PUBLIC_SERVICE} in us-central1 is not dev's",
                    f"the Cloud Run services list {PUBLIC_SERVICE} 0 times, not once",
                ],
            ),
            "an undeclared service beside them": (
                listing(
                    ("roadmaps", "europe-west2"),
                    (PUBLIC_SERVICE, "europe-west2"),
                    ("roadmaps-preview", "europe-west2"),
                ),
                ["the Cloud Run service roadmaps-preview in europe-west2 is not dev's"],
            ),
        }
        expected, _ = two_services()
        for case, (state, violations) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(evaluate(state, expected), violations)

    def test_each_service_is_judged_on_its_own(self) -> None:
        # A fault on the second service is named for it, never hidden by the first.
        expected, _ = two_services()
        outsider = "user:outsider@wales.nhs.uk"

        def changed(change: Any) -> dict[str, Any]:
            _, state = two_services()
            change(state)
            return state

        cases = {
            "IAP off": (
                changed(lambda s: s["service_configs"][PUBLIC_SERVICE].update(iapEnabled=False)),
                f"IAP does not front the service {PUBLIC_SERVICE}",
            ),
            "the invoker check off": (
                changed(
                    lambda s: s["service_configs"][PUBLIC_SERVICE].update(invokerIamDisabled=True)
                ),
                f"the service {PUBLIC_SERVICE} skips the invoker check",
            ),
            "a sign-in client": (
                changed(
                    lambda s: s["service_configs"][PUBLIC_SERVICE]["template"]["containers"][0][
                        "env"
                    ].append({"name": "ROADMAPS_ENTRA_CLIENT_ID", "value": "x"})
                ),
                f"{PUBLIC_SERVICE}'s app sets the sign-in setting ROADMAPS_ENTRA_CLIENT_ID",
            ),
            "its configuration unreadable": (
                changed(lambda s: s["service_configs"].pop(PUBLIC_SERVICE)),
                f"cannot read the service {PUBLIC_SERVICE}",
            ),
            "an extra invoker": (
                changed(
                    lambda s: s["policies"][f"run_service:{PUBLIC_SERVICE}"]["bindings"].append(
                        binding("roles/run.invoker", outsider)
                    )
                ),
                f"run_service:{PUBLIC_SERVICE} grants roles/run.invoker to {outsider}, which bootstrap does not declare",
            ),
            "an extra accessor": (
                changed(
                    lambda s: s["policies"][f"iap_service:{PUBLIC_SERVICE}"]["bindings"].append(
                        binding("roles/iap.httpsResourceAccessor", outsider)
                    )
                ),
                f"iap_service:{PUBLIC_SERVICE} grants roles/iap.httpsResourceAccessor to {outsider}, which bootstrap does not declare",
            ),
            "preflights on at its IAP level": (
                changed(
                    lambda s: s["iap_settings"].update(
                        {
                            f"iap_service:{PUBLIC_SERVICE}": {
                                "accessSettings": {"corsSettings": {"allowHttpOptions": True}}
                            }
                        }
                    )
                ),
                f"IAP's settings at iap_service:{PUBLIC_SERVICE} turn allow_http_options on",
            ),
        }
        for case, (state, violation) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(evaluate(state, expected), [violation])


class IapSettingsTest(unittest.TestCase):
    """IAP answers no browser's preflight unauthenticated at any level `dev` owns
    (STY-162 S2)."""

    LEVELS = ("project", "iap_web", "iap_web_region", "iap_service:roadmaps")

    @staticmethod
    def allowing(value: object) -> dict[str, Any]:
        return {"accessSettings": {"corsSettings": {"allowHttpOptions": value}}}

    def judge(self, level: str, answer: Any) -> list[str]:
        state = observed()
        state["iap_settings"][level] = answer
        return evaluate(state, EXPECTED)

    def test_the_levels_are_the_project_and_each_iap_web_level(self) -> None:
        self.assertEqual(iap_levels(EXPECTED), list(self.LEVELS))
        self.assertEqual(set(observed()["iap_settings"]), set(self.LEVELS))

    def test_the_project_must_turn_preflights_off_explicitly(self) -> None:
        refused = ["IAP's settings at project do not turn allow_http_options off"]
        for case, answer in {
            "unset": {},
            "no CORS settings": {"accessSettings": {}},
            "on": self.allowing(True),
            "a value that is not false": self.allowing(0),
        }.items():
            with self.subTest(case=case):
                self.assertEqual(self.judge("project", answer), refused)

    def test_each_lower_level_leaves_preflights_unset_or_off(self) -> None:
        for level in self.LEVELS[1:]:
            for case, answer in {
                "unset": {},
                "no CORS settings": {"accessSettings": {}},
                "off": self.allowing(False),
            }.items():
                with self.subTest(level=level, case=case):
                    self.assertEqual(self.judge(level, answer), [])
            with self.subTest(level=level, case="on"):
                self.assertEqual(
                    self.judge(level, self.allowing(True)),
                    [f"IAP's settings at {level} turn allow_http_options on"],
                )

    def test_unreadable_settings_fail_closed_at_every_level(self) -> None:
        for level in self.LEVELS:
            with self.subTest(level=level):
                self.assertEqual(
                    self.judge(level, None), [f"cannot read IAP's settings at {level}"]
                )
            with self.subTest(level=level, case="never read"):
                state = observed()
                del state["iap_settings"][level]
                self.assertEqual(
                    evaluate(state, EXPECTED), [f"cannot read IAP's settings at {level}"]
                )


class FakeGoogle:
    """Answers each URL from a table, recording the calls; any other URL answers `default`
    (None: unreadable)."""

    def __init__(self, answers: dict[str, Any], default: Any = None) -> None:
        self.answers, self.default = answers, default
        self.calls: list[tuple[str, str]] = []

    def __call__(self, method: str, url: str, body: Any) -> Any:
        self.calls.append((method, url))
        return copy.deepcopy(self.answers.get(url, self.default))


ACCOUNTS = "https://iam.googleapis.com/v1/projects/p/serviceAccounts"
LOCATIONS = "https://run.googleapis.com/v1/projects/p/locations?pageSize=100"
SERVICES = "https://run.googleapis.com/apis/serving.knative.dev/v1/namespaces/p/services?limit=500"
VARIABLES = "https://storage.googleapis.com/storage/v1/b/p-config/o/dev.tfvars.json?alt=media"
BUILDER = "dev-prod-builder@p.iam.gserviceaccount.com"


def triggers_in(location: str) -> str:
    return f"https://cloudbuild.googleapis.com/v1/projects/p/locations/{location}/triggers?pageSize=200"


def knative(name: str, location: str) -> dict[str, Any]:
    return {"metadata": {"name": name, "labels": {"cloud.googleapis.com/location": location}}}


# Each list `dev` is judged on, over two pages: the accounts, locations, services and
# `global`'s triggers, beside one page of triggers in each region; any other read answers
# an empty object.
LISTS: dict[str, Any] = {
    f"{ACCOUNTS}?pageSize=100": {"accounts": [{"email": RUNTIME}], "nextPageToken": "a2"},
    f"{ACCOUNTS}?pageSize=100&pageToken=a2": {
        "accounts": [{"email": e} for e in EXPECTED["service_accounts"][1:]] + [{"email": BUILDER}]
    },
    f"{ACCOUNTS}/{BUILDER}/keys?keyTypes=USER_MANAGED": {"keys": [{"name": "k"}]},
    LOCATIONS: {"locations": [{"locationId": "europe-west2"}], "nextPageToken": "l2"},
    f"{LOCATIONS}&pageToken=l2": {"locations": [{"locationId": "us-central1"}]},
    triggers_in("europe-west2"): {"triggers": [{"name": "policy-check"}]},
    triggers_in("us-central1"): {"triggers": [{"name": "deploy-dev"}]},
    triggers_in("global"): {"triggers": [{"name": "build-prod"}], "nextPageToken": "t2"},
    f"{triggers_in('global')}&pageToken=t2": {"triggers": [{"name": "infra-apply"}]},
    SERVICES: {"items": [knative("roadmaps", "europe-west2")], "metadata": {"continue": "s2"}},
    f"{SERVICES}&continue=s2": {"items": [knative("debug", "us-central1")]},
}


class GatherTest(unittest.TestCase):
    def gather(
        self, changed: dict[str, Any] | None = None, expected: dict[str, Any] = EXPECTED
    ) -> tuple[dict[str, Any], FakeGoogle]:
        fetch = FakeGoogle({**LISTS, **(changed or {})}, default={})
        return gather(fetch, expected), fetch

    def test_every_page_of_every_list_is_read_from_inside_the_project_alone(self) -> None:
        gathered, fetch = self.gather()
        self.assertEqual(
            gathered["triggers"],
            [
                {"name": "policy-check", "location": "europe-west2"},
                {"name": "deploy-dev", "location": "us-central1"},
                {"name": "build-prod", "location": "global"},
                {"name": "infra-apply", "location": "global"},
            ],
        )
        self.assertEqual(
            gathered["services"],
            [
                {"name": "roadmaps", "location": "europe-west2"},
                {"name": "debug", "location": "us-central1"},
            ],
        )
        self.assertEqual(
            gathered["service_account_keys"],
            {email: [] for email in EXPECTED["service_accounts"]} | {BUILDER: [{"name": "k"}]},
        )
        outside = [
            url
            for _, url in fetch.calls
            if not any(
                inside in url
                for inside in (
                    "/projects/p/",
                    "/projects/p:",
                    f"/projects/{PN}:",
                    f"/projects/{PN}/",
                    "/namespaces/p/",
                    "/roles/",
                    "/b/p-config/",
                )
            )
        ]
        self.assertEqual(outside, [])

    def test_each_policy_and_setting_is_read_from_its_own_resource(self) -> None:
        # Each read answers a marker naming it, so a read of the wrong resource shows;
        # with two services declared, each is read on its own.
        services = ["roadmaps", "roadmaps-public"]
        expected = {**EXPECTED, "services": services}
        iap = f"https://iap.googleapis.com/v1/projects/{PN}"
        region = f"{iap}/iap_web/cloud_run-europe-west2"
        run = "https://run.googleapis.com/v2/projects/p/locations/europe-west2/services"
        settings = {
            "project": f"{iap}:iapSettings",
            "iap_web": f"{iap}/iap_web:iapSettings",
            "iap_web_region": f"{region}:iapSettings",
            **{f"iap_service:{s}": f"{region}/services/{s}:iapSettings" for s in services},
        }
        policies = {
            "project": "https://cloudresourcemanager.googleapis.com/v1/projects/p:getIamPolicy",
            "iap_web": f"{iap}/iap_web:getIamPolicy",
            "iap_web_region": f"{region}:getIamPolicy",
            **{f"iap_service:{s}": f"{region}/services/{s}:getIamPolicy" for s in services},
            **{
                f"run_service:{s}": f"{run}/{s}:getIamPolicy?options.requestedPolicyVersion=3"
                for s in services
            },
            **{
                f"service_account:{email}": f"{ACCOUNTS}/{email}:getIamPolicy"
                for email in EXPECTED["service_accounts"]
            },
        }
        configs = {s: f"{run}/{s}" for s in services}
        org = {
            c: f"https://orgpolicy.googleapis.com/v2/projects/p/policies/{c}:getEffectivePolicy"
            for c in ALL_CONSTRAINTS
        }
        answers = {
            url: {"read": key} for reads in (policies, org, configs) for key, url in reads.items()
        } | {url: {"settings": key} for key, url in settings.items()}
        answers[VARIABLES] = {"iap_members": [DEVELOPER], "waived_org_policies": []}
        gathered, _ = self.gather(answers, expected)
        self.assertEqual(gathered["policies"], {key: {"read": key} for key in policies})
        self.assertEqual(gathered["org_policies"], {c: {"read": c} for c in org})
        self.assertEqual(gathered["service_configs"], {s: {"read": s} for s in services})
        self.assertEqual(gathered["iap_settings"], {key: {"settings": key} for key in settings})
        self.assertEqual(list(gathered["iap_settings"]), iap_levels(expected))
        self.assertEqual(gathered["iap_members"], [DEVELOPER])
        self.assertEqual(gathered["waived_org_policies"], [])

    def test_a_list_read_in_part_fails_closed(self) -> None:
        cases = {
            "an unreadable later page": (
                {f"{ACCOUNTS}?pageSize=100&pageToken=a2": None},
                "service_account_keys",
            ),
            "a list that never ends": (
                {
                    f"{ACCOUNTS}?pageSize=100&pageToken=a2": {
                        **LISTS[f"{ACCOUNTS}?pageSize=100&pageToken=a2"],
                        "nextPageToken": "a2",
                    }
                },
                "service_account_keys",
            ),
            "an account bootstrap made missing from the list": (
                {f"{ACCOUNTS}?pageSize=100&pageToken=a2": {"accounts": []}},
                "service_account_keys",
            ),
            "dev's region missing from the locations": (
                {LOCATIONS: {"locations": [{"locationId": "us-central1"}]}},
                "triggers",
            ),
            "one location's triggers unreadable": ({triggers_in("global"): None}, "triggers"),
            "a region Cloud Run could not reach": (
                {f"{SERVICES}&continue=s2": {"items": [], "unreachable": ["us-central1"]}},
                "services",
            ),
        }
        for case, (changed, field) in cases.items():
            with self.subTest(case=case):
                gathered, _ = self.gather(changed)
                self.assertIsNone(gathered[field])

    def test_a_waived_organisation_policy_is_not_read(self) -> None:
        # STY-126 D3: bootstrap leaves the waived constraint out of what it expects.
        _, fetch = self.gather()
        read = [url for _, url in fetch.calls if "orgpolicy" in url]
        self.assertEqual(len(read), len(ALL_CONSTRAINTS))

        expected = copy.deepcopy(EXPECTED)
        expected["waived_org_policies"] = sorted(ALL_CONSTRAINTS)
        expected["org_policies"] = {"enforced": [], "locations": None}
        # The dev variables file's own order, unsorted.
        waiving = {VARIABLES: {"waived_org_policies": ALL_CONSTRAINTS}}
        gathered, fetch = self.gather(waiving, expected)
        self.assertEqual([url for _, url in fetch.calls if "orgpolicy" in url], [])
        self.assertNotEqual(ALL_CONSTRAINTS, sorted(ALL_CONSTRAINTS))
        self.assertEqual(gathered["waived_org_policies"], sorted(ALL_CONSTRAINTS))

    def test_a_role_defined_above_the_project_is_never_read(self) -> None:
        project = {
            "bindings": [
                binding("organizations/1/roles/x", OPERATOR),
                binding("roles/run.invoker", IAP_AGENT),
            ]
        }
        gathered, fetch = self.gather(
            {"https://cloudresourcemanager.googleapis.com/v1/projects/p:getIamPolicy": project}
        )
        self.assertEqual(
            gathered["role_permissions"], {"organizations/1/roles/x": None, "roles/run.invoker": []}
        )
        self.assertEqual([url for _, url in fetch.calls if "organizations" in url], [])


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
    CLEAN_URL = "https://example.com/v1/resource"
    URL = f"{CLEAN_URL}?secret=1"

    def fetch(
        self, outcomes: list[Any], method: str = "GET", body: Any = None
    ) -> tuple[Any, list[tuple[Any, ...]], list[float], list[str]]:
        """The answer to one fetch whose attempts meet `outcomes` in turn, with each
        request sent, each wait and each line logged; no line, a retry's or the last,
        keeps the URL's query or the token."""
        queue = list(outcomes)
        requests: list[tuple[Any, ...]] = []
        sleeps: list[float] = []

        def open_url(request: urllib.request.Request, *, timeout: int) -> FakeResponse:
            requests.append(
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
            answer = http_fetch("tok-123", open_url=open_url, sleep=sleeps.append)(
                method, self.URL, body
            )
        self.assertEqual(queue, [], "every outcome was met")
        for outcome in outcomes:
            if isinstance(outcome, urllib.error.HTTPError) and outcome.fp is not None:
                self.assertTrue(outcome.fp.closed)
        lines = stderr.getvalue().splitlines()
        for line in lines:
            self.assertTrue(line.startswith(f"policy-check: {method} {self.CLEAN_URL}: "), line)
            self.assertNotIn("secret=1", line)
            self.assertNotIn("tok-123", line)
        return answer, requests, sleeps, lines

    def test_a_transient_failure_is_retried_and_logged_on_one_line(self) -> None:
        for case, failure in (
            ("a transient status", make_http_error(self.URL, 503, "Unavailable\nERROR injected")),
            ("a transport error", TimeoutError("timed out")),
        ):
            with self.subTest(case=case):
                answer, requests, sleeps, lines = self.fetch(
                    [failure, FakeResponse(b'{"ok": true}')], "POST", {"a": 1}
                )
                self.assertEqual(answer, {"ok": True})
                self.assertEqual(
                    requests,
                    [("POST", self.URL, "Bearer tok-123", "application/json", b'{"a": 1}', 30)] * 2,
                )
                self.assertEqual(sleeps, [FETCH_RETRY_DELAYS[0]])
                self.assertEqual(len(lines), 1, lines)

    def test_exhausted_retries_fail_closed_without_a_last_wait(self) -> None:
        errors = [
            make_http_error(self.URL, 503, "Service Unavailable", b"")
            for _ in range(len(FETCH_RETRY_DELAYS) + 1)
        ]
        answer, requests, sleeps, lines = self.fetch(errors)
        self.assertIsNone(answer)
        self.assertEqual(len(requests), len(FETCH_RETRY_DELAYS) + 1)
        self.assertEqual(sleeps, list(FETCH_RETRY_DELAYS))
        self.assertEqual(len(lines), len(FETCH_RETRY_DELAYS) + 1)
        self.assertNotIn("retrying in", lines[-1])

    def test_a_failure_that_will_not_pass_fails_closed_at_once(self) -> None:
        for case, failure in (
            ("a client error", make_http_error(self.URL, 403, "Forbidden", b"")),
            ("an answer that is not JSON", FakeResponse(b"not-json")),
        ):
            with self.subTest(case=case):
                answer, requests, sleeps, lines = self.fetch([failure])
                self.assertIsNone(answer)
                self.assertEqual((len(requests), sleeps, len(lines)), (1, [], 1))


if __name__ == "__main__":
    unittest.main()
