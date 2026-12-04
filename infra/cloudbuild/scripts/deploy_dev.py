"""deploy-dev: deploys main's newest verified images to `dev` (STY-119 D18, D21, D22, D27, D28).

Woken by the relay of Cloud Build's topic (DEF-047) when an upstream build succeeds, it
treats the message as a wake-up alone and reads everything again from the Cloud Build API:

1. The newest build-prod run, as main's commit to deploy, and the same commit's
   build-dev-tools and infra-apply runs, each from its own trigger, as its own service
   account and from its repo-tracked config; the policy-check run tagged with that
   infra-apply build; and the latest policy-check of all, scheduled ones included.
   Anything not yet finished leaves `dev` as it is, for a later wake-up.
2. The commit `dev` runs, from the service's label: the target must be on main and
   descend from it, or `dev` must still run the pinned placeholder (first deploy).
3. Each digest's SLSA v1.0 provenance, verified against the pinned key (provenance.py).
4. The update, sent with the etag of the service as it was read, so Cloud Run refuses it
   if anything changed the service since: then everything is read again. It waits by
   reading the service, which dev-app-deployer may, until Cloud Run has rolled out.
5. The post-deploy check through IAP, with a JWT dev-app-deployer signs as itself, after
   each update, and whenever `dev` already runs the target, so a run that failed after
   its update is checked by the next; then the newest commit is read again, and deployed
   in turn if main moved.

    deploy_dev.py --project <id> --project-number <number> --region <region>

Standard library, git, openssl and gcloud only; its unit tests are
infra/tests/test_deploy_dev.py.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(ROOT / "scripts" / "container"))

# Imported after the path is set: STY-124's blocked paths, one list for both checks.
from dev_stack_checks import BLOCKED
from provenance import Expectation, PinnedKey, ProvenanceError, verify

GITHUB = "https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps.git"
PROVENANCE_REPOSITORY = "git+https://github.com/DHCW-Digital-Health-and-Care-Wales/roadmaps"
COMMIT_LABEL = "roadmaps-commit"
CONTAINERS = ROOT / "infra" / "envs" / "dev" / "containers.json"
PINNED_KEY = ROOT / "infra" / "cloudbuild" / "provenance-key.json"

# The pipeline's names, which the Terraform that makes the triggers reads too.
PIPELINE = json.loads((ROOT / "infra" / "cloudbuild" / "pipeline.json").read_text(encoding="utf-8"))
SERVICE = PIPELINE["service"]
TERMINAL = frozenset(PIPELINE["terminal_statuses"])
# Each upstream trigger, the service account it runs as and its repo-tracked config.
REPO_TRIGGERS = {
    name: (PIPELINE["triggers"][name]["service_account"], PIPELINE["triggers"][name]["config"])
    for name in ("infra-apply", "build-prod", "build-dev-tools")
}
POLICY_TRIGGERS = ("policy-check", "policy-check-schedule")
POLICY_CHECKER = PIPELINE["triggers"]["policy-check"]["service_account"]
IMAGES = {"prod": ("build-prod", "roadmaps", "roadmaps"), "tools": ("build-dev-tools", "roadmaps-dev-tools", "roadmaps-dev-tools")}
MAX_ROUNDS = 3

Build = Mapping[str, Any]


class NotReady(Exception):
    """Nothing to deploy yet: a later wake-up deploys it."""


class Refused(Exception):
    """deploy-dev refuses to deploy: `dev` stays as it is, and the build fails."""


class Conflict(Exception):
    """The service changed since it was read, so Cloud Run refused the update."""


@dataclass(frozen=True)
class Context:
    project: str
    project_number: str
    region: str
    triggers: Mapping[str, Mapping[str, Any]]

    def email(self, account: str) -> str:
        return f"{account}@{self.project}.iam.gserviceaccount.com"

    @property
    def origin(self) -> str:
        """The service's own origin, as infra/envs/dev/ gives the editor and the mock."""
        return f"https://{SERVICE}-{self.project_number}.{self.region}.run.app"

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


def check_triggers(context: Context) -> None:
    """Each trigger runs as its own service account and from its own config."""
    problems = []
    for name, (account, path) in REPO_TRIGGERS.items():
        trigger = context.triggers[name]
        if not trigger.get("serviceAccount", "").endswith(f"/{context.email(account)}"):
            problems.append(f"{name} does not run as {account}")
        if trigger.get("filename") != path:
            problems.append(f"{name} does not run {path}")
    for name in POLICY_TRIGGERS:
        if not context.triggers[name].get("serviceAccount", "").endswith(f"/{context.email(POLICY_CHECKER)}"):
            problems.append(f"{name} does not run as {POLICY_CHECKER}")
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
    return str(build.get("substitutions", {}).get("COMMIT_SHA", ""))


def _check_upstream(build: Build, name: str, context: Context) -> None:
    account, path = REPO_TRIGGERS[name]
    substitutions = build.get("substitutions", {})
    problems = [
        what
        for what, ok in (
            (f"is not {name}'s", build.get("buildTriggerId") == context.triggers[name].get("id")),
            (f"did not run as {account}", build.get("serviceAccount", "").endswith(f"/{context.email(account)}")),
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
    for result in build.get("results", {}).get("images", []):
        name, digest = result.get("name", ""), result.get("digest", "")
        if name.split(":")[0] == image and digest.startswith("sha256:"):
            return digest.removeprefix("sha256:")
    raise Refused(f"build {build.get('id')} published no {image}")


def choose(builds: Mapping[str, Sequence[Build]], context: Context) -> Target:
    """The newest main commit whose every build and policy-check succeeded."""
    runs = _newest(builds["build-prod"])
    if not runs:
        raise NotReady("build-prod has never run")
    # The newest run's commit; _for_commit waits for that run to succeed.
    commit = _commit(runs[0])
    chosen = {name: _for_commit(builds[name], name, commit, context) for name in REPO_TRIGGERS}

    infra_id = chosen["infra-apply"].get("id")
    policy_runs = [b for name in POLICY_TRIGGERS for b in builds[name]]
    tied = [b for b in _newest(policy_runs) if f"infra-apply-{infra_id}" in b.get("tags", [])]
    if not tied or tied[0].get("status") != "SUCCESS":
        state = tied[0].get("status") if tied else "not run"
        raise NotReady(f"policy-check for infra-apply {infra_id} is {state}")
    policy = tied[0]
    if (
        policy.get("buildTriggerId") != context.triggers["policy-check"].get("id")
        or not policy.get("serviceAccount", "").endswith(f"/{context.email(POLICY_CHECKER)}")
        or policy.get("substitutions", {}).get("_INFRA_BUILD_ID") != infra_id
    ):
        raise Refused(f"policy-check build {policy.get('id')} is not policy-check's run for infra-apply {infra_id}")
    finished = [b for b in _newest(policy_runs) if b.get("status") in TERMINAL]
    if finished[0].get("status") != "SUCCESS":
        raise Refused(f"the latest policy-check, {finished[0].get('id')}, is {finished[0].get('status')}")
    chosen["policy-check"] = policy

    digests = {kind: _digest(chosen[name], context.image(kind)) for kind, (name, _, _) in IMAGES.items()}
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


def deployed(service: Mapping[str, Any]) -> Deployed:
    containers = service.get("template", {}).get("containers", [])
    return Deployed(
        commit=service.get("labels", {}).get(COMMIT_LABEL),
        images={c.get("name"): c.get("image", "") for c in containers},
        etag=str(service.get("etag", "")),
        ready=bool(service.get("latestReadyRevision")) and service.get("latestReadyRevision") == service.get("latestCreatedRevision"),
        reconciling=service.get("reconciling") is True,
    )


def wanted_images(target: Target, context: Context, containers: Mapping[str, Any]) -> dict[str, str]:
    return {name: target.ref(context, spec["image"]) for name, spec in containers["deployed"].items()}


def gate(target: Target, current: Deployed, wanted: Mapping[str, str], placeholder: str, is_ancestor: Callable[[str, str], bool]) -> bool:
    """Whether to deploy: False when `dev` already runs the target; Refused when it may not;
    NotReady while Cloud Run is still rolling a revision out."""
    if current.reconciling:
        raise NotReady("Cloud Run is still rolling out a revision of dev")
    if current.commit == target.commit and all(current.images.get(n) == ref for n, ref in wanted.items()):
        if not current.ready:
            raise Refused(f"dev's revision for {target.commit} never became ready; it serves an older one")
        return False
    if not is_ancestor(target.commit, "main"):
        raise Refused(f"{target.commit} is not on main")
    if current.commit is None:
        if all(current.images.get(name, "").endswith(f"/{placeholder}") for name in wanted):
            return True
        raise Refused("dev runs images with no recorded commit, and not the placeholder")
    if not is_ancestor(current.commit, target.commit):
        raise Refused(f"{target.commit} does not descend from {current.commit}, which dev runs")
    return True


def updated_service(service: Mapping[str, Any], target: Target, context: Context, containers: Mapping[str, Any]) -> dict[str, Any]:
    """The service as read, with each application container's verified image, command and
    arguments from containers.json and the commit's label, and the etag it was read with.
    Everything Terraform set stays as it was read."""
    body = json.loads(json.dumps(service))
    # A revision named in the template would be named twice; Cloud Run names the new one.
    body.get("template", {}).pop("revision", None)
    for container in body.get("template", {}).get("containers", []):
        spec = containers["deployed"].get(container.get("name"))
        if spec:
            container.update(image=target.ref(context, spec["image"]), command=spec["command"], args=spec["args"])
    body.setdefault("labels", {})[COMMIT_LABEL] = target.commit
    return body


def _checked(check: Callable[[], list[str]]) -> int:
    problems = check()
    for problem in problems:
        print(f"deploy-dev: post-deploy check FAILED: {problem}", file=sys.stderr)
    if problems:
        return 1
    print("deploy-dev: the post-deploy check through IAP passed")
    return 0


def deploy(
    context: Context,
    containers: Mapping[str, Any],
    *,
    read_builds: Callable[[], Mapping[str, Sequence[Build]]],
    read_service: Callable[[], Mapping[str, Any]],
    verify_images: Callable[[Target], None],
    update: Callable[[Mapping[str, Any]], None],
    is_ancestor: Callable[[str, str], bool],
    check: Callable[[], list[str]],
) -> int:
    """Deploys main's newest ready commit, checking `dev` after each update; Refused
    propagates. Returns the build's exit status."""
    checked = None
    for _ in range(MAX_ROUNDS):
        try:
            target = choose(read_builds(), context)
        except NotReady as reason:
            print(f"deploy-dev: nothing to deploy: {reason}")
            return 0
        service = read_service()
        wanted = wanted_images(target, context, containers)
        try:
            deploying = gate(target, deployed(service), wanted, containers["placeholder"], is_ancestor)
        except NotReady as reason:
            print(f"deploy-dev: nothing to deploy yet: {reason}")
            return 0
        if not deploying:
            if target.commit == checked:
                return 0
            print(f"deploy-dev: dev already runs {target.commit}; checking it")
            return _checked(check)
        verify_images(target)
        try:
            update(updated_service(service, target, context, containers))
        except Conflict:
            print("deploy-dev: dev changed since it was read; reading everything again")
            continue
        after = deployed(read_service())
        if after.commit != target.commit or any(after.images.get(n) != ref for n, ref in wanted.items()):
            if after.commit and after.commit != target.commit and is_ancestor(target.commit, after.commit):
                print(f"deploy-dev: superseded: dev already runs {after.commit}, which descends from {target.commit}")
                continue
            raise Refused(f"dev does not run {target.commit} after its update")
        print(f"deploy-dev: deployed {target.commit}")
        if _checked(check):
            return 1
        checked = target.commit
    if checked is not None:
        # Deployed and checked, while main kept moving: a later wake-up deploys the rest.
        return 0
    raise Refused(f"dev or main moved {MAX_ROUNDS} times while deploy-dev deployed")


# The post-deploy check (STY-119 D28) ------------------------------------------------

Request = Callable[[str, str, Mapping[str, str], bytes | None], tuple[int, Mapping[str, str], bytes]]


def smoke(origin: str, jwt: str, request: Request) -> list[str]:
    """Through IAP: refused without a JWT; with one, the editor, /ready, sign-in and 404s."""
    problems = []
    auth = {"Authorization": f"Bearer {jwt}"}
    status, headers, _ = request("GET", f"{origin}/", {}, None)
    if status not in (302, 401, 403) or (status == 302 and not headers.get("location", "").startswith("https://accounts.google.com/")):
        problems.append(f"IAP let a request with no JWT through: {status}")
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
        {**auth, "Origin": origin, "Sec-Fetch-Site": "same-origin", "Content-Type": "application/json"},
        json.dumps({"provider": "local_mock"}).encode(),
    )
    try:
        authorize = urllib.parse.urlsplit(json.loads(body)["authorizationUrl"]) if status == 200 else None
    except (ValueError, KeyError, TypeError):
        authorize = None
    if authorize is None or f"{authorize.scheme}://{authorize.netloc}{authorize.path}" != f"{origin}/__dev-oidc/authorize":
        problems.append(f"the sign-in start did not send the browser to {origin}/__dev-oidc/authorize: {status}")
    else:
        status, _, _ = request("GET", f"{origin}{authorize.path}?{authorize.query}", auth, None)
        if status != 200:
            problems.append(f"the sign-in page answered {status}")
    for method, path in BLOCKED:
        if path.startswith("/"):
            status, _, _ = request(method, f"{origin}{path}", auth, b"" if method == "POST" else None)
            if status != 404:
                problems.append(f"{method} {path} answered {status}, not 404")
    return problems


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


def http_request(method: str, url: str, headers: Mapping[str, str], body: bytes | None) -> tuple[int, Mapping[str, str], bytes]:
    request = urllib.request.Request(url, data=body, method=method, headers=dict(headers))
    opener = urllib.request.build_opener(_NoRedirect)
    try:
        with opener.open(request, timeout=30) as response:
            return response.status, {k.lower(): v for k, v in response.headers.items()}, response.read()
    except urllib.error.HTTPError as error:
        return error.code, {k.lower(): v for k, v in error.headers.items()}, error.read()


# Google's APIs, git and gcloud ------------------------------------------------------


class Google:
    def __init__(self, token: str) -> None:
        self.token = token

    def call(self, method: str, url: str, body: Any = None) -> Any:
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(url, data=data, method=method)
        request.add_header("Authorization", f"Bearer {self.token}")
        if data is not None:
            request.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read())


def read_builds(google: Google, context: Context) -> dict[str, list[Build]]:
    base = f"https://cloudbuild.googleapis.com/v1/projects/{context.project}/locations/{context.region}/builds"
    builds = {}
    for name, trigger in context.triggers.items():
        query = urllib.parse.urlencode({"filter": f'trigger_id="{trigger["id"]}"', "pageSize": 50})
        builds[name] = google.call("GET", f"{base}?{query}").get("builds", [])
    return builds


def service_url(context: Context) -> str:
    return f"https://run.googleapis.com/v2/projects/{context.project}/locations/{context.region}/services/{SERVICE}"


def update_service(google: Google, context: Context, body: Mapping[str, Any], sleep: Callable[[float], None] = time.sleep) -> None:
    """Cloud Run v2's update, refused when the body's etag is not the service's own; waits
    for the rollout by reading the service, which dev-app-deployer's grant on it allows,
    where the operation's own resource would need a project-wide grant."""
    try:
        google.call("PATCH", service_url(context), body)
    except urllib.error.HTTPError as error:
        if error.code in (409, 412):
            raise Conflict from None
        raise
    for _ in range(180):
        service = google.call("GET", service_url(context))
        if not service.get("reconciling"):
            condition = service.get("terminalCondition", {})
            if condition.get("state") != "CONDITION_SUCCEEDED" or not deployed(service).ready:
                raise Refused(f"the new revision did not become ready: {condition.get('message', condition)}")
            return
        sleep(5)
    raise Refused("Cloud Run did not finish rolling out the update in 15 minutes")


def git_is_ancestor() -> Callable[[str, str], bool]:
    """Ancestry on the public repository's main, fetched once."""
    work = tempfile.mkdtemp()
    subprocess.run(["git", "init", "-q", work], check=True)
    subprocess.run(
        ["git", "-C", work, "fetch", "-q", "--filter=blob:none", "--no-tags", GITHUB, "+refs/heads/main:refs/heads/main"],
        check=True,
    )

    def is_ancestor(ancestor: str, descendant: str) -> bool:
        return subprocess.run(["git", "-C", work, "merge-base", "--is-ancestor", ancestor, descendant], check=False).returncode == 0

    return is_ancestor


def verify_images(target: Target, context: Context, key: PinnedKey) -> None:
    for kind, (name, _, _) in IMAGES.items():
        ref = target.ref(context, kind)
        described = json.loads(
            subprocess.run(
                ["gcloud", "artifacts", "docker", "images", "describe", ref, "--show-provenance", "--format=json"],
                check=True,
                capture_output=True,
                text=True,
            ).stdout
        )
        expected = Expectation(
            digest=target.digests[kind],
            repository=PROVENANCE_REPOSITORY,
            config_path=REPO_TRIGGERS[name][1],
            trigger_uri=f"projects/{context.project_number}/locations/{context.region}/triggers/{context.triggers[name]['id']}",
            commit=target.commit,
        )
        failures = []
        for provenance in described.get("provenance_summary", {}).get("provenance", []):
            try:
                verify(provenance.get("envelope", {}), key, expected)
                break
            except ProvenanceError as error:
                failures.append(str(error))
        else:
            raise Refused(f"{ref}'s provenance does not verify: {'; '.join(failures) or 'none found'}")
        print(f"deploy-dev: verified {ref}'s provenance")


def sign_jwt(google: Google, context: Context, origin: str) -> str:
    email = context.email("dev-app-deployer")
    now = int(time.time())
    claims = {"iss": email, "sub": email, "aud": f"{origin}/*", "iat": now, "exp": now + 600}
    answer = google.call(
        "POST",
        f"https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/{email}:signJwt",
        {"payload": json.dumps(claims)},
    )
    return str(answer["signedJwt"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--project", required=True)
    parser.add_argument("--project-number", required=True)
    parser.add_argument("--region", required=True)
    args = parser.parse_args(argv)

    token = subprocess.run(["gcloud", "auth", "print-access-token"], check=True, capture_output=True, text=True).stdout.strip()
    google = Google(token)
    triggers_base = f"https://cloudbuild.googleapis.com/v1/projects/{args.project}/locations/{args.region}/triggers"
    triggers = {name: google.call("GET", f"{triggers_base}/{name}") for name in [*REPO_TRIGGERS, *POLICY_TRIGGERS]}
    context = Context(args.project, args.project_number, args.region, triggers)
    containers = json.loads(CONTAINERS.read_text(encoding="utf-8"))
    key = PinnedKey.load(str(PINNED_KEY))

    try:
        check_triggers(context)
        return deploy(
            context,
            containers,
            read_builds=lambda: read_builds(google, context),
            read_service=lambda: google.call("GET", service_url(context)),
            verify_images=lambda target: verify_images(target, context, key),
            update=lambda body: update_service(google, context, body),
            is_ancestor=git_is_ancestor(),
            check=lambda: smoke(context.origin, sign_jwt(google, context, context.origin), http_request),
        )
    except Refused as reason:
        print(f"deploy-dev: REFUSED: {reason}", file=sys.stderr)
        return 1
    except urllib.error.URLError as error:
        # Google's answer to a read or the update; the next wake-up checks dev again.
        print(f"deploy-dev: FAILED: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
