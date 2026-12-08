"""STY-090 S3: with no database, /health answers for the process and /ready answers 503.

`/ready` with a database, and within its deadline whatever the database does, is
`integration/test_readiness.py`'s.
"""

from fastapi.testclient import TestClient

NOT_READY = {
    "detail": "The service is not ready.",
    "code": "service.not_ready",
    "params": {},
}


def test_health_answers_200_with_the_database_down(client: TestClient) -> None:
    assert client.get("/health").status_code == 200


def test_ready_answers_503_with_the_database_down(client: TestClient) -> None:
    response = client.get("/ready")

    assert response.status_code == 503
    assert response.json() == NOT_READY
