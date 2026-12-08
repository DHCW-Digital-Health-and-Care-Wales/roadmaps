"""D4: import-linter's confinement contracts reject a break, so none of them passes vacuously.

One run over one copy of `src/`, planted with a break of each of the three confinement
contracts (the sign-in libraries, the sessions repository, the merge's purity), which
the source alone never shows broken; ruff's banned imports are config ruff applies itself.
"""

import shutil
import subprocess
import sys
from pathlib import Path

API_DIR = Path(__file__).parent.parent

# (module planted, its import, the illegal import lint-imports then reports)
BREAKS = (
    # Only `roadmaps_api.identity` imports authlib, joserfc or requests (ADR-018).
    (
        "src/roadmaps_api/services/probe_bad.py",
        "import authlib\n",
        "roadmaps_api.services.probe_bad -> authlib",
    ),
    # Only `roadmaps_api.services.sessions` reaches the sessions repository (ADR-018).
    (
        "src/roadmaps_api/routes/probe_bad.py",
        "from roadmaps_api.repositories.sessions import SessionRepository\n",
        "roadmaps_api.routes.probe_bad -> roadmaps_api.repositories.sessions",
    ),
    # The roadmap merge is pure (STY-145).
    (
        "src/roadmaps_api/roadmap_merge.py",
        "from roadmaps_api.models import ROADMAP_ITEM_DETAILS_PATTERN\n",
        "roadmaps_api.roadmap_merge -> roadmaps_api.models",
    ),
)


def test_import_linter_rejects_a_break_of_each_confinement_contract(tmp_path: Path) -> None:
    shutil.copy(API_DIR / "pyproject.toml", tmp_path / "pyproject.toml")
    shutil.copytree(API_DIR / "src", tmp_path / "src")
    for module, bad_import, _reported in BREAKS:
        (tmp_path / module).write_text(bad_import, encoding="utf-8")

    lint_imports = Path(sys.executable).parent / "lint-imports"
    env = {"PATH": str(Path(sys.executable).parent), "PYTHONPATH": str(tmp_path / "src")}
    result = subprocess.run(  # noqa: S603 - repo venv lint-imports on isolated temp copy
        [str(lint_imports)],
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )

    assert result.returncode == 1, result.stdout + result.stderr
    assert f"{len(BREAKS)} broken." in result.stdout, result.stdout
    for _module, _bad_import, reported in BREAKS:
        assert reported in result.stdout, result.stdout
