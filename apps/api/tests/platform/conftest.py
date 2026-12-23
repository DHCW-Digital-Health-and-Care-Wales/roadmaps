import json
from collections.abc import Callable
from pathlib import Path

import pytest

from roadmaps_api.platform import launch
from tests.platform.support import MOUNTED

type Mount = Callable[[object], None]


@pytest.fixture
def mount(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Mount:
    """Mounts a job's configuration, `MOUNTED` until called with another."""
    path = tmp_path / "platform.json"
    monkeypatch.setattr(launch, "CONFIG_FILE", path)

    def write(config: object) -> None:
        path.write_text(json.dumps(config), encoding="utf-8")

    write(MOUNTED)
    return write


@pytest.fixture
def isolated(monkeypatch: pytest.MonkeyPatch) -> None:
    """The process as `python -I` starts it."""
    monkeypatch.setattr(launch, "is_isolated", lambda: True)
