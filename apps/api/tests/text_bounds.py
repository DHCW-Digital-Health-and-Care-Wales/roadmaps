"""Whether a CHECK constraint bounds a `text` column's length (STY-130 S2, D5).

Reads a constraint as PostgreSQL deparses it (`pg_get_constraintdef`). A column is
bounded when a top-level `AND` conjunct of the expression, optionally inside
`col IS NULL OR (…)` and never in an `OR` with any other predicate, holds it to:

- `char_length(col) <= N` or `length(col) <= N`;
- a finite list of values (`col = ANY (ARRAY[…])`, as PostgreSQL deparses `IN (…)`); or
- an anchored regular expression with no unbounded quantifier (`*`, `+`, `{m,}`) and no
  alternation outside a group, so `slug_format`'s `^[a-z0-9]+(?:-[a-z0-9]+)*$` bounds
  nothing.

Anything else bounds nothing: a negated match, a `NOT VALID` constraint, and any pattern
this reader would lex differently from PostgreSQL's advanced expressions (an escape inside
a bracket, a collating or equivalence element, a `(?` other than `(?:`), so it fails
closed.
"""

import re
from typing import Final

# Ending at its closing parenthesis, so a `NOT VALID` constraint does not match.
_CHECK: Final = re.compile(r"^CHECK \((?P<expression>.*)\)$", re.DOTALL)
_LITERAL: Final = r"'(?:[^']|'')*'"
_UNBOUNDED_INTERVAL: Final = re.compile(r"\{\d*,\}")
_UNREAD_SYNTAX: Final = re.compile(r"\(\?(?!:)|\[[.=]")


def _closing_quote(expression: str, opening: int) -> int:
    """The index of the quote closing the string literal opening at `opening`."""
    index = expression.index("'", opening + 1)
    # A doubled quote stays inside the literal.
    while expression.startswith("''", index):
        index = expression.index("'", index + 2)
    return index


def _strip_parentheses(expression: str) -> str:
    """The expression without parentheses that wrap the whole of it."""
    expression = expression.strip()
    while expression.startswith("(") and _closing(expression, 0) == len(expression) - 1:
        expression = expression[1:-1].strip()
    return expression


def _closing(expression: str, opening: int) -> int:
    """The index of the parenthesis closing the one at `opening`, outside string literals."""
    depth = 0
    index = opening
    while index < len(expression):
        char = expression[index]
        if char == "'":
            index = _closing_quote(expression, index)
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                return index
        index += 1
    return -1


def _split_top_level(expression: str, operator: str) -> list[str]:
    """The operands of `operator` (` AND ` or ` OR `) outside parentheses and literals."""
    parts: list[str] = []
    depth = 0
    start = 0
    index = 0
    while index < len(expression):
        char = expression[index]
        if char == "'":
            index = _closing_quote(expression, index)
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
        elif depth == 0 and expression.startswith(operator, index):
            parts.append(expression[start:index])
            start = index + len(operator)
            index = start
            continue
        index += 1
    parts.append(expression[start:])
    return [_strip_parentheses(part) for part in parts]


def _conjuncts(expression: str) -> list[str]:
    """Each top-level `AND` operand, nested `AND`s flattened."""
    parts = _split_top_level(_strip_parentheses(expression), " AND ")
    if len(parts) == 1:
        return parts
    return [conjunct for part in parts for conjunct in _conjuncts(part)]


def _after_bracket(pattern: str, index: int) -> int | None:
    """The index after the bracket expression opening at `index`, or None on an escape.

    This reader does not lex an escape inside a bracket. Its other characters are literal,
    a leading `]` and any `[:class:]` inside it included.
    """
    index += 1
    if pattern.startswith("^", index):
        index += 1
    if pattern.startswith("]", index):
        index += 1
    while index < len(pattern) and pattern[index] != "]":
        if pattern[index] == "\\":
            return None
        if pattern.startswith("[:", index):
            index = pattern.index(":]", index + 2) + 1
        index += 1
    return index + 1


def _bounded_pattern(pattern: str) -> bool:
    """An anchored pattern whose every quantifier has an upper bound."""
    anchored = pattern.startswith("^") and pattern.endswith("$") and not pattern.endswith("\\$")
    if not anchored or _UNREAD_SYNTAX.search(pattern):
        return False
    outside_brackets: list[str] = []
    depth = 0
    index = 0
    while index < len(pattern):
        char = pattern[index]
        if char == "\\":
            index += 2
            continue
        if char == "[":
            after = _after_bracket(pattern, index)
            if after is None:
                return False
            index = after
            continue
        depth += {"(": 1, ")": -1}.get(char, 0)
        if char == "|" and depth == 0:
            return False
        outside_brackets.append(char)
        index += 1
    rest = "".join(outside_brackets)
    return "*" not in rest and "+" not in rest and not _UNBOUNDED_INTERVAL.search(rest)


def _bounds(column: str, conjunct: str) -> bool:
    disjuncts = _split_top_level(conjunct, " OR ")
    if len(disjuncts) > 1:
        # Only `col IS NULL OR (…)`: any other alternative lets an unbounded value pass.
        if len(disjuncts) == 2 and disjuncts[0] == f"{column} IS NULL":
            return any(_bounds(column, inner) for inner in _conjuncts(disjuncts[1]))
        return False
    name = re.escape(column)
    values = rf"{_LITERAL}::text(?:, {_LITERAL}::text)*"
    if re.fullmatch(rf"(?:char_length|length)\({name}\) <= \d+", conjunct) or re.fullmatch(
        rf"{name} = ANY \(ARRAY\[{values}\]\)", conjunct
    ):
        return True
    match = re.fullmatch(rf"{name} ~\*? (?P<pattern>{_LITERAL})::text", conjunct)
    return match is not None and _bounded_pattern(match["pattern"][1:-1].replace("''", "'"))


def bounds_column(column: str, definition: str) -> bool:
    """Whether the deparsed CHECK constraint `definition` bounds `column`'s length."""
    check = _CHECK.match(definition)
    if check is None:
        return False
    return any(_bounds(column, conjunct) for conjunct in _conjuncts(check["expression"]))
