# Calling T3 Code's tools

Working calls for the T3 Code tools agents most often get wrong, for a runtime that
doesn't show you their parameters. Where yours does, its schema wins.

**Never probe with a live call.** A guess T3 accepts starts a real agent, thread or
merge. Start from the example here and send only the call you mean. If it's
rejected, the error names the accepted arguments or values: correct that call and resend
it.

`tool_search` takes only `query`. If a result includes a tool's `inputSchema`, use that.
From a shell it returns only names and descriptions.

From a shell, use the `acp-mcp-call` command in your runtime's T3 instructions, with the
JSON on standard input so that quotes and backticks survive. Write a line break inside a
string as `\n`:

```sh
ELECTRON_RUN_AS_NODE=1 "$T3_ACP_MCP_NODE" ${T3_ACP_MCP_ENTRYPOINT:+"$T3_ACP_MCP_ENTRYPOINT"} \
  acp-mcp-call task_status - <<'EOF'
{ "taskId": "<taskId>" }
EOF
```

Replace each `<…>`. `.agents/lanes.md` gives the model and effort; the provider sets its
instance ID and the name of its effort option (`orchestrator_capabilities` lists both):

| Provider       | Instance ID                  | Effort option      |
| -------------- | ---------------------------- | ------------------ |
| Antigravity    | `antigravity`                | `thought_level`    |
| Claude         | `claudeAgent`                | `effort`           |
| Codex          | `codex`                      | `reasoningEffort`  |
| GitHub Copilot | `acpRegistry_github_copilot` | `reasoning_effort` |

An `acpRegistry_` ID comes from the label its provider was added under, so another machine's
may differ.

## `delegate_task`: start a child agent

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

- The brief is `task`, not `prompt`. The provider, model and options go inside `target`,
  as `providerInstanceId`, `model` and `options`. T3 drops a key it doesn't know inside
  `target` without an error, so a misspelt one starts the child on another model.
- `role` is `implementation`, `research`, `review`, `design`, `test` or `general`.
- `isolation` is `shared` (the default: your checkout) or `worktree` (a new one from your
  current commit). `mode` is `async` (the default) or `wait`.
- Returns `taskId`, `childThreadId` and `link`, with `status: "starting"`, or `running`
  while it makes a worktree. Check that `providerInstanceId`, `model` and `options` are the
  ones you asked for.
- With `async`, the child's completion wakes this thread, so carry on with other work and
  end your turn when none is left.

## `task_status`: read a child's state or result

```json
{ "taskId": "<taskId>" }
```

- Call it once the child's completion has woken you, not to poll a running child.
- `taskId` is the value `delegate_task` returned, not its `childThreadId`.
- Returns `status`, `workState` (`working`, `waiting_for_children` or
  `result_available`) and, at the end, the child's final message in `summary`.

## `t3_thread_launch`: start a top-level thread

```json
{
  "title": "<title>",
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

- `baseRef` is where the worktree starts; `branch` is the new branch's own name. A branch
  named `origin/main` would hide the real one from every worktree. `baseBranch` isn't a
  key, and T3 drops it without an error.
- To stack, set `baseRef` to the prerequisite's local branch and `startFromOrigin` to
  `false`. To use a worktree that exists, send
  `{ "type": "existing_worktree", "worktreePath": "<absolute path>" }`.
- The prompt is `message`, not `prompt`. The model goes in `modelSelection`, whose key is
  `instanceId`: `target` and `providerInstanceId` belong to `delegate_task`.
- Returns `threadId`, `link` and `status`. `preparing` means the worktree isn't made yet,
  and making it can still fail; `t3_thread_read` shows whether the thread is running.

## `t3_thread_read`: read a thread

```json
{ "threadId": "<threadId>", "limit": 5, "maxCharsPerItem": 20000 }
```

- `limit` is the only item count: there is no `messageLimit`, `maxItems` or `tail`.
- Without `maxCharsPerItem` (at most 20000), each item's text is cut at 500 characters.
  `textTruncated: true` marks a cut: for the rest, send its `itemId` with `textOffset` set
  to the `nextTextOffset` returned.
- `view` is `messages` (the default) or `activity`, which adds tool calls.
- Returns `thread` (with `status`, `branch` and `worktreePath`), `recentRuns` and the
  newest `items`. For older ones, send `beforePosition` with the `earlierPosition` returned.

## `t3_thread_group`: put a thread in a group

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

- One thread per call: there is no `threadIds` or `groupId`. `color` goes inside `icon`.
- To join a group, copy its `id`, `name` and `icon` from a member's `thread.group`. For a
  new one, make a UUID.
- A thread already in another group must leave it first: send `"action": "ungroup"` with
  its `threadId`.
- Returns only a `sequence` number, which means it worked.

## `schedule_task`: wake a thread later

```json
{
  "title": "<title>",
  "prompt": "<what to do on waking>",
  "schedule": { "type": "interval", "everyMs": 900000 },
  "bindToCurrentThread": true
}
```

- It takes `title`, not `name`. There is no `intervalMinutes` or cron form, and `everyMs`
  is at least 60000.
- For one wake, use
  `{ "type": "once", "runAt": "<UTC time, such as 2027-01-31T09:00:00.000Z>" }`. For a
  daily or weekly one, use
  `{ "type": "fixed_time", "timeOfDay": "09:30", "weekdays": [1] }`, in local time: 0 is
  Sunday, and without `weekdays` it runs every day.
- `bindToCurrentThread: true` wakes this thread; `false` starts a new one per run.
- Returns `scheduledTaskId` and `nextRunAt`. `interval` and `fixed_time` repeat until you
  pass `scheduledTaskId` to `delete_scheduled_task`.

## `pull_request_read`: read a pull request

```json
{ "number": 123, "include": ["checks", "threads", "comments"] }
```

- Give `number`, with `repository` (`owner/name`) for another repository. There is no `url`,
  `pr` or `pullRequest`.
- `include` takes `body`, `checks`, `threads`, `comments`, `diff` and `artifacts`, not
  `reviews`, `files` or `summary`.
- Returns `state`, `headSha`, `mergeability`, `behindBy`, `checks` and `unresolvedThreads`,
  whatever you include. In `checks`, `passed` and `pending` are counts and `failed` is a
  list of names.

## `pull_request_merge`: merge an authorised pull request

```json
{
  "number": 123,
  "expectedHeadSha": "<full headSha you inspected>",
  "method": "squash"
}
```

- The key is `expectedHeadSha`, though `pull_request_read` calls it `headSha`. There is no
  `bypass`, `admin` or `deleteBranch`.
- Leave out `auto`: it also merges commits pushed after the head you inspected.
- Refuses if the head has moved. Otherwise returns `state`: `merged`, `open` while a merge
  queue waits for checks, or `null` when the merge was done but not read back, which
  `pull_request_read` confirms.
