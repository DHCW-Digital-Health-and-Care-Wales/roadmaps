"""STY-130 S2: which deparsed CHECK constraints bound a `text` column's length (D5).

Each definition is written as `pg_get_constraintdef` deparses it; the catalog test in
`tests/integration/test_schema_and_privileges.py` runs the same helper on the schema.
"""

import pytest

from tests.text_bounds import bounds_column

BOUNDED = {
    "a char_length bound": ("name_en", "CHECK ((char_length(name_en) <= 300))"),
    "a length bound": ("return_path", "CHECK ((length(return_path) <= 512))"),
    "a bound beside another conjunct": (
        "return_path",
        "CHECK (((return_path ~ '^/'::text) AND (length(return_path) <= 512)))",
    ),
    "a bound in a nested AND": (
        "slug",
        (
            "CHECK ((((length(slug) >= 2) AND (length(slug) <= 63))"
            " AND (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'::text)))"
        ),
    ),
    "a bound behind IS NULL": (
        "name_cy",
        "CHECK (((name_cy IS NULL) OR (char_length(name_cy) <= 300)))",
    ),
    "a bound in a conjunction behind IS NULL": (
        "name_cy",
        (
            "CHECK (((name_cy IS NULL) OR ((btrim(name_cy) <> ''::text)"
            " AND (char_length(name_cy) <= 300))))"
        ),
    ),
    "a value list": (
        "scope",
        "CHECK ((scope = ANY (ARRAY['access'::text, 'lists'::text, 'roadmap'::text])))",
    ),
    "a value list behind IS NULL": (
        "system_key",
        "CHECK (((system_key IS NULL) OR (system_key = ANY (ARRAY['admin'::text]))))",
    ),
    "a fixed-length pattern": ("colour", "CHECK ((colour ~ '^#[0-9a-f]{6}$'::text))"),
    "a bounded interval": ("code", "CHECK ((code ~ '^[A-Z]{2,8}$'::text))"),
    "a case-insensitive fixed pattern": ("code", "CHECK ((code ~* '^[a-z]{3}$'::text))"),
    "an alternation inside a group": ("code", "CHECK ((code ~ '^(ab|cd)$'::text))"),
    "a quantifier character inside a bracket": (
        "code",
        "CHECK ((code ~ '^[*+]{1,3}[[:alpha:]]?$'::text))",
    ),
    "an escaped quantifier character": ("code", "CHECK ((code ~ '^a\\*b$'::text))"),
}

UNBOUNDED = {
    "a non-blank check": ("name_en", "CHECK ((btrim(name_en) <> ''::text))"),
    "another column's bound": ("name_cy", "CHECK ((char_length(name_en) <= 300))"),
    "a lower bound": ("slug", "CHECK ((length(slug) >= 2))"),
    "a strict upper bound": ("name_en", "CHECK ((char_length(name_en) < 300))"),
    "a bound in an OR with another predicate": (
        "actor_ref",
        (
            "CHECK ((((actor_kind = 'person'::text) AND (actor_ref IS NULL))"
            " OR (char_length(actor_ref) <= 256)))"
        ),
    ),
    "a value list in an OR with another predicate": (
        "kind",
        "CHECK (((kind = ANY (ARRAY['a'::text])) OR (other = ANY (ARRAY['b'::text]))))",
    ),
    "IS NULL of another column": (
        "name_cy",
        "CHECK (((name_en IS NULL) OR (char_length(name_cy) <= 300)))",
    ),
    "slug_format": ("slug", "CHECK ((slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'::text))"),
    "a plus quantifier": ("issuer", "CHECK ((issuer ~ '^https?://[^[:space:]]+$'::text))"),
    "an open interval": ("code", "CHECK ((code ~ '^a{2,}$'::text))"),
    "an unanchored start": ("code", "CHECK ((code ~ '[a-z]{3}$'::text))"),
    "an unanchored end": ("code", "CHECK ((code ~ '^[a-z]{3}'::text))"),
    "an escaped end anchor": ("code", "CHECK ((code ~ '^ab\\$'::text))"),
    "a top-level alternation": ("code", "CHECK ((code ~ '^ab$|c'::text))"),
    "a negated match": ("name_en", "CHECK ((name_en !~ '[,\\r\\n]'::text))"),
    "a NOT VALID bound": ("name_en", "CHECK ((char_length(name_en) <= 300)) NOT VALID"),
    "not a CHECK": ("name_en", "UNIQUE (name_en)"),
    # What this reader would lex differently from PostgreSQL fails closed (review).
    "an escaped bracket hiding a star": ("code", "CHECK ((code ~ '^[\\[:]a*[:]]$'::text))"),
    "an escaped bracket hiding an alternation": ("code", "CHECK ((code ~ '^[\\](]a|b$'::text))"),
    "a collating element": ("code", "CHECK ((code ~ '^[[.].](]a|b$'::text))"),
    "an equivalence class": ("code", "CHECK ((code ~ '^[[=a=]]{3}$'::text))"),
    "a comment": ("code", "CHECK ((code ~ '^(?#()a|b$'::text))"),
    "embedded options": ("code", "CHECK ((code ~ '^(?x)a{3}$'::text))"),
    "a director": ("code", "CHECK ((code ~ '***=^abc$'::text))"),
}


@pytest.mark.parametrize(("column", "definition"), BOUNDED.values(), ids=BOUNDED)
def test_a_bounding_conjunct_bounds_the_column(column: str, definition: str) -> None:
    assert bounds_column(column, definition)


@pytest.mark.parametrize(("column", "definition"), UNBOUNDED.values(), ids=UNBOUNDED)
def test_anything_else_bounds_nothing(column: str, definition: str) -> None:
    assert not bounds_column(column, definition)
