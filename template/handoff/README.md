# handoff/ — work in progress / 做到一半的事

One file per piece of work. Header fields describe **now** (edit them); the log is **append-only** (history).
一件事一个文件。头部字段写「现在」（可改），日志只追加（保留经过）。

```markdown
# Handoff: <title>

- id: H-YYYYMMDD-NN
- status: active | waiting | blocked | done | dropped
- owner: <last agent to take it>
- updated: YYYY-MM-DD HH:MM +00:00
- goal: <one sentence>
- next: <one sentence — what the next agent does first>
- blocker: none | <what is blocking>
- files: <path; path>
- accept: <how we know it is done>
- board: <board project name>          (optional)
- role: <suggested role, not a brand>   (optional)
- ask: <one question for the owner>     (optional)
- parent: <parent handoff id>           (optional — sub-task envelope: parent task id)

## Done
- [x] …

## Todo
- [ ] …

## Log (append-only)
- YYYY-MM-DD HH:MM · <agent> · <what happened>
```

`chairbook handoff claim` warns if another agent touched the file within the lease (default 2 h). `update` refuses to write if the file changed after you read it.
