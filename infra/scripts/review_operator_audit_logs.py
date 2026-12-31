#!/usr/bin/env python3
"""Collects the audit logs of one operator's session, across projects and all that is above
them, for somebody else to review (docs/operations/google-cloud-hosting.md, Review an
operator session's audit logs).

    infra/scripts/review_operator_audit_logs.py --principal "$OPERATOR" \\
      --start 2026-01-01T09:00:00Z --end 2026-01-01T12:00:00Z \\
      --reconcile-project "$PRE_PROD_PROJECT" --project "$DEV_PROJECT" \\
      --out-dir "$HOME/audit-review"

It uses the reviewer's own `gcloud` session, only reads, and changes nothing in Google Cloud.
It finds the folders and organisation above each project and every log bucket in each, and
writes to a new private directory outside any Git repository: each bucket's entries as Google
gave them, any `--reconcile-project` all-principal `audit-logs` reconciliation slices,
`triage.txt` (grouped plain-English triage report), `summary.txt` (complete per-bucket counts),
and last `manifest.json`, whose SHA-256 it prints. Neither report passes judgement.

It exits 0 when every bucket was read whole, and otherwise:

    1    INCOMPLETE: something was not read, had expired or was cut short by --limit;
         or it stopped, and left a directory without manifest.json, which is not a review
    2    it was refused, and nothing was written
    3    NO_PRINCIPAL_ENTRIES: all was read, and nothing names the principal
    130  interrupted, which leaves such a directory too

Standard library only, for Python 3.11 or later; its unit tests are
infra/tests/test_review_operator_audit_logs.py.
"""

from __future__ import annotations

import argparse
import errno
import hashlib
import http.client
import json
import os
import re
import shutil
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from gcloud_session import CALL_SECONDS, PROJECT, GcloudError, run_gcloud, say, timestamp

EXIT_INCOMPLETE = 1
EXIT_REFUSED = 2
EXIT_NO_PRINCIPAL_ENTRIES = 3
EXIT_INTERRUPTED = 130

INCOMPLETE = "INCOMPLETE"
NO_PRINCIPAL_ENTRIES = "NO_PRINCIPAL_ENTRIES"
COMPLETE = "COMPLETE"

FAILED = "FAILED"
EXPIRED = "EXPIRED"
TRUNCATED = "TRUNCATED"

# Up to --limit entries, a thousand to a page.
READ_SECONDS = 900
INGESTION_LAG = timedelta(hours=1)
VIEW = "_AllLogs"
# Every project, folder and organisation has both.
STANDARD_BUCKETS = {"_Required", "_Default"}
RECONCILE_BUCKET = "audit-logs"
RECONCILE_SECRETS = ("/secrets/google-client-secret", "/secrets/platform-operator-output")
ROLLING_CAPTURE_DAYS = 29
PERMISSION_DENIED = 7
LOGGING_SERVICE = "logging.googleapis.com"

EMAIL = re.compile(r"[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
NUMBER = re.compile(r"[0-9]+")
BUCKET_NAME = re.compile(r"[a-z]+/[^/]+/locations/([a-z0-9-]+)/buckets/([A-Za-z0-9_.-]+)")

IAM_POLICY_METHOD = re.compile(r"set_?iam(?:policy|permissions)", re.IGNORECASE)
KEY_METHOD = re.compile(r"(?:Create|Upload)ServiceAccountKey|hmacKeys\.create", re.IGNORECASE)

# Services and method substrings whose Data Access reads must never be collapsed as routine.
SENSITIVE_READ_SERVICES = frozenset(
    {
        "secretmanager.googleapis.com",
        "iamcredentials.googleapis.com",
        "sts.googleapis.com",
        "cloudkms.googleapis.com",
        "oauth2.googleapis.com",
    }
)
SENSITIVE_METHOD_PART = re.compile(
    r"accesssecret|getaccesstoken|getopenidtoken|generate.*token|sign|decrypt"
    r"|executesql|backup|export|clone|restore|download|copy",
    re.IGNORECASE,
)
ROUTINE_READ_LEAF = re.compile(
    r"^(?:get|list|describe|batchget|search|lookup|testiampermissions|read|head|stat)",
    re.IGNORECASE,
)

IAM_CHANGES = "IAM changes"
KEYS_CREATED = "Service account keys created"
AUDIT_CHANGES = "Logging and audit configuration changes"
REFUSALS = "Failures and denials"
DELEGATED = "Delegated calls"
LATER_CHANGES = "Logging changes after --end, which can destroy entries of the session"
HIGHLIGHTS = (IAM_CHANGES, KEYS_CREATED, AUDIT_CHANGES, REFUSALS, DELEGATED, LATER_CHANGES)
TRIAGE_HIGHLIGHTS = (
    KEYS_CREATED,
    LATER_CHANGES,
    AUDIT_CHANGES,
    IAM_CHANGES,
    DELEGATED,
    REFUSALS,
)

BLIND_SPOTS = """\
What this review cannot show:
- Anything before --start, or after --end but Logging changes that had arrived.
- Successful Data Access under another principal, unless it names the principal as delegating.
- Entries an exclusion dropped before storage, or a sink sent to a bucket not listed above.
- Entries deleted since, with their log or bucket or under a shorter retention: only the
  Logging change that did it.
- Data Access in services that do not log it, such as iamcredentials unless configured.
- Principals Google redacts: a refused read may name nobody, and be under Other principals.
- Calls a Google service made for the principal that name them only as the original caller.
- Google Workspace sign-ins and group membership changes, and billing accounts.
- What was above a project or folder before it was moved.
- What is above a folder named with --folder, unless a --project under it was named too.
- Projects that were not named."""


class RefusedError(Exception):
    """Nothing was written, and why."""


@dataclass(frozen=True)
class Scope:
    kind: str
    id: str

    @property
    def name(self) -> str:
        return f"{self.kind}s/{self.id}"


@dataclass(frozen=True)
class Bucket:
    location: str
    id: str
    retention_days: int
    # Google gives neither for a standard bucket nobody has changed.
    created: datetime | None = None
    updated: datetime | None = None
    lifecycle: str = "ACTIVE"
    restricted_fields: tuple[str, ...] = ()


@dataclass(frozen=True)
class Call:
    """What the summary says of one audit log entry."""

    time: str
    log_type: str
    service: str
    method: str
    resource: str
    outcome: str
    actor: str
    # Whether --principal made it, or is in its chain of delegation.
    by_principal: bool
    # A Logging change made after --end, which is no part of the session.
    later: bool
    highlights: tuple[str, ...]
    # Extra structured context (for example, Cloud Run job service account and command).
    details: str = ""


@dataclass
class BucketReview:
    bucket: Bucket
    # Each of FAILED, EXPIRED and TRUNCATED that applies, and why.
    problems: dict[str, str] = field(default_factory=dict)
    calls: list[Call] = field(default_factory=list)
    file: str | None = None

    @property
    def status(self) -> str:
        return "+".join(self.problems) or "OK"

    @property
    def later_changes(self) -> int:
        return sum(call.later for call in self.calls)

    @property
    def entries(self) -> int:
        """Those of the session's window."""
        return len(self.calls) - self.later_changes

    @property
    def principal_entries(self) -> int:
        return sum(call.by_principal and not call.later for call in self.calls)


@dataclass
class ReconciliationReview:
    """One all-principal `audit-logs` reconciliation slice for a project (STY-313 S1)."""

    project: str
    name: str
    title: str
    filter_expression: str
    bucket: Bucket | None = None
    problems: dict[str, str] = field(default_factory=dict)
    calls: list[Call] = field(default_factory=list)
    file: str | None = None

    @property
    def status(self) -> str:
        return "+".join(sorted(self.problems)) or "OK"


@dataclass
class ScopeReview:
    scope: Scope
    failures: list[str] = field(default_factory=list)
    buckets: list[BucketReview] = field(default_factory=list)

    @property
    def status(self) -> str:
        """Its own and its buckets'."""
        problems = {problem for bucket in self.buckets for problem in bucket.problems}
        if self.failures:
            problems.add(FAILED)
        return "+".join(sorted(problems)) or "OK"


# What is typed


def matching(pattern: re.Pattern[str], what: str) -> Callable[[str], str]:
    def check(value: str) -> str:
        if pattern.fullmatch(value) is None:
            raise argparse.ArgumentTypeError(f"not {what}")
        return value

    return check


def utc(value: str) -> datetime:
    try:
        moment = datetime.fromisoformat(value)
    except ValueError:
        moment = None
    if moment is None or moment.utcoffset() != timedelta(0):
        raise argparse.ArgumentTypeError("not a time in UTC, such as 2026-01-01T09:00:00Z")
    if re.search(r"[.,][0-9]{7}", value):
        raise argparse.ArgumentTypeError("more precise than a microsecond, which would be lost")
    return moment


def positive(value: str) -> int:
    if NUMBER.fullmatch(value) is None or int(value) == 0:
        raise argparse.ArgumentTypeError("not a whole number above 0")
    return int(value)


def new_directory(value: str) -> Path:
    """Where the evidence goes: a path that is free, and that no Git repository holds."""
    path = Path(value).resolve()
    if os.path.lexists(value) or path.exists():
        raise argparse.ArgumentTypeError("already exists")
    if not path.parent.is_dir():
        raise argparse.ArgumentTypeError("its parent directory does not exist")
    if any(os.path.lexists(parent / ".git") for parent in path.parents):
        raise argparse.ArgumentTypeError("inside a Git repository")
    return path


def parse(argv: Sequence[str], now: datetime) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Collect the audit logs of an operator's session for review.",
        allow_abbrev=False,
    )
    number = matching(NUMBER, "a number")
    parser.add_argument("--principal", required=True, type=matching(EMAIL, "an email address"))
    parser.add_argument("--start", required=True, type=utc, metavar="UTC")
    parser.add_argument("--end", required=True, type=utc, metavar="UTC", help="not included")
    parser.add_argument(
        "--project",
        action="append",
        default=[],
        type=matching(PROJECT, "a project ID"),
        help="with the folders and organisation above it; may be repeated",
    )
    parser.add_argument(
        "--reconcile-project",
        action="append",
        default=[],
        type=matching(PROJECT, "a project ID"),
        help=(
            "also run STY-313 all-principal audit-logs reconciliations (secret access, Cloud Run"
            " jobs, bootstrap-env) on this project; implies --project and may be repeated"
        ),
    )
    parser.add_argument("--folder", action="append", default=[], type=number)
    parser.add_argument("--organization", action="append", default=[], type=number)
    parser.add_argument("--out-dir", required=True, type=new_directory, help="must not exist")
    parser.add_argument(
        "--limit", default=10_000, type=positive, help="the most entries to accept from a bucket"
    )
    parser.add_argument(
        "--allow-zero-principal-entries",
        action="store_true",
        help="exit 0 when all was read and nothing names the principal",
    )
    options = parser.parse_args(argv)
    if not (options.project or options.reconcile_project or options.folder or options.organization):
        parser.error("name at least one --project, --reconcile-project, --folder or --organization")
    if options.start >= options.end:
        parser.error("--start must be before --end")
    if options.end >= now:
        parser.error("--end must be in the past")
    return options


# What Google is asked


def written(moment: datetime) -> str:
    return moment.isoformat().replace("+00:00", "Z")


def aliases(principal: str) -> list[str]:
    return [principal, f"user:{principal}", f"serviceAccount:{principal}"]


def audit_filter(principal: str, start: datetime, end: datetime) -> str:
    """All that the principal did and everyone's changes and refusals, and since then every
    change to Logging, which could have destroyed any of those.

    A comparison with a list holds if it does for any item in it.
    """

    def log(name: str) -> str:
        return f'log_id("cloudaudit.googleapis.com/{name}")'

    who = "protoPayload.authenticationInfo"
    delegated = f"{who}.serviceAccountDelegationInfo"
    # JSON escapes quotes and backslashes as the query language does.
    subjects = " OR ".join(json.dumps(alias) for alias in aliases(principal))
    every_log = " OR ".join(log(n) for n in ("activity", "data_access", "system_event", "policy"))
    by_principal = " OR ".join(
        (
            f"{who}.principalEmail={json.dumps(principal)}",
            f"{who}.principalSubject=({subjects})",
            f"{delegated}.firstPartyPrincipal.principalEmail={json.dumps(principal)}",
            f"{delegated}.principalSubject=({subjects})",
        )
    )
    by_anyone = " OR ".join(
        (
            log("activity"),
            log("policy"),
            f"({log('data_access')} AND protoPayload.status.code={PERMISSION_DENIED})",
        )
    )
    return (
        f'timestamp>="{written(start)}" AND ('
        f'(timestamp<"{written(end)}" AND ((({every_log}) AND ({by_principal})) OR {by_anyone}))'
        f' OR ({log("activity")} AND protoPayload.serviceName="{LOGGING_SERVICE}"))'
    )


def reconciliation_filters(
    project: str, start: datetime, end: datetime
) -> tuple[tuple[str, str, str], ...]:
    """The three STY-313 S1 all-principal `audit-logs` filters for one project."""
    window = f'timestamp>="{written(start)}" AND timestamp<"{written(end)}"'
    every_log = " OR ".join(
        f'log_id("cloudaudit.googleapis.com/{name}")'
        for name in ("activity", "data_access", "system_event", "policy")
    )
    secret_logs = (
        'log_id("cloudaudit.googleapis.com/data_access")'
        ' OR log_id("cloudaudit.googleapis.com/policy")'
    )
    secret_resources = " OR ".join(
        f"protoPayload.resourceName:{json.dumps(secret)}" for secret in RECONCILE_SECRETS
    )
    bootstrap_bucket = json.dumps(f"buckets/{project}-bootstrap-state")
    return (
        (
            "secret_access",
            "Secret reads (google-client-secret, platform-operator-output)",
            f"{window} AND ({secret_logs})"
            ' AND protoPayload.serviceName="secretmanager.googleapis.com"'
            ' AND protoPayload.methodName:"AccessSecretVersion"'
            f" AND ({secret_resources})",
        ),
        (
            "cloud_run_jobs",
            "Cloud Run jobs and executions (service account and command)",
            f"{window} AND ({every_log})"
            ' AND protoPayload.serviceName="run.googleapis.com"'
            ' AND (protoPayload.methodName:"Jobs." OR protoPayload.methodName:"Executions.")',
        ),
        (
            "bootstrap_env",
            "Bootstrap custom roles, log views/buckets and bootstrap-state",
            f"{window} AND ({every_log}) AND ("
            '(protoPayload.serviceName="iam.googleapis.com" AND protoPayload.methodName:"Role")'
            ' OR (protoPayload.serviceName="logging.googleapis.com"'
            ' AND (protoPayload.methodName:"View" OR protoPayload.methodName:"Bucket"))'
            ' OR (protoPayload.serviceName="storage.googleapis.com"'
            f" AND protoPayload.resourceName:{bootstrap_bucket}))",
        ),
    )


def every_bucket(page: Callable[[str], Mapping[str, Any]]) -> Iterator[Bucket]:
    """The buckets of a scope, given what answers a page token, the first being empty.

    Each page's are given before the next is asked for, which can fail.
    """
    token, seen = "", {""}
    while True:
        answer = page(token)
        for listed in answer.get("buckets", []):
            named = BUCKET_NAME.fullmatch(listed["name"])
            if named is None:
                raise ValueError
            created, updated = (
                timestamp(listed[key]) if key in listed else None
                for key in ("createTime", "updateTime")
            )
            yield Bucket(
                *named.groups(),
                int(listed["retentionDays"]),
                created,
                updated,
                listed.get("lifecycleState", "ACTIVE"),
                tuple(listed.get("restrictedFields", [])),
            )
        token = answer.get("nextPageToken", "")
        if not token:
            return
        if token in seen:
            raise ValueError
        seen.add(token)


def missing_buckets(buckets: Iterable[Bucket]) -> list[str]:
    return sorted(STANDARD_BUCKETS - {bucket.id for bucket in buckets})


def ancestors(answer: Iterable[Mapping[str, str]], project: str) -> list[Scope]:
    """The folders and organisation above a project, from the chain that starts with it."""
    chain = [Scope(resource["type"], resource["id"]) for resource in answer]
    first, *above = chain
    if (
        first != Scope("project", project)
        or not above
        or above[-1].kind != "organization"
        or any(scope.kind != "folder" for scope in above[:-1])
        or any(NUMBER.fullmatch(scope.id) is None for scope in above)
    ):
        raise ValueError
    return above


# What the entries say


def _nested(root: Any, *keys: str) -> Any:
    current = root
    for key in keys:
        if not isinstance(current, Mapping):
            return None
        current = current.get(key)
    return current


def _container_commands(containers: Any) -> list[str]:
    if not isinstance(containers, list):
        return []
    commands: list[str] = []
    for container in containers:
        if not isinstance(container, Mapping):
            continue
        parts: list[str] = []
        for field_name in ("command", "args"):
            values = container.get(field_name)
            if isinstance(values, list) and values:
                parts.extend(str(item) for item in values)
        if parts:
            commands.append(" ".join(parts))
    return commands


def run_job_details(payload: Mapping[str, Any]) -> str:
    """Service account and command/overrides extracted from a Cloud Run job audit payload."""
    request = payload.get("request")
    response = payload.get("response")
    service_accounts: list[str] = []
    for candidate in (
        _nested(request, "job", "template", "template", "serviceAccount"),
        _nested(response, "template", "template", "serviceAccount"),
        _nested(response, "metadata", "template", "serviceAccount"),
        _nested(response, "response", "template", "serviceAccount"),
        _nested(response, "template", "serviceAccount"),
        _nested(request, "spec", "template", "spec", "serviceAccountName"),
        _nested(response, "spec", "template", "spec", "serviceAccountName"),
    ):
        if isinstance(candidate, str) and candidate and candidate not in service_accounts:
            service_accounts.append(candidate)

    overrides = _container_commands(_nested(request, "overrides", "containerOverrides"))
    commands: list[str] = []
    for container_list in (
        _nested(request, "job", "template", "template", "containers"),
        _nested(response, "template", "template", "containers"),
        _nested(response, "metadata", "template", "containers"),
        _nested(response, "response", "template", "containers"),
        _nested(response, "template", "containers"),
        _nested(request, "spec", "template", "spec", "containers"),
        _nested(response, "spec", "template", "spec", "containers"),
    ):
        for command in _container_commands(container_list):
            if command not in commands:
                commands.append(command)

    parts: list[str] = []
    if service_accounts:
        parts.append(f"sa={', '.join(service_accounts)}")
    if overrides:
        parts.append(f"overrides={'; '.join(overrides)}")
    if commands:
        parts.append(f"cmd={'; '.join(commands)}")
    return " | ".join(parts)


def described(
    entry: Mapping[str, Any],
    principal: str,
    end: datetime,
    *,
    include_run_details: bool = False,
) -> Call:
    payload = entry["protoPayload"]
    log_type = urllib.parse.unquote(entry["logName"]).rpartition("/")[2]
    service = payload.get("serviceName", "")
    method = payload.get("methodName", "")
    who = payload.get("authenticationInfo", {})
    actor = who.get("principalEmail") or who.get("principalSubject") or "(not named)"
    delegates: list[str] = []
    for delegate in who.get("serviceAccountDelegationInfo", []):
        names = (
            delegate.get("firstPartyPrincipal", {}).get("principalEmail"),
            delegate.get("principalSubject"),
        )
        delegates += [name for name in names if name] or ["(not named)"]
    code = payload.get("status", {}).get("code", 0)
    outcome = {0: "ok", PERMISSION_DENIED: "denied (7)"}.get(code, f"error ({code})")
    named = {actor, who.get("principalSubject", ""), *delegates}
    # Cloud Logging's own comparisons ignore case.
    known = {alias.casefold() for alias in aliases(principal)}
    changes_logging = service == LOGGING_SERVICE and log_type == "activity"
    later = timestamp(entry["timestamp"]) >= end
    applies = {
        IAM_CHANGES: IAM_POLICY_METHOD.search(method)
        or (service == "iam.googleapis.com" and log_type == "activity"),
        KEYS_CREATED: KEY_METHOD.search(method),
        AUDIT_CHANGES: changes_logging or '"auditConfigDeltas":' in json.dumps(payload),
        REFUSALS: outcome != "ok" or log_type == "policy",
        DELEGATED: delegates,
    }
    return Call(
        time=entry["timestamp"],
        log_type=log_type,
        service=service,
        method=method,
        resource=payload.get("resourceName", ""),
        outcome=outcome,
        actor=f"{actor} (delegated by {', '.join(delegates)})" if delegates else actor,
        by_principal=any(name.casefold() in known for name in named),
        later=later,
        highlights=(LATER_CHANGES,) if later else tuple(name for name in applies if applies[name]),
        details=run_job_details(payload) if include_run_details else "",
    )


def is_routine_read(call: Call) -> bool:
    """Only pure, successful, unhighlighted Data Access reads on non-sensitive services."""
    if call.log_type != "data_access" or call.outcome != "ok" or call.highlights or call.later:
        return False
    if call.service.casefold() in SENSITIVE_READ_SERVICES:
        return False
    leaf = call.method.rpartition(".")[2]
    if not leaf or SENSITIVE_METHOD_PART.search(call.method):
        return False
    return ROUTINE_READ_LEAF.match(leaf) is not None


def instant(time: str) -> tuple[str, str]:
    """Sorts Google's times, which have up to nine decimal places and Python keeps six of."""
    seconds, _, fraction = time.removesuffix("Z").partition(".")
    return seconds, fraction.ljust(9, "0")


def expired(bucket: Bucket, start: datetime, now: datetime) -> str | None:
    kept_since = now - timedelta(days=bucket.retention_days)
    if start >= kept_since:
        return None
    return (
        f"it keeps entries for {bucket.retention_days} days, so any before"
        f" {written(kept_since)} are gone"
    )


def truncated(times: Sequence[str], limit: int, start: datetime, end: datetime) -> str | None:
    """Why the oldest entries, one more than --limit of them, are not all there are."""
    if len(times) <= limit:
        return None
    # Half way, which leaves both windows room for the later Logging changes each collects.
    split = timestamp(times[(limit + 1) // 2])
    if not timestamp(times[0]) < split < end:
        return f"more than {limit} entries, which no two windows would part: raise --limit"
    return (
        f"more than {limit} entries: review --start {written(start)} --end {written(split)}, then"
        f" --start {written(split)} --end {written(end)}"
    )


def cautions(found: BucketReview, start: datetime, end: datetime) -> list[str]:
    """What a reviewer should ask about a bucket, however whole its entries look."""
    bucket = found.bucket
    told = []
    for moment, happened in (
        (bucket.created, "created (was there one of its name before, with entries?)"),
        (bucket.updated, "last changed"),
    ):
        if moment and moment > start:
            after = "--end" if moment >= end else "--start"
            told.append(f"{happened} {written(moment)}, after {after}")
    if bucket.lifecycle != "ACTIVE":
        told.append(f"its state is {bucket.lifecycle}")
    if later := Counter(call.method for call in found.calls if call.later):
        methods = ", ".join(sorted(later))
        told.append(f"{later.total()} Logging changes after --end ({methods})")
    return told


def warnings_of(
    options: argparse.Namespace,
    reviewer: Mapping[str, Any],
    reviews: Iterable[ScopeReview],
    started: datetime,
) -> list[str]:
    warnings = []
    if options.end > started - INGESTION_LAG:
        warnings.append("--end is under an hour ago: some entries may not have arrived yet")
    # Impersonation may go through several accounts, separated by commas.
    impersonated = (reviewer["impersonated_service_account"] or "").split(",")
    accounts = {name.strip().casefold() for name in (reviewer["reviewing_account"], *impersonated)}
    if options.principal.casefold() in accounts:
        warnings.append("the reviewing account is the principal's own")
    for review in reviews:
        for found in review.buckets:
            where = f"{review.scope.name} {found.bucket.location}/{found.bucket.id}"
            warnings += [f"{where}: {told}" for told in cautions(found, options.start, options.end)]
    return warnings


def principal_entries(reviews: Iterable[ScopeReview]) -> int:
    return sum(bucket.principal_entries for review in reviews for bucket in review.buckets)


def run_status(
    reviews: Sequence[ScopeReview],
    reconciliations: Sequence[ReconciliationReview] = (),
) -> str:
    if any(review.status != "OK" for review in reviews) or any(
        reconciliation.status != "OK" for reconciliation in reconciliations
    ):
        return INCOMPLETE
    return COMPLETE if principal_entries(reviews) else NO_PRINCIPAL_ENTRIES


def exit_code(status: str, *, allow_zero: bool) -> int:
    if status == INCOMPLETE:
        return EXIT_INCOMPLETE
    if status == NO_PRINCIPAL_ENTRIES and not allow_zero:
        return EXIT_NO_PRINCIPAL_ENTRIES
    return 0


# What is written


def printable(text: str) -> str:
    """Without what a terminal would act on, or a new line that could forge another."""
    return "".join(character for character in text if character.isprintable())


def summary(
    status: str,
    options: argparse.Namespace,
    reviews: Sequence[ScopeReview],
    warnings: list[str],
    reconciliations: Sequence[ReconciliationReview] = (),
) -> str:
    lines = [
        f"Status: {status}",
        f"Principal: {options.principal}, named by {principal_entries(reviews)} entries",
        f"From {written(options.start)} until {written(options.end)}",
        *(f"Warning: {warning}" for warning in warnings),
        "",
        "Log buckets",
    ]
    for review in reviews:
        lines.append(f"  {review.scope.name}: {review.status}")
        lines += [f"    {FAILED}: {failure}" for failure in review.failures]
        for found in review.buckets:
            lines.append(
                f"    {found.bucket.location}/{found.bucket.id}: {found.status},"
                f" {found.entries} entries, {found.principal_entries} name the principal;"
                f" {found.later_changes} later Logging changes"
            )
            lines += [f"      {name}: {why}" for name, why in found.problems.items()]
    if reconciliations:
        lines += ["", "All-principal reconciliations"]
        for rec in reconciliations:
            where = f"{rec.bucket.location}/{rec.bucket.id}" if rec.bucket else RECONCILE_BUCKET
            lines.append(
                f"  projects/{rec.project} {where} ({rec.name}): {rec.status},"
                f" {len(rec.calls)} entries"
            )
            lines += [f"    {name}: {why}" for name, why in rec.problems.items()]
    for title, by_principal in (("The principal's entries", True), ("Other principals", False)):
        lines += ["", f"{title}: log | service | method | outcome | acting principal"]
        lines += grouped(reviews, by_principal=by_principal)
    lines += [
        "",
        "Highlights in what was read: first time | method | outcome | acting principal | resource",
    ]
    lines += highlighted(reviews)
    lines += ["", *BLIND_SPOTS.splitlines()]
    return "".join(f"{printable(line)}\n" for line in lines)


def grouped(reviews: Iterable[ScopeReview], *, by_principal: bool) -> Iterator[str]:
    for review in reviews:
        if review.failures:
            yield f"  {review.scope.name}: {FAILED}"
        for found in review.buckets:
            rows = Counter(
                (call.log_type, call.service, call.method, call.outcome, call.actor)
                for call in found.calls
                if call.by_principal == by_principal and not call.later
            )
            where = f"{review.scope.name} {found.bucket.location}/{found.bucket.id}"
            yield f"  {where}: {rows.total()} ({found.status})"
            for row, entries in sorted(rows.items()):
                yield f"    {entries:>6}  {' | '.join(row)}"


def highlighted(reviews: Sequence[ScopeReview]) -> Iterator[str]:
    calls = sorted(
        (call for review in reviews for found in review.buckets for call in found.calls),
        key=lambda call: instant(call.time),
    )
    for highlight in HIGHLIGHTS:
        first: dict[tuple[str, ...], str] = {}
        rows: Counter[tuple[str, ...]] = Counter()
        for call in calls:
            if highlight in call.highlights:
                # Whoever names a resource could forge the columns after it.
                row = (call.method, call.outcome, call.actor, call.resource)
                first.setdefault(row, call.time)
                rows[row] += 1
        yield f"  {highlight}: {rows.total()}"
        for row, time in first.items():
            yield f"    {rows[row]:>6}  {time} | {' | '.join(row)}"


def _problem_hint(problem: str, why: str) -> str | None:
    if problem == EXPIRED:
        return "Hard stop (STY-313 S1): record the retention gap and return to the owner."
    if problem == FAILED and ("PERMISSION_DENIED" in why or "does not have permission" in why):
        return (
            "Grant temporary roles/logging.privateLogViewer + roles/browser on that scope,"
            " or ask the platform team to run with --folder/--organization."
        )
    return None


def _triage_problems(
    reviews: Sequence[ScopeReview], reconciliations: Sequence[ReconciliationReview]
) -> list[str]:
    lines: list[str] = []
    for review in reviews:
        for failure in review.failures:
            lines.append(f"  {review.scope.name}: {FAILED} — {failure}")
            if hint := _problem_hint(FAILED, failure):
                lines.append(f"    -> {hint}")
        for found in review.buckets:
            where = f"{review.scope.name} {found.bucket.location}/{found.bucket.id}"
            for problem, why in found.problems.items():
                lines.append(f"  {where}: {problem} — {why}")
                if hint := _problem_hint(problem, why):
                    lines.append(f"    -> {hint}")
    for rec in reconciliations:
        where = f"projects/{rec.project} {RECONCILE_BUCKET} ({rec.name})"
        for problem, why in rec.problems.items():
            lines.append(f"  {where}: {problem} — {why}")
            if hint := _problem_hint(problem, why):
                lines.append(f"    -> {hint}")
    return lines


def triage(
    status: str,
    options: argparse.Namespace,
    reviews: Sequence[ScopeReview],
    warnings: list[str],
    reconciliations: Sequence[ReconciliationReview] = (),
) -> str:
    """Concise, neutral plain-English triage checklist for the reviewer."""
    next_due = written(options.end + timedelta(days=ROLLING_CAPTURE_DAYS))
    rolling_line = (
        "Next step: resolve the collection problems below before advancing the rolling window."
        if status == INCOMPLETE
        else f"Next rolling capture: start at {written(options.end)}, due by {next_due}"
        f" (<={ROLLING_CAPTURE_DAYS} days after --end)."
    )
    bucket_count = sum(len(review.buckets) for review in reviews)
    lines = [
        f"Status: {status}",
        f"Principal: {options.principal}, named by {principal_entries(reviews)} entries",
        f"Window: {written(options.start)} to {written(options.end)} (UTC)",
        f"Scopes checked: {len(reviews)} scopes, {bucket_count} buckets",
        rolling_line,
        (
            "Note: neutral grouping to aid review; a zero count or collapsed read does not"
            " prove nothing went wrong (check summary.txt and blind spots)."
        ),
    ]

    problem_lines = _triage_problems(reviews, reconciliations)
    if problem_lines:
        lines += ["", "Collection problems — action needed", *problem_lines]

    if warnings:
        lines += ["", "Warnings", *(f"  - {warning}" for warning in warnings)]

    all_calls = sorted(
        (call for review in reviews for found in review.buckets for call in found.calls),
        key=lambda call: instant(call.time),
    )

    lines += [
        "",
        "High-priority security events: count  first time | method | outcome | acting principal"
        " | resource",
    ]
    for highlight in TRIAGE_HIGHLIGHTS:
        first: dict[tuple[str, ...], str] = {}
        rows: Counter[tuple[str, ...]] = Counter()
        for call in all_calls:
            if highlight in call.highlights:
                row = (call.method, call.outcome, call.actor, call.resource)
                first.setdefault(row, call.time)
                rows[row] += 1
        lines.append(f"  {highlight}: {rows.total()}")
        for row, time in first.items():
            lines.append(f"    {rows[row]:>6}  {time} | {' | '.join(row)}")

    other_first: dict[tuple[str, ...], str] = {}
    other_rows: Counter[tuple[str, ...]] = Counter()
    routine_rows: Counter[tuple[str, str]] = Counter()
    for call in all_calls:
        if call.highlights or call.later:
            continue
        if is_routine_read(call):
            routine_rows[(call.service, call.actor)] += 1
        else:
            row = (
                call.log_type,
                call.service,
                call.method,
                call.outcome,
                call.actor,
                call.resource,
            )
            other_first.setdefault(row, call.time)
            other_rows[row] += 1

    lines += [
        "",
        f"Other mutations and sensitive reads to verify ({other_rows.total()} entries):"
        " count  first time | log | service | method | outcome | acting principal | resource",
    ]
    if other_rows:
        for row, time in other_first.items():
            lines.append(f"    {other_rows[row]:>6}  {time} | {' | '.join(row)}")
    else:
        lines.append("  (none)")

    if reconciliations:
        lines += ["", "All-principal audit-logs reconciliation (STY-313 S1)"]
        for rec in reconciliations:
            lines.append(
                f"  projects/{rec.project} — {rec.title}: {rec.status}, {len(rec.calls)} entries"
            )
            for problem, why in rec.problems.items():
                lines.append(f"    {problem}: {why}")
            rec_calls = sorted(rec.calls, key=lambda call: instant(call.time))
            rec_first: dict[tuple[str, ...], str] = {}
            rec_rows: Counter[tuple[str, ...]] = Counter()
            for call in rec_calls:
                row = (
                    call.log_type,
                    call.method,
                    call.outcome,
                    call.actor,
                    call.resource,
                    call.details,
                )
                rec_first.setdefault(row, call.time)
                rec_rows[row] += 1
            for row, time in rec_first.items():
                *columns, details = row
                lines.append(f"    {rec_rows[row]:>6}  {time} | {' | '.join(columns)}")
                if details:
                    lines.append(f"            details: {details}")

    lines += [
        "",
        f"Collapsed routine read-only Data Access ({routine_rows.total()} entries"
        " across non-sensitive services; full list in summary.txt)",
    ]
    if routine_rows:
        for (service, actor), count in sorted(routine_rows.items()):
            lines.append(f"    {count:>6}  {service} | {actor}")
    else:
        lines.append("  (none)")

    lines += ["", *BLIND_SPOTS.splitlines()]
    if reconciliations:
        reconciled_projects = ", ".join(dict.fromkeys(rec.project for rec in reconciliations))
        lines.append(
            f"- Note: --reconcile-project additionally read all-principal {RECONCILE_BUCKET}"
            f" slices for secret access, Cloud Run jobs and bootstrap-env on {reconciled_projects}"
            " only; other services and projects keep the blind spots above."
        )
    return "".join(f"{printable(line)}\n" for line in lines)


def manifest(
    status: str,
    options: argparse.Namespace,
    reviews: Sequence[ScopeReview],
    warnings: list[str],
    digests: Mapping[str, str],
    reviewer: Mapping[str, Any],
    reconciliations: Sequence[ReconciliationReview] = (),
) -> dict[str, Any]:
    return {
        "status": status,
        **reviewer,
        "principal": options.principal,
        "principal_entries": principal_entries(reviews),
        "start": written(options.start),
        "end": written(options.end),
        "filter": audit_filter(options.principal, options.start, options.end),
        "view": VIEW,
        "limit": options.limit,
        "allow_zero_principal_entries": options.allow_zero_principal_entries,
        "warnings": warnings,
        "scopes": [
            {
                "name": review.scope.name,
                "status": review.status,
                "failures": review.failures,
                "buckets": [
                    {
                        "location": found.bucket.location,
                        "id": found.bucket.id,
                        "retention_days": found.bucket.retention_days,
                        "created": found.bucket.created and written(found.bucket.created),
                        "updated": found.bucket.updated and written(found.bucket.updated),
                        "lifecycle_state": found.bucket.lifecycle,
                        "restricted_fields": list(found.bucket.restricted_fields),
                        "status": found.status,
                        "problems": found.problems,
                        "entries": found.entries,
                        "later_logging_changes": found.later_changes,
                        "principal_entries": found.principal_entries,
                        "file": found.file,
                    }
                    for found in review.buckets
                ],
            }
            for review in reviews
        ],
        "reconciliations": [
            {
                "project": rec.project,
                "name": rec.name,
                "title": rec.title,
                "bucket": rec.bucket and f"{rec.bucket.location}/{rec.bucket.id}",
                "retention_days": rec.bucket and rec.bucket.retention_days,
                "filter": rec.filter_expression,
                "status": rec.status,
                "problems": rec.problems,
                "entries": len(rec.calls),
                "file": rec.file,
            }
            for rec in reconciliations
        ],
        "sha256": dict(digests),
    }


class Bundle:
    """The directory of evidence, which only its owner can read."""

    def __init__(self, directory: Path) -> None:
        self.directory = directory
        self.digests: dict[str, str] = {}
        try:
            directory.mkdir(mode=0o700)
        except OSError as error:
            raise RefusedError(f"--out-dir could not be made: {error.strerror}.") from None

    def write(self, name: str, content: bytes) -> str:
        """Its SHA-256. The file appears under its name only once whole, and over no other."""
        path, part = self.directory / name, self.directory / f"{name}.part"
        if os.path.lexists(path):
            raise FileExistsError(errno.EEXIST, "two files would have one name")
        descriptor = os.open(part, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with open(descriptor, "wb") as file:
            file.write(content)
        part.rename(path)
        self.digests[name] = hashlib.sha256(content).hexdigest()
        return self.digests[name]


# What is run


def gcloud_json(doing: str, *arguments: str) -> Any:
    try:
        return json.loads(run_gcloud(doing, [*arguments, "--format=json"]))
    except ValueError:
        raise GcloudError(f"gcloud's answer {doing} is not JSON.") from None


def reviewed_by(config: Any, versions: Any, environ: Mapping[str, str]) -> dict[str, Any]:
    """Whose access the review has and with which gcloud, as gcloud itself gives them."""
    if not isinstance(config, dict) or not config.get("core", {}).get("account"):
        raise RefusedError("gcloud has no active account: run gcloud auth login.")
    if not isinstance(versions, dict) or not versions.get("Google Cloud SDK"):
        raise RefusedError("gcloud does not give its version.")
    settings = config.get("auth", {})
    # Each of these is used in place of the active account, and need not be its own.
    if (
        environ.get("CLOUDSDK_AUTH_ACCESS_TOKEN")
        or settings.get("access_token_file")
        or settings.get("credential_file_override")
    ):
        raise RefusedError("gcloud is given a credential that names nobody: use gcloud auth login.")
    return {
        "reviewing_account": config["core"]["account"],
        "impersonated_service_account": settings.get("impersonate_service_account"),
        "gcloud_version": versions["Google Cloud SDK"],
    }


def bucket_page(scope: Scope, access_token: str, page_token: str) -> Any:
    query = urllib.parse.urlencode({"pageSize": 100, "pageToken": page_token})
    request = urllib.request.Request(
        f"https://logging.googleapis.com/v2/{scope.name}/locations/-/buckets?{query}"
    )
    # Never sent on to wherever an answer might redirect.
    request.add_unredirected_header("Authorization", f"Bearer {access_token}")
    with urllib.request.urlopen(request, timeout=CALL_SECONDS) as answer:
        return json.load(answer)


def scopes_to_review(options: argparse.Namespace) -> list[ScopeReview]:
    """Each scope once: those named, and what is above each project."""
    reviews: dict[Scope, ScopeReview] = {}
    projects = list(dict.fromkeys((*options.project, *options.reconcile_project)))
    for project in projects:
        scope = Scope("project", project)
        reviews.setdefault(scope, ScopeReview(scope))
    for kind in ("folder", "organization"):
        for name in getattr(options, kind):
            scope = Scope(kind, name)
            reviews.setdefault(scope, ScopeReview(scope))
    for project in projects:
        try:
            answer = gcloud_json("finding what is above it", "projects", "get-ancestors", project)
            above = ancestors(answer, project)
        except GcloudError as error:
            reviews[Scope("project", project)].failures.append(str(error))
        except (AttributeError, KeyError, TypeError, ValueError):
            reviews[Scope("project", project)].failures.append(
                "The answer does not lead from the project to its organisation."
            )
        else:
            for scope in above:
                reviews.setdefault(scope, ScopeReview(scope))
    return list(reviews.values())


def find_buckets(review: ScopeReview) -> None:
    buckets: dict[tuple[str, str], Bucket] = {}
    try:
        token = run_gcloud("getting an access token", ["auth", "print-access-token"])
        access_token = token.decode().strip()
        for bucket in every_bucket(lambda page: bucket_page(review.scope, access_token, page)):
            buckets[bucket.location, bucket.id] = bucket
    except GcloudError as error:
        review.failures.append(str(error))
    except urllib.error.HTTPError as error:
        review.failures.append(f"Listing its log buckets was refused: HTTP {error.code}.")
    except (OSError, http.client.HTTPException) as error:
        review.failures.append(f"Its log buckets could not be listed: {type(error).__name__}.")
    except (AttributeError, KeyError, TypeError, ValueError):
        review.failures.append("The list of its log buckets is not in a form this knows.")
    else:
        missing = missing_buckets(buckets.values())
        review.failures += [f"It lists no {name} bucket." for name in missing]
    review.buckets = [BucketReview(bucket) for bucket in buckets.values()]


def read_logs_with_filter(
    scope: Scope, bucket: Bucket, filter_expression: str, options: argparse.Namespace
) -> bytes:
    return run_gcloud(
        "reading the logs",
        [
            "logging",
            "read",
            filter_expression,
            f"--{scope.kind}={scope.id}",
            f"--location={bucket.location}",
            f"--bucket={bucket.id}",
            f"--view={VIEW}",
            "--order=asc",
            f"--limit={options.limit + 1}",
            "--format=json",
        ],
        seconds=READ_SECONDS,
    )


def read_logs(scope: Scope, bucket: Bucket, options: argparse.Namespace) -> bytes:
    return read_logs_with_filter(
        scope, bucket, audit_filter(options.principal, options.start, options.end), options
    )


def _load_entries(
    bucket: Bucket,
    file: str,
    options: argparse.Namespace,
    bundle: Bundle,
    read_raw: Callable[[], bytes],
    *,
    include_run_details: bool = False,
) -> tuple[list[Call], dict[str, str], str | None]:
    """Reads, validates, stores and checks one bucket query's JSON entries."""
    problems: dict[str, str] = {}
    calls: list[Call] = []
    saved: str | None = None
    try:
        raw = read_raw()
        entries = json.loads(raw)
        if not isinstance(entries, list):
            raise ValueError
        bundle.write(file, raw)
        saved = file
        calls = [
            described(
                entry,
                options.principal,
                options.end,
                include_run_details=include_run_details,
            )
            for entry in entries
        ]
        if why := truncated(
            [call.time for call in calls], options.limit, options.start, options.end
        ):
            problems[TRUNCATED] = why
        if bucket.restricted_fields:
            problems[FAILED] = (
                f"it restricts {', '.join(bucket.restricted_fields)}, which may be missing"
            )
    except GcloudError as error:
        problems[FAILED] = str(error)
    except (AttributeError, KeyError, TypeError, ValueError):
        problems[FAILED] = "gcloud's answer is not in a form this knows."
    # Judged once they are read, since entries expire in the meantime too.
    if why := expired(bucket, options.start, datetime.now(UTC)):
        problems[EXPIRED] = why
    return calls, problems, saved


def review_reconciliation(
    review: ScopeReview,
    options: argparse.Namespace,
    bundle: Bundle,
    read: Callable[[Scope, Bucket, str, argparse.Namespace], bytes] = read_logs_with_filter,
) -> list[ReconciliationReview]:
    """Runs the three STY-313 S1 all-principal queries against a project's `audit-logs` bucket."""
    project = review.scope.id
    matches = [found.bucket for found in review.buckets if found.bucket.id == RECONCILE_BUCKET]
    results: list[ReconciliationReview] = []
    for name, title, filter_expression in reconciliation_filters(
        project, options.start, options.end
    ):
        if len(matches) != 1:
            reason = (
                f"no {RECONCILE_BUCKET} bucket was found in this project"
                if not matches
                else f"more than one {RECONCILE_BUCKET} bucket was found in this project"
            )
            results.append(
                ReconciliationReview(
                    project=project,
                    name=name,
                    title=title,
                    filter_expression=filter_expression,
                    problems={FAILED: reason},
                )
            )
            continue
        bucket = matches[0]
        calls, problems, saved = _load_entries(
            bucket,
            f"reconcile.{project}.{name}.json",
            options,
            bundle,
            lambda b=bucket, f=filter_expression: read(review.scope, b, f, options),
            include_run_details=(name == "cloud_run_jobs"),
        )
        results.append(
            ReconciliationReview(
                project=project,
                name=name,
                title=title,
                filter_expression=filter_expression,
                bucket=bucket,
                problems=problems,
                calls=calls,
                file=saved,
            )
        )
    return results


def review_bucket(
    scope: Scope,
    found: BucketReview,
    options: argparse.Namespace,
    bundle: Bundle,
    read: Callable[[Scope, Bucket, argparse.Namespace], bytes] = read_logs,
) -> None:
    file = f"{scope.kind}.{scope.id}.{found.bucket.location}.{found.bucket.id}.json"
    calls, problems, saved = _load_entries(
        found.bucket,
        file,
        options,
        bundle,
        lambda: read(scope, found.bucket, options),
    )
    found.calls = calls
    found.problems.update(problems)
    found.file = saved


def collect(
    options: argparse.Namespace, reviewer: Mapping[str, Any], bundle: Bundle, started: datetime
) -> str:
    """The run's status, once the whole bundle is written."""
    reviews = scopes_to_review(options)
    by_scope = {review.scope: review for review in reviews}
    for review in reviews:
        say(printable(f"Reading {review.scope.name}"))
        find_buckets(review)
        for found in review.buckets:
            review_bucket(review.scope, found, options, bundle)
    reconciliations: list[ReconciliationReview] = []
    for project in dict.fromkeys(options.reconcile_project):
        say(printable(f"Reconciling projects/{project} {RECONCILE_BUCKET}"))
        reconciliations += review_reconciliation(
            by_scope[Scope("project", project)], options, bundle
        )
    status = run_status(reviews, reconciliations)
    warnings = warnings_of(options, reviewer, reviews, started)
    bundle.write(
        "summary.txt", summary(status, options, reviews, warnings, reconciliations).encode()
    )
    bundle.write("triage.txt", triage(status, options, reviews, warnings, reconciliations).encode())
    recorded = manifest(
        status, options, reviews, warnings, bundle.digests, reviewer, reconciliations
    )
    bundle.write("manifest.json", json.dumps(recorded, indent=2).encode() + b"\n")
    for warning in warnings:
        say(printable(f"Warning: {warning}"))
    return status


def show(bundle: Bundle) -> None:
    """The triage report and the manifest's digest, which stderr has too if stdout is not read."""
    digest = f"manifest.json SHA-256: {bundle.digests['manifest.json']}"
    try:
        sys.stdout.reconfigure(errors="backslashreplace")
        print((bundle.directory / "triage.txt").read_text(encoding="utf-8"))
        print(f"Full per-bucket breakdown: {bundle.directory / 'summary.txt'}")
        print(digest, flush=True)
    except OSError:
        # Or Python tries it again as it exits, and fails with a code of its own.
        os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
        say(f"The triage report was not all printed: read triage.txt and summary.txt.\n{digest}")


def main() -> int:
    if None in (sys.stdout, sys.stderr):
        say("stdout and stderr must both be open. Nothing was written.")
        return EXIT_REFUSED
    started = datetime.now(UTC)
    options = parse(sys.argv[1:], started)
    if shutil.which("gcloud") is None:
        say("gcloud is not installed, or not on the PATH. Nothing was written.")
        return EXIT_REFUSED
    try:
        reviewer = {
            **reviewed_by(
                gcloud_json("reading its configuration", "config", "list"),
                gcloud_json("reading its version", "version"),
                os.environ,
            ),
            "started": written(started),
        }
        bundle = Bundle(options.out_dir)
    except (RefusedError, GcloudError) as error:
        say(f"{error} Nothing was written.")
        return EXIT_REFUSED
    try:
        status = collect(options, reviewer, bundle, started)
    except OSError as error:
        say(f"Stopped: {error.strerror}. A directory without manifest.json is not a review.")
        return EXIT_INCOMPLETE
    except KeyboardInterrupt:
        say("Interrupted. A directory without manifest.json is not a review.")
        return EXIT_INTERRUPTED
    show(bundle)
    say(printable(f"{status}: {bundle.directory}"))
    return exit_code(status, allow_zero=options.allow_zero_principal_entries)


if __name__ == "__main__":
    sys.exit(main())
