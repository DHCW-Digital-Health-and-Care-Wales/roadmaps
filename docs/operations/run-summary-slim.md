# Summarise a delivery run

Give me one account of the whole queue, even if work stopped early. Carry the same
record through handoffs and resumes. Collect evidence as work finishes so the final
orchestrator can explain what shipped, what remains open and where time went.

Use `docs/analysis/delivery-runs/_template.md`. Connect outcomes to PRs and commits.
Distinguish missing evidence from a measured zero, avoid double counting parallel
work and keep private session details out of the report.

Publish the summary with the orchestration retrospective or in a separate report PR
if there's no retrospective change. Leave it open for me. If publication is blocked,
save the record and tell me where it is.

Use comparable runs to spot recurring costs and suggest improvements. Explain how
strong the evidence is before recommending a change to the workflow. Tag relevant
observations per `docs/analysis/agent-experiments/README.md`. Reuse each item's
observation key if the summary needs to cite the same incident.
