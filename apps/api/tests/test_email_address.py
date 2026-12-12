"""STY-110 D9, D11: ASCII invitation addresses and a provider's allowed domains."""

import pytest

from roadmaps_api.email_address import EmailAddress, domain_admitted, parse_ascii_address


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("New.Person@Care.EXAMPLE", EmailAddress("new.person", "care.example")),
        ("o'brien+roadmaps@dhcw.example", EmailAddress("o'brien+roadmaps", "dhcw.example")),
        ("x" * 64 + "@care.example", EmailAddress("x" * 64, "care.example")),
    ],
)
def test_an_ascii_address_is_lower_cased(raw: str, expected: EmailAddress) -> None:
    assert parse_ascii_address(raw) == expected
    assert str(expected) == raw.lower()


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "no-at-sign.example",
        "two@at@care.example",
        "@care.example",
        "local@",
        "local@example",
        "spaced name@care.example",
        " padded@care.example",
        "\N{KELVIN SIGN}elvin@care.example",  # lower-cases to ASCII "k"
        "accent\N{LATIN SMALL LETTER E WITH ACUTE}@care.example",
        "dot..twice@care.example",
        ".leading@care.example",
        "x" * 65 + "@care.example",
        "local@" + "a" * 64 + ".example",
        "local@care_example.org",
    ],
)
def test_anything_else_is_refused(raw: str) -> None:
    assert parse_ascii_address(raw) is None


@pytest.mark.parametrize(
    ("domain", "allowed", "admitted"),
    [
        ("dhcw.example", "dhcw.example", True),
        ("sub.dhcw.example", "dhcw.example", False),
        ("dhcw.example.org", "dhcw.example", False),
        ("care.example", "*.example", True),
        ("deep.sub.example", "*.example", True),
        ("careexample.org", "*.example", False),
        ("example.org", "*.example", False),
    ],
)
def test_a_domain_is_admitted_exactly_or_by_its_suffix(
    domain: str, allowed: str, *, admitted: bool
) -> None:
    assert domain_admitted(domain, allowed) is admitted
