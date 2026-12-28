# Calling T3 Code's tools

Use your runtime's schema when available. Otherwise search the `##` headings
for the tool you need and read just that section. **Never probe with a live call.**
For shell access, see _Shell calls_.

## Shell calls (`acp-mcp-call`)

Pass the tool's JSON on stdin to preserve quotes and backticks. For example, after
a child finishes, read its result with its `taskId` from `delegate_task`.

```sh
ELECTRON_RUN_AS_NODE=1 "$T3_ACP_MCP_NODE" ${T3_ACP_MCP_ENTRYPOINT:+"$T3_ACP_MCP_ENTRYPOINT"} \
  acp-mcp-call task_status - <<'EOF'
{ "taskId": "<taskId>" }
EOF
```

## Provider settings

Get the model and effort from `.agents/lanes.md`. Check `orchestrator_capabilities`
for local IDs and option names. Copilot's ID depends on its configured label.

| Provider       | Instance ID                  | Effort option      |
| -------------- | ---------------------------- | ------------------ |
| Antigravity    | `antigravity`                | `thought_level`    |
| Claude         | `claudeAgent`                | `effort`           |
| Codex          | `codex`                      | `reasoningEffort`  |
| GitHub Copilot | `acpRegistry_github_copilot` | `reasoning_effort` |

## `delegate_task` — start a child agent

```json
{
  "title": "<short title>",
  "role": "review",
  "target": {
    "providerInstanceId": "claudeAgent",
    "model": "<model ID>",
    "options": { "effort": "high" }
  },
  "task": "<the whole brief>"
}
```

See _Provider settings_. T3 silently ignores unknown keys in `target`. Verify the
returned provider, model and options. Keep `taskId` for `task_status`.

- `role` accepts `implementation`, `research`, `review`, `design`, `test` or `general`.
- `isolation` defaults to `shared`. Use `worktree` for a fresh checkout at your commit.
- With `async` (default), completion wakes you. Use `mode: "wait"` for a result
  needed this turn. Follow the returned `next`.

## `task_status` — read a child's result

```json
{ "taskId": "<taskId>" }
```

Use the `taskId` from `delegate_task` when completion wakes you. Don't poll.
Read `summary` when `workState` is `result_available`.

## `t3_thread_launch` — start a top-level thread in a new or stacked worktree

```json
{
  "title": "<title>",
  "notifyOnCompletion": true,
  "modelSelection": {
    "instanceId": "antigravity",
    "model": "<model ID>",
    "options": { "thought_level": "high" }
  },
  "workspaceStrategy": {
    "type": "worktree",
    "baseRef": "origin/main",
    "branch": "<new branch name>",
    "startFromOrigin": true
  },
  "message": "<the first prompt>"
}
```

See _Provider settings_. T3 silently ignores unknown keys in `workspaceStrategy`.
Use `origin/main` only as `baseRef`. Naming your new branch `origin/main` hides
the remote branch in every worktree.

- To stack, use the prerequisite's local branch as `baseRef` and set `startFromOrigin` to `false`.
- To reuse a worktree, set `workspaceStrategy` to
  `{ "type": "existing_worktree", "worktreePath": "<absolute path>" }`.
- If status is `preparing`, creation can still fail. Check `threadId` with `t3_thread_read`.

## `t3_thread_read` — read messages or activity

```json
{ "threadId": "<threadId>", "limit": 5, "maxCharsPerItem": 20000 }
```

- Set `view` to `activity` to include tool calls.
  For older items, pass `earlierPosition` as `beforePosition`.
- Text defaults to 500 characters per item (maximum 20000). For `textTruncated: true`,
  include that item's `itemId` and pass `nextTextOffset` as `textOffset`.

## `t3_thread_group` — group or ungroup a thread

```json
{
  "action": "group",
  "threadId": "<threadId>",
  "group": {
    "id": "<group UUID>",
    "name": "<group name>",
    "icon": { "kind": "lucide", "name": "list-tree", "color": "teal" }
  }
}
```

Copy a member's `thread.group` to join its group, or generate a UUID for a new one.
To switch groups, first send `"action": "ungroup"` with the `threadId`.

## `schedule_task` — wake a thread later

```json
{
  "title": "<title>",
  "prompt": "<what to do on waking>",
  "schedule": { "type": "interval", "everyMs": 900000 },
  "bindToCurrentThread": true
}
```

Set `bindToCurrentThread` to `false` for a new thread per run.

- An interval requires `everyMs` of at least 60000.
- Once (UTC) — `{ "type": "once", "runAt": "2027-01-31T09:00:00.000Z" }`.
- Local time — `{ "type": "fixed_time", "timeOfDay": "09:30", "weekdays": [1] }`.
  Sunday is 0. Omit `weekdays` for daily runs.

Stop repeating schedules by passing `scheduledTaskId` to `delete_scheduled_task`.

## `pull_request_read` — read a PR

```json
{ "number": 123, "include": ["checks", "threads", "comments"] }
```

For another repository, add `"repository": "owner/name"`. Other `include` values
are `body`, `diff` and `artifacts`. In `checks`, `failed` lists names while
`passed` and `pending` are counts.

## `pull_request_merge` — merge an authorised PR

```json
{
  "number": 123,
  "expectedHeadSha": "<full headSha you inspected>",
  "method": "squash"
}
```

Use `headSha` from `pull_request_read`. A changed head blocks the merge.
Omit `auto` because it also merges later pushes.
Check `state` for `merged` or `open` (queued). If `null`, confirm with `pull_request_read`.
