"""The waits and the port check `apps/api/scripts/api.sh` runs (CHO-071, CHO-097).

    python -m tools.readiness ports-free <port>...
    python -m tools.readiness process <pid> <url> <label>
    python -m tools.readiness container <name> <url> [--host-header <host>]

`ports-free` fails, naming the first, when anything accepts a connection on one of the
ports on 127.0.0.1, where the image commands publish theirs. `process` waits for `<url>`
to answer while the process `<pid>` runs, as the local mock provider started in the
background must; `container` while the Docker container `<name>` runs, sending `<host>`
as the request's `Host`, and prints the container's log when it fails. Each exits 1
with one line naming what failed, 0 once the URL answers 2xx. Requests go to the URL
itself, never through a proxy the environment names.
"""

import argparse
import enum
import http.client
import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable, Sequence
from typing import Final

LOOPBACK: Final = "127.0.0.1"
CHECK_SECONDS: Final = 1.0
# The local mock provider starts in under a second; a container image's server, after
# its imports, in a few.
PROCESS_ATTEMPTS: Final = 50
PROCESS_INTERVAL: Final = 0.1
CONTAINER_ATTEMPTS: Final = 60
CONTAINER_INTERVAL: Final = 1.0

_DIRECT: Final = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class Outcome(enum.Enum):
    READY = "ready"
    EXITED = "exited"
    TIMEOUT = "timeout"


def wait_until(
    ready: Callable[[], bool],
    alive: Callable[[], bool],
    *,
    attempts: int,
    interval: float,
    sleep: Callable[[float], None] | None = None,
) -> Outcome:
    """Checks `ready`, then `alive`, up to `attempts` times, `interval` seconds apart."""
    pause = time.sleep if sleep is None else sleep  # noqa: TID251 - a poll interval
    for attempt in range(attempts):
        if ready():
            return Outcome.READY
        if not alive():
            return Outcome.EXITED
        if attempt < attempts - 1:
            pause(interval)
    return Outcome.TIMEOUT


def answers(url: str, host_header: str | None = None) -> bool:
    """Whether `url` answers 2xx within a second, asked for the host `host_header` if given."""
    headers = {} if host_header is None else {"Host": host_header}
    request = urllib.request.Request(url, headers=headers)  # noqa: S310 - api.sh's http URLs
    try:
        with _DIRECT.open(request, timeout=CHECK_SECONDS):
            return True
    except urllib.error.HTTPError as error:
        # An error status; closed, as it holds the answer open.
        error.close()
        return False
    except OSError, http.client.HTTPException:
        # Refused, timed out or reset.
        return False


def port_taken(port: int) -> bool:
    """Whether anything accepts a connection on 127.0.0.1:`port`."""
    try:
        socket.create_connection((LOOPBACK, port), timeout=CHECK_SECONDS).close()
    except OSError:
        return False
    return True


def process_alive(pid: int) -> bool:
    """Whether the process `pid` still runs."""
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        # Running, as another user.
        return True
    return True


def container_running(name: str) -> bool:
    """Whether Docker reports the container `name` running."""
    inspected = subprocess.run(  # noqa: S603 - a fixed command, api.sh's container name
        ["docker", "inspect", "--format", "{{.State.Running}}", name],  # noqa: S607
        capture_output=True,
        text=True,
        check=False,
    )
    return inspected.stdout.strip() == "true"


def _fail(message: str) -> int:
    print(f"api: {message}", file=sys.stderr)  # noqa: T201 - the one line api.sh shows
    return 1


def _ports_free(ports: Sequence[int]) -> int:
    for port in ports:
        if port_taken(port):
            return _fail(f"{LOOPBACK}:{port} is already taken: stop the server there first")
    return 0


def _process(pid: int, url: str, label: str) -> int:
    outcome = wait_until(
        lambda: answers(url),
        lambda: process_alive(pid),
        attempts=PROCESS_ATTEMPTS,
        interval=PROCESS_INTERVAL,
    )
    if outcome is Outcome.EXITED:
        return _fail(f"{label} exited before becoming ready on {url}")
    if outcome is Outcome.TIMEOUT:
        return _fail(f"{label} did not become ready on {url}")
    return 0


def _container(name: str, url: str, host_header: str | None) -> int:
    outcome = wait_until(
        lambda: answers(url, host_header=host_header),
        lambda: container_running(name),
        attempts=CONTAINER_ATTEMPTS,
        interval=CONTAINER_INTERVAL,
    )
    if outcome is Outcome.READY:
        return 0
    if outcome is Outcome.EXITED:
        status = _fail(f"container {name} is not running")
    else:
        status = _fail(f"container {name} never answered {url}")
    sys.stderr.flush()
    subprocess.run(  # noqa: S603 - a fixed command, api.sh's container name
        ["docker", "logs", name],  # noqa: S607
        stdout=sys.stderr,
        stderr=subprocess.STDOUT,
        check=False,
    )
    return status


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m tools.readiness")
    commands = parser.add_subparsers(dest="command", required=True)
    ports = commands.add_parser("ports-free")
    ports.add_argument("ports", nargs="+", type=int)
    process = commands.add_parser("process")
    process.add_argument("pid", type=int)
    process.add_argument("url")
    process.add_argument("label")
    container = commands.add_parser("container")
    container.add_argument("name")
    container.add_argument("url")
    container.add_argument("--host-header")
    args = parser.parse_args(argv)
    if args.command == "ports-free":
        return _ports_free(args.ports)
    if args.command == "process":
        return _process(args.pid, args.url, args.label)
    return _container(args.name, args.url, args.host_header)


if __name__ == "__main__":
    sys.exit(main())
