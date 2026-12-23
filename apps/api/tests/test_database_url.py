"""STY-254 S2: which URLs a Cloud SQL IAM login's token may be sent to."""

import pytest

from roadmaps_api.database_url import DatabaseMode, admits_database_url

CLOUD_SQL = "postgresql+psycopg://editor%40example.iam@10.0.0.2/roadmaps"
CA = "sslrootcert=/run/cloud-sql/server-ca.pem"
VERIFIED = f"sslmode=verify-ca&{CA}"


def at_host(host: str) -> str:
    return f"{CLOUD_SQL.replace('10.0.0.2', host)}?{VERIFIED}"


# Whether a token may be sent to each URL (STY-254 S2).
CLOUD_SQL_URLS = {
    "an address": (at_host("10.0.0.2"), True),
    "a port": (at_host("10.0.0.2:5433"), True),
    "a DNS name, its host verified too": (
        at_host("db.example").replace("verify-ca", "verify-full"),
        True,
    ),
    "another scheme": (at_host("10.0.0.2").replace("+psycopg", ""), False),
    "a loopback address": (at_host("127.0.0.1"), False),
    "a loopback IPv6 address": (at_host("[::1]"), False),
    "a loopback address in shorthand": (at_host("127.1"), False),
    "a loopback name": (at_host("db.localhost"), False),
    "the unspecified address, which reaches loopback": (at_host("0.0.0.0"), False),  # noqa: S104
    "a socket's directory": (at_host("%2Fcloudsql%2Fdb"), False),
    "several hosts": (at_host("10.0.0.2,127.0.0.1"), False),
    "a second host in an IPv6 scope ID": (at_host("[fe80::1%eth0,127.0.0.1]"), False),
    "no host": (at_host(""), False),
    "a password": (at_host("10.0.0.2").replace("@", ":secret@"), False),
    "an empty password": (at_host("10.0.0.2").replace("@", ":@"), False),
    "no query": (CLOUD_SQL, False),
    "no sslmode": (f"{CLOUD_SQL}?{CA}", False),
    "an sslmode that verifies nothing": (f"{CLOUD_SQL}?sslmode=require&{CA}", False),
    "sslmode twice": (f"{CLOUD_SQL}?{VERIFIED}&sslmode=disable", False),
    "no sslrootcert": (f"{CLOUD_SQL}?sslmode=verify-ca", False),
    "every public authority": (f"{CLOUD_SQL}?sslmode=verify-full&sslrootcert=system", False),
    "the public authorities' file": (
        f"{CLOUD_SQL}?sslmode=verify-ca&sslrootcert=/etc/ssl/certs/ca-certificates.crt",
        False,
    ),
    "another libpq parameter": (f"{CLOUD_SQL}?{VERIFIED}&hostaddr=10.0.0.3", False),
    "another libpq parameter, empty": (f"{CLOUD_SQL}?{VERIFIED}&host=", False),
    "a login that ends the driver's parameters": (
        at_host("10.0.0.2").replace("@", "%00@"),
        False,
    ),
    "no login": (at_host("10.0.0.2").replace("editor%40example.iam@", ""), False),
    "no database": (at_host("10.0.0.2").replace("/roadmaps", ""), False),
    "a connection string for a database": (
        at_host("10.0.0.2").replace("/roadmaps", "/host=127.0.0.1 sslmode=disable"),
        False,
    ),
}


@pytest.mark.parametrize(("url", "admitted"), CLOUD_SQL_URLS.values(), ids=CLOUD_SQL_URLS)
def test_a_cloud_sql_url_names_one_remote_host_and_verifies_it(url: str, *, admitted: bool) -> None:
    assert admits_database_url(url, DatabaseMode.CLOUD_SQL_IAM) is admitted
