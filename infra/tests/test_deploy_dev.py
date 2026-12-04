"""deploy-dev's choices (STY-119 D18, D21, D27, D28): which commit it deploys, when it
refuses, the update it runs and the post-deploy check through IAP."""

from __future__ import annotations

import contextlib
import io
import json
import unittest
import urllib.error
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import support  # puts the scripts on the path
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


if __name__ == "__main__":
    unittest.main()
