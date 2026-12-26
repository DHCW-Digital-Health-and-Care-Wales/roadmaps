# Open a pull request

Give me one focused PR against the agreed base. Check the branch is current and
contains only the intended work. Before rebasing a pushed branch, note its remote head
and take in any commits you lack. Update by rebasing, resolving conflicts without losing
changes, and force-push only with `--force-with-lease=<branch>:<that head>`. Make sure
validation and independent review cover the revision you're about to push.

Use the repository's PR template to explain what changed, the decisions I should
weigh and how to verify the result. Include the evidence and how you handled review
findings. If required checks or reviewers are unavailable, open a draft and make
the gaps clear.

Push the branch and open or update its PR. Link it to the session and confirm the
remote head matches the local commit.

If another agent delegated this delivery to you, hand the PR and its status back without
watching it. Otherwise follow CI on that head until every check has reported, using PR
notifications where available. Fix a failure the change caused, verify and review the fix,
push it and follow the new head; report any other failure. Then remove any PR watch and
give me the URL, the check results and anything outstanding.
Leave the PR open for me unless I've authorised a merge.
