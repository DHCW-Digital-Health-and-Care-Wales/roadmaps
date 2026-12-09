"""The temporary Google Sheets import: read, validate and report (STY-164), write (STY-165).

Reads the public roadmap spreadsheet (live, through Google's CSV export, or an exported
directory of CSV files), checks every list entry, roadmap and item against the database's
constraints without loosening one, and reports what it quarantines (ADR-015 _Model the
domain, not the spreadsheet_). Removed with the Sheets adapters at cut-over (`EPC-028`
item 4), with its console script `roadmaps-import-sheets`.
"""
