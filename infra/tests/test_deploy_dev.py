"""deploy-dev's choices (STY-119 D18, D21, D27, D28): which commit it deploys, when it
refuses, the update it runs and the post-deploy check through IAP."""

from __future__ import annotations

import json
import unittest
from collections.abc import Mapping
from pathlib import Path
from typing import Any

import support  # noqa: F401 - puts the scripts on the path
from deploy_dev import (
    BLOCKED,
    Context,
    Deployed,
    NotReady,
    Refused,
    Target,
    check_triggers,
    choose,
    deployed,
    gate,
    smoke,
    update_command,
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

        cases = {
            "build-prod from another trigger": changed("build-prod", buildTriggerId="t-other"),
            "build-prod as another account": changed("build-prod", serviceAccount=sa("dev-tools-builder")),
            "build-prod from another config": substitution("build-prod", "TRIGGER_BUILD_CONFIG_PATH", "cloudbuild.yaml"),
            "build-prod off main": substitution("build-prod", "BRANCH_NAME", "feature"),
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

    def test_the_service_is_read_as_its_label_images_and_etag(self) -> None:
        service = {
            "etag": "e1",
            "labels": {"roadmaps-commit": OLD},
            "template": {"containers": [{"name": "postgres", "image": "pg"}, {"name": "app", "image": "a"}]},
        }
        self.assertEqual(deployed(service), Deployed(OLD, {"postgres": "pg", "app": "a"}, "e1"))


class UpdateTest(unittest.TestCase):
    def test_each_container_takes_its_verified_image_and_containers_json_command(self) -> None:
        command = update_command(TARGET, CONTEXT, CONTAINERS)
        self.assertEqual(command[:7], ["gcloud", "run", "services", "update", "roadmaps", "--project=p", "--region=europe-west2"])
        self.assertIn(f"--image={PROD}@sha256:{'b' * 64}", command)
        app = command.index("--container=app")
        self.assertEqual(
            command[app : app + 4],
            ["--container=app", f"--image={PROD}@sha256:{'b' * 64}", "--command=python,-m,roadmaps_api.server", "--args=--host,127.0.0.1,--port,8000"],
        )
        oidc = command.index("--container=dev-oidc")
        self.assertEqual(command[oidc + 1 : oidc + 4], [f"--image={TOOLS}@sha256:{'d' * 63}b", "--command=python,-m,tools.dev_start", "--args="])
        self.assertEqual(command[-1], f"--update-labels=roadmaps-commit={NEW}")
        self.assertNotIn("--container=postgres", command)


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
