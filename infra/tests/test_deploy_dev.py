"""deploy-dev's choices (STY-119 D18, D21, D27, D28): which commit it deploys, when it
refuses, the update it runs, the post-deploy check through IAP, and how failures report
their reason (DEF-051)."""

from __future__ import annotations

import contextlib
import email.message
import http.client
import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any
from unittest import mock

import support  # puts the scripts on the path
from support import FakeResponse, make_http_error

import deploy_dev
from deploy_dev import (
    BLOCKED,
    Conflict,
    Context,
    Deployed,
    DeployState,
    Failed,
    HttpFailed,
    NotReady,
    Refused,
    RolloutFailed,
    UpdateOutcomeUnknown,
    check_triggers,
    choose,
    deploy,
    deployed,
    gate,
    git_is_ancestor,
    http_request,
    load_containers,
    load_pinned_key,
    load_pipeline,
    read_builds,
    sign_jwt,
    smoke,
    update_service,
    updated_service,
    verify_images,
    wanted_images,
)
from provenance import PinnedKey

CONTAINERS = load_containers()
PIPELINE = load_pipeline()
OLD, NEW, NEWER = "a" * 40, "b" * 40, "c" * 40
PROD = "europe-west2-docker.pkg.dev/p/roadmaps/roadmaps"
TOOLS = "europe-west2-docker.pkg.dev/p/roadmaps-dev-tools/roadmaps-dev-tools"
ACCOUNTS = {
    "infra-apply": "dev-infra-apply",
    "build-prod": "dev-prod-builder",
    "build-dev-tools": "dev-tools-builder",
    "policy-check": "dev-policy-checker",
    "policy-check-schedule": "dev-policy-checker",
}


def sa(account: str) -> str:
    return f"projects/p/serviceAccounts/{account}@p.iam.gserviceaccount.com"


TRIGGERS = {
    name: {
        "id": f"t-{name}",
        "serviceAccount": sa(account),
        **({"filename": f"infra/cloudbuild/{name}.yaml"} if not name.startswith("policy") else {}),
    }
    for name, account in ACCOUNTS.items()
}
CONTEXT = Context("p", "123", "europe-west2", TRIGGERS, PIPELINE)


def run(
    name: str, commit: str, created: str, status: str = "SUCCESS", **extra: Any
) -> dict[str, Any]:
    build: dict[str, Any] = {
        "id": f"{name}-{commit[:1]}-{created}",
        "buildTriggerId": f"t-{name}",
        "serviceAccount": sa(ACCOUNTS[name]),
        "status": status,
        "createTime": f"2026-12-03T10:{created}:00Z",
        "substitutions": {
            "COMMIT_SHA": commit,
            "BRANCH_NAME": "main",
            "TRIGGER_BUILD_CONFIG_PATH": f"infra/cloudbuild/{name}.yaml",
        },
    }
    if name == "build-prod":
        build["results"] = {
            "images": [{"name": f"{PROD}:{commit}", "digest": f"sha256:{commit[0] * 64}"}]
        }
    if name == "build-dev-tools":
        build["results"] = {
            "images": [{"name": f"{TOOLS}:{commit}", "digest": f"sha256:{'d' * 63}{commit[0]}"}]
        }
    build.update(extra)
    return build


def policy(infra: dict[str, Any], created: str, status: str = "SUCCESS") -> dict[str, Any]:
    build = run(
        "policy-check", "", created, status, tags=["policy-check", f"infra-apply-{infra['id']}"]
    )
    build["substitutions"] = {
        "_INFRA_BUILD_ID": infra["id"],
        "_COMMIT_SHA": infra["substitutions"]["COMMIT_SHA"],
    }
    return build


def builds_for(commit: str) -> dict[str, list[dict[str, Any]]]:
    """Every build succeeded for `commit`, after OLD's."""
    infra_old, infra = run("infra-apply", OLD, "00"), run("infra-apply", commit, "10")
    return {
        "infra-apply": [infra_old, infra],
        "build-prod": [run("build-prod", OLD, "00"), run("build-prod", commit, "10")],
        "build-dev-tools": [
            run("build-dev-tools", OLD, "00"),
            run("build-dev-tools", commit, "10"),
        ],
        "policy-check": [policy(infra_old, "01"), policy(infra, "20")],
        "policy-check-schedule": [
            run("policy-check-schedule", "", "05", tags=["policy-check", "scheduled"])
        ],
    }


class ChooseTest(unittest.TestCase):
    def test_the_newest_commit_whose_every_build_passed(self) -> None:
        target = choose(builds_for(NEW), CONTEXT)
        self.assertEqual(target.commit, NEW)
        self.assertEqual(target.digests, {"prod": "b" * 64, "tools": "d" * 63 + "b"})
        self.assertEqual(
            target.builds["policy-check"]["substitutions"]["_INFRA_BUILD_ID"],
            target.builds["infra-apply"]["id"],
        )

    def test_a_commit_not_yet_ready_is_left_for_a_later_wake_up(self) -> None:
        def without(name: str) -> dict[str, list[dict[str, Any]]]:
            builds = builds_for(NEW)
            builds[name] = [b for b in builds[name] if b["substitutions"]["COMMIT_SHA"] != NEW]
            return builds

        def newest(name: str, status: str) -> dict[str, list[dict[str, Any]]]:
            builds = builds_for(NEW)
            builds[name][-1]["status"] = status
            return builds

        cases = {
            "build-prod never ran": {**builds_for(NEW), "build-prod": []},
            "the newest build-prod is working": newest("build-prod", "WORKING"),
            "the newest build-prod failed": newest("build-prod", "FAILURE"),
            "build-dev-tools is working": newest("build-dev-tools", "WORKING"),
            "build-dev-tools failed": newest("build-dev-tools", "FAILURE"),
            "infra-apply failed": newest("infra-apply", "FAILURE"),
            "no build-dev-tools for the commit": without("build-dev-tools"),
            "no infra-apply for the commit": without("infra-apply"),
            "policy-check is queued": newest("policy-check", "QUEUED"),
            "policy-check failed for that apply": newest("policy-check", "FAILURE"),
            "no policy-check for that apply": {
                **builds_for(NEW),
                "policy-check": builds_for(NEW)["policy-check"][:1],
            },
        }
        for case, builds in cases.items():
            with self.subTest(case=case), self.assertRaises(NotReady):
                choose(builds, CONTEXT)

    def test_a_build_that_is_not_its_triggers_own_is_refused(self) -> None:
        def changed(name: str, **change: Any) -> dict[str, list[dict[str, Any]]]:
            builds = builds_for(NEW)
            builds[name][-1].update(change)
            return builds

        def substitution(name: str, key: str, value: str) -> dict[str, list[dict[str, Any]]]:
            builds = builds_for(NEW)
            builds[name][-1]["substitutions"][key] = value
            return builds

        def run_by_sha(name: str) -> dict[str, list[dict[str, Any]]]:
            # A manual run by SHA builds no branch: Cloud Build sets no BRANCH_NAME.
            builds = builds_for(NEW)
            builds[name][-1]["substitutions"].pop("BRANCH_NAME", None)
            return builds

        cases = {
            "build-prod from another trigger": changed("build-prod", buildTriggerId="t-other"),
            "build-prod as another account": changed(
                "build-prod", serviceAccount=sa("dev-tools-builder")
            ),
            "build-prod from another config": substitution(
                "build-prod", "TRIGGER_BUILD_CONFIG_PATH", "cloudbuild.yaml"
            ),
            "build-prod off main": substitution("build-prod", "BRANCH_NAME", "feature"),
            "build-prod run by SHA": run_by_sha("build-prod"),
            "build-dev-tools as another account": changed(
                "build-dev-tools", serviceAccount=sa("dev-prod-builder")
            ),
            "infra-apply from another trigger": changed(
                "infra-apply", buildTriggerId="t-build-prod"
            ),
            "policy-check from another trigger": changed("policy-check", buildTriggerId="t-other"),
            "policy-check as another account": changed(
                "policy-check", serviceAccount=sa("dev-infra-apply")
            ),
            "policy-check tied to another apply": substitution(
                "policy-check", "_INFRA_BUILD_ID", "other"
            ),
            "build-prod published no image": changed("build-prod", results={"images": []}),
            "build-dev-tools published elsewhere": changed(
                "build-dev-tools",
                results={"images": [{"name": f"{PROD}:{NEW}", "digest": "sha256:" + "e" * 64}]},
            ),
        }
        for case, builds in cases.items():
            with self.subTest(case=case), self.assertRaises(Refused):
                choose(builds, CONTEXT)

    def test_builds_are_ordered_by_time_whatever_the_fractions_digits(self) -> None:
        builds = builds_for(NEW)
        # As strings, "…00Z" sorts after "…00.1Z", though it is the earlier.
        builds["build-prod"][0]["createTime"] = "2026-12-03T10:10:00Z"
        builds["build-prod"][1]["createTime"] = "2026-12-03T10:10:00.1Z"
        self.assertEqual(choose(builds, CONTEXT).commit, NEW)

    def test_a_failed_scheduled_policy_check_after_the_tied_one_is_refused(self) -> None:
        builds = builds_for(NEW)
        builds["policy-check-schedule"].append(
            run("policy-check-schedule", "", "30", "FAILURE", tags=["policy-check", "scheduled"])
        )
        with self.assertRaisesRegex(Refused, "the latest policy-check"):
            choose(builds, CONTEXT)

    def test_a_trigger_that_runs_as_another_account_or_config_is_refused(self) -> None:
        for name, change in (
            ("build-prod", {"serviceAccount": sa("dev-app-deployer")}),
            ("infra-apply", {"filename": "cloudbuild.yaml"}),
            ("policy-check-schedule", {"serviceAccount": sa("dev-infra-apply")}),
        ):
            with self.subTest(name=name), self.assertRaises(Refused):
                check_triggers(
                    Context(
                        "p",
                        "123",
                        "europe-west2",
                        {**TRIGGERS, name: {**TRIGGERS[name], **change}},
                        PIPELINE,
                    )
                )
        check_triggers(CONTEXT)


PLACEHOLDER = f"europe-west2-docker.pkg.dev/p/docker-hub/library/{CONTAINERS['placeholder']}"
TARGET = choose(builds_for(NEW), CONTEXT)
WANTED = wanted_images(TARGET, CONTEXT, CONTAINERS)


def on_dev(commit: str | None, images: Mapping[str, str]) -> Deployed:
    return Deployed(commit, dict(images), "etag")


def ancestry(*pairs: tuple[str, str]) -> Any:
    known = {*pairs, (OLD, "main"), (NEW, "main"), (OLD, NEW)}
    return lambda a, d: a == d or (a, d) in known


class GateTest(unittest.TestCase):
    def test_the_first_deploy_replaces_the_placeholder(self) -> None:
        current = on_dev(None, {name: PLACEHOLDER for name in WANTED})
        self.assertTrue(gate(TARGET, current, WANTED, CONTAINERS["placeholder"], ancestry()))

    def test_a_descendant_of_the_commit_dev_runs_deploys(self) -> None:
        self.assertTrue(
            gate(TARGET, on_dev(OLD, {}), WANTED, CONTAINERS["placeholder"], ancestry())
        )

    def test_the_commit_dev_runs_is_left_as_it_is(self) -> None:
        self.assertFalse(
            gate(TARGET, on_dev(NEW, WANTED), WANTED, CONTAINERS["placeholder"], ancestry())
        )

    def test_each_unsafe_deploy_is_refused(self) -> None:
        cases = {
            "an older commit than dev runs": (on_dev(NEWER, {}), ancestry((NEW, NEWER))),
            "a commit on another line": (on_dev(NEWER, {}), ancestry()),
            "a commit not on main": (on_dev(OLD, {}), lambda a, d: (a, d) == (OLD, NEW)),
            "no recorded commit and not the placeholder": (
                on_dev(None, {name: f"{PROD}@sha256:{'f' * 64}" for name in WANTED}),
                ancestry(),
            ),
            "no recorded commit and a placeholder by another digest": (
                on_dev(None, {name: PLACEHOLDER.replace("08a4", "0000") for name in WANTED}),
                ancestry(),
            ),
        }
        for case, (current, is_ancestor) in cases.items():
            with self.subTest(case=case), self.assertRaises(Refused):
                gate(TARGET, current, WANTED, CONTAINERS["placeholder"], is_ancestor)

    def test_a_target_whose_revision_never_became_ready_is_refused_not_skipped(self) -> None:
        with self.assertRaisesRegex(Refused, "never became ready"):
            gate(
                TARGET,
                Deployed(NEW, WANTED, "etag", ready=False),
                WANTED,
                CONTAINERS["placeholder"],
                ancestry(),
            )

    def test_the_service_is_read_as_its_label_images_etag_and_readiness(self) -> None:
        service = {
            "etag": "e1",
            "labels": {"roadmaps-commit": OLD},
            "template": {
                "containers": [{"name": "postgres", "image": "pg"}, {"name": "app", "image": "a"}]
            },
            "latestCreatedRevision": "r2",
            "latestReadyRevision": "r1",
        }
        self.assertEqual(
            deployed(service), Deployed(OLD, {"postgres": "pg", "app": "a"}, "e1", ready=False)
        )
        self.assertFalse(
            deployed({"template": {"containers": []}}).ready,
            "a service naming no revision is not ready",
        )


def service_running(
    commit: str | None, images: Mapping[str, str], etag: str = "e1"
) -> dict[str, Any]:
    """dev as Cloud Run v2 describes it: PostgreSQL, then the three containers deploy-dev sets."""
    return {
        "etag": etag,
        "latestCreatedRevision": "roadmaps-00001-abc",
        "latestReadyRevision": "roadmaps-00001-abc",
        "labels": {"roadmaps-commit": commit} if commit else {"managed-by": "terraform"},
        "template": {
            "revision": "roadmaps-00001-abc",
            "containers": [
                {"name": "postgres", "image": "pg", "args": ["-c", "listen_addresses=0.0.0.0"]},
                *(
                    {
                        "name": name,
                        "image": image,
                        "command": ["python", "-c", "..."],
                        "args": ["0.0.0.0", "8000"],
                        "env": [{"name": "ROADMAPS_ENV", "value": "dev"}],
                    }
                    for name, image in images.items()
                ),
            ],
        },
    }


PLACEHOLDER_SERVICE = service_running(None, {name: PLACEHOLDER for name in WANTED})


class UpdatedServiceTest(unittest.TestCase):
    def test_each_container_takes_its_verified_image_and_containers_json_command(self) -> None:
        body = updated_service(PLACEHOLDER_SERVICE, TARGET, CONTEXT, CONTAINERS)
        by_name = {c["name"]: c for c in body["template"]["containers"]}
        self.assertEqual(
            {
                name: (c["image"], c["command"], c["args"])
                for name, c in by_name.items()
                if name != "postgres"
            },
            {
                "dev-oidc": (
                    f"{TOOLS}@sha256:{'d' * 63}b",
                    ["python", "-m", "tools.dev_start"],
                    [],
                ),
                "app": (
                    f"{PROD}@sha256:{'b' * 64}",
                    ["python", "-m", "roadmaps_api.server"],
                    ["--host", "0.0.0.0", "--port", "8000"],
                ),
                "ingress": (
                    f"{TOOLS}@sha256:{'d' * 63}b",
                    ["python", "-m", "tools.dev_ingress"],
                    [],
                ),
            },
        )
        self.assertEqual(body["labels"], {"managed-by": "terraform", "roadmaps-commit": NEW})

    def test_the_update_keeps_everything_else_and_the_etag_it_was_read_with(self) -> None:
        body = updated_service(PLACEHOLDER_SERVICE, TARGET, CONTEXT, CONTAINERS)
        self.assertEqual(body["etag"], "e1")
        self.assertEqual(
            body["template"]["containers"][0], PLACEHOLDER_SERVICE["template"]["containers"][0]
        )
        self.assertEqual(
            body["template"]["containers"][2]["env"], [{"name": "ROADMAPS_ENV", "value": "dev"}]
        )
        self.assertNotIn("revision", body["template"])
        self.assertEqual(
            PLACEHOLDER_SERVICE["template"]["revision"],
            "roadmaps-00001-abc",
            "the read service is left as read",
        )


class FakeCloud:
    """Cloud Build and Cloud Run for deploy(): builds and the service, read in turn from
    queues whose last entry repeats, and updates recorded and applied unless refused.
    `faults` maps `(seam, call_number)` (1-based) to an exception to raise."""

    def __init__(
        self,
        builds: list[dict[str, Any]],
        service: dict[str, Any],
        conflicts: int = 0,
        checks: list[list[str]] | None = None,
        faults: Mapping[tuple[str, int], Exception] | None = None,
    ) -> None:
        self.builds, self.service, self.conflicts = builds, service, conflicts
        self.updates: list[dict[str, Any]] = []
        self.checks = checks or [[]]
        self.checked = 0
        self.on_update: Any = None
        self.faults = dict(faults or {})
        self._calls: dict[str, int] = {}
        self.last_stderr = ""

    def _hit(self, seam: str) -> None:
        count = self._calls.get(seam, 0) + 1
        self._calls[seam] = count
        if (seam, count) in self.faults:
            raise self.faults[(seam, count)]

    def read_builds(self) -> dict[str, Any]:
        self._hit("read_builds")
        return self.builds.pop(0) if len(self.builds) > 1 else self.builds[0]

    def read_service(self) -> dict[str, Any]:
        self._hit("read_service")
        return json.loads(json.dumps(self.service))

    def verify_images(self, target: Any) -> None:
        self._hit("verify_images")

    def update(self, body: dict[str, Any]) -> None:
        self._hit("update")
        if self.on_update:
            self.on_update(self)
            self.on_update = None
        if self.conflicts or body["etag"] != self.service["etag"]:
            self.conflicts = max(0, self.conflicts - 1)
            raise Conflict
        self.updates.append(body)
        self.service = {
            **body,
            "etag": body["etag"] + "+",
            "latestCreatedRevision": f"r{len(self.updates)}",
            "latestReadyRevision": f"r{len(self.updates)}",
        }

    def check(self) -> list[str]:
        self._hit("check")
        self.checked += 1
        return self.checks[min(self.checked - 1, len(self.checks) - 1)]

    def deploy(self, is_ancestor: Any = None) -> int:
        stderr = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(stderr):
            try:
                return self._deploy(is_ancestor)
            finally:
                self.last_stderr = stderr.getvalue()

    def _deploy(self, is_ancestor: Any) -> int:
        return deploy(
            CONTEXT,
            CONTAINERS,
            read_builds=self.read_builds,
            read_service=self.read_service,
            verify_images=self.verify_images,
            update=self.update,
            is_ancestor=is_ancestor or ancestry((NEW, NEWER), (OLD, NEWER), (NEWER, "main")),
            check=self.check,
        )


def builds_then(
    builds: dict[str, list[dict[str, Any]]], commit: str, minute: int
) -> dict[str, list[dict[str, Any]]]:
    """`builds`, then every build for `commit` succeeding at `minute`."""
    builds = json.loads(json.dumps(builds))
    infra = run("infra-apply", commit, f"{minute}")
    builds["infra-apply"].append(infra)
    builds["build-prod"].append(run("build-prod", commit, f"{minute}"))
    builds["build-dev-tools"].append(run("build-dev-tools", commit, f"{minute}"))
    builds["policy-check"].append(policy(infra, f"{minute + 1}"))
    return builds


def builds_for_newer() -> dict[str, list[dict[str, Any]]]:
    return builds_then(builds_for(NEW), NEWER, 30)


def deployed_commit(cloud: FakeCloud) -> str | None:
    return cloud.service["labels"].get("roadmaps-commit")


class DeployTest(unittest.TestCase):
    def test_the_first_deploy_replaces_the_placeholder_then_checks_dev(self) -> None:
        cloud = FakeCloud([builds_for(NEW)], PLACEHOLDER_SERVICE)
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([deployed_commit(cloud), len(cloud.updates), cloud.checked], [NEW, 1, 1])

    def test_a_service_changed_since_it_was_read_is_never_overwritten(self) -> None:
        # Another deploy-dev deploys NEWER between this one's read and its update: Cloud
        # Run refuses the stale etag, and the next read finds NEWER already running.
        cloud = FakeCloud([builds_for(NEW), builds_for_newer()], PLACEHOLDER_SERVICE)
        newer = choose(builds_for_newer(), CONTEXT)
        cloud.on_update = lambda c: setattr(
            c,
            "service",
            service_running(NEWER, wanted_images(newer, CONTEXT, CONTAINERS), etag="e2"),
        )
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([deployed_commit(cloud), len(cloud.updates), cloud.checked], [NEWER, 0, 1])

    def test_dev_already_running_the_target_is_checked_again(self) -> None:
        # A run that failed after its update leaves dev on the target unchecked.
        cloud = FakeCloud([builds_for(NEW)], service_running(NEW, WANTED))
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([len(cloud.updates), cloud.checked], [0, 1])
        cloud = FakeCloud(
            [builds_for(NEW)], service_running(NEW, WANTED), checks=[["/ready answered 503"]]
        )
        self.assertEqual(cloud.deploy(), 1)
        self.assertEqual(
            cloud.last_stderr.splitlines()[-1],
            f"deploy-dev: FAILED: checking dev's {NEW}: post-deploy check: /ready answered 503",
        )

    def test_a_rollout_in_progress_is_left_for_a_later_wake_up(self) -> None:
        cloud = FakeCloud(
            [builds_for(NEW)],
            {
                **service_running(NEW, WANTED),
                "reconciling": True,
                "latestCreatedRevision": "r2",
                "latestReadyRevision": "r1",
            },
        )
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([len(cloud.updates), cloud.checked], [0, 0])

    def test_a_newer_deploy_landing_after_this_update_supersedes_it(self) -> None:
        cloud = FakeCloud([builds_for(NEW), builds_for_newer()], PLACEHOLDER_SERVICE)
        newer = choose(builds_for_newer(), CONTEXT)
        original = cloud.update

        def update_then_newer_lands(body: dict[str, Any]) -> None:
            original(body)
            cloud.service = service_running(
                NEWER, wanted_images(newer, CONTEXT, CONTAINERS), etag="e9"
            )

        cloud.update = update_then_newer_lands  # type: ignore[method-assign]
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([deployed_commit(cloud), len(cloud.updates), cloud.checked], [NEWER, 1, 1])

    def test_dev_is_checked_after_a_deploy_even_when_a_newer_build_is_unfinished(self) -> None:
        working = builds_for_newer()
        working["build-prod"][-1]["status"] = "WORKING"
        cloud = FakeCloud([builds_for(NEW), working], PLACEHOLDER_SERVICE)
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([deployed_commit(cloud), cloud.checked], [NEW, 1])

    def test_main_moving_mid_deploy_deploys_the_newer_commit_too(self) -> None:
        cloud = FakeCloud([builds_for(NEW), builds_for_newer()], PLACEHOLDER_SERVICE)
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([deployed_commit(cloud), len(cloud.updates), cloud.checked], [NEWER, 2, 2])

    def test_main_moving_every_round_ends_deployed_and_checked(self) -> None:
        newest = "d" * 40
        cloud = FakeCloud(
            [builds_for(NEW), builds_for_newer(), builds_then(builds_for_newer(), newest, 50)],
            PLACEHOLDER_SERVICE,
        )
        self.assertEqual(
            cloud.deploy(
                ancestry(
                    (NEW, NEWER), (OLD, NEWER), (NEWER, "main"), (NEWER, newest), (newest, "main")
                )
            ),
            0,
        )
        self.assertEqual(
            [deployed_commit(cloud), len(cloud.updates), cloud.checked], [newest, 3, 3]
        )

    def test_a_failed_check_fails_the_build_and_ends_with_one_failed_line(self) -> None:
        cloud = FakeCloud([builds_for(NEW)], PLACEHOLDER_SERVICE, checks=[["/ready answered 503"]])
        self.assertEqual(cloud.deploy(), 1)
        self.assertEqual(
            cloud.last_stderr.splitlines()[-1],
            f"deploy-dev: FAILED (dev updated to {NEW}, not yet checked): post-deploy check: /ready answered 503",
        )

    def test_a_service_that_does_not_run_the_target_after_its_update_is_refused(self) -> None:
        cloud = FakeCloud([builds_for(NEW)], PLACEHOLDER_SERVICE)
        original = cloud.update

        def update_lost(body: dict[str, Any]) -> None:
            original(body)
            cloud.service["labels"] = {}

        cloud.update = update_lost  # type: ignore[method-assign]
        with self.assertRaisesRegex(Refused, "after its update"):
            cloud.deploy()

    def test_a_service_that_keeps_changing_is_refused_after_three_rounds(self) -> None:
        cloud = FakeCloud([builds_for(NEW)], PLACEHOLDER_SERVICE, conflicts=3)
        with self.assertRaisesRegex(Refused, "moved 3 times"):
            cloud.deploy()
        self.assertEqual(cloud.updates, [])

    def test_a_failure_before_an_update_claims_no_deployed_commit(self) -> None:
        cases = (
            (
                "read_builds",
                ("read_builds", 1),
                Failed("reading builds for trigger build-prod", "timed out"),
                "FAILED: reading builds for trigger build-prod: timed out",
            ),
            (
                "read_service",
                ("read_service", 1),
                Failed("reading service roadmaps", "reset"),
                "FAILED: reading service roadmaps: reset",
            ),
            (
                "verify_images",
                ("verify_images", 1),
                Failed("describing image ref", "exited 1: NOT_FOUND"),
                "FAILED: describing image ref: exited 1: NOT_FOUND",
            ),
            (
                "update rejected (4xx)",
                ("update", 1),
                Failed("updating service roadmaps", "HTTP Error 403: Forbidden"),
                f"FAILED: updating dev to {NEW}: HTTP Error 403: Forbidden",
            ),
            (
                "update outcome unknown (5xx/timeout)",
                ("update", 1),
                UpdateOutcomeUnknown("updating service roadmaps", "timed out"),
                f"FAILED: updating dev to {NEW}: timed out",
            ),
        )
        for case, fault_at, error, expected in cases:
            with self.subTest(case=case):
                cloud = FakeCloud([builds_for(NEW)], PLACEHOLDER_SERVICE, faults={fault_at: error})
                with self.assertRaises(Failed) as caught:
                    cloud.deploy()
                self.assertEqual(caught.exception.format(), expected)
                self.assertEqual(cloud.updates, [])

    def test_a_failed_check_on_an_already_deployed_commit_names_it_without_claiming_an_update(
        self,
    ) -> None:
        cloud = FakeCloud(
            [builds_for(NEW)],
            service_running(NEW, WANTED),
            faults={("check", 1): Failed("post-deploy check GET /ready", "timed out")},
        )
        with self.assertRaises(Failed) as caught:
            cloud.deploy()
        self.assertEqual(
            caught.exception.format(),
            f"FAILED: checking dev's {NEW}: post-deploy check GET /ready: timed out",
        )
        self.assertEqual(cloud.updates, [])

    def test_a_failure_after_an_update_names_the_unchecked_commit(self) -> None:
        cases = (
            (
                "rollout wait",
                ("update", 1),
                RolloutFailed("waiting for rollout of service roadmaps", "timed out"),
                f"FAILED (dev updated to {NEW}, not yet checked): waiting for rollout of service roadmaps: timed out",
            ),
            (
                "post-update read_service",
                ("read_service", 2),
                Failed("reading service roadmaps", "connection reset"),
                f"FAILED (dev updated to {NEW}, not yet checked): reading service roadmaps: connection reset",
            ),
            (
                "post-deploy check",
                ("check", 1),
                Failed("signing IAP JWT", "response lacked signedJwt"),
                f"FAILED (dev updated to {NEW}, not yet checked): signing IAP JWT: response lacked signedJwt",
            ),
        )
        for case, fault_at, error, expected in cases:
            with self.subTest(case=case):
                cloud = FakeCloud([builds_for(NEW)], PLACEHOLDER_SERVICE, faults={fault_at: error})
                with self.assertRaises(Failed) as caught:
                    cloud.deploy()
                self.assertEqual(caught.exception.format(), expected)

    def test_a_later_round_failure_names_the_checked_commit_or_the_new_update(self) -> None:
        cases = (
            (
                "round 2 read_builds",
                ("read_builds", 2),
                Failed("reading builds for trigger build-prod", "timed out"),
                f"FAILED (dev runs {NEW}, checked): reading builds for trigger build-prod: timed out",
            ),
            (
                "round 2 verify_images",
                ("verify_images", 2),
                Failed("describing image ref", "exited 1: NOT_FOUND"),
                f"FAILED (dev runs {NEW}, checked): describing image ref: exited 1: NOT_FOUND",
            ),
            (
                "round 2 update rejected (4xx)",
                ("update", 2),
                Failed("updating service roadmaps", "HTTP Error 403: Forbidden"),
                f"FAILED (dev runs {NEW}, checked): updating dev to {NEWER}: HTTP Error 403: Forbidden",
            ),
            (
                "round 2 update outcome unknown (5xx/timeout)",
                ("update", 2),
                UpdateOutcomeUnknown(
                    "updating service roadmaps", "HTTP Error 504: Gateway Timeout"
                ),
                f"FAILED: updating dev from {NEW} to {NEWER}: HTTP Error 504: Gateway Timeout",
            ),
            (
                "round 2 rollout failure",
                ("update", 2),
                RolloutFailed("waiting for rollout of service roadmaps", "timed out"),
                f"FAILED (dev updated to {NEWER}, not yet checked): waiting for rollout of service roadmaps: timed out",
            ),
        )
        for case, fault_at, error, expected in cases:
            with self.subTest(case=case):
                cloud = FakeCloud(
                    [builds_for(NEW), builds_for_newer()],
                    PLACEHOLDER_SERVICE,
                    faults={fault_at: error},
                )
                with self.assertRaises(Failed) as caught:
                    cloud.deploy()
                self.assertEqual(caught.exception.format(), expected)

    def test_stale_state_is_cleared_when_dev_changes_underneath_a_later_round(self) -> None:
        with self.subTest(case="superseded after update"):
            cloud = FakeCloud(
                [builds_for(NEW), builds_for_newer()],
                PLACEHOLDER_SERVICE,
                faults={
                    ("read_builds", 2): Failed("reading builds for trigger build-prod", "timed out")
                },
            )
            newer = choose(builds_for_newer(), CONTEXT)
            original_update = cloud.update

            def update_then_newer_lands(body: dict[str, Any]) -> None:
                original_update(body)
                cloud.service = service_running(
                    NEWER, wanted_images(newer, CONTEXT, CONTAINERS), etag="e9"
                )

            cloud.update = update_then_newer_lands  # type: ignore[method-assign]
            with self.assertRaises(Failed) as caught:
                cloud.deploy()
            self.assertEqual(
                caught.exception.format(),
                "FAILED: reading builds for trigger build-prod: timed out",
            )

        with self.subTest(case="conflict on round 2 clears state before round 3"):
            cloud = FakeCloud(
                [builds_for(NEW), builds_for_newer()],
                PLACEHOLDER_SERVICE,
                faults={
                    ("update", 2): Conflict(),
                    ("read_builds", 3): Failed(
                        "reading builds for trigger build-prod", "timed out"
                    ),
                },
            )
            with self.assertRaises(Failed) as caught:
                cloud.deploy()
            self.assertEqual(
                caught.exception.format(),
                "FAILED: reading builds for trigger build-prod: timed out",
            )

        with self.subTest(
            case="out-of-band commit change seen on round 2 read_service clears state"
        ):
            cloud = FakeCloud(
                [builds_for(NEW), builds_for_newer()],
                PLACEHOLDER_SERVICE,
                faults={
                    ("verify_images", 2): Failed("describing image ref", "exited 1: NOT_FOUND")
                },
            )
            original_read_builds = cloud.read_builds

            def read_builds_and_mutate_dev() -> dict[str, Any]:
                if cloud.updates:
                    cloud.service = service_running(OLD, WANTED, etag="e5")
                return original_read_builds()

            cloud.read_builds = read_builds_and_mutate_dev  # type: ignore[method-assign]
            with self.assertRaises(Failed) as caught:
                cloud.deploy()
            self.assertEqual(
                caught.exception.format(), "FAILED: describing image ref: exited 1: NOT_FOUND"
            )


class FakeRunApi:
    """Cloud Run v2's PATCH and GET of the service: `patch` raises an HTTP status or
    exception on PATCH; each GET pops the next service or exception from `reads`."""

    def __init__(self, reads: list[Any], patch: int | Exception | None = None) -> None:
        self.reads, self.patch = reads, patch
        self.calls: list[str] = []

    def call(self, method: str, url: str, body: Any = None) -> Any:
        self.calls.append(f"{method} {url}")
        if method == "PATCH":
            if isinstance(self.patch, Exception):
                raise self.patch
            if self.patch:
                raise urllib.error.HTTPError(
                    url, self.patch, "refused", email.message.Message(), None
                )
            return {"name": "projects/p/locations/europe-west2/operations/o1", "done": False}
        nxt = self.reads.pop(0) if len(self.reads) > 1 else self.reads[0]
        if isinstance(nxt, Exception):
            raise nxt
        return nxt


ROLLED_OUT = {
    "reconciling": False,
    "terminalCondition": {"state": "CONDITION_SUCCEEDED"},
    "latestCreatedRevision": "r2",
    "latestReadyRevision": "r2",
}


class UpdateServiceTest(unittest.TestCase):
    def update(self, api: FakeRunApi) -> None:
        update_service(api, CONTEXT, {"etag": "e1"}, sleep=lambda _: None)  # type: ignore[arg-type]

    def test_waits_for_the_rollout_by_reading_the_service_alone(self) -> None:
        api = FakeRunApi([{"reconciling": True}, {"reconciling": True}, ROLLED_OUT])
        self.update(api)
        service = (
            "https://run.googleapis.com/v2/projects/p/locations/europe-west2/services/roadmaps"
        )
        self.assertEqual(
            api.calls, [f"PATCH {service}", f"GET {service}", f"GET {service}", f"GET {service}"]
        )

    def test_a_stale_etag_is_a_conflict(self) -> None:
        for status in (409, 412):
            with self.subTest(status=status), self.assertRaises(Conflict):
                self.update(FakeRunApi([ROLLED_OUT], patch=status))

    def test_a_revision_that_failed_or_never_finished_is_refused(self) -> None:
        for case, reads in (
            (
                "failed",
                [
                    {
                        **ROLLED_OUT,
                        "terminalCondition": {
                            "state": "CONDITION_FAILED",
                            "message": "probe failed",
                        },
                    }
                ],
            ),
            ("an older revision serves", [{**ROLLED_OUT, "latestReadyRevision": "r1"}]),
            ("never finished", [{"reconciling": True}]),
        ):
            with self.subTest(case=case), self.assertRaises(Refused):
                self.update(FakeRunApi(reads))

    def test_a_4xx_patch_is_rejected_while_5xx_or_transport_errors_leave_outcome_unknown(
        self,
    ) -> None:
        with self.subTest(case="403 Forbidden is a plain Failed rejection"):
            with self.assertRaises(Failed) as caught:
                self.update(FakeRunApi([ROLLED_OUT], patch=403))
            self.assertNotIsInstance(caught.exception, UpdateOutcomeUnknown)
            self.assertNotIsInstance(caught.exception, RolloutFailed)
            self.assertIn("403", caught.exception.detail)

        for case, patch in (
            ("500 Internal Server Error", 500),
            ("503 Service Unavailable", 503),
            ("504 Gateway Timeout", 504),
            ("transport error", TimeoutError("timed out")),
        ):
            with self.subTest(case=case), self.assertRaises(UpdateOutcomeUnknown):
                self.update(FakeRunApi([ROLLED_OUT], patch=patch))

    def test_a_rollout_read_error_raises_rollout_failed(self) -> None:
        with self.assertRaises(RolloutFailed) as caught:
            self.update(FakeRunApi([{"reconciling": True}, TimeoutError("timed out")]))
        self.assertEqual(caught.exception.action, "waiting for rollout of service roadmaps")


ORIGIN = "https://roadmaps-123.europe-west2.run.app"
DOCUMENT = {
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "cross-origin-opener-policy": "same-origin",
    "strict-transport-security": "max-age=31536000",
}


class FakeIap:
    """dev behind IAP as STY-124 serves it; `change` overrides one answer."""

    def __init__(self, **change: tuple[int, Mapping[str, str], bytes]) -> None:
        self.change = change

    def __call__(
        self, method: str, url: str, headers: Mapping[str, str], body: bytes | None
    ) -> tuple[int, Mapping[str, str], bytes]:
        path = url.removeprefix(ORIGIN)
        key = f"{method} {path.split('?')[0]}" + ("" if "Authorization" in headers else " (no JWT)")
        if key in self.change:
            return self.change[key]
        if "Authorization" not in headers:
            return 302, {"location": "https://accounts.google.com/o/oauth2/v2/auth?x"}, b""
        if key == "GET /":
            return 200, DOCUMENT, b"<html>"
        if key == "GET /ready":
            return 200, {}, b"{}"
        if key == "POST /api/v1/auth/sign-in":
            return (
                200,
                {},
                json.dumps({"authorizationUrl": f"{ORIGIN}/__dev-oidc/authorize?state=s"}).encode(),
            )
        if key == "GET /__dev-oidc/authorize":
            return 200, {}, b"<form>"
        return 404, {}, b""


class SmokeTest(unittest.TestCase):
    def test_dev_as_deployed_passes(self) -> None:
        self.assertEqual(smoke(ORIGIN, "jwt", FakeIap()), [])

    def test_each_failure_is_reported(self) -> None:
        blocked = next(f"{m} {p}" for m, p in BLOCKED if p.startswith("/"))
        cases = {
            "IAP lets an anonymous request through": (
                {"GET / (no JWT)": (200, {}, b"")},
                "IAP let a request with no JWT through: 200",
            ),
            "IAP redirects elsewhere": (
                {"GET / (no JWT)": (302, {"location": "https://evil.example/"}, b"")},
                "IAP let a request with no JWT through: 302",
            ),
            "the editor fails": ({"GET /": (500, DOCUMENT, b"")}, "/ answered 500"),
            "the editor lacks ADR-020's frame-ancestors": (
                {
                    "GET /": (
                        200,
                        {**DOCUMENT, "content-security-policy": "default-src 'none'"},
                        b"",
                    )
                },
                "/ lacks ADR-020's content-security-policy",
            ),
            "/ready fails": ({"GET /ready": (503, {}, b"")}, "/ready answered 503"),
            "the sign-in start fails": (
                {"POST /api/v1/auth/sign-in": (403, {}, b"")},
                f"the sign-in start did not send the browser to {ORIGIN}/__dev-oidc/authorize: 403",
            ),
            "the sign-in start sends elsewhere": (
                {
                    "POST /api/v1/auth/sign-in": (
                        200,
                        {},
                        b'{"authorizationUrl": "https://mock.example/authorize"}',
                    )
                },
                f"the sign-in start did not send the browser to {ORIGIN}/__dev-oidc/authorize: 200",
            ),
            "the sign-in page fails": (
                {"GET /__dev-oidc/authorize": (404, {}, b"")},
                "the sign-in page answered 404",
            ),
            "a blocked mock path answers": (
                {blocked: (200, {}, b"")},
                f"{blocked} answered 200, not 404",
            ),
        }
        for case, (change, problem) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(smoke(ORIGIN, "jwt", FakeIap(**change)), [problem])

    def test_every_blocked_path_of_stys_124_check_is_asserted(self) -> None:
        seen: list[str] = []

        def recording(
            method: str, url: str, headers: Mapping[str, str], body: bytes | None
        ) -> tuple[int, Mapping[str, str], bytes]:
            seen.append(f"{method} {url.removeprefix(ORIGIN)}")
            return FakeIap()(method, url, headers, body)

        smoke(ORIGIN, "jwt", recording)
        self.assertTrue({f"{m} {p}" for m, p in BLOCKED if p.startswith("/")} <= set(seen))


class _FailingReader:
    def __init__(
        self, read_error: Exception | None = None, close_error: Exception | None = None
    ) -> None:
        self._read_error = read_error
        self._close_error = close_error
        self.closed = False

    def read(self, _: int = -1) -> bytes:
        if self._read_error is not None:
            raise self._read_error
        return b""

    def close(self) -> None:
        self.closed = True
        if self._close_error is not None:
            raise self._close_error


class GoogleCallTest(unittest.TestCase):
    def _call(self, outcome: Any, *, conflict_codes: tuple[int, ...] = ()) -> Mapping[str, Any]:
        class _StubGoogle:
            def call(self, method: str, url: str, body: Any = None) -> Any:
                if isinstance(outcome, Exception):
                    raise outcome
                return outcome

        return deploy_dev._google_call(
            _StubGoogle(),
            "reading trigger policy-check",
            "GET",
            "https://cloudbuild.googleapis.com/v1/t",
            conflict_codes=conflict_codes,
        )  # type: ignore[arg-type]

    def test_http_errors_extract_google_message_without_leaking_non_json_bodies(self) -> None:
        long_msg = ("prefix detail " * 50) + "PERMISSION_DENIED on policy-check"
        url = "https://cloudbuild.googleapis.com/v1/t"
        cases: list[tuple[str, urllib.error.HTTPError, int, list[str], list[str]]] = [
            (
                "404 with Google JSON error.message",
                make_http_error(
                    url,
                    404,
                    "Not Found",
                    b'{"error": {"code": 404, "message": "Trigger policy-check not found"}}',
                ),
                404,
                ["HTTP Error 404: Not Found", "Trigger policy-check not found"],
                [],
            ),
            (
                "403 with long multi-line error.message keeps HTTP prefix and tail",
                make_http_error(
                    url,
                    403,
                    "Forbidden",
                    json.dumps({"error": {"message": f"line1\n{long_msg}"}}).encode(),
                ),
                403,
                ["HTTP Error 403: Forbidden", "PERMISSION_DENIED on policy-check", "…"],
                ["\n"],
            ),
            (
                "502 with HTML body omits HTML",
                make_http_error(url, 502, "Bad Gateway", b"<html><body>proxy error</body></html>"),
                502,
                ["HTTP Error 502: Bad Gateway"],
                ["<html>"],
            ),
            (
                "fp=None degrades cleanly",
                make_http_error(url, 500, "Internal Error", None),
                500,
                ["HTTP Error 500: Internal Error"],
                [],
            ),
            (
                "unreadable error body degrades cleanly",
                make_http_error(
                    url, 500, "Internal Error", _FailingReader(ConnectionResetError("reset"))
                ),
                500,
                ["HTTP Error 500: Internal Error"],
                [],
            ),
        ]
        for case, error, status, must_contain, must_omit in cases:
            with self.subTest(case=case):
                with self.assertRaises(HttpFailed) as caught:
                    self._call(error)
                self.assertEqual(caught.exception.status, status)
                formatted = caught.exception.format()
                for fragment in must_contain:
                    self.assertIn(fragment, formatted)
                for fragment in must_omit:
                    self.assertNotIn(fragment, formatted)

    def test_transport_and_parse_errors_produce_single_non_empty_reason(self) -> None:
        cases: list[tuple[str, Any, str]] = [
            ("bare TimeoutError()", TimeoutError(), "TimeoutError"),
            ("TimeoutError with message", TimeoutError("timed out"), "timed out"),
            (
                "URLError wrapping bare TimeoutError()",
                urllib.error.URLError(TimeoutError()),
                "TimeoutError",
            ),
            ("ConnectionResetError", ConnectionResetError("peer reset"), "peer reset"),
            ("IncompleteRead", http.client.IncompleteRead(b"{", 20), "IncompleteRead"),
            ("JSONDecodeError", json.JSONDecodeError("Expecting value", "", 0), "invalid JSON"),
            (
                "UnicodeDecodeError",
                UnicodeDecodeError("utf-8", b"\xff", 0, 1, "invalid"),
                "invalid JSON",
            ),
            ("non-object JSON", [], "JSON object"),
        ]
        for case, outcome, expected in cases:
            with self.subTest(case=case):
                with self.assertRaises(Failed) as caught:
                    self._call(outcome)
                self.assertNotIsInstance(caught.exception, HttpFailed)
                self.assertIn(expected, caught.exception.format())
                self.assertNotIn("\n", caught.exception.format())

    def test_conflict_status_closes_error_body_quietly_and_raises_conflict(self) -> None:
        reader = _FailingReader(close_error=http.client.HTTPException("already closed"))
        error = make_http_error(
            "https://run.googleapis.com/v2/s", 412, "Precondition Failed", reader
        )
        with self.assertRaises(Conflict):
            self._call(error, conflict_codes=(409, 412))
        self.assertTrue(reader.closed)

    def test_read_builds_and_sign_jwt_reject_malformed_answers(self) -> None:
        class _StubGoogle:
            def __init__(self, answer: Any) -> None:
                self._answer = answer

            def call(self, method: str, url: str, body: Any = None) -> Any:
                return self._answer

        with self.subTest(case="read_builds non-list builds"):
            with self.assertRaisesRegex(Failed, "reading builds for trigger.*builds list"):
                read_builds(_StubGoogle({"builds": "not-a-list"}), CONTEXT)  # type: ignore[arg-type]

        with self.subTest(case="sign_jwt missing signedJwt"):
            with self.assertRaises(Failed) as caught:
                sign_jwt(_StubGoogle({"other": "secret-field"}), CONTEXT, ORIGIN)  # type: ignore[arg-type]
            self.assertIn("signing IAP JWT", caught.exception.format())
            self.assertIn("signedJwt", caught.exception.format())
            self.assertNotIn("secret-field", caught.exception.format())


class CommandTest(unittest.TestCase):
    def test_run_decodes_non_utf8_stderr_from_a_real_subprocess_and_never_logs_stdout(self) -> None:
        secret = "ya29.REAL-SUBPROCESS-SECRET"
        script = f"import sys; sys.stdout.write({secret!r}); sys.stderr.buffer.write(b'ERROR: bad \\xff byte\\n'); sys.exit(1)"
        with self.assertRaises(Failed) as caught:
            deploy_dev._run([sys.executable, "-c", script], "getting access token")
        message = caught.exception.format()
        self.assertIn("getting access token", message)
        self.assertIn("exited 1", message)
        self.assertIn("ERROR: bad \ufffd byte", message)
        self.assertNotIn(secret, message)

    def test_run_tail_caps_multiline_stderr_and_handles_missing_binaries(self) -> None:
        secret = "ya29.NEVER-PRINT-THIS-TOKEN"
        long_stderr = (
            "WARNING: noisy preamble\n" * 40
        ) + "ERROR: (gcloud.auth.print-access-token) metadata unavailable\n"
        cases: list[tuple[str, Exception, list[str]]] = [
            (
                "long multi-line stderr keeps tail",
                subprocess.CalledProcessError(1, ["gcloud"], output=secret, stderr=long_stderr),
                ["exited 1", "ERROR: (gcloud.auth.print-access-token) metadata unavailable", "…"],
            ),
            (
                "empty stderr reports exit code alone",
                subprocess.CalledProcessError(2, ["gcloud"], output=secret, stderr=""),
                ["exited 2"],
            ),
            (
                "missing binary reports OS error",
                FileNotFoundError(2, "No such file or directory", "gcloud"),
                ["gcloud"],
            ),
        ]
        for case, error, expected in cases:
            with self.subTest(case=case):
                with (
                    mock.patch.object(subprocess, "run", side_effect=error),
                    self.assertRaises(Failed) as caught,
                ):
                    deploy_dev._run(["gcloud"], "getting access token")
                message = caught.exception.format()
                for fragment in expected:
                    self.assertIn(fragment, message)
                self.assertNotIn(secret, message)
                self.assertNotIn("\n", message)

    def test_git_is_ancestor_wraps_command_failures_and_treats_exit_128_as_not_an_ancestor(
        self,
    ) -> None:
        with self.subTest(case="git init missing binary"):
            with mock.patch.object(
                subprocess,
                "run",
                side_effect=FileNotFoundError(2, "No such file or directory", "git"),
            ):
                with self.assertRaisesRegex(Failed, "running git init.*git"):
                    git_is_ancestor("/tmp/unused")

        with self.subTest(case="git fetch failure includes stderr"):

            def init_ok_fetch_fails(cmd: list[str], **_: Any) -> subprocess.CompletedProcess[str]:
                if cmd[:2] == ["git", "init"]:
                    return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
                raise subprocess.CalledProcessError(
                    128, cmd, stderr="fatal: unable to access repo\n"
                )

            with mock.patch.object(subprocess, "run", side_effect=init_ok_fetch_fails):
                with self.assertRaisesRegex(Failed, "fetching main.*fatal: unable to access repo"):
                    git_is_ancestor("/tmp/unused")

        with self.subTest(case="merge-base exit 128 returns False so gate refuses commit off main"):

            def merge_base_128(cmd: list[str], **_: Any) -> subprocess.CompletedProcess[str]:
                if "merge-base" in cmd:
                    return subprocess.CompletedProcess(cmd, 128, stdout="", stderr="")
                return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

            with mock.patch.object(subprocess, "run", side_effect=merge_base_128):
                is_ancestor = git_is_ancestor("/tmp/unused")
                self.assertFalse(is_ancestor(NEW, "main"))

        with self.subTest(case="merge-base missing binary raises Failed"):

            def merge_base_missing(cmd: list[str], **_: Any) -> subprocess.CompletedProcess[str]:
                if "merge-base" in cmd:
                    raise FileNotFoundError(2, "No such file or directory", "git")
                return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

            with mock.patch.object(subprocess, "run", side_effect=merge_base_missing):
                is_ancestor = git_is_ancestor("/tmp/unused")
                with self.assertRaisesRegex(Failed, f"checking git ancestry of {NEW}.*git"):
                    is_ancestor(NEW, "main")

    def test_verify_images_wraps_gcloud_json_and_openssl_failures(self) -> None:
        key = PinnedKey("k", "s", "p")
        cases: list[tuple[str, Any, str]] = [
            (
                "gcloud exits non-zero",
                subprocess.CalledProcessError(
                    1, ["gcloud"], output="SECRET", stderr="ERROR: NOT_FOUND\n"
                ),
                "ERROR: NOT_FOUND",
            ),
            (
                "gcloud returns invalid JSON",
                subprocess.CompletedProcess(["gcloud"], 0, stdout="{bad", stderr=""),
                "invalid JSON",
            ),
            (
                "gcloud returns non-object JSON",
                subprocess.CompletedProcess(["gcloud"], 0, stdout="[]", stderr=""),
                "JSON object",
            ),
            (
                "gcloud returns non-list provenance",
                subprocess.CompletedProcess(
                    ["gcloud"], 0, stdout='{"provenance_summary": {"provenance": {}}}', stderr=""
                ),
                "provenance list",
            ),
        ]
        for case, outcome, expected in cases:
            with self.subTest(case=case):
                patch_kw = (
                    {"side_effect": outcome}
                    if isinstance(outcome, Exception)
                    else {"return_value": outcome}
                )
                with (
                    mock.patch.object(subprocess, "run", **patch_kw),
                    self.assertRaises(Failed) as caught,
                ):
                    verify_images(TARGET, CONTEXT, key)
                self.assertIn("describing image", caught.exception.format())
                self.assertIn(expected, caught.exception.format())
                self.assertNotIn("SECRET", caught.exception.format())

        with self.subTest(case="missing openssl in provenance verify"):
            described = subprocess.CompletedProcess(
                ["gcloud"],
                0,
                stdout='{"provenance_summary": {"provenance": [{"envelope": {}}]}}',
                stderr="",
            )
            with (
                mock.patch.object(subprocess, "run", return_value=described),
                mock.patch.object(
                    deploy_dev,
                    "verify",
                    side_effect=FileNotFoundError(2, "No such file or directory", "openssl"),
                ),
                self.assertRaisesRegex(Failed, "verifying provenance.*openssl"),
            ):
                verify_images(TARGET, CONTEXT, key)


class HttpRequestTest(unittest.TestCase):
    def _run_request(self, url: str, opener_outcome: Any) -> tuple[int, Mapping[str, str], bytes]:
        class _Opener:
            def open(self, request: urllib.request.Request, timeout: float = 30) -> Any:
                if isinstance(opener_outcome, Exception):
                    raise opener_outcome
                return opener_outcome

        with mock.patch.object(urllib.request, "build_opener", return_value=_Opener()):
            return http_request("GET", url, {}, None)

    def test_transport_and_read_errors_name_only_method_and_path(self) -> None:
        cases: list[tuple[str, str, Any, str, list[str]]] = [
            (
                "opener TimeoutError",
                f"{ORIGIN}/ready",
                TimeoutError("timed out"),
                "post-deploy check GET /ready: timed out",
                [],
            ),
            (
                "response.read IncompleteRead",
                f"{ORIGIN}/",
                FakeResponse(http.client.IncompleteRead(b"<html", 10)),
                "post-deploy check GET /: IncompleteRead",
                [],
            ),
            (
                "HTTPError.read ConnectionResetError",
                f"{ORIGIN}/",
                make_http_error(
                    f"{ORIGIN}/", 302, "Found", _FailingReader(ConnectionResetError("cut off"))
                ),
                "post-deploy check GET /: cut off",
                [],
            ),
            (
                "query string is stripped from error",
                f"{ORIGIN}/__dev-oidc/authorize?state=super-secret",
                ConnectionResetError("reset"),
                "post-deploy check GET /__dev-oidc/authorize: reset",
                ["super-secret"],
            ),
        ]
        for case, url, outcome, expected, omitted in cases:
            with self.subTest(case=case):
                with self.assertRaises(Failed) as caught:
                    self._run_request(url, outcome)
                formatted = caught.exception.format()
                self.assertIn(expected, formatted)
                for secret in omitted:
                    self.assertNotIn(secret, formatted)

    def test_http_error_with_no_body_returns_empty_bytes(self) -> None:
        status, headers, body = self._run_request(
            f"{ORIGIN}/missing",
            make_http_error(f"{ORIGIN}/missing", 404, "Not Found", None, {"X-Test": "1"}),
        )
        self.assertEqual((status, headers, body), (404, {"x-test": "1"}, b""))


class LocalConfigTest(unittest.TestCase):
    def test_unreadable_or_malformed_config_files_raise_failed_naming_the_file(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            missing = root / "missing.json"
            bad_json = root / "bad.json"
            bad_json.write_text("{not json", encoding="utf-8")
            empty_obj = root / "empty.json"
            empty_obj.write_text("{}", encoding="utf-8")
            list_json = root / "list.json"
            list_json.write_text("[]", encoding="utf-8")
            no_success = root / "no-success.json"
            no_success.write_text(
                json.dumps(
                    {"service": "roadmaps", "terminal_statuses": ["FAILURE"], "triggers": {}}
                ),
                encoding="utf-8",
            )
            bad_key = root / "bad-key.json"
            bad_key.write_text(
                json.dumps({"kms_key": 1, "public_key_sha256": "a", "public_key_pem": "b"}),
                encoding="utf-8",
            )

            cases: list[tuple[str, Callable[[Path], Any], Path]] = [
                ("missing pipeline", load_pipeline, missing),
                ("invalid JSON pipeline", load_pipeline, bad_json),
                ("empty pipeline", load_pipeline, empty_obj),
                ("non-object pipeline", load_pipeline, list_json),
                ("pipeline without SUCCESS terminal status", load_pipeline, no_success),
                ("missing containers", load_containers, missing),
                ("invalid JSON containers", load_containers, bad_json),
                ("empty containers", load_containers, empty_obj),
                ("missing pinned key", load_pinned_key, missing),
                ("invalid JSON pinned key", load_pinned_key, bad_json),
                ("empty pinned key", load_pinned_key, empty_obj),
                ("non-object pinned key", load_pinned_key, list_json),
                ("non-string pinned key fields", load_pinned_key, bad_key),
            ]
            for case, loader, path in cases:
                with self.subTest(case=case), self.assertRaises(Failed) as caught:
                    loader(path)
                self.assertIn(path.name, caught.exception.format())


class MainTest(unittest.TestCase):
    ARGS = ["--project=p", "--project-number=123", "--region=europe-west2"]

    def _run_main(self) -> tuple[int, str, str]:
        stdout, stderr = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = deploy_dev.main(self.ARGS)
        return code, stdout.getvalue(), stderr.getvalue()

    def test_importing_deploy_dev_reads_no_pipeline_json(self) -> None:
        script = support.INFRA / "cloudbuild" / "scripts" / "deploy_dev.py"
        name = "_deploy_dev_import_check"
        spec = importlib.util.spec_from_file_location(name, script)
        assert spec is not None
        assert spec.loader is not None
        module = importlib.util.module_from_spec(spec)
        saved_path = list(sys.path)
        sys.modules[name] = module
        try:
            with mock.patch.object(
                Path, "read_text", side_effect=OSError("pipeline.json unreadable")
            ):
                spec.loader.exec_module(module)
        finally:
            sys.modules.pop(name, None)
            sys.path[:] = saved_path

    def test_missing_or_idless_trigger_prints_one_failed_line(self) -> None:
        # DEF-051 Reproduce: token succeeds, trigger GET returns 404 (or omits its id).
        token_ok = subprocess.CompletedProcess(["gcloud"], 0, stdout="stub-token\n", stderr="")
        cases: list[tuple[str, Callable[[str], Any], list[str]]] = [
            (
                "404 Not Found",
                lambda url: make_http_error(url, 404, "Not Found"),
                ["reading trigger policy-check", "404"],
            ),
            (
                "trigger response lacks id",
                lambda _: FakeResponse(
                    json.dumps({"serviceAccount": sa("dev-policy-checker")}).encode()
                ),
                ["reading trigger policy-check", "trigger id"],
            ),
        ]
        for case, policy_outcome, expected in cases:
            with self.subTest(case=case):

                def fake_urlopen(
                    request: urllib.request.Request,
                    timeout: float = 30,
                    _outcome: Callable[[str], Any] = policy_outcome,
                ) -> FakeResponse:
                    if request.full_url.endswith("/triggers/policy-check"):
                        result = _outcome(request.full_url)
                        if isinstance(result, Exception):
                            raise result
                        return result
                    name = request.full_url.rsplit("/", 1)[-1]
                    return FakeResponse(json.dumps(TRIGGERS[name]).encode())

                with (
                    mock.patch.object(subprocess, "run", return_value=token_ok),
                    mock.patch.object(urllib.request, "urlopen", side_effect=fake_urlopen),
                ):
                    code, _, stderr = self._run_main()
                self.assertEqual(code, 1)
                lines = [line for line in stderr.splitlines() if line]
                self.assertEqual(len(lines), 1)
                self.assertTrue(lines[0].startswith("deploy-dev: FAILED:"))
                for fragment in expected:
                    self.assertIn(fragment, lines[0])

    def test_an_unreadable_local_config_prints_one_failed_line(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            missing = Path(tmp) / "pipeline.json"
            with mock.patch.object(deploy_dev, "PIPELINE_PATH", missing):
                code, _, stderr = self._run_main()
        self.assertEqual(code, 1)
        self.assertRegex(stderr.strip(), r"^deploy-dev: FAILED: reading pipeline\.json:")

    def test_an_empty_or_whitespace_token_fails_without_logging_it(self) -> None:
        for case, stdout in (("empty", "  \n"), ("inner newline", "tok-part1\ntok-part2\n")):
            with self.subTest(case=case):
                res = subprocess.CompletedProcess(["gcloud"], 0, stdout=stdout, stderr="")
                with mock.patch.object(subprocess, "run", return_value=res):
                    code, out, err = self._run_main()
                self.assertEqual(code, 1)
                self.assertIn("deploy-dev: FAILED: getting access token:", err)
                self.assertNotIn("tok-part1", out + err)

    def test_main_wires_deploy_formats_failed_and_refused_and_cleans_up_temp_dir(self) -> None:
        token_ok = subprocess.CompletedProcess(["gcloud"], 0, stdout="stub-token\n", stderr="")

        def trigger_urlopen(request: urllib.request.Request, timeout: float = 30) -> FakeResponse:
            name = request.full_url.rsplit("/", 1)[-1]
            return FakeResponse(json.dumps(TRIGGERS[name]).encode())

        for case, outcome, expected_code, expected_stderr in (
            ("succeeds", 0, 0, ""),
            (
                "Failed with post-update state",
                Failed(
                    "signing IAP JWT", "response lacked signedJwt", state=DeployState(NEW, False)
                ),
                1,
                f"deploy-dev: FAILED (dev updated to {NEW}, not yet checked): signing IAP JWT: response lacked signedJwt\n",
            ),
            (
                "Refused",
                Refused(f"{NEW} is not on main"),
                1,
                f"deploy-dev: REFUSED: {NEW} is not on main\n",
            ),
        ):
            with self.subTest(case=case):
                seen_dirs: list[Path] = []

                def fake_git_is_ancestor(
                    work: str, _seen: list[Path] = seen_dirs
                ) -> Callable[[str, str], bool]:
                    _seen.append(Path(work))
                    return lambda a, d: True

                deploy_mock = (
                    mock.Mock(side_effect=outcome)
                    if isinstance(outcome, Exception)
                    else mock.Mock(return_value=outcome)
                )
                with (
                    mock.patch.object(subprocess, "run", return_value=token_ok),
                    mock.patch.object(urllib.request, "urlopen", side_effect=trigger_urlopen),
                    mock.patch.object(
                        deploy_dev, "git_is_ancestor", side_effect=fake_git_is_ancestor
                    ),
                    mock.patch.object(deploy_dev, "deploy", deploy_mock),
                ):
                    code, _, stderr = self._run_main()
                self.assertEqual(code, expected_code)
                self.assertEqual(stderr, expected_stderr)
                self.assertEqual(len(seen_dirs), 1)
                self.assertFalse(
                    seen_dirs[0].exists(), "temporary git directory should be cleaned up"
                )


if __name__ == "__main__":
    unittest.main()
