"""STY-104 S4, D8, D18: a command's configuration, refused by name and never by value."""

import pytest

from roadmaps_api.platform import config, launch
from roadmaps_api.platform.config import PlatformConfig, load_config
from roadmaps_api.platform.launch import Launch
from roadmaps_api.platform.tenants import REQUIRES
from roadmaps_api.settings import (
    DATABASE_URL,
    EDITOR_ORIGIN,
    ENV,
    GOOGLE_ALLOWED_HD,
    PLATFORM_DATABASE_URL,
    DatabaseMode,
    SettingsError,
)
from tests.platform.conftest import Mount
from tests.platform.support import (
    EXECUTION,
    JOB_ENVIRON,
    LOCAL_ENVIRON,
    MOUNTED,
    OUTPUT_SECRET,
    PROJECT,
)
from tests.support import CLOUD_SQL_URL, DOWN_DATABASE_URL, PLANTED


def _load(environ: dict[str, str], *, hosted: bool) -> PlatformConfig:
    started = Launch("create-tenant", {}, environ, hosted, EXECUTION)
    return load_config(started, requires=REQUIRES)


@pytest.fixture
def project(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "project_id", lambda: PROJECT)


@pytest.mark.usefixtures("mount", "project")
def test_a_job_reads_the_mounted_file_alone() -> None:
    assert _load(JOB_ENVIRON, hosted=True) == PlatformConfig(
        database_url=CLOUD_SQL_URL,
        database_mode=DatabaseMode.CLOUD_SQL_IAM,
        editor_origin="https://roadmaps.example",
        google_allowed_hd=("dhcw.example", "care.example"),
        operator_output_secret=OUTPUT_SECRET,
        prints_output=False,
    )


FOREIGN = "projects/another-project/secrets/platform-operator-output"
BAD_VALUES = {
    "a missing key": ({"google_allowed_hd": None}, "google_allowed_hd"),
    "a password's URL": ({"database_url": DOWN_DATABASE_URL}, "database_url"),
    "a URL trusting any authority": (
        {"database_url": CLOUD_SQL_URL.partition("&")[0]},
        "database_url",
    ),
    "plain HTTP": ({"editor_origin": "http://roadmaps.example"}, "editor_origin"),
    "an origin with a path": ({"editor_origin": "https://roadmaps.example/"}, "editor_origin"),
    "a wildcard domain": ({"google_allowed_hd": "*.example"}, "google_allowed_hd"),
    "another project's secret": ({"operator_output_secret": FOREIGN}, "operator_output_secret"),
    "another secret": (
        {"operator_output_secret": f"projects/{PROJECT}/secrets/{PLANTED}"},
        "operator_output_secret",
    ),
    "a version of the secret": (
        {"operator_output_secret": f"{OUTPUT_SECRET}/versions/1"},
        "operator_output_secret",
    ),
}


@pytest.mark.usefixtures("project")
@pytest.mark.parametrize(("changes", "name"), BAD_VALUES.values(), ids=BAD_VALUES)
def test_a_job_refuses_a_mounted_value(
    mount: Mount, changes: dict[str, str | None], name: str
) -> None:
    mount({key: value for key, value in (MOUNTED | changes).items() if value is not None})

    with pytest.raises(SettingsError) as raised:
        _load(JOB_ENVIRON, hosted=True)

    assert raised.value.invalid == [name]


BAD_FILES = {
    "an unknown key": {**MOUNTED, PLANTED: "x"},
    "a value that is no string": {**MOUNTED, "google_allowed_hd": ["dhcw.example"]},
    "an empty value": {**MOUNTED, "google_allowed_hd": ""},
    "no object": [PLANTED],
}


@pytest.mark.usefixtures("project")
@pytest.mark.parametrize("content", BAD_FILES.values(), ids=BAD_FILES)
def test_a_job_refuses_a_file_of_another_shape_whole(mount: Mount, content: object) -> None:
    mount(content)

    with pytest.raises(SettingsError) as raised:
        _load(JOB_ENVIRON, hosted=True)

    assert raised.value.invalid == [str(launch.CONFIG_FILE)]


def test_a_job_with_nothing_mounted_is_refused() -> None:
    with pytest.raises(SettingsError) as raised:
        _load(JOB_ENVIRON, hosted=True)

    assert raised.value.invalid == ["/run/roadmaps/platform.json"]


def test_a_developer_s_command_reads_its_environment_and_prints() -> None:
    assert _load({**LOCAL_ENVIRON, "HOME": "/home/dev"}, hosted=False) == PlatformConfig(
        database_url=DOWN_DATABASE_URL,
        database_mode=DatabaseMode.PASSWORD,
        editor_origin="http://localhost:5173",
        google_allowed_hd=(),
        operator_output_secret="",
        prints_output=True,
    )
    # A test run hands its link to no one.
    assert not _load({**LOCAL_ENVIRON, ENV: "test"}, hosted=False).prints_output


BAD_ENVIRONMENTS = {
    "no database": ({PLATFORM_DATABASE_URL: None}, [PLATFORM_DATABASE_URL]),
    "no origin": ({EDITOR_ORIGIN: None}, [EDITOR_ORIGIN]),
    "a bad domain": ({GOOGLE_ALLOWED_HD: PLANTED}, [GOOGLE_ALLOWED_HD]),
    "the API's login and libpq's variables": (
        {DATABASE_URL: DOWN_DATABASE_URL, "PGHOSTADDR": PLANTED},
        ["PGHOSTADDR", DATABASE_URL],
    ),
}


@pytest.mark.parametrize(("changes", "names"), BAD_ENVIRONMENTS.values(), ids=BAD_ENVIRONMENTS)
def test_a_developer_s_command_refuses_an_environment(
    changes: dict[str, str | None], names: list[str]
) -> None:
    environ = {
        name: value for name, value in (LOCAL_ENVIRON | changes).items() if value is not None
    }

    with pytest.raises(SettingsError) as raised:
        _load(environ, hosted=False)

    assert raised.value.invalid == names
