# Open a pull request

Give me one focused PR against the agreed base. Check the branch is current and
contains only the intended work. Update it by rebasing, and resolve any conflicts
without losing local or remote changes. If its remote head holds commits you don't have,
take them in first, then force-push with `--force-with-lease=<branch>:<that head>`. Make
sure validation and independent review cover the revision you push.

Use the repository's PR template to explain what changed, the decisions I should
weigh and how to verify the result. Include the evidence and how you handled review
findings. If required checks or reviewers are unavailable, open a draft and make
the gaps clear.

Push the branch and open or update its PR. Link it to the session and confirm the
remote head matches the local commit. Give me the URL, current checks and anything
outstanding. Leave it open for me unless I've authorised a merge.
