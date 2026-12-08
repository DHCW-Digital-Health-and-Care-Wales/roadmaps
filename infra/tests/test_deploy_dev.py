"""deploy-dev's choices (STY-119 D18, D21, D27, D28): which commit it deploys, when it
refuses, an image whose provenance does not verify among them, the update it runs, the
post-deploy check through IAP, how a failure names what `dev` runs (DEF-051) without
logging a secret, and the seams its entry point hands deploy() (DEF-062)."""

from __future__ import annotations

import contextlib
import email.message
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import urllib.request
from collections.abc import Callable, Mapping
from typing import Any
from unittest import mock

import support  # puts the scripts on the path
from support import make_http_error

import deploy_dev
from deploy_dev import (
    BLOCKED,
    REASON_LIMIT,
    Conflict,
    Context,
    Deployed,
    Failed,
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
    sign_jwt,
    smoke,
    update_service,
    updated_service,
    verify_images,
    wanted_images,
)
from provenance import Expectation, ProvenanceError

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
                on_dev(
                    None,
                    {
                        name: PLACEHOLDER[:-1] + ("1" if PLACEHOLDER.endswith("0") else "0")
                        for name in WANTED
                    },
                ),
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
        # Each image by the digest its build published (ChooseTest), never by tag.
        digest_ref = {"prod": f"{PROD}@sha256:{'b' * 64}", "tools": f"{TOOLS}@sha256:{'d' * 63}b"}
        body = updated_service(PLACEHOLDER_SERVICE, TARGET, CONTEXT, CONTAINERS)
        self.assertEqual(
            {
                c["name"]: (c["image"], c["command"], c["args"])
                for c in body["template"]["containers"]
                if c["name"] != "postgres"
            },
            {
                name: (digest_ref[spec["image"]], spec["command"], spec["args"])
                for name, spec in CONTAINERS["deployed"].items()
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
    """Cloud Build and Cloud Run for deploy(): builds read in turn from a queue whose last
    entry repeats, the service read as it stands, and each update applied unless its etag
    is stale. `events` maps a seam's nth call (1-based) to an exception it raises, or to a
    change to the cloud made just before the call runs."""

    def __init__(
        self,
        builds: list[dict[str, Any]],
        service: dict[str, Any],
        checks: list[list[str]] | None = None,
        events: Mapping[tuple[str, int], Exception | Callable[[FakeCloud], None]] | None = None,
    ) -> None:
        self.builds, self.service = builds, service
        self.updates: list[dict[str, Any]] = []
        self.checks = checks or [[]]
        self.checked = 0
        self.events = dict(events or {})
        self._calls: dict[str, int] = {}
        self.last_stderr = ""

    def _hit(self, seam: str) -> None:
        count = self._calls.get(seam, 0) + 1
        self._calls[seam] = count
        event = self.events.get((seam, count))
        if isinstance(event, Exception):
            raise event
        if event is not None:
            event(self)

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
        if body["etag"] != self.service["etag"]:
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
                return deploy(
                    CONTEXT,
                    CONTAINERS,
                    read_builds=self.read_builds,
                    read_service=self.read_service,
                    verify_images=self.verify_images,
                    update=self.update,
                    is_ancestor=is_ancestor
                    or ancestry((NEW, NEWER), (OLD, NEWER), (NEWER, "main")),
                    check=self.check,
                )
            finally:
                self.last_stderr = stderr.getvalue()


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


def newer_lands(etag: str) -> Callable[[FakeCloud], None]:
    """Another deploy-dev's update of `dev` to NEWER, landing beside this one."""
    wanted = wanted_images(choose(builds_for_newer(), CONTEXT), CONTEXT, CONTAINERS)
    return lambda cloud: setattr(cloud, "service", service_running(NEWER, wanted, etag=etag))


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
        cloud = FakeCloud(
            [builds_for(NEW), builds_for_newer()],
            PLACEHOLDER_SERVICE,
            events={("update", 1): newer_lands("e2")},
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
        cloud = FakeCloud(
            [builds_for(NEW), builds_for_newer()],
            PLACEHOLDER_SERVICE,
            events={("read_service", 2): newer_lands("e9")},
        )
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
        cloud = FakeCloud(
            [builds_for(NEW)],
            PLACEHOLDER_SERVICE,
            events={("read_service", 2): lambda c: c.service["labels"].clear()},
        )
        with self.assertRaisesRegex(Refused, "after its update"):
            cloud.deploy()

    def test_an_image_whose_provenance_does_not_verify_is_never_deployed(self) -> None:
        cloud = FakeCloud(
            [builds_for(NEW)],
            PLACEHOLDER_SERVICE,
            events={("verify_images", 1): Refused("its provenance does not verify")},
        )
        with self.assertRaisesRegex(Refused, "provenance"):
            cloud.deploy()
        self.assertEqual(cloud.updates, [])

    def test_a_service_that_keeps_changing_is_refused_after_three_rounds(self) -> None:
        cloud = FakeCloud(
            [builds_for(NEW)],
            PLACEHOLDER_SERVICE,
            events={("update", n): Conflict() for n in (1, 2, 3)},
        )
        with self.assertRaisesRegex(Refused, "moved 3 times"):
            cloud.deploy()
        self.assertEqual(cloud.updates, [])

    def test_a_failure_names_what_dev_runs_as_far_as_this_run_knows(self) -> None:
        # One case per place deploy() sets or clears what it reports `dev` runs.
        timed_out = Failed("reading builds for trigger build-prod", "timed out")
        not_found = Failed("describing image ref", "exited 1: NOT_FOUND")
        unchecked = f"FAILED (dev updated to {NEW}, not yet checked)"

        def to_old(cloud: FakeCloud) -> None:
            cloud.service = service_running(OLD, WANTED, etag="e5")

        cases: dict[str, tuple[dict[str, Any], int, dict[tuple[str, int], Any], str]] = {
            "before any update": (
                PLACEHOLDER_SERVICE,
                1,
                {("read_builds", 1): timed_out},
                "FAILED: reading builds for trigger build-prod: timed out",
            ),
            "the rollout of an accepted update": (
                PLACEHOLDER_SERVICE,
                1,
                {("update", 1): RolloutFailed("waiting for rollout", "timed out")},
                f"{unchecked}: waiting for rollout: timed out",
            ),
            "the read after an update": (
                PLACEHOLDER_SERVICE,
                1,
                {("read_service", 2): Failed("reading service roadmaps", "reset")},
                f"{unchecked}: reading service roadmaps: reset",
            ),
            "the check after an update": (
                PLACEHOLDER_SERVICE,
                1,
                {("check", 1): Failed("signing IAP JWT", "response lacked signedJwt")},
                f"{unchecked}: signing IAP JWT: response lacked signedJwt",
            ),
            "the check of a commit dev already runs": (
                service_running(NEW, WANTED),
                1,
                {("check", 1): Failed("post-deploy check GET /ready", "timed out")},
                f"FAILED: checking dev's {NEW}: post-deploy check GET /ready: timed out",
            ),
            "a later round, after a checked deploy": (
                PLACEHOLDER_SERVICE,
                2,
                {("read_builds", 2): timed_out},
                f"FAILED (dev runs {NEW}, checked): reading builds for trigger build-prod: timed out",
            ),
            "a later round's update refused": (
                PLACEHOLDER_SERVICE,
                2,
                {("update", 2): Failed("updating service roadmaps", "HTTP Error 403: Forbidden")},
                f"FAILED (dev runs {NEW}, checked): updating dev to {NEWER}: HTTP Error 403: Forbidden",
            ),
            "a later round's update of unknown outcome": (
                PLACEHOLDER_SERVICE,
                2,
                {
                    ("update", 2): UpdateOutcomeUnknown(
                        "updating service roadmaps", "HTTP Error 504"
                    )
                },
                f"FAILED: updating dev from {NEW} to {NEWER}: HTTP Error 504",
            ),
            "after a newer deploy superseded this one": (
                PLACEHOLDER_SERVICE,
                2,
                {("read_service", 2): newer_lands("e9"), ("read_builds", 2): timed_out},
                "FAILED: reading builds for trigger build-prod: timed out",
            ),
            "after a conflict": (
                PLACEHOLDER_SERVICE,
                2,
                {("update", 2): Conflict(), ("read_builds", 3): timed_out},
                "FAILED: reading builds for trigger build-prod: timed out",
            ),
            "after dev changed out of band": (
                PLACEHOLDER_SERVICE,
                2,
                {("read_service", 3): to_old, ("verify_images", 2): not_found},
                "FAILED: describing image ref: exited 1: NOT_FOUND",
            ),
        }
        for case, (service, commits, events, expected) in cases.items():
            with self.subTest(case=case):
                builds = [builds_for(NEW), builds_for_newer()][:commits]
                cloud = FakeCloud(builds, service, events=events)
                with self.assertRaises(Failed) as caught:
                    cloud.deploy()
                self.assertEqual(caught.exception.format(), expected)


class VerifyImagesTest(unittest.TestCase):
    def test_an_image_with_no_provenance_that_verifies_is_refused(self) -> None:
        unsigned = {"payloadType": "application/vnd.in-toto+json", "payload": "e30"}
        prod = TARGET.ref(CONTEXT, "prod")
        cases = {
            "no provenance summary": ({}, "none found"),
            "no provenance": ({"provenance_summary": {"provenance": []}}, "none found"),
            "only provenances that fail": (
                {
                    "provenance_summary": {
                        "provenance": [{"envelope": unsigned}, {"envelope": {"payloadType": "x"}}]
                    }
                },
                "no signature verifies against the pinned key",
            ),
        }
        for case, (described, reason) in cases.items():
            with self.subTest(case=case):
                with (
                    mock.patch.object(deploy_dev, "_run", return_value=json.dumps(described)),
                    self.assertRaises(Refused) as caught,
                ):
                    verify_images(TARGET, CONTEXT, load_pinned_key())
                message = str(caught.exception)
                self.assertTrue(
                    message.startswith(f"{prod}'s provenance does not verify: "), message
                )
                self.assertIn(reason, message)

    def test_each_image_is_verified_against_its_own_build(self) -> None:
        # prod's provenance verifies and the dev-tools image's does not: the second is refused.
        def verify(envelope: Any, key: Any, expected: Expectation) -> Mapping[str, Any]:
            if expected.digest != TARGET.digests["prod"]:
                raise ProvenanceError("the verified provenance names another image")
            return {}

        described = {"provenance_summary": {"provenance": [{"envelope": {"payload": "p"}}]}}
        key = load_pinned_key()
        with (
            mock.patch.object(deploy_dev, "_run", return_value=json.dumps(described)),
            mock.patch.object(deploy_dev, "verify", side_effect=verify) as verified,
            contextlib.redirect_stdout(io.StringIO()),
            self.assertRaises(Refused) as caught,
        ):
            verify_images(TARGET, CONTEXT, key)
        tools = TARGET.ref(CONTEXT, "tools")
        message = str(caught.exception)
        self.assertTrue(message.startswith(f"{tools}'s provenance does not verify: "), message)
        repository = "git+https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps"
        self.assertEqual(
            verified.call_args_list,
            [
                mock.call(
                    {"payload": "p"},
                    key,
                    Expectation(
                        digest=TARGET.digests[kind],
                        repository=repository,
                        config_path=f"infra/cloudbuild/{build}.yaml",
                        trigger_uri=f"projects/123/locations/europe-west2/triggers/t-{build}",
                        commit=NEW,
                    ),
                )
                for kind, build in (("prod", "build-prod"), ("tools", "build-dev-tools"))
            ],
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

    def test_only_a_4xx_patch_is_a_refusal_and_any_other_failure_leaves_the_outcome_unknown(
        self,
    ) -> None:
        for case, patch, unknown in (
            ("a 4xx refusal", 403, False),
            ("a 5xx answer", 500, True),
            ("a transport error", TimeoutError("timed out"), True),
        ):
            with self.subTest(case=case), self.assertRaises(Failed) as caught:
                self.update(FakeRunApi([ROLLED_OUT], patch=patch))
            self.assertIs(type(caught.exception) is UpdateOutcomeUnknown, unknown)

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


class FailureReasonTest(unittest.TestCase):
    """A failure's one line names what failed and why, and never what a secret could be
    in: a command's stdout, a URL's query or an error body that is not Google's own."""

    def test_a_failed_command_reports_its_stderr_tail_on_one_line_and_never_its_stdout(
        self,
    ) -> None:
        secret = "ya29.NEVER-PRINT-THIS-TOKEN"
        error = b"ERROR: bad \xff byte\n"
        for case, stderr, head in (
            ("a short error", error, "exited 1: ERROR"),
            (
                "a long one, cut to its tail",
                b"WARNING: noisy preamble\n" * 40 + error,
                "exited 1: …",
            ),
        ):
            with self.subTest(case=case):
                script = (
                    f"import sys; sys.stdout.write({secret!r}); sys.stdout.flush(); "
                    f"sys.stderr.buffer.write({stderr!r}); sys.exit(1)"
                )
                with self.assertRaises(Failed) as caught:
                    deploy_dev._run([sys.executable, "-c", script], "getting access token")
                detail = caught.exception.detail
                self.assertTrue(detail.startswith(head), detail)
                self.assertTrue(
                    detail.endswith("ERROR: bad \N{REPLACEMENT CHARACTER} byte"), detail
                )
                self.assertLessEqual(len(detail), len("exited 1: ") + REASON_LIMIT)
                self.assertNotIn("\n", caught.exception.format())
                self.assertNotIn(secret, caught.exception.format())

    def test_an_empty_or_malformed_token_fails_on_one_line_without_logging_it(self) -> None:
        for case, token in (("empty", "  \n"), ("inner newline", "tok-part1\ntok-part2\n")):
            with self.subTest(case=case):
                stdout, stderr = io.StringIO(), io.StringIO()
                with (
                    mock.patch.object(deploy_dev, "_run", return_value=token),
                    contextlib.redirect_stdout(stdout),
                    contextlib.redirect_stderr(stderr),
                ):
                    code = deploy_dev.main(
                        ["--project=p", "--project-number=123", "--region=europe-west2"]
                    )
                self.assertEqual(code, 1)
                self.assertEqual(
                    stderr.getvalue(),
                    "deploy-dev: FAILED: getting access token: command returned an empty or malformed token\n",
                )
                self.assertEqual(stdout.getvalue(), "")

    def test_a_failed_post_deploy_request_names_its_method_and_path_alone(self) -> None:
        # The sign-in page's query carries the flow's state.
        class Opener:
            def open(self, request: urllib.request.Request, timeout: float) -> Any:
                raise ConnectionResetError("reset")

        with (
            mock.patch.object(urllib.request, "build_opener", return_value=Opener()),
            self.assertRaises(Failed) as caught,
        ):
            http_request("GET", f"{ORIGIN}/__dev-oidc/authorize?state=super-secret", {}, None)
        self.assertEqual(
            caught.exception.format(), "FAILED: post-deploy check GET /__dev-oidc/authorize: reset"
        )

    def test_an_http_error_reports_googles_own_message_and_no_other_body(self) -> None:
        url = "https://cloudbuild.googleapis.com/v1/t"
        cases = {
            "Google's JSON error": (
                b'{"error": {"code": 404, "message": "Trigger policy-check not found"}}',
                "HTTP Error 404: Not Found: Trigger policy-check not found",
            ),
            "a proxy's HTML page": (
                b"<html><body>proxy error</body></html>",
                "HTTP Error 404: Not Found",
            ),
        }
        for case, (body, detail) in cases.items():
            with self.subTest(case=case):
                google = StubGoogle(make_http_error(url, 404, "Not Found", body))
                with self.assertRaises(Failed) as caught:
                    deploy_dev._google_call(google, "reading trigger", "GET", url)  # type: ignore[arg-type]
                self.assertEqual(caught.exception.format(), f"FAILED: reading trigger: {detail}")

    def test_a_signing_answer_without_a_jwt_is_never_logged(self) -> None:
        google = StubGoogle({"error": "ya29.NEVER-PRINT-THIS"})
        with self.assertRaises(Failed) as caught:
            sign_jwt(google, CONTEXT, ORIGIN)  # type: ignore[arg-type]
        self.assertEqual(
            caught.exception.format(), "FAILED: signing IAP JWT: response lacked signedJwt"
        )


IS_ANCESTOR = ancestry()


class MainTest(unittest.TestCase):
    """main() refuses a trigger that is not its own before deploying, and hands deploy()
    the real seams; deploy() and each seam are tested on their own above."""

    def main(self, triggers: Mapping[str, Any], deploy: Callable[..., int]) -> tuple[int, str]:
        class TriggersApi:
            def __init__(self, token: str) -> None:
                self.token = token

            def call(self, method: str, url: str, body: Any = None) -> Any:
                return triggers[url.rsplit("/", 1)[1]]

        stderr = io.StringIO()
        with (
            mock.patch.object(deploy_dev, "_run", return_value="token\n"),
            mock.patch.object(deploy_dev, "Google", TriggersApi),
            mock.patch.object(deploy_dev, "git_is_ancestor", return_value=IS_ANCESTOR),
            mock.patch.object(deploy_dev, "deploy", deploy),
            contextlib.redirect_stdout(io.StringIO()),
            contextlib.redirect_stderr(stderr),
        ):
            code = deploy_dev.main(["--project=p", "--project-number=123", "--region=europe-west2"])
        return code, stderr.getvalue()

    def test_a_trigger_that_is_not_its_own_is_refused_before_deploying(self) -> None:
        triggers = {**TRIGGERS, "build-prod": {**TRIGGERS["build-prod"], "filename": "x.yaml"}}
        deploy = mock.Mock(return_value=0)
        self.assertEqual(
            self.main(triggers, deploy),
            (1, "deploy-dev: REFUSED: build-prod does not run infra/cloudbuild/build-prod.yaml\n"),
        )
        deploy.assert_not_called()

    def test_deploy_is_handed_the_real_seams(self) -> None:
        real = {
            name: mock.Mock(name=name)
            for name in ("read_builds", "read_service", "verify_images", "update_service")
        }
        real["sign_jwt"] = mock.Mock(return_value="jwt")
        real["smoke"] = mock.Mock(return_value=[])

        def deploy(context: Context, containers: Mapping[str, Any], **seams: Any) -> int:
            self.assertEqual((context, containers), (CONTEXT, CONTAINERS))
            self.assertIs(seams.pop("is_ancestor"), IS_ANCESTOR)
            seams.pop("read_builds")()
            seams.pop("read_service")()
            seams.pop("verify_images")(TARGET)
            seams.pop("update")({"etag": "e"})
            self.assertEqual(seams.pop("check")(), [])
            self.assertEqual(seams, {}, "a seam this test does not follow")
            return 0

        with mock.patch.multiple(deploy_dev, **real):
            self.assertEqual(self.main(TRIGGERS, deploy), (0, ""))
        google = real["read_builds"].call_args.args[0]
        self.assertEqual(google.token, "token")
        real["read_builds"].assert_called_once_with(google, CONTEXT)
        real["read_service"].assert_called_once_with(google, CONTEXT)
        real["verify_images"].assert_called_once_with(TARGET, CONTEXT, load_pinned_key())
        real["update_service"].assert_called_once_with(google, CONTEXT, {"etag": "e"})
        real["sign_jwt"].assert_called_once_with(google, CONTEXT, ORIGIN)
        real["smoke"].assert_called_once_with(ORIGIN, "jwt", http_request)


class StubGoogle:
    """Google's APIs answering every call with `answer`, or raising it."""

    def __init__(self, answer: Any) -> None:
        self.answer = answer

    def call(self, method: str, url: str, body: Any = None) -> Any:
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


class GitAncestryTest(unittest.TestCase):
    def test_a_commit_absent_from_fetched_main_is_not_an_ancestor(self) -> None:
        # git exits 128 for a commit it does not hold, so gate() refuses it as off main.
        with (
            tempfile.TemporaryDirectory() as work,
            mock.patch.dict(os.environ, support.outside_git(), clear=True),
        ):
            git = ["git", "-C", work, "-c", "user.name=tests", "-c", "user.email=tests@example.com"]
            subprocess.run(["git", "init", "-q", "-b", "main", work], check=True)
            subprocess.run(
                [
                    *git,
                    "-c",
                    "commit.gpgsign=false",
                    "commit",
                    "-q",
                    "--allow-empty",
                    "--no-verify",
                    "-m",
                    "main",
                ],
                check=True,
            )
            head = subprocess.run(
                [*git, "rev-parse", "HEAD"], check=True, capture_output=True, text=True
            ).stdout.strip()
            # Main is already here: nothing is fetched from GitHub.
            with mock.patch.object(deploy_dev, "_run"):
                is_ancestor = git_is_ancestor(work)
            self.assertTrue(is_ancestor(head, "main"))
            absent = subprocess.run(
                ["git", "-C", work, "merge-base", "--is-ancestor", NEW, "main"],
                capture_output=True,
                check=False,
            )
            self.assertEqual(absent.returncode, 128)
            self.assertFalse(is_ancestor(NEW, "main"))


if __name__ == "__main__":
    unittest.main()
