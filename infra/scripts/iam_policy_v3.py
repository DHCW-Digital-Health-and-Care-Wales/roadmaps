"""Edits and inspects Google Cloud IAM v3 policies read from v2 REST `:getIamPolicy`
responses (docs/operations/google-cloud-hosting.md).

    python3 -I infra/scripts/iam_policy_v3.py update \\
      --input "$d/current.json" --output "$d/request.json" \\
      --action add --mode conditional --role "$ROLE" --member "$MEMBER" \\
      --title "$TITLE" --expiry "$EXPIRY"

    python3 -I infra/scripts/iam_policy_v3.py has-unconditional \\
      --input "$work/policy.json" --role roles/logging.viewAccessor

Standard library only, for Python 3.11 or later; its unit tests are
infra/tests/test_iam_policy_v3.py.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

EXPIRY_PATTERN = re.compile(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z")
MAX_GRANT_LIFETIME = timedelta(hours=2)


class PolicyError(ValueError):
    """An IAM v3 policy or update request was invalid."""


def _require_token(value: str, name: str) -> str:
    if not value or any(ch.isspace() for ch in value):
        raise PolicyError(f"{name} must be a non-empty value with no whitespace")
    return value


def _require_typed_member(member: str) -> str:
    _require_token(member, "member")
    prefix, sep, identifier = member.partition(":")
    if not sep or not prefix or not identifier:
        raise PolicyError(
            "member must be a typed IAM principal (for example user:... or serviceAccount:...)"
        )
    return member


def _validated_bindings(policy: Any) -> list[dict[str, Any]]:
    if not isinstance(policy, Mapping):
        raise PolicyError("policy must be a JSON object")
    raw_bindings = policy.get("bindings", [])
    if not isinstance(raw_bindings, list):
        raise PolicyError("policy bindings must be a list")
    validated: list[dict[str, Any]] = []
    for entry in raw_bindings:
        if not isinstance(entry, Mapping):
            raise PolicyError("each policy binding must be a JSON object")
        binding = dict(entry)
        if "members" in binding:
            members = binding["members"]
            if not isinstance(members, list) or not all(isinstance(m, str) for m in members):
                raise PolicyError("binding members must be a list of strings")
            binding["members"] = list(members)
        if "condition" in binding and binding["condition"] is not None:
            if not isinstance(binding["condition"], Mapping):
                raise PolicyError("binding condition must be a JSON object")
            binding["condition"] = dict(binding["condition"])
        validated.append(binding)
    return validated


def validate_expiry(expiry: str, *, now: datetime | None = None) -> str:
    """Validates an RFC 3339 UTC timestamp strictly in the future and at most 2 hours ahead."""
    if not EXPIRY_PATTERN.fullmatch(expiry):
        raise PolicyError("expiry must be RFC 3339 UTC (YYYY-MM-DDTHH:MM:SSZ)")
    try:
        until = datetime.fromisoformat(expiry)
    except ValueError as exc:
        raise PolicyError("expiry is not a valid UTC date and time") from exc
    if now is None:
        current = datetime.now(UTC)
    else:
        if now.tzinfo is None or now.utcoffset() is None:
            raise PolicyError("now must be timezone-aware")
        current = now.astimezone(UTC)
    if not (current < until <= current + MAX_GRANT_LIFETIME):
        raise PolicyError("expiry must be in the future and at most two hours ahead")
    return expiry


def parse_allow_unconditional(raw: str) -> bool:
    """Interprets the explicit unconditional-mode guard value."""
    if raw == "":
        return False
    if raw == "yes":
        return True
    raise PolicyError("--allow-unconditional must be empty or 'yes'")


def has_unconditional_binding(policy: Mapping[str, Any], *, role: str) -> bool:
    """Whether the policy holds an unconditional binding for `role`."""
    _require_token(role, "role")
    bindings = _validated_bindings(policy)
    return any(binding.get("role") == role and not binding.get("condition") for binding in bindings)


def update_policy(
    policy: Mapping[str, Any],
    *,
    action: str,
    role: str,
    member: str,
    mode: str = "conditional",
    allow_unconditional: bool = False,
    title: str = "",
    expiry: str = "",
    now: datetime | None = None,
) -> dict[str, Any]:
    """Returns a version-3 IAM policy with `member`'s binding added or removed."""
    if action not in {"add", "remove"}:
        raise PolicyError(f"unsupported action: {action}")
    if mode not in {"conditional", "unconditional"}:
        raise PolicyError(f"unsupported mode: {mode}")
    if mode == "unconditional" and not allow_unconditional:
        raise PolicyError("unconditional mode requires --allow-unconditional=yes")
    if mode == "conditional" and allow_unconditional:
        raise PolicyError("--allow-unconditional is only valid with --mode unconditional")
    _require_token(role, "role")
    if action == "add":
        _require_typed_member(member)
    else:
        _require_token(member, "member")
    if mode == "conditional" and (not title or title != title.strip()):
        raise PolicyError(
            "title is required in conditional mode without leading/trailing whitespace"
        )

    bindings = _validated_bindings(policy)
    etag = policy.get("etag")
    if not isinstance(etag, str) or not etag:
        raise PolicyError("policy is missing a non-empty etag")

    validated_expiry = (
        validate_expiry(expiry, now=now) if action == "add" and mode == "conditional" else ""
    )

    kept: list[dict[str, Any]] = []
    removed = False
    for binding in bindings:
        cond = binding.get("condition")
        matches = binding.get("role") == role and (
            (mode == "unconditional" and not cond)
            or (mode == "conditional" and isinstance(cond, Mapping) and cond.get("title") == title)
        )
        members = binding.get("members", [])
        if matches and member in members:
            removed = True
            remaining = [m for m in members if m != member]
            if remaining:
                kept.append({**binding, "members": remaining})
        else:
            kept.append(binding)

    if action == "remove" and not removed:
        raise PolicyError("no matching binding found for member")

    if action == "add":
        if mode == "conditional":
            kept.append(
                {
                    "role": role,
                    "members": [member],
                    "condition": {
                        "title": title,
                        "expression": f'request.time < timestamp("{validated_expiry}")',
                    },
                }
            )
        else:
            merged = False
            for binding in kept:
                if binding.get("role") == role and not binding.get("condition"):
                    binding["members"] = [*binding.get("members", []), member]
                    merged = True
                    break
            if not merged:
                kept.append({"role": role, "members": [member]})

    return {**policy, "version": 3, "etag": etag, "bindings": kept}


def _read_json(path: str) -> Any:
    try:
        raw = sys.stdin.read() if path == "-" else Path(path).read_text(encoding="utf-8")
    except OSError as exc:
        raise PolicyError(f"could not read policy input: {exc.strerror or exc}") from exc
    try:
        return json.loads(raw)
    except json.JSONDecodeError as exc:
        raise PolicyError(f"invalid policy JSON: {exc.msg}") from exc


def _write_json(path: str, payload: Mapping[str, Any]) -> None:
    encoded = json.dumps(payload)
    if path == "-":
        sys.stdout.write(encoded + "\n")
        return
    try:
        Path(path).write_text(encoded, encoding="utf-8")
    except OSError as exc:
        raise PolicyError(f"could not write request output: {exc.strerror or exc}") from exc


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Edit or inspect Google Cloud IAM v3 policies from v2 REST responses."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    update_parser = subparsers.add_parser(
        "update", help="Build a version-3 :setIamPolicy request body from a :getIamPolicy response."
    )
    update_parser.add_argument("--input", required=True, help="Path to :getIamPolicy JSON, or '-'.")
    update_parser.add_argument(
        "--output", required=True, help="Path for :setIamPolicy request JSON, or '-'."
    )
    update_parser.add_argument("--action", required=True, choices=("add", "remove"))
    update_parser.add_argument(
        "--mode", default="conditional", choices=("conditional", "unconditional")
    )
    update_parser.add_argument(
        "--allow-unconditional",
        nargs="?",
        const="yes",
        default="",
        help="Must be 'yes' (or bare flag) when --mode unconditional.",
    )
    update_parser.add_argument("--role", required=True)
    update_parser.add_argument("--member", required=True)
    update_parser.add_argument("--title", default="")
    update_parser.add_argument("--expiry", default="")

    check_parser = subparsers.add_parser(
        "has-unconditional",
        help="Print 'yes' if an unconditional binding for --role exists, else 'no'.",
    )
    check_parser.add_argument("--input", required=True, help="Path to :getIamPolicy JSON, or '-'.")
    check_parser.add_argument("--role", required=True)

    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)
    try:
        policy = _read_json(args.input)
        if args.command == "has-unconditional":
            print("yes" if has_unconditional_binding(policy, role=args.role) else "no")
            return 0
        updated = update_policy(
            policy,
            action=args.action,
            mode=args.mode,
            allow_unconditional=parse_allow_unconditional(args.allow_unconditional),
            role=args.role,
            member=args.member,
            title=args.title,
            expiry=args.expiry,
        )
        _write_json(args.output, {"policy": updated})
        return 0
    except PolicyError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
