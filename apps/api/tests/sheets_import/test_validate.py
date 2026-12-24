"""STY-164 S2: every database constraint checked against a whole sheet, none loosened.

Each test builds the sheet's tabs inline (`fixtures/sheets` stays a realistic example,
its README says), validates them as of 2026-12-10 at UTC+14 and reads what was
quarantined, warned of and planned.
"""

from collections.abc import Sequence
from datetime import date
from pathlib import Path
from typing import Final

import pytest

from roadmaps_api.list_limits import MAX_FAMILIES, MAX_TAGS
from roadmaps_api.localised_text import LocalisedText
from roadmaps_api.sheets_import.findings import Finding
from roadmaps_api.sheets_import.plan import PlannedRoadmap, Validation
from roadmaps_api.sheets_import.sources import DirectorySource
from roadmaps_api.sheets_import.spreadsheet import Spreadsheet, read_spreadsheet
from roadmaps_api.sheets_import.validate import validate
from roadmaps_api.sheets_import.worksheet import Worksheet
from roadmaps_api.short_name import check_short_name

LATEST: Final = date(2026, 12, 10)
FIXTURES: Final = Path(__file__).parents[4] / "fixtures" / "sheets"
ITEM: Final = {"Title": "An item", "Horizon": "Now"}

type Cells = dict[str, str]


def worksheet(name: str, rows: Sequence[Cells], header: Sequence[str] = ()) -> Worksheet:
    columns = list(header)
    for row in rows:
        columns.extend(column for column in row if column not in columns)
    return Worksheet(
        name=name,
        rows=(tuple(columns), *(tuple(row.get(column, "") for column in columns) for row in rows)),
    )


def run(
    index: Sequence[Cells],
    tabs: dict[str, Sequence[Cells] | None] | None = None,
    *,
    families: Sequence[Cells] | None = None,
    categories: Sequence[Cells] | None = None,
    family_header: Sequence[str] = ("ID", "Name", "Colour"),
) -> Validation:
    """Validates the index; each roadmap's tab holds one item unless `tabs` says otherwise."""
    given = tabs or {}
    read: dict[str, Worksheet | None] = {}
    for row in index:
        sheet = row.get("Sheet", "").strip()
        if check_short_name(sheet).problem is not None:
            continue  # As `read_spreadsheet` reads no tab for it.
        items = given.get(sheet, [ITEM])
        read[sheet] = None if items is None else worksheet(sheet, items)
    return validate(
        Spreadsheet(
            index=worksheet("Roadmaps", index, ("Sheet",)),
            families=None if families is None else worksheet("Families", families, family_header),
            categories=None if categories is None else worksheet("Categories", categories),
            tabs=read,
        ),
        latest_date=LATEST,
    )


def reasons(findings: Sequence[Finding]) -> list[tuple[str, int | None, str | None, str]]:
    return [(f.tab, f.row, f.column, f.reason) for f in findings]


def warnings_of(validation: Validation) -> list[tuple[str, int | None, str | None, str]]:
    """The warnings but those of optional columns an inline tab leaves out."""
    return [w for w in reasons(validation.warnings) if w[3] != "header.missing_column"]


def only_roadmap(validation: Validation) -> PlannedRoadmap:
    (roadmap,) = validation.plan.roadmaps
    return roadmap


@pytest.mark.parametrize(
    ("cells", "column", "reason"),
    [
        ({"Sheet": "", "Title": "No tab named"}, "Sheet", "short_name.blank"),
        ({"Sheet": "Bad/Name"}, "Sheet", "short_name.invalid_character"),
        ({"Sheet": "a" * 101}, "Sheet", "short_name.too_long"),
        ({"Sheet": "- -"}, "Sheet", "short_name.no_address"),
        ({"Sheet": "A", "Enabled": "yes"}, "Enabled", "enabled.invalid"),
        ({"Sheet": "A", "Last updated": "2026-02-30"}, "Last updated", "last_updated.invalid"),
        ({"Sheet": "A", "Last updated": "2026/01/05"}, "Last updated", "last_updated.invalid"),
        ({"Sheet": "A", "Last updated": "٢٠٢٦-01-05"}, "Last updated", "last_updated.invalid"),
        ({"Sheet": "A", "Last updated": "11/12/2026"}, "Last updated", "last_updated.future"),
        ({"Sheet": "A", "Colour": "#abc"}, "Colour", "colour.invalid"),
        ({"Sheet": "A", "Colour": "red"}, "Colour", "colour.invalid"),
        ({"Sheet": "A", "Category": "Cardiology"}, "Category", "category.unknown"),
        (
            {"Sheet": "A", "Status label (cy)": "Beta"},
            "Status label (cy)",
            "text.welsh_without_english",
        ),
        ({"Sheet": "A", "Family (cy)": "Teulu"}, "Family (cy)", "text.welsh_without_english"),
        ({"Sheet": "A", "Title": "t" * 301}, "Title", "text.too_long"),
        ({"Sheet": "A", "Title (cy)": "t" * 301}, "Title (cy)", "text.too_long"),
        ({"Sheet": "A", "Status label": "s" * 101}, "Status label", "text.too_long"),
        ({"Sheet": "A", "Vision": "v" * 2001}, "Vision", "text.too_long"),
        ({"Sheet": "A", "Service description": "d" * 4001}, "Service description", "text.too_long"),
        ({"Sheet": "A", "Product Lead": "p" * 201}, "Product Lead", "text.too_long"),
        ({"Sheet": "A", "Vision": "nul\x00"}, "Vision", "text.not_storable"),
    ],
)
def test_a_roadmap_row_a_constraint_refuses_is_quarantined(
    cells: Cells, column: str, reason: str
) -> None:
    validation = run([cells])

    assert reasons(validation.quarantined) == [("Roadmaps", 2, column, reason)]
    assert validation.plan.roadmaps == ()


def test_a_valid_roadmap_row_is_planned_as_the_database_holds_it() -> None:
    roadmap = only_roadmap(
        run(
            [
                {
                    "Sheet": " Product Ŵ ",
                    "Enabled": "Yes",
                    "Title (cy)": "Cynnyrch",
                    "Category": " gp & community SERVICES",
                    "Last updated": "10/12/2026",
                    "Vision": "Vision",
                    "Vision (cy)": "Gweledigaeth",
                    "Product Lead": "Alex",
                }
            ]
        )
    )

    assert (roadmap.short_name, roadmap.slug, roadmap.published) == ("Product Ŵ", "product-w", True)
    assert roadmap.title == LocalisedText(en="Product Ŵ", cy="Cynnyrch")
    assert roadmap.category_key == "gp-community-services"
    assert roadmap.last_updated == date(2026, 12, 10)
    assert roadmap.vision == LocalisedText(en="Vision", cy="Gweledigaeth")
    assert (roadmap.status_label, roadmap.service_description) == (None, None)
    assert (roadmap.product_lead, roadmap.family_key) == ("Alex", None)


def test_a_later_roadmap_with_an_earlier_one_s_address_is_quarantined() -> None:
    validation = run([{"Sheet": "Product A"}, {"Sheet": "product-a"}])

    assert reasons(validation.quarantined) == [("Roadmaps", 3, "Sheet", "roadmap.duplicate_slug")]
    assert [roadmap.slug for roadmap in validation.plan.roadmaps] == ["product-a"]


def test_a_roadmap_without_its_tab_or_its_tab_s_required_columns_is_quarantined() -> None:
    validation = run(
        [{"Sheet": "Gone"}, {"Sheet": "Bare"}, {"Sheet": "Bad/Name"}],
        {"Gone": None, "Bare": [{"Notes": "x"}]},
    )

    assert reasons(validation.quarantined) == [
        ("Roadmaps", 2, "Sheet", "roadmap.missing_tab"),
        ("Roadmaps", 3, "Title", "tab.missing_column"),
        ("Roadmaps", 3, "Horizon", "tab.missing_column"),
        ("Roadmaps", 4, "Sheet", "short_name.invalid_character"),
    ]


def test_families_are_derived_from_rows_that_passed_the_first_row_naming_each() -> None:
    validation = run(
        [
            {"Sheet": "A", "Family": "Single Record", "Colour": "#111111", "Enabled": "bad"},
            {"Sheet": "B", "Family": "Single Record", "Colour": "#222222"},
            {"Sheet": "C", "Family": "single-record", "Family (cy)": "Cofnod", "Colour": "#222222"},
            {"Sheet": "D", "Family": "Single Record", "Colour": "#333333"},
            {"Sheet": "E", "Family": "Single Record", "Family (cy)": "Arall", "Colour": "#222222"},
            {"Sheet": "F", "Family": "No colour"},
            {"Sheet": "G", "Colour": "#444444"},
            {"Sheet": "H", "Family": "Single Record", "Colour": "#222222"},
        ]
    )

    assert reasons(validation.quarantined) == [
        ("Roadmaps", 2, "Enabled", "enabled.invalid"),
        ("Roadmaps", 5, "Colour", "family.conflict"),
        ("Roadmaps", 6, "Family (cy)", "family.conflict"),
        ("Roadmaps", 7, "Colour", "colour.missing"),
    ]
    (family,) = validation.plan.families
    assert (family.key, family.name, family.colour) == (
        "singlerecord",
        LocalisedText(en="Single Record", cy="Cofnod"),
        "#222222",
    )
    assert [(r.short_name, r.family_key) for r in validation.plan.roadmaps] == [
        ("B", "singlerecord"),
        ("C", "singlerecord"),
        ("G", None),
        ("H", "singlerecord"),
    ]


FAMILIES: Final = [
    {"ID": "f1", "Name": "Single Record", "Name (cy)": "Cofnod Sengl", "Colour": "#ABCDEF"},
    {"ID": "f2", "Name": "Medicines", "Colour": "#006747"},
    {"ID": "", "Name": "No ID", "Colour": "#000000"},
    {"ID": "f3", "Name": "", "Colour": "#000000"},
    {"ID": "f1", "Name": "Other", "Colour": "#000000"},
    {"ID": "f4", "Name": "single-record", "Colour": "#000000"},
    {"ID": "f5", "Name": "Short colour", "Colour": "#abc"},
    {"ID": "f6", "Name": "n" * 301, "Colour": "#000000"},
]


def test_a_families_tab_is_the_list_and_its_bad_rows_are_quarantined() -> None:
    validation = run([], families=FAMILIES)

    assert reasons(validation.quarantined) == [
        ("Families", 4, "ID", "list.blank_id"),
        ("Families", 5, "Name", "list.blank_name"),
        ("Families", 6, "ID", "list.duplicate_id"),
        ("Families", 7, "Name", "list.duplicate_name"),
        ("Families", 8, "Colour", "colour.invalid"),
        ("Families", 9, "Name", "text.too_long"),
    ]
    assert validation.counts.list_rows_quarantined == 6
    assert [(f.key, f.name, f.colour) for f in validation.plan.families] == [
        ("singlerecord", LocalisedText(en="Single Record", cy="Cofnod Sengl"), "#abcdef"),
        ("medicines", LocalisedText(en="Medicines", cy=None), "#006747"),
    ]


@pytest.mark.parametrize(
    ("cells", "reason", "family_key"),
    [
        (
            {
                "Family ID": "f1",
                "Family": "Single Record",
                "Family (cy)": "Cofnod Sengl",
                "Colour": "#abcdef",
            },
            None,
            "singlerecord",
        ),
        ({"Family": "Medicines", "Colour": "#006747"}, None, "medicines"),
        (
            {"Family ID": "f9", "Family": "Medicines", "Colour": "#006747"},
            "family.unknown_id",
            None,
        ),
        ({"Family": "Unlisted", "Colour": "#006747"}, "family.unknown", None),
        ({"Family": "Medicines", "Colour": "#006748"}, "family.out_of_step", "medicines"),
        (
            {"Family ID": "f1", "Family": "Single Record", "Colour": "#ABCDEF"},
            "family.out_of_step",
            "singlerecord",
        ),
        ({"Family ID": "f2", "Colour": "#006747"}, "family.out_of_step", "medicines"),
        (
            {"Family ID": "f5", "Family": "Short colour", "Colour": "#000000"},
            "family.unknown_id",
            None,
        ),
        ({"Colour": "#123456"}, None, None),
    ],
)
def test_a_roadmap_is_linked_to_its_listed_family_in_step_with_it(
    cells: Cells, reason: str | None, family_key: str | None
) -> None:
    validation = run([{"Sheet": "A", **cells}], families=FAMILIES)

    roadmap_findings = [f.reason for f in validation.quarantined if f.tab == "Roadmaps"]
    assert roadmap_findings == ([] if reason is None else [reason])
    if reason is None:
        assert only_roadmap(validation).family_key == family_key


def test_a_families_tab_missing_a_column_is_quarantined_and_rows_name_their_families() -> None:
    validation = run(
        [{"Sheet": "A", "Family": "Single Record", "Colour": "#111111"}],
        families=[{"ID": "f1", "Name": "Single Record"}],
        family_header=("ID", "Name"),
    )

    assert reasons(validation.quarantined) == [("Families", 1, "Colour", "list_tab.missing_column")]
    assert [f.colour for f in validation.plan.families] == ["#111111"]


def test_a_categories_tab_links_roadmaps_to_the_built_in_categories() -> None:
    validation = run(
        [
            {"Sheet": "A", "Category ID": "c1", "Category": "Public Health & Apps"},
            {"Sheet": "B", "Category ID": "c1", "Category": "Old name"},
            {"Sheet": "C", "Category ID": "c9"},
            {"Sheet": "D", "Category": "Tests, Scans & Results"},
            {"Sheet": "E"},
        ],
        categories=[
            {"ID": "c1", "Name": "Public Health & Apps"},
            {"ID": "c2", "Name": "Not a built-in one"},
        ],
    )

    assert reasons(validation.quarantined) == [
        ("Categories", 3, "Name", "category.not_built_in"),
        ("Roadmaps", 4, "Category ID", "category.unknown_id"),
    ]
    assert warnings_of(validation) == [("Roadmaps", 3, "Category", "category.out_of_step")]
    assert [(r.short_name, r.category_key) for r in validation.plan.roadmaps] == [
        ("A", "public-health-apps"),
        ("B", "public-health-apps"),
        ("D", "tests-scans-results"),
        ("E", None),
    ]
    assert [c.key for c in validation.plan.categories][:2] == [
        "public-health-apps",
        "gp-community-services",
    ]
    assert len(validation.plan.organisations) == 14


def item_findings(*items: Cells) -> list[tuple[int | None, str | None, str]]:
    validation = run([{"Sheet": "A"}], {"A": items})
    return [(f.row, f.column, f.reason) for f in validation.quarantined]


@pytest.mark.parametrize(
    ("cells", "column", "reason"),
    [
        ({"Title": "", "Horizon": "Now", "Description": "x"}, "Title", "item.title_blank"),
        ({"Title": "T", "Horizon": ""}, "Horizon", "item.unplaced"),
        ({"Title": "T", "Horizon": "Someday"}, "Horizon", "item.unplaced"),
        ({**ITEM, "Outcome (cy)": "Canlyniad"}, "Outcome (cy)", "text.welsh_without_english"),
        ({**ITEM, "Title": "t" * 301}, "Title", "text.too_long"),
        ({**ITEM, "Phase": "p" * 101}, "Phase", "text.too_long"),
        ({**ITEM, "Outcome": "o" * 2001}, "Outcome", "text.too_long"),
        (
            {**ITEM, "Description (cy)": "d" * 4001, "Description": "d"},
            "Description (cy)",
            "text.too_long",
        ),
        ({**ITEM, "Organisations": "CAVUHB, Bogus"}, "Organisations", "organisation.unknown"),
        ({**ITEM, "Organisations": "Bogus, Fake, Nope"}, "Organisations", "organisation.unknown"),
        ({**ITEM, "Labels": "A, B", "Labels (cy)": "X"}, "Labels (cy)", "tag.welsh_count_mismatch"),
        ({**ITEM, "Labels (cy)": "X"}, "Labels (cy)", "tag.welsh_without_english"),
        (
            {**ITEM, "Labels": "A, , B", "Labels (cy)": "X, Y, Z"},
            "Labels (cy)",
            "tag.welsh_without_english",
        ),
        ({**ITEM, "Labels": "t" * 101}, "Labels", "tag.too_long"),
        ({**ITEM, "Labels": "A", "Labels (cy)": "t" * 101}, "Labels (cy)", "tag.too_long"),
        ({**ITEM, "Labels": "A\rB"}, "Labels", "tag.invalid_character"),
        ({**ITEM, "Labels": "A", "Labels (cy)": "A\rB"}, "Labels (cy)", "tag.invalid_character"),
        (
            {**ITEM, "Labels": "Service X, service x", "Labels (cy)": "Un, Dau"},
            "Labels (cy)",
            "tag.welsh_conflict",
        ),
        (
            {**ITEM, "Labels": "Service X, Service  X", "Labels (cy)": "Un, Dau"},
            "Labels (cy)",
            "tag.welsh_conflict",
        ),
        ({**ITEM, "Details": "One\n- t\x07wo"}, "Details", "details.not_canonical"),
        ({**ITEM, "Details": "d" * 8001}, "Details", "details.too_long"),
        (
            {**ITEM, "Details": "One", "Details (cy)": "Un\x00"},
            "Details (cy)",
            "details.not_canonical",
        ),
        ({**ITEM, "Details (cy)": "Un"}, "Details (cy)", "text.welsh_without_english"),
        ({**ITEM, "Details": "One\n- -5 degrees"}, "Details", "details.not_canonical"),
        (
            {**ITEM, "Details": "One\n- two", "Details (cy)": "Un\n- -5 gradd"},
            "Details (cy)",
            "details.not_canonical",
        ),
        (
            # Rendered as is, `- dau` at the top level would read as nested `dau`.
            {**ITEM, "Details": "One\nTwo", "Details (cy)": "Un\n- - dau"},
            "Details (cy)",
            "details.not_canonical",
        ),
        (
            {**ITEM, "Details": "One\n-", "Details (cy)": "Un\ndau"},
            "Details (cy)",
            "text.welsh_without_english",
        ),
    ],
)
def test_an_item_a_constraint_refuses_is_quarantined(
    cells: Cells, column: str, reason: str
) -> None:
    assert item_findings(cells) == [(2, column, reason)]


def test_a_valid_item_is_planned_with_its_tags_organisations_and_details() -> None:
    roadmap = only_roadmap(
        run(
            [{"Sheet": "A"}],
            {
                "A": [
                    {
                        "Title": "Card",
                        "Title (cy)": "Cerdyn",
                        "Horizon": "recently delivered",
                        "Phase": "Beta",
                        "Labels": "Service X, , service x, Service Y,",
                        "Labels (cy)": "Gwasanaeth X, -, -, -",
                        "Organisations": "SBUHB, , national, sbuhb, p&i",
                        "Details": "One\n- two",
                        "Details (cy)": "Un\n- dau",
                    }
                ]
            },
        )
    )

    (item,) = roadmap.items
    assert (item.placement, item.position, item.row) == ("recently-delivered", 1, 2)
    assert item.title == LocalisedText(en="Card", cy="Cerdyn")
    assert item.phase == LocalisedText(en="Beta", cy=None)
    assert (item.description, item.expected_outcome) == (None, None)
    assert item.tag_keys == ("service x", "service y")
    assert item.organisation_keys == ("national", "sbuhb", "pi")
    assert item.details == LocalisedText(en="One\n- two", cy="Un\n- dau")


@pytest.mark.parametrize(
    ("welsh", "kept", "warnings"),
    [
        ("Un\ndau", "Un\n- dau", []),
        ("Un\n-", "Un", ["details_cy.placeholder_lines"]),
        ("Un", "Un", ["details_cy.line_count_differs"]),
        ("-\n-\n-", None, ["details_cy.placeholder_lines", "details_cy.line_count_differs"]),
    ],
)
def test_welsh_details_are_kept_with_warnings_to_finish(
    welsh: str, kept: str | None, warnings: list[str]
) -> None:
    validation = run(
        [{"Sheet": "A"}], {"A": [{**ITEM, "Details": "One\n- two", "Details (cy)": welsh}]}
    )

    (item,) = only_roadmap(validation).items
    assert item.details == LocalisedText(en="One\n- two", cy=kept)
    assert warnings_of(validation) == [("A", 2, "Details (cy)", reason) for reason in warnings]


def test_a_later_item_giving_a_tag_another_welsh_name_is_quarantined_the_first_kept() -> None:
    validation = run(
        [{"Sheet": "A"}, {"Sheet": "B", "Enabled": "bad"}, {"Sheet": "C"}],
        {
            "A": [
                {"Title": "Unplaced", "Horizon": "", "Labels": "Service X", "Labels (cy)": "Hen"},
                {**ITEM, "Labels": "Service X, Plain"},
                {**ITEM, "Labels": "service x", "Labels (cy)": "Gwasanaeth X"},
                {**ITEM, "Labels": "Service X, Plain", "Labels (cy)": "Arall, Plaen"},
                {**ITEM, "Labels": "Plain", "Labels (cy)": "Plaen"},
                {**ITEM, "Labels": "Service X, service x", "Labels (cy)": "-, Arall"},
            ],
            "B": [{**ITEM, "Labels": "Service X", "Labels (cy)": "Gwahanol"}],
            "C": [{**ITEM, "Labels": "SERVICE X", "Labels (cy)": "Gwasanaeth X"}],
        },
    )

    assert reasons(validation.quarantined) == [
        ("A", 2, "Horizon", "item.unplaced"),
        ("A", 5, "Labels (cy)", "tag.welsh_conflict"),
        ("A", 7, "Labels (cy)", "tag.welsh_conflict"),
        ("Roadmaps", 3, "Enabled", "enabled.invalid"),
    ]
    assert [(tag.key, tag.name) for tag in validation.plan.tags] == [
        ("service x", LocalisedText(en="Service X", cy="Gwasanaeth X")),
        ("plain", LocalisedText(en="Plain", cy="Plaen")),
    ]
    assert validation.counts.items_in_quarantined_roadmaps == 1


def test_a_tag_s_white_space_is_collapsed_so_spacing_makes_no_second_tag() -> None:
    padded = "t" * 60 + " " * 60 + "t" * 39
    validation = run(
        [{"Sheet": "A"}],
        {
            "A": [
                {
                    **ITEM,
                    "Labels": "Clinical  Safety, Clinical\u00a0Safety",
                    "Labels (cy)": "Diogelwch \t Clinigol, Diogelwch Clinigol",
                },
                {**ITEM, "Labels": f"clinical safety, {padded}"},
            ]
        },
    )

    assert validation.quarantined == ()
    assert [tag.name for tag in validation.plan.tags] == [
        LocalisedText(en="Clinical Safety", cy="Diogelwch Clinigol"),
        LocalisedText(en="t" * 60 + " " + "t" * 39, cy=None),
    ]


def test_items_take_uuidv7_keys_for_the_run_and_positions_per_placement() -> None:
    validation = run(
        [{"Sheet": "A"}],
        {
            "A": [
                {"Item ID": "abcd1234", "Title": "One", "Horizon": "Now"},
                {"Item ID": "", "Title": "Two", "Horizon": "Next"},
                {"Item ID": "dup00001", "Title": "Bad", "Horizon": ""},
                {"Item ID": "dup00002", "Title": "Three", "Horizon": "Now"},
                {"Item ID": "abcd1234", "Title": "Copy", "Horizon": "Now"},
            ]
        },
    )

    roadmap = only_roadmap(validation)
    assert reasons(validation.quarantined) == [
        ("A", 4, "Horizon", "item.unplaced"),
        ("A", 6, "Item ID", "item.duplicate_item_id"),
    ]
    assert [(i.title.en, i.placement, i.position) for i in roadmap.items] == [
        ("One", "now", 1),
        ("Two", "next", 1),
        ("Three", "now", 2),
    ]
    keys = [item.id for item in roadmap.items]
    assert all(key.version == 7 for key in keys)
    assert len(set(keys)) == 3
    assert dict(roadmap.item_ids) == {"abcd1234": keys[0], "dup00002": keys[2]}
    assert (validation.counts.items_read, validation.counts.items_valid) == (5, 3)


def test_the_example_spreadsheet_validates_clean() -> None:
    validation = validate(read_spreadsheet(DirectorySource(FIXTURES)), latest_date=LATEST)

    assert validation.quarantined == ()
    assert reasons(validation.warnings) == [
        ("ProductC", 1, "Organisations", "header.missing_column")
    ]
    assert [(r.short_name, r.published, len(r.items)) for r in validation.plan.roadmaps] == [
        ("ProductA", True, 9),
        ("ProductB", True, 5),
        ("ProductC", False, 1),
    ]
    assert [f.name.en for f in validation.plan.families] == [
        "Single Record",
        "Medicines & Diagnostics",
    ]


# CHO-080 S3: a list's or a tag's name holding a character that cannot be seen.
UNSEEN: Final = "text.invisible_character"


def test_a_listed_family_s_name_that_cannot_be_seen_is_warned_of_and_still_planned() -> None:
    validation = run(
        [{"Sheet": "A", "Family ID": "f1", "Family": "Single\u202eRecord", "Colour": "#12a3c9"}],
        families=[
            {"ID": "f1", "Name": "Single\u202eRecord", "Name (cy)": "", "Colour": "#12a3c9"},
            {"ID": "f2", "Name": "Seen", "Name (cy)": "\u200b", "Colour": "#12a3c9"},
        ],
    )

    assert validation.quarantined == ()
    assert warnings_of(validation) == [
        ("Families", 2, "Name", UNSEEN),
        ("Families", 3, "Name (cy)", UNSEEN),
        ("Roadmaps", 2, "Family", UNSEEN),
    ]
    assert [f.context for f in validation.warnings if f.reason == UNSEEN] == [
        "Single\u202eRecord",
        "\u200b",
        "Single\u202eRecord",
    ]
    assert only_roadmap(validation).family_key is not None


def test_a_derived_family_s_and_a_tag_s_name_that_cannot_be_seen_are_warned_of() -> None:
    validation = run(
        [{"Sheet": "A", "Family": "Seen", "Family (cy)": "Gwel\u00adir", "Colour": "#12a3c9"}],
        {
            "A": [
                {**ITEM, "Labels": "Can\u200bcer, Carers", "Labels (cy)": "Canser, Gofalwyr\u0001"}
            ]
        },
    )

    assert validation.quarantined == ()
    assert warnings_of(validation) == [
        ("Roadmaps", 2, "Family (cy)", UNSEEN),
        ("A", 2, "Labels", UNSEEN),
        ("A", 2, "Labels (cy)", UNSEEN),
    ]
    assert [tag.name.en for tag in validation.plan.tags] == ["Can\u200bcer", "Carers"]


def test_lists_past_the_api_s_limits_are_warned_of_and_planned_whole() -> None:
    def sheet(families: int, tags: int) -> Validation:
        # Fifty tags to an item.
        names = [f"Tag {n}" for n in range(tags)]
        return run(
            [{"Sheet": "A"}],
            {
                "A": [
                    {**ITEM, "Labels": ", ".join(names[start : start + 50])}
                    for start in range(0, tags, 50)
                ]
            },
            families=[
                {"ID": f"f{n}", "Name": f"Family {n}", "Colour": "#12a3c9"} for n in range(families)
            ],
        )

    at_limit = sheet(MAX_FAMILIES, MAX_TAGS)
    past_limit = sheet(MAX_FAMILIES + 1, MAX_TAGS + 1)

    assert warnings_of(at_limit) == []
    assert past_limit.quarantined == ()
    assert (len(past_limit.plan.families), len(past_limit.plan.tags)) == (
        MAX_FAMILIES + 1,
        MAX_TAGS + 1,
    )
    assert reasons(past_limit.warnings)[:2] == [
        ("Roadmaps", None, None, "family.over_limit_additions_refused_until_raised"),
        ("Roadmaps", None, None, "tag.over_limit_additions_refused_until_raised"),
    ]
    assert past_limit.warnings[1].context == f"{MAX_TAGS + 1} planned, limit {MAX_TAGS}"


def test_white_space_an_edit_would_collapse_and_emoji_are_not_warned_of() -> None:
    name = "Single\t \nRecord\ufeff\u00a0\U0001f469\u200d\u2695\ufe0f"
    validation = run(
        [{"Sheet": "A", "Family": name, "Colour": "#12a3c9"}],
        {"A": [{**ITEM, "Labels": "Patient\t\ufeffFlow, &"}]},
    )

    assert (validation.quarantined, warnings_of(validation)) == ((), [])
