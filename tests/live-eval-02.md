# Live evaluation 02 — full round 2

- Plugin: `@infinity_cheng/dsh-prompt-editor@0.1.0` (local, rules after iteration 1)
- Model: `deepseek-flash` (Desktop default route)
- Fixtures: 20, same as `tests/drafts.mjs`
- Method: one `enhance_prompt` call per fixture, no manual edits; warnings recorded as returned
- Scoring: 1–5, same rubric as round 1

## Scores

| # | Fixture | Mode | v1 | v2 | Warnings | Notes |
|---|---|---|---:|---:|---|---|
| 1 | bug-safari | intent-first | 4 | 5 | — | Scope, root-cause method and Safari verification are explicit |
| 2 | csv-export | intent-first | 3 | 4 | — | Added encoding, filtering and acceptance details; no bloat warning |
| 3 | split-user-service | intent-first | 4 | 4 | — | Good migration order; still long |
| 4 | research-runtime | intent-first | 4 | 4 | — | Assumptions, comparison table and 800-char cap |
| 5 | release-notes | intent-first | 3 | 4 | — | Handles missing source text; no invented release notes |
| 6 | sales-analysis | intent-first | 3 | 4 | — | Defines growth calculation and missing-data handling |
| 7 | add-monitoring | intent-first | 4 | 4 | — | Covers metrics, thresholds, verification and dedupe |
| 8 | vague-file | intent-first | 2 | 4 | — | `[附件1: report.md]` preserved; no placeholder; concise |
| 9 | async-refactor | intent-first | 4 | 4 | — | Code and path preserved; direct async change |
| 10 | url-spec | intent-first | 5 | 5 | — | URL preserved; field table and no-regression check |
| 11 | timeout-numbers | intent-first | 5 | 4 | — | Exact values preserved; “随请求提供” delegation |
| 12 | concurrency-range | intent-first | 4 | 4 | — | 8-10 and 512 MB preserved; adds anti-cheat clause |
| 13 | path-default | intent-first | 5 | 4 | — | Exact path; adds unit-conversion condition |
| 14 | react-version | intent-first | 4 | 3 | `too_long: 20.5x, 737 chars` | Thorough upgrade plan, but over-expanded for the ask |
| 15 | already-complete | intent-first | 2 | 5 | — | Correctly returned `UNCHANGED` |
| 16 | strict-ambiguity | strict | 1 | 3 | `shorter_than_draft: 0.6x` | Direct task now, but too terse: “定位并修复这个报错” |
| 17 | mixed-language | intent-first | 4 | 4 | — | parseConfig/config.json preserved; default-value policy |
| 18 | token-logs | intent-first | 4 | 4 | — | Authorization/token/request id preserved |
| 19 | unit-test-pay | intent-first | 4 | 4 | — | Three cases; no implementation changes |
| 20 | multi-step | intent-first | 4 | 4 | — | Test-fix-rerun loop; anti-cheat clause |

**Round 2 average: 4.05 / 5** (round 1: 3.65 / 5)

## Warning profile

| Warning | Round 1 | Round 2 |
|---|---:|---:|
| `too_long` | 12 | 1 |
| `too_long_absolute` | 0 | 0 |
| `shorter_than_draft` | 0 | 1 |
| `lost_facts` | 0 | 0 |
| `asks_user` | 0 | 0 |
| `placeholder` | 0 (not detected) | 0 |
| `language_changed` | 0 | 0 |
| `missing_tags` | 0 | 0 |

The length floor (`max(600, draft × ratio)`) removed the Chinese short-draft false positives. Only the React upgrade plan remains over the floor.

## What improved

- **Attachment marker**: `[附件1: report.md]` now survives exactly; placeholder `【待补】` is gone.
- **UNCHANGED**: already-complete is correctly left untouched.
- **Strict quoted phrase**: no longer restates “把…改清楚”; it writes a direct task.
- **Missing source text**: release-notes and sales-analysis no longer claim content is present; they delegate to the supplied text/data.
- **No new hard failures**: zero lost facts, zero user questions, zero placeholders across all 20.

## Remaining issues

1. **react-version over-expansion** — 737 chars, `too_long: 20.5x`. The plan is useful, but the ask was a dependency upgrade, not a full migration playbook. This is the only length warning left.
2. **strict-ambiguity too terse** — “定位并修复这个报错” is direct but does not say what to inspect or what a good result looks like. `shorter_than_draft: 0.6x`.
3. **Context delegation repeats** — many outputs say “随请求提供”, which is safe but repetitive. Acceptable for a rewrite; could be tightened in the prompt.
4. **No full second round of 20 after any further rule change** — this report is the current baseline.

## Verdict

Round 2 is a clear improvement over round 1 and is safe to use as the Phase 0 baseline: no hard failures, no fact loss, no user questions, no placeholders. The two remaining issues are quality polish, not correctness.

Suggested next step: publish `0.1.1` with these rules and the evaluation reports, then start Phase 1 (composer button + preview + selection-aware rewrite).
