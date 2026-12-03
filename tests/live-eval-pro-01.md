# Live evaluation — Pro concise profile

- Model: `deepseek-official / deepseek-v4-pro`
- Plugin: local 0.4.1 (Pro profile + concise prompt + length retry + task-kind guard)
- Fixtures: same 20 as `tests/drafts.mjs`; 19 intent-first, 1 strict
- Method: one `enhance_prompt` call per fixture

## Result

| Metric | Value |
|---|---:|
| Completed | 20/20 |
| Errors | 0 |
| Warnings | 0 |
| Fallbacks | 0 |
| UNCHANGED | 2 |

## Changes verified

- Pro uses the concise intent-first prompt (2–4x target, no mandatory six-section template).
- `too_long` is retried once and, if still long, returned with a warning instead of discarded.
- `maxTokens` is no longer capped at 1400; the earlier `model returned no text: max tokens reached` regression is gone.
- Code-shaped log/data drafts get a `task_kind_hint`; a sample-processing rewrite is rejected as `wrong_task_kind`.
- `把日志里 Authorization/token 字段打码` now rewrites as a code change, not as processing supplied logs.

## Balanced follow-up

Five representative drafts after adding automatic complexity routing:

| Draft | Variant | Result |
|---|---|---|
| 设置页深色模式开关 | concise | Short and direct; no extra sections |
| 拆分 user service | balanced | Responsibility boundaries, API compatibility, build/test output |
| 加监控告警 | balanced | Metrics, alert rules, notification, acceptance |
| 日志 Authorization/token 打码 | balanced | Correctly a code change; all log paths, request id preserved |
| React 19.2 + useEffect | balanced | Dependencies, warning cleanup, build acceptance |

No errors, warnings, or fallbacks in this follow-up. The simple draft stayed concise; complex drafts gained just enough method/verification detail without returning to the old long template.

## Remaining quality notes

- Complex tasks (service split, monitoring) are now more terse than Flash's baseline; the concise profile may under-specify migration/verification steps.
- `strict` remains terse, though it now names the cause/fix instead of just “定位并修复”.
- Two clear drafts return UNCHANGED (`path-default`, `already-complete`), which is intentional but differs from Flash's expansion bias.
- No blind human scoring was performed; this report measures correctness/warnings and qualitative concision, not a formal 1–5 score.
