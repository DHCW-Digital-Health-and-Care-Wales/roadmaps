"""deploy-dev's choices (STY-119 D18, D21, D27, D28): which commit it deploys, when it
refuses, an image whose provenance does not verify among them, the update it runs, the
post-deploy check through IAP, how a failure names what `dev` runs (DEF-051) without
logging a secret, the token it reads and gives gcloud (DEF-080), and the seams its entry
point hands deploy() (DEF-062)."""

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
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any
from unittest import mock

import support  # puts the scripts on the path
from support import FakeResponse, make_http_error

import deploy_dev
from deploy_dev import (
    BLOCKED,
    LICENCE_LINK,
    PUBLIC_BLOCKED,
    PUBLIC_READ,
    REASON_LIMIT,
    Conflict,
    Context,
    Deployed,
    Failed,
    NotReady,
    Refused,
    RolloutFailed,
    RolloutUnfinished,
    UpdateOutcomeUnknown,
    access_token,
    check_services,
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
    public_smoke,
    sign_jwt,
    smoke,
    update_service,
    updated_service,
    verify_images,
    wanted_images,
)
from provenance import Expectation, ProvenanceError

PIPELINE = load_pipeline()
CONTAINERS = load_containers(PIPELINE)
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


EDITOR, PUBLIC = PIPELINE.services["editor"], PIPELINE.services["public"]
SERVICES = (EDITOR, PUBLIC)


def placeholder(name: str) -> str:
    return f"europe-west2-docker.pkg.dev/p/docker-hub/library/{CONTAINERS[name]['placeholder']}"


TARGET = choose(builds_for(NEW), CONTEXT)
WANTED = {name: wanted_images(TARGET, CONTEXT, CONTAINERS[name]) for name in SERVICES}


def on_dev(commit: str | None, images: Mapping[str, str]) -> Deployed:
    return Deployed(commit, dict(images), "etag")


def ancestry(*pairs: tuple[str, str]) -> Any:
    known = {*pairs, (OLD, "main"), (NEW, "main"), (OLD, NEW)}
    return lambda a, d: a == d or (a, d) in known


def gate_editor(current: Deployed, is_ancestor: Any) -> bool:
    return gate(
        EDITOR, TARGET, current, WANTED[EDITOR], CONTAINERS[EDITOR]["placeholder"], is_ancestor
    )


class LoadTest(unittest.TestCase):
    def test_both_modes_run_one_app_from_one_image(self) -> None:
        # STY-163's contract: the mode is the service's settings, never its image or command.
        self.assertEqual(
            CONTAINERS[EDITOR]["deployed"]["app"], CONTAINERS[PUBLIC]["deployed"]["app"]
        )

    def test_a_pipeline_without_both_modes_is_refused(self) -> None:
        pipeline = json.loads(deploy_dev.PIPELINE_PATH.read_text(encoding="utf-8"))
        for case, services in (
            ("one service", {"editor": "roadmaps"}),
            ("an unknown mode", {**pipeline["services"], "admin": "roadmaps-admin"}),
            ("one name twice", {"editor": "roadmaps", "public": "roadmaps"}),
            ("the old single service", None),
        ):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as work:
                path = os.path.join(work, "pipeline.json")
                changed = {k: v for k, v in pipeline.items() if k != "services"}
                if services is not None:
                    changed["services"] = services
                else:
                    changed["service"] = "roadmaps"
                with open(path, "w", encoding="utf-8") as file:
                    json.dump(changed, file)
                with self.assertRaisesRegex(Failed, "'services'"):
                    load_pipeline(deploy_dev.Path(path))


class GateTest(unittest.TestCase):
    def test_the_first_deploy_replaces_the_placeholder(self) -> None:
        current = on_dev(None, {name: placeholder(EDITOR) for name in WANTED[EDITOR]})
        self.assertTrue(gate_editor(current, ancestry()))

    def test_a_descendant_of_the_commit_dev_runs_deploys(self) -> None:
        self.assertTrue(gate_editor(on_dev(OLD, {}), ancestry()))

    def test_the_commit_dev_runs_is_left_as_it_is(self) -> None:
        self.assertFalse(gate_editor(on_dev(NEW, WANTED[EDITOR]), ancestry()))

    def test_each_unsafe_deploy_is_refused(self) -> None:
        other_placeholder = placeholder(EDITOR)[:-1] + (
            "1" if placeholder(EDITOR).endswith("0") else "0"
        )
        cases = {
            "an older commit than dev runs": (on_dev(NEWER, {}), ancestry((NEW, NEWER))),
            "a commit on another line": (on_dev(NEWER, {}), ancestry()),
            "a commit not on main": (on_dev(OLD, {}), lambda a, d: (a, d) == (OLD, NEW)),
            "no recorded commit and not the placeholder": (
                on_dev(None, {name: f"{PROD}@sha256:{'f' * 64}" for name in WANTED[EDITOR]}),
                ancestry(),
            ),
            "no recorded commit and a placeholder by another digest": (
                on_dev(None, {name: other_placeholder for name in WANTED[EDITOR]}),
                ancestry(),
            ),
        }
        for case, (current, is_ancestor) in cases.items():
            with self.subTest(case=case), self.assertRaises(Refused):
                gate_editor(current, is_ancestor)

    def test_a_target_whose_revision_never_became_ready_is_refused_not_skipped(self) -> None:
        with self.assertRaisesRegex(Refused, f"{EDITOR}'s revision for {NEW} never became ready"):
            gate_editor(Deployed(NEW, WANTED[EDITOR], "etag", ready=False), ancestry())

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
    """A service as Cloud Run v2 describes it: PostgreSQL, then the three containers
    deploy-dev sets."""
    return {
        "etag": etag,
        "latestCreatedRevision": "rev-00001-abc",
        "latestReadyRevision": "rev-00001-abc",
        "labels": {"roadmaps-commit": commit} if commit else {"managed-by": "terraform"},
        "template": {
            "revision": "rev-00001-abc",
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


def on_placeholder(name: str) -> dict[str, Any]:
    return service_running(None, {c: placeholder(name) for c in WANTED[name]})


def running(
    commit: str, wanted: Mapping[str, Mapping[str, str]] = WANTED, etag: str = "e1"
) -> dict[str, dict[str, Any]]:
    return {name: service_running(commit, wanted[name], etag=etag) for name in SERVICES}


PLACEHOLDERS = {name: on_placeholder(name) for name in SERVICES}


class UpdatedServiceTest(unittest.TestCase):
    def test_each_container_takes_its_verified_image_and_its_services_command(self) -> None:
        # Each image by the digest its build published (ChooseTest), never by tag.
        digest_ref = {"prod": f"{PROD}@sha256:{'b' * 64}", "tools": f"{TOOLS}@sha256:{'d' * 63}b"}
        for name in SERVICES:
            with self.subTest(service=name):
                body = updated_service(PLACEHOLDERS[name], TARGET, CONTEXT, CONTAINERS[name])
                self.assertEqual(
                    {
                        c["name"]: (c["image"], c["command"], c["args"])
                        for c in body["template"]["containers"]
                        if c["name"] != "postgres"
                    },
                    {
                        container: (digest_ref[spec["image"]], spec["command"], spec["args"])
                        for container, spec in CONTAINERS[name]["deployed"].items()
                    },
                )
                self.assertEqual(
                    body["labels"], {"managed-by": "terraform", "roadmaps-commit": NEW}
                )

    def test_the_update_keeps_everything_else_and_the_etag_it_was_read_with(self) -> None:
        service = PLACEHOLDERS[EDITOR]
        body = updated_service(service, TARGET, CONTEXT, CONTAINERS[EDITOR])
        self.assertEqual(body["etag"], "e1")
        self.assertEqual(body["template"]["containers"][0], service["template"]["containers"][0])
        self.assertEqual(
            body["template"]["containers"][2]["env"], [{"name": "ROADMAPS_ENV", "value": "dev"}]
        )
        self.assertNotIn("revision", body["template"])
        self.assertEqual(
            service["template"]["revision"], "rev-00001-abc", "the read service is left as read"
        )


class FakeCloud:
    """Cloud Build and Cloud Run for deploy(): builds read in turn from a queue whose last
    entry repeats, each service read as it stands, and each update applied unless its etag
    is stale. `events` maps a seam's nth call (1-based, across services) to an exception it
    raises, or to a change to the cloud made just before the call runs (which may raise)."""

    def __init__(
        self,
        builds: list[dict[str, Any]],
        services: Mapping[str, dict[str, Any]],
        checks: list[Mapping[str, list[str]]] | None = None,
        events: Mapping[tuple[str, int], Exception | Callable[[FakeCloud], None]] | None = None,
    ) -> None:
        self.builds = builds
        self.services = json.loads(json.dumps(services))
        self.updates: list[tuple[str, dict[str, Any]]] = []
        self.checks = checks or [{}]
        self.checked: list[list[str]] = []
        self.verified = 0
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

    def read_service(self, name: str) -> dict[str, Any]:
        self._hit("read_service")
        return json.loads(json.dumps(self.services[name]))

    def verify_images(self, target: Any) -> None:
        self._hit("verify_images")
        self.verified += 1

    def update(self, name: str, body: Mapping[str, Any]) -> None:
        self._hit("update")
        if body["etag"] != self.services[name]["etag"]:
            raise Conflict
        self.updates.append((name, dict(body)))
        self.services[name] = {
            **body,
            "etag": body["etag"] + "+",
            "latestCreatedRevision": f"r{len(self.updates)}",
            "latestReadyRevision": f"r{len(self.updates)}",
        }

    def check(self, names: Sequence[str]) -> Mapping[str, list[str]]:
        """Each named service's problems, from a queue whose last entry repeats."""
        self._hit("check")
        self.checked.append(list(names))
        problems = self.checks[min(len(self.checked) - 1, len(self.checks) - 1)]
        return {name: problems.get(name, []) for name in names}

    def commits(self) -> dict[str, str | None]:
        return {name: s["labels"].get("roadmaps-commit") for name, s in self.services.items()}

    def updated(self) -> list[str]:
        return [name for name, _ in self.updates]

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


NEWER_WANTED = {
    name: wanted_images(choose(builds_for_newer(), CONTEXT), CONTEXT, CONTAINERS[name])
    for name in SERVICES
}


def newer_lands(etag: str, *names: str) -> Callable[[FakeCloud], None]:
    """Another deploy-dev's update of each named service (every one by default) to NEWER,
    landing beside this one."""

    def land(cloud: FakeCloud) -> None:
        for name in names or SERVICES:
            cloud.services[name] = service_running(NEWER, NEWER_WANTED[name], etag=etag)

    return land


def both(commit: str | None) -> dict[str, str | None]:
    return dict.fromkeys(SERVICES, commit)


def rollout_refused(
    name: str, commit: str, wanted: Mapping[str, str]
) -> Callable[[FakeCloud], None]:
    """Cloud Run accepts the service's update to `commit`, whose revision then never becomes
    ready, the older one serving on: update_service's refusal (UpdateServiceTest)."""

    def refuse(cloud: FakeCloud) -> None:
        cloud.services[name] = {
            **service_running(commit, wanted, etag="e8"),
            "latestReadyRevision": "rev-00000-old",
        }
        raise Refused(f"{name}'s new revision did not become ready: probe failed")

    return refuse


def changed_by_someone_else(cloud: FakeCloud) -> None:
    """Someone else (an operator, an apply) changes the public read: a new etag."""
    public = cloud.services[PUBLIC]
    cloud.services[PUBLIC] = {**public, "etag": public["etag"] + "x"}


class DeployTest(unittest.TestCase):
    def test_the_first_deploy_verifies_once_updates_both_services_then_checks_dev(self) -> None:
        cloud = FakeCloud([builds_for(NEW)], PLACEHOLDERS)
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual(
            [cloud.commits(), cloud.updated(), cloud.verified, cloud.checked],
            [both(NEW), list(SERVICES), 1, [list(SERVICES)]],
        )
        # Both from the same verified digests.
        self.assertEqual(
            {name: deployed(s).images["app"] for name, s in cloud.services.items()},
            dict.fromkeys(SERVICES, TARGET.ref(CONTEXT, "prod")),
        )

    def test_a_service_already_on_the_target_is_left_and_the_other_deployed(self) -> None:
        # A run that failed between its two updates (the partial deploy): the next one
        # deploys the public read alone, then checks both.
        cloud = FakeCloud(
            [builds_for(NEW)],
            {EDITOR: service_running(NEW, WANTED[EDITOR]), PUBLIC: PLACEHOLDERS[PUBLIC]},
        )
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual(
            [cloud.commits(), cloud.updated(), cloud.verified, cloud.checked],
            [both(NEW), [PUBLIC], 1, [list(SERVICES)]],
        )

    def test_a_revision_that_never_becomes_ready_never_leaves_the_other_service_unchecked(
        self,
    ) -> None:
        # The public read's revision fails its startup probe: the editor, already updated,
        # is checked before the run ends refused, and again by each later run until a
        # newer commit fixes the public read.
        cloud = FakeCloud(
            [builds_for(NEW)],
            PLACEHOLDERS,
            events={("update", 2): rollout_refused(PUBLIC, NEW, WANTED[PUBLIC])},
        )
        with self.assertRaises(Refused) as caught:
            cloud.deploy()
        self.assertEqual(
            caught.exception.format(),
            f"REFUSED (roadmaps runs {NEW}, checked; roadmaps-public updated to {NEW}, its new "
            f"revision not ready): roadmaps-public's new revision did not become ready: probe failed",
        )
        self.assertEqual([cloud.commits(), cloud.checked], [both(NEW), [[EDITOR]]])
        for builds, commit, wanted, updated in (
            (builds_for(NEW), NEW, WANTED, []),
            (builds_for_newer(), NEWER, NEWER_WANTED, [EDITOR]),
        ):
            with self.subTest(commit=commit):
                later = FakeCloud(
                    [builds],
                    cloud.services,
                    events={("update", 2): rollout_refused(PUBLIC, commit, wanted[PUBLIC])},
                )
                with self.assertRaises(Refused) as caught:
                    later.deploy()
                self.assertEqual([later.updated(), later.checked], [updated, [[EDITOR]]])
                self.assertTrue(
                    caught.exception.format().startswith(
                        f"REFUSED (roadmaps runs {commit}, checked"
                    ),
                    caught.exception.format(),
                )

    def test_a_rollout_that_does_not_finish_in_time_is_not_called_not_ready(self) -> None:
        cloud = FakeCloud(
            [builds_for(NEW)],
            PLACEHOLDERS,
            events={("update", 2): RolloutUnfinished("Cloud Run did not finish rolling out")},
        )
        with self.assertRaises(Refused) as caught:
            cloud.deploy()
        self.assertEqual(
            caught.exception.format(),
            f"REFUSED (roadmaps runs {NEW}, checked; roadmaps-public updated to {NEW}, its "
            "rollout not confirmed): Cloud Run did not finish rolling out",
        )

    def test_one_services_refusal_never_leaves_the_other_unchecked(self) -> None:
        for name, other in ((EDITOR, PUBLIC), (PUBLIC, EDITOR)):
            with self.subTest(refused=name):
                services = running(NEW)
                services[name]["latestReadyRevision"] = "rev-00000-old"
                cloud = FakeCloud([builds_for(NEW)], services)
                with self.assertRaises(Refused) as caught:
                    cloud.deploy()
                self.assertEqual(
                    caught.exception.format(),
                    f"REFUSED ({other} runs {NEW}, checked): {name}'s revision for {NEW} never "
                    "became ready; it serves an older one",
                )
                self.assertEqual([cloud.updates, cloud.checked], [[], [[other]]])

    def test_a_service_changed_since_it_was_read_is_never_overwritten(self) -> None:
        # Another deploy-dev deploys NEWER between this one's read and its update: Cloud
        # Run refuses the stale etag, and the next read finds NEWER already running.
        for case, update in (("the first update", 1), ("the second update", 2)):
            with self.subTest(case=case):
                cloud = FakeCloud(
                    [builds_for(NEW), builds_for_newer()],
                    PLACEHOLDERS,
                    events={("update", update): newer_lands("e2")},
                )
                self.assertEqual(cloud.deploy(), 0)
                self.assertEqual(cloud.commits(), both(NEWER))
                self.assertEqual(
                    [len(cloud.updates), cloud.checked], [update - 1, [list(SERVICES)]]
                )

    def test_dev_already_running_the_target_is_checked_again(self) -> None:
        # A run that failed after its update leaves dev on the target unchecked.
        cloud = FakeCloud([builds_for(NEW)], running(NEW))
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual(
            [len(cloud.updates), cloud.verified, cloud.checked], [0, 0, [list(SERVICES)]]
        )

    def test_a_rollout_in_progress_on_either_service_is_left_for_a_later_wake_up(self) -> None:
        for name in SERVICES:
            with self.subTest(service=name):
                services = running(NEW)
                services[name].update(
                    reconciling=True, latestCreatedRevision="r2", latestReadyRevision="r1"
                )
                cloud = FakeCloud([builds_for(NEW)], services)
                self.assertEqual(cloud.deploy(), 0)
                other = [n for n in SERVICES if n != name]
                self.assertEqual([len(cloud.updates), cloud.checked], [0, [other]])

    def test_a_refusal_outranks_a_rollout_in_progress_in_either_order(self) -> None:
        for refused, rolling in ((EDITOR, PUBLIC), (PUBLIC, EDITOR)):
            with self.subTest(refused=refused):
                services = running(NEW)
                services[refused]["latestReadyRevision"] = "rev-00000-old"
                services[rolling].update(reconciling=True, latestCreatedRevision="r2")
                cloud = FakeCloud([builds_for(NEW)], services)
                with self.assertRaisesRegex(Refused, f"{refused}'s revision for {NEW} never"):
                    cloud.deploy()
                self.assertEqual(cloud.updates, [])

    def test_every_way_a_run_ends_checks_what_it_left_on_the_new_commit(self) -> None:
        # roadmaps is updated, then the public read's update conflicts, as someone else
        # changes it; whatever ends the run, roadmaps is checked before it does.
        working = builds_for_newer()
        working["build-prod"][-1]["status"] = "WORKING"

        def rolling_out(cloud: FakeCloud) -> None:
            changed_by_someone_else(cloud)
            cloud.services[PUBLIC]["reconciling"] = True

        conflicts = dict.fromkeys((("update", n) for n in (2, 3, 4)), changed_by_someone_else)
        cases: dict[str, tuple[list[Any], dict[tuple[str, int], Any], int, list[list[str]]]] = {
            "the change still rolling out": (
                [builds_for(NEW)],
                {("update", 2): rolling_out},
                0,
                [[EDITOR]],
            ),
            "a newer commit not yet built": (
                [builds_for(NEW), working],
                {("update", 2): changed_by_someone_else},
                0,
                [[EDITOR]],
            ),
            "a conflict every round": ([builds_for(NEW)], conflicts, 1, [[EDITOR]]),
            "a conflict every later round, after a checked one": (
                [builds_for(NEW), builds_for_newer()],
                dict.fromkeys((("update", n) for n in (4, 5)), changed_by_someone_else),
                0,
                [list(SERVICES), [EDITOR]],
            ),
        }
        for case, (builds, events, status, checked) in cases.items():
            with self.subTest(case=case):
                cloud = FakeCloud(builds, PLACEHOLDERS, events=events)
                try:
                    result = cloud.deploy()
                except Refused as reason:
                    self.assertRegex(reason.format(), r"^REFUSED \(roadmaps runs \w+, checked\)")
                    result = 1
                self.assertEqual([result, cloud.checked], [status, checked])

    def test_a_newer_deploy_landing_after_this_update_supersedes_it(self) -> None:
        cloud = FakeCloud(
            [builds_for(NEW), builds_for_newer()],
            PLACEHOLDERS,
            events={("read_service", 3): newer_lands("e9")},
        )
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual(
            [cloud.commits(), len(cloud.updates), cloud.checked], [both(NEWER), 2, [list(SERVICES)]]
        )

    def test_dev_is_checked_after_a_deploy_even_when_a_newer_build_is_unfinished(self) -> None:
        working = builds_for_newer()
        working["build-prod"][-1]["status"] = "WORKING"
        cloud = FakeCloud([builds_for(NEW), working], PLACEHOLDERS)
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual([cloud.commits(), len(cloud.checked)], [both(NEW), 1])

    def test_main_moving_mid_deploy_deploys_the_newer_commit_too(self) -> None:
        cloud = FakeCloud([builds_for(NEW), builds_for_newer()], PLACEHOLDERS)
        self.assertEqual(cloud.deploy(), 0)
        self.assertEqual(
            [cloud.commits(), len(cloud.updates), cloud.verified, len(cloud.checked)],
            [both(NEWER), 4, 2, 2],
        )

    def test_main_moving_every_round_ends_deployed_and_checked(self) -> None:
        newest = "d" * 40
        cloud = FakeCloud(
            [builds_for(NEW), builds_for_newer(), builds_then(builds_for_newer(), newest, 50)],
            PLACEHOLDERS,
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
            [cloud.commits(), len(cloud.updates), len(cloud.checked)], [both(newest), 6, 3]
        )

    def test_a_service_the_check_gives_no_answer_for_fails_it(self) -> None:
        class Silent(FakeCloud):
            def check(self, names: Sequence[str]) -> Mapping[str, list[str]]:
                super().check(names)
                return {}

        cloud = Silent([builds_for(NEW)], PLACEHOLDERS)
        self.assertEqual(cloud.deploy(), 1)
        self.assertIn("roadmaps-public: its check gave no answer", cloud.last_stderr)

    def test_a_failed_check_fails_the_build_and_ends_with_one_failed_line(self) -> None:
        # After a deploy, and of a commit dev already runs.
        for case, services in (
            ("after a deploy", PLACEHOLDERS),
            ("dev already on it", running(NEW)),
        ):
            with self.subTest(case=case):
                cloud = FakeCloud(
                    [builds_for(NEW)], services, checks=[{PUBLIC: ["/ready answered 503"]}]
                )
                self.assertEqual(cloud.deploy(), 1)
                self.assertEqual(
                    cloud.last_stderr.splitlines()[-1],
                    f"deploy-dev: FAILED (roadmaps runs {NEW}, checked; roadmaps-public runs {NEW}, "
                    "its check failed): post-deploy check: roadmaps-public: /ready answered 503",
                )

    def test_a_service_that_does_not_run_the_target_after_its_update_is_refused(self) -> None:
        # The other service, which does, is checked before the run ends.
        for name, other in ((EDITOR, PUBLIC), (PUBLIC, EDITOR)):
            with self.subTest(service=name):
                cloud = FakeCloud(
                    [builds_for(NEW)],
                    PLACEHOLDERS,
                    events={("read_service", 3): lambda c, n=name: c.services[n]["labels"].clear()},
                )
                with self.assertRaises(Refused) as caught:
                    cloud.deploy()
                self.assertEqual(
                    caught.exception.format(),
                    f"REFUSED ({other} runs {NEW}, checked): {name} does not run {NEW} after its update",
                )
                self.assertEqual(cloud.checked, [[other]])

    def test_an_image_whose_provenance_does_not_verify_is_never_deployed(self) -> None:
        cloud = FakeCloud(
            [builds_for(NEW)],
            PLACEHOLDERS,
            events={("verify_images", 1): Refused("its provenance does not verify")},
        )
        with self.assertRaisesRegex(Refused, "provenance"):
            cloud.deploy()
        self.assertEqual(cloud.updates, [])

    def test_a_service_that_keeps_changing_is_refused_after_three_rounds(self) -> None:
        cloud = FakeCloud(
            [builds_for(NEW)],
            PLACEHOLDERS,
            events={("update", n): Conflict() for n in (1, 2, 3)},
        )
        with self.assertRaisesRegex(Refused, "moved 3 times"):
            cloud.deploy()
        self.assertEqual(cloud.updates, [])

    def test_a_failure_names_what_each_service_runs_as_far_as_this_run_knows(self) -> None:
        # One case per place deploy() sets or clears what it reports each service runs;
        # each service it left on the target unchecked is checked before it ends.
        timed_out = Failed("reading builds for trigger build-prod", "timed out")
        not_found = Failed("describing image ref", "exited 1: NOT_FOUND")
        editor_checked = f"roadmaps runs {NEW}, checked"
        checked = f"FAILED ({editor_checked}; roadmaps-public runs {NEW}, checked)"

        def to_old(cloud: FakeCloud) -> None:
            cloud.services = running(OLD, etag="e5")

        cases: dict[
            str, tuple[Mapping[str, dict[str, Any]], int, dict[tuple[str, int], Any], str]
        ] = {
            "before any update": (
                PLACEHOLDERS,
                1,
                {("read_builds", 1): timed_out},
                "FAILED: reading builds for trigger build-prod: timed out",
            ),
            "the rollout of an accepted update": (
                PLACEHOLDERS,
                1,
                {("update", 1): RolloutFailed("waiting for rollout", "timed out")},
                f"FAILED (roadmaps updated to {NEW}, its rollout not confirmed): waiting for rollout: timed out",
            ),
            "the second service's update refused": (
                PLACEHOLDERS,
                1,
                {("update", 2): Failed("updating service roadmaps-public", "HTTP Error 403")},
                f"FAILED ({editor_checked}): updating roadmaps-public to {NEW}: HTTP Error 403",
            ),
            "the read after an update": (
                PLACEHOLDERS,
                1,
                {("read_service", 3): Failed("reading service roadmaps", "reset")},
                f"{checked}: reading service roadmaps: reset",
            ),
            "a later round, after a checked deploy": (
                PLACEHOLDERS,
                2,
                {("read_builds", 2): timed_out},
                f"{checked}: reading builds for trigger build-prod: timed out",
            ),
            "a later round's update refused": (
                PLACEHOLDERS,
                2,
                {("update", 3): Failed("updating service roadmaps", "HTTP Error 403: Forbidden")},
                f"{checked}: updating roadmaps to {NEWER}: HTTP Error 403: Forbidden",
            ),
            "a later round's update of unknown outcome": (
                PLACEHOLDERS,
                2,
                {
                    ("update", 3): UpdateOutcomeUnknown(
                        "updating service roadmaps", "HTTP Error 504"
                    )
                },
                f"FAILED (roadmaps-public runs {NEW}, checked): updating roadmaps from {NEW} to {NEWER}: HTTP Error 504",
            ),
            "after a newer deploy superseded this one": (
                PLACEHOLDERS,
                2,
                {("read_service", 3): newer_lands("e9"), ("read_builds", 2): timed_out},
                "FAILED: reading builds for trigger build-prod: timed out",
            ),
            "after a newer deploy superseded one service": (
                PLACEHOLDERS,
                2,
                {("read_service", 3): newer_lands("e9", EDITOR), ("read_builds", 2): timed_out},
                f"FAILED (roadmaps-public runs {NEW}, checked): reading builds for trigger build-prod: timed out",
            ),
            "after a conflict on one service, the other is still known": (
                PLACEHOLDERS,
                1,
                {("update", 2): Conflict(), ("read_builds", 2): timed_out},
                f"FAILED ({editor_checked}): reading builds for trigger build-prod: timed out",
            ),
            "after a later round's conflict": (
                PLACEHOLDERS,
                2,
                {("update", 3): Conflict(), ("read_builds", 3): timed_out},
                f"FAILED (roadmaps-public runs {NEW}, checked): reading builds for trigger build-prod: timed out",
            ),
            "after dev changed out of band": (
                PLACEHOLDERS,
                2,
                {("read_service", 5): to_old, ("verify_images", 2): not_found},
                "FAILED: describing image ref: exited 1: NOT_FOUND",
            ),
        }
        for case, (services, commits, events, expected) in cases.items():
            with self.subTest(case=case):
                builds = [builds_for(NEW), builds_for_newer()][:commits]
                cloud = FakeCloud(builds, services, events=events)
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
                    verify_images(TARGET, CONTEXT, load_pinned_key(), "token")
                message = str(caught.exception)
                self.assertTrue(
                    message.startswith(f"{prod}'s provenance does not verify: "), message
                )
                self.assertIn(reason, message)

    def test_each_image_is_verified_against_its_own_build(self) -> None:
        # prod's provenance verifies and the dev-tools image's does not: the second is refused.
        def verify(described: Any, key: Any, expected: Expectation) -> None:
            if expected.digest != TARGET.digests["prod"]:
                raise ProvenanceError("the verified provenance names another image")

        described = {"provenance_summary": {"provenance": []}}
        key = load_pinned_key()
        with (
            mock.patch.object(deploy_dev, "_run", return_value=json.dumps(described)),
            mock.patch.object(deploy_dev, "verify_described", side_effect=verify) as verified,
            contextlib.redirect_stdout(io.StringIO()),
            self.assertRaises(Refused) as caught,
        ):
            verify_images(TARGET, CONTEXT, key, "token")
        tools = TARGET.ref(CONTEXT, "tools")
        message = str(caught.exception)
        self.assertTrue(message.startswith(f"{tools}'s provenance does not verify: "), message)
        repository = "git+https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps"
        self.assertEqual(
            verified.call_args_list,
            [
                mock.call(
                    described,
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


class AccessTokenTest(unittest.TestCase):
    """No gcloud call fetches a token of its own, which would ask for an ID token that
    dev-app-deployer is refused (DEF-080)."""

    def test_the_token_comes_from_the_metadata_server(self) -> None:
        def urlopen(request: urllib.request.Request, timeout: float) -> FakeResponse:
            self.assertEqual(
                request.full_url,
                "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
            )
            self.assertEqual(request.header_items(), [("Metadata-flavor", "Google")])
            return FakeResponse(b'{"access_token": "ya29.token", "expires_in": 3599}')

        with mock.patch.object(urllib.request, "urlopen", urlopen):
            self.assertEqual(access_token(), "ya29.token")

    def test_a_metadata_server_that_fails_is_asked_three_times(self) -> None:
        answer = FakeResponse(b'{"access_token": "ya29.token"}')
        for case, failures in (("then answers", 2), ("and never answers", 3)):
            sleeps: list[float] = []
            errors = [
                make_http_error(deploy_dev.METADATA_TOKEN_URL, 503, "Unavailable", b"")
                for _ in range(failures)
            ]
            with (
                self.subTest(case=case),
                mock.patch.object(urllib.request, "urlopen", side_effect=[*errors, answer]),
            ):
                if failures == 3:
                    self.assertRaises(deploy_dev.Failed, access_token, sleeps.append)
                else:
                    self.assertEqual(access_token(sleeps.append), "ya29.token")
                self.assertEqual(sleeps, [1, 2])

    def test_gcloud_is_given_the_token_and_never_on_its_command_line(self) -> None:
        with tempfile.TemporaryDirectory() as bin_dir:
            gcloud = Path(bin_dir) / "gcloud"
            gcloud.write_text(
                "#!/bin/sh\n"
                """printf '{"token": "%s", "args": "%s"}' "$CLOUDSDK_AUTH_ACCESS_TOKEN" "$*"\n"""
            )
            gcloud.chmod(0o755)
            with (
                mock.patch.dict(os.environ, {"PATH": bin_dir}),
                mock.patch.object(deploy_dev, "verify_described") as verified,
                contextlib.redirect_stdout(io.StringIO()) as stdout,
            ):
                verify_images(TARGET, CONTEXT, load_pinned_key(), "ya29.token")
        described = [call.args[0] for call in verified.call_args_list]
        self.assertEqual([d["token"] for d in described], ["ya29.token"] * len(deploy_dev.IMAGES))
        self.assertNotIn("ya29.token", " ".join(d["args"] for d in described) + stdout.getvalue())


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
        update_service(api, CONTEXT, "roadmaps", {"etag": "e1"}, sleep=lambda _: None)  # type: ignore[arg-type]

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

    def test_a_revision_that_failed_or_never_finished_is_refused_naming_its_service(
        self,
    ) -> None:
        # Only a rollout that never finished is RolloutUnfinished: it may yet become ready.
        for case, reads, unfinished in (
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
                False,
            ),
            ("an older revision serves", [{**ROLLED_OUT, "latestReadyRevision": "r1"}], False),
            ("never finished", [{"reconciling": True}], True),
        ):
            with self.subTest(case=case), self.assertRaisesRegex(Refused, "roadmaps") as caught:
                self.update(FakeRunApi(reads))
            self.assertIs(isinstance(caught.exception, RolloutUnfinished), unfinished)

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
PUBLIC_ORIGIN = "https://roadmaps-public-123.europe-west2.run.app"
DOCUMENT = {
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "cross-origin-opener-policy": "same-origin",
    "strict-transport-security": "max-age=31536000",
}


class FakeIap:
    """The editor's service behind IAP as STY-124 serves it; `change` overrides one answer."""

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


PUBLIC_HEADERS = {
    "access-control-allow-origin": "*",
    "cache-control": "public, max-age=300",
    "link": LICENCE_LINK,
}


class FakePublicIap:
    """The public read's service behind IAP as STY-163 serves it; `change` overrides one
    answer."""

    def __init__(self, **change: tuple[int, Mapping[str, str], bytes]) -> None:
        self.change = change
        self.seen: list[str] = []

    def __call__(
        self, method: str, url: str, headers: Mapping[str, str], body: bytes | None
    ) -> tuple[int, Mapping[str, str], bytes]:
        path = url.removeprefix(PUBLIC_ORIGIN)
        key = f"{method} {path}" + ("" if "Authorization" in headers else " (no JWT)")
        self.seen.append(key)
        if key in self.change:
            return self.change[key]
        if "Authorization" not in headers:
            return 302, {"location": "https://accounts.google.com/o/oauth2/v2/auth?x"}, b""
        if key == "GET /ready":
            return 200, {}, b"{}"
        if key == f"GET {PUBLIC_READ}":
            return 200, PUBLIC_HEADERS, b'{"roadmaps": []}'
        return 404, {}, b""


class PublicSmokeTest(unittest.TestCase):
    def test_the_public_read_as_deployed_passes_every_check_of_s5(self) -> None:
        iap = FakePublicIap()
        self.assertEqual(public_smoke(PUBLIC_ORIGIN, "jwt", iap), [])
        expected_404 = {
            "GET /",
            "GET /api/v1/auth/providers",
            "GET /__dev-oidc/authorize",
            "POST /__dev-oidc/authorize",
            *(f"{m} {p}" for m, p in PUBLIC_BLOCKED if p.startswith("/")),
        }
        self.assertTrue({"POST /_test/reset", "POST /_test/rotate-key"} <= expected_404)
        self.assertEqual(
            set(iap.seen),
            {f"GET {PUBLIC_READ} (no JWT)", "GET /ready", f"GET {PUBLIC_READ}", *expected_404},
        )

    def test_each_failure_is_reported(self) -> None:
        read = f"GET {PUBLIC_READ}"
        cases = {
            "IAP lets an anonymous read through": (
                {f"{read} (no JWT)": (200, PUBLIC_HEADERS, b"")},
                ["IAP let a request with no JWT through: 200"],
            ),
            "/ready fails": ({"GET /ready": (503, {}, b"")}, ["/ready answered 503"]),
            "the public read fails": (
                {read: (500, PUBLIC_HEADERS, b"")},
                [f"{PUBLIC_READ} answered 500"],
            ),
            "no wildcard origin": (
                {read: (200, {**PUBLIC_HEADERS, "access-control-allow-origin": "https://x"}, b"")},
                [f"{PUBLIC_READ}'s access-control-allow-origin is 'https://x', not '*'"],
            ),
            "not cached publicly": (
                {read: (200, {**PUBLIC_HEADERS, "cache-control": "no-store"}, b"")},
                [f"{PUBLIC_READ}'s cache-control is 'no-store', not 'public, max-age=300'"],
            ),
            "no licence": (
                {read: (200, {k: v for k, v in PUBLIC_HEADERS.items() if k != "link"}, b"")},
                [f"{PUBLIC_READ}'s link is None, not {LICENCE_LINK!r}"],
            ),
            "the editor is served": ({"GET /": (200, {}, b"")}, ["GET / answered 200, not 404"]),
            "a sign-in route is served": (
                {"GET /api/v1/auth/providers": (200, {}, b"")},
                ["GET /api/v1/auth/providers answered 200, not 404"],
            ),
            "the sign-in page is served": (
                {"GET /__dev-oidc/authorize": (200, {}, b"")},
                ["GET /__dev-oidc/authorize answered 200, not 404"],
            ),
            "a test hook is served": (
                {"POST /_test/reset": (204, {}, b"")},
                ["POST /_test/reset answered 204, not 404"],
            ),
        }
        for case, (change, problems) in cases.items():
            with self.subTest(case=case):
                self.assertEqual(
                    public_smoke(PUBLIC_ORIGIN, "jwt", FakePublicIap(**change)), problems
                )


class FailureReasonTest(unittest.TestCase):
    """A failure's one line names what failed and why, and never what a secret could be
    in: a command's stdout, a URL's query or an error body that is not Google's own."""

    def test_a_refusal_reports_on_one_line(self) -> None:
        reason = "roadmaps-public's new revision did not become ready: probe\n  failed"
        self.assertEqual(
            Refused(reason).format(),
            "REFUSED: roadmaps-public's new revision did not become ready: probe failed",
        )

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
        for case, answer in (
            ("none", {}),
            ("empty", {"access_token": ""}),
            ("inner newline", {"access_token": "tok-part1\ntok-part2"}),
        ):
            with self.subTest(case=case):
                response = FakeResponse(json.dumps(answer).encode())
                stdout, stderr = io.StringIO(), io.StringIO()
                with (
                    mock.patch.object(urllib.request, "urlopen", return_value=response),
                    contextlib.redirect_stdout(stdout),
                    contextlib.redirect_stderr(stderr),
                ):
                    code = deploy_dev.main(
                        ["--project=p", "--project-number=123", "--region=europe-west2"]
                    )
                self.assertEqual(code, 1)
                self.assertEqual(
                    stderr.getvalue(),
                    "deploy-dev: FAILED: getting access token: the metadata server gave an empty or malformed token\n",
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
            mock.patch.object(deploy_dev, "access_token", return_value="token"),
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
        real["sign_jwt"] = mock.Mock(side_effect=lambda google, context, origin: f"jwt:{origin}")
        smokes = SmokesRecording({"public": ["/ready answered 503"]})

        def deploy(context: Context, containers: Mapping[str, Any], **seams: Any) -> int:
            self.assertEqual((context, containers), (CONTEXT, CONTAINERS))
            self.assertIs(seams.pop("is_ancestor"), IS_ANCESTOR)
            seams.pop("read_builds")()
            seams.pop("read_service")(PUBLIC)
            seams.pop("verify_images")(TARGET)
            seams.pop("update")(PUBLIC, {"etag": "e"})
            self.assertEqual(
                seams.pop("check")([EDITOR, PUBLIC]),
                {EDITOR: [], PUBLIC: ["/ready answered 503"]},
            )
            self.assertEqual(seams, {}, "a seam this test does not follow")
            return 0

        with (
            mock.patch.multiple(deploy_dev, **real),
            mock.patch.dict(deploy_dev.SMOKES, smokes.stubs),
        ):
            self.assertEqual(self.main(TRIGGERS, deploy), (0, ""))
        google = real["read_builds"].call_args.args[0]
        self.assertEqual(google.token, "token")
        real["read_builds"].assert_called_once_with(google, CONTEXT)
        real["read_service"].assert_called_once_with(google, CONTEXT, PUBLIC)
        real["verify_images"].assert_called_once_with(TARGET, CONTEXT, load_pinned_key(), "token")
        real["update_service"].assert_called_once_with(google, CONTEXT, PUBLIC, {"etag": "e"})
        # Each service takes its own mode's check, at its own origin, with a JWT signed
        # for that origin, over the real HTTP seam.
        self.assertEqual(
            smokes.calls,
            [
                ("editor", ORIGIN, f"jwt:{ORIGIN}", deploy_dev.http_request),
                ("public", PUBLIC_ORIGIN, f"jwt:{PUBLIC_ORIGIN}", deploy_dev.http_request),
            ],
        )


class SmokesRecording:
    """Stand-in post-deploy checks by mode, recording each call and answering `problems`."""

    def __init__(self, problems: Mapping[str, list[str]]) -> None:
        self.calls: list[tuple[str, str, str, Any]] = []
        self.stubs = {mode: self._stub(mode, problems.get(mode, [])) for mode in deploy_dev.SMOKES}

    def _stub(self, mode: str, problems: list[str]) -> Callable[[str, str, Any], list[str]]:
        def smoke(origin: str, jwt: str, request: Any) -> list[str]:
            self.calls.append((mode, origin, jwt, request))
            return list(problems)

        return smoke


class CheckServicesTest(unittest.TestCase):
    def test_a_failure_checking_one_service_never_hides_the_others_problems(self) -> None:
        def sign(google: Any, context: Context, origin: str) -> str:
            if origin == PUBLIC_ORIGIN:
                raise Failed("signing IAP JWT", "response lacked signedJwt")
            return "jwt"

        smokes = SmokesRecording({"editor": ["/ready answered 503"]})
        with (
            mock.patch.object(deploy_dev, "sign_jwt", sign),
            mock.patch.dict(deploy_dev.SMOKES, smokes.stubs),
        ):
            problems = check_services(CONTEXT, None, None, [EDITOR, PUBLIC])  # type: ignore[arg-type]
        self.assertEqual(
            problems,
            {
                EDITOR: ["/ready answered 503"],
                PUBLIC: ["signing IAP JWT: response lacked signedJwt"],
            },
        )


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
