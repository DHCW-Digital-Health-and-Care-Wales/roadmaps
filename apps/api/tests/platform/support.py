"""A platform command as a Cloud Run Job and as a developer runs it."""

from typing import Final

from roadmaps_api.platform.launch import PINNED
from roadmaps_api.settings import EDITOR_ORIGIN, ENV, PLATFORM_DATABASE_URL
from tests.support import CLOUD_SQL_URL, DOWN_DATABASE_URL

PROJECT: Final = "example-project"
OUTPUT_SECRET: Final = f"projects/{PROJECT}/secrets/platform-operator-output"
EXECUTION: Final = "roadmaps-create-tenant-x7k2p"

# What the image and Cloud Run put in a job's environment, and nothing else.
JOB_ENVIRON: Final = {
    **PINNED,
    "PYTHON_VERSION": "3.15.0",
    "PYTHON_SHA256": "0" * 64,
    "HOME": "/root",
    "CLOUD_RUN_JOB": "roadmaps-create-tenant",
    "CLOUD_RUN_EXECUTION": EXECUTION,
    "CLOUD_RUN_TASK_INDEX": "0",
    "CLOUD_RUN_TASK_ATTEMPT": "0",
}
MOUNTED: Final = {
    "database_url": CLOUD_SQL_URL,
    "editor_origin": "https://roadmaps.example",
    "operator_output_secret": OUTPUT_SECRET,
    "google_allowed_hd": "dhcw.example,care.example",
}
LOCAL_ENVIRON: Final = {
    ENV: "local",
    PLATFORM_DATABASE_URL: DOWN_DATABASE_URL,
    EDITOR_ORIGIN: "http://localhost:5173",
}
