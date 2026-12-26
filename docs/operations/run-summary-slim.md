# Summarise a delivery run

Give me one account of the whole queue, even if work stopped early. Carry the same
record through handoffs and resumes. Collect evidence as work finishes so the final
orchestrator can explain what shipped, what remains open and where time went.

Use `docs/analysis/delivery-runs/_template.md`. Connect outcomes to PRs and commits.
Distinguish missing evidence from a measured zero, avoid double counting parallel
work and keep session details, project IDs, domain names and anything else private out of
the report.

Publish the summary with the orchestration retrospective, left open for me, or in a
separate report PR if there's no retrospective change. Ask the report PR's reviewers
(`docs/operations/delegation-slim.md`) to check for private details and for any project
ID or host name that isn't plainly public, then merge it under the root guide's standing
authorisation, following `docs/operations/pr-watch-slim.md`. If publication is blocked,
save the record and tell me where it is.

Use comparable runs to spot recurring costs and suggest improvements. Explain how
strong the evidence is before recommending a change to the workflow.
