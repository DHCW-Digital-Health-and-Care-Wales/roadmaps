"""The Open Government Licence v3.0 the public read's content is published under.

Named in each answer's `licence`, its `Link` header and the public OpenAPI document's
`info.license`, in English and Welsh (ADR-017 and ADR-020 _STY-157 amendments_).
"""

from typing import Final

from roadmaps_api.localised_text import LocalisedText

LICENCE_NAME: Final = LocalisedText(
    en="Open Government Licence v3.0", cy="Trwydded Llywodraeth Agored v3.0"
)
LICENCE_URL: Final = LocalisedText(
    en="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
    cy="https://www.nationalarchives.gov.uk/doc/open-government-licence-cymraeg/version/3/",
)
# RFC 8288's link to the licence, by its English text.
LICENCE_LINK: Final = f'<{LICENCE_URL.en}>; rel="license"'
