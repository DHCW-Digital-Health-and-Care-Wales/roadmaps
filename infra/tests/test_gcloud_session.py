"""infra/scripts/gcloud_session.py: what an operator's script gives gcloud."""

from __future__ import annotations

import unittest

import support  # noqa: F401 # puts the scripts on the path

from gcloud_session import child_environment


class ChildEnvironmentTest(unittest.TestCase):
    def test_overrides_what_would_write_a_value_down(self) -> None:
        theirs = {
            "CLOUDSDK_CONFIG": "/home/operator/gcloud",
            "CLOUDSDK_CORE_DISABLE_FILE_LOGGING": "0",
            "CLOUDSDK_CORE_LOG_HTTP": "true",
            "CLOUDSDK_CORE_VERBOSITY": "debug",
            "CLOUDSDK_CORE_DISABLE_PROMPTS": "0",
        }
        given = child_environment(theirs)
        self.assertEqual(given["CLOUDSDK_CONFIG"], theirs["CLOUDSDK_CONFIG"])
        self.assertEqual(given["CLOUDSDK_CORE_DISABLE_FILE_LOGGING"], "1")
        self.assertEqual(given["CLOUDSDK_CORE_LOG_HTTP"], "false")
        self.assertEqual(given["CLOUDSDK_CORE_VERBOSITY"], "error")
        self.assertEqual(given["CLOUDSDK_CORE_DISABLE_PROMPTS"], "1")
        # Prompts off, gcloud would answer its own offer to enable an API.
        self.assertEqual(given["CLOUDSDK_CORE_SHOULD_PROMPT_TO_ENABLE_API"], "false")


if __name__ == "__main__":
    unittest.main()
