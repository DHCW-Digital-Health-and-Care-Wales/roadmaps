# Manage a decision map on GitHub

Keep the map and its decisions in this repository's GitHub Issues. Use a
`wayfinder:map` parent with ordered child issues labelled by the kind of work
needed to resolve them. Link dependencies so anyone can see what's ready.

Claim the chosen ticket before starting. When choosing for me, take the first
unclaimed, unblocked decision in map order. Record the answer or the reason for
setting it aside in a comment before closing it. Link the outcome from the map.
Reconcile the map with its children so concurrent edits preserve everyone's work.

Publish a prototype or research file on its own disposable `prototype/<slug>` or
`research/<slug>` branch without disturbing the shared checkout. Link the file as
evidence where the decision is recorded. Leave the branch out of PRs and merges.
