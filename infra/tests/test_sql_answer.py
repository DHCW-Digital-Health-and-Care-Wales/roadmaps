"""infra/scripts/sql_answer.py: which of the Data API's answers count as the SQL having
run. Their shape matches the API reference and the live `pre-prod` Data API responses
observed in `STY-264` (`NOTICE`/`INFO` successes and a `status.code = 3` refusal)."""

from __future__ import annotations

import unittest

import support  # noqa: F401 # puts the scripts on the path

from sql_answer import failure

ROWS = {"columns": [{"name": "login"}], "rows": [{"values": [{"value": "postgres"}]}]}


class FailureTest(unittest.TestCase):
    def test_accepts_an_answer_with_no_error(self) -> None:
        for answer in (
            {},
            {"results": [ROWS]},
            {"status": {}, "messages": [{"severity": "NOTICE"}]},
        ):
            with self.subTest(answer=answer):
                self.assertIsNone(failure(answer))

    def test_refuses_an_error_or_part_of_a_result(self) -> None:
        error = {"code": 3, "message": "permission denied to create role"}
        for answer in (
            {"status": error},
            {"results": [ROWS, {"status": error}]},
            {"status": {"code": 3}},
            {"results": [{**ROWS, "partialResult": True}]},
            {"messages": [{"severity": "ERROR", "message": "refused"}], "results": [ROWS]},
            {"messages": [{"severity": "ERROR", "message": ""}]},
        ):
            with self.subTest(answer=answer):
                self.assertTrue(failure(answer))


if __name__ == "__main__":
    unittest.main()
