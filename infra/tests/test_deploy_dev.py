"""deploy-dev's choices (STY-119 D18, D21, D27, D28): which commit it deploys, when it
refuses, the update it runs and the post-deploy check through IAP."""

from __future__ import annotations

import contextlib
import http.client
import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any
from unittest import mock

import support  # puts the scripts on the path
import deploy_dev
from deploy_dev import (
    BLOCKED,
    Conflict,
    Context,
    Deployed,
    NotReady,
    Refused,
    check_triggers,
    choose,
    deploy,
    deployed,
    update_service,
    gate,
    smoke,
    updated_service,
    wanted_images,
)

CONTAINERS = json.loads((support.INFRA / "envs" / "dev" / "containers.json").read_text())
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
CONTEXT = Context("p", "123", "europe-west2", TRIGGERS)


def run(name: str, commit: str, created: str, status: str = "SUCCESS", **extra: Any) -> dict[str, Any]:
    build: dict[str, Any] = {
        "id": f"{name}-{commit[:1]}-{created}",
        "buildTriggerId": f"t-{name}",
        "serviceAccount": sa(ACCOUNTS[name]),
        "status": status,
        "createTime": f"2026-12-03T10:{created}:00Z",
        "substitutions": {"COMMIT_SHA": commit, "BRANCH_NAME": "main", "TRIGGER_BUILD_CONFIG_PATH": f"infra/cloudbuild/{name}.yaml"},
    }
    if name == "build-prod":
        build["results"] = {"images": [{"name": f"{PROD}:{commit}", "digest": f"sha256:{commit[0] * 64}"}]}
    if name == "build-dev-tools":
        build["results"] = {"images": [{"name": f"{TOOLS}:{commit}", "digest": f"sha256:{'d' * 63}{commit[0]}"}]}
    build.update(extra)
    return build


def policy(infra: dict[str, Any], created: str, status: str = "SUCCESS") -> dict[str, Any]:
    build = run("policy-check", "", created, status, tags=["policy-check", f"infra-apply-{infra['id']}"])
    build["substitutions"] = {"_INFRA_BUILD_ID": infra["id"], "_COMMIT_SHA": infra["substitutions"]["COMMIT_SHA"]}
    return build


def builds_for(commit: str) -> dict[str, list[dict[str, Any]]]:
    """Every build succeeded for `commit`, after OLD's."""
    infra_old, infra = run("infra-apply", OLD, "00"), run("infra-apply", commit, "10")
    return {
        "infra-apply": [infra_old, infra],
        "build-prod": [run("build-prod", OLD, "00"), run("build-prod", commit, "10")],
        "build-dev-tools": [run("build-dev-tools", OLD, "00"), run("build-dev-tools", commit, "10")],
        "policy-check": [policy(infra_old, "01"), policy(infra, "20")],
        "policy-check-schedule": [run("policy-check-schedule", "", "05", tags=["policy-check", "scheduled"])],
    }


class ChooseTest(unittest.TestCase):
    def test_the_newest_commit_whose_every_build_passed(self) -> None:
        target = choose(builds_for(NEW), CONTEXT)
        self.assertEqual(target.commit, NEW)
        self.assertEqual(target.digests, {"prod": "b" * 64, "tools": "d" * 63 + "b"})
        self.assertEqual(target.builds["policy-check"]["substitutions"]["_INFRA_BUILD_ID"], target.builds["infra-apply"]["id"])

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
            "no policy-check for that apply": {**builds_for(NEW), "policy-check": builds_for(NEW)["policy-check"][:1]},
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
            "build-prod as another account": changed("build-prod", serviceAccount=sa("dev-tools-builder")),
            "build-prod from another config": substitution("build-prod", "TRIGGER_BUILD_CONFIG_PATH", "cloudbuild.yaml"),
            "build-prod off main": substitution("build-prod", "BRANCH_NAME", "feature"),
            "build-prod run by SHA": run_by_sha("build-prod"),
            "build-dev-tools as another account": changed("build-dev-tools", serviceAccount=sa("dev-prod-builder")),
            "infra-apply from another trigger": changed("infra-apply", buildTriggerId="t-build-prod"),
            "policy-check from another trigger": changed("policy-check", buildTriggerId="t-other"),
            "policy-check as another account": changed("policy-check", serviceAccount=sa("dev-infra-apply")),
            "policy-check tied to another apply": substitution("policy-check", "_INFRA_BUILD_ID", "other"),
            "build-prod published no image": changed("build-prod", results={"images": []}),
            "build-dev-tools published elsewhere": changed("build-dev-tools", results={"images": [{"name": f"{PROD}:{NEW}", "digest": "sha256:" + "e" * 64}]}),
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
        builds["policy-check-schedule"].append(run("policy-check-schedule", "", "30", "FAILURE", tags=["policy-check", "scheduled"]))
        with self.assertRaisesRegex(Refused, "the latest policy-check"):
            choose(builds, CONTEXT)

    def test_a_trigger_that_runs_as_another_account_or_config_is_refused(self) -> None:
        for name, change in (
            ("build-prod", {"serviceAccount": sa("dev-app-deployer")}),
            ("infra-apply", {"filename": "cloudbuild.yaml"}),
            ("policy-check-schedule", {"serviceAccount": sa("dev-infra-apply")}),
        ):
            with self.subTest(name=name), self.assertRaises(Refused):
                check_triggers(Context("p", "123", "europe-west2", {**TRIGGERS, name: {**TRIGGERS[name], **change}}))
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
        self.assertTrue(gate(TARGET, on_dev(OLD, {}), WANTED, CONTAINERS["placeholder"], ancestry()))

    def test_the_commit_dev_runs_is_left_as_it_is(self) -> None:
        self.assertFalse(gate(TARGET, on_dev(NEW, WANTED), WANTED, CONTAINERS["placeholder"], ancestry()))

    def test_each_unsafe_deploy_is_refused(self) -> None:
        cases = {
            "an older commit than dev runs": (on_dev(NEWER, {}), ancestry((NEW, NEWER))),
            "a commit on another line": (on_dev(NEWER, {}), ancestry()),
            "a commit not on main": (on_dev(OLD, {}), lambda a, d: (a, d) == (OLD, NEW)),
            "no recorded commit and not the placeholder": (on_dev(None, {name: f"{PROD}@sha256:{'f' * 64}" for name in WANTED}), ancestry()),
            "no recorded commit and a placeholder by another digest": (on_dev(None, {name: PLACEHOLDER.replace("08a4", "0000") for name in WANTED}), ancestry()),
        }
        for case, (current, is_ancestor) in cases.items():
            with self.subTest(case=case), self.assertRaises(Refused):
                gate(TARGET, current, WANTED, CONTAINERS["placeholder"], is_ancestor)

    def test_a_target_whose_revision_never_became_ready_is_refused_not_skipped(self) -> None:
        with self.assertRaisesRegex(Refused, "never became ready"):
            gate(TARGET, Deployed(NEW, WANTED, "etag", ready=False), WANTED, CONTAINERS["placeholder"], ancestry())

    def test_the_service_is_read_as_its_label_images_etag_and_readiness(self) -> None:
        service = {
            "etag": "e1",
            "labels": {"roadmaps-commit": OLD},
            "template": {"containers": [{"name": "postgres", "image": "pg"}, {"name": "app", "image": "a"}]},
            "latestCreatedRevision": "r2",
            "latestReadyRevision": "r1",
        }
        self.assertEqual(deployed(service), Deployed(OLD, {"postgres": "pg", "app": "a"}, "e1", ready=False))
        self.assertFalse(deployed({"template": {"containers": []}}).ready, "a service naming no revision is not ready")


def service_running(commit: str | None, images: Mapping[str, str], etag: str = "e1") -> dict[str, Any]:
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
                *({"name": name, "image": image, "command": ["python", "-c", "..."], "args": ["0.0.0.0", "8000"], "env": [{"name": "ROADMAPS_ENV", "value": "dev"}]} for name, image in images.items()),
            ],
        },
    }


PLACEHOLDER_SERVICE = service_running(None, {name: PLACEHOLDER for name in WANTED})


class UpdatedServiceTest(unittest.TestCase):
    def test_each_container_takes_its_verified_image_and_containers_json_command(self) -> None:
        body = updated_service(PLACEHOLDER_SERVICE, TARGET, CONTEXT, CONTAINERS)
        by_name = {c["name"]: c for c in body["template"]["containers"]}
        self.assertEqual(
            {name: (c["image"], c["command"], c["args"]) for name, c in by_name.items() if name != "postgres"},
            {
                "dev-oidc": (f"{TOOLS}@sha256:{'d' * 63}b", ["python", "-m", "tools.dev_start"], []),
                "app": (f"{PROD}@sha256:{'b' * 64}", ["python", "-m", "roadmaps_api.server"], ["--host", "0.0.0.0", "--port", "8000"]),
                "ingress": (f"{TOOLS}@sha256:{'d' * 63}b", ["python", "-m", "tools.dev_ingress"], []),
            },
        )
        self.assertEqual(body["labels"], {"managed-by": "terraform", "roadmaps-commit": NEW})

    def test_the_update_keeps_everything_else_and_the_etag_it_was_read_with(self) -> None:
        body = updated_service(PLACEHOLDER_SERVICE, TARGET, CONTEXT, CONTAINERS)
        self.assertEqual(body["etag"], "e1")
        self.assertEqual(body["template"]["containers"][0], PLACEHOLDER_SERVICE["template"]["containers"][0])
        self.assertEqual(body["template"]["containers"][2]["env"], [{"name": "ROADMAPS_ENV", "value": "dev"}])
        self.assertNotIn("revision", body["template"])
        self.assertEqual(PLACEHOLDER_SERVICE["template"]["revision"], "roadmaps-00001-abc", "the read service is left as read")


class FakeCloud:
    """Cloud Build and Cloud Run for deploy(): builds and the service, read in turn from
    queues whose last entry repeats, and updates recorded and applied unless refused."""

    def __init__(self, builds: list[dict[str, Any]], service: dict[str, Any], conflicts: int = 0, checks: list[list[str]] | None = None) -> None:
        self.builds, self.service, self.conflicts = builds, service, conflicts
        self.updates: list[dict[str, Any]] = []
        self.checks = checks or [[]]
        self.checked = 0
        self.on_update: Any = None

    def read_builds(self) -> dict[str, Any]:
        return self.builds.pop(0) if len(self.builds) > 1 else self.builds[0]

    def read_service(self) -> dict[str, Any]:
        return json.loads(json.dumps(self.service))

    def update(self, body: dict[str, Any]) -> None:
        if self.on_update:
            self.on_update(self)
            self.on_update = None
        if self.conflicts or body["etag"] != self.service["etag"]:
            self.conflicts = max(0, self.conflicts - 1)
            raise Conflict
        self.updates.append(body)
        self.service = {**body, "etag": body["etag"] + "+", "latestCreatedRevision": f"r{len(self.updates)}", "latestReadyRevision": f"r{len(self.updates)}"}

    def check(self) -> list[str]:
        self.checked += 1
        return self.checks[min(self.checked - 1, len(self.checks) - 1)]

    def deploy(self, is_ancestor: Any = None) -> int:
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            return self._deploy(is_ancestor)

    def _deploy(self, is_ancestor: Any) -> int:
        return deploy(
            CONTEXT,
            CONTAINERS,
            read_builds=self.read_builds,
            read_service=self.read_service,
            verify_images=lambda target: None,
            update=self.update,
            is_ancestor=is_ancestor or ancestry((NEW, NEWER), (OLD, NEWER), (NEWER, "main")),
            check=self.check,
        )


def builds_then(builds: dict[str, list[dict[str, Any]]], commit: str, minute: int) -> dict[str, list[dict[str, Any]]]:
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
        cloud.on_update = lambda c: setattr(c, "service", service_running(NEWER, wanted_images(newer, CONTEXT, CONTAINERS), etag="e2"))
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([deployed_commit(cloud), len(cloud.updates), cloud.checked], [NEWER, 0, 1])

    def test_dev_already_running_the_target_is_checked_again(self) -> None:
        # A run that failed after its update leaves dev on the target unchecked.
        cloud = FakeCloud([builds_for(NEW)], service_running(NEW, WANTED))
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([len(cloud.updates), cloud.checked], [0, 1])
        cloud = FakeCloud([builds_for(NEW)], service_running(NEW, WANTED), checks=[["/ready answered 503"]])
        self.assertEqual(cloud.deploy(), 1)

    def test_a_rollout_in_progress_is_left_for_a_later_wake_up(self) -> None:
        cloud = FakeCloud([builds_for(NEW)], {**service_running(NEW, WANTED), "reconciling": True, "latestCreatedRevision": "r2", "latestReadyRevision": "r1"})
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([len(cloud.updates), cloud.checked], [0, 0])

    def test_a_newer_deploy_landing_after_this_update_supersedes_it(self) -> None:
        cloud = FakeCloud([builds_for(NEW), builds_for_newer()], PLACEHOLDER_SERVICE)
        newer = choose(builds_for_newer(), CONTEXT)
        original = cloud.update

        def update_then_newer_lands(body: dict[str, Any]) -> None:
            original(body)
            cloud.service = service_running(NEWER, wanted_images(newer, CONTEXT, CONTAINERS), etag="e9")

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
        cloud = FakeCloud([builds_for(NEW), builds_for_newer(), builds_then(builds_for_newer(), newest, 50)], PLACEHOLDER_SERVICE)
        self.assertEqual(cloud.deploy(ancestry((NEW, NEWER), (OLD, NEWER), (NEWER, "main"), (NEWER, newest), (newest, "main"))), 0)
        self.assertEqual([deployed_commit(cloud), len(cloud.updates), cloud.checked], [newest, 3, 3])

    def test_a_failed_check_fails_the_build(self) -> None:
        cloud = FakeCloud([builds_for(NEW)], PLACEHOLDER_SERVICE, checks=[["/ready answered 503"]])
        self.assertEqual(cloud.deploy(), 1)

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


class FakeRunApi:
    """Cloud Run v2's PATCH and GET of the service: the PATCH answers `patch` (an HTTP
    status to refuse with, or None), each GET the next service in `reads`."""

    def __init__(self, reads: list[dict[str, Any]], patch: int | None = None) -> None:
        self.reads, self.patch = reads, patch
        self.calls: list[str] = []

    def call(self, method: str, url: str, body: Any = None) -> Any:
        self.calls.append(f"{method} {url}")
        if method == "PATCH":
            if self.patch:
                raise urllib.error.HTTPError(url, self.patch, "refused", None, None)  # type: ignore[arg-type]
            return {"name": "projects/p/locations/europe-west2/operations/o1", "done": False}
        return self.reads.pop(0) if len(self.reads) > 1 else self.reads[0]


ROLLED_OUT = {"reconciling": False, "terminalCondition": {"state": "CONDITION_SUCCEEDED"}, "latestCreatedRevision": "r2", "latestReadyRevision": "r2"}


class UpdateServiceTest(unittest.TestCase):
    def update(self, api: FakeRunApi) -> None:
        update_service(api, CONTEXT, {"etag": "e1"}, sleep=lambda _: None)  # type: ignore[arg-type]

    def test_waits_for_the_rollout_by_reading_the_service_alone(self) -> None:
        api = FakeRunApi([{"reconciling": True}, {"reconciling": True}, ROLLED_OUT])
        self.update(api)
        service = "https://run.googleapis.com/v2/projects/p/locations/europe-west2/services/roadmaps"
        self.assertEqual(api.calls, [f"PATCH {service}", f"GET {service}", f"GET {service}", f"GET {service}"])

    def test_a_stale_etag_is_a_conflict(self) -> None:
        for status in (409, 412):
            with self.subTest(status=status), self.assertRaises(Conflict):
                self.update(FakeRunApi([ROLLED_OUT], patch=status))

    def test_a_revision_that_failed_or_never_finished_is_refused(self) -> None:
        for case, reads in (
            ("failed", [{**ROLLED_OUT, "terminalCondition": {"state": "CONDITION_FAILED", "message": "probe failed"}}]),
            ("an older revision serves", [{**ROLLED_OUT, "latestReadyRevision": "r1"}]),
            ("never finished", [{"reconciling": True}]),
        ):
            with self.subTest(case=case), self.assertRaises(Refused):
                self.update(FakeRunApi(reads))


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

    def __call__(self, method: str, url: str, headers: Mapping[str, str], body: bytes | None) -> tuple[int, Mapping[str, str], bytes]:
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
            return 200, {}, json.dumps({"authorizationUrl": f"{ORIGIN}/__dev-oidc/authorize?state=s"}).encode()
        if key == "GET /__dev-oidc/authorize":
            return 200, {}, b"<form>"
        return 404, {}, b""


class SmokeTest(unittest.TestCase):
    def test_dev_as_deployed_passes(self) -> None:
        self.assertEqual(smoke(ORIGIN, "jwt", FakeIap()), [])

    def test_each_failure_is_reported(self) -> None:
        blocked = next(f"{m} {p}" for m, p in BLOCKED if p.startswith("/"))
        cases = {
            "IAP lets an anonymous request through": ({"GET / (no JWT)": (200, {}, b"")}, "IAP let a request with no JWT through: 200"),
            "IAP redirects elsewhere": ({"GET / (no JWT)": (302, {"location": "https://evil.example/"}, b"")}, "IAP let a request with no JWT through: 302"),
            "the editor fails": ({"GET /": (500, DOCUMENT, b"")}, "/ answered 500"),
            "the editor lacks ADR-020's frame-ancestors": ({"GET /": (200, {**DOCUMENT, "content-security-policy": "default-src 'none'"}, b"")}, "/ lacks ADR-020's content-security-policy"),
            "/ready fails": ({"GET /ready": (503, {}, b"")}, "/ready answered 503"),
            "the sign-in start fails": ({"POST /api/v1/auth/sign-in": (403, {}, b"")}, f"the sign-in start did not send the browser to {ORIGIN}/__dev-oidc/authorize: 403"),
            "the sign-in start sends elsewhere": ({"POST /api/v1/auth/sign-in": (200, {}, b'{"authorizationUrl": "https://mock.example/authorize"}')}, f"the sign-in start did not send the browser to {ORIGIN}/__dev-oidc/authorize: 200"),
            "the sign-in page fails": ({"GET /__dev-oidc/authorize": (404, {}, b"")}, "the sign-in page answered 404"),
            "a blocked mock path answers": ({blocked: (200, {}, b"")}, f"{blocked} answered 200, not 404"),
        }
        for case, (change, problem) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(smoke(ORIGIN, "jwt", FakeIap(**change)), [problem])

    def test_every_blocked_path_of_stys_124_check_is_asserted(self) -> None:
        seen: list[str] = []

        def recording(method: str, url: str, headers: Mapping[str, str], body: bytes | None) -> tuple[int, Mapping[str, str], bytes]:
            seen.append(f"{method} {url.removeprefix(ORIGIN)}")
            return FakeIap()(method, url, headers, body)

        smoke(ORIGIN, "jwt", recording)
        self.assertTrue({f"{m} {p}" for m, p in BLOCKED if p.startswith("/")} <= set(seen))


class _FakeResponse:
    """Minimal context-manager HTTP response for urllib tests."""

    def __init__(self, body: bytes | Exception, status: int = 200, headers: Mapping[str, str] | None = None) -> None:
        self._body = body
        self.status = status
        self.headers = dict(headers or {})

    def __enter__(self) -> _FakeResponse:
        return self

    def __exit__(self, *_: Any) -> None:
        return None

    def read(self, _: int = -1) -> bytes:
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


class _FailingReader:
    """File-like fp for urllib.error.HTTPError whose read() raises."""

    def __init__(self, error: Exception) -> None:
        self._error = error

    def read(self, _: int = -1) -> bytes:
        raise self._error

    def close(self) -> None:
        return None


def http_error(url: str, code: int, reason: str, body: bytes | Exception | None = None) -> urllib.error.HTTPError:
    fp: Any
    if isinstance(body, Exception):
        fp = _FailingReader(body)
    elif isinstance(body, bytes):
        fp = io.BytesIO(body)
    else:
        fp = None
    return urllib.error.HTTPError(url, code, reason, {}, fp)  # type: ignore[arg-type]


class FakeMainEnv:
    """Stubs subprocess, Google REST APIs and IAP for deploy_dev.main() without GCP."""

    def __init__(
        self,
        *,
        builds: list[dict[str, list[dict[str, Any]]]] | None = None,
        service: dict[str, Any] | None = None,
        triggers: Mapping[str, Mapping[str, Any]] | None = None,
        ancestors: Callable[[str, str], bool] | None = None,
    ) -> None:
        self.builds = [json.loads(json.dumps(b)) for b in (builds or [builds_for(NEW)])]
        self.service: dict[str, Any] = json.loads(json.dumps(service if service is not None else PLACEHOLDER_SERVICE))
        self.triggers: dict[str, Any] = json.loads(json.dumps(triggers if triggers is not None else TRIGGERS))
        self.ancestors = ancestors or ancestry((NEW, NEWER), (OLD, NEWER), (NEWER, "main"))
        self.patches: list[dict[str, Any]] = []
        self.iap = FakeIap()
        self.rollout_reads: list[Any] = []
        self.post_patch_service: dict[str, Any] | None = None
        self.on_subprocess: Callable[[list[str]], Any] | None = None
        self.on_google: Callable[[str, str], Any] | None = None
        self.on_iap: Callable[[str, str], Any] | None = None
        self.verify_fn: Callable[..., Any] = lambda *_: {}
        self.builds_round = -1
        self._round_seen: set[str] = set()
        self.git_work_dirs: list[Path] = []

    def subprocess_run(self, cmd: list[str], **kwargs: Any) -> subprocess.CompletedProcess[Any]:
        if self.on_subprocess is not None:
            override = self.on_subprocess(list(cmd))
            if isinstance(override, Exception):
                raise override
            if override is not None:
                return override
        if cmd[:3] == ["gcloud", "auth", "print-access-token"]:
            return subprocess.CompletedProcess(cmd, 0, stdout="stub-access-token\n", stderr="")
        if cmd[:2] == ["git", "init"]:
            self.git_work_dirs.append(Path(cmd[-1]))
            return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
        if len(cmd) >= 4 and cmd[0] == "git" and cmd[3] == "fetch":
            return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
        if len(cmd) >= 6 and cmd[0] == "git" and cmd[3] == "merge-base":
            # Real git returns 128 when a commit is absent from the fetched main repo.
            ok = self.ancestors(cmd[5], cmd[6])
            return subprocess.CompletedProcess(cmd, 0 if ok else 128, stdout="", stderr="" if ok else "fatal: Not a valid commit name\n")
        if cmd[:5] == ["gcloud", "artifacts", "docker", "images", "describe"]:
            body = json.dumps({"provenance_summary": {"provenance": [{"envelope": {}}]}})
            return subprocess.CompletedProcess(cmd, 0, stdout=body, stderr="")
        raise AssertionError(f"unexpected subprocess command: {cmd!r}")

    def _next_builds_for(self, trigger_id: str) -> list[dict[str, Any]]:
        name = trigger_id.removeprefix("t-")
        if not self._round_seen or name in self._round_seen:
            self._round_seen = set()
            self.builds_round = min(self.builds_round + 1, len(self.builds) - 1)
        self._round_seen.add(name)
        return self.builds[self.builds_round][name]

    def urlopen(self, request: urllib.request.Request, timeout: float = 30) -> _FakeResponse:
        method = request.get_method()
        url = request.full_url
        if self.on_google is not None:
            override = self.on_google(method, url)
            if isinstance(override, Exception):
                raise override
            if isinstance(override, _FakeResponse):
                return override
            if isinstance(override, bytes):
                return _FakeResponse(override)
            if override is not None:
                return _FakeResponse(json.dumps(override).encode())

        parsed = urllib.parse.urlsplit(url)
        if parsed.netloc == "cloudbuild.googleapis.com" and "/triggers/" in parsed.path:
            name = parsed.path.rsplit("/", 1)[-1]
            return _FakeResponse(json.dumps(self.triggers[name]).encode())
        if parsed.netloc == "cloudbuild.googleapis.com" and parsed.path.endswith("/builds"):
            filt = urllib.parse.parse_qs(parsed.query)["filter"][0]
            trigger_id = filt.split('trigger_id="', 1)[1].split('"', 1)[0]
            return _FakeResponse(json.dumps({"builds": self._next_builds_for(trigger_id)}).encode())
        if parsed.netloc == "run.googleapis.com" and method == "PATCH":
            body = json.loads(request.data.decode()) if isinstance(request.data, bytes) else {}
            self.patches.append(body)
            rev = f"r{len(self.patches)}"
            self.service = {
                **body,
                "etag": f"{body.get('etag', 'e')}+",
                "reconciling": False,
                "terminalCondition": {"state": "CONDITION_SUCCEEDED"},
                "latestCreatedRevision": rev,
                "latestReadyRevision": rev,
            }
            if self.post_patch_service is not None:
                self.rollout_reads.append(self.service)
                self.service = self.post_patch_service
                self.post_patch_service = None
            return _FakeResponse(b'{"name": "projects/p/locations/europe-west2/operations/o1"}')
        if parsed.netloc == "run.googleapis.com" and method == "GET":
            if self.patches and self.rollout_reads:
                nxt = self.rollout_reads.pop(0)
                if isinstance(nxt, Exception):
                    raise nxt
                if isinstance(nxt, _FakeResponse):
                    return nxt
                return _FakeResponse(json.dumps(nxt).encode())
            return _FakeResponse(json.dumps(self.service).encode())
        if parsed.netloc == "iamcredentials.googleapis.com" and parsed.path.endswith(":signJwt"):
            return _FakeResponse(b'{"signedJwt": "stub-iap-jwt"}')
        raise AssertionError(f"unexpected Google call: {method} {url}")

    def build_opener(self, *_: Any) -> Any:
        env = self

        class _Opener:
            def open(self, request: urllib.request.Request, timeout: float = 30) -> _FakeResponse:
                method = request.get_method()
                url = request.full_url
                if env.on_iap is not None:
                    override = env.on_iap(method, url)
                    if isinstance(override, Exception):
                        raise override
                    if isinstance(override, _FakeResponse):
                        return override
                headers = dict(request.header_items())
                body = request.data if isinstance(request.data, bytes) else None
                status, resp_headers, resp_body = env.iap(method, url, headers, body)
                if 200 <= status < 300:
                    return _FakeResponse(resp_body, status=status, headers=resp_headers)
                raise urllib.error.HTTPError(url, status, "status", resp_headers, io.BytesIO(resp_body))  # type: ignore[arg-type]

        return _Opener()

    def run(self, argv: list[str] | None = None, *, patch_verify: bool = True) -> tuple[int, str, str]:
        args = argv if argv is not None else ["--project=p", "--project-number=123", "--region=europe-west2"]
        stdout, stderr = io.StringIO(), io.StringIO()
        with contextlib.ExitStack() as stack:
            stack.enter_context(mock.patch.object(subprocess, "run", side_effect=self.subprocess_run))
            stack.enter_context(mock.patch.object(urllib.request, "urlopen", side_effect=self.urlopen))
            stack.enter_context(mock.patch.object(urllib.request, "build_opener", side_effect=self.build_opener))
            stack.enter_context(mock.patch.object(deploy_dev.time, "sleep", side_effect=lambda _: None))
            if patch_verify:
                stack.enter_context(mock.patch.object(deploy_dev, "verify", side_effect=self.verify_fn))
            stack.enter_context(contextlib.redirect_stdout(stdout))
            stack.enter_context(contextlib.redirect_stderr(stderr))
            code = deploy_dev.main(args)
        return code, stdout.getvalue(), stderr.getvalue()


class MainTest(unittest.TestCase):
    def _assert_single_failed_line(self, code: int, stderr: str) -> str:
        self.assertEqual(code, 1)
        lines = [line for line in stderr.splitlines() if line]
        self.assertEqual(len(lines), 1, f"expected one stderr line, got: {stderr!r}")
        self.assertTrue(lines[0].startswith("deploy-dev: FAILED"), f"unexpected line: {lines[0]!r}")
        self.assertNotIn("Traceback", stderr)
        return lines[0]

    def test_importing_deploy_dev_does_not_read_pipeline_json(self) -> None:
        script = support.INFRA / "cloudbuild" / "scripts" / "deploy_dev.py"
        name = "_deploy_dev_import_check"
        spec = importlib.util.spec_from_file_location(name, script)
        assert spec is not None and spec.loader is not None
        module = importlib.util.module_from_spec(spec)
        saved_path = list(sys.path)
        sys.modules[name] = module
        try:
            with mock.patch.object(Path, "read_text", side_effect=OSError("pipeline.json unreadable")):
                spec.loader.exec_module(module)
        finally:
            sys.modules.pop(name, None)
            sys.path[:] = saved_path

    def test_run_helper_decodes_non_utf8_stderr_from_real_subprocess_and_never_logs_stdout(self) -> None:
        secret = "ya29.REAL-SUBPROCESS-SECRET"
        script = f"import sys; sys.stdout.write({secret!r}); sys.stderr.buffer.write(b'ERROR: bad \\xff byte\\n'); sys.exit(1)"
        with self.assertRaises(deploy_dev.Failed) as caught:
            deploy_dev._run([sys.executable, "-c", script], "running probe")
        message = caught.exception.format()
        self.assertIn("running probe", message)
        self.assertIn("exited 1", message)
        self.assertIn("ERROR: bad \ufffd byte", message)
        self.assertNotIn(secret, message)

    def test_main_deploys_and_checks_dev_when_everything_succeeds(self) -> None:
        env = FakeMainEnv()
        code, stdout, stderr = env.run()
        self.assertEqual(code, 0, stderr)
        self.assertEqual(stderr, "")
        self.assertEqual(len(env.patches), 1)
        self.assertIn(f"deploy-dev: deployed {NEW}", stdout)
        for work in env.git_work_dirs:
            self.assertFalse(work.exists(), "temporary git directory should be cleaned up")

    def test_s1_local_file_failures_report_a_single_reason(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            missing = root / "missing.json"
            bad_json = root / "bad.json"
            bad_json.write_text("{not json", encoding="utf-8")
            missing_keys = root / "empty.json"
            missing_keys.write_text("{}", encoding="utf-8")
            not_object = root / "list.json"
            not_object.write_text("[]", encoding="utf-8")

            cases = [
                ("missing pipeline.json", "PIPELINE_PATH", missing),
                ("invalid pipeline.json", "PIPELINE_PATH", bad_json),
                ("empty pipeline.json", "PIPELINE_PATH", missing_keys),
                ("non-object pipeline.json", "PIPELINE_PATH", not_object),
                ("missing containers.json", "CONTAINERS", missing),
                ("invalid containers.json", "CONTAINERS", bad_json),
                ("empty containers.json", "CONTAINERS", missing_keys),
                ("missing provenance-key.json", "PINNED_KEY", missing),
                ("invalid provenance-key.json", "PINNED_KEY", bad_json),
                ("empty provenance-key.json", "PINNED_KEY", missing_keys),
                ("non-object provenance-key.json", "PINNED_KEY", not_object),
            ]
            for case, attr, path in cases:
                with self.subTest(case=case):
                    env = FakeMainEnv()
                    with mock.patch.object(deploy_dev, attr, path, create=True):
                        code, _, stderr = env.run()
                    line = self._assert_single_failed_line(code, stderr)
                    self.assertIn(path.name, line)
                    self.assertEqual(env.patches, [])

    def test_s1_token_command_stderr_is_tail_capped_and_stdout_never_printed(self) -> None:
        secret = "ya29.NEVER-PRINT-THIS-ACCESS-TOKEN"
        long_stderr = ("WARNING: noisy preamble\n" * 40) + "ERROR: (gcloud.auth.print-access-token) metadata unavailable\n"
        env = FakeMainEnv()
        env.on_subprocess = lambda cmd: subprocess.CalledProcessError(1, cmd, output=secret, stderr=long_stderr)
        code, stdout, stderr = env.run()
        line = self._assert_single_failed_line(code, stderr)
        self.assertIn("getting access token", line)
        self.assertIn("exited 1", line)
        self.assertIn("ERROR: (gcloud.auth.print-access-token) metadata unavailable", line)
        self.assertIn("…", line)
        self.assertNotIn(secret, stdout)
        self.assertNotIn(secret, stderr)
        self.assertEqual(env.patches, [])

    def test_s1_command_failures_before_update_report_their_reason(self) -> None:
        secret_stdout = "NEVER-PRINT-STDOUT"
        cases: list[tuple[str, Callable[[list[str]], Any], str, str]] = [
            (
                "token command non-UTF-8 stderr",
                lambda cmd: subprocess.CalledProcessError(1, cmd, output=secret_stdout, stderr=b"ERROR: bad \xff byte\n") if cmd[:3] == ["gcloud", "auth", "print-access-token"] else None,
                "getting access token",
                "bad \ufffd byte",
            ),
            (
                "token command missing binary",
                lambda cmd: FileNotFoundError(2, "No such file or directory", "gcloud") if cmd[:3] == ["gcloud", "auth", "print-access-token"] else None,
                "getting access token",
                "gcloud",
            ),
            (
                "token command returns empty stdout",
                lambda cmd: subprocess.CompletedProcess(cmd, 0, stdout="   \n", stderr="") if cmd[:3] == ["gcloud", "auth", "print-access-token"] else None,
                "getting access token",
                "empty token",
            ),
            (
                "git init missing binary",
                lambda cmd: FileNotFoundError(2, "No such file or directory", "git") if cmd[:2] == ["git", "init"] else None,
                "git init",
                "git",
            ),
            (
                "git fetch failed with stderr",
                lambda cmd: subprocess.CalledProcessError(128, cmd, output=secret_stdout, stderr="fatal: unable to access repo\n") if len(cmd) >= 4 and cmd[0] == "git" and cmd[3] == "fetch" else None,
                "fetching main",
                "fatal: unable to access repo",
            ),
            (
                "verify_images gcloud failed with stderr",
                lambda cmd: subprocess.CalledProcessError(1, cmd, output=secret_stdout, stderr="ERROR: (gcloud.artifacts) NOT_FOUND\n") if cmd[:5] == ["gcloud", "artifacts", "docker", "images", "describe"] else None,
                "describing image",
                "ERROR: (gcloud.artifacts) NOT_FOUND",
            ),
            (
                "verify_images gcloud returned invalid JSON",
                lambda cmd: subprocess.CompletedProcess(cmd, 0, stdout="{not json", stderr="") if cmd[:5] == ["gcloud", "artifacts", "docker", "images", "describe"] else None,
                "describing image",
                "invalid JSON",
            ),
            (
                "verify_images gcloud returned non-object JSON",
                lambda cmd: subprocess.CompletedProcess(cmd, 0, stdout="[]", stderr="") if cmd[:5] == ["gcloud", "artifacts", "docker", "images", "describe"] else None,
                "describing image",
                "JSON object",
            ),
            (
                "git merge-base missing binary",
                lambda cmd: FileNotFoundError(2, "No such file or directory", "git") if len(cmd) >= 4 and cmd[0] == "git" and cmd[3] == "merge-base" else None,
                "checking git ancestry",
                "git",
            ),
        ]
        for case, hook, expected_action, expected_detail in cases:
            with self.subTest(case=case):
                env = FakeMainEnv()
                env.on_subprocess = hook
                code, stdout, stderr = env.run()
                line = self._assert_single_failed_line(code, stderr)
                self.assertIn(expected_action, line)
                self.assertIn(expected_detail, line)
                self.assertNotIn(secret_stdout, stdout)
                self.assertNotIn(secret_stdout, stderr)
                self.assertEqual(env.patches, [])

    def test_s1_missing_openssl_in_verify_images_reports_a_reason(self) -> None:
        env = FakeMainEnv()
        env.verify_fn = mock.Mock(side_effect=FileNotFoundError(2, "No such file or directory", "openssl"))
        code, _, stderr = env.run()
        line = self._assert_single_failed_line(code, stderr)
        self.assertIn("verifying provenance", line)
        self.assertIn("openssl", line)
        self.assertEqual(env.patches, [])

    def test_s1_google_api_failures_before_update_report_their_reason(self) -> None:
        long_msg = ("prefix detail " * 50) + "PERMISSION_DENIED on policy-check"

        def fail_on(needle: str, outcome: Any, *, method_match: str | None = None) -> Callable[[str, str], Any]:
            def hook(method: str, url: str) -> Any:
                if needle in url and (method_match is None or method == method_match):
                    return outcome(url) if callable(outcome) else outcome
                return None

            return hook

        cases: list[tuple[str, Callable[[str, str], Any], list[str], list[str]]] = [
            (
                "DEF-051 reproduce: missing policy-check trigger 404 with Google error message",
                fail_on(
                    "/triggers/policy-check",
                    lambda url: http_error(url, 404, "Not Found", b'{"error": {"code": 404, "message": "Trigger policy-check not found"}}'),
                ),
                ["reading trigger policy-check", "404", "Trigger policy-check not found"],
                ["dev updated", "dev runs"],
            ),
            (
                "trigger 403 with long multi-line Google error message keeps HTTP prefix and tail",
                fail_on(
                    "/triggers/policy-check",
                    lambda url: http_error(url, 403, "Forbidden", json.dumps({"error": {"message": f"line1\n{long_msg}"}}).encode()),
                ),
                ["reading trigger policy-check", "HTTP Error 403: Forbidden", "PERMISSION_DENIED on policy-check", "…"],
                [],
            ),
            (
                "trigger 502 with HTML error body does not leak HTML",
                fail_on(
                    "/triggers/policy-check",
                    lambda url: http_error(url, 502, "Bad Gateway", b"<html><body>proxy error</body></html>"),
                ),
                ["reading trigger policy-check", "HTTP Error 502: Bad Gateway"],
                ["<html>"],
            ),
            (
                "trigger HTTPError with fp=None or unreadable error body degrades cleanly",
                fail_on(
                    "/triggers/policy-check",
                    lambda url: http_error(url, 500, "Internal Error", ConnectionResetError("reset")),
                ),
                ["reading trigger policy-check", "HTTP Error 500: Internal Error"],
                [],
            ),
            (
                "trigger bare TimeoutError() still prints non-empty error",
                fail_on("/triggers/policy-check", TimeoutError()),
                ["reading trigger policy-check", "TimeoutError"],
                [],
            ),
            (
                "trigger response read cut off (IncompleteRead)",
                fail_on("/triggers/policy-check", _FakeResponse(http.client.IncompleteRead(b"{", 20))),
                ["reading trigger policy-check", "IncompleteRead"],
                [],
            ),
            (
                "trigger malformed JSON",
                fail_on("/triggers/policy-check", b"not json"),
                ["reading trigger policy-check", "invalid JSON"],
                [],
            ),
            (
                "trigger non-object JSON",
                fail_on("/triggers/policy-check", b"[]"),
                ["reading trigger policy-check", "JSON object"],
                [],
            ),
            (
                "trigger response lacks id",
                fail_on("/triggers/policy-check", {"serviceAccount": sa("dev-policy-checker")}),
                ["reading trigger policy-check", "id"],
                [],
            ),
            (
                "read_builds ConnectionResetError",
                fail_on("/builds?", ConnectionResetError("peer reset")),
                ["reading builds for trigger", "peer reset"],
                [],
            ),
            (
                "pre-update read_service TimeoutError",
                fail_on("/services/roadmaps", TimeoutError("timed out"), method_match="GET"),
                ["reading service roadmaps", "timed out"],
                ["dev updated", "dev runs"],
            ),
            (
                "PATCH rejected with HTTP 403 stays S1",
                fail_on(
                    "/services/roadmaps",
                    lambda url: http_error(url, 403, "Forbidden", b'{"error": {"message": "Permission denied on docker-hub"}}'),
                    method_match="PATCH",
                ),
                [f"updating dev to {NEW}", "403", "Permission denied on docker-hub"],
                ["dev updated", "dev runs"],
            ),
            (
                "PATCH transport timeout names step without claiming dev state",
                fail_on("/services/roadmaps", TimeoutError("timed out"), method_match="PATCH"),
                [f"updating dev to {NEW}", "timed out"],
                ["dev updated", "dev runs"],
            ),
            (
                "PATCH 200 with invalid JSON names step without claiming dev state",
                fail_on("/services/roadmaps", b"{truncated", method_match="PATCH"),
                [f"updating dev to {NEW}", "invalid JSON"],
                ["dev updated", "dev runs"],
            ),
        ]
        for case, hook, must_contain, must_omit in cases:
            with self.subTest(case=case):
                env = FakeMainEnv()
                env.on_google = hook
                code, _, stderr = env.run()
                line = self._assert_single_failed_line(code, stderr)
                for fragment in must_contain:
                    self.assertIn(fragment, line)
                for fragment in must_omit:
                    self.assertNotIn(fragment, line)
                self.assertEqual(env.patches, [])

    def test_s1_already_deployed_check_failure_names_commit_without_claiming_update(self) -> None:
        cases: list[tuple[str, Any, Any, list[str]]] = [
            (
                "sign_jwt lacks signedJwt",
                lambda m, u: {} if ":signJwt" in u else None,
                None,
                [f"checking dev's {NEW}", "signing IAP JWT", "signedJwt"],
            ),
            (
                "http_request times out on /ready",
                None,
                lambda m, u: TimeoutError("timed out") if u.endswith("/ready") else None,
                [f"checking dev's {NEW}", "post-deploy check GET /ready", "timed out"],
            ),
        ]
        for case, google_hook, iap_hook, expected in cases:
            with self.subTest(case=case):
                env = FakeMainEnv(service=service_running(NEW, WANTED))
                env.on_google = google_hook
                env.on_iap = iap_hook
                code, _, stderr = env.run()
                line = self._assert_single_failed_line(code, stderr)
                for fragment in expected:
                    self.assertIn(fragment, line)
                self.assertNotIn("dev updated to", line)
                self.assertNotIn("dev runs", line)
                self.assertEqual(env.patches, [])

    def test_s2_rollout_wait_post_read_and_check_failures_name_unchecked_commit(self) -> None:
        cases: list[tuple[str, Callable[[FakeMainEnv], None], list[str], list[str]]] = [
            (
                "rollout wait TimeoutError",
                lambda e: setattr(e, "rollout_reads", [{"reconciling": True}, TimeoutError("timed out")]),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "waiting for rollout of service roadmaps", "timed out"],
                [],
            ),
            (
                "rollout wait IncompleteRead",
                lambda e: setattr(e, "rollout_reads", [_FakeResponse(http.client.IncompleteRead(b"{", 5))]),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "waiting for rollout of service roadmaps", "IncompleteRead"],
                [],
            ),
            (
                "rollout wait HTTP 500",
                lambda e: setattr(e, "rollout_reads", [http_error("https://run.googleapis.com/v2/s", 500, "Server Error")]),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "waiting for rollout of service roadmaps", "500"],
                [],
            ),
            (
                "post-update read_service ConnectionResetError",
                lambda e: setattr(e, "rollout_reads", [ROLLED_OUT, ConnectionResetError("connection reset")]),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "reading service roadmaps", "connection reset"],
                [],
            ),
            (
                "post-deploy sign_jwt lacks signedJwt",
                lambda e: setattr(e, "on_google", lambda m, u: {} if ":signJwt" in u else None),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "signing IAP JWT", "signedJwt"],
                [],
            ),
            (
                "post-deploy http_request opener TimeoutError",
                lambda e: setattr(e, "on_iap", lambda m, u: TimeoutError("timed out") if u.endswith("/ready") else None),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "post-deploy check GET /ready", "timed out"],
                [],
            ),
            (
                "post-deploy http_request response.read IncompleteRead",
                lambda e: setattr(
                    e,
                    "on_iap",
                    lambda m, u: _FakeResponse(http.client.IncompleteRead(b"<html", 10), 200, DOCUMENT) if u.endswith("/ready") else None,
                ),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "post-deploy check GET /ready", "IncompleteRead"],
                [],
            ),
            (
                "post-deploy http_request HTTPError.read ConnectionResetError",
                lambda e: setattr(
                    e,
                    "on_iap",
                    lambda m, u: http_error(u, 302, "Found", ConnectionResetError("cut off")) if u == f"{ORIGIN}/" else None,
                ),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "post-deploy check GET /", "cut off"],
                [],
            ),
            (
                "post-deploy http_request strips query string on authorize path",
                lambda e: setattr(
                    e,
                    "on_iap",
                    lambda m, u: ConnectionResetError("reset") if "/__dev-oidc/authorize" in u else None,
                ),
                [f"FAILED (dev updated to {NEW}, not yet checked)", "post-deploy check GET /__dev-oidc/authorize", "reset"],
                ["state=s"],
            ),
        ]
        for case, setup, must_contain, must_omit in cases:
            with self.subTest(case=case):
                env = FakeMainEnv()
                setup(env)
                code, _, stderr = env.run()
                line = self._assert_single_failed_line(code, stderr)
                for fragment in must_contain:
                    self.assertIn(fragment, line)
                for fragment in must_omit:
                    self.assertNotIn(fragment, line)
                self.assertEqual(len(env.patches), 1)

    def test_s2_later_round_failures_report_checked_commit_or_new_update_state(self) -> None:
        # Round 1 deploys and checks NEW; main moves to NEWER for round 2.
        def make_env() -> FakeMainEnv:
            return FakeMainEnv(builds=[builds_for(NEW), builds_for_newer()])

        with self.subTest(case="round 2 read_builds fails"):
            env = make_env()
            env.on_google = lambda m, u: TimeoutError("builds timeout") if "/builds?" in u and len(env.patches) == 1 else None
            code, _, stderr = env.run()
            line = self._assert_single_failed_line(code, stderr)
            self.assertIn(f"FAILED (dev runs {NEW}, checked)", line)
            self.assertIn("reading builds for trigger", line)
            self.assertIn("builds timeout", line)

        with self.subTest(case="round 2 verify_images gcloud fails"):
            env = make_env()
            env.on_subprocess = (
                lambda cmd: subprocess.CalledProcessError(1, cmd, stderr="ERROR: artifact lookup failed\n")
                if cmd[:5] == ["gcloud", "artifacts", "docker", "images", "describe"] and len(env.patches) == 1
                else None
            )
            code, _, stderr = env.run()
            line = self._assert_single_failed_line(code, stderr)
            self.assertIn(f"FAILED (dev runs {NEW}, checked)", line)
            self.assertIn("describing image", line)
            self.assertIn("ERROR: artifact lookup failed", line)

        with self.subTest(case="round 2 PATCH HTTP 403 keeps checked round 1 commit"):
            env = make_env()
            env.on_google = (
                lambda m, u: http_error(u, 403, "Forbidden", b'{"error": {"message": "denied"}}')
                if m == "PATCH" and len(env.patches) == 1
                else None
            )
            code, _, stderr = env.run()
            line = self._assert_single_failed_line(code, stderr)
            self.assertIn(f"FAILED (dev runs {NEW}, checked)", line)
            self.assertIn(f"updating dev to {NEWER}", line)
            self.assertIn("403", line)

        with self.subTest(case="round 2 PATCH transport timeout makes no false state claim"):
            env = make_env()
            env.on_google = lambda m, u: TimeoutError("patch timed out") if m == "PATCH" and len(env.patches) == 1 else None
            code, _, stderr = env.run()
            line = self._assert_single_failed_line(code, stderr)
            self.assertIn(f"updating dev from {NEW} to {NEWER}", line)
            self.assertIn("patch timed out", line)
            self.assertNotIn("dev runs", line)
            self.assertNotIn("dev updated", line)

        with self.subTest(case="round 2 rollout wait failure reports NEWER unchecked"):
            env = make_env()
            seen_patches = 0

            def google_hook(method: str, url: str) -> Any:
                nonlocal seen_patches
                if method == "PATCH":
                    seen_patches += 1
                    if seen_patches == 2:
                        env.rollout_reads = [TimeoutError("second rollout timeout")]
                return None

            env.on_google = google_hook
            code, _, stderr = env.run()
            line = self._assert_single_failed_line(code, stderr)
            self.assertIn(f"FAILED (dev updated to {NEWER}, not yet checked)", line)
            self.assertIn("waiting for rollout of service roadmaps", line)
            self.assertIn("second rollout timeout", line)

    def test_s2_superseded_update_clears_state_before_later_round_failure(self) -> None:
        newer_target = choose(builds_for_newer(), CONTEXT)
        env = FakeMainEnv(builds=[builds_for(NEW), builds_for_newer()])
        env.post_patch_service = service_running(NEWER, wanted_images(newer_target, CONTEXT, CONTAINERS), etag="e9")
        env.on_google = lambda m, u: TimeoutError("round 2 read failed") if "/builds?" in u and len(env.patches) == 1 else None
        code, stdout, stderr = env.run()
        line = self._assert_single_failed_line(code, stderr)
        self.assertIn(f"superseded: dev already runs {NEWER}", stdout)
        self.assertIn("reading builds for trigger", line)
        self.assertNotIn("dev updated to", line)
        self.assertNotIn("dev runs", line)
        self.assertNotIn(NEW, line)

    def test_refused_paths_still_log_refused_not_failed(self) -> None:
        with self.subTest(case="bad trigger account"):
            bad_triggers = {**TRIGGERS, "build-prod": {**TRIGGERS["build-prod"], "serviceAccount": sa("dev-app-deployer")}}
            env = FakeMainEnv(triggers=bad_triggers)
            code, _, stderr = env.run()
            self.assertEqual(code, 1)
            self.assertIn("deploy-dev: REFUSED:", stderr)

        with self.subTest(case="commit absent from fetched main returns git exit 128 and is refused"):
            env = FakeMainEnv(ancestors=lambda a, d: False)
            code, _, stderr = env.run()
            self.assertEqual(code, 1)
            self.assertIn(f"deploy-dev: REFUSED: {NEW} is not on main", stderr)


if __name__ == "__main__":
    unittest.main()
