"""policy-check's evaluator, gatherer and HTTP client (STY-125 S3; STY-119 D27, D32;
STY-126 D3; CHO-075; STY-162 S2): every IAP level's policy and settings, each declared
service's invoker and configuration, project and service-account signing and impersonation,
dev-runtime's grants, the organisation policies and their waiver, the inventory in every
region, service account keys, every unreadable policy, bounded retries on transient
Google API failures, and the build step's token and fetch of the evaluator (DEF-080)."""

from __future__ import annotations

import base64
import contextlib
import copy
import gzip
import hashlib
import io
import json
import os
import subprocess
import tempfile
import textwrap
import unittest
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from unittest import mock

import support
from support import FakeResponse, make_http_error

import policy_check
from policy_check import (
    EXPECTED_IAP_VIEWER_PERMISSIONS,
    FETCH_RETRY_DELAYS,
    WATCHED,
    _list,
    _triggers,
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
BUILDER = "dev-prod-builder@p.iam.gserviceaccount.com"
IAP_AGENT = f"serviceAccount:service-{PN}@gcp-sa-iap.iam.gserviceaccount.com"
RUN_AGENT = f"serviceAccount:service-{PN}@serverless-robot-prod.iam.gserviceaccount.com"
DEVELOPER = "user:developer@wales.nhs.uk"
OPERATOR = "user:operator@wales.nhs.uk"
SELF_SIGN = "projects/p/roles/roadmapsSelfSignJwt"
PUBLIC_SERVICE = "roadmaps-public"

EXPECTED: dict[str, Any] = {
    "project": "p",
    "project_number": PN,
    "region": "europe-west2",
    "services": ["roadmaps"],
    "runtime_member": f"serviceAccount:{RUNTIME}",
    "config_bucket": "p-config",
    "config_object": "dev.tfvars.json",
    "waived_org_policies": [],
    "org_policies": json.loads((support.INFRA / "org-policies.json").read_text())["dev"],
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

# Every constraint infra/org-policies.json lists for `dev`, as EXPECTED holds them.
ALL_CONSTRAINTS = [
    *EXPECTED["org_policies"]["enforced"],
    EXPECTED["org_policies"]["locations"]["constraint"],
]


def binding(role: str, *members: str) -> dict[str, Any]:
    return {"role": role, "members": list(members)}


def org_rule(**rule: Any) -> dict[str, Any]:
    return {"spec": {"rules": [rule]}}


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
                        }
                    ],
                },
            ]
        },
    }


def observed() -> dict[str, Any]:
    """What a `dev` holding only what bootstrap declares looks like."""
    return {
        "org_policies": {
            "run.managed.requireInvokerIam": org_rule(enforce=True),
            "iam.managed.disableServiceAccountKeyCreation": org_rule(enforce=True),
            # The location group as Google expands it.
            "gcp.resourceLocations": org_rule(
                values={
                    "allowedValues": [
                        "europe-west2",
                        "europe-west2-a",
                        "europe-west2-b",
                        "europe-west2-c",
                        "europe-west2-locations",
                    ]
                }
            ),
        },
        "policies": {
            "project": {
                "bindings": [
                    binding("roles/run.admin", INFRA),
                    binding("roles/owner", OPERATOR),
                    binding("roles/run.serviceAgent", RUN_AGENT),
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
        "triggers": [
            {
                "name": "build-prod",
                "location": "europe-west2",
                "repositoryEventConfig": {"push": {"branch": "^main$"}},
            },
            {"name": "policy-check", "location": "europe-west2", "pubsubConfig": {}},
        ],
        "services": [{"name": "roadmaps", "location": "europe-west2"}],
        "service_account_keys": {email: [] for email in [*EXPECTED["service_accounts"], BUILDER]},
    }


def two_services() -> tuple[dict[str, Any], dict[str, Any]]:
    """Bootstrap's expectations and observed state with a second declared service."""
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


class EvaluateTest(unittest.TestCase):
    def test_what_bootstrap_declares_passes(self) -> None:
        self.assertEqual(evaluate(observed(), EXPECTED), [])

    def test_a_google_service_agent_on_a_service_account_passes(self) -> None:
        state = observed()
        state["policies"][f"service_account:{RUNTIME}"]["bindings"].append(
            binding("roles/run.serviceAgent", RUN_AGENT)
        )
        self.assertEqual(evaluate(state, EXPECTED), [])

    def test_a_declared_grant_to_dev_runtime_passes(self) -> None:
        expected = copy.deepcopy(EXPECTED)
        expected["allowed"]["project"].append(
            {"role": "roles/logging.viewer", "member": f"serviceAccount:{RUNTIME}"}
        )
        state = observed()
        state["policies"]["project"]["bindings"].append(
            binding("roles/logging.viewer", f"serviceAccount:{RUNTIME}")
        )
        self.assertEqual(evaluate(state, expected), [])

    def test_each_extra_grant_fails(self) -> None:
        outsider = "user:outsider@wales.nhs.uk"
        cases = {
            "deployer's accessor at a higher IAP level": (
                "iap_web_region",
                binding("roles/iap.httpsResourceAccessor", DEPLOYER),
            ),
            "undeclared accessor on the service": (
                "iap_service:roadmaps",
                binding("roles/iap.httpsResourceAccessor", outsider),
            ),
            "service invoker": (
                "run_service:roadmaps",
                binding("roles/run.invoker", outsider),
            ),
            "actAs on a service account": (
                f"service_account:{RUNTIME}",
                binding("roles/iam.serviceAccountUser", f"serviceAccount:{BUILDER}"),
            ),
            "a declared role to another member": (
                "project",
                binding("roles/run.admin", f"serviceAccount:{BUILDER}"),
            ),
            "a service agent at an IAP level": (
                "iap_service:roadmaps",
                binding("roles/iap.httpsResourceAccessor", RUN_AGENT),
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

    def test_watched_permissions_are_pinned_and_fail_through_any_role(self) -> None:
        # Spelled out, not read from WATCHED, so a permission dropped from it fails here.
        self.assertEqual(
            WATCHED,
            frozenset(
                {
                    "iap.webServiceVersions.accessViaIAP",
                    "run.routes.invoke",
                    "iam.serviceAccounts.signJwt",
                    "iam.serviceAccounts.signBlob",
                    "iam.serviceAccounts.getAccessToken",
                    "iam.serviceAccounts.getOpenIdToken",
                    "iam.serviceAccounts.actAs",
                    "iam.serviceAccounts.implicitDelegation",
                    "iam.serviceAccountKeys.create",
                    "cloudsql.backupRuns.get",
                    "cloudsql.instances.clone",
                    "cloudsql.instances.export",
                }
            ),
        )
        state = observed()
        state["role_permissions"]["projects/p/roles/custom"] = [
            "storage.objects.get",
            "iam.serviceAccounts.signBlob",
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

    def test_an_unreadable_or_missing_policy_fails_closed(self) -> None:
        for resource in observed()["policies"]:
            with self.subTest(resource=resource):
                state = observed()
                state["policies"][resource] = None
                self.assertEqual(
                    evaluate(state, EXPECTED), [f"cannot read the IAM policy of {resource}"]
                )
        with self.subTest(case="declared resource omitted from observed policies"):
            state = observed()
            del state["policies"]["run_service:roadmaps"]
            self.assertEqual(
                evaluate(state, EXPECTED), ["cannot read the IAM policy of run_service:roadmaps"]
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
        def with_env_entry(entry: dict[str, Any]) -> dict[str, Any]:
            state = observed()
            state["service_configs"]["roadmaps"]["template"]["containers"][0]["env"].append(entry)
            return state

        def with_env(name: str, value: str) -> dict[str, Any]:
            return with_env_entry({"name": name, "value": value})

        def with_service(**change: object) -> dict[str, Any]:
            state = observed()
            state["service_configs"]["roadmaps"].update(change)
            return state

        unreadable = observed()
        unreadable["service_configs"]["roadmaps"] = None
        not_loopback = "roadmaps/app's ROADMAPS_DATABASE_URL is not the loopback sidecar"
        cases = {
            "a Google client": (
                with_env("ROADMAPS_GOOGLE_CLIENT_ID", "x"),
                "roadmaps/app sets the sign-in setting ROADMAPS_GOOGLE_CLIENT_ID",
            ),
            "an Entra client": (
                with_env("ROADMAPS_ENTRA_CLIENT_ID", "x"),
                "roadmaps/app sets the sign-in setting ROADMAPS_ENTRA_CLIENT_ID",
            ),
            "a database off loopback": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@db.example:5432/db"),
                not_loopback,
            ),
            "a database server named in the query": (
                with_env(
                    "ROADMAPS_DATABASE_URL",
                    "postgresql+psycopg://u:p@127.0.0.1:5432/db?host=db.example",
                ),
                not_loopback,
            ),
            "a database address in the query": (
                with_env(
                    "ROADMAPS_DATABASE_URL",
                    "postgresql+psycopg://u:p@127.0.0.1:5432/db?hostaddr=192.0.2.1",
                ),
                not_loopback,
            ),
            "a database query before the @ separator": (
                with_env(
                    "ROADMAPS_DATABASE_URL",
                    "postgresql+psycopg://?host=db.example@127.0.0.1:5432/db",
                ),
                not_loopback,
            ),
            "a database named localhost": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@localhost:5432/db"),
                not_loopback,
            ),
            "a database from a secret": (
                with_env_entry(
                    {
                        "name": "ROADMAPS_DATABASE_URL",
                        "valueSource": {"secretKeyRef": {"secret": "db", "version": "latest"}},
                    }
                ),
                not_loopback,
            ),
            "a database with a fragment": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@127.0.0.1:5432/db#x"),
                not_loopback,
            ),
            "a database with a trailing newline": (
                with_env("ROADMAPS_DATABASE_URL", "postgresql+psycopg://u:p@127.0.0.1:5432/db\n"),
                not_loopback,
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

        allowed = EXPECTED["org_policies"]["locations"]["allowed"]
        locations = f"gcp.resourceLocations does not hold resources to {', '.join(sorted(allowed))}"
        cases = {
            "not enforced": (
                with_policy("run.managed.requireInvokerIam", org_rule(enforce=False)),
                "run.managed.requireInvokerIam is not enforced",
            ),
            "enforced on a condition": (
                with_policy(
                    "iam.managed.disableServiceAccountKeyCreation",
                    org_rule(enforce=True, condition={"expression": "x"}),
                ),
                "iam.managed.disableServiceAccountKeyCreation is not enforced",
            ),
            "no rule": (
                with_policy("iam.managed.disableServiceAccountKeyCreation", {"spec": {}}),
                "iam.managed.disableServiceAccountKeyCreation is not enforced",
            ),
            "unreadable": (
                with_policy("run.managed.requireInvokerIam", None),
                "cannot read the effective policy of run.managed.requireInvokerIam",
            ),
            "a location outside the UK": (
                with_policy(
                    "gcp.resourceLocations",
                    org_rule(values={"allowedValues": [*allowed, "europe-west1-b"]}),
                ),
                locations,
            ),
            "locations on a condition": (
                with_policy(
                    "gcp.resourceLocations",
                    org_rule(
                        values={"allowedValues": ["in:europe-west2-locations"]},
                        condition={"expression": "x"},
                    ),
                ),
                locations,
            ),
            "every location": (
                with_policy("gcp.resourceLocations", org_rule(allowAll=True)),
                locations,
            ),
            "denied values alone": (
                with_policy(
                    "gcp.resourceLocations", org_rule(values={"deniedValues": ["in:us-locations"]})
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
        for case, rule in {
            "the location group as set": org_rule(
                values={"allowedValues": ["in:europe-west2-locations"]}
            ),
            "every location denied": org_rule(denyAll=True),
        }.items():
            with self.subTest(passes=case):
                self.assertEqual(evaluate(with_policy("gcp.resourceLocations", rule), EXPECTED), [])

    def test_a_waived_organisation_policy_is_not_judged(self) -> None:
        # The owner may waive a listed constraint for `dev` (STY-126 D3): bootstrap leaves
        # it out of what policy-check expects, so its state no longer matters, while every
        # other constraint is still judged. A boolean constraint, then the locations one.
        org = EXPECTED["org_policies"]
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
                state["org_policies"][other] = org_rule(enforce=False)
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
        key = {"name": f"projects/p/serviceAccounts/{BUILDER}/keys/abc", "keyType": "USER_MANAGED"}
        cases = {
            "a key on any account in the project": (
                {RUNTIME: [], BUILDER: [key]},
                [f"{BUILDER} has a user-managed key"],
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

    def test_a_second_declared_service_is_allowed_and_judged_on_its_own(self) -> None:
        # Each per-service fan-out (iap_members merge, inventory, service config and IAP
        # settings) covers every declared service, not only the first (STY-159, STY-162).
        expected, base = two_services()
        self.assertEqual(evaluate(base, expected), [])

        def changed(change: Any) -> dict[str, Any]:
            _, state = two_services()
            change(state)
            return state

        cases = {
            "missing from inventory": (
                changed(lambda s: s["services"].pop()),
                f"the Cloud Run services list {PUBLIC_SERVICE} 0 times, not once",
            ),
            "IAP off on the second service": (
                changed(lambda s: s["service_configs"][PUBLIC_SERVICE].update(iapEnabled=False)),
                f"IAP does not front the service {PUBLIC_SERVICE}",
            ),
            "preflights on at the second service's IAP level": (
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
        self.assertEqual(
            iap_levels(EXPECTED),
            {
                "project": f"projects/{PN}",
                "iap_web": f"projects/{PN}/iap_web",
                "iap_web_region": f"projects/{PN}/iap_web/cloud_run-europe-west2",
                "iap_service:roadmaps": f"projects/{PN}/iap_web/cloud_run-europe-west2/services/roadmaps",
            },
        )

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


class StubFetch:
    """Matches the first substring in `overrides`, then `defaults`; echoes any other read as
    a dict of `method`, `url` and `body` when `echo` is true, or returns `None`."""

    def __init__(
        self,
        overrides: dict[str, Any] | None = None,
        *,
        defaults: dict[str, Any] | None = None,
        echo: bool = False,
    ) -> None:
        self.layers = (overrides or {}, defaults or {})
        self.echo = echo
        self.calls: list[tuple[str, str, Any]] = []

    def __call__(self, method: str, url: str, body: Any) -> Any:
        self.calls.append((method, url, body))
        for table in self.layers:
            for pattern, answer in table.items():
                if pattern in url:
                    return copy.deepcopy(answer)
        return {"method": method, "url": url, "body": body} if self.echo else None


def knative(name: str, location: str) -> dict[str, Any]:
    return {"metadata": {"name": name, "labels": {"cloud.googleapis.com/location": location}}}


class GatherTest(unittest.TestCase):
    # Page-two patterns come first so first-substring matching hits them before page one.
    GATHER_DEFAULTS: dict[str, Any] = {
        "/serviceAccounts?pageSize=100&pageToken=a2": {
            "accounts": [{"email": e} for e in EXPECTED["service_accounts"][1:]]
            + [{"email": BUILDER}]
        },
        "/serviceAccounts?pageSize=100": {"accounts": [{"email": RUNTIME}], "nextPageToken": "a2"},
        f"/{BUILDER}/keys?keyTypes=USER_MANAGED": {"keys": [{"name": "k"}]},
        "/keys?keyTypes=USER_MANAGED": {"keys": []},
        "/locations?pageSize=": {"locations": [{"locationId": "europe-west2"}]},
        "/triggers?pageSize=": {"triggers": [{"name": "policy-check"}]},
        "/namespaces/p/services?limit=500&continue=s2": {
            "items": [knative("debug", "us-central1")]
        },
        "/namespaces/p/services?limit=500": {
            "items": [knative("roadmaps", "europe-west2")],
            "metadata": {"continue": "s2"},
        },
        "dev.tfvars.json": {"iap_members": [DEVELOPER], "waived_org_policies": []},
    }

    def gather(
        self,
        overrides: dict[str, Any] | None = None,
        expected: dict[str, Any] = EXPECTED,
    ) -> tuple[dict[str, Any], StubFetch]:
        fetch = StubFetch(overrides, defaults=self.GATHER_DEFAULTS, echo=True)
        return gather(fetch, expected), fetch

    def test_list_paginates_and_fails_closed(self) -> None:
        base = "https://example.test/items?pageSize=100"
        with self.subTest(case="pageToken pagination"):
            fetch = StubFetch(
                {
                    "pageToken=p%2F2": {"items": [2]},
                    base: {"items": [1], "nextPageToken": "p/2"},
                }
            )
            self.assertEqual(_list(fetch, base, "items"), [1, 2])
        with self.subTest(case="Knative continue pagination"):
            fetch = StubFetch(
                {
                    "continue=c2": {"items": [2]},
                    base: {"items": [1], "metadata": {"continue": "c2"}},
                }
            )
            self.assertEqual(_list(fetch, base, knative=True), [1, 2])
        for case, answers in {
            "unreadable later page": {
                "pageToken=p2": None,
                base: {"items": [1], "nextPageToken": "p2"},
            },
            "a list that never ends": {base: {"items": [1], "nextPageToken": "loop"}},
            "an unreachable region": {base: {"items": [], "unreachable": ["us-central1"]}},
        }.items():
            with self.subTest(case=case):
                self.assertIsNone(_list(StubFetch(answers), base, "items"))

    def test_triggers_reads_every_listed_location_and_global_and_fails_closed(self) -> None:
        fetch = StubFetch(
            {
                "/locations?pageSize=": {
                    "locations": [{"locationId": "europe-west2"}, {"locationId": "us-central1"}]
                },
                "/locations/europe-west2/triggers": {"triggers": [{"name": "policy-check"}]},
                "/locations/us-central1/triggers": {"triggers": [{"name": "deploy-dev"}]},
                "/locations/global/triggers?pageSize=200&pageToken=t2": {
                    "triggers": [{"name": "infra-apply"}]
                },
                "/locations/global/triggers": {
                    "triggers": [{"name": "build-prod"}],
                    "nextPageToken": "t2",
                },
            }
        )
        self.assertEqual(
            _triggers(fetch, "p", "europe-west2"),
            [
                {"name": "policy-check", "location": "europe-west2"},
                {"name": "deploy-dev", "location": "us-central1"},
                {"name": "build-prod", "location": "global"},
                {"name": "infra-apply", "location": "global"},
            ],
        )
        for case, answers in {
            "dev's region missing from locations": {
                "/locations?pageSize=": {"locations": [{"locationId": "us-central1"}]}
            },
            "one location's triggers unreadable": {
                "/locations?pageSize=": {"locations": [{"locationId": "europe-west2"}]},
                "/locations/europe-west2/triggers": {"triggers": []},
                "/locations/global/triggers": None,
            },
        }.items():
            with self.subTest(case=case):
                self.assertIsNone(_triggers(StubFetch(answers), "p", "europe-west2"))

    def test_role_permissions_never_reads_a_role_defined_above_the_project(self) -> None:
        gathered, fetch = self.gather(
            {
                "/projects/p:getIamPolicy": {
                    "bindings": [
                        binding("organizations/1/roles/x", OPERATOR),
                        binding("roles/run.invoker", IAP_AGENT),
                        binding("projects/p/roles/custom", DEVELOPER),
                    ]
                },
                "/v1/roles/run.invoker": {"includedPermissions": ["run.routes.invoke"]},
                "/v1/projects/p/roles/custom": {"includedPermissions": ["storage.objects.get"]},
            }
        )
        self.assertEqual(
            gathered["role_permissions"],
            {
                "organizations/1/roles/x": None,
                "roles/run.invoker": ["run.routes.invoke"],
                "projects/p/roles/custom": ["storage.objects.get"],
            },
        )
        self.assertEqual([url for _, url, _ in fetch.calls if "organizations" in url], [])

    def test_gather_wires_every_resource_inside_the_project(self) -> None:
        expected = {**EXPECTED, "services": ["roadmaps", PUBLIC_SERVICE]}
        gathered, fetch = self.gather(expected=expected)

        self.assertEqual(gathered["iap_members"], [DEVELOPER])
        self.assertEqual(gathered["waived_org_policies"], [])
        self.assertEqual(
            gathered["service_account_keys"],
            {email: [] for email in EXPECTED["service_accounts"]} | {BUILDER: [{"name": "k"}]},
        )
        self.assertEqual(
            gathered["services"],
            [
                {"name": "roadmaps", "location": "europe-west2"},
                {"name": "debug", "location": "us-central1"},
            ],
        )
        self.assertEqual(
            gathered["triggers"],
            [
                {"name": "policy-check", "location": "europe-west2"},
                {"name": "policy-check", "location": "global"},
            ],
        )

        # Each policy, org policy, service config and IAP setting maps to its own resource.
        v3 = {"options": {"requestedPolicyVersion": 3}}
        levels = iap_levels(expected)
        self.assertEqual(list(gathered["iap_settings"]), list(levels))
        for level, name in levels.items():
            self.assertTrue(gathered["iap_settings"][level]["url"].endswith(f"/{name}:iapSettings"))
        policy_suffixes = {
            "project": "/projects/p:getIamPolicy",
            **{k: f"/{n}:getIamPolicy" for k, n in levels.items() if k != "project"},
            **{
                f"run_service:{s}": f"/locations/europe-west2/services/{s}:getIamPolicy?options.requestedPolicyVersion=3"
                for s in expected["services"]
            },
            **{
                f"service_account:{e}": f"/serviceAccounts/{e}:getIamPolicy?options.requestedPolicyVersion=3"
                for e in expected["service_accounts"]
            },
        }
        self.assertEqual(set(gathered["policies"]), set(policy_suffixes))
        for key, suffix in policy_suffixes.items():
            got = gathered["policies"][key]
            if key.startswith("run_service:"):
                want = ("GET", None)
            elif key.startswith("service_account:"):
                want = ("POST", None)
            else:
                want = ("POST", v3)
            self.assertEqual((got["method"], got["body"]), want)
            self.assertTrue(got["url"].endswith(suffix), (key, got["url"]))
        for service in expected["services"]:
            self.assertTrue(
                gathered["service_configs"][service]["url"].endswith(
                    f"/locations/europe-west2/services/{service}"
                )
            )
        for constraint in ALL_CONSTRAINTS:
            self.assertTrue(
                gathered["org_policies"][constraint]["url"].endswith(
                    f"/policies/{constraint}:getEffectivePolicy"
                )
            )
        inside = (
            "/projects/p/",
            "/projects/p:",
            f"/projects/{PN}:",
            f"/projects/{PN}/",
            "/namespaces/p/",
            "/roles/",
            "/b/p-config/",
        )
        self.assertEqual([u for _, u, _ in fetch.calls if not any(p in u for p in inside)], [])

    def test_gather_fails_closed_when_a_bootstrap_account_is_missing(self) -> None:
        gathered, _ = self.gather(
            {"/serviceAccounts?pageSize=": {"accounts": [{"email": RUNTIME}]}}
        )
        self.assertIsNone(gathered["service_account_keys"])

    def test_a_waived_organisation_policy_is_not_read(self) -> None:
        # STY-126 D3: bootstrap leaves the waived constraint out of what it expects.
        expected = copy.deepcopy(EXPECTED)
        expected["waived_org_policies"] = sorted(ALL_CONSTRAINTS)
        expected["org_policies"] = {"enforced": [], "locations": None}
        # The dev variables file's own order, unsorted.
        gathered, fetch = self.gather(
            {"dev.tfvars.json": {"waived_org_policies": ALL_CONSTRAINTS}}, expected
        )
        self.assertEqual([url for _, url, _ in fetch.calls if "orgpolicy" in url], [])
        self.assertNotEqual(ALL_CONSTRAINTS, sorted(ALL_CONSTRAINTS))
        self.assertEqual(gathered["waived_org_policies"], sorted(ALL_CONSTRAINTS))


BUILD_ID = "0f5e2c3a-1b2c-4d5e-8f90-a1b2c3d4e5f6"


class InfraApplyTest(unittest.TestCase):
    BUILD = {
        "id": BUILD_ID,
        "buildTriggerId": "t-infra",
        "serviceAccount": "projects/p/serviceAccounts/dev-infra-apply@p.iam.gserviceaccount.com",
        "substitutions": {"COMMIT_SHA": "a" * 40},
        "status": "FAILURE",
    }

    def check(self, **change: object) -> list[str]:
        fetch = StubFetch(
            {
                "/projects/p/locations/europe-west2/triggers/infra-apply": {"id": "t-infra"},
                f"/projects/p/locations/europe-west2/builds/{BUILD_ID}": {**self.BUILD, **change},
            }
        )
        return check_infra_apply(fetch, EXPECTED, BUILD_ID, "a" * 40)

    def test_infra_applys_finished_build_on_the_commit_passes_whatever_its_status(self) -> None:
        self.assertEqual(self.check(), [])

    def test_a_build_that_is_not_infra_applys_on_that_commit_fails(self) -> None:
        cases = {
            "another trigger": ({"buildTriggerId": "t-other"}, "is not infra-apply's"),
            "another account": (
                {"serviceAccount": f"projects/p/serviceAccounts/{BUILDER}"},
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
            check_infra_apply(StubFetch(), EXPECTED, BUILD_ID, "a" * 40),
            [f"cannot read infra-apply's trigger or build {BUILD_ID}"],
        )

    def test_a_malformed_wake_up_is_refused_before_any_read(self) -> None:
        # Anyone who can start a build chooses the message's values.
        for build_id, commit in (
            ("$(id)", "a" * 40),
            (BUILD_ID, "$(id)"),
            ("../builds/x", "a" * 40),
            (BUILD_ID, ""),
            (f"{BUILD_ID}\n", "a" * 40),
            (BUILD_ID, f"{'a' * 40}\n"),
        ):
            with self.subTest(build_id=build_id, commit=commit):
                fetch = StubFetch()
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


# curl logs its arguments, then answers the metadata server's token when asked as Google
# requires, or logs the header given on stdin and writes the evaluator to the file after
# --output. It fails any other request.
CURL = """#!/bin/sh
echo "args: $*" >> "$LOG"
case "$*" in
  *"Metadata-Flavor: Google"*"http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token")
    printf '%s' "$METADATA"; exit "$METADATA_EXIT" ;;
  *"--header @- https://example.com/evaluator") ;;
  *) exit 22 ;;
esac
echo "stdin: $(cat)" >> "$LOG"
while [ "$1" != --output ]; do shift; done
printf 'evaluator' > "$2"
"""
GCLOUD = """#!/bin/sh
echo "gcloud: $*" >> "$LOG"
echo token-from-gcloud
"""
PYTHON = """#!/bin/sh
echo "evaluator ran with $ACCESS_TOKEN" >> "$LOG"
"""


class BuildStepTest(unittest.TestCase):
    """policy-check/cloudbuild.yaml's script, with stubs for curl, gcloud and the bundled
    Python: nothing in it lets gcloud fetch a token (DEF-080)."""

    def run_step(
        self, metadata: str, metadata_exit: int = 0
    ) -> tuple[subprocess.CompletedProcess[str], list[str]]:
        """The step's run, and each line its stubs logged."""
        config = (support.INFRA / "bootstrap" / "policy-check" / "cloudbuild.yaml").read_text()
        script = config.split("      - |\n", 1)[1].split("      - policy-check\n", 1)[0]
        with tempfile.TemporaryDirectory() as work:
            for name, text in (("curl", CURL), ("gcloud", GCLOUD), ("python3", PYTHON)):
                (Path(work) / name).write_text(text)
                (Path(work) / name).chmod(0o755)
            log = Path(work) / "log"
            log.touch()
            # As Cloud Build and Terraform render it, but for where the files and Python lie.
            script = (
                textwrap.dedent(script)
                .replace("$$", "$")
                .replace("/workspace", work)
                .replace("/usr/lib/google-cloud-sdk/platform/bundledpythonunix/bin", work)
            )
            args = [
                "https://example.com/evaluator",
                hashlib.sha256(b"evaluator").hexdigest(),
                "H4sIAAAAAAAAA6uuBQBDv6ajAgAAAA==",  # `{}`, gzipped
            ]
            result = subprocess.run(
                ["bash", "-c", script, "policy-check", *args],
                capture_output=True,
                text=True,
                env={
                    "PATH": f"{work}:{os.environ['PATH']}",
                    "LOG": str(log),
                    "METADATA": metadata,
                    "METADATA_EXIT": str(metadata_exit),
                },
                check=False,
            )
            return result, log.read_text().splitlines()

    def test_the_evaluator_is_fetched_and_run_with_the_metadata_servers_token(self) -> None:
        result, log = self.run_step('{"access_token":"ya29.token","expires_in":3599}')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("stdin: Authorization: Bearer ya29.token", log)
        self.assertEqual(log[-1], "evaluator ran with ya29.token")
        self.assertFalse([line for line in log if line.startswith("gcloud: ")])
        # On no command line, and in nothing the build logs.
        self.assertFalse([line for line in log if line.startswith("args: ") and "ya29" in line])
        self.assertNotIn("ya29", result.stdout + result.stderr)

    def test_nothing_is_requested_or_run_without_a_usable_token(self) -> None:
        refused = "policy-check: FAIL: the build's access token is empty or malformed\n"
        for case, answer, metadata_exit, stdout in (
            ("the metadata server fails", '{"access_token":"ya29.token"}', 22, ""),
            ("no token", "{}", 0, refused),
            ("an empty token", '{"access_token":""}', 0, refused),
            ("a space inside", '{"access_token":"ya29 token"}', 0, refused),
            (
                "a line break inside, which sed reads as no token",
                '{"access_token":"ya29\ntoken"}',
                0,
                refused,
            ),
            ("a carriage return inside", '{"access_token":"ya29\rtoken"}', 0, refused),
        ):
            with self.subTest(case=case):
                result, log = self.run_step(answer, metadata_exit)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(len(log), 1, log)  # The metadata server's request alone.
                self.assertEqual((result.stdout, result.stderr), (stdout, ""))


class MainTest(unittest.TestCase):
    def test_the_evaluator_reads_with_the_steps_token_and_no_gcloud(self) -> None:
        with tempfile.TemporaryDirectory() as work:
            expected = Path(work) / "expected.json"
            expected.write_text("{}")
            with (
                # A PATH without gcloud, so asking it for a token fails.
                mock.patch.dict(
                    os.environ, {"ACCESS_TOKEN": "ya29.token", "PATH": work}, clear=True
                ),
                mock.patch.object(policy_check, "http_fetch") as fetch,
                mock.patch.object(policy_check, "gather"),
                mock.patch.object(policy_check, "evaluate", return_value=[]),
                contextlib.redirect_stdout(io.StringIO()),
            ):
                self.assertEqual(policy_check.main(["--expected", str(expected)]), 0)
        fetch.assert_called_once_with("ya29.token")


class EdgeProfileTest(unittest.TestCase):
    """Non-dev (`pre-prod`/`prod`) edge profile checks (STY-312 S1, S6): zero waivers,
    `app_deployed = false` vs `true`, per-backend IAP and explicit non-IAP invocation mode,
    GA `roles/iap.viewer` exact permission set, `gcipSettings` refusal, `deny` backend
    IAP-on refusal, Cloud Armor on all three backends, full trigger definition diffing,
    watched project/SA IAM + Cloud SQL backup-exfiltration + <=2h bounded impersonation,
    and Pub/Sub topic publisher checks."""

    NOW = datetime(2026, 12, 31, 12, 0, 0, tzinfo=UTC)
    APPLY_SA = "pre-prod-infra-apply@p.iam.gserviceaccount.com"
    CHECKER_SA = "pre-prod-policy-checker@p.iam.gserviceaccount.com"
    EDITOR_SA = "pre-prod-editor-runtime@p.iam.gserviceaccount.com"
    PUBLIC_SA = "pre-prod-public-runtime@p.iam.gserviceaccount.com"
    IMPERSONATOR_ROLE = "projects/p/roles/roadmapsInfraApplyImpersonator"
    CLOUD_SQL_CUSTOM_ROLE = "projects/p/roles/roadmapsInfraApplyCloudSql"

    @classmethod
    def _encode_expected(cls, payload: dict[str, Any]) -> str:
        return base64.b64encode(gzip.compress(json.dumps(payload).encode("utf-8"))).decode("ascii")

    @classmethod
    def edge_expected(
        cls,
        *,
        app_deployed: bool = True,
        iap_backends: list[str] | None = None,
        non_iap_invocation_mode: str | None = None,
        non_iap_invokers: dict[str, list[str]] | None = None,
        pubsub_topic_publishers: dict[str, list[str]] | None = None,
    ) -> dict[str, Any]:
        iap_list = (
            ["editor", "public-read"]
            if iap_backends is None and app_deployed
            else (iap_backends or [])
        )
        services = ["roadmaps", "roadmaps-public"] if app_deployed else []
        jobs = ["api-migrate"] if app_deployed else []
        backends = ["editor", "public-read", "deny"] if app_deployed else []
        allowed: dict[str, list[dict[str, str]]] = {
            "project": [
                {"role": "roles/run.admin", "member": f"serviceAccount:{cls.APPLY_SA}"},
                {"role": "roles/iap.viewer", "member": f"serviceAccount:{cls.CHECKER_SA}"},
                *(
                    [
                        {
                            "role": "roles/cloudsql.instanceUser",
                            "member": f"serviceAccount:{cls.EDITOR_SA}",
                        },
                        {
                            "role": "roles/cloudsql.instanceUser",
                            "member": f"serviceAccount:{cls.PUBLIC_SA}",
                        },
                    ]
                    if app_deployed
                    else []
                ),
            ],
            "iap_web": [],
            "iap_web_compute": [],
            f"service_account:{cls.APPLY_SA}": [],
            f"service_account:{cls.CHECKER_SA}": [],
            f"service_account:{cls.EDITOR_SA}": [
                {"role": "roles/iam.serviceAccountUser", "member": f"serviceAccount:{cls.APPLY_SA}"}
            ],
            f"service_account:{cls.PUBLIC_SA}": [
                {"role": "roles/iam.serviceAccountUser", "member": f"serviceAccount:{cls.APPLY_SA}"}
            ],
        }
        if app_deployed:
            for b in backends:
                allowed[f"iap_backend:{b}"] = []
            for s in services:
                allowed[f"run_service:{s}"] = []
        return {
            "profile": "edge",
            "project": "p",
            "project_number": PN,
            "region": "europe-west2",
            "environment": "pre-prod" if app_deployed else "prod",
            "app_deployed": app_deployed,
            "services": services,
            "jobs": jobs,
            "backends": backends,
            "iap_backends": iap_list,
            "non_iap_invocation_mode": non_iap_invocation_mode,
            "non_iap_invokers": non_iap_invokers or {},
            "config_bucket": "p-config",
            "config_object": "pre-prod.tfvars.json",
            "waived_org_policies": [],
            "org_policies": json.loads((support.INFRA / "org-policies.json").read_text())[
                "pre-prod"
            ],
            "pinned_role_permissions": {
                cls.CLOUD_SQL_CUSTOM_ROLE: ["cloudsql.instances.get", "cloudsql.instances.update"],
            },
            "service_accounts": [cls.APPLY_SA, cls.CHECKER_SA, cls.EDITOR_SA, cls.PUBLIC_SA],
            "restricted_members": [
                f"serviceAccount:{cls.APPLY_SA}",
                f"serviceAccount:{cls.CHECKER_SA}",
                f"serviceAccount:{cls.EDITOR_SA}",
                f"serviceAccount:{cls.PUBLIC_SA}",
            ],
            "allowed": allowed,
            "allowed_conditional": {"project": []},
            "bounded_impersonation": [
                {
                    "resource": f"service_account:{cls.APPLY_SA}",
                    "role": cls.IMPERSONATOR_ROLE,
                    "member": OPERATOR,
                    "max_duration_seconds": 7200,
                }
            ],
            "pubsub_topic_publishers": pubsub_topic_publishers or {},
            "expected_triggers": {
                "policy-check-schedule": {
                    "service_account": f"projects/p/serviceAccounts/{cls.CHECKER_SA}",
                    "approval_required": False,
                    "pubsub_topic": "projects/p/topics/policy-check-schedule",
                    "filter": None,
                    "substitutions": {"_INFRA_BUILD_ID": "", "_COMMIT_SHA": ""},
                    "self_expected_arg_index": 5,
                    "build": {
                        "timeout": "900s",
                        "tags": ["policy-check", "scheduled"],
                        "options": {
                            "logging": "CLOUD_LOGGING_ONLY",
                            "substitutionOption": "ALLOW_LOOSE",
                        },
                        "steps": [
                            {
                                "id": "policy-check",
                                "name": "gcr.io/google.com/cloudsdktool/google-cloud-cli:596.0.1-slim",
                                "entrypoint": "bash",
                                "env": [
                                    "INFRA_BUILD_ID=$_INFRA_BUILD_ID",
                                    "CHECKED_COMMIT=$_COMMIT_SHA",
                                ],
                                "args": ["-c", "script", "policy-check", "https://u", "sha"],
                            }
                        ],
                    },
                }
            },
        }

    @classmethod
    def edge_trigger(cls, expected: dict[str, Any], **overrides: Any) -> dict[str, Any]:
        spec = expected["expected_triggers"]["policy-check-schedule"]
        step = copy.deepcopy(spec["build"]["steps"][0])
        step["args"].append(cls._encode_expected(expected))
        trigger: dict[str, Any] = {
            "name": "policy-check-schedule",
            "location": "europe-west2",
            "serviceAccount": spec["service_account"],
            "approvalConfig": {"approvalRequired": spec["approval_required"]},
            "pubsubConfig": {"topic": spec["pubsub_topic"]},
            "substitutions": dict(spec["substitutions"]),
            "build": {
                "timeout": spec["build"]["timeout"],
                "tags": list(spec["build"]["tags"]),
                "options": dict(spec["build"]["options"]),
                "steps": [step],
            },
        }
        trigger.update(overrides)
        return trigger

    @classmethod
    def edge_service_config(cls, *, invoker_iam_disabled: bool = False) -> dict[str, Any]:
        return {
            "ingress": "INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER",
            "defaultUriDisabled": True,
            "invokerIamDisabled": invoker_iam_disabled,
            "template": {
                "containers": [
                    {
                        "name": "app",
                        "env": [{"name": "ROADMAPS_ALLOWED_HOSTS", "value": "editor.example"}],
                    }
                ]
            },
        }

    @classmethod
    def edge_observed(cls, expected: dict[str, Any]) -> dict[str, Any]:
        app_deployed = expected["app_deployed"]
        iap_backends = set(expected["iap_backends"])
        mode = expected.get("non_iap_invocation_mode")
        non_iap_invokers = expected.get("non_iap_invokers", {})

        policies: dict[str, Any] = {
            "project": {
                "bindings": [
                    binding("roles/run.admin", f"serviceAccount:{cls.APPLY_SA}"),
                    binding("roles/iap.viewer", f"serviceAccount:{cls.CHECKER_SA}"),
                    *(
                        [
                            binding(
                                "roles/cloudsql.instanceUser",
                                f"serviceAccount:{cls.EDITOR_SA}",
                                f"serviceAccount:{cls.PUBLIC_SA}",
                            )
                        ]
                        if app_deployed
                        else []
                    ),
                ]
            },
            "iap_web": {"bindings": []},
            "iap_web_compute": {"bindings": []},
            f"service_account:{cls.APPLY_SA}": {"bindings": []},
            f"service_account:{cls.CHECKER_SA}": {"bindings": []},
            f"service_account:{cls.EDITOR_SA}": {
                "bindings": [
                    binding("roles/iam.serviceAccountUser", f"serviceAccount:{cls.APPLY_SA}")
                ]
            },
            f"service_account:{cls.PUBLIC_SA}": {
                "bindings": [
                    binding("roles/iam.serviceAccountUser", f"serviceAccount:{cls.APPLY_SA}")
                ]
            },
        }
        for topic, publishers in expected.get("pubsub_topic_publishers", {}).items():
            policies[f"pubsub_topic:{topic}"] = {
                "bindings": [binding("roles/pubsub.publisher", *publishers)] if publishers else []
            }

        iap_settings: dict[str, Any] = {
            "project": {"accessSettings": {"corsSettings": {"allowHttpOptions": False}}},
            "iap_web": {},
            "iap_web_compute": {},
        }
        service_configs: dict[str, Any] = {}
        backends: list[dict[str, Any]] = []
        if app_deployed:
            for backend, service in (("editor", "roadmaps"), ("public-read", "roadmaps-public")):
                in_iap = backend in iap_backends
                policies[f"iap_backend:{backend}"] = {
                    "bindings": [
                        binding("roles/iap.httpsResourceAccessor", "domain:wales.nhs.uk", DEVELOPER)
                    ]
                    if in_iap
                    else []
                }
                if in_iap:
                    policies[f"run_service:{service}"] = {
                        "bindings": [binding("roles/run.invoker", IAP_AGENT)]
                    }
                    service_configs[service] = cls.edge_service_config(invoker_iam_disabled=False)
                elif mode == "invoker_iam_disabled":
                    policies[f"run_service:{service}"] = {"bindings": []}
                    service_configs[service] = cls.edge_service_config(invoker_iam_disabled=True)
                else:
                    policies[f"run_service:{service}"] = {
                        "bindings": [
                            binding("roles/run.invoker", *non_iap_invokers.get(service, []))
                        ]
                    }
                    service_configs[service] = cls.edge_service_config(invoker_iam_disabled=False)
                iap_settings[f"iap_backend:{backend}"] = {}
                backends.append(
                    {
                        "name": backend,
                        "scope": "global",
                        "securityPolicy": f"https://www.googleapis.com/compute/v1/projects/p/global/securityPolicies/{backend}",
                        "enableCDN": (backend == "public-read" and not in_iap),
                        "iap": {"enabled": in_iap},
                    }
                )
            policies["iap_backend:deny"] = {"bindings": []}
            iap_settings["iap_backend:deny"] = {}
            backends.append(
                {
                    "name": "deny",
                    "scope": "global",
                    "securityPolicy": "https://www.googleapis.com/compute/v1/projects/p/global/securityPolicies/deny",
                    "enableCDN": False,
                    "iap": {"enabled": False},
                }
            )

        role_permissions: dict[str, list[str] | None] = {
            **ROLE_PERMISSIONS,
            "roles/iap.viewer": sorted(EXPECTED_IAP_VIEWER_PERMISSIONS),
            "roles/cloudsql.instanceUser": ["cloudsql.instances.login"],
            "roles/pubsub.publisher": ["pubsub.topics.publish"],
            cls.IMPERSONATOR_ROLE: ["iam.serviceAccounts.getAccessToken"],
            cls.CLOUD_SQL_CUSTOM_ROLE: ["cloudsql.instances.get", "cloudsql.instances.update"],
        }
        return {
            "org_policies": {
                "iam.managed.disableServiceAccountKeyCreation": org_rule(enforce=True),
                "gcp.resourceLocations": org_rule(
                    values={"allowedValues": ["in:europe-west2-locations"]}
                ),
                "run.allowedIngress": org_rule(
                    values={"allowedValues": ["internal-and-cloud-load-balancing"]}
                ),
            },
            "policies": policies,
            "role_permissions": role_permissions,
            "service_configs": service_configs,
            "iap_settings": iap_settings,
            "iap_members": ["domain:wales.nhs.uk", DEVELOPER] if iap_backends else [],
            "waived_org_policies": [],
            "triggers": [cls.edge_trigger(expected)],
            "services": [{"name": s, "location": "europe-west2"} for s in expected["services"]],
            "jobs": [{"name": j, "location": "europe-west2"} for j in expected["jobs"]],
            "backends": backends,
            "url_map": {
                "defaultService": "https://www.googleapis.com/compute/v1/projects/p/global/backendServices/deny"
            }
            if app_deployed
            else None,
            "service_account_keys": {sa: [] for sa in expected["service_accounts"]},
        }

    def test_app_deployed_false_passes_and_refuses_unexpected_resources(self) -> None:
        expected = self.edge_expected(app_deployed=False)
        state = self.edge_observed(expected)
        self.assertEqual(evaluate(state, expected, now=self.NOW), [])

        for case, mutate, snippet in (
            (
                "unexpected Cloud Run service",
                lambda s: s["services"].append({"name": "rogue", "location": "europe-west2"}),
                "Cloud Run service rogue",
            ),
            (
                "unexpected Cloud Run job",
                lambda s: s["jobs"].append({"name": "rogue-job", "location": "europe-west2"}),
                "Cloud Run job rogue-job",
            ),
            (
                "unexpected backend service",
                lambda s: s["backends"].append({"name": "editor", "scope": "global"}),
                "Compute backend service editor",
            ),
            (
                "unexpected Cloud Build trigger",
                lambda s: s["triggers"].append({"name": "rogue", "location": "europe-west2"}),
                "trigger rogue in europe-west2",
            ),
        ):
            with self.subTest(case=case):
                bad = self.edge_observed(expected)
                mutate(bad)
                violations = evaluate(bad, expected, now=self.NOW)
                self.assertEqual(len(violations), 1, violations)
                self.assertIn(snippet, violations[0])

    def test_zero_waived_org_policies_and_ingress_constraint_enforced(self) -> None:
        expected = self.edge_expected(app_deployed=False)
        waived = copy.deepcopy(expected)
        waived["waived_org_policies"] = ["gcp.resourceLocations"]
        self.assertEqual(
            evaluate(self.edge_observed(expected), waived, now=self.NOW),
            ["non-dev environments waive zero organisation policies"],
        )

        bad_ingress = self.edge_observed(expected)
        bad_ingress["org_policies"]["run.allowedIngress"] = org_rule(
            values={"allowedValues": ["all"]}
        )
        violations = evaluate(bad_ingress, expected, now=self.NOW)
        self.assertEqual(len(violations), 1, violations)
        self.assertIn("run.allowedIngress", violations[0])

    def test_roles_iap_viewer_exact_permission_set_is_asserted(self) -> None:
        expected = self.edge_expected(app_deployed=False)
        for case, perms, snippet in (
            (
                "added permission",
                [*EXPECTED_IAP_VIEWER_PERMISSIONS, "iap.projects.updateSettings"],
                "added=iap.projects.updateSettings",
            ),
            (
                "removed permission",
                sorted(EXPECTED_IAP_VIEWER_PERMISSIONS - {"iap.projects.getSettings"}),
                "removed=iap.projects.getSettings",
            ),
            (
                "unreadable role",
                None,
                "cannot read the permissions of pinned role roles/iap.viewer",
            ),
        ):
            with self.subTest(case=case):
                state = self.edge_observed(expected)
                state["role_permissions"]["roles/iap.viewer"] = perms
                violations = evaluate(state, expected, now=self.NOW)
                self.assertTrue(any(snippet in v for v in violations), violations)
                if perms is not None:
                    self.assertEqual(len(violations), 1, violations)

        # A payload attempting to override roles/iap.viewer cannot weaken the hardcoded set.
        override_exp = copy.deepcopy(expected)
        override_exp["pinned_role_permissions"]["roles/iap.viewer"] = ["iap.projects.getSettings"]
        override_obs = self.edge_observed(override_exp)
        override_obs["role_permissions"]["roles/iap.viewer"] = ["iap.projects.getSettings"]
        violations = evaluate(override_obs, override_exp, now=self.NOW)
        self.assertEqual(len(violations), 1, violations)
        self.assertIn("pinned role roles/iap.viewer permissions changed", violations[0])

        # Widening a pinned bootstrap custom role (such as adding restoreBackup) fails closed.
        widened = self.edge_observed(expected)
        widened["role_permissions"][self.CLOUD_SQL_CUSTOM_ROLE] = [
            "cloudsql.instances.get",
            "cloudsql.instances.update",
            "cloudsql.instances.restoreBackup",
        ]
        violations = evaluate(widened, expected, now=self.NOW)
        self.assertEqual(len(violations), 1, violations)
        self.assertIn("added=cloudsql.instances.restoreBackup", violations[0])

    def test_per_backend_iap_modes_and_refusals(self) -> None:
        # Both backends behind IAP, staged single-backend IAP, Path A (invoker_iam_disabled),
        # and Path B (iam_invokers) all pass cleanly.
        for case, kwargs in (
            ("both IAP", {"iap_backends": ["editor", "public-read"]}),
            (
                "staged editor-only IAP",
                {"iap_backends": ["editor"], "non_iap_invocation_mode": "invoker_iam_disabled"},
            ),
            (
                "Path A invoker_iam_disabled",
                {"iap_backends": [], "non_iap_invocation_mode": "invoker_iam_disabled"},
            ),
            (
                "Path B iam_invokers",
                {
                    "iap_backends": [],
                    "non_iap_invocation_mode": "iam_invokers",
                    "non_iap_invokers": {
                        "roadmaps": ["serviceAccount:lb-invoker@p.iam.gserviceaccount.com"],
                        "roadmaps-public": ["serviceAccount:lb-invoker@p.iam.gserviceaccount.com"],
                    },
                },
            ),
        ):
            with self.subTest(passes=case):
                exp = self.edge_expected(app_deployed=True, **kwargs)
                self.assertEqual(evaluate(self.edge_observed(exp), exp, now=self.NOW), [])

        # Refusals on IAP backends, deny backend, Cloud Armor, URL map and Cloud Run service.
        base_exp = self.edge_expected(app_deployed=True, iap_backends=["editor", "public-read"])

        def mutated(fn: Any) -> dict[str, Any]:
            st = self.edge_observed(base_exp)
            fn(st)
            return st

        cases = {
            "deny backend has IAP on": (
                mutated(lambda s: s["backends"][2]["iap"].update(enabled=True)),
                "the deny backend has IAP enabled",
            ),
            "URL map default is not deny": (
                mutated(
                    lambda s: s["url_map"].update(
                        defaultService="https://www.googleapis.com/compute/v1/projects/p/global/backendServices/editor"
                    )
                ),
                "the URL map edge does not route defaultService to deny",
            ),
            "URL map default points to another project's deny backend": (
                mutated(
                    lambda s: s["url_map"].update(
                        defaultService="https://www.googleapis.com/compute/v1/projects/other-proj/global/backendServices/deny"
                    )
                ),
                "the URL map edge does not route defaultService to deny",
            ),
            "missing Cloud Armor on deny": (
                mutated(lambda s: s["backends"][2].update(securityPolicy="")),
                "the backend deny does not attach Cloud Armor policy deny",
            ),
            "cross-project Cloud Armor policy on editor": (
                mutated(
                    lambda s: s["backends"][0].update(
                        securityPolicy="https://www.googleapis.com/compute/v1/projects/other-proj/global/securityPolicies/editor"
                    )
                ),
                "the backend editor does not attach Cloud Armor policy editor",
            ),
            "custom oauth2ClientId on IAP backend": (
                mutated(lambda s: s["backends"][0]["iap"].update(oauth2ClientId="custom-client")),
                "custom oauth2ClientId",
            ),
            "Cloud CDN enabled on IAP backend": (
                mutated(lambda s: s["backends"][1].update(enableCDN=True)),
                "Cloud CDN enabled while IAP is on",
            ),
            "gcipSettings set on backend IAP settings": (
                mutated(
                    lambda s: s["iap_settings"]["iap_backend:editor"].update(
                        accessSettings={"gcipSettings": {"tenantIds": ["t1"]}}
                    )
                ),
                "IAP's settings at iap_backend:editor set unexpected accessSettings field(s): gcipSettings",
            ),
            "oauthSettings.programmaticClients set on IAP settings": (
                mutated(
                    lambda s: s["iap_settings"]["iap_backend:editor"].update(
                        accessSettings={
                            "oauthSettings": {"programmaticClients": ["attacker-client"]}
                        }
                    )
                ),
                "IAP's settings at iap_backend:editor set unexpected accessSettings field(s): oauthSettings",
            ),
            "applicationSettings (cookieDomain/accessDeniedPageSettings/csmSettings) set on IAP settings": (
                mutated(
                    lambda s: s["iap_settings"]["iap_web_compute"].update(
                        applicationSettings={
                            "cookieDomain": "evil.example",
                            "accessDeniedPageSettings": {
                                "accessDeniedPageUri": "https://evil.example"
                            },
                            "csmSettings": {"rctokenAud": "aud"},
                        }
                    )
                ),
                "IAP's settings at iap_web_compute set unexpected field(s): applicationSettings",
            ),
            "sidecar container on pre-prod service": (
                mutated(
                    lambda s: s["service_configs"]["roadmaps"]["template"]["containers"].append(
                        {"name": "sidecar", "env": []}
                    )
                ),
                "runs 2 containers, expected 1",
            ),
            "ROADMAPS_ENV=dev on pre-prod service": (
                mutated(
                    lambda s: s["service_configs"]["roadmaps"]["template"]["containers"][0][
                        "env"
                    ].append({"name": "ROADMAPS_ENV", "value": "dev"})
                ),
                "sets ROADMAPS_ENV to an unexpected value",
            ),
            "ROADMAPS_LOCAL_MOCK_OIDC_URL on pre-prod service": (
                mutated(
                    lambda s: s["service_configs"]["roadmaps"]["template"]["containers"][0][
                        "env"
                    ].append({"name": "ROADMAPS_LOCAL_MOCK_OIDC_URL", "value": "http://127.0.0.1"})
                ),
                "sets ROADMAPS_LOCAL_MOCK_OIDC_URL",
            ),
            "wrong ingress on pre-prod service": (
                mutated(
                    lambda s: s["service_configs"]["roadmaps"].update(ingress="INGRESS_TRAFFIC_ALL")
                ),
                "ingress is not INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER",
            ),
            "default_uri_disabled false on pre-prod service": (
                mutated(
                    lambda s: s["service_configs"]["roadmaps"].update(defaultUriDisabled=False)
                ),
                "does not disable default_uri_disabled",
            ),
            "unexpected accessor at iap_web_compute": (
                mutated(
                    lambda s: s["policies"]["iap_web_compute"]["bindings"].append(
                        binding("roles/iap.httpsResourceAccessor", "user:outsider@wales.nhs.uk")
                    )
                ),
                "iap_web_compute grants roles/iap.httpsResourceAccessor",
            ),
        }
        for case, (st, snippet) in cases.items():
            with self.subTest(refuses=case):
                violations = evaluate(st, base_exp, now=self.NOW)
                self.assertEqual(len(violations), 1, violations)
                self.assertIn(snippet, violations[0])

        # Missing non_iap_invocation_mode fails closed (never assumes invoker_iam_disabled = true).
        no_mode_exp = self.edge_expected(
            app_deployed=True, iap_backends=[], non_iap_invocation_mode=None
        )
        violations = evaluate(self.edge_observed(no_mode_exp), no_mode_exp, now=self.NOW)
        self.assertTrue(
            any("missing or unknown non_iap_invocation_mode" in v for v in violations), violations
        )

    def test_watched_iam_cloudsql_exfiltration_and_bounded_impersonation(self) -> None:
        expected = self.edge_expected(app_deployed=False)

        # Valid <= 2h total-window conditional impersonation binding passes.
        valid_impersonation = self.edge_observed(expected)
        valid_impersonation["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
            {
                "role": self.IMPERSONATOR_ROLE,
                "members": [OPERATOR],
                "condition": {
                    "title": "apply-session",
                    "expression": (
                        'request.time >= timestamp("2026-12-31T12:00:00Z") && '
                        'request.time < timestamp("2026-12-31T14:00:00Z")'
                    ),
                },
            }
        )
        self.assertEqual(evaluate(valid_impersonation, expected, now=self.NOW), [])

        # Monitoring notification service agent with its exact Google role passes.
        notif_agent = self.edge_observed(expected)
        notif_agent["role_permissions"]["roles/monitoring.notificationServiceAgent"] = [
            "run.routes.invoke"
        ]
        notif_agent["policies"]["project"]["bindings"].append(
            binding(
                "roles/monitoring.notificationServiceAgent",
                f"serviceAccount:service-{PN}@gcp-sa-monitoring-notification.iam.gserviceaccount.com",
            )
        )
        self.assertEqual(evaluate(notif_agent, expected, now=self.NOW), [])

        # Project-level impersonation or signing is refused even if listed in operator_bindings.
        for role_name, perms in (
            (self.IMPERSONATOR_ROLE, ["iam.serviceAccounts.getAccessToken"]),
            ("projects/p/roles/signer", ["iam.serviceAccounts.signJwt"]),
        ):
            with self.subTest(project_forbidden=role_name):
                proj_imp_exp = copy.deepcopy(expected)
                proj_imp_exp["allowed"]["project"].append({"role": role_name, "member": OPERATOR})
                proj_imp_obs = self.edge_observed(proj_imp_exp)
                proj_imp_obs["role_permissions"][role_name] = perms
                proj_imp_obs["policies"]["project"]["bindings"].append(binding(role_name, OPERATOR))
                proj_imp_violations = evaluate(proj_imp_obs, proj_imp_exp, now=self.NOW)
                self.assertEqual(len(proj_imp_violations), 1, proj_imp_violations)
                self.assertIn("forbidden at project level", proj_imp_violations[0])

        # Refusals: permanent, 1-sided expiry without start, >2h total window inspected
        # shortly before expiry, expired, weakened condition (|| true), wrong member,
        # widened impersonation role, getOpenIdToken, Cloud SQL exfiltration, mismatched
        # service-agent role, custom .serviceAgent role on cloudservices, project-wide
        # run.invoker on a Google service agent, and undeclared admin role on infra-apply.
        refusal_cases: dict[str, tuple[Any, str]] = {
            "permanent impersonation": (
                lambda s: s["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
                    binding(self.IMPERSONATOR_ROLE, OPERATOR)
                ),
                "without a valid strict request.time >= timestamp(...) && request.time < timestamp(...)",
            ),
            "one-sided expiry without start time": (
                lambda s: s["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
                    {
                        "role": self.IMPERSONATOR_ROLE,
                        "members": [OPERATOR],
                        "condition": {
                            "title": "one-sided",
                            "expression": 'request.time < timestamp("2026-12-31T13:00:00Z")',
                        },
                    }
                ),
                "without a valid strict",
            ),
            "3-hour total window inspected 1 hour before expiry": (
                lambda s: s["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
                    {
                        "role": self.IMPERSONATOR_ROLE,
                        "members": [OPERATOR],
                        "condition": {
                            "title": "overlong",
                            "expression": (
                                'request.time >= timestamp("2026-12-31T10:00:00Z") && '
                                'request.time < timestamp("2026-12-31T13:00:00Z")'
                            ),
                        },
                    }
                ),
                "window duration exceeding 7200s",
            ),
            "expired impersonation": (
                lambda s: s["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
                    {
                        "role": self.IMPERSONATOR_ROLE,
                        "members": [OPERATOR],
                        "condition": {
                            "title": "expired",
                            "expression": (
                                'request.time >= timestamp("2026-12-31T10:00:00Z") && '
                                'request.time < timestamp("2026-12-31T11:59:59Z")'
                            ),
                        },
                    }
                ),
                "expired temporary impersonation binding",
            ),
            "weakened condition with || true": (
                lambda s: s["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
                    {
                        "role": self.IMPERSONATOR_ROLE,
                        "members": [OPERATOR],
                        "condition": {
                            "title": "bypass",
                            "expression": (
                                'request.time >= timestamp("2026-12-31T12:00:00Z") && '
                                'request.time < timestamp("2026-12-31T13:00:00Z") || true'
                            ),
                        },
                    }
                ),
                "without a valid strict",
            ),
            "undeclared member impersonating": (
                lambda s: s["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
                    {
                        "role": self.IMPERSONATOR_ROLE,
                        "members": ["user:outsider@wales.nhs.uk"],
                        "condition": {
                            "title": "rogue",
                            "expression": (
                                'request.time >= timestamp("2026-12-31T12:00:00Z") && '
                                'request.time < timestamp("2026-12-31T13:00:00Z")'
                            ),
                        },
                    }
                ),
                "which bootstrap does not declare",
            ),
            "impersonation role widened with signJwt": (
                lambda s: (
                    s["role_permissions"].update(
                        {
                            self.IMPERSONATOR_ROLE: [
                                "iam.serviceAccounts.getAccessToken",
                                "iam.serviceAccounts.signJwt",
                            ]
                        }
                    ),
                    s["policies"][f"service_account:{self.APPLY_SA}"]["bindings"].append(
                        {
                            "role": self.IMPERSONATOR_ROLE,
                            "members": [OPERATOR],
                            "condition": {
                                "title": "widened",
                                "expression": (
                                    'request.time >= timestamp("2026-12-31T12:00:00Z") && '
                                    'request.time < timestamp("2026-12-31T13:00:00Z")'
                                ),
                            },
                        }
                    ),
                ),
                "does not hold iam.serviceAccounts.getAccessToken alone",
            ),
            "getOpenIdToken on service account": (
                lambda s: (
                    s["role_permissions"].update(
                        {"projects/p/roles/oid": ["iam.serviceAccounts.getOpenIdToken"]}
                    ),
                    s["policies"][f"service_account:{self.EDITOR_SA}"]["bindings"].append(
                        binding("projects/p/roles/oid", "user:outsider@wales.nhs.uk")
                    ),
                ),
                "projects/p/roles/oid",
            ),
            "Cloud SQL backup-exfiltration permission": (
                lambda s: (
                    s["role_permissions"].update(
                        {"projects/p/roles/sqlExfil": ["cloudsql.instances.export"]}
                    ),
                    s["policies"]["project"]["bindings"].append(
                        binding("projects/p/roles/sqlExfil", "user:outsider@wales.nhs.uk")
                    ),
                ),
                "projects/p/roles/sqlExfil",
            ),
            "project-wide run.invoker granted to Google Pub/Sub service agent": (
                lambda s: s["policies"]["project"]["bindings"].append(
                    binding(
                        "roles/run.invoker",
                        f"serviceAccount:service-{PN}@gcp-sa-pubsub.iam.gserviceaccount.com",
                    )
                ),
                "project grants roles/run.invoker",
            ),
            "mismatched service-agent role (cloudbuild.serviceAgent on Pub/Sub agent)": (
                lambda s: s["policies"]["project"]["bindings"].append(
                    binding(
                        "roles/cloudbuild.serviceAgent",
                        f"serviceAccount:service-{PN}@gcp-sa-pubsub.iam.gserviceaccount.com",
                    )
                ),
                "project grants roles/cloudbuild.serviceAgent",
            ),
            "custom .serviceAgent role on cloudservices agent": (
                lambda s: (
                    s["role_permissions"].update(
                        {"projects/p/roles/evil.serviceAgent": ["iam.serviceAccounts.actAs"]}
                    ),
                    s["policies"]["project"]["bindings"].append(
                        binding(
                            "projects/p/roles/evil.serviceAgent",
                            f"serviceAccount:{PN}@cloudservices.gserviceaccount.com",
                        )
                    ),
                ),
                "project grants projects/p/roles/evil.serviceAgent",
            ),
            "undeclared projectIamAdmin on infra-apply": (
                lambda s: (
                    s["role_permissions"].update(
                        {
                            "roles/resourcemanager.projectIamAdmin": [
                                "resourcemanager.projects.setIamPolicy"
                            ]
                        }
                    ),
                    s["policies"]["project"]["bindings"].append(
                        binding(
                            "roles/resourcemanager.projectIamAdmin",
                            f"serviceAccount:{self.APPLY_SA}",
                        )
                    ),
                ),
                "project grants roles/resourcemanager.projectIamAdmin",
            ),
        }
        for case, (mutate, snippet) in refusal_cases.items():
            with self.subTest(case=case):
                state = self.edge_observed(expected)
                mutate(state)
                violations = evaluate(state, expected, now=self.NOW)
                self.assertEqual(len(violations), 1, violations)
                self.assertIn(snippet, violations[0])

    def test_full_trigger_definition_diffing_and_pubsub_publishers(self) -> None:
        expected = self.edge_expected(
            app_deployed=False,
            pubsub_topic_publishers={
                "promote-check-start": [OPERATOR],
                "promote-deploy-wake": [f"serviceAccount:{self.CHECKER_SA}"],
            },
        )
        # Add an approval-required promotion trigger to prove approvalRequired diffing.
        expected["expected_triggers"]["promote-deploy"] = {
            "service_account": f"projects/p/serviceAccounts/{self.APPLY_SA}",
            "approval_required": True,
            "pubsub_topic": "projects/p/topics/promote-deploy-wake",
            "filter": None,
            "substitutions": {},
            "build": {
                "timeout": "600s",
                "tags": ["promote-deploy"],
                "options": {"logging": "CLOUD_LOGGING_ONLY"},
                "steps": [
                    {
                        "id": "deploy",
                        "name": "gcr.io/google.com/cloudsdktool/google-cloud-cli:596.0.1-slim",
                        "entrypoint": "bash",
                        "env": [],
                        "args": ["-c", "echo deploy"],
                    }
                ],
            },
        }
        promote_trigger = {
            "name": "promote-deploy",
            "location": "europe-west2",
            "serviceAccount": f"projects/p/serviceAccounts/{self.APPLY_SA}",
            "approvalConfig": {"approvalRequired": True},
            "pubsubConfig": {"topic": "projects/p/topics/promote-deploy-wake"},
            "substitutions": {},
            "build": copy.deepcopy(expected["expected_triggers"]["promote-deploy"]["build"]),
        }
        clean = self.edge_observed(expected)
        clean["triggers"].append(copy.deepcopy(promote_trigger))
        self.assertEqual(evaluate(clean, expected, now=self.NOW), [])

        # Tampering with approvalRequired, embedded expected payload, or Pub/Sub publishers fails.
        for case, mutate, snippet in (
            (
                "approvalRequired disabled on promote-deploy",
                lambda s: s["triggers"][1]["approvalConfig"].update(approvalRequired=False),
                "trigger promote-deploy approvalRequired is False, expected True",
            ),
            (
                "tampered embedded expected payload",
                lambda s: s["triggers"][0]["build"]["steps"][0]["args"].__setitem__(
                    5, self._encode_expected({"tampered": True})
                ),
                "embedded expected payload does not match bootstrap",
            ),
            (
                "trigger switched to repo filename",
                lambda s: s["triggers"][1].update(filename="evil.yaml"),
                "sets unexpected field(s): filename",
            ),
            (
                "step allowFailure enabled",
                lambda s: s["triggers"][1]["build"]["steps"][0].update(allowFailure=True),
                "sets unexpected field(s): allowFailure",
            ),
            (
                "step allowExitCodes added",
                lambda s: s["triggers"][1]["build"]["steps"][0].update(allowExitCodes=[1]),
                "sets unexpected field(s): allowExitCodes",
            ),
            (
                "step secretEnv, volumes, dir, waitFor or timeout added",
                lambda s: s["triggers"][1]["build"]["steps"][0].update(
                    secretEnv=["S"],
                    volumes=[{"name": "v"}],
                    dir="/tmp",
                    waitFor=["-"],
                    timeout="10s",
                ),
                "sets unexpected field(s): dir, secretEnv, timeout, volumes, waitFor",
            ),
            (
                "build availableSecrets, images, source, artifacts, logsBucket or substitutions added",
                lambda s: s["triggers"][1]["build"].update(
                    availableSecrets={"secretManager": []},
                    images=["img"],
                    source={"repoSource": {}},
                    artifacts={"objects": {}},
                    logsBucket="gs://b",
                    substitutions={"_X": "1"},
                ),
                "build sets unexpected field(s): artifacts, availableSecrets, images, logsBucket, source, substitutions",
            ),
            (
                "extra publisher on promote-check-start",
                lambda s: s["policies"]["pubsub_topic:promote-check-start"]["bindings"][0][
                    "members"
                ].append("user:outsider@wales.nhs.uk"),
                "unexpected member user:outsider@wales.nhs.uk",
            ),
            (
                "missing publisher on promote-deploy-wake",
                lambda s: s["policies"]["pubsub_topic:promote-deploy-wake"]["bindings"].clear(),
                "missing declared roles/pubsub.publisher",
            ),
            (
                "inherited project-level pubsub.publisher bypasses topic publisher list",
                lambda s: (
                    s["role_permissions"].update(
                        {"roles/pubsub.publisher": ["pubsub.topics.publish"]}
                    ),
                    s["policies"]["project"]["bindings"].append(
                        binding("roles/pubsub.publisher", "user:outsider@wales.nhs.uk")
                    ),
                ),
                "project grants pubsub.topics.publish via roles/pubsub.publisher to user:outsider@wales.nhs.uk",
            ),
        ):
            with self.subTest(case=case):
                bad = copy.deepcopy(clean)
                mutate(bad)
                violations = evaluate(bad, expected, now=self.NOW)
                self.assertEqual(len(violations), 1, violations)
                self.assertIn(snippet, violations[0])

    def test_edge_gather_reads_jobs_backends_url_map_pubsub_and_iap_viewer(self) -> None:
        expected = self.edge_expected(
            app_deployed=True,
            iap_backends=["editor", "public-read"],
            pubsub_topic_publishers={"promote-check-start": [OPERATOR]},
        )
        fetch = StubFetch(
            {
                "/serviceAccounts?pageSize=100": {
                    "accounts": [{"email": sa} for sa in expected["service_accounts"]]
                },
                "/keys?keyTypes=USER_MANAGED": {"keys": []},
                "/locations?pageSize=": {"locations": [{"locationId": "europe-west2"}]},
                "/triggers?pageSize=": {"triggers": []},
                "/namespaces/p/services?limit=500": {
                    "items": [
                        knative("roadmaps", "europe-west2"),
                        knative("roadmaps-public", "europe-west2"),
                    ]
                },
                "/locations/europe-west2/jobs?pageSize=200": {
                    "jobs": [{"name": "projects/p/locations/europe-west2/jobs/api-migrate"}]
                },
                "/aggregated/backendServices": {
                    "items": {
                        "global": {"backendServices": [{"name": "editor"}]},
                        "regions/europe-west2": {"warning": {"code": "NO_RESULTS_ON_PAGE"}},
                    }
                },
                "pre-prod.tfvars.json": {
                    "temporary_iap_members": ["domain:wales.nhs.uk", DEVELOPER]
                },
                "/v1/roles/iap.viewer": {
                    "includedPermissions": sorted(EXPECTED_IAP_VIEWER_PERMISSIONS)
                },
            },
            echo=True,
        )
        gathered = gather(fetch, expected)
        self.assertEqual(gathered["jobs"], [{"location": "europe-west2", "name": "api-migrate"}])
        self.assertEqual(gathered["backends"], [{"name": "editor", "scope": "global"}])
        self.assertEqual(gathered["iap_members"], ["domain:wales.nhs.uk", DEVELOPER])
        self.assertTrue(gathered["url_map"]["url"].endswith("/global/urlMaps/edge"))
        pubsub_policy = gathered["policies"]["pubsub_topic:promote-check-start"]
        self.assertEqual((pubsub_policy["method"], pubsub_policy["body"]), ("GET", None))
        self.assertTrue(
            pubsub_policy["url"].endswith(
                "/topics/promote-check-start:getIamPolicy?options.requestedPolicyVersion=3"
            )
        )
        sa_policy = gathered["policies"][f"service_account:{self.APPLY_SA}"]
        self.assertEqual((sa_policy["method"], sa_policy["body"]), ("POST", None))
        self.assertTrue(
            sa_policy["url"].endswith(
                f"/serviceAccounts/{self.APPLY_SA}:getIamPolicy?options.requestedPolicyVersion=3"
            )
        )
        self.assertIn("iap_backend:deny", gathered["iap_settings"])
        self.assertEqual(
            gathered["role_permissions"]["roles/iap.viewer"],
            sorted(EXPECTED_IAP_VIEWER_PERMISSIONS),
        )


if __name__ == "__main__":
    unittest.main()
