"""deploy-dev: deploys main's newest verified images to `dev` (STY-119 D18, D21, D22, D27, D28).

Woken by the relay of Cloud Build's topic (DEF-047) when an upstream build succeeds, it
treats the message as a wake-up alone and reads everything again from the Cloud Build API:

1. The newest build-prod run, as main's commit to deploy, and the same commit's
   build-dev-tools and infra-apply runs, each from its own trigger, as its own service
   account and from its repo-tracked config; the policy-check run tagged with that
   infra-apply build; and the latest policy-check of all, scheduled ones included.
   Anything not yet finished leaves `dev` as it is, for a later wake-up.
2. The commit each of `dev`'s services runs, `roadmaps` (the editor) and
   `roadmaps-public` (the public read), from its label: the target must be on main and
   descend from it, or the service must still run its pinned placeholder (first deploy).
3. Each digest's SLSA v1.0 provenance, verified against the pinned key (provenance.py),
   once per commit, before any service is updated.
4. Each update, of the services not yet on the target, from the same verified digests,
   sent with the etag of the service as it was read, so Cloud Run refuses it if anything
   changed the service since: then everything is read again. It waits by reading the
   service, which dev-app-deployer may, until Cloud Run has rolled out. A run that fails
   between two updates leaves the services on different commits until the next run.
5. The post-deploy check through IAP of each service on the target, with a JWT
   dev-app-deployer signs as itself for each: after the updates; whenever `dev` already
   runs the target, so a run that failed after its update is checked by the next; and
   before the run ends, however it ends (waiting, refused or failed), of each service it
   left on the target unchecked, so one service's refusal, wait or conflict never leaves
   the other running unchecked. Then the newest commit is read again, and deployed in
   turn if main moved.

    deploy_dev.py --project <id> --project-number <number> --region <region>

Standard library, git, openssl and gcloud only; its unit tests are
infra/tests/test_deploy_dev.py.
"""

from __future__ import annotations

import argparse
import contextlib
import enum
import http.client
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Generator, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, NamedTuple

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(ROOT / "scripts" / "container"))

# Imported after the path is set: STY-124's and STY-163's blocked paths, one list for
# each service's checks, in Docker and here.
from dev_stack_checks import BLOCKED, LICENCE_LINK, PUBLIC_BLOCKED, PUBLIC_READ
from provenance import Expectation, PinnedKey, ProvenanceError, verify_described

GITHUB = "https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps.git"
PROVENANCE_REPOSITORY = "git+https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps"
COMMIT_LABEL = "roadmaps-commit"
PIPELINE_PATH = ROOT / "infra" / "cloudbuild" / "pipeline.json"
# Each service's containers, containers/<service>.json.
CONTAINERS = ROOT / "infra" / "envs" / "dev" / "containers"
PINNED_KEY = ROOT / "infra" / "cloudbuild" / "provenance-key.json"
METADATA_TOKEN_URL = (
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
)

REPO_TRIGGER_NAMES = ("infra-apply", "build-prod", "build-dev-tools")
POLICY_TRIGGERS = ("policy-check", "policy-check-schedule")
IMAGES = {
    "prod": ("build-prod", "roadmaps", "roadmaps"),
    "tools": ("build-dev-tools", "roadmaps-dev-tools", "roadmaps-dev-tools"),
}
MAX_ROUNDS = 3
REASON_LIMIT = 500
ERROR_BODY_LIMIT = 65536

Build = Mapping[str, Any]


class NotReady(Exception):
    """Nothing to deploy yet: a later wake-up deploys it."""


class Conflict(Exception):
    """The service changed since it was read, so Cloud Run refused the update."""


class Status(enum.Enum):
    """How far this run got with a service: the words its failure line uses."""

    UPDATED = "updated to {commit}, its rollout not confirmed"
    NOT_READY = "updated to {commit}, its new revision not ready"
    UNCHECKED = "runs {commit}, not yet checked"
    CHECKED = "runs {commit}, checked"
    CHECK_FAILED = "runs {commit}, its check failed"


class Running(NamedTuple):
    """What this run knows one service runs."""

    commit: str
    status: Status


@dataclass(frozen=True)
class DeployState:
    """What this run knows each service runs, by name, in the order they deploy."""

    services: Mapping[str, Running]

    def label(self) -> str:
        return "; ".join(
            f"{name} {running.status.value.format(commit=running.commit)}"
            for name, running in self.services.items()
        )


class Refused(Exception):
    """deploy-dev refuses to deploy: `dev` stays as it is, and the build fails."""

    def __init__(self, reason: str, *, state: DeployState | None = None) -> None:
        self.reason = reason
        self.state = state
        super().__init__(reason)

    def format(self) -> str:
        if self.state is not None:
            return f"REFUSED ({self.state.label()}): {_one_line(self.reason)}"
        return f"REFUSED: {_one_line(self.reason)}"


class RolloutUnfinished(Refused):
    """Cloud Run did not finish rolling out an accepted update in time."""


def _one_line(text: str) -> str:
    return " ".join(text.split())


def _tail_line(text: str, limit: int = REASON_LIMIT) -> str:
    """One line from `text`, keeping the tail where gcloud/git put their error."""
    collapsed = _one_line(text)
    if len(collapsed) <= limit:
        return collapsed
    return "…" + collapsed[-(limit - 1) :]


def _describe_error(error: BaseException) -> str:
    if isinstance(error, urllib.error.URLError) and isinstance(error.reason, BaseException):
        reason = _tail_line(str(error.reason)) or type(error.reason).__name__
        return f"<urlopen error {reason}>"
    return _tail_line(str(error)) or type(error).__name__


def _close_quietly(error: urllib.error.HTTPError) -> None:
    if error.fp is not None:
        with contextlib.suppress(OSError, http.client.HTTPException):
            error.close()


class Failed(Exception):
    """An external read, command or local file failed: deploy-dev logs one reason and exits 1."""

    def __init__(self, action: str, detail: str, *, state: DeployState | None = None) -> None:
        self.action = action
        self.detail = detail
        self.state = state
        super().__init__(self.format())

    def format(self) -> str:
        action = _one_line(self.action)
        detail = _one_line(self.detail) or "unknown error"
        if self.state is not None:
            return f"FAILED ({self.state.label()}): {action}: {detail}"
        return f"FAILED: {action}: {detail}"


class HttpFailed(Failed):
    """A Google API call answered with an HTTP error status."""

    def __init__(self, action: str, detail: str, status: int) -> None:
        self.status = status
        super().__init__(action, detail)


class UpdateOutcomeUnknown(Failed):
    """A Cloud Run PATCH failed without a 4xx refusal; the update may have applied."""


class RolloutFailed(Failed):
    """A read failed while waiting for Cloud Run to roll out an accepted update."""


@dataclass(frozen=True)
class Pipeline:
    """The pipeline's names, which the Terraform that makes the triggers and services reads
    too. `services` maps each mode to its service's name, in the order they deploy
    (SMOKES's)."""

    services: Mapping[str, str]
    terminal: frozenset[str]
    repo_triggers: Mapping[str, tuple[str, str]]
    policy_checker: str


def _read_json_object(path: Path, what: str) -> Mapping[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as error:
        raise Failed(f"reading {what}", _describe_error(error)) from None
    if not isinstance(data, Mapping):
        raise Failed(f"reading {what}", "expected a JSON object")
    return data


def load_pipeline(path: Path = PIPELINE_PATH) -> Pipeline:
    data = _read_json_object(path, path.name)
    services = data.get("services")
    terminal = data.get("terminal_statuses")
    triggers = data.get("triggers")
    if (
        not isinstance(services, Mapping)
        or set(services) != set(SMOKES)
        or not all(isinstance(name, str) and name for name in services.values())
        or len(set(services.values())) != len(SMOKES)
    ):
        raise Failed(f"reading {path.name}", "missing or invalid 'services'")
    if (
        not isinstance(terminal, list)
        or "SUCCESS" not in terminal
        or not all(isinstance(s, str) and s for s in terminal)
    ):
        raise Failed(f"reading {path.name}", "missing or invalid 'terminal_statuses'")
    if not isinstance(triggers, Mapping):
        raise Failed(f"reading {path.name}", "missing or invalid 'triggers'")
    repo_triggers: dict[str, tuple[str, str]] = {}
    for name in REPO_TRIGGER_NAMES:
        entry = triggers.get(name)
        if not isinstance(entry, Mapping):
            raise Failed(f"reading {path.name}", f"missing trigger {name!r}")
        account, config = entry.get("service_account"), entry.get("config")
        if not isinstance(account, str) or not account or not isinstance(config, str) or not config:
            raise Failed(f"reading {path.name}", f"invalid trigger {name!r}")
        repo_triggers[name] = (account, config)
    policy = triggers.get("policy-check")
    policy_checker = policy.get("service_account") if isinstance(policy, Mapping) else None
    if not isinstance(policy_checker, str) or not policy_checker:
        raise Failed(f"reading {path.name}", "missing or invalid 'policy-check' trigger")
    return Pipeline(
        {mode: services[mode] for mode in SMOKES},
        frozenset(terminal),
        repo_triggers,
        policy_checker,
    )


def load_containers(
    pipeline: Pipeline, directory: Path = CONTAINERS
) -> dict[str, Mapping[str, Any]]:
    """Each service's containers, by its name."""
    return {
        name: _load_service_containers(directory / f"{name}.json")
        for name in pipeline.services.values()
    }


def _load_service_containers(path: Path) -> Mapping[str, Any]:
    data = _read_json_object(path, path.name)
    placeholder = data.get("placeholder")
    deployed_specs = data.get("deployed")
    if not isinstance(placeholder, str) or not placeholder:
        raise Failed(f"reading {path.name}", "missing or invalid 'placeholder'")
    if not isinstance(deployed_specs, Mapping) or not deployed_specs:
        raise Failed(f"reading {path.name}", "missing or invalid 'deployed'")
    for name, spec in deployed_specs.items():
        if (
            not isinstance(name, str)
            or not isinstance(spec, Mapping)
            or spec.get("image") not in IMAGES
            or not isinstance(spec.get("command"), list)
            or not all(isinstance(part, str) for part in spec["command"])
            or not isinstance(spec.get("args"), list)
            or not all(isinstance(part, str) for part in spec["args"])
        ):
            raise Failed(f"reading {path.name}", f"invalid container spec {name!r}")
    return data


def load_pinned_key(path: Path = PINNED_KEY) -> PinnedKey:
    try:
        key = PinnedKey.load(str(path))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError, KeyError, TypeError) as error:
        raise Failed(f"reading {path.name}", _describe_error(error)) from None
    if not all(
        isinstance(v, str) for v in (key.kms_key, key.public_key_sha256, key.public_key_pem)
    ):
        raise Failed(f"reading {path.name}", "key fields must be strings")
    return key


@dataclass(frozen=True)
class Context:
    project: str
    project_number: str
    region: str
    triggers: Mapping[str, Mapping[str, Any]]
    pipeline: Pipeline

    def email(self, account: str) -> str:
        return f"{account}@{self.project}.iam.gserviceaccount.com"

    @property
    def services(self) -> list[str]:
        return list(self.pipeline.services.values())

    def origin(self, service: str) -> str:
        """The service's own origin, as infra/envs/dev/ gives its app (and the editor's mock)."""
        return f"https://{service}-{self.project_number}.{self.region}.run.app"

    def image(self, kind: str) -> str:
        _, repository, image = IMAGES[kind]
        return f"{self.region}-docker.pkg.dev/{self.project}/{repository}/{image}"


@dataclass(frozen=True)
class Target:
    commit: str
    builds: Mapping[str, Build]
    digests: Mapping[str, str]

    def ref(self, context: Context, kind: str) -> str:
        return f"{context.image(kind)}@sha256:{self.digests[kind]}"


def _runs_as(resource: Mapping[str, Any], account: str, context: Context) -> bool:
    service_account = resource.get("serviceAccount")
    return isinstance(service_account, str) and service_account.endswith(
        f"/{context.email(account)}"
    )


def _mapping(value: Any) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}


def check_triggers(context: Context) -> None:
    """Each trigger runs as its own service account and from its own config."""
    problems = []
    for name, (account, path) in context.pipeline.repo_triggers.items():
        trigger = context.triggers[name]
        if not _runs_as(trigger, account, context):
            problems.append(f"{name} does not run as {account}")
        if trigger.get("filename") != path:
            problems.append(f"{name} does not run {path}")
    for name in POLICY_TRIGGERS:
        if not _runs_as(context.triggers[name], context.pipeline.policy_checker, context):
            problems.append(f"{name} does not run as {context.pipeline.policy_checker}")
    if problems:
        raise Refused("; ".join(problems))


def _created(build: Build) -> tuple[str, int]:
    """createTime, ordered: the seconds as written, then the fraction, whatever its digits."""
    stamp = str(build.get("createTime", "")).removesuffix("Z")
    seconds, _, fraction = stamp.partition(".")
    return seconds, int((fraction + "000000000")[:9])


def _newest(builds: Iterable[Build]) -> list[Build]:
    return sorted(builds, key=_created, reverse=True)


def _commit(build: Build) -> str:
    return str(_mapping(build.get("substitutions")).get("COMMIT_SHA", ""))


def _check_upstream(build: Build, name: str, context: Context) -> None:
    account, path = context.pipeline.repo_triggers[name]
    substitutions = _mapping(build.get("substitutions"))
    problems = [
        what
        for what, ok in (
            (f"is not {name}'s", build.get("buildTriggerId") == context.triggers[name].get("id")),
            (f"did not run as {account}", _runs_as(build, account, context)),
            (f"did not run {path}", substitutions.get("TRIGGER_BUILD_CONFIG_PATH") == path),
            ("did not build main", substitutions.get("BRANCH_NAME") == "main"),
        )
        if not ok
    ]
    if problems:
        raise Refused(f"{name} build {build.get('id')} " + ", ".join(problems))


def _for_commit(builds: Sequence[Build], name: str, commit: str, context: Context) -> Build:
    matching = [b for b in _newest(builds) if _commit(b) == commit]
    if not matching:
        raise NotReady(f"no {name} run for {commit} yet")
    build = matching[0]
    if build.get("status") != "SUCCESS":
        raise NotReady(f"{name} build {build.get('id')} for {commit} is {build.get('status')}")
    _check_upstream(build, name, context)
    return build


def _digest(build: Build, image: str) -> str:
    images = _mapping(build.get("results")).get("images")
    for result in images if isinstance(images, list) else []:
        if not isinstance(result, Mapping):
            continue
        name, digest = result.get("name", ""), result.get("digest", "")
        if (
            isinstance(name, str)
            and isinstance(digest, str)
            and name.split(":")[0] == image
            and digest.startswith("sha256:")
        ):
            return digest.removeprefix("sha256:")
    raise Refused(f"build {build.get('id')} published no {image}")


def choose(builds: Mapping[str, Sequence[Build]], context: Context) -> Target:
    """The newest main commit whose every build and policy-check succeeded."""
    runs = _newest(builds["build-prod"])
    if not runs:
        raise NotReady("build-prod has never run")
    # The newest run's commit; _for_commit waits for that run to succeed.
    commit = _commit(runs[0])
    chosen = {
        name: _for_commit(builds[name], name, commit, context)
        for name in context.pipeline.repo_triggers
    }

    infra_id = chosen["infra-apply"].get("id")
    policy_runs = [b for name in POLICY_TRIGGERS for b in builds[name]]
    tied = [
        b
        for b in _newest(policy_runs)
        if isinstance(b.get("tags"), list) and f"infra-apply-{infra_id}" in b["tags"]
    ]
    if not tied or tied[0].get("status") != "SUCCESS":
        state = tied[0].get("status") if tied else "not run"
        raise NotReady(f"policy-check for infra-apply {infra_id} is {state}")
    policy = tied[0]
    if (
        policy.get("buildTriggerId") != context.triggers["policy-check"].get("id")
        or not _runs_as(policy, context.pipeline.policy_checker, context)
        or _mapping(policy.get("substitutions")).get("_INFRA_BUILD_ID") != infra_id
    ):
        raise Refused(
            f"policy-check build {policy.get('id')} is not policy-check's run for infra-apply {infra_id}"
        )
    finished = [b for b in _newest(policy_runs) if b.get("status") in context.pipeline.terminal]
    if finished[0].get("status") != "SUCCESS":
        raise Refused(
            f"the latest policy-check, {finished[0].get('id')}, is {finished[0].get('status')}"
        )
    chosen["policy-check"] = policy

    digests = {
        kind: _digest(chosen[name], context.image(kind)) for kind, (name, _, _) in IMAGES.items()
    }
    return Target(commit, chosen, digests)


@dataclass(frozen=True)
class Deployed:
    commit: str | None
    images: Mapping[str, str]
    etag: str
    # Whether the revision the template last made is the one ready to serve, once Cloud
    # Run has finished rolling out (both fields are transient while it reconciles).
    ready: bool = True
    reconciling: bool = False

    def runs(self, commit: str, wanted: Mapping[str, str]) -> bool:
        """Whether it runs `commit`, with each of `wanted`'s images."""
        return self.commit == commit and all(self.images.get(n) == r for n, r in wanted.items())


def deployed(service: Mapping[str, Any]) -> Deployed:
    raw_containers = _mapping(service.get("template")).get("containers")
    containers = raw_containers if isinstance(raw_containers, list) else []
    commit = _mapping(service.get("labels")).get(COMMIT_LABEL)
    return Deployed(
        commit=commit if isinstance(commit, str) else None,
        images={c.get("name"): c.get("image", "") for c in containers if isinstance(c, Mapping)},
        etag=str(service.get("etag", "")),
        ready=bool(service.get("latestReadyRevision"))
        and service.get("latestReadyRevision") == service.get("latestCreatedRevision"),
        reconciling=service.get("reconciling") is True,
    )


def wanted_images(
    target: Target, context: Context, containers: Mapping[str, Any]
) -> dict[str, str]:
    return {
        name: target.ref(context, spec["image"]) for name, spec in containers["deployed"].items()
    }


def gate(
    service: str,
    target: Target,
    current: Deployed,
    wanted: Mapping[str, str],
    placeholder: str,
    is_ancestor: Callable[[str, str], bool],
) -> bool:
    """Whether to deploy to `service`: False when it already runs the target; Refused when it
    may not; NotReady while Cloud Run is still rolling a revision of it out."""
    if current.reconciling:
        raise NotReady(f"Cloud Run is still rolling out a revision of {service}")
    if current.runs(target.commit, wanted):
        if not current.ready:
            raise Refused(
                f"{service}'s revision for {target.commit} never became ready; it serves an older one"
            )
        return False
    if not is_ancestor(target.commit, "main"):
        raise Refused(f"{target.commit} is not on main")
    if current.commit is None:
        if all(current.images.get(name, "").endswith(f"/{placeholder}") for name in wanted):
            return True
        raise Refused(f"{service} runs images with no recorded commit, and not the placeholder")
    if not is_ancestor(current.commit, target.commit):
        raise Refused(
            f"{target.commit} does not descend from {current.commit}, which {service} runs"
        )
    return True


def updated_service(
    service: Mapping[str, Any], target: Target, context: Context, containers: Mapping[str, Any]
) -> dict[str, Any]:
    """The service as read, with each application container's verified image, command and
    arguments from its containers/<service>.json and the commit's label, and the etag it
    was read with. Everything Terraform set stays as it was read."""
    body = json.loads(json.dumps(service))
    # A revision named in the template would be named twice; Cloud Run names the new one.
    body.get("template", {}).pop("revision", None)
    for container in body.get("template", {}).get("containers", []):
        spec = containers["deployed"].get(container.get("name"))
        if spec:
            container.update(
                image=target.ref(context, spec["image"]), command=spec["command"], args=spec["args"]
            )
    body.setdefault("labels", {})[COMMIT_LABEL] = target.commit
    return body


class _Restart(Exception):
    """A service changed since it was read, or a newer deploy superseded this one's update:
    the round starts again from the builds."""


class _Known:
    """What this run knows each service runs, for its failure line and its checks."""

    def __init__(self, services: Sequence[str]) -> None:
        self._order = list(services)
        self._running: dict[str, Running] = {}

    def get(self, name: str) -> Running | None:
        return self._running.get(name)

    def record(self, name: str, commit: str, status: Status) -> None:
        self._running[name] = Running(commit, status)

    def mark(self, name: str, status: Status) -> None:
        """Records how far this run got with a service it knows the commit of."""
        self._running[name] = self._running[name]._replace(status=status)

    def forget(self, name: str) -> None:
        self._running.pop(name, None)

    def keep_current(self, current: Mapping[str, Deployed]) -> None:
        """Forgets each service found running another commit than this run knew."""
        for name, running in list(self._running.items()):
            if current[name].commit != running.commit:
                self.forget(name)

    def having(self, status: Status) -> list[str]:
        return [n for n in self._order if n in self._running and self._running[n].status is status]

    def state(self) -> DeployState | None:
        known = {n: self._running[n] for n in self._order if n in self._running}
        return DeployState(known) if known else None


@dataclass(frozen=True)
class _Seams:
    read_builds: Callable[[], Mapping[str, Sequence[Build]]]
    read_service: Callable[[str], Mapping[str, Any]]
    verify_images: Callable[[Target], None]
    update: Callable[[str, Mapping[str, Any]], None]
    is_ancestor: Callable[[str, str], bool]
    check: Callable[[Sequence[str]], Mapping[str, list[str]]]


def deploy(
    context: Context,
    containers: Mapping[str, Mapping[str, Any]],
    *,
    read_builds: Callable[[], Mapping[str, Sequence[Build]]],
    read_service: Callable[[str], Mapping[str, Any]],
    verify_images: Callable[[Target], None],
    update: Callable[[str, Mapping[str, Any]], None],
    is_ancestor: Callable[[str, str], bool],
    check: Callable[[Sequence[str]], Mapping[str, list[str]]],
) -> int:
    """Deploys main's newest ready commit to every service of `dev` from the same verified
    digests, then checks each. However the run ends, deployed, waiting, refused or failed,
    it first checks each service it left on the new commit unchecked; Refused and Failed
    propagate carrying what it knows each service runs. `check` returns each named
    service's problems and raises nothing. Returns the build's exit status."""
    seams = _Seams(read_builds, read_service, verify_images, update, is_ancestor, check)
    known = _Known(context.services)
    try:
        status = _rounds(context, containers, seams, known)
    except Refused as reason:
        _check_unchecked(known, check)
        raise Refused(reason.reason, state=known.state()) from None
    except Failed as error:
        _check_unchecked(known, check)
        raise Failed(error.action, error.detail, state=known.state()) from None
    return _check_and_report(known, check) or status


def _rounds(
    context: Context,
    containers: Mapping[str, Mapping[str, Any]],
    seams: _Seams,
    known: _Known,
) -> int:
    """Up to MAX_ROUNDS rounds, each deploying the newest ready commit to the services not
    yet on it and checking them; the exit status, recording progress in `known`."""
    deployed_and_checked = False
    for _ in range(MAX_ROUNDS):
        try:
            target = choose(seams.read_builds(), context)
        except NotReady as reason:
            print(f"deploy-dev: nothing to deploy: {reason}")
            return 0
        services = {name: seams.read_service(name) for name in context.services}
        current = {name: deployed(service) for name, service in services.items()}
        known.keep_current(current)
        wanted = {
            name: wanted_images(target, context, containers[name]) for name in context.services
        }
        deploying, waits, refusals = [], [], []
        for name in context.services:
            try:
                if gate(
                    name,
                    target,
                    current[name],
                    wanted[name],
                    containers[name]["placeholder"],
                    seams.is_ancestor,
                ):
                    deploying.append(name)
                elif name not in known.having(Status.CHECKED):
                    known.record(name, target.commit, Status.UNCHECKED)
            except Refused as reason:
                refusals.append(reason.reason)
            except NotReady as reason:
                waits.append(str(reason))
        # A refusal outranks a wait: a service still rolling out never hides another's.
        if refusals:
            raise Refused("; ".join(refusals))
        if waits:
            print(f"deploy-dev: nothing to deploy yet: {'; '.join(waits)}")
            return 0
        if not deploying:
            if len(known.having(Status.CHECKED)) == len(context.services):
                return 0
            print(f"deploy-dev: dev already runs {target.commit}; checking it")
            return _check_and_report(known, seams.check)
        seams.verify_images(target)
        try:
            for name in deploying:
                body = updated_service(services[name], target, context, containers[name])
                _update(name, body, target.commit, seams.update, known)
            _confirm(deploying, target, wanted, seams, known)
        except _Restart:
            continue
        print(f"deploy-dev: deployed {target.commit} to {', '.join(deploying)}")
        if _check_and_report(known, seams.check):
            return 1
        deployed_and_checked = True
    if deployed_and_checked:
        # Deployed and checked, while main kept moving: a later wake-up deploys the rest.
        return 0
    raise Refused(f"dev or main moved {MAX_ROUNDS} times while deploy-dev deployed")


def _check_unchecked(
    known: _Known, check: Callable[[Sequence[str]], Mapping[str, list[str]]]
) -> list[str]:
    """Checks each service known to run its commit unchecked, recording the outcome: their
    problems, each named by its service."""
    names = known.having(Status.UNCHECKED)
    if not names:
        return []
    found = check(names)
    problems = []
    for name in names:
        answer = found.get(name)
        mine = [
            f"{name}: {problem}"
            for problem in (answer if answer is not None else ["its check gave no answer"])
        ]
        for problem in mine:
            print(f"deploy-dev: post-deploy check FAILED: {problem}", file=sys.stderr)
        known.mark(name, Status.CHECK_FAILED if mine else Status.CHECKED)
        problems += mine
    if not problems:
        print(f"deploy-dev: the post-deploy check of {', '.join(names)} through IAP passed")
    return problems


def _check_and_report(
    known: _Known, check: Callable[[Sequence[str]], Mapping[str, list[str]]]
) -> int:
    """Checks each service left unchecked, ending a failed check with one FAILED line that
    names what each service runs: the exit status."""
    problems = _check_unchecked(known, check)
    if not problems:
        return 0
    summary = Failed("post-deploy check", _tail_line("; ".join(problems)), state=known.state())
    print(f"deploy-dev: {summary.format()}", file=sys.stderr)
    return 1


def _update(
    name: str,
    body: Mapping[str, Any],
    commit: str,
    update: Callable[[str, Mapping[str, Any]], None],
    known: _Known,
) -> None:
    """Updates one service to `commit`, recording in `known` how far it got."""
    try:
        update(name, body)
    except Conflict:
        print(f"deploy-dev: {name} changed since it was read; reading everything again")
        known.forget(name)
        raise _Restart from None
    except RolloutUnfinished:
        known.record(name, commit, Status.UPDATED)
        raise
    except Refused:
        known.record(name, commit, Status.NOT_READY)
        raise
    except RolloutFailed:
        known.record(name, commit, Status.UPDATED)
        raise
    except UpdateOutcomeUnknown as error:
        before = known.get(name)
        known.forget(name)
        action = (
            f"updating {name} from {before.commit} to {commit}"
            if before is not None
            else f"updating {name} to {commit}"
        )
        raise Failed(action, error.detail) from None
    except Failed as error:
        raise Failed(f"updating {name} to {commit}", error.detail) from None
    known.record(name, commit, Status.UNCHECKED)


def _confirm(
    deploying: Sequence[str],
    target: Target,
    wanted: Mapping[str, Mapping[str, str]],
    seams: _Seams,
    known: _Known,
) -> None:
    """Each updated service runs the target after its update. One a newer deploy already
    replaced, or one that runs anything else, is forgotten, the others kept: _Restart for
    the first, Refused for the second."""
    superseded, refused = [], []
    for name in deploying:
        after = deployed(seams.read_service(name))
        if after.runs(target.commit, wanted[name]):
            continue
        known.forget(name)
        if (
            after.commit
            and after.commit != target.commit
            and seams.is_ancestor(target.commit, after.commit)
        ):
            print(
                f"deploy-dev: superseded: {name} already runs {after.commit}, which descends from {target.commit}"
            )
            superseded.append(name)
        else:
            refused.append(f"{name} does not run {target.commit} after its update")
    if refused:
        raise Refused("; ".join(refused))
    if superseded:
        raise _Restart


# The post-deploy check (STY-119 D28) ------------------------------------------------

Request = Callable[
    [str, str, Mapping[str, str], bytes | None], tuple[int, Mapping[str, str], bytes]
]


def _iap_refuses(origin: str, path: str, request: Request) -> list[str]:
    """IAP refuses a request with no JWT, or sends it to Google's sign-in."""
    status, headers, _ = request("GET", f"{origin}{path}", {}, None)
    if status not in (302, 401, 403) or (
        status == 302 and not headers.get("location", "").startswith("https://accounts.google.com/")
    ):
        return [f"IAP let a request with no JWT through: {status}"]
    return []


def _blocked(
    origin: str, auth: Mapping[str, str], blocked: Iterable[tuple[str, str]], request: Request
) -> list[str]:
    problems = []
    for method, path in blocked:
        if path.startswith("/"):
            status, _, _ = request(
                method, f"{origin}{path}", auth, b"" if method == "POST" else None
            )
            if status != 404:
                problems.append(f"{method} {path} answered {status}, not 404")
    return problems


def smoke(origin: str, jwt: str, request: Request) -> list[str]:
    """The editor's service through IAP: refused without a JWT; with one, the editor,
    /ready, sign-in and 404s."""
    auth = {"Authorization": f"Bearer {jwt}"}
    problems = _iap_refuses(origin, "/", request)
    status, headers, _ = request("GET", f"{origin}/", auth, None)
    if status != 200:
        problems.append(f"/ answered {status}")
    for header, value in (
        ("content-security-policy", "frame-ancestors 'none'"),
        ("cross-origin-opener-policy", "same-origin"),
        ("strict-transport-security", "max-age="),
    ):
        if value not in headers.get(header, ""):
            problems.append(f"/ lacks ADR-020's {header}")
    status, _, _ = request("GET", f"{origin}/ready", auth, None)
    if status != 200:
        problems.append(f"/ready answered {status}")
    status, _, body = request(
        "POST",
        f"{origin}/api/v1/auth/sign-in",
        {
            **auth,
            "Origin": origin,
            "Sec-Fetch-Site": "same-origin",
            "Content-Type": "application/json",
        },
        json.dumps({"provider": "local_mock"}).encode(),
    )
    try:
        authorize = (
            urllib.parse.urlsplit(json.loads(body)["authorizationUrl"]) if status == 200 else None
        )
    except (ValueError, KeyError, TypeError):
        authorize = None
    if (
        authorize is None
        or f"{authorize.scheme}://{authorize.netloc}{authorize.path}"
        != f"{origin}/__dev-oidc/authorize"
    ):
        problems.append(
            f"the sign-in start did not send the browser to {origin}/__dev-oidc/authorize: {status}"
        )
    else:
        status, _, _ = request("GET", f"{origin}{authorize.path}?{authorize.query}", auth, None)
        if status != 200:
            problems.append(f"the sign-in page answered {status}")
    return [*problems, *_blocked(origin, auth, BLOCKED, request)]


def public_smoke(origin: str, jwt: str, request: Request) -> list[str]:
    """The public read's service through IAP (STY-159 S5): refused without a JWT; with one,
    /ready, the public read of `dhcw` with public mode's headers, and 404 on the editor,
    the sign-in providers and every blocked path, the sign-in page's included."""
    auth = {"Authorization": f"Bearer {jwt}"}
    problems = _iap_refuses(origin, PUBLIC_READ, request)
    status, _, _ = request("GET", f"{origin}/ready", auth, None)
    if status != 200:
        problems.append(f"/ready answered {status}")
    status, headers, _ = request("GET", f"{origin}{PUBLIC_READ}", auth, None)
    if status != 200:
        problems.append(f"{PUBLIC_READ} answered {status}")
    for header, value in (
        ("access-control-allow-origin", "*"),
        ("cache-control", "public, max-age=300"),
        ("link", LICENCE_LINK),
    ):
        if headers.get(header) != value:
            problems.append(f"{PUBLIC_READ}'s {header} is {headers.get(header)!r}, not {value!r}")
    editor = (("GET", "/"), ("GET", "/api/v1/auth/providers"))
    return [*problems, *_blocked(origin, auth, (*editor, *PUBLIC_BLOCKED), request)]


# Each mode's post-deploy check. Its keys are also the modes pipeline.json's `services`
# must name, and their order is the order the services deploy in.
SMOKES: Mapping[str, Callable[[str, str, Request], list[str]]] = {
    "editor": smoke,
    "public": public_smoke,
}


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


def http_request(
    method: str, url: str, headers: Mapping[str, str], body: bytes | None
) -> tuple[int, Mapping[str, str], bytes]:
    request = urllib.request.Request(url, data=body, method=method, headers=dict(headers))
    opener = urllib.request.build_opener(_NoRedirect)
    path = urllib.parse.urlsplit(url).path or "/"
    what = f"post-deploy check {method} {path}"
    try:
        with opener.open(request, timeout=30) as response:
            return (
                response.status,
                {k.lower(): v for k, v in response.headers.items()},
                response.read(),
            )
    except urllib.error.HTTPError as error:
        try:
            resp_headers = {k.lower(): v for k, v in error.headers.items()} if error.headers else {}
            resp_body = error.read() if error.fp is not None else b""
            return error.code, resp_headers, resp_body
        except (http.client.HTTPException, OSError) as read_error:
            raise Failed(what, _describe_error(read_error)) from None
        finally:
            _close_quietly(error)
    except (urllib.error.URLError, http.client.HTTPException, OSError) as error:
        raise Failed(what, _describe_error(error)) from None


# Google's APIs, git and gcloud ------------------------------------------------------


def _run(cmd: Sequence[str], what: str, env: Mapping[str, str] | None = None) -> str:
    """Runs `cmd` and returns stdout; on failure never reads stdout/output (DEF-051 D2)."""
    try:
        result = subprocess.run(
            cmd,
            check=True,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
        )
    except subprocess.CalledProcessError as error:
        stderr = _tail_line(error.stderr or "")
        detail = f"exited {error.returncode}: {stderr}" if stderr else f"exited {error.returncode}"
        raise Failed(what, detail) from None
    except OSError as error:
        raise Failed(what, _describe_error(error)) from None
    return result.stdout


def _http_error_detail(error: urllib.error.HTTPError) -> str:
    base = _describe_error(error)
    if error.fp is None:
        return base
    try:
        raw = error.read(ERROR_BODY_LIMIT)
    except (OSError, http.client.HTTPException):
        return base
    finally:
        _close_quietly(error)
    if not raw:
        return base
    try:
        payload = json.loads(raw.decode("utf-8", errors="replace"))
    except json.JSONDecodeError:
        return base
    if isinstance(payload, Mapping):
        err = payload.get("error")
        message = err.get("message") if isinstance(err, Mapping) else None
        if isinstance(message, str):
            summary = _tail_line(message)
            if summary:
                return f"{base}: {summary}"
    return base


def _read_json(request: urllib.request.Request) -> Any:
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.loads(response.read().decode("utf-8"))


class Google:
    def __init__(self, token: str) -> None:
        self.token = token

    def call(self, method: str, url: str, body: Any = None) -> Any:
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(url, data=data, method=method)
        request.add_header("Authorization", f"Bearer {self.token}")
        if data is not None:
            request.add_header("Content-Type", "application/json")
        return _read_json(request)


def _google_call(
    google: Google,
    what: str,
    method: str,
    url: str,
    body: Any = None,
    *,
    conflict_codes: tuple[int, ...] = (),
) -> Mapping[str, Any]:
    return _json_object(what, lambda: google.call(method, url, body), conflict_codes)


def _json_object(
    what: str, read: Callable[[], Any], conflict_codes: tuple[int, ...] = ()
) -> Mapping[str, Any]:
    """The JSON object `read` answers; any failure is a Failed naming `what`."""
    try:
        answer = read()
    except urllib.error.HTTPError as error:
        if error.code in conflict_codes:
            _close_quietly(error)
            raise Conflict from None
        raise HttpFailed(what, _http_error_detail(error), error.code) from None
    except (urllib.error.URLError, http.client.HTTPException, OSError) as error:
        raise Failed(what, _describe_error(error)) from None
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise Failed(what, f"invalid JSON: {_describe_error(error)}") from None
    if not isinstance(answer, Mapping):
        raise Failed(what, "expected a JSON object")
    return answer


def access_token(sleep: Callable[[float], None] = time.sleep) -> str:
    """The build's own access token, from the metadata server: `gcloud` fetching one asks
    for an ID token too, which dev-app-deployer is refused (DEF-080)."""
    what = "getting access token"
    request = urllib.request.Request(METADATA_TOKEN_URL, headers={"Metadata-Flavor": "Google"})
    for delay in (1, 2, None):
        try:
            answer = _json_object(what, lambda: _read_json(request))
            break
        except Failed:
            if delay is None:
                raise
            sleep(delay)
    token = answer.get("access_token")
    if not isinstance(token, str) or not token or any(ch.isspace() for ch in token):
        raise Failed(what, "the metadata server gave an empty or malformed token")
    return token


def read_builds(google: Google, context: Context) -> dict[str, list[Build]]:
    base = f"https://cloudbuild.googleapis.com/v1/projects/{context.project}/locations/{context.region}/builds"
    builds = {}
    for name, trigger in context.triggers.items():
        query = urllib.parse.urlencode({"filter": f'trigger_id="{trigger["id"]}"', "pageSize": 50})
        answer = _google_call(
            google, f"reading builds for trigger {name}", "GET", f"{base}?{query}"
        )
        items = answer.get("builds", [])
        if not isinstance(items, list) or not all(isinstance(b, Mapping) for b in items):
            raise Failed(f"reading builds for trigger {name}", "expected a builds list")
        builds[name] = items
    return builds


def service_url(context: Context, service_name: str) -> str:
    return f"https://run.googleapis.com/v2/projects/{context.project}/locations/{context.region}/services/{service_name}"


def read_service(google: Google, context: Context, service_name: str) -> Mapping[str, Any]:
    return _google_call(
        google, f"reading service {service_name}", "GET", service_url(context, service_name)
    )


def update_service(
    google: Google,
    context: Context,
    service_name: str,
    body: Mapping[str, Any],
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    """Cloud Run v2's update, refused when the body's etag is not the service's own; waits
    for the rollout by reading the service, which dev-app-deployer's grant on it allows,
    where the operation's own resource would need a project-wide grant."""
    try:
        _google_call(
            google,
            f"updating service {service_name}",
            "PATCH",
            service_url(context, service_name),
            body,
            conflict_codes=(409, 412),
        )
    except HttpFailed as error:
        # Only a 4xx status confirms Cloud Run rejected the PATCH; 5xx (e.g. 503/504)
        # and transport/parse errors leave the outcome unknown.
        if 400 <= error.status < 500:
            raise Failed(error.action, error.detail) from None
        raise UpdateOutcomeUnknown(error.action, error.detail) from None
    except Failed as error:
        raise UpdateOutcomeUnknown(error.action, error.detail) from None
    for _ in range(180):
        try:
            service = _google_call(
                google,
                f"waiting for rollout of service {service_name}",
                "GET",
                service_url(context, service_name),
            )
        except Failed as error:
            raise RolloutFailed(error.action, error.detail) from None
        if not service.get("reconciling"):
            condition = _mapping(service.get("terminalCondition"))
            if condition.get("state") != "CONDITION_SUCCEEDED" or not deployed(service).ready:
                raise Refused(
                    f"{service_name}'s new revision did not become ready: {condition.get('message', condition)}"
                )
            return
        sleep(5)
    raise RolloutUnfinished(f"Cloud Run did not finish rolling out {service_name} in 15 minutes")


@contextlib.contextmanager
def _temp_dir(what: str) -> Generator[str]:
    try:
        work = tempfile.mkdtemp()
    except OSError as error:
        raise Failed(what, _describe_error(error)) from None
    try:
        yield work
    finally:
        shutil.rmtree(work, ignore_errors=True)


def git_is_ancestor(work: str) -> Callable[[str, str], bool]:
    """Ancestry on the public repository's main, fetched once into `work`."""
    _run(["git", "init", "-q", work], "running git init")
    _run(
        [
            "git",
            "-C",
            work,
            "fetch",
            "-q",
            "--filter=blob:none",
            "--no-tags",
            GITHUB,
            "+refs/heads/main:refs/heads/main",
        ],
        "fetching main from GitHub",
    )

    def is_ancestor(ancestor: str, descendant: str) -> bool:
        try:
            # A commit absent from fetched main exits 128; return False so gate() refuses it.
            result = subprocess.run(
                ["git", "-C", work, "merge-base", "--is-ancestor", ancestor, descendant],
                check=False,
            )
        except OSError as error:
            raise Failed(f"checking git ancestry of {ancestor}", _describe_error(error)) from None
        return result.returncode == 0

    return is_ancestor


def verify_images(target: Target, context: Context, key: PinnedKey, token: str) -> None:
    # gcloud uses the token it is given and fetches none of its own (DEF-080).
    env = {**os.environ, "CLOUDSDK_AUTH_ACCESS_TOKEN": token}
    for kind, (name, _, _) in IMAGES.items():
        ref = target.ref(context, kind)
        what = f"describing image {ref}"
        stdout = _run(
            [
                "gcloud",
                "artifacts",
                "docker",
                "images",
                "describe",
                ref,
                "--show-provenance",
                "--format=json",
            ],
            what,
            env,
        )
        try:
            described = json.loads(stdout)
        except json.JSONDecodeError as error:
            raise Failed(what, f"invalid JSON: {_describe_error(error)}") from None
        expected = Expectation(
            digest=target.digests[kind],
            repository=PROVENANCE_REPOSITORY,
            config_path=context.pipeline.repo_triggers[name][1],
            trigger_uri=f"projects/{context.project_number}/locations/{context.region}/triggers/{context.triggers[name]['id']}",
            commit=target.commit,
        )
        try:
            verify_described(described, key, expected)
        except ProvenanceError as error:
            raise Refused(f"{ref}'s provenance does not verify: {error}") from None
        except ValueError as error:
            raise Failed(what, str(error)) from None
        except OSError as error:
            raise Failed(f"verifying provenance of {ref}", _describe_error(error)) from None
        print(f"deploy-dev: verified {ref}'s provenance")


def sign_jwt(google: Google, context: Context, origin: str) -> str:
    email = context.email("dev-app-deployer")
    now = int(time.time())
    claims = {"iss": email, "sub": email, "aud": f"{origin}/*", "iat": now, "exp": now + 600}
    answer = _google_call(
        google,
        "signing IAP JWT",
        "POST",
        f"https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/{email}:signJwt",
        {"payload": json.dumps(claims)},
    )
    jwt = answer.get("signedJwt")
    if not isinstance(jwt, str) or not jwt:
        raise Failed("signing IAP JWT", "response lacked signedJwt")
    return jwt


def check_services(
    context: Context, google: Google, request: Request, names: Sequence[str]
) -> dict[str, list[str]]:
    """The post-deploy check through IAP of each named service, with a JWT for its own
    origin: its problems by name, a failed signing or request among them, so one service's
    failure never hides another's problems."""
    modes = {name: mode for mode, name in context.pipeline.services.items()}
    problems = {}
    for name in names:
        origin = context.origin(name)
        try:
            problems[name] = SMOKES[modes[name]](origin, sign_jwt(google, context, origin), request)
        except Failed as error:
            problems[name] = [f"{_one_line(error.action)}: {_one_line(error.detail)}"]
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--project", required=True)
    parser.add_argument("--project-number", required=True)
    parser.add_argument("--region", required=True)
    args = parser.parse_args(argv)

    try:
        pipeline = load_pipeline(PIPELINE_PATH)
        containers = load_containers(pipeline, CONTAINERS)
        key = load_pinned_key(PINNED_KEY)
        google = Google(access_token())
        triggers_base = f"https://cloudbuild.googleapis.com/v1/projects/{args.project}/locations/{args.region}/triggers"
        triggers: dict[str, Mapping[str, Any]] = {}
        for name in (*pipeline.repo_triggers, *POLICY_TRIGGERS):
            trigger = _google_call(
                google, f"reading trigger {name}", "GET", f"{triggers_base}/{name}"
            )
            if not isinstance(trigger.get("id"), str) or not trigger["id"]:
                raise Failed(f"reading trigger {name}", "response lacked trigger id")
            triggers[name] = trigger
        context = Context(args.project, args.project_number, args.region, triggers, pipeline)
        check_triggers(context)
        with _temp_dir("creating temporary git directory") as git_work:
            is_ancestor = git_is_ancestor(git_work)
            return deploy(
                context,
                containers,
                read_builds=lambda: read_builds(google, context),
                read_service=lambda name: read_service(google, context, name),
                verify_images=lambda target: verify_images(target, context, key, google.token),
                update=lambda name, body: update_service(google, context, name, body),
                is_ancestor=is_ancestor,
                check=lambda names: check_services(context, google, http_request, names),
            )
    except Refused as reason:
        print(f"deploy-dev: {reason.format()}", file=sys.stderr)
        return 1
    except Failed as error:
        print(f"deploy-dev: {error.format()}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
