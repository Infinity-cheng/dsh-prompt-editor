# Blind evaluation — Pro vs Flash

- Date: 2026-12-03
- Method: 4 paired drafts, outputs anonymized as A/B; an independent judge scored without model labels
- Rubric: fact/constraint preservation, executability, concision/proportion, instruction discipline (1–5 each)
- Models revealed after judging: A = `deepseek-flash`, B = `deepseek-v4-pro`

## Pairs

| Pair | Draft | Mode | A score | B score | Winner |
|---|---|---|---:|---:|---|
| 1 | 登录页在 Safari 上白屏，帮我修一下 | intent-first | 18 | 19 | Pro |
| 2 | 把 user service 拆一下，现在太大了 | intent-first | 18 | 19 | Pro |
| 3 | 把日志里所有 Authorization 和 token 字段打码，保留 request id | intent-first | 18 | 19 | Pro |
| 4 | 把“处理一下这个报错”改清楚 | strict | 11 | 20 | Pro |

## Aggregate

| Model | Total | Average per dimension |
|---|---:|---:|
| Flash | 65 / 80 | 4.06 / 5 |
| Pro | 77 / 80 | 4.81 / 5 |

Pro wins 4/4 pairs. The log-redaction pair was initially a Flash win because Pro fell back; after the `CODE_CHANGE` system constraint required a fixed placeholder, field/format preservation, coverage of all log levels/output paths, and acceptance, Pro's prompt became more precise and won 19:18.

## Strict result

The new strict rule now produces a direct, executable task with action, evidence and acceptance:

> 定位并修复提供的报错：根据报错信息找到触发位置和原因，修改相关代码，确保同一操作不再出现该报错。

The judge scored this 20/20 versus Flash's 11/20, which described the act of rewriting instead of producing the task.

## Notes

- This is a small 4-pair blind sample, not a statistical benchmark.
- Pair 3 Pro output no longer falls back after the `CODE_CHANGE` system hint; the loss is detail, not correctness.
- Model identity was hidden from the judge; the mapping was revealed only for this report.
